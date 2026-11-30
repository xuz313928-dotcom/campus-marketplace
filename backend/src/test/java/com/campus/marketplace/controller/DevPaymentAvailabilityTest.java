package com.campus.marketplace.controller;

import com.campus.marketplace.controller.dev.DevPaymentController;
import com.campus.marketplace.repository.OrderRepository;
import com.campus.marketplace.repository.UserRepository;
import com.campus.marketplace.service.OrderService;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

class DevPaymentAvailabilityTest {
    private final ApplicationContextRunner context = new ApplicationContextRunner()
            .withBean(OrderService.class, () -> mock(OrderService.class))
            .withBean(OrderRepository.class, () -> mock(OrderRepository.class))
            .withBean(UserRepository.class, () -> mock(UserRepository.class))
            .withUserConfiguration(DevPaymentController.class);

    @Test void developmentProfileAloneDoesNotExposePaymentShortcut() {
        context.withPropertyValues("spring.profiles.active=dev,mysql")
                .run(app -> assertThat(app).doesNotHaveBean(DevPaymentController.class));
    }

    @Test void explicitFalseKeepsPaymentShortcutDisabled() {
        context.withPropertyValues("spring.profiles.active=dev", "marketplace.dev-payment.enabled=false")
                .run(app -> assertThat(app).doesNotHaveBean(DevPaymentController.class));
    }

    @Test void explicitlyEnabledLocalDevelopmentCanRegisterPaymentShortcut() {
        context.withPropertyValues("spring.profiles.active=dev", "marketplace.dev-payment.enabled=true")
                .run(app -> assertThat(app).hasSingleBean(DevPaymentController.class));
    }

    @Test void productionCannotEnablePaymentShortcutEvenWithProperty() {
        context.withPropertyValues("spring.profiles.active=prod", "marketplace.dev-payment.enabled=true")
                .run(app -> assertThat(app).doesNotHaveBean(DevPaymentController.class));
    }
}
