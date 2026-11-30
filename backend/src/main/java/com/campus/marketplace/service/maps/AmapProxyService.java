package com.campus.marketplace.service.maps;

import com.campus.marketplace.common.config.AmapConfig;
import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Flow;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * 固定地图查询代理。所有上游地址在代码中定义，浏览器不能选择主机或传入安全码。
 * 官方规则：https://lbs.amap.com/api/javascript-api-v2/guide/abc/jscode
 * 矢量图映射：https://lbs.amap.com/api/javascript-api/guide/abc/prepare
 */
@Service
public class AmapProxyService {
    static final int MAX_QUERY_LENGTH = 8192;
    static final int MAX_BODY_BYTES = 2 * 1024 * 1024;
    static final int REQUEST_SECONDS = 8;
    private static final String JSON_TYPE = "application/json;charset=UTF-8";
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Map<String, String> ROUTES = Map.ofEntries(
            Map.entry("/v4/map/styles", "https://webapi.amap.com/v4/map/styles"),
            Map.entry("/v3/vectormap", "https://fmap01.amap.com/v3/vectormap"),
            Map.entry("/v3/ip", "https://restapi.amap.com/v3/ip"),
            Map.entry("/v3/place/text", "https://restapi.amap.com/v3/place/text"),
            Map.entry("/v3/place/around", "https://restapi.amap.com/v3/place/around"),
            Map.entry("/v3/place/detail", "https://restapi.amap.com/v3/place/detail"),
            Map.entry("/v5/place/text", "https://restapi.amap.com/v5/place/text"),
            Map.entry("/v5/place/around", "https://restapi.amap.com/v5/place/around"),
            Map.entry("/v5/place/detail", "https://restapi.amap.com/v5/place/detail"),
            Map.entry("/v3/geocode/geo", "https://restapi.amap.com/v3/geocode/geo"),
            Map.entry("/v3/geocode/regeo", "https://restapi.amap.com/v3/geocode/regeo"),
            Map.entry("/v3/assistant/coordinate/convert", "https://restapi.amap.com/v3/assistant/coordinate/convert")
    );
    private static final Set<String> PRIVATE_PARAMETERS = Set.of("key", "jscode", "securityjscode", "security_js_code");
    private static final Set<String> ROUTING_PARAMETERS = Set.of("url", "host", "hostname", "domain", "redirect",
            "redirect_uri", "redirect_url", "redirecturi", "redirecturl", "target", "servicehost", "callbackurl", "proxy");
    private static final Set<String> CONTENT_TYPES = Set.of("application/json", "application/javascript",
            "text/javascript", "application/x-javascript", "text/plain", "application/octet-stream",
            "application/x-protobuf", "application/vnd.google.protobuf", "image/png", "image/jpeg", "image/webp", "image/gif");

    private final AmapConfig config;
    private final Transport transport;
    private final Semaphore activeRequests = new Semaphore(16);

    @Autowired
    public AmapProxyService(AmapConfig config) {
        this(config, new JdkTransport());
    }

    AmapProxyService(AmapConfig config, Transport transport) {
        this.config = config;
        this.transport = transport;
    }

    public PublicConfig publicConfig() {
        return new PublicConfig(config.enabled(), config.enabled() ? config.webKey() : "");
    }

    public ProxyResponse proxy(String path, String rawQuery, String referer) {
        if (!ROUTES.containsKey(path == null ? "" : path)) return failure(404, "地图接口不可用");
        if (!config.enabled()) return failure(503, "地图服务尚未配置");
        final URI uri;
        try { uri = target(path, rawQuery); }
        catch (IllegalArgumentException invalid) { return failure(400, "地图请求参数无效"); }
        if (!activeRequests.tryAcquire()) return failure(429, "地图请求较多，请稍后重试");
        try {
            Upstream response = transport.get(uri, safeReferer(referer));
            if (response.status() < 200 || response.status() >= 300 || response.body() == null
                    || response.body().length > MAX_BODY_BYTES) return unavailable();
            // 不透传重定向、错误页面、Cookie 或认证响应头；身份编码确保检查的是实际响应内容。
            if (response.encoding() != null && !response.encoding().isBlank()
                    && !"identity".equalsIgnoreCase(response.encoding())) return unavailable();
            String type = response.contentType() == null ? "" : response.contentType().split(";", 2)[0].trim().toLowerCase(Locale.ROOT);
            if (!CONTENT_TYPES.contains(type)) return unavailable();
            String payload = new String(response.body(), StandardCharsets.UTF_8);
            if (payload.contains(config.securityJsCode())) return unavailable();
            // 高德部分 JSONP 返回 application/json；仅确认包装与请求回调一致后纠正类型。
            if (type.equals("application/json") && matchesJsonp(uri, payload)) type = "application/javascript";
            if (type.startsWith("text/") || type.contains("javascript") || type.equals("application/json")) type += ";charset=UTF-8";
            return new ProxyResponse(response.status(), type, response.body());
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            return unavailable();
        } catch (Exception upstreamFailure) {
            // 上游异常可能包含带 jscode 的 URL，既不记录异常，也不返回其文本或原因链。
            return unavailable();
        } finally { activeRequests.release(); }
    }

    URI target(String path, String rawQuery) {
        String base = ROUTES.get(path);
        if (base == null) throw new IllegalArgumentException("Unsupported map path");
        String raw = rawQuery == null ? "" : rawQuery;
        if (raw.length() > MAX_QUERY_LENGTH) throw new IllegalArgumentException("Map query too large");
        List<String> parameters = new ArrayList<>();
        if (!raw.isEmpty()) {
            String[] pairs = raw.split("&", -1);
            if (pairs.length > 64) throw new IllegalArgumentException("Too many map parameters");
            for (String pair : pairs) {
                if (pair.isEmpty()) continue;
                String[] parts = pair.split("=", 2);
                String name = URLDecoder.decode(parts[0], StandardCharsets.UTF_8);
                String value = URLDecoder.decode(parts.length == 2 ? parts[1] : "", StandardCharsets.UTF_8);
                String lowerName = name.toLowerCase(Locale.ROOT);
                if (!name.matches("[A-Za-z_][A-Za-z0-9_]{0,63}") || value.length() > 2048
                        || value.chars().anyMatch(c -> c < 32 || c == 127)) throw new IllegalArgumentException("Invalid map parameter");
                if (PRIVATE_PARAMETERS.contains(lowerName)) continue;
                if (ROUTING_PARAMETERS.contains(lowerName)) throw new IllegalArgumentException("Invalid map routing parameter");
                if ((lowerName.equals("callback") || lowerName.equals("jsonp"))
                        && !value.matches("[A-Za-z_$][A-Za-z0-9_$]*(?:\\.[A-Za-z_$][A-Za-z0-9_$]*){0,8}")) {
                    throw new IllegalArgumentException("Invalid map callback");
                }
                parameters.add(encode(name) + "=" + encode(value));
            }
        }
        parameters.add("key=" + encode(config.webKey()));
        parameters.add("jscode=" + encode(config.securityJsCode()));
        return URI.create(base + "?" + String.join("&", parameters));
    }

