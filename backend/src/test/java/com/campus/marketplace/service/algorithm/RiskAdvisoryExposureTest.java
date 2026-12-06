package com.campus.marketplace.service.algorithm;
import com.campus.marketplace.common.entity.SupportSettings;
import com.campus.marketplace.repository.SupportSettingsRepository;
import com.campus.marketplace.service.meetup.CreditPolicy;
import org.junit.jupiter.api.Test;
import java.time.*;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
class RiskAdvisoryExposureTest {
 @Test void exposureUsesItsOwnNamespaceAndPreservesRevisionOnConflict(){
  var repository=mock(SupportSettingsRepository.class);SupportSettings[] row={null};
  when(repository.findById(RiskAdvisoryExposure.KEY)).thenAnswer(x->Optional.ofNullable(row[0]));when(repository.lockById(RiskAdvisoryExposure.KEY)).thenAnswer(x->Optional.ofNullable(row[0]));when(repository.saveAndFlush(any())).thenAnswer(x->{row[0]=x.getArgument(0);return row[0];});
  var service=new RiskAdvisoryExposure(repository,new CreditPolicy(Clock.fixed(Instant.parse("2026-12-06T00:00:00Z"),ZoneOffset.UTC)));
  assertThat(service.enabled()).isFalse();assertThat(service.read()).containsEntry("exposureRevision",0L);
  service.update(true,0,1L);assertThat(service.enabled()).isTrue();assertThat(row[0].getId()).isEqualTo("RISK_ADVISORY");assertThat(service.read()).containsEntry("exposureRevision",1L);
  assertThatThrownBy(()->service.update(false,0,1L)).isInstanceOf(com.campus.marketplace.common.exception.BusinessException.class);assertThat(service.enabled()).isTrue();
  service.update(false,1,1L);assertThat(service.enabled()).isFalse();assertThat(service.read()).containsEntry("exposureRevision",2L);verify(repository,times(2)).saveAndFlush(any());
 }
}
