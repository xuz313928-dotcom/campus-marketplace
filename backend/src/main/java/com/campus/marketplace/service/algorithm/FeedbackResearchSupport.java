package com.campus.marketplace.service.algorithm;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/** Source-attributed rejected experiment. Never used to score users or activate a model. */
public final class FeedbackResearchSupport {
    private FeedbackResearchSupport() {}
    private static final JsonNode SUMMARY=load();
    private static final JsonNode SCENARIOS=readResource("scenario-verification.json");
    private static JsonNode readResource(String name){
        try(var in=FeedbackResearchSupport.class.getResourceAsStream("/models/"+name)){
            if(in==null)throw new IllegalStateException("Missing verification artifact");
            return new ObjectMapper().readTree(in);
        }catch(Exception ex){throw new IllegalStateException("Cannot read verification artifact",ex);}
    }
    public static JsonNode scenarios(){return SCENARIOS.deepCopy();}
    private static JsonNode load(){
        var bundle=readResource("reputation-feedback-v1.json");
        if(bundle.path("enabled").asBoolean(true)||bundle.path("report").path("deploymentGate").path("passed").asBoolean(true))
            throw new IllegalStateException("Rejected research must not activate a campus model");
        return bundle.path("summary");
    }
    public static JsonNode status(){return SUMMARY.deepCopy();}
}
