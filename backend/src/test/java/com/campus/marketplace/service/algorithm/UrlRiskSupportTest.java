package com.campus.marketplace.service.algorithm;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;
import java.util.Map;
import java.nio.file.*;

class UrlRiskSupportTest {
    @Test void sourceGatesAndProtocolShortcutsArePreserved(){
        assertThat(UrlRiskSupport.status()).containsEntry("enabled",true).containsEntry("humanCampusReviews",0).containsEntry("creditImpact",false);
        assertThat(UrlRiskSupport.hash("hello")).isEqualTo(613153351);
        assertThat(UrlRiskSupport.score("https://example.com/docs/page?q=one")).isEqualTo(UrlRiskSupport.score("http://www.example.com/docs/page?q=one"));
        assertThat(UrlRiskSupport.score("file:///etc/passwd")).isNull();
        assertThat(UrlRiskSupport.score("https://example.com:9876/")).isNull();
        assertThat(UrlRiskSupport.normalized("https://user:SECRET@example.com/a?token=PRIVATE")).doesNotContain("SECRET").startsWith("userinfo@example.com/");
        var result=UrlRiskSupport.assess("商品","https://user:SECRET@example.com/a?token=PRIVATE");
        assertThat(result.toString()).doesNotContain("SECRET","PRIVATE","token=");assertThat(result).containsEntry("checked",1);
    }
    @Test void sourceProofIsOriginalExternalAnnotationAndNotCampusLabels(){
        var proof=UrlRiskSupport.proof();assertThat(proof.path("checks").asInt()).isEqualTo(120);assertThat(proof.path("humanCampusReviews").asInt()).isZero();
        for(var row:proof.path("rows")){assertThat(row.path("labelSource").asText()).isEqualTo("ORIGINAL_PHRESHPHISH_ANNOTATION");assertThat(row.path("sourceSampleId").asText()).hasSize(64);}
    }
    @Test void optionalPrivateSourceParity() throws Exception {
        String filename=System.getProperty("urlRiskParity");if(filename==null)return;
        var rows=new ObjectMapper().readTree(Files.readString(Path.of(filename)));int count=0;
        for(var row:rows){Double actual=UrlRiskSupport.score(row.path("url").asText());if(actual!=null){assertThat(actual).isCloseTo(row.path("score").asDouble(),within(1e-6));count++;}}
        assertThat(count).isGreaterThanOrEqualTo(100);
    }
}
