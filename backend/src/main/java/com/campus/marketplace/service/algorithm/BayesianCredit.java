package com.campus.marketplace.service.algorithm;
import java.time.*;
import java.util.*;
/** Beta(1,1)；证据按时间衰减、交易去重，并限制同对手自然月的正证据。 */
public final class BayesianCredit {
    private BayesianCredit() {}
    public record Evidence(String trade,Long counterparty,String month,boolean positive,LocalDateTime effectiveAt) {}
    public record Score(double score,double positiveEvidence,double negativeEvidence,double evidenceAmount,
                        int positiveRecords,int negativeRecords,int halfLifeDays,boolean insufficientEvidence) {
        public int rounded(){return (int)Math.round(score);}
        public double probability(){return score/100.0;}
    }
    public static Score calculate(Collection<Evidence> input,LocalDateTime at,int halfLife,double minimum) {
        if(!Set.of(30,60,90).contains(halfLife)) throw new IllegalArgumentException("Invalid half-life");
        if(!Double.isFinite(minimum)||minimum<0)throw new IllegalArgumentException("Invalid evidence threshold");
        Map<String,Evidence> negative=new LinkedHashMap<>();
        List<Evidence> positive=new ArrayList<>();
        input.stream().filter(e->e!=null&&e.trade()!=null&&e.effectiveAt()!=null&&!e.effectiveAt().isAfter(at))
            .sorted(Comparator.comparing(Evidence::effectiveAt).thenComparing(Evidence::trade)).forEach(e->{
                if(e.positive())positive.add(e);else negative.putIfAbsent(e.trade(),e);
            });
        Set<String> trades=new HashSet<>(),months=new HashSet<>();
        double r=0,f=0;int rp=0,fp=0;
        for(Evidence e:negative.values()){f+=weight(e.effectiveAt(),at,halfLife);fp++;}
        for(Evidence e:positive){
            if(negative.containsKey(e.trade())||!trades.add(e.trade()))continue;
            String pairMonth=e.counterparty()==null?e.trade():e.counterparty()+":"+e.month();
            if(!months.add(pairMonth))continue;
            r+=weight(e.effectiveAt(),at,halfLife);rp++;
        }
        return new Score(100*(1+r)/(2+r+f),r,f,r+f,rp,fp,halfLife,r+f==0||r+f<minimum);
    }
    public static double weight(LocalDateTime from,LocalDateTime at,int halfLife){
        double days=Math.max(0,Duration.between(from,at).toSeconds()/86400.0);
        return Math.pow(0.5,days/halfLife);
    }
}
