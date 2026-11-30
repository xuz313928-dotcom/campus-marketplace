package com.campus.marketplace.service.meetup;
import java.time.Clock;
import java.time.ZoneId;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
@Configuration
public class MarketplaceClockConfiguration {
    @Bean @ConditionalOnMissingBean(Clock.class)
    public Clock marketplaceClock() { return Clock.system(ZoneId.of("Asia/Shanghai")); }
}
