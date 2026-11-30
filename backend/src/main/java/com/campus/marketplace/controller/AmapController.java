package com.campus.marketplace.controller;

import com.campus.marketplace.common.annotation.RateLimit;
import com.campus.marketplace.common.dto.response.ApiResponse;
import com.campus.marketplace.service.maps.AmapProxyService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/maps/amap")
public class AmapController {
    private static final String PROXY_PATH = "/maps/amap/_AMapService";
    private final AmapProxyService proxy;
    public AmapController(AmapProxyService proxy) { this.proxy = proxy; }

    @GetMapping("/config")
    @RateLimit(key = "amap:config", limitType = RateLimit.LimitType.IP, maxRequests = 60, timeWindow = 60)
    public ResponseEntity<ApiResponse<AmapProxyService.PublicConfig>> config() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(ApiResponse.success(proxy.publicConfig()));
    }

    @GetMapping("/_AMapService/**")
    @RateLimit(key = "amap:proxy", limitType = RateLimit.LimitType.IP, maxRequests = 300, timeWindow = 60)
    public ResponseEntity<byte[]> forward(HttpServletRequest request) {
        String prefix = request.getContextPath() + PROXY_PATH;
        String uri = request.getRequestURI();
        // 原始 URI 必须与固定路径精确匹配；不将百分号编码/点段路径规范化为允许路径。
        String path = uri.startsWith(prefix + "/") ? uri.substring(prefix.length()) : "";
        AmapProxyService.ProxyResponse result = proxy.proxy(path, request.getQueryString(), request.getHeader("Referer"));
        return ResponseEntity.status(result.status()).contentType(MediaType.parseMediaType(result.contentType()))
                .cacheControl(CacheControl.noStore()).header("X-Content-Type-Options", "nosniff").body(result.body());
    }
}
