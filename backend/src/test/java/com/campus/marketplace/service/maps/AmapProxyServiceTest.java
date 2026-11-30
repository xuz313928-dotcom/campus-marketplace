package com.campus.marketplace.service.maps;

import com.campus.marketplace.common.config.AmapConfig;
import com.campus.marketplace.controller.AmapController;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.io.IOException;
import java.net.URI;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Flow;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class AmapProxyServiceTest {
    private static final String WEB_KEY = "unit-test-public-key-1234567890";
    private static final String SECRET = "unit-test-security-code-1234567890";
    private static final AmapConfig CONFIG = new AmapConfig(WEB_KEY, SECRET);
    private static byte[] bytes(String value) { return value.getBytes(StandardCharsets.UTF_8); }
    private static AmapProxyService.Upstream json(String body) {
        return new AmapProxyService.Upstream(200, "application/json;charset=utf-8", null, bytes(body));
    }
    private static AmapProxyService service() { return new AmapProxyService(CONFIG, (uri, referer) -> json("{\"status\":\"1\"}")); }

    @Test void configurationExposesOnlyPublicFieldsAndNoSecrets() throws Exception {
        MockMvc mvc = MockMvcBuilders.standaloneSetup(new AmapController(service())).build();
        String response = mvc.perform(get("/maps/amap/config")).andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.data.enabled").value(true))
                .andExpect(jsonPath("$.data.webKey").value(WEB_KEY))
                .andExpect(jsonPath("$.data.securityJsCode").doesNotExist())
                .andReturn().getResponse().getContentAsString();
        assertThat(response).doesNotContain(SECRET, "jscode");
    }

    @Test void missingOrInvalidCredentialsCannotStartAnUpstreamRequest() {
        for (AmapConfig config : List.of(new AmapConfig(WEB_KEY, ""), new AmapConfig("", SECRET), new AmapConfig(WEB_KEY, "bad\nsecret"))) {
            var service = new AmapProxyService(config, (uri, referer) -> { throw new AssertionError("Must not call upstream"); });
            assertThat(service.publicConfig()).isEqualTo(new AmapProxyService.PublicConfig(false, ""));
            assertThat(service.proxy("/v3/place/text", "keywords=campus", null).status()).isEqualTo(503);
        }
    }

    @Test void mapsPathsToExactDocumentedHosts() {
        var service = service();
        assertThat(service.target("/v4/map/styles", "").getHost()).isEqualTo("webapi.amap.com");
        assertThat(service.target("/v3/vectormap", "").getHost()).isEqualTo("fmap01.amap.com");
        for (String path : List.of("/v3/place/text", "/v3/place/around", "/v3/place/detail", "/v5/place/text", "/v5/place/around", "/v5/place/detail", "/v3/geocode/geo", "/v3/geocode/regeo", "/v3/assistant/coordinate/convert")) {
            URI target = service.target(path, "");
            assertThat(target.getScheme()).isEqualTo("https");
            assertThat(target.getHost()).isEqualTo("restapi.amap.com");
            assertThat(target.getPath()).isEqualTo(path);
            assertThat(target.getPort()).isEqualTo(-1);
            assertThat(target.getUserInfo()).isNull();
        }
    }

    @Test void rejectsArbitraryHostsPathsAndEncodedTraversalBeforeNetwork() {
        var service = new AmapProxyService(CONFIG, (uri, referer) -> { throw new AssertionError("Must not call upstream"); });
        for (String path : List.of("https://evil.invalid/", "//evil.invalid/v3/place/text", "/v3/place/text/", "/v3/place/text/../../admin", "/v3/%70lace/text", "/v3/place/text;ignored", "/v3/direction/driving", "/maps")) {
            assertThat(service.proxy(path, "", null).status()).as(path).isEqualTo(404);
        }
    }

    @Test void overwritesAllCredentialVariantsAndPreservesEncodedSearchData() {
        URI uri = service().target("/v3/place/text", "key=attacker&KEY=other&jscode=leak&JsCode=second&securityJsCode=third&%6A%73code=fourth&keywords=%E5%8C%97%E4%BA%AC%E5%A4%A7%E5%AD%A6&s=rsv3&extensions=base&output=json");
        assertThat(uri.getRawQuery()).contains("keywords=%E5%8C%97%E4%BA%AC%E5%A4%A7%E5%AD%A6", "s=rsv3", "key=" + WEB_KEY, "jscode=" + SECRET)
                .doesNotContain("attacker", "other", "leak", "second", "third", "fourth");
        assertThat(uri.getRawQuery().split("key=", -1)).hasSize(2);
        assertThat(uri.getRawQuery().split("jscode=", -1)).hasSize(2);
    }

    @Test void rejectsRoutingParametersInjectionAndOversizedQueries() {
        for (String query : List.of("host=evil.invalid", "redirect_uri=https%3A%2F%2Fevil.invalid", "url=https://evil.invalid", "keywords=%0d%0aHeader", "callback=alert(1)//", "callback=foo%3Bbar", "keywords=%GG", "keywords=" + "a".repeat(8193), "x=1&".repeat(65))) {
            assertThat(service().proxy("/v3/place/text", query, null).status()).isEqualTo(400);
        }
    }

    @Test void supportsSdkJsonpWithoutChangingResponsePayload() {
        byte[] payload = bytes("AMap.__jsonp__.cb1({\"status\":\"1\",\"pois\":[]});");
        var service = new AmapProxyService(CONFIG, (uri, referer) -> {
            assertThat(uri.getQuery()).contains("callback=AMap.__jsonp__.cb1");
            return new AmapProxyService.Upstream(200, "text/javascript;charset=UTF-8", "identity", payload);
        });
        var result = service.proxy("/v3/place/text", "callback=AMap.__jsonp__.cb1", null);
        assertThat(result.status()).isEqualTo(200);
        assertThat(result.body()).isEqualTo(payload);
        assertThat(result.contentType()).isEqualTo("text/javascript;charset=UTF-8");
    }

    @Test void normalizesOnlyMatchingJsonpReportedAsJsonAndKeepsNosniff() throws Exception {
        for (String parameter : List.of("callback", "jsonp")) {
            byte[] payload = bytes("AMap_testCallback({\"status\":\"1\",\"pois\":[]});");
            var service = new AmapProxyService(CONFIG, (uri, referer) -> new AmapProxyService.Upstream(200, "application/json;charset=UTF-8", null, payload));
            MockMvc mvc = MockMvcBuilders.standaloneSetup(new AmapController(service)).build();
            mvc.perform(get("/maps/amap/_AMapService/v3/place/text?" + parameter + "=AMap_testCallback"))
                    .andExpect(status().isOk())
                    .andExpect(content().contentType("application/javascript;charset=UTF-8"))
                    .andExpect(content().bytes(payload))
                    .andExpect(header().string("X-Content-Type-Options", "nosniff"));
        }
    }

    @Test void mismatchedOrAmbiguousCallbackCannotPromoteJsonToJavascript() {
        var service = new AmapProxyService(CONFIG, (uri, referer) -> json("AMap_otherCallback({\"status\":\"1\"});"));
        var mismatch = service.proxy("/v3/place/text", "callback=AMap_testCallback", null);
        assertThat(mismatch.contentType()).isEqualTo("application/json;charset=UTF-8");
        var ambiguous = service.proxy("/v3/place/text", "callback=AMap_otherCallback&jsonp=AMap_differentCallback", null);
        assertThat(ambiguous.contentType()).isEqualTo("application/json;charset=UTF-8");
    }

    @Test void ordinaryJsonAndResponsesWithoutCallbackKeepJsonContentType() {
        var ordinary = new AmapProxyService(CONFIG, (uri, referer) -> json("{\"status\":\"1\",\"pois\":[]}"));
        assertThat(ordinary.proxy("/v3/place/text", "callback=AMap_testCallback", null).contentType()).isEqualTo("application/json;charset=UTF-8");
        assertThat(ordinary.proxy("/v3/place/text", "", null).contentType()).isEqualTo("application/json;charset=UTF-8");
        var unrequested = new AmapProxyService(CONFIG, (uri, referer) -> json("AMap_testCallback({\"status\":\"1\"});"));
        assertThat(unrequested.proxy("/v3/place/text", "", null).contentType()).isEqualTo("application/json;charset=UTF-8");
    }

    @Test void invalidJsonpWrapperOrExtraScriptCannotBePromotedToJavascript() {
        for (String body : List.of("AMap_testCallback()", "AMap_testCallback({});alert(1)", "AMap_testCallback({}) // trailing", "AMap_testCallback({},{})", "AMap_testCallback({\"status\":\"1\"}")) {
            var service = new AmapProxyService(CONFIG, (uri, referer) -> json(body));
            assertThat(service.proxy("/v3/place/text", "callback=AMap_testCallback", null).contentType()).isEqualTo("application/json;charset=UTF-8");
        }
    }

    @Test void permitsOnlyExactDocumentedIpPathForInitialMapCity() {
        var service = service();
        URI target = service.target("/v3/ip", "output=json");
        assertThat(target.getScheme()).isEqualTo("https");
        assertThat(target.getHost()).isEqualTo("restapi.amap.com");
        assertThat(target.getPath()).isEqualTo("/v3/ip");
        assertThat(target.getQuery()).contains("key=" + WEB_KEY, "jscode=" + SECRET);
        assertThat(service.proxy("/v3/ip/extra", "", null).status()).isEqualTo(404);
    }
    @Test void validRefererKeepsDomainButDoesNotForwardPrivateQueryOrFragment() {
        AtomicReference<String> forwarded = new AtomicReference<>();
        var service = new AmapProxyService(CONFIG, (uri, referer) -> { forwarded.set(referer); return json("{}"); });
        service.proxy("/v3/place/text", "", "http://localhost:8220/index.html?token=private#secret");
        assertThat(forwarded.get()).isEqualTo("http://localhost:8220/index.html");
        for (String value : List.of("file:///etc/passwd", "https://user:pass@example.com/", "https://site.example/\r\nInjected:yes", "//site.example/", "http://site.example:99999/")) {
            assertThat(AmapProxyService.safeReferer(value)).isNull();
        }
    }

    @Test void failuresRedirectsAndUnexpectedBodiesCannotLeakUpstreamCredentials() {
        List<AmapProxyService.Transport> transports = new ArrayList<>();
        transports.add((uri, referer) -> { throw new IOException(uri.toString()); });
        transports.add((uri, referer) -> new AmapProxyService.Upstream(302, "text/plain", null, bytes(uri.toString())));
        transports.add((uri, referer) -> new AmapProxyService.Upstream(500, "application/json", null, bytes(uri.toString())));
        transports.add((uri, referer) -> new AmapProxyService.Upstream(200, "text/html", null, bytes("<html>upstream failure</html>")));
        transports.add((uri, referer) -> json("{\"debug\":\"" + SECRET + "\"}"));
        transports.add((uri, referer) -> new AmapProxyService.Upstream(200, "application/json", "gzip", bytes("compressed")));
        transports.add((uri, referer) -> new AmapProxyService.Upstream(200, "application/json", null, new byte[AmapProxyService.MAX_BODY_BYTES + 1]));
        for (var transport : transports) {
            var result = new AmapProxyService(CONFIG, transport).proxy("/v3/place/text", "", null);
            assertThat(result.status()).isEqualTo(502);
            assertThat(new String(result.body(), StandardCharsets.UTF_8)).doesNotContain(SECRET, WEB_KEY, "https://", "upstream failure", "IOException");
        }
    }

    @Test void preservesThreadInterruptWithoutLeakingErrorText() {
        var service = new AmapProxyService(CONFIG, (uri, referer) -> { throw new InterruptedException(uri.toString()); });
        try {
            assertThat(service.proxy("/v3/place/text", "", null).status()).isEqualTo(502);
            assertThat(Thread.currentThread().isInterrupted()).isTrue();
        } finally { Thread.interrupted(); }
    }

    @Test void bodySubscriberCancelsAsSoonAsLimitIsExceeded() {
        var subscriber = new AmapProxyService.LimitedBodySubscriber(4);
        AtomicBoolean cancelled = new AtomicBoolean();
        subscriber.onSubscribe(new Flow.Subscription() {
            public void request(long n) { }
            public void cancel() { cancelled.set(true); }
        });
        subscriber.onNext(List.of(ByteBuffer.wrap(bytes("123")), ByteBuffer.wrap(bytes("45"))));
        assertThat(cancelled.get()).isTrue();
        assertThatThrownBy(() -> subscriber.getBody().toCompletableFuture().join()).hasCauseInstanceOf(IOException.class);
    }

    @Test void bodySubscriberPreservesDataWithinLimit() {
        var subscriber = new AmapProxyService.LimitedBodySubscriber(4);
        subscriber.onSubscribe(new Flow.Subscription() { public void request(long n) { } public void cancel() { } });
        subscriber.onNext(List.of(ByteBuffer.wrap(bytes("12")), ByteBuffer.wrap(bytes("34"))));
        subscriber.onComplete();
        assertThat(subscriber.getBody().toCompletableFuture().join()).isEqualTo(bytes("1234"));
    }

    @Test void controllerForwardsOnlyGetAndDoesNotExposeUpstreamHeadersOrQuery() throws Exception {
        AtomicReference<URI> target = new AtomicReference<>();
        var service = new AmapProxyService(CONFIG, (uri, referer) -> { target.set(uri); return json("{\"status\":\"1\"}"); });
        MockMvc mvc = MockMvcBuilders.standaloneSetup(new AmapController(service)).build();
        mvc.perform(get("/api/maps/amap/_AMapService/v3/place/text?keywords=campus&key=other").contextPath("/api"))
                .andExpect(status().isOk()).andExpect(content().json("{\"status\":\"1\"}"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().doesNotExist("Location")).andExpect(header().doesNotExist("Set-Cookie"));
        assertThat(target.get().getQuery()).contains("key=" + WEB_KEY, "jscode=" + SECRET).doesNotContain("other");
        mvc.perform(post("/maps/amap/_AMapService/v3/place/text")).andExpect(status().isMethodNotAllowed());
        mvc.perform(get("/maps/amap/_AMapService/other/path")).andExpect(status().isNotFound());
    }
}
