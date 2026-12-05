package com.campus.marketplace.service.algorithm;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class FeedbackResearchSupportTest {
    @Test void rejectedPublicFeedbackCannotMasqueradeAsCampusRiskValidation(){
        var s=FeedbackResearchSupport.status();
        assertThat(s.path("trained").asBoolean()).isTrue();
        assertThat(s.path("enabled").asBoolean(true)).isFalse();
        assertThat(s.path("testSamples").asInt()).isEqualTo(16074);
        assertThat(s.path("campusIndependentLabelsAdded").asInt(-1)).isZero();
        assertThat(s.path("deploymentGate").path("passed").asBoolean(true)).isFalse();
        assertThat(s.path("metrics").path("test").path("student").path("falsePositiveRate").asDouble()).isGreaterThan(.2);
    }
    @Test void callerCannotMutateTheFrozenEvidence(){
        ((com.fasterxml.jackson.databind.node.ObjectNode)FeedbackResearchSupport.status()).put("enabled",true);
        assertThat(FeedbackResearchSupport.status().path("enabled").asBoolean()).isFalse();
    }
}
