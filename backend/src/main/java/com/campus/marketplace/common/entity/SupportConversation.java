package com.campus.marketplace.common.entity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import java.time.LocalDateTime;
@Getter @Setter @Entity
@Table(name="t_support_conversation",uniqueConstraints=@UniqueConstraint(name="uk_support_create_request",columnNames={"owner_id","client_request_id"}),indexes={@Index(name="idx_support_owner",columnList="owner_id,updated_at"),@Index(name="idx_support_status",columnList="status,updated_at")})
public class SupportConversation {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
    @Column(name="owner_id",nullable=false) private Long ownerId;
    @Column(name="client_request_id",length=64) private String clientRequestId;
    @Column(nullable=false,length=120) private String subject;
    @Column(nullable=false,length=16) private String status;
    @Column(name="goods_id") private Long goodsId;
    @Column(name="order_no",length=64) private String orderNo;
    @Column(name="reservation_id") private Long reservationId;
    @Column(name="assigned_staff_id") private Long assignedStaffId;
    @Column(name="pending_token",length=36) private String pendingToken;
    @Column(name="pending_since") private LocalDateTime pendingSince;
    @Column(name="last_message_preview",nullable=false,length=120) private String lastMessagePreview="";
    @Column(name="created_at",nullable=false) private LocalDateTime createdAt;
    @Column(name="updated_at",nullable=false) private LocalDateTime updatedAt;
}