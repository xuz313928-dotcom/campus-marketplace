package com.campus.marketplace.service.meetup;
import com.campus.marketplace.common.entity.Dispute;
import com.campus.marketplace.common.exception.*;
import com.campus.marketplace.common.utils.SecurityUtil;
public final class DisputeAccess {
    private DisputeAccess() {}
    public static void requireViewer(Dispute dispute) {
        Long id=SecurityUtil.getCurrentUserId();
        if(!SecurityUtil.hasRole("ADMIN") && !id.equals(dispute.getInitiatorId()) && !id.equals(dispute.getRespondentId()))
            throw new BusinessException(ErrorCode.FORBIDDEN,"仅交易双方和平台审核人员可查看纠纷材料");
    }
    public static void requireIndependentAdmin(Dispute dispute) {
        Long id=SecurityUtil.getCurrentUserId();
        if(!SecurityUtil.hasRole("ADMIN") || id.equals(dispute.getInitiatorId()) || id.equals(dispute.getRespondentId()))
            throw new BusinessException(ErrorCode.FORBIDDEN,"须由未参与本交易的管理员处理");
    }
}
