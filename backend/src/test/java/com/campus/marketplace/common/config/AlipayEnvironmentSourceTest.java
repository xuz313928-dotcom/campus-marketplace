package com.campus.marketplace.common.config;

import me.paulschwarz.springdotenv.DotenvConfig;
import me.paulschwarz.springdotenv.DotenvPropertySource;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.autoconfigure.context.ConfigurationPropertiesAutoConfiguration;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Properties;
import static org.assertj.core.api.Assertions.assertThat;

class AlipayEnvironmentSourceTest {
    @TempDir Path project;

    @Test void backendFileWinsOverStaleParentFileForTheWholeSigningBundle() throws Exception {
        Path backend = Files.createDirectory(project.resolve("backend"));
        Files.writeString(project.resolve(".env"), "ALIPAY_APP_ID=stale-parent\nALIPAY_PRIVATE_KEY=stale-private\nALIPAY_PUBLIC_KEY=stale-public\n");
        Files.writeString(backend.resolve(".env"), "ALIPAY_APP_ID=current-app\nALIPAY_PRIVATE_KEY=current-private\nALIPAY_PUBLIC_KEY=current-public\nALIPAY_SELLER_ID=current-seller\n");
        Properties settings = new Properties();
        try (var resource = getClass().getResourceAsStream("/.env.properties")) {
            assertThat(resource).isNotNull();
            settings.load(resource);
        }
        // Resolve the shipped setting exactly as the backend launcher working directory does.
        settings.setProperty("directory", backend.resolve(settings.getProperty("directory", ".")).normalize().toString());
        var source = new DotenvPropertySource(new DotenvConfig(settings));
        new ApplicationContextRunner()
            .withConfiguration(AutoConfigurations.of(ConfigurationPropertiesAutoConfiguration.class))
            .withUserConfiguration(AlipayConfig.class)
            .withInitializer(context -> context.getEnvironment().getPropertySources().addFirst(source))
            .withPropertyValues(
                "alipay.app-id=${ALIPAY_APP_ID}",
                "alipay.private-key=${ALIPAY_PRIVATE_KEY}",
                "alipay.alipay-public-key=${ALIPAY_PUBLIC_KEY}",
                "alipay.gateway-url=https://openapi-sandbox.dl.alipaydev.com/gateway.do")
            .run(context -> {
                var config = context.getBean(AlipayConfig.class);
                assertThat(config.getAppId()).isEqualTo("current-app");
                assertThat(config.getPrivateKey()).isEqualTo("current-private");
                assertThat(config.getAlipayPublicKey()).isEqualTo("current-public");
                assertThat(config.getSellerId()).isEqualTo("current-seller");
            });
    }
}
