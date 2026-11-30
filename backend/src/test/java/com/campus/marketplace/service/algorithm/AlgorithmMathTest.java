package com.campus.marketplace.service.algorithm;
import org.junit.jupiter.api.Test;
import java.time.*;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
class AlgorithmMathTest {
    private final LocalDateTime now=LocalDateTime.of(2026,10,22,12,0);
    private BayesianCredit.Evidence e(String trade,long other,String month,boolean good,LocalDateTime at){return new BayesianCredit.Evidence(trade,other,month,good,at);}
    @Test void betaPriorIsFiftyWithInsufficientEvidence(){
        var s=BayesianCredit.calculate(List.of(),now,60,3);assertThat(s.score()).isEqualTo(50);assertThat(s.evidenceAmount()).isZero();assertThat(s.insufficientEvidence()).isTrue();
    }
    @Test void oneFulfillmentIsTwoThirdsAndOneBreachIsOneThird(){
        assertThat(BayesianCredit.calculate(List.of(e("a",2,"2026-10",true,now)),now,60,3).score()).isCloseTo(200.0/3,within(1e-9));
        assertThat(BayesianCredit.calculate(List.of(e("a",2,"2026-10",false,now)),now,60,3).score()).isCloseTo(100.0/3,within(1e-9));
    }
    @Test void oneHalfLifeHalvesEvidenceAndReturnsTowardsPrior(){
        var s=BayesianCredit.calculate(List.of(e("a",2,"2026-09",true,now.minusDays(60))),now,60,3);
        assertThat(s.positiveEvidence()).isEqualTo(.5);assertThat(s.score()).isEqualTo(60);
    }
    @Test void duplicateTradesAndSameCounterpartyMonthContributeOnce(){
        var s=BayesianCredit.calculate(List.of(e("ONLINE:1",2,"2026-10",true,now),e("ONLINE:1",2,"2026-10",true,now),
            e("MEETUP:1",2,"2026-10",true,now),e("MEETUP:2",3,"2026-10",true,now)),now,60,3);
        assertThat(s.positiveRecords()).isEqualTo(2);assertThat(s.score()).isEqualTo(75);
    }
    @Test void differentCompletionMonthsRemainIndependent(){
        var s=BayesianCredit.calculate(List.of(e("a",2,"2026-09",true,now),e("b",2,"2026-10",true,now)),now,60,3);
        assertThat(s.positiveRecords()).isEqualTo(2);
    }
    @Test void confirmedBreachExcludesPositiveEvidenceForSameOrder(){
        var s=BayesianCredit.calculate(List.of(e("a",2,"2026-10",true,now),e("a",2,"2026-10",false,now)),now,60,3);
        assertThat(s.positiveRecords()).isZero();assertThat(s.negativeRecords()).isEqualTo(1);
    }
    @Test void evidenceInFutureCannotLeakIntoDecision(){
        var s=BayesianCredit.calculate(List.of(e("a",2,"2026-10",true,now.plusSeconds(1))),now,60,3);
        assertThat(s.score()).isEqualTo(50);assertThat(s.evidenceAmount()).isZero();
    }
    @Test void halfLifeCandidatesHaveExpectedOrdering(){
        var facts=List.of(e("a",2,"2026-09",true,now.minusDays(60)));
        double a=BayesianCredit.calculate(facts,now,30,3).score(),b=BayesianCredit.calculate(facts,now,60,3).score(),c=BayesianCredit.calculate(facts,now,90,3).score();
        assertThat(a).isLessThan(b);assertThat(b).isLessThan(c);
        assertThatThrownBy(()->BayesianCredit.calculate(facts,now,45,3)).isInstanceOf(IllegalArgumentException.class);
    }
    @Test void metricsMatchHandCalculatedConfusionMatrixAndBrier(){
        var m=AlgorithmMetrics.classification(new int[]{1,1,0,0},new double[]{.9,.4,.8,.1},.5);
        assertThat(m.tp()).isEqualTo(1);assertThat(m.fp()).isEqualTo(1);assertThat(m.tn()).isEqualTo(1);assertThat(m.fn()).isEqualTo(1);
        assertThat(m.f1()).isEqualTo(.5);assertThat(m.falsePositiveRate()).isEqualTo(.5);
        assertThat(AlgorithmMetrics.brier(new int[]{1,0},new double[]{.8,.3})).isCloseTo(.065,within(1e-10));
    }
    @Test void missingFeaturesAreExplicitAndNewPriorIsNotPunished(){
        var r=RiskRules.score(new double[]{Double.NaN,Double.NaN,Double.NaN,0,Double.NaN,.5,0},0);
        assertThat(r.missing()).hasSize(4);assertThat(r.score()).isZero();assertThat(r.hits()).isEmpty();
    }
    @Test void ruleScoreIsNormalizedWithoutChangingCredit(){
        var r=RiskRules.score(new double[]{1,1,1,25,2,.1,10},0);
        assertThat(r.score()).isBetween(0.0,1.0);assertThat(r.hits()).hasSize(6);
    }
    @Test void isolationForestSeparatesAnExtremeHeldOutPoint(){
        List<double[]> training=new ArrayList<>();for(int i=0;i<160;i++)training.add(new double[]{(i%10)*.01,(i%7)*.01});
        var forest=IsolationForest.fit(training,100,64,42);
        assertThat(IsolationForest.score(forest,new double[]{20,20})).isGreaterThan(IsolationForest.score(forest,new double[]{.04,.03}));
    }
    @Test void isolationForestHandlesMissingFlagsAndReproducibleTraining(){
        List<double[]> rows=List.of(new double[]{1,Double.NaN},new double[]{2,3},new double[]{3,4},new double[]{4,5});
        var a=IsolationForest.fit(rows,30,4,7);var b=IsolationForest.fit(rows,30,4,7);
        double s=IsolationForest.score(a,new double[]{Double.NaN,4});
        assertThat(s).isFinite().isBetween(0.0,1.0);assertThat(s).isEqualTo(IsolationForest.score(b,new double[]{Double.NaN,4}));
        assertThat(IsolationForest.normalizer(2)).isEqualTo(1);
    }
}