    private static boolean matchesJsonp(URI target, String body) {
        String callback = null;
        // target 已经完成参数格式校验和安全参数替换；不信任响应自己声明的回调名称。
        for (String pair : target.getRawQuery().split("&")) {
            String[] parts = pair.split("=", 2);
            String name = URLDecoder.decode(parts[0], StandardCharsets.UTF_8);
            if (!name.equalsIgnoreCase("callback") && !name.equalsIgnoreCase("jsonp")) continue;
            String value = URLDecoder.decode(parts.length == 2 ? parts[1] : "", StandardCharsets.UTF_8);
            if (callback != null && !callback.equals(value)) return false;
            callback = value;
        }
        if (callback == null) return false;
        String value = body.strip();
        if (!value.startsWith(callback + "(")) return false;
        if (value.endsWith(";")) value = value.substring(0, value.length() - 1).stripTrailing();
        if (!value.endsWith(")")) return false;
        String argument = value.substring(callback.length() + 1, value.length() - 1);
        // 仅允许单一 JSON 参数，不能把带额外语句的响应升级为同源可执行脚本。
        try (JsonParser parser = JSON.createParser(argument)) {
            return JSON.readTree(parser) != null && parser.nextToken() == null;
        } catch (IOException invalidJson) { return false; }
    }
    static String safeReferer(String value) {
        if (value == null || value.length() > 2048 || value.chars().anyMatch(c -> c < 32 || c == 127)) return null;
        try {
            URI uri = URI.create(value);
            if (!("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme()))
                    || uri.getHost() == null || uri.getUserInfo() != null || uri.getPort() > 65535) return null;
            // 仅域名与页面路径供高德域名白名单校验，查询串和片段不包含在上游请求中。
            return new URI(uri.getScheme(), null, uri.getHost(), uri.getPort(), uri.getPath(), null, null).toASCIIString();
        } catch (Exception invalid) { return null; }
    }

    private static String encode(String value) { return URLEncoder.encode(value, StandardCharsets.UTF_8); }
    private static ProxyResponse unavailable() { return failure(502, "地图服务暂不可用，请稍后重试"); }
    private static ProxyResponse failure(int status, String message) {
        return new ProxyResponse(status, JSON_TYPE, ("{\"message\":\"" + message + "\"}").getBytes(StandardCharsets.UTF_8));
    }

    public record PublicConfig(boolean enabled, String webKey) { }
    public record ProxyResponse(int status, String contentType, byte[] body) { }
    record Upstream(int status, String contentType, String encoding, byte[] body) { }
    @FunctionalInterface interface Transport { Upstream get(URI uri, String referer) throws Exception; }

    static final class JdkTransport implements Transport {
        private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3))
                .followRedirects(HttpClient.Redirect.NEVER).build();

        @Override public Upstream get(URI uri, String referer) throws Exception {
            HttpRequest.Builder builder = HttpRequest.newBuilder(uri).GET().timeout(Duration.ofSeconds(REQUEST_SECONDS))
                    .header("Accept", "application/json, application/javascript, */*")
                    .header("Accept-Encoding", "identity");
            if (referer != null) builder.header("Referer", referer);
            CompletableFuture<HttpResponse<byte[]>> pending = client.sendAsync(builder.build(), info -> new LimitedBodySubscriber(MAX_BODY_BYTES));
            try {
                HttpResponse<byte[]> response = pending.get(REQUEST_SECONDS, TimeUnit.SECONDS);
                return new Upstream(response.statusCode(), response.headers().firstValue("Content-Type").orElse(null),
                        response.headers().firstValue("Content-Encoding").orElse(null), response.body());
            } catch (InterruptedException interrupted) {
                pending.cancel(true);
                throw interrupted;
            } catch (TimeoutException | ExecutionException failure) {
                pending.cancel(true);
                throw new IOException("Map upstream unavailable");
            }
        }
    }

    /** 在接收过程中限制大小，不能先无限读入内存再检查。 */
    static final class LimitedBodySubscriber implements HttpResponse.BodySubscriber<byte[]> {
        private final int maximum;
        private final ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        private final CompletableFuture<byte[]> body = new CompletableFuture<>();
        private Flow.Subscription subscription;
        LimitedBodySubscriber(int maximum) { this.maximum = maximum; }
        @Override public CompletionStage<byte[]> getBody() { return body; }
        @Override public void onSubscribe(Flow.Subscription value) { subscription = value; value.request(1); }
        @Override public void onNext(List<ByteBuffer> chunks) {
            if (body.isDone()) return;
            for (ByteBuffer chunk : chunks) {
                if (chunk.remaining() > maximum - buffer.size()) {
                    subscription.cancel();
                    body.completeExceptionally(new IOException("Map response exceeds size limit"));
                    return;
                }
                byte[] bytes = new byte[chunk.remaining()];
                chunk.get(bytes);
                buffer.writeBytes(bytes);
            }
            subscription.request(1);
        }
        @Override public void onError(Throwable failure) { body.completeExceptionally(new IOException("Map upstream unavailable")); }
        @Override public void onComplete() { body.complete(buffer.toByteArray()); }
    }
}
