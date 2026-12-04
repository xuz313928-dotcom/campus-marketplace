package com.campus.marketplace.service.algorithm;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.repository.*;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import org.junit.jupiter.api.Test;
import java.util.List;
import java.util.function.Consumer;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
class ExternalDeliveryV2Test {
    final ObjectMapper json=new ObjectMapper();
    final ExternalResearchService service=new ExternalResearchService(mock(ExternalResearchArtifactRepository.class),json,mock(ExternalDeliveryModelStateRepository.class));
    ObjectNode fixture() throws Exception {return (ObjectNode)json.readTree(getClass().getResourceAsStream("/external-delivery-v2-fixture.json"));}
    @Test void residualTreeInferenceMatchesFloat32AndClipsOnlyTheFinalOutput() throws Exception {
        var bundle=fixture();service.validate(bundle);var model=bundle.path("models").path("student");var features=(ObjectNode)bundle.path("serving").path("cases").get(0).path("features").deepCopy();
        assertThat(service.predict(model,features)).isEqualTo(.8);features.put("estimatedDays",0);assertThat(service.predict(model,features)).isCloseTo(.3,within(1e-14));
        ((ObjectNode)model).put("baseValue",2);assertThat(service.predict(model,features)).isEqualTo(1);((ObjectNode)model).put("baseValue",-2);assertThat(service.predict(model,features)).isZero();
        features.put("estimatedDays",1e40);assertThatThrownBy(()->service.predict(model,features)).isInstanceOf(BusinessException.class);
    }
    @Test void activationEligibilityIsComputedFromBothHeldOutComparisonsNotSubmittedFlags() throws Exception {
        var bundle=fixture();assertThat(service.eligibility(bundle).path("eligible").asBoolean()).isTrue();assertThat(service.eligibility(bundle).path("level").asText()).isEqualTo("ASSISTIVE_EXTERNAL_ONLY");
        assertThat(service.eligibility(bundle).path("strictCIPassed").asBoolean()).isFalse();
        List<Consumer<ObjectNode>> changes=List.of(
            b->((ObjectNode)b.path("report").path("metrics").path("student")).put("brier",.25),
            b->((ObjectNode)b.path("report").path("validationMetrics").path("student")).put("rocAuc",.59),
            b->((ObjectNode)b.path("report").path("metrics").path("student")).put("prAuc",.59),
            b->((ObjectNode)b.path("report").path("previousStudent")).remove("validationMetrics"),
            b->((ObjectNode)b.path("splits").path("validation")).put("samples",999));
        for(var change:changes){var bad=fixture();((ObjectNode)bad.path("report").path("deploymentEligibility").path("assistive")).put("passed",true);change.accept(bad);assertThat(service.eligibility(bad).path("eligible").asBoolean()).isFalse();}
    }
    @Test void ensembleCapsResidualValuesAndServingScopeAreValidated() throws Exception {
        List<Consumer<ObjectNode>> changes=List.of(
            b->((ObjectNode)b.path("models").path("student")).put("learningRate",0),
            b->((ArrayNode)b.path("models").path("student").path("featureNames")).set(0,json.getNodeFactory().textNode("orderValue")),
            b->((ObjectNode)b.path("models").path("student").path("trees").get(0).path("nodes").get(1)).put("value",1e7),
            b->((ObjectNode)b.path("models").path("student").path("trees").get(0).path("nodes").get(0)).put("left",0),
            b->((ObjectNode)b.path("serving")).put("domain","CAMPUS_RISK"),
            b->((ObjectNode)b.path("serving").path("cases").get(0)).put("observedAt","2023-01-01T00:00:00"),
            b->((ObjectNode)b.path("serving").path("cases").get(1)).put("id","case_0"));
        for(var change:changes){var bad=fixture();change.accept(bad);assertThatThrownBy(()->service.validate(bad)).isInstanceOf(BusinessException.class);}
        var bundle=fixture();var model=(ObjectNode)bundle.path("models").path("student");var trees=(ArrayNode)model.path("trees");var tree=trees.get(0).deepCopy();for(int i=1;i<129;i++)trees.add(tree.deepCopy());
        assertThatThrownBy(()->ExternalDeliveryModelSupport.validate(model,2)).isInstanceOf(BusinessException.class).hasMessageContaining("数量");
    }
    @Test void perTreeNodeTotalNodeAndDepthLimitsAreEnforcedIndependently() throws Exception {
        var model=(ObjectNode)fixture().path("models").path("student");var trees=(ArrayNode)model.path("trees");trees.removeAll();
        var full=json.createObjectNode().put("root",0);var nodes=full.putArray("nodes");
        for(int i=0;i<63;i++){if(i<31)nodes.addObject().put("featureIndex",1).put("threshold",.1).put("left",2*i+1).put("right",2*i+2);else nodes.addObject().put("value",-.2);}
        for(int i=0;i<64;i++)trees.add(full.deepCopy());
        assertThatThrownBy(()->ExternalDeliveryModelSupport.validate(model,2)).isInstanceOf(BusinessException.class).hasMessageContaining("总节点");
        trees.removeAll();nodes.addObject().put("value",0);trees.add(full);
        assertThatThrownBy(()->ExternalDeliveryModelSupport.validate(model,2)).isInstanceOf(BusinessException.class).hasMessageContaining("规模");
        trees.removeAll();var chain=json.createObjectNode().put("root",0);var chainNodes=chain.putArray("nodes");
        for(int i=0;i<19;i++){if(i%2==0&&i<18)chainNodes.addObject().put("featureIndex",1).put("threshold",.1).put("left",i+1).put("right",i+2);else chainNodes.addObject().put("value",-.2);}
        trees.add(chain);assertThatThrownBy(()->ExternalDeliveryModelSupport.validate(model,2)).isInstanceOf(BusinessException.class).hasMessageContaining("深度");
    }

    @Test void fifteenPhysicalFeaturesRequireExactlySixCompleteOfficialSources() throws Exception {
        var bundle=(ObjectNode)json.readTree(getClass().getResourceAsStream("/external-delivery-physical-v2-fixture.json"));service.validate(bundle);assertThat(service.eligibility(bundle).path("eligible").asBoolean()).isTrue();
        assertThat(service.predict(bundle.path("models").path("student"),bundle.path("serving").path("cases").get(0).path("features"))).isEqualTo(.8);
        var incomplete=bundle.deepCopy();((ArrayNode)incomplete.path("provenance").path("sources")).remove(5);assertThatThrownBy(()->service.validate(incomplete)).isInstanceOf(BusinessException.class).hasMessageContaining("六份");
        var bad=bundle.deepCopy();((ObjectNode)bad.path("provenance").path("sources").get(2)).put("name","other.csv");var invalidName=bad;assertThatThrownBy(()->service.validate(invalidName)).isInstanceOf(BusinessException.class);
        bad=bundle.deepCopy();((ObjectNode)bad.path("provenance").path("sources").get(3)).put("license","CC0");var invalidLicense=bad;assertThatThrownBy(()->service.validate(invalidLicense)).isInstanceOf(BusinessException.class);
        var missingFeature=bundle.deepCopy();((ObjectNode)missingFeature.path("serving").path("cases").get(0).path("features")).remove("distanceKm");assertThatThrownBy(()->service.validate(missingFeature)).isInstanceOf(BusinessException.class);
    }

    @Test void physicalRankingGateRequiresRealCoverageAndInRangeRankingButNotCalibrationGain() throws Exception {
        var bundle=(ObjectNode)json.readTree(getClass().getResourceAsStream("/external-delivery-physical-v2-fixture.json"));
        assertThat(service.eligibility(bundle).path("eligible").asBoolean()).isTrue();assertThat(service.eligibility(bundle).path("mode").asText()).isEqualTo("RANKING_ONLY");
        List<Consumer<ObjectNode>> changes=List.of(
            b->((ObjectNode)b.path("report").path("servingCoverage")).put("inRange",999),
            b->((ObjectNode)b.path("report").path("servingCoverage")).put("total",1001),
            b->((ObjectNode)b.path("report").path("servingCoverage")).put("rate",.9),
            b->((ObjectNode)b.path("report").path("inRangeMetrics").path("student")).put("rocAuc",.59),
            b->((ObjectNode)b.path("report").path("inRangeMetrics").path("student")).put("prAuc",.59));
        for(var change:changes){var bad=bundle.deepCopy();change.accept(bad);assertThat(service.eligibility(bad).path("eligible").asBoolean()).isFalse();}
        ((ObjectNode)bundle.path("report").path("inRangeMetrics").path("student")).put("brier",.99);
        assertThat(service.eligibility(bundle).path("eligible").asBoolean()).isTrue();
    }

}