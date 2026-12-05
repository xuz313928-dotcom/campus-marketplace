package com.campus.marketplace.service.algorithm;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component @RequiredArgsConstructor @Slf4j
public class RiskTrainingJob {
    private final RiskModelService models;
    @Scheduled(fixedDelayString="${marketplace.algorithms.training-interval-ms:900000}")
    public void trainMatureOutcomes(){
        try{models.automaticMaintenance();models.automaticControlledMaintenance();}
        catch(RuntimeException e){log.warn("履约风险训练待重试: {}",e.getClass().getSimpleName());}
    }
}
