package com.campus.marketplace.common.dto.response;

import com.campus.marketplace.common.enums.MessageStatus;
import java.time.LocalDateTime;

/** A read-only receipt contains no message text or participant profile. */
public record MessageReceiptResponse(Long messageId, Long conversationId,
                                     MessageStatus status, LocalDateTime readAt) {}
