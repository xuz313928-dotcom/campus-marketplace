package com.campus.marketplace.common.dto;
import com.campus.marketplace.common.entity.Dispute;
import com.campus.marketplace.common.enums.ArbitrationResult;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class DisputeDecisionPresentationTest {
 @Test void overturnedDecisionKeepsOriginalResultAndExposesCurrentReversal() {
  var dispute=Dispute.builder().orderId(2L).arbitrationResult(ArbitrationResult.FULL_REFUND).penaltyOverturned(true).build();
  dispute.setId(1L);
  var detail=DisputeDetailDTO.from(dispute);
  assertTrue(detail.isPenaltyOverturned());assertEquals(ArbitrationResult.FULL_REFUND,detail.getArbitrationResult());
  dispute.setPenaltyOverturned(false);assertFalse(DisputeDetailDTO.from(dispute).isPenaltyOverturned());
 }
}
