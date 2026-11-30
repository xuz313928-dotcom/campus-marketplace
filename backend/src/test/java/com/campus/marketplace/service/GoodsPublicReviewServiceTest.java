package com.campus.marketplace.service;

import com.campus.marketplace.common.dto.response.GoodsPublicReviewsResponse;
import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.enums.*;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.meetup.CreditPolicy;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import java.time.*;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class GoodsPublicReviewServiceTest {
    GoodsReviewReadRepository read;GoodsRepository goods;UserRepository users;ReviewMediaRepository media;ReviewTagRepository tags;
    CreditPolicy policy=new CreditPolicy(Clock.fixed(Instant.parse("2026-10-26T04:00:00Z"),ZoneId.of("Asia/Shanghai")));
    GoodsPublicReviewService service;
    @BeforeEach void setup(){
        read=mock(GoodsReviewReadRepository.class);goods=mock(GoodsRepository.class);users=mock(UserRepository.class);media=mock(ReviewMediaRepository.class);tags=mock(ReviewTagRepository.class);
        service=new GoodsPublicReviewService(read,goods,users,media,tags,policy);
        Goods item=new Goods();item.setId(28L);when(goods.findById(28L)).thenReturn(Optional.of(item));
    }
    Review online(long id,boolean anonymous){Review r=Review.builder().orderId(100L).buyerId(10L).sellerId(20L).reviewerId(10L).revieweeId(20L).rating(5).content("线上评价").isAnonymous(anonymous).build();r.setId(id);r.setCreatedAt(policy.now());return r;}
    MeetupReview meetup(long id){MeetupReview r=new MeetupReview();r.setId(id);r.setReviewerId(20L);r.setRevieweeId(10L);r.setReviewerRole("SELLER");r.setStars(3);r.setContent("线下评价");r.setCreatedAt(policy.now());return r;}
    void rows(List<Review> online,List<MeetupReview> meetup){when(read.onlinePublic(eq(28L),any())).thenReturn(online);when(read.meetupPublic(eq(28L),any())).thenReturn(meetup);}
    @Test void mergesRealSourcesWithStableIdsAndGlobalPaginationAndStats(){
        Review old=online(5,false);old.setCreatedAt(policy.now().minusHours(1));Review latest=online(8,false);MeetupReview offline=meetup(8);rows(List.of(old,latest),List.of(offline));
        var first=service.feed(28L,0,2);var second=service.feed(28L,1,2);
        assertThat(first.content()).extracting(GoodsPublicReviewsResponse.Entry::id).containsExactly("MEETUP:8","ONLINE:8");
        assertThat(second.content()).extracting(GoodsPublicReviewsResponse.Entry::id).containsExactly("ONLINE:5");
        assertThat(first.totalElements()).isEqualTo(3);assertThat(first.totalPages()).isEqualTo(2);assertThat(first.last()).isFalse();assertThat(second.last()).isTrue();
        assertThat(first.summary().onlineCount()).isEqualTo(2);assertThat(first.summary().meetupCount()).isEqualTo(1);assertThat(first.summary().averageRating()).isCloseTo(13d/3,within(0.00001));
        assertThat(service.feed(28L,Integer.MAX_VALUE,50).content()).isEmpty();
        verify(read,atLeastOnce()).onlinePublic(28L,policy.now().minusDays(7));
    }
    @Test void anonymousIdentityAndHiddenTextAreNotReturnedWhileRealImagesAndTagsAre(){
        Review anonymous=online(1,true);MeetupReview hidden=meetup(2);hidden.setHiddenText(true);hidden.setTags("不应公开的标签");rows(List.of(anonymous),List.of(hidden));
        User seller=User.builder().username("seller").nickname("同学").avatar("/uploads/avatars/real.png").build();seller.setId(20L);when(users.findAllById(any())).thenReturn(List.of(seller));
        ReviewMedia image=ReviewMedia.builder().mediaType(MediaType.IMAGE).mediaUrl("/uploads/reviews/real.jpg").build();
        ReviewMedia video=ReviewMedia.builder().mediaType(MediaType.VIDEO).mediaUrl("/uploads/reviews/real.mp4").build();
        ReviewMedia deleted=ReviewMedia.builder().mediaType(MediaType.IMAGE).mediaUrl("/uploads/reviews/deleted.jpg").build();deleted.setDeleted(true);
        when(media.findByReviewIdOrderBySortOrderAsc(1L)).thenReturn(List.of(image,video,deleted));when(tags.findByReviewId(1L)).thenReturn(List.of(ReviewTag.builder().tagName("描述一致").build()));
        var result=service.feed(28L,0,10);var anon=result.content().stream().filter(r->r.source().equals("ONLINE")).findFirst().orElseThrow();var hiddenRow=result.content().get(0);
        assertThat(anon.reviewerName()).isEqualTo("匿名用户");assertThat(anon.reviewerAvatar()).isNull();assertThat(anon.images()).containsExactly("/uploads/reviews/real.jpg");assertThat(anon.tags()).containsExactly("描述一致");
        assertThat(hiddenRow.content()).isNull();assertThat(hiddenRow.tags()).isEmpty();assertThat(hiddenRow.textHidden()).isTrue();assertThat(hiddenRow.rating()).isEqualTo(3);
        ArgumentCaptor<Iterable<Long>> ids=ArgumentCaptor.forClass(Iterable.class);verify(users).findAllById(ids.capture());assertThat(ids.getValue()).containsExactly(20L);
    }
    @Test void missingOrDeletedUsersDoNotBecomeInventedNamesAndOfflineTagsUseActualValues(){
        MeetupReview row=meetup(1);row.setTags("准时、描述一致、准时");rows(List.of(),List.of(row));
        var missing=service.feed(28L,0,10).content().get(0);assertThat(missing.reviewerName()).isEqualTo("校园用户");assertThat(missing.tags()).containsExactly("准时","描述一致");
        User deleted=User.builder().username("secret-old-name").nickname("old name").avatar("old-avatar").status(UserStatus.DELETED).build();deleted.setId(20L);when(users.findAllById(any())).thenReturn(List.of(deleted));
        var masked=service.feed(28L,0,10).content().get(0);assertThat(masked.reviewerName()).isEqualTo("已注销用户");assertThat(masked.reviewerAvatar()).isNull();
    }
    @Test void emptyFeedHasNullAverageAndInvalidPaginationOrMissingGoodsIsRejected(){
        var empty=service.feed(28L,0,10);assertThat(empty.summary().totalCount()).isZero();assertThat(empty.summary().averageRating()).isNull();
        assertThatThrownBy(()->service.feed(28L,-1,10)).isInstanceOf(BusinessException.class);assertThatThrownBy(()->service.feed(28L,0,51)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->service.feed(999L,0,10)).isInstanceOf(BusinessException.class);
    }
    Order order(long id,LocalDateTime completed,OrderStatus status){Order o=Order.builder().orderNo("ORD"+id).goodsId(28L).buyerId(10L).sellerId(20L).completedAt(completed).status(status).build();o.setId(id);o.setUpdatedAt(policy.now());return o;}
    MeetupReservation reservation(long id,LocalDateTime completed){MeetupReservation m=new MeetupReservation();m.setId(id);m.setGoodsId(28L);m.setBuyerId(10L);m.setSellerId(20L);m.setCompletedAt(completed);m.setStatus("COMPLETED");return m;}
    @Test void opportunitiesRespectAuthorshipCompletionDeadlineRolesAndBoundedGoodsScope(){
        Order available=order(1,policy.now().minusDays(7),OrderStatus.COMPLETED),expired=order(2,policy.now().minusDays(8),OrderStatus.COMPLETED),paid=order(3,null,OrderStatus.PAID),reviewed=order(4,policy.now(),OrderStatus.COMPLETED);
        Order outsider=order(5,policy.now(),OrderStatus.COMPLETED);outsider.setBuyerId(30L);outsider.setSellerId(40L);
        Order otherGoods=order(6,policy.now(),OrderStatus.COMPLETED);otherGoods.setGoodsId(99L);
        when(read.onlineTrades(28L,10L)).thenReturn(List.of(available,expired,paid,reviewed,outsider,otherGoods));when(read.onlineReviewed(28L,10L)).thenReturn(List.of(4L));
        when(read.meetupTrades(28L,10L)).thenReturn(List.of(reservation(7,policy.now()),reservation(8,policy.now()),reservation(9,null)));when(read.meetupReviewed(28L,10L)).thenReturn(List.of(8L));
        var rows=service.opportunities(28L,10L);assertThat(rows).hasSize(7);assertThat(rows.stream().filter(GoodsPublicReviewsResponse.Opportunity::canReview).map(GoodsPublicReviewsResponse.Opportunity::id)).containsExactly("ORD1","7");
        assertThat(rows.get(0).role()).isEqualTo("BUYER");assertThat(rows.get(0).actionPath()).isEqualTo("/pages/orders/detail?orderNo=ORD1");assertThat(rows.get(3).hasReviewed()).isTrue();assertThat(rows.get(5).hasReviewed()).isTrue();
        assertThatThrownBy(()->service.opportunities(28L,null)).isInstanceOf(BusinessException.class);
    }
    @Test void legacyPublicCopiesKeepScoreShapeWithoutLeakingIdentifiersOrMutatingStoredEntities(){
        Review raw=online(1,true);rows(List.of(raw),List.of(meetup(1)));
        var list=service.legacyGoodsReviews(28L,0,10,null,"time",false,null);var copy=list.getContent().get(0);
        assertThat(copy.getId()).isEqualTo(raw.getId());assertThat(copy.getRating()).isEqualTo(5);assertThat(copy.getBuyerId()).isNull();assertThat(copy.getSellerId()).isNull();assertThat(copy.getReviewerId()).isNull();assertThat(copy.getOrderId()).isNull();
        assertThat(raw.getReviewerId()).isEqualTo(10L);assertThat(raw.getOrderId()).isEqualTo(100L);
        assertThat(service.recentOnline(28L,3)).hasSize(1);assertThat(service.goodsStatistics(28L).getTotalCount()).isEqualTo(2L);
        assertThat(service.goodsStatistics(28L).getAvgRating()).isEqualTo(4d);
    }
}