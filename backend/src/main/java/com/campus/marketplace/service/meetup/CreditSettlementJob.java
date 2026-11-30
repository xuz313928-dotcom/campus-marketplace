package com.campus.marketplace.service.meetup;
import com.campus.marketplace.repository.CreditSettlementRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
@Component @RequiredArgsConstructor @Slf4j
public class CreditSettlementJob {
    private final CreditSettlementRepository repository;
    private final CreditSettlementService service;
    private final CreditPolicy policy;
    @Scheduled(fixedDelayString="${marketplace.credit.scan-interval-ms:60000}")
    public void settleDue() {
        for(Long id:repository.findDueIds(policy.now())) {
            try { service.settleOne(id); } catch(RuntimeException ex) { log.warn("信用观察期结算待重试: id={}",id,ex); }
        }
    }
}
