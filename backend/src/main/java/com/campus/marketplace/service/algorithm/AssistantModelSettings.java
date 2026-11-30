package com.campus.marketplace.service.algorithm;
import com.fasterxml.jackson.annotation.JsonIgnore;
public record AssistantModelSettings(String providerName,String endpoint,String model,@JsonIgnore String apiKey,
                                     boolean jsonMode,boolean enabled,String revision,boolean tested) {
    public static AssistantModelSettings environment(AlgorithmProperties p){
        return new AssistantModelSettings("服务器配置",p.getAssistantEndpoint(),p.getAssistantModel(),p.getAssistantApiKey(),true,p.isAssistantEnabled(),"ENVIRONMENT",false);
    }
    public boolean complete(){return ModelEndpointPolicy.validSyntax(endpoint)&&apiKey!=null&&!apiKey.isBlank()&&model!=null&&!model.isBlank();}
    @Override public String toString(){return "AssistantModelSettings[credentials=REDACTED,enabled="+enabled+",revision="+revision+"]";}
}
