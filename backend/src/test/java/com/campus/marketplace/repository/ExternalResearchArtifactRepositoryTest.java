package com.campus.marketplace.repository;
import com.campus.marketplace.common.entity.ExternalResearchArtifact;
import com.campus.marketplace.common.entity.ExternalDeliveryModelState;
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
    @Test void deliveryServicePersistsActivationSwitchRollbackAndDisableWithRevision() throws Exception {
        assertThat(service.cases().path("code").asText()).isEqualTo("NOT_ACTIVATED");
        var bundle=json.readTree(getClass().getResourceAsStream("/external-delivery-v2-fixture.json"));
        long first=service.importBundle(bundle,7L).path("recordId").asLong();var activated=service.activate(first,0L,7L);
        assertThat(activated.path("enabled").asBoolean()).isTrue();assertThat(activated.path("revision").asLong()).isEqualTo(1);assertThat(activated.path("activeForCampusRisk").asBoolean()).isFalse();
        var cases=service.cases();assertThat(cases.path("items").size()).isEqualTo(20);assertThat(cases.path("featureDefinitions").size()).isEqualTo(10);assertThat(cases.path("items").get(0).has("observedLabel")).isFalse();
        var prediction=service.predictRequest(json.createObjectNode().put("caseId","case_0").put("expectedRevision",1));assertThat(prediction.path("available").asBoolean()).isTrue();assertThat(prediction.path("probability").asDouble()).isEqualTo(.8);assertThat(prediction.path("score").asDouble()).isEqualTo(.8);assertThat(prediction.path("usage").asText()).isEqualTo("PRIORITIZATION_ONLY");assertThat(prediction.path("scoreKind").asText()).isEqualTo("UNCALIBRATED_MODEL_SCORE");assertThat(prediction.path("calibrationStatus").asText()).isEqualTo("NO_IN_RANGE_PROBABILITY_GAIN");assertThat(prediction.path("case").path("observedLabel").asInt()).isZero();assertThat(prediction.path("model").path("artifactSha256").asText()).hasSize(64);
        assertThatThrownBy(()->service.predictRequest(json.createObjectNode().put("caseId","case_0").put("expectedRevision",0))).isInstanceOf(ExternalResearchService.StateConflict.class);
        ((com.fasterxml.jackson.databind.node.ObjectNode)bundle).put("createdAt","2026-12-04T00:00:00Z");long second=service.importBundle(bundle,7L).path("recordId").asLong();
        assertThat(service.activate(second,1L,7L).path("revision").asLong()).isEqualTo(2);assertThat(service.activate(first,2L,7L).path("recordId").asLong()).isEqualTo(first);
        assertThat(service.disable(3L,7L).path("revision").asLong()).isEqualTo(4);assertThat(service.models().path("active").path("recordId").isNull()).isTrue();
        assertThat(service.predictRequest(json.createObjectNode().put("caseId","case_0")).path("code").asText()).isEqualTo("NOT_ACTIVATED");
        assertThatThrownBy(()->service.activate(first,3L,7L)).isInstanceOf(ExternalResearchService.StateConflict.class);
        var v1=json.readTree(getClass().getResourceAsStream("/external-research-fixture.json"));long old=service.importBundle(v1,7L).path("recordId").asLong();assertThatThrownBy(()->service.activate(old,4L,7L)).isInstanceOf(ExternalResearchService.StateConflict.class);
    }
    @Test void manualDeliveryFeaturesNeverInventMissingValuesOrClipOutOfRangeInputs() throws Exception {
        var bundle=json.readTree(getClass().getResourceAsStream("/external-delivery-v2-fixture.json"));long id=service.importBundle(bundle,7L).path("recordId").asLong();service.activate(id,0L,7L);
        var features=(com.fasterxml.jackson.databind.node.ObjectNode)bundle.path("serving").path("cases").get(0).path("features").deepCopy();
        var request=json.createObjectNode().put("domain","OLIST_DELIVERY").put("expectedRevision",1);request.set("features",features);
        assertThat(service.predictRequest(request).path("available").asBoolean()).isTrue();features.remove("estimatedDays");var missing=service.predictRequest(request);assertThat(missing.path("code").asText()).isEqualTo("MISSING_FEATURES");assertThat(missing.has("probability")).isFalse();
        features.put("estimatedDays",101);var outside=service.predictRequest(request);assertThat(outside.path("code").asText()).isEqualTo("OUT_OF_RANGE");assertThat(outside.has("probability")).isFalse();features.put("estimatedDays",.1).put("itemCount",1.5);
        assertThatThrownBy(()->service.predictRequest(request)).isInstanceOf(com.campus.marketplace.common.exception.BusinessException.class);features.put("itemCount",1).put("observedLabel",0);
        assertThatThrownBy(()->service.predictRequest(request)).isInstanceOf(com.campus.marketplace.common.exception.BusinessException.class);features.remove("observedLabel");request.put("domain","CAMPUS_RISK");
        assertThatThrownBy(()->service.predictRequest(request)).isInstanceOf(com.campus.marketplace.common.exception.BusinessException.class);
    }
    @Test void thresholdOneNeverAlertsEvenWhenStudentOutputClipsToOne() throws Exception {
        var bundle=json.readTree(getClass().getResourceAsStream("/external-delivery-v2-fixture.json"));
        ((com.fasterxml.jackson.databind.node.ObjectNode)bundle.path("models").path("student")).put("baseValue",2).put("threshold",1);
        ((com.fasterxml.jackson.databind.node.ObjectNode)bundle.path("verification").path("examples").get(0)).put("studentProbability",1);
        long id=service.importBundle(bundle,7L).path("recordId").asLong();service.activate(id,0L,7L);
        var predicted=service.predictRequest(json.createObjectNode().put("caseId","case_0"));assertThat(predicted.path("probability").asDouble()).isEqualTo(1);assertThat(predicted.path("alert").asBoolean()).isFalse();
    }
    @Test void physicalModelUsesItsOwnFifteenDefinitionsAndBinarySameState() throws Exception {
        var bundle=json.readTree(getClass().getResourceAsStream("/external-delivery-physical-v2-fixture.json"));long id=service.importBundle(bundle,7L).path("recordId").asLong();service.activate(id,0L,7L);
        assertThat(service.cases().path("featureDefinitions").size()).isEqualTo(15);assertThat(service.predictRequest(json.createObjectNode().put("caseId","case_0")).path("available").asBoolean()).isTrue();
        var features=(com.fasterxml.jackson.databind.node.ObjectNode)bundle.path("serving").path("cases").get(0).path("features").deepCopy();var request=json.createObjectNode().put("domain","OLIST_DELIVERY");request.set("features",features);
        features.remove("totalWeightKg");var missing=service.predictRequest(request);assertThat(missing.path("code").asText()).isEqualTo("MISSING_FEATURES");assertThat(missing.path("missingFeatures").get(0).asText()).isEqualTo("totalWeightKg");
        features.put("totalWeightKg",1.2).put("sameState",.5);assertThatThrownBy(()->service.predictRequest(request)).isInstanceOf(com.campus.marketplace.common.exception.BusinessException.class);
        features.put("sameState",1).put("distanceKm",101);assertThat(service.predictRequest(request).path("code").asText()).isEqualTo("OUT_OF_RANGE");
    }
    @Test void rankingOrdersByScoreThenCaseIdAndNeverRevealsLabels() throws Exception {
        assertThat(service.rank(0L).path("code").asText()).isEqualTo("NOT_ACTIVATED");
        var bundle=json.readTree(getClass().getResourceAsStream("/external-delivery-physical-v2-fixture.json"));
        ((com.fasterxml.jackson.databind.node.ObjectNode)bundle.path("serving").path("cases").get(0).path("features")).put("estimatedDays",0);
        long id=service.importBundle(bundle,7L).path("recordId").asLong();service.activate(id,0L,7L);var ranked=service.rank(1L);assertThat(service.rank(null).path("available").asBoolean()).isTrue();
        assertThat(ranked.path("available").asBoolean()).isTrue();assertThat(ranked.path("usage").asText()).isEqualTo("PRIORITIZATION_ONLY");assertThat(ranked.path("items").size()).isEqualTo(20);
        assertThat(ranked.path("items").get(0).path("caseId").asText()).isEqualTo("case_1");assertThat(ranked.path("items").get(19).path("caseId").asText()).isEqualTo("case_0");
        for(int i=0;i<20;i++){var row=ranked.path("items").get(i);assertThat(row.path("rank").asInt()).isEqualTo(i+1);assertThat(row.has("observedLabel")).isFalse();if(i>0)assertThat(row.path("score").asDouble()).isLessThanOrEqualTo(ranked.path("items").get(i-1).path("score").asDouble());}
        assertThat(ranked.toString()).doesNotContain("observedLabel");assertThatThrownBy(()->service.rank(0L)).isInstanceOf(ExternalResearchService.StateConflict.class);service.disable(1L,7L);assertThat(service.rank(2L).path("code").asText()).isEqualTo("NOT_ACTIVATED");
    }
    @Test void outOfRangeRankingCasesAreExcludedWithoutScores() throws Exception {
        var bundle=json.readTree(getClass().getResourceAsStream("/external-delivery-physical-v2-fixture.json"));
        ((com.fasterxml.jackson.databind.node.ObjectNode)bundle.path("serving").path("cases").get(0).path("features")).put("distanceKm",101);
        long id=service.importBundle(bundle,7L).path("recordId").asLong();service.activate(id,0L,7L);var result=service.rank(1L);
        assertThat(result.path("available").asBoolean()).isTrue();assertThat(result.path("items").size()).isEqualTo(19);assertThat(result.path("excluded").size()).isEqualTo(1);assertThat(result.path("excluded").get(0).path("code").asText()).isEqualTo("OUT_OF_RANGE");assertThat(result.path("excluded").get(0).has("score")).isFalse();
    }
    ExternalResearchArtifact artifact(String usage){
        var a=new ExternalResearchArtifact();a.setSourceType(ExternalResearchService.SOURCE);a.setUsage(usage);a.setArtifactSha256("a".repeat(64));a.setBundleJson("{}");a.setImportedBy(7L);a.setImportedAt(Instant.now());return a;
    }
    @Configuration @EnableJpaRepositories(basePackageClasses=ExternalResearchArtifactRepository.class,
        includeFilters=@ComponentScan.Filter(type=FilterType.ASSIGNABLE_TYPE,classes={ExternalResearchArtifactRepository.class,ExternalDeliveryModelStateRepository.class}))
    static class Config {
        @Bean DataSource dataSource(){
            var source=new DriverManagerDataSource("jdbc:h2:mem:external-research;MODE=PostgreSQL;DB_CLOSE_DELAY=-1","sa","");
            new ResourceDatabasePopulator(new ClassPathResource("db/migration/V20261204__external_research_artifacts.sql"),new ClassPathResource("db/migration/V20261204_1__external_delivery_model_state.sql")).execute(source);return source;
        }
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource source){
            var factory=new LocalContainerEntityManagerFactoryBean();factory.setDataSource(source);factory.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
            factory.setManagedTypes(PersistenceManagedTypes.of(ExternalResearchArtifact.class.getName(),ExternalDeliveryModelState.class.getName()));factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto","validate","hibernate.cache.use_second_level_cache","false","hibernate.cache.use_query_cache","false"));return factory;
        }
        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory factory){return new JpaTransactionManager(factory);}
        @Bean ObjectMapper json(){return new ObjectMapper();}
        @Bean ExternalResearchService service(ExternalResearchArtifactRepository repository,ObjectMapper json,ExternalDeliveryModelStateRepository states){return new ExternalResearchService(repository,json,states);}
    }
}