package com.campus.marketplace.service.algorithm;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;
class RiskOperatingPointTest {
 @Test void highF1CannotOutrankAValidLowFalseAlarmOperatingPoint(){
  var noisy=new AlgorithmMetrics.Classification(90,30,70,10,.75,.9,180.0/220,.3);
  var good=new AlgorithmMetrics.Classification(65,10,90,35,65.0/75,.65,130.0/175,.1);
  assertThat(noisy.f1()).isGreaterThan(good.f1());
  assertThat(RiskModelService.betterValidation(good,noisy)).isTrue();
  assertThat(RiskModelService.betterValidation(noisy,good)).isFalse();
 }
 @Test void zeroRecallAndInvalidMetricsCannotPassTheDeploymentGate(){
  var silent=new AlgorithmMetrics.Classification(0,0,100,100,0,0,0,0);
  assertThat(RiskModelService.meetsReleaseMetrics(silent)).isFalse();
  for(double value:new double[]{Double.NaN,Double.POSITIVE_INFINITY,Double.NEGATIVE_INFINITY}){
   var invalid=new AlgorithmMetrics.Classification(1,0,1,0,value,1,1,0);
   assertThat(RiskModelService.meetsReleaseMetrics(invalid)).isFalse();
   assertThat(RiskModelService.deploymentGate(invalid,invalid,invalid)).containsEntry("passed",false);
  }
  assertThat(RiskModelService.deploymentGate(silent,null,null)).containsEntry("passed",false);
 }
}
