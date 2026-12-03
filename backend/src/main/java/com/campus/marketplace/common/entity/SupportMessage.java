package com.campus.marketplace.common.entity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import java.time.LocalDateTime;
@Getter @Setter @Entity
@Table(name="t_support_message",uniqueConstraints=@UniqueConstraint(name="uk_support_client_message",columnNames={"conversation_id","sender_id","client_message_id"}),indexes=@Index(name="idx_support_message_conversation",columnList="conversation_id,id"))
public class SupportMessage {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
    @Column(name="conversation_id",nullable=false) private Long conversationId;
    @Column(name="sender_id") private Long senderId;
    @Column(name="client_message_id",length=64) private String clientMessageId;
    @Column(name="message_role",nullable=false,length=16) private String role;
    @Column(nullable=false,columnDefinition="TEXT") private String content;
    @Column(length=32) private String mode;
    @Column(name="citations_json",columnDefinition="TEXT") private String citationsJson;
    @Column(name="assistant_answer_id") private Long assistantAnswerId;
    @Column(name="created_at",nullable=false) private LocalDateTime createdAt;
}