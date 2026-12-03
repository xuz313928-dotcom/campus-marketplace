package com.campus.marketplace.common.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import java.time.LocalDateTime;

/** 一次真实问答；首轮的主键同时作为会话编号，后续轮次指向首轮。 */
@Getter @Setter @Entity
@Table(name="t_assistant_turn",indexes={
    @Index(name="idx_assistant_turn_owner",columnList="owner_id,id"),
    @Index(name="idx_assistant_turn_thread",columnList="owner_id,conversation_id,id")})
public class AssistantTurn {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
    @Column(name="owner_id",nullable=false) private Long ownerId;
    @Column(name="conversation_id") private Long conversationId;
    @Column(nullable=false,columnDefinition="TEXT") private String question;
    @JdbcTypeCode(SqlTypes.LONG32VARCHAR)
    @Column(name="reply_json",nullable=false) private String replyJson;
    @Column(name="goods_id") private Long goodsId;
    @Column(name="order_no",length=64) private String orderNo;
    @Column(name="reservation_id") private Long reservationId;
    @Column(name="created_at",nullable=false) private LocalDateTime createdAt;
}
