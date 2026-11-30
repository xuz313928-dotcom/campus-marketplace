package com.campus.marketplace.service.algorithm;
import com.campus.marketplace.common.entity.AssistantModelConfig;
import com.campus.marketplace.repository.AssistantModelConfigRepository;
import com.campus.marketplace.service.meetup.CreditPolicy;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.EntityManagerFactory;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.*;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.orm.jpa.*;
import org.springframework.orm.jpa.persistenceunit.PersistenceManagedTypes;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.*;
import org.springframework.transaction.annotation.*;
import javax.sql.DataSource;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
@SpringJUnitConfig(AssistantConfigurationServiceTest.Config.class) @Transactional
class AssistantConfigurationServiceTest {
    static final Path temporary=Path.of(System.getProperty("java.io.tmpdir"),"campus-ai-config-test-"+UUID.randomUUID());
    @Autowired AssistantConfigurationService service;
    @Autowired AssistantModelConfigRepository repository;
    @Autowired AssistantSecretCipher cipher;
    @Autowired AlgorithmProperties properties;
    @Autowired CreditPolicy policy;
    @Autowired MutableClock clock;
    @BeforeEach void reset(){clock.value=Instant.parse("2026-10-22T00:00:00Z");properties.setAssistantEnabled(false);properties.setAssistantApiKey("");properties.setAssistantEndpoint("");properties.setAssistantModel("");}
    String save(String expected,String model,String key){
        return (String)service.saveDraft(new AssistantConfigurationService.Update(expected,"Unit provider","https://model.example/v1/chat/completions",model,key,true),1L).get("revision");
    }
    void pass(String revision){var ticket=service.beginTest(revision);service.finishTest(ticket,new GroundedModelClient.ProbeResult(true,"PASSED","结构与引用通过",12));}
    @Test void draftIsStoredEncryptedAndNeverReturnedInReadViews() throws Exception {
        String revision=save(null,"unit-model","unit-private-key");
        var row=repository.findById("DRAFT").orElseThrow();
        assertThat(row.getEncryptedApiKey()).startsWith("gcm1:").doesNotContain("unit-private-key");
        assertThat(cipher.decrypt(row.getEncryptedApiKey())).isEqualTo("unit-private-key");
        assertThat(new ObjectMapper().findAndRegisterModules().writeValueAsString(service.read())).doesNotContain("unit-private-key","gcm1:");
        assertThat(service.runtimeSettings().enabled()).isFalse();
        assertThat(revision).isNotBlank();
    }
    @Test void blankKeyRetainsPreviousEncryptedSecret(){
        String revision=save(null,"one","unit-private-key"),before=repository.findById("DRAFT").orElseThrow().getEncryptedApiKey();
        save(revision,"two","");
        assertThat(repository.findById("DRAFT").orElseThrow().getEncryptedApiKey()).isEqualTo(before);
    }
    @Test void untestedDraftCannotBeActivated(){
        String revision=save(null,"one","unit-key");
        assertThatThrownBy(()->service.activate(revision,1L)).hasMessageContaining("真实连通测试");
    }
    @Test void failedProbeDoesNotEnableAndDoesNotEraseActiveConfiguration(){
        String first=save(null,"first","unit-key");pass(first);service.activate(first,1L);
        String next=save(first,"second","");var ticket=service.beginTest(next);
        service.finishTest(ticket,new GroundedModelClient.ProbeResult(false,"AUTH_FAILED","鉴权失败",5));
        assertThatThrownBy(()->service.activate(next,1L)).hasMessageContaining("真实连通测试");
        assertThat(service.runtimeSettings().model()).isEqualTo("first");assertThat(service.runtimeSettings().enabled()).isTrue();
    }
    @Test void verifiedActivationSwitchesRuntimeImmediatelyAndPersistsAcrossInstances(){
        String first=save(null,"first","unit-key");pass(first);service.activate(first,1L);
        String next=save(first,"second","");assertThat(service.runtimeSettings().model()).isEqualTo("first");
        pass(next);service.activate(next,2L);
        assertThat(service.runtimeSettings().model()).isEqualTo("second");
        var recreated=new AssistantConfigurationService(repository,new AssistantSecretCipher(temporary.resolve("master.key").toString()),properties,policy);
        assertThat(recreated.runtimeSettings().model()).isEqualTo("second");
        assertThat(recreated.runtimeSettings().apiKey()).isEqualTo("unit-key");
    }
    @Test void staleConfigRevisionCannotOverwriteAnotherSave(){
        String first=save(null,"first","unit-key"),next=save(first,"second","");
        assertThatThrownBy(()->save(first,"old","")).hasMessageContaining("配置已被修改");
        assertThat(repository.findById("DRAFT").orElseThrow().getRevision()).isEqualTo(next);
    }
    @Test void lateProbeCannotValidateAChangedDraft(){
        String first=save(null,"first","unit-key");var ticket=service.beginTest(first);
        String next=save(first,"second","");
        assertThatThrownBy(()->service.finishTest(ticket,new GroundedModelClient.ProbeResult(true,"PASSED","旧结果",10))).hasMessageContaining("旧测试结果未应用");
        assertThatThrownBy(()->service.activate(next,1L)).hasMessageContaining("真实连通测试");
    }
    @Test void laterProbeAttemptWinsOverEarlierAttempt(){
        String revision=save(null,"first","unit-key");var old=service.beginTest(revision);var fresh=service.beginTest(revision);
        service.finishTest(fresh,new GroundedModelClient.ProbeResult(false,"AUTH_FAILED","新测试失败",5));
        assertThatThrownBy(()->service.finishTest(old,new GroundedModelClient.ProbeResult(true,"PASSED","旧测试成功",4))).hasMessageContaining("旧测试结果未应用");
        assertThatThrownBy(()->service.activate(revision,1L)).hasMessageContaining("真实连通测试");
    }
    @Test void successfulProbeExpiresAfterThirtyMinutes(){
        String revision=save(null,"first","unit-key");pass(revision);
        assertThat(((Map<?,?>)service.read().get("draft")).get("activationRemainingMs")).isEqualTo(30*60*1000L);
        clock.value=clock.value.plusSeconds(31*60);
        var draft=(Map<?,?>)service.read().get("draft");
        assertThat(draft.get("canActivate")).isEqualTo(false);assertThat(draft.get("activationRemainingMs")).isEqualTo(0L);
        assertThatThrownBy(()->service.activate(revision,1L)).hasMessageContaining("30分钟");
    }
    @Test void disableOverridesEnvironmentAndKeepsKeyForExplicitReactivation(){
        String revision=save(null,"first","unit-key");pass(revision);service.activate(revision,1L);
        service.disable(revision,2L);
        assertThat(service.runtimeSettings().enabled()).isFalse();
        assertThat(service.runtimeSettings().apiKey()).isEmpty();
        assertThat(cipher.decrypt(repository.findById("ACTIVE").orElseThrow().getEncryptedApiKey())).isEqualTo("unit-key");
        properties.setAssistantEnabled(true);assertThat(service.runtimeSettings().enabled()).isFalse();
    }
    @Test void incompleteDraftCannotStartProviderRequest(){
        var value=service.saveDraft(new AssistantConfigurationService.Update(null,"","","","",true),1L);
        assertThatThrownBy(()->service.beginTest((String)value.get("revision"))).hasMessageContaining("未配置完整");
    }
    @Test void environmentConfigurationCanBeDisabledWhenCredentialStoreIsUnavailable(){
        properties.setAssistantEnabled(true);properties.setAssistantApiKey("environment-unit-secret");
        properties.setAssistantEndpoint("https://model.example/v1/chat/completions");properties.setAssistantModel("unit-model");
        var unavailable=mock(AssistantSecretCipher.class);
        when(unavailable.encrypt(anyString())).thenThrow(new IllegalStateException("credential store unavailable"));
        when(unavailable.decrypt(anyString())).thenThrow(new IllegalStateException("credential store unavailable"));
        var recovery=new AssistantConfigurationService(repository,unavailable,properties,policy);
        recovery.disable("ENVIRONMENT",1L);
        assertThat(recovery.runtimeSettings().enabled()).isFalse();
        assertThat(recovery.runtimeSettings().apiKey()).isEmpty();
        assertThat(properties.getAssistantApiKey()).isEqualTo("environment-unit-secret");
        verifyNoInteractions(unavailable);
    }
    @Test void disablingCorruptedActiveSecretRestoresFixedGuidanceWithoutDecrypting(){
        String revision=save(null,"first","unit-key");pass(revision);service.activate(revision,1L);
        var row=repository.findById("ACTIVE").orElseThrow();row.setEncryptedApiKey("unreadable-ciphertext");repository.saveAndFlush(row);
        assertThatThrownBy(service::runtimeSettings).hasMessageContaining("无法解密");
        service.disable(revision,2L);
        assertThat(service.runtimeSettings().enabled()).isFalse();assertThat(service.runtimeSettings().apiKey()).isEmpty();
        assertThat(repository.findById("ACTIVE").orElseThrow().getEncryptedApiKey()).isEqualTo("unreadable-ciphertext");
        var model=new GroundedModelClient(properties,new ObjectMapper(),service,new ModelEndpointPolicy());
        assertThat(model.availability().get("reason")).asString().contains("尚未启用").doesNotContain("无法读取");
        assertThat(model.configured()).isFalse();
    }
    @Test void activationWindowUsesServerTimeAndNeverExtendsToFutureTests(){
        String revision=save(null,"first","unit-key");pass(revision);
        clock.value=clock.value.plusSeconds(1799);
        assertThat(((Map<?,?>)service.read().get("draft")).get("activationRemainingMs")).isEqualTo(1000L);
        clock.value=clock.value.plusSeconds(1);
        assertThat(((Map<?,?>)service.read().get("draft")).get("canActivate")).isEqualTo(false);
        assertThatThrownBy(()->service.activate(revision,1L)).hasMessageContaining("30分钟");
        clock.value=clock.value.minusSeconds(1801);
        assertThat(((Map<?,?>)service.read().get("draft")).get("activationRemainingMs")).isEqualTo(0L);
    }
    static class MutableClock extends Clock {
        Instant value=Instant.parse("2026-10-22T00:00:00Z");
        public ZoneId getZone(){return ZoneId.of("Asia/Shanghai");}
        public Clock withZone(ZoneId zone){return Clock.fixed(value,zone);}
        public Instant instant(){return value;}
    }
    @Configuration @EnableTransactionManagement
    @EnableJpaRepositories(basePackageClasses=AssistantModelConfigRepository.class,
        includeFilters=@ComponentScan.Filter(type=FilterType.ASSIGNABLE_TYPE,classes=AssistantModelConfigRepository.class))
    static class Config {
        @Bean DataSource dataSource(){return new DriverManagerDataSource("jdbc:h2:mem:assistant-config;MODE=MySQL;DB_CLOSE_DELAY=-1","sa","");}
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource source){
            var factory=new LocalContainerEntityManagerFactoryBean();factory.setDataSource(source);factory.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
            factory.setManagedTypes(PersistenceManagedTypes.of(AssistantModelConfig.class.getName()));
            factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto","create-drop","hibernate.cache.use_second_level_cache","false"));return factory;
        }
        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory factory){return new JpaTransactionManager(factory);}
        @Bean MutableClock clock(){return new MutableClock();}
        @Bean CreditPolicy policy(MutableClock clock){return new CreditPolicy(clock);}
        @Bean AlgorithmProperties properties(){return new AlgorithmProperties();}
        @Bean AssistantSecretCipher cipher(){return new AssistantSecretCipher(temporary.resolve("master.key").toString());}
        @Bean AssistantConfigurationService service(AssistantModelConfigRepository repository,AssistantSecretCipher cipher,AlgorithmProperties properties,CreditPolicy policy){return new AssistantConfigurationService(repository,cipher,properties,policy);}
    }
}
