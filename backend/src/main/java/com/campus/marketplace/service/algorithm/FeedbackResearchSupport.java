package com.campus.marketplace.service.algorithm;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/** Source-attributed rejected experiment. Never used to score users or activate a model. */
public final class FeedbackResearchSupport {
    private FeedbackResearchSupport() {}
    private static final JsonNode SUMMARY=load();
    private static JsonNode load(){
        try(var in=FeedbackResearchSupport.class.getResourceAsStream("/models/reputation-feedback-v1.json")){
            if(in==null)throw new IllegalStateException("Missing feedback research artifact");
            var bundle=new ObjectMapper().readTree(in);
            if(bundle.path("enabled").asBoolean(true)||bundle.path("report").path("deploymentGate").path("passed").asBoolean(true))
                throw new IllegalStateException("Rejected research must not activate a campus model");
            return bundle.path("summary");
        }catch(Exception ex){throw new IllegalStateException("Cannot read feedback research evidence",ex);}
    }
    public static JsonNode status(){return SUMMARY.deepCopy();}
}
