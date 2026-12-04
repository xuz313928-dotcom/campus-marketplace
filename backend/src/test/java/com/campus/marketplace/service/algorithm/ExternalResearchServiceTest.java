package com.campus.marketplace.service.algorithm;
import com.campus.marketplace.common.entity.ExternalResearchArtifact;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.repository.ExternalResearchArtifactRepository;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import org.junit.jupiter.api.Test;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.function.Consumer;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

class ExternalResearchServiceTest {
    final ObjectMapper json=new ObjectMapper();
    final ExternalResearchArtifactRepository artifacts=mock(ExternalResearchArtifactRepository.class);
    final ExternalResearchService service=new ExternalResearchService(artifacts,json,mock(com.campus.marketplace.repository.ExternalDeliveryModelStateRepository.class));
    ObjectNode fixture() throws Exception {try(var input=getClass().getResourceAsStream("/external-research-fixture.json")){return (ObjectNode)json.readTree(input);}}
    @Test void studentInferenceUsesFloat32BeforeDoubleThresholdComparison() throws Exception {
        var bundle=fixture();service.validate(bundle);
        assertThat((double)(float).1).isGreaterThan(.1);
        assertThat(service.predict(bundle.path("models").path("student"),bundle.path("verification").path("examples").get(0).path("features"))).isEqualTo(.8);
    }
    @Test void invalidSourceStatisticsAndLateLabelsAreRejected() throws Exception {
        List<Consumer<ObjectNode>> changes=List.of(
            b->((ObjectNode)b.path("provenance").path("sources").get(0)).put("name","wrong.csv"),
            b->((ObjectNode)b.path("provenance").path("sources").get(0)).remove("landingUrl"),
            b->((ObjectNode)b.path("provenance").path("sources").get(0)).put("landingUrl","https://other.example/olist"),
            b->((ObjectNode)b.path("splits").path("test")).put("labelCutoff","2024-04-01T00:00:00"),
            b->((ObjectNode)b.path("provenance").path("sources").get(0)).put("license","CC0"),
            b->((ObjectNode)b.path("provenance").path("sources").get(0)).put("url","https://www.kaggle.com/api/v1/datasets/download/olistbr/brazilian-ecommerce/other/olist_orders_dataset.csv"),
            b->((ObjectNode)b.path("provenance").path("sources").get(0)).put("sha256","not-a-hash"),
            b->((ObjectNode)b.path("dataset")).put("rawItems",241),
            b->((ObjectNode)b.path("dataset")).put("positiveLabels",61).put("negativeLabels",59),
            b->((ObjectNode)b.path("splits").path("train")).putNull("labelCutoff"),
            b->((ObjectNode)b.path("splits").path("validation")).put("labelCutoff","2024-04-01T00:00:00"),
            b->((ObjectNode)b.path("splits").path("train")).put("end","2024-02-01T00:00:00"),
            b->((ObjectNode)b.path("report").path("metrics").path("student")).put("f1",1.1),
            b->b.put("usage","CAMPUS_ACTIVE"));
        for(var change:changes){var bundle=fixture();change.accept(bundle);assertThatThrownBy(()->service.validate(bundle)).isInstanceOf(BusinessException.class);}
        verifyNoInteractions(artifacts);
    }
    @Test void treesMustBeReachableAcyclicAndHaveValidFeatureIndexes() throws Exception {
        for(String kind:List.of("cycle","shared","unreachable","badIndex","mismatch","nonNumeric")){
            var bundle=fixture();var nodes=(ArrayNode)bundle.path("models").path("student").path("nodes");
            switch(kind){
                case "cycle" -> ((ObjectNode)nodes.get(0)).put("left",0);
                case "shared" -> ((ObjectNode)nodes.get(0)).put("right",1);
                case "unreachable" -> nodes.addObject().put("value",.3);
                case "badIndex" -> ((ObjectNode)nodes.get(0)).put("featureIndex",1);
                case "mismatch" -> ((ObjectNode)bundle.path("verification").path("examples").get(0)).put("studentProbability",.2);
                case "nonNumeric" -> ((ObjectNode)bundle.path("verification").path("examples").get(0).path("features")).put("quantity","0.1");
            }
            assertThatThrownBy(()->service.validate(bundle)).as(kind).isInstanceOf(BusinessException.class);
        }
    }
    @Test void importIsDigestIdempotentAndPreservesProvenanceText() throws Exception {
        when(artifacts.findByArtifactSha256(anyString())).thenReturn(Optional.empty());
        when(artifacts.saveAndFlush(any())).thenAnswer(call->{var a=(ExternalResearchArtifact)call.getArgument(0);a.setId(17L);return a;});
        var bundle=fixture();var result=service.importBundle(bundle,7L);
        var saved=org.mockito.ArgumentCaptor.forClass(ExternalResearchArtifact.class);verify(artifacts).saveAndFlush(saved.capture());
        assertThat(saved.getValue().getUsage()).isEqualTo("RESEARCH_ONLY");assertThat(saved.getValue().getSourceType()).isEqualTo(ExternalResearchService.SOURCE);
        assertThat(saved.getValue().getImportedBy()).isEqualTo(7L);assertThat(result.path("activeForCampusRisk").asBoolean()).isFalse();
        assertThat(result.path("bundle").path("provenance").path("sources").get(0).path("fetchedAt").asText()).isEqualTo("2026-12-03T18:59:17.871993+00:00");
        when(artifacts.findByArtifactSha256(result.path("artifactSha256").asText())).thenReturn(Optional.of(saved.getValue()));
        assertThat(service.importBundle(bundle,8L).path("recordId").asLong()).isEqualTo(17L);verify(artifacts,times(1)).saveAndFlush(any());
    }
    @Test void emptyStatusAndMissingExportVerifyAreExplicit() {
        assertThat(service.status().path("available").asBoolean()).isFalse();assertThat(service.status().path("activeForCampusRisk").asBoolean()).isFalse();
        assertThatThrownBy(service::exportBundle).isInstanceOf(BusinessException.class).hasMessageContaining("尚未导入");
        assertThatThrownBy(service::verify).isInstanceOf(BusinessException.class).hasMessageContaining("尚未导入");
    }
    @Test void realLocallyTrainedBundleMatchesNodeDigestAndFloat32Inference() throws Exception {
        Path path=Path.of("..","cloudflare",".runtime","external-olist","bundle.json").toAbsolutePath().normalize();assumeTrue(Files.exists(path));
        checkRealArtifact(path);
        String configured=System.getProperty("external.delivery.bundle");if(configured!=null)checkRealArtifact(Path.of(configured).toAbsolutePath().normalize());
    }
    void checkRealArtifact(Path path) throws Exception {
        var bundle=json.readTree(Files.readString(path));service.validate(bundle);
        Path runtime=Path.of("..","cloudflare","src","delivery-model.mjs").toAbsolutePath().normalize();
        var process=new ProcessBuilder("node","--input-type=module","-e","import fs from 'node:fs';import crypto from 'node:crypto';const {predictDeliveryStudent}=await import(process.argv[2]);const b=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));process.stdout.write(JSON.stringify({sha:crypto.createHash('sha256').update(JSON.stringify(b)).digest('hex'),predictions:(b.serving?.cases||[]).map(c=>predictDeliveryStudent(b.models.student,c.features))}));",path.toString(),runtime.toUri().toString()).redirectErrorStream(true).start();
        String output=new String(process.getInputStream().readAllBytes(),StandardCharsets.UTF_8);assertThat(process.waitFor()).withFailMessage(output).isZero();var expected=json.readTree(output);
        assertThat(service.artifactSha256(bundle)).isEqualTo(expected.path("sha").asText());
        if(bundle.path("schemaVersion").asInt()==2){
            assertThat(service.eligibility(bundle).path("eligible").asBoolean()).isTrue();var cases=bundle.path("serving").path("cases");assertThat(cases.size()).isEqualTo(20);
            for(int i=0;i<cases.size();i++)assertThat(service.predict(bundle.path("models").path("student"),cases.get(i).path("features"))).isCloseTo(expected.path("predictions").get(i).asDouble(),within(1e-12));
        }
    }
}