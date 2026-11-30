package com.campus.marketplace.service.algorithm;
import java.util.*;
public final class RiskRules {
    public static final List<String> FEATURES=List.of("cancelRate30d","breachRate30d","counterpartyConcentration30d",
        "orders24h","priceDeviation","creditProbability","creditEvidence");
    public static final List<String> LABELS=List.of("近30日取消率","责任违约占结案交易比例","单一对手成交占比","近24小时建单数",
        "同类同成色成交中位价偏离","历史履约概率","信用证据量");
    public record Hit(String feature,String label,double value,double severity,double weight,String reason) {}
    public record Result(double score,List<Hit> hits,List<String> missing,String calibration) {}
    private RiskRules(){}
    public static Result score(double[] f,int profile){
        if(f.length!=FEATURES.size())throw new IllegalArgumentException("Feature schema mismatch");
        double[] weights=profile==1?new double[]{1,3,1,1,2,2,0}:new double[]{2,3,1,1,2,2,0};
        double[] severity={ramp(f[0],.3,.8),ramp(f[1],.05,.5),ramp(f[2],.6,1),ramp(f[3],5,20),
            ramp(f[4],.3,1),Double.isFinite(f[6])&&f[6]>=3?ramp(1-f[5],.5,.85):0,0};
        double sum=0,total=0;List<Hit> hits=new ArrayList<>();List<String> missing=new ArrayList<>();
        for(int i=0;i<f.length;i++){
            if(!Double.isFinite(f[i])){missing.add(FEATURES.get(i));continue;}
            total+=weights[i];sum+=weights[i]*severity[i];
            if(severity[i]>0)hits.add(new Hit(FEATURES.get(i),LABELS.get(i),f[i],severity[i],weights[i],
                LABELS.get(i)+"偏离参考区间，仅供核验，不构成违约裁决"));
        }
        return new Result(total==0?0:sum/total,List.copyOf(hits),List.copyOf(missing),"未校准初始规则；验证集选择后生效");
    }
    private static double ramp(double v,double low,double high){return !Double.isFinite(v)?0:Math.max(0,Math.min(1,(v-low)/(high-low)));}
}
