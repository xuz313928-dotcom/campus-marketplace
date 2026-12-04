package com.campus.marketplace.service.meetup;

import com.campus.marketplace.common.entity.Goods;
import com.campus.marketplace.common.entity.MeetupReservation;
import com.campus.marketplace.common.entity.User;
import com.campus.marketplace.common.enums.UserStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.NotificationService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.cache.CacheManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class MeetupPreviewTest {
    @org.mockito.Mock com.campus.marketplace.service.algorithm.TransactionRiskService transactionRisk;
    @Mock MeetupReservationRepository reservations;
    @Mock MeetupEventRepository events;
    @Mock MeetupCaseRepository cases;
    @Mock MeetupReviewRepository reviews;
    @Mock GoodsRepository goods;
    @Mock OrderRepository orders;
    @Mock UserRepository users;
    @Mock CreditLedgerService credit;
    @Mock NotificationService notifications;
    @Mock CacheManager cache;
    @Mock CreditSettlementService settlements;
    @Mock CreditPolicy policy;
    @Mock MeetupEvidenceRepository evidence;
    @InjectMocks MeetupService service;

    @BeforeEach void login(){authenticate(10L,"USER");}
    @AfterEach void cleanup(){SecurityContextHolder.clearContext();}
    void authenticate(Long id,String role){
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated("viewer",null,List.of(new SimpleGrantedAuthority("ROLE_"+role))));
        User viewer=new User();viewer.setId(id);
        when(users.findByUsername("viewer")).thenReturn(Optional.of(viewer));
        lenient().when(settlements.describe(eq("MEETUP"),anyLong(),any(),anyBoolean())).thenReturn(Map.of("creditStatus","OBSERVING"));
    }
    MeetupReservation reservation(long id,long goodsId,long buyer,long seller){
        MeetupReservation row=new MeetupReservation();row.setId(id);row.setGoodsId(goodsId);row.setBuyerId(buyer);row.setSellerId(seller);
        row.setTitle("预约时的标题");row.setPrice(new BigDecimal("18.50"));row.setStatus("EXPIRED");
        return row;
    }
    Goods goods(long id,String... images){Goods item=new Goods();item.setId(id);item.setImages(images);item.setTitle("当前商品标题");item.setPrice(new BigDecimal("20.00"));return item;}
    User peer(long id,String nickname,String username){User user=new User();user.setId(id);user.setNickname(nickname);user.setUsername(username);user.setAvatar("/uploads/avatar-"+id+".png");user.setStatus(UserStatus.ACTIVE);return user;}

    @Test void listLoadsDistinctPreviewEntitiesInBatchesAndKeepsReservationSnapshots(){
        var first=reservation(100,50,10,20);var second=reservation(101,50,10,20);var sold=reservation(102,51,30,10);
        when(reservations.findByBuyerIdOrSellerIdOrderByIdDesc(10L,10L)).thenReturn(List.of(first,second,sold));
        when(goods.findAllById(List.of(50L,51L))).thenReturn(List.of(goods(50,null," "," /uploads/goods-50.png "),goods(51,"/uploads/goods-51.png")));
        when(users.findAllById(List.of(20L,30L))).thenReturn(List.of(peer(20,"卖家昵称","seller20"),peer(30,"买家昵称","buyer30")));
        var result=service.mine(null);
        assertThat(result).hasSize(3);
        assertThat(result.getFirst()).containsEntry("goodsCoverImage","/uploads/goods-50.png").containsEntry("counterpartyName","卖家昵称")
                .containsEntry("counterpartyAvatar","/uploads/avatar-20.png").containsEntry("counterpartyId","20")
                .containsEntry("title","预约时的标题").containsEntry("price",new BigDecimal("18.50"));
        assertThat(result.get(2)).containsEntry("counterpartyId","30").containsEntry("counterpartyName","买家昵称").containsEntry("viewerRole","SELLER");
        verify(goods,times(1)).findAllById(List.of(50L,51L));verify(users,times(1)).findAllById(List.of(20L,30L));
        verify(goods,never()).findById(anyLong());verify(users,never()).findById(anyLong());
    }
    @Test void roleFilterRunsBeforePreviewLoadingAndSellerSeesBuyerUsernameFallback(){
        when(reservations.findByBuyerIdOrSellerIdOrderByIdDesc(10L,10L)).thenReturn(List.of(reservation(100,50,10,20),reservation(101,51,30,10)));
        when(goods.findAllById(List.of(51L))).thenReturn(List.of(goods(51,"/uploads/51.png")));
        when(users.findAllById(List.of(30L))).thenReturn(List.of(peer(30," ","buyer30")));
        var result=service.mine("seller");
        assertThat(result).hasSize(1);assertThat(result.getFirst()).containsEntry("counterpartyName","buyer30").containsEntry("counterpartyId","30");
        verify(goods).findAllById(List.of(51L));verify(users).findAllById(List.of(30L));
    }
    @Test void emptyRoleResultDoesNotRunAnyPreviewLookup(){
        when(reservations.findByBuyerIdOrSellerIdOrderByIdDesc(10L,10L)).thenReturn(List.of(reservation(100,50,10,20)));
        assertThat(service.mine("seller")).isEmpty();verifyNoInteractions(goods);verify(users,never()).findAllById(any());
    }
    @ParameterizedTest @ValueSource(strings={"missing","soft-deleted","deletion-time","blank-images"})
    void missingOrDeletedGoodsAndAccountsNeverProduceInventedPreview(String scenario){
        when(reservations.findByBuyerIdOrSellerIdOrderByIdDesc(10L,10L)).thenReturn(List.of(reservation(100,50,10,20)));
        Goods product=goods(50,"/uploads/private-old.png");User other=peer(20,"旧资料","old-user");
        if("soft-deleted".equals(scenario)){product.setDeleted(true);other.setStatus(UserStatus.DELETED);}
        if("deletion-time".equals(scenario)){product.setDeletedAt(LocalDateTime.parse("2026-01-01T00:00:00"));other.setDeletedAt(LocalDateTime.parse("2026-01-01T00:00:00"));}
        if("blank-images".equals(scenario)){product.setImages(new String[]{null," "});other.setDeletedAt(LocalDateTime.parse("2026-01-01T00:00:00"));}
        when(goods.findAllById(List.of(50L))).thenReturn("missing".equals(scenario)?List.of():List.of(product));
        when(users.findAllById(List.of(20L))).thenReturn("missing".equals(scenario)?List.of():List.of(other));
        var result=service.mine(null).getFirst();
        assertThat(result).containsEntry("goodsCoverImage",null).containsEntry("counterpartyName",null).containsEntry("counterpartyAvatar",null).containsEntry("counterpartyId",null);
    }
    @ParameterizedTest @ValueSource(longs={10,20})
    void detailIdentifiesOppositePartyAndNeverReturnsUnrelatedAccountFields(long viewer){
        authenticate(viewer,"USER");long otherId=viewer==10?20:10;
        when(reservations.findById(100L)).thenReturn(Optional.of(reservation(100,50,10,20)));
        when(goods.findById(50L)).thenReturn(Optional.of(goods(50,"/uploads/50.png")));
        User other=peer(otherId,"对方昵称","peer"+otherId);other.setEmail("private@example.test");other.setPhone("not-public");other.setPassword("not-public");
        when(users.findById(otherId)).thenReturn(Optional.of(other));
        var result=service.detail(100L);
        assertThat(result).containsEntry("counterpartyId",String.valueOf(otherId)).containsEntry("counterpartyName","对方昵称").containsEntry("goodsCoverImage","/uploads/50.png");
        assertThat(result).doesNotContainKeys("email","phone","password","counterpartyEmail","counterpartyPhone","counterpartyPassword");
    }
    @Test void forbiddenViewerCannotTriggerAnyPreviewReads(){
        authenticate(90L,"USER");when(reservations.findById(100L)).thenReturn(Optional.of(reservation(100,50,10,20)));
        assertThatThrownBy(()->service.detail(100L)).isInstanceOf(BusinessException.class);
        verifyNoInteractions(goods);verify(users,never()).findById(anyLong());verify(users,never()).findAllById(any());
    }
    @Test void administratorIsNotPretendedToBeOneOfTheTradeParties(){
        authenticate(90L,"ADMIN");when(reservations.findById(100L)).thenReturn(Optional.of(reservation(100,50,10,20)));
        when(goods.findById(50L)).thenReturn(Optional.of(goods(50,"/uploads/50.png")));
        var result=service.detail(100L);
        assertThat(result).containsEntry("viewerRole","ADMIN").containsEntry("counterpartyId",null).containsEntry("counterpartyName",null).containsEntry("counterpartyAvatar",null);
        verify(users,never()).findById(anyLong());
    }
}