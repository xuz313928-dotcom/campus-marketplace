package com.campus.marketplace.service.algorithm;
import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;
@Getter @Setter @Component
@ConfigurationProperties(prefix="marketplace.algorithms")
public class AlgorithmProperties {
    private double minimumEvidence=3;
    public double validatedMinimumEvidence() {
        if(!Double.isFinite(minimumEvidence)||minimumEvidence<=0)throw new IllegalStateException("有效记录参考门槛必须大于0");
        return minimumEvidence;
    }
    private int minimumTrainingSamples=120;
    private int forestTrees=100;
    private int forestSampleSize=64;
    private boolean assistantEnabled=false;
    private String assistantEndpoint="";
    private String assistantApiKey="";
    private String assistantModel="";
}
