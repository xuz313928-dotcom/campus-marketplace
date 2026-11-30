package com.campus.marketplace.repository;

import com.campus.marketplace.common.entity.*;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Repository;
import java.time.LocalDateTime;
import java.util.List;

/** Public review reads never include the author's private blind-review exception. */
@Repository
@RequiredArgsConstructor
public class GoodsReviewReadRepository {
    private final EntityManager em;
    private static final String ONLINE_PUBLIC = """
        from Review r join Order o on o.id=r.orderId
        where r.deleted=false and o.deleted=false and r.status='NORMAL'
          and o.status in ('COMPLETED','REVIEWED')
          and coalesce(r.reviewerId,r.buyerId) in (o.buyerId,o.sellerId)
          and (coalesce(o.completedAt,o.updatedAt)<=:cutoff or (
            exists(select b.id from Review b where b.orderId=o.id and b.deleted=false and coalesce(b.reviewerId,b.buyerId)=o.buyerId)
            and exists(select s.id from Review s where s.orderId=o.id and s.deleted=false and coalesce(s.reviewerId,s.buyerId)=o.sellerId)))
        """;
    private static final String MEETUP_PUBLIC = """
        from MeetupReview r join MeetupReservation m on m.id=r.reservationId
        where r.voided=false and m.status='COMPLETED' and m.completedAt is not null
          and r.reviewerId in (m.buyerId,m.sellerId)
          and (m.completedAt<=:cutoff or (
            exists(select b.id from MeetupReview b where b.reservationId=m.id and b.voided=false and b.reviewerId=m.buyerId)
            and exists(select s.id from MeetupReview s where s.reservationId=m.id and s.voided=false and s.reviewerId=m.sellerId)))
        """;

    public List<Review> onlinePublic(Long goodsId, LocalDateTime cutoff) {
        return em.createQuery("select r " + ONLINE_PUBLIC + " and o.goodsId=:id", Review.class)
                .setParameter("id", goodsId).setParameter("cutoff", cutoff).getResultList();
    }
    public List<MeetupReview> meetupPublic(Long goodsId, LocalDateTime cutoff) {
        return em.createQuery("select r " + MEETUP_PUBLIC + " and m.goodsId=:id", MeetupReview.class)
                .setParameter("id", goodsId).setParameter("cutoff", cutoff).getResultList();
    }
    public List<Review> onlineIncoming(Long recipientId, LocalDateTime cutoff) {
        return em.createQuery("select r " + ONLINE_PUBLIC + " and coalesce(r.revieweeId,r.sellerId)=:id", Review.class)
                .setParameter("id", recipientId).setParameter("cutoff", cutoff).getResultList();
    }
    public List<MeetupReview> meetupIncoming(Long recipientId, LocalDateTime cutoff) {
        return em.createQuery("select r " + MEETUP_PUBLIC + " and r.revieweeId=:id", MeetupReview.class)
                .setParameter("id", recipientId).setParameter("cutoff", cutoff).getResultList();
    }
    public List<Order> onlineTrades(Long goodsId, Long viewerId) {
        return em.createQuery("select o from Order o where o.goodsId=:goods and o.deleted=false and (o.buyerId=:viewer or o.sellerId=:viewer) order by o.id desc", Order.class)
                .setParameter("goods", goodsId).setParameter("viewer", viewerId).getResultList();
    }
    public List<MeetupReservation> meetupTrades(Long goodsId, Long viewerId) {
        return em.createQuery("select m from MeetupReservation m where m.goodsId=:goods and (m.buyerId=:viewer or m.sellerId=:viewer) order by m.id desc", MeetupReservation.class)
                .setParameter("goods", goodsId).setParameter("viewer", viewerId).getResultList();
    }
    public List<Long> onlineReviewed(Long goodsId, Long viewerId) {
        return em.createQuery("select r.orderId from Review r join Order o on o.id=r.orderId where o.goodsId=:goods and (o.buyerId=:viewer or o.sellerId=:viewer) and coalesce(r.reviewerId,r.buyerId)=:viewer", Long.class)
                .setParameter("goods", goodsId).setParameter("viewer", viewerId).getResultList();
    }
    public List<Long> meetupReviewed(Long goodsId, Long viewerId) {
        return em.createQuery("select r.reservationId from MeetupReview r join MeetupReservation m on m.id=r.reservationId where m.goodsId=:goods and (m.buyerId=:viewer or m.sellerId=:viewer) and r.reviewerId=:viewer", Long.class)
                .setParameter("goods", goodsId).setParameter("viewer", viewerId).getResultList();
    }
}