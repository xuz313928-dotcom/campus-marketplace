package com.campus.marketplace.service;

import com.campus.marketplace.common.entity.ApiPerformanceLog;
import com.campus.marketplace.common.entity.User;
import com.campus.marketplace.repository.ApiPerformanceLogRepository;
import com.campus.marketplace.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** 性能日志使用独立事务；失败只回滚日志，不能污染调用方的只读或业务事务。 */
@Service
@RequiredArgsConstructor
public class ApiPerformanceLogWriter {
    private final ApiPerformanceLogRepository repository;
    private final UserRepository users;

    @Transactional(propagation = Propagation.REQUIRES_NEW, readOnly = false)
    public void persist(ApiPerformanceLog entry, String username) {
        // 身份查询也必须留在隔离事务内，不能给业务事务添加失败来源。
        if (entry.getUserId() == null && username != null && !username.isBlank()) {
            entry.setUserId(users.findByUsername(username).map(User::getId).orElse(null));
        }
        repository.saveAndFlush(entry);
    }
}
