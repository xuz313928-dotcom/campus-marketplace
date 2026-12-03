package com.campus.marketplace.repository;
import com.campus.marketplace.common.entity.ExternalResearchArtifact;
import com.campus.marketplace.service.algorithm.ExternalResearchService;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.*;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.orm.jpa.*;
import org.springframework.orm.jpa.persistenceunit.PersistenceManagedTypes;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import javax.sql.DataSource;
import java.time.Instant;
import java.util.Map;
import static org.assertj.core.api.Assertions.*;

@SpringJUnitConfig(ExternalResearchArtifactRepositoryTest.Config.class) @Transactional
class ExternalResearchArtifactRepositoryTest {
    @Autowired ExternalResearchArtifactRepository repository;
    @Autowired ExternalResearchService service;
    @Autowired ObjectMapper json;
    @PersistenceContext EntityManager em;
    @Test void actualMigrationPersistsTheArtifactIdempotentlyWithoutRiskModelTables() throws Exception {
        var bundle=json.readTree(getClass().getResourceAsStream("/external-research-fixture.json"));
        var imported=service.importBundle(bundle,7L);em.flush();em.clear();
        var status=service.status();assertThat(status.path("recordId").asLong()).isEqualTo(imported.path("recordId").asLong());
        assertThat(status.path("activeForCampusRisk").asBoolean()).isFalse();assertThat(status.path("bundle").path("usage").asText()).isEqualTo("RESEARCH_ONLY");
        assertThat(service.importBundle(bundle,8L).path("recordId").asLong()).isEqualTo(imported.path("recordId").asLong());assertThat(repository.count()).isEqualTo(1);
        var stored=repository.findFirstByOrderByIdDesc().orElseThrow();assertThat(stored.getImportedBy()).isEqualTo(7L);assertThat(stored.getUsage()).isEqualTo("RESEARCH_ONLY");
        assertThat(service.exportBundle().path("provenance").path("sources").get(0).path("fetchedAt").asText()).isEqualTo("2026-12-03T18:59:17.871993+00:00");
        assertThat(service.verify().path("passed").asBoolean()).isTrue();assertThat(service.verify().path("checked").asInt()).isEqualTo(1);
        Number riskTables=(Number)em.createNativeQuery("select count(*) from information_schema.tables where lower(table_name) in ('t_risk_model','t_risk_assessment')").getSingleResult();assertThat(riskTables.intValue()).isZero();
    }
    @Test void databaseEnforcesDigestIdempotency() {
        var a=artifact("RESEARCH_ONLY");var b=artifact("RESEARCH_ONLY");repository.saveAndFlush(a);
        assertThatThrownBy(()->repository.saveAndFlush(b)).isInstanceOf(DataIntegrityViolationException.class);
    }
    @Test void migrationRejectsCampusActivationUsage() {
        assertThatThrownBy(()->repository.saveAndFlush(artifact("CAMPUS_ACTIVE"))).isInstanceOf(DataIntegrityViolationException.class);
    }
    ExternalResearchArtifact artifact(String usage){
        var a=new ExternalResearchArtifact();a.setSourceType(ExternalResearchService.SOURCE);a.setUsage(usage);a.setArtifactSha256("a".repeat(64));a.setBundleJson("{}");a.setImportedBy(7L);a.setImportedAt(Instant.now());return a;
    }
    @Configuration @EnableJpaRepositories(basePackageClasses=ExternalResearchArtifactRepository.class,
        includeFilters=@ComponentScan.Filter(type=FilterType.ASSIGNABLE_TYPE,classes=ExternalResearchArtifactRepository.class))
    static class Config {
        @Bean DataSource dataSource(){
            var source=new DriverManagerDataSource("jdbc:h2:mem:external-research;MODE=PostgreSQL;DB_CLOSE_DELAY=-1","sa","");
            new ResourceDatabasePopulator(new ClassPathResource("db/migration/V20261204__external_research_artifacts.sql")).execute(source);return source;
        }
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource source){
            var factory=new LocalContainerEntityManagerFactoryBean();factory.setDataSource(source);factory.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
            factory.setManagedTypes(PersistenceManagedTypes.of(ExternalResearchArtifact.class.getName()));factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto","validate","hibernate.cache.use_second_level_cache","false","hibernate.cache.use_query_cache","false"));return factory;
        }
        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory factory){return new JpaTransactionManager(factory);}
        @Bean ObjectMapper json(){return new ObjectMapper();}
        @Bean ExternalResearchService service(ExternalResearchArtifactRepository repository,ObjectMapper json){return new ExternalResearchService(repository,json);}
    }
}