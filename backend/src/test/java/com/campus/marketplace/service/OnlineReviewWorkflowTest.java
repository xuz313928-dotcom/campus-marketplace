package com.campus.marketplace.service;
import com.campus.marketplace.common.entity.Order;
import com.campus.marketplace.common.dto.request.CreateReviewRequest;
import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.enums.*;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.impl.ReviewServiceImpl;
import com.campus.marketplace.service.meetup.CreditPolicy;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.*;
import org.mockito.junit.jupiter.MockitoExtension;
import java.time.*;
import java.util.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import static org.assertj.core.api.Assertions.*;
@ExtendWith(MockitoExtension.class)
class OnlineReviewWorkflowTest {
    @Mock ReviewRepository reviews; @Mock OrderRepository orders;
    CreditPolicy policy=new CreditPolicy(Clock.fixed(Instant.parse("2026-09-07T00:00:00Z"),ZoneId.of("Asia/Shanghai")));
    ReviewServiceImpl service; Order order;
    @BeforeEach void setup(){
        service=new ReviewServiceImpl(reviews,orders,policy);order=new Order();order.setId(1L);order.setBuyerId(10L);order.setSellerId(20L);order.setStatus(OrderStatus.COMPLETED);order.setCompletedAt(policy.now());
        lenient().when(orders.lockById(1L)).thenReturn(Optional.of(order));lenient().when(orders.findById(1L)).thenReturn(Optional.of(order));
        lenient().when(reviews.save(any(Review.class))).thenAnswer(i->{Review r=i.getArgument(0);r.setId(50L);return r;});
    }
    private CreateReviewRequest request(){return new CreateReviewRequest(1L,5,"交易沟通清楚，按时完成交接",null,null,null,false);}
    @Test void sellerCanReviewBuyerWithoutChangingTradeParticipants(){
        assertThat(service.createReview(request(),20L)).isEqualTo(50L);
        var captor=ArgumentCaptor.forClass(Review.class);verify(reviews).save(captor.capture());
        Review r=captor.getValue();assertThat(r.getReviewerId()).isEqualTo(20L);assertThat(r.getRevieweeId()).isEqualTo(10L);assertThat(r.getReviewerRole()).isEqualTo("SELLER");assertThat(r.getBuyerId()).isEqualTo(10L);assertThat(r.getSellerId()).isEqualTo(20L);
        assertThat(order.getStatus()).isEqualTo(OrderStatus.COMPLETED);
    }
    @Test void outsiderCannotReview(){assertThatThrownBy(()->service.createReview(request(),30L)).isInstanceOf(BusinessException.class);verify(reviews,never()).save(any());}
    @Test void uncompletedTradeCannotReview(){order.setStatus(OrderStatus.PAID);assertThatThrownBy(()->service.createReview(request(),10L)).isInstanceOf(BusinessException.class);verify(reviews,never()).save(any());}
    @Test void authorCannotReviewTwice(){when(reviews.hasReviewed(1L,10L)).thenReturn(true);assertThatThrownBy(()->service.createReview(request(),10L)).isInstanceOf(BusinessException.class);}
    @Test void deadlineIsEnforcedWithInjectedClock(){order.setCompletedAt(policy.now().minusDays(8));assertThatThrownBy(()->service.createReview(request(),10L)).isInstanceOf(BusinessException.class);}
    @Test void oneReviewIsBlindUntilBothSubmit(){
        Review buyer=Review.builder().orderId(1L).buyerId(10L).sellerId(20L).reviewerId(10L).revieweeId(20L).reviewerRole("BUYER").rating(5).content("买家评价").status(ReviewStatus.NORMAL).build();
        Review seller=Review.builder().orderId(1L).buyerId(10L).sellerId(20L).reviewerId(20L).revieweeId(10L).reviewerRole("SELLER").rating(4).content("卖家评价").status(ReviewStatus.NORMAL).build();
        when(reviews.findAllByOrderIdOrderByIdAsc(1L)).thenReturn(List.of(buyer));
        assertThat(service.getOrderReviews(1L,10L)).containsExactly(buyer);assertThat(service.getOrderReviews(1L,20L)).isEmpty();
        when(reviews.findAllByOrderIdOrderByIdAsc(1L)).thenReturn(List.of(buyer,seller));
        assertThat(service.getOrderReviews(1L,10L)).hasSize(2);assertThat(service.getOrderReviews(1L,20L)).hasSize(2);
    }
    @Test void oldReviewWithoutAuthorColumnsStillBelongsToBuyer(){Review old=Review.builder().orderId(1L).buyerId(10L).sellerId(20L).rating(5).status(ReviewStatus.NORMAL).build();when(reviews.findAllByOrderIdOrderByIdAsc(1L)).thenReturn(List.of(old));assertThat(service.getOrderReviews(1L,10L)).containsExactly(old);assertThat(service.getOrderReviews(1L,20L)).isEmpty();}
    @Test void myReviewQueryUsesCurrentAuthor(){service.getMyReviews(20L,0,10);verify(reviews).findAuthored(eq(20L),any());verify(reviews,never()).findAll(any(org.springframework.data.domain.Pageable.class));}
}
