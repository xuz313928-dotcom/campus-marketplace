package com.campus.marketplace.common.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** JS API 公钥和服务端安全码分别保存；不生成包含凭据的 toString。 */
@Component
public final class AmapConfig {
    private final String webKey;
    private final String securityJsCode;

    public AmapConfig(@Value("${AMAP_WEB_KEY:}") String webKey,
                      @Value("${AMAP_SECURITY_JS_CODE:}") String securityJsCode) {
        this.webKey = webKey == null ? "" : webKey.trim();
        this.securityJsCode = securityJsCode == null ? "" : securityJsCode.trim();
    }

    public boolean enabled() {
        return valid(webKey) && valid(securityJsCode);
    }

    private boolean valid(String value) {
        return value.matches("[A-Za-z0-9_-]{16,128}");
    }

    public String webKey() { return webKey; }
    public String securityJsCode() { return securityJsCode; }
}
