package com.campus.marketplace.repository;
import com.campus.marketplace.common.entity.SupportMessage;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
public interface SupportMessageRepository extends JpaRepository<SupportMessage,Long> {
    List<SupportMessage> findByConversationIdOrderByIdAsc(Long conversationId);
    Optional<SupportMessage> findByConversationIdAndSenderIdAndClientMessageId(Long conversationId,Long senderId,String clientMessageId);
}