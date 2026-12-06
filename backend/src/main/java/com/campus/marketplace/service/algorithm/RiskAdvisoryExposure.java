package com.campus.marketplace.service.algorithm;
import com.campus.marketplace.common.entity.SupportSettings;
import com.campus.marketplace.common.exception.*;
import com.campus.marketplace.repository.SupportSettingsRepository;
import com.campus.marketplace.service.meetup.CreditPolicy;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.Map;

/** Separate namespace in the existing AI settings table; support configuration is unchanged. */
@Service @RequiredArgsConstructor
public class RiskAdvisoryExposure {
    public static final String KEY="RISK_ADVISORY";
    private final SupportSettingsRepository settings;
    private final CreditPolicy clock;
    public boolean enabled(){return settings.findById(KEY).map(SupportSettings::isAiEnabled).orElse(false);}
    public Map<String,Object> read(){var row=settings.findById(KEY).orElse(null);return Map.of("siteWideEnabled",row!=null&&row.isAiEnabled(),"exposureRevision",row==null?0L:Long.parseLong(row.getRevision()));}
    @Transactional public void update(boolean enabled,long expectedRevision,Long operator){
        var row=settings.lockById(KEY).orElse(null);long revision=row==null?0:Long.parseLong(row.getRevision());
        if(expectedRevision!=revision)throw new BusinessException(ErrorCode.INVALID_OPERATION,"配置已变化，请刷新后再操作");
        if(row==null){row=new SupportSettings();row.setId(KEY);}row.setAiEnabled(enabled);row.setRevision(Long.toString(revision+1));row.setUpdatedBy(operator);row.setUpdatedAt(clock.now());settings.saveAndFlush(row);
    }
}
