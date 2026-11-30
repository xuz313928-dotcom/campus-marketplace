package com.campus.marketplace.common.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Getter
@Setter
@Entity
@Table(name = "t_meetup_reservation", indexes = {
        @Index(name = "idx_meetup_buyer", columnList = "buyer_id,status"),
        @Index(name = "idx_meetup_seller", columnList = "seller_id,status"),
        @Index(name = "idx_meetup_goods", columnList = "goods_id,status")
})
public class MeetupReservation {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "goods_id", nullable = false)
    private Long goodsId;

    @Column(name = "buyer_id", nullable = false)
    private Long buyerId;

    @Column(name = "seller_id", nullable = false)
    private Long sellerId;

    @Column(nullable = false, length = 100)
    private String title;

    @Column(nullable = false, precision = 10, scale = 2)
    private BigDecimal price;

    @Column(name = "meetup_place", nullable = false, length = 80)
    private String meetupPlace;

    @Column(name = "meetup_address", length = 255)
    private String meetupAddress;

    @Column(name = "meetup_latitude", precision = 10, scale = 7)
    private BigDecimal meetupLatitude;

    @Column(name = "meetup_longitude", precision = 10, scale = 7)
    private BigDecimal meetupLongitude;

    @Column(name = "meetup_coordinate_system", length = 16)
    private String meetupCoordinateSystem;

    @Column(name = "meetup_time", nullable = false)
    private LocalDateTime meetupTime;

    @Column(nullable = false, length = 32)
    private String status;

    @Column(name = "buyer_confirmed", nullable = false)
    private boolean buyerConfirmed;

    @Column(name = "seller_confirmed", nullable = false)
    private boolean sellerConfirmed;

    @Column(name = "cancel_reason", length = 200)
    private String cancelReason;

    @Column(name = "cancel_requester_id")
    private Long cancelRequesterId;

    @Column(name = "expire_at")
    private LocalDateTime expireAt;

    @Column(name = "completed_at")
    private LocalDateTime completedAt;

    @Column(name = "active_goods_id", unique = true)
    private Long activeGoodsId;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
