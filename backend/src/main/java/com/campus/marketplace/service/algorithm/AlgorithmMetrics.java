package com.campus.marketplace.service.algorithm;
import java.util.*;
public final class AlgorithmMetrics {
    private AlgorithmMetrics(){}
    public record Classification(int tp,int fp,int tn,int fn,double precision,double recall,double f1,double falsePositiveRate) {}
    public static Classification classification(int[] labels,double[] scores,double threshold){
        if(labels.length!=scores.length||labels.length==0)throw new IllegalArgumentException("Empty/mismatched evaluation set");
        int tp=0,fp=0,tn=0,fn=0;
        for(int i=0;i<labels.length;i++){
            if((labels[i]!=0&&labels[i]!=1)||!Double.isFinite(scores[i])||scores[i]<0||scores[i]>1)throw new IllegalArgumentException("Invalid label or score");
            if(scores[i]>=threshold){if(labels[i]==1)tp++;else fp++;}else{if(labels[i]==1)fn++;else tn++;}
        }
        double p=tp+fp==0?0:(double)tp/(tp+fp),r=tp+fn==0?0:(double)tp/(tp+fn);
        return new Classification(tp,fp,tn,fn,p,r,p+r==0?0:2*p*r/(p+r),fp+tn==0?0:(double)fp/(fp+tn));
    }
    public static double brier(int[] outcomes,double[] probabilities){
        if(outcomes.length==0||outcomes.length!=probabilities.length)throw new IllegalArgumentException("Invalid evaluation set");
        double sum=0;for(int i=0;i<outcomes.length;i++){
            if((outcomes[i]!=0&&outcomes[i]!=1)||!Double.isFinite(probabilities[i])||probabilities[i]<0||probabilities[i]>1)
                throw new IllegalArgumentException("Invalid probability or outcome");
            sum+=Math.pow(probabilities[i]-outcomes[i],2);}
        return sum/outcomes.length;
    }
}
