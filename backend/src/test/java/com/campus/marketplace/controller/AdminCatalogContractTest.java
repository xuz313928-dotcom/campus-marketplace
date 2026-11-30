package com.campus.marketplace.controller;

import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.enums.*;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.utils.SecurityUtil;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.*;
import org.junit.jupiter.api.*;
import org.springframework.context.annotation.*;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AdminCatalogContractTest {
    AnnotationConfigApplicationContext context;
    AdminCatalogController controller;
    GoodsRepository goods; ReviewRepository reviews; MeetupReviewRepository meetups; AuditLogService audit;
    @Configuration @EnableMethodSecurity @org.springframework.cache.annotation.EnableCaching static class Config {
        @Bean org.springframework.cache.CacheManager caches(){return new org.springframework.cache.concurrent.ConcurrentMapCacheManager("goods:detail");}
        @Bean GoodsRepository goods(){return mock(GoodsRepository.class);}
        @Bean ReviewRepository reviews(){return mock(ReviewRepository.class);}
        @Bean MeetupReviewRepository meetups(){return mock(MeetupReviewRepository.class);}
        @Bean NotificationRepository notifications(){return mock(NotificationRepository.class);}
        @Bean PermissionRepository permissions(){return mock(PermissionRepository.class);}
        @Bean ReportRepository reports(){return mock(ReportRepository.class);}
        @Bean AuditLogService audit(){return mock(AuditLogService.class);}
        @Bean PaymentAdminService payments(){return mock(PaymentAdminService.class);}
        @Bean ReviewService reviewService(){return mock(ReviewService.class);}
        @Bean UserRepository users(){return mock(UserRepository.class);}
        @Bean UserService userService(){return mock(UserService.class);}
        @Bean NotificationService notice(){return mock(NotificationService.class);}
        @Bean MeetupReservationRepository reservations(){return mock(MeetupReservationRepository.class);}
        @Bean OrderRepository orders(){return mock(OrderRepository.class);}
        @Bean AdminCatalogController catalog(GoodsRepository g,ReviewRepository r,MeetupReviewRepository m,NotificationRepository n,PermissionRepository p,AuditLogService a,ReportRepository reports,UserRepository users,UserService userService,NotificationService notice,MeetupReservationRepository reservations,OrderRepository orders){return new AdminCatalogController(g,r,m,n,p,a,reports,users,userService,notice,reservations,orders);}
        @Bean PaymentAdminController paymentController(PaymentAdminService p){return new PaymentAdminController(p);}
        @Bean ReviewController reviewController(ReviewService r){return new ReviewController(r);}
    }
    @BeforeEach void setup(){
        context=new AnnotationConfigApplicationContext(Config.class);controller=context.getBean(AdminCatalogController.class);
        goods=context.getBean(GoodsRepository.class);reviews=context.getBean(ReviewRepository.class);
        meetups=context.getBean(MeetupReviewRepository.class);audit=context.getBean(AuditLogService.class);
    }
    @AfterEach void close(){SecurityContextHolder.clearContext();context.close();}
    void login(String... permissions){SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken("operator","unused",Arrays.stream(permissions).map(SimpleGrantedAuthority::new).toList()));}
    @Test void studentCannotReadAdminData(){
        login("ROLE_STUDENT");
        assertThrows(AccessDeniedException.class,()->controller.goods(null,null,null,0,20));
        assertThrows(AccessDeniedException.class,()->controller.reviews("MEETUP",null,null,0,20));
        assertThrows(AccessDeniedException.class,()->controller.notifications(null,null,0,20));
        assertThrows(AccessDeniedException.class,()->controller.permissions());
        verifyNoInteractions(goods,reviews,meetups);
    }
    @Test void readOnlyOperatorCannotMutate(){
        login("system:goods:view");
        assertThrows(AccessDeniedException.class,()->controller.goodsStatus(1L,new AdminCatalogController.Decision("核实后执行下架","OFFLINE")));
        assertThrows(AccessDeniedException.class,()->controller.reviewStatus("MEETUP",1L,new AdminCatalogController.Decision("评价内容需要隐藏","HIDDEN")));
        verifyNoInteractions(goods,reviews,meetups,audit);
    }
    @Test void oldReviewAuditRouteAlsoRequiresPermission(){
        login("ROLE_STUDENT");
        var old=context.getBean(ReviewController.class);
        assertThrows(AccessDeniedException.class,()->old.getPendingReviews(0,20));
        assertThrows(AccessDeniedException.class,()->old.auditReview(1L,false,"隐藏"));
        verifyNoInteractions(context.getBean(ReviewService.class));
    }
    @Test void goodsQueryClampsPageSize(){
        login("system:goods:view");when(goods.findAll(any(Specification.class),any(Pageable.class))).thenReturn(Page.empty(PageRequest.of(0,20)));
        controller.goods("教材",GoodsStatus.OFFLINE,null,-1,10000);
        verify(goods).findAll(any(Specification.class),argThat((Pageable p)->p.getPageNumber()==0&&p.getPageSize()==100));
    }
    @Test void lockedAndSoldGoodsCannotBeTakenOffline(){
        login("system:goods:approve");
        for(var state:List.of(GoodsStatus.LOCKED,GoodsStatus.SOLD)){
            var g=new Goods();g.setId(9L);g.setStatus(state);when(goods.findByIdForUpdate(9L)).thenReturn(Optional.of(g));
            assertThrows(BusinessException.class,()->controller.goodsStatus(9L,new AdminCatalogController.Decision("审核测试下架原因","OFFLINE")));
            assertEquals(state,g.getStatus());
        }
        verify(goods,never()).save(any());verifyNoInteractions(audit);
    }
    @Test void activeMeetupPreventsDirectDelistingAndPunishment(){
        login("system:goods:approve");
        var item=new Goods();item.setId(9L);item.setSellerId(3L);item.setStatus(GoodsStatus.APPROVED);
        when(goods.findByIdForUpdate(9L)).thenReturn(Optional.of(item));
        when(context.getBean(MeetupReservationRepository.class).existsByActiveGoodsId(9L)).thenReturn(true);
        assertThrows(BusinessException.class,()->controller.goodsStatus(9L,new AdminCatalogController.Decision("正在核实商品问题","OFFLINE")));
        assertEquals(GoodsStatus.APPROVED,item.getStatus());
        assertThrows(BusinessException.class,()->controller.goodsViolation(9L,new AdminCatalogController.GoodsViolation(AdminCatalogController.ViolationAction.WARN,"正在核实商品问题",null)));
        verify(goods,never()).save(any());
        verifyNoInteractions(audit,context.getBean(UserService.class),context.getBean(NotificationService.class));
    }
    @Test void activeOnlineOrderPreventsDirectPunishment(){
        login("system:goods:approve");
        var item=new Goods();item.setId(9L);item.setStatus(GoodsStatus.APPROVED);
        when(goods.findByIdForUpdate(9L)).thenReturn(Optional.of(item));
        when(context.getBean(OrderRepository.class).existsByGoodsIdAndStatusNot(9L,OrderStatus.CANCELLED)).thenReturn(true);
        assertThrows(BusinessException.class,()->controller.goodsViolation(9L,new AdminCatalogController.GoodsViolation(AdminCatalogController.ViolationAction.WARN,"正在核实商品问题",null)));
        assertEquals(GoodsStatus.APPROVED,item.getStatus());
        verify(goods,never()).save(any());
        verifyNoInteractions(audit,context.getBean(UserService.class),context.getBean(NotificationService.class));
    }
    @Test void offlineGoodsCanBeRestoredDirectlyAndRecordReason(){
        login("system:goods:approve");var g=new Goods();g.setId(9L);g.setSellerId(3L);g.setStatus(GoodsStatus.OFFLINE);
        var seller=new User();seller.setId(3L);seller.setStatus(UserStatus.ACTIVE);
        when(context.getBean(UserRepository.class).findById(3L)).thenReturn(Optional.of(seller));
        var cache=context.getBean(org.springframework.cache.CacheManager.class).getCache("goods:detail");cache.put(9L,"stale");
        when(goods.findByIdForUpdate(9L)).thenReturn(Optional.of(g));
        try(var security=mockStatic(SecurityUtil.class)){security.when(SecurityUtil::getCurrentUserId).thenReturn(1L);security.when(SecurityUtil::getCurrentUsername).thenReturn("operator");
            controller.goodsStatus(9L,new AdminCatalogController.Decision("补充说明完成重新上架","APPROVED"));
        }
        assertEquals(GoodsStatus.APPROVED,g.getStatus());verify(goods).save(g);assertNull(cache.get(9L));
        verify(audit).logAction(eq(1L),eq("operator"),eq(AuditActionType.UPDATE),eq("GOODS"),eq(9L),contains("OFFLINE → APPROVED"),eq("SUCCESS"),isNull(),isNull());
    }
    @Test void voidedMeetupReviewCannotBeRestored(){
        login("system:review:manage");var r=new MeetupReview();r.setId(7L);r.setVoided(true);
        when(meetups.findById(7L)).thenReturn(Optional.of(r));
        assertThrows(BusinessException.class,()->controller.reviewStatus("MEETUP",7L,new AdminCatalogController.Decision("尝试恢复已作废评价","NORMAL")));
        verify(meetups,never()).save(any());verifyNoInteractions(audit);
    }
    @Test void meetupModerationRetainsStarsAndOriginalContent(){
        login("system:review:manage");var r=new MeetupReview();r.setId(7L);r.setStars(2);r.setContent("需要审核的原始文字");
        when(meetups.findById(7L)).thenReturn(Optional.of(r));
        try(var security=mockStatic(SecurityUtil.class)){security.when(SecurityUtil::getCurrentUserId).thenReturn(1L);security.when(SecurityUtil::getCurrentUsername).thenReturn("operator");
            controller.reviewStatus("MEETUP",7L,new AdminCatalogController.Decision("包含与交易无关内容","HIDDEN"));
        }
        assertTrue(r.isHiddenText());assertFalse(r.isVoided());assertEquals(2,r.getStars());assertEquals("需要审核的原始文字",r.getContent());
        verify(audit).logAction(anyLong(),anyString(),any(),eq("MEETUP_REVIEW"),eq(7L),contains("NORMAL → HIDDEN"),anyString(),isNull(),isNull());
    }
    @Test void onlineModerationRetainsRating(){
        login("system:review:manage");var r=new Review();r.setId(8L);r.setStatus(ReviewStatus.REPORTED);r.setRating(1);
        when(reviews.findById(8L)).thenReturn(Optional.of(r));
        try(var security=mockStatic(SecurityUtil.class)){security.when(SecurityUtil::getCurrentUserId).thenReturn(1L);security.when(SecurityUtil::getCurrentUsername).thenReturn("operator");
            controller.reviewStatus("ONLINE",8L,new AdminCatalogController.Decision("核对内容后保留原评价","NORMAL"));
        }
        assertEquals(1,r.getRating());assertEquals(ReviewStatus.NORMAL,r.getStatus());verify(reviews).save(r);
    }
    @Test void invalidReviewTypeRejected(){login("system:review:manage");assertThrows(BusinessException.class,()->controller.reviews("INVALID",null,null,0,20));verifyNoInteractions(reviews,meetups);}
    @Test void paymentRouteHasOneContextPrefixAndRequiresAuthority() throws Exception {
        var payment=context.getBean(PaymentAdminController.class);login("ROLE_STUDENT");
        assertThrows(AccessDeniedException.class,()->payment.listPayments(null,null,null,null,null,0,20));
        login("system:order:view");when(context.getBean(PaymentAdminService.class).listPayments(null,null,null,null,null,0,20)).thenReturn(Page.empty(PageRequest.of(0,20)));
        var mvc=MockMvcBuilders.standaloneSetup(payment).build();
        mvc.perform(get("/admin/payments")).andExpect(status().isOk());
        mvc.perform(get("/api/admin/payments")).andExpect(status().isNotFound());
    }
    private Goods listingForViolation(GoodsStatus status){
        Goods item=new Goods();item.setId(9L);item.setSellerId(3L);item.setTitle("违规商品");item.setStatus(status);
        User seller=new User();seller.setId(3L);seller.setStatus(UserStatus.ACTIVE);
        when(goods.findByIdForUpdate(9L)).thenReturn(Optional.of(item));
        lenient().when(context.getBean(UserRepository.class).findById(3L)).thenReturn(Optional.of(seller));
        return item;
    }
    @Test void warningTakesGoodsOfflineNotifiesSellerAndKeepsAnAuditRecord(){
        login("system:goods:approve");Goods item=listingForViolation(GoodsStatus.APPROVED);
        try(var security=mockStatic(SecurityUtil.class)){
            security.when(SecurityUtil::getCurrentUserId).thenReturn(1L);
            security.when(SecurityUtil::getCurrentUsername).thenReturn("operator");
            controller.goodsViolation(9L,new AdminCatalogController.GoodsViolation(AdminCatalogController.ViolationAction.WARN,"已核实商品描述违规",null));
        }
        assertEquals(GoodsStatus.OFFLINE,item.getStatus());
        verifyNoInteractions(context.getBean(UserService.class));
        verify(context.getBean(NotificationService.class)).sendNotification(eq(3L),eq(NotificationType.SYSTEM_ANNOUNCEMENT),eq("商品违规处理"),contains("已核实商品描述违规"),eq(9L),eq("goods"),eq("/goods/9"));
        verify(audit).logAction(eq(1L),eq("operator"),eq(AuditActionType.UPDATE),eq("GOODS"),eq(9L),contains("警告发布者 #3"),eq("SUCCESS"),isNull(),isNull());
    }
    @Test void goodsModeratorCannotBanAccountsWithoutSeparatePermission(){
        login("system:goods:approve");
        assertThrows(AccessDeniedException.class,()->controller.goodsViolation(9L,new AdminCatalogController.GoodsViolation(AdminCatalogController.ViolationAction.BAN,"商品发布行为违规",7)));
        verifyNoInteractions(goods,context.getBean(UserService.class));
    }
    @Test void banUsesTheActualGoodsSellerAndRequiresDuration(){
        login("system:goods:approve");Goods item=listingForViolation(GoodsStatus.APPROVED);
        try(var security=mockStatic(SecurityUtil.class)){
            security.when(()->SecurityUtil.hasAuthority("system:user:ban")).thenReturn(true);
            security.when(SecurityUtil::getCurrentUserId).thenReturn(1L);
            security.when(SecurityUtil::getCurrentUsername).thenReturn("operator");
            assertThrows(BusinessException.class,()->controller.goodsViolation(9L,new AdminCatalogController.GoodsViolation(AdminCatalogController.ViolationAction.BAN,"已核实商品发布违规",null)));
            controller.goodsViolation(9L,new AdminCatalogController.GoodsViolation(AdminCatalogController.ViolationAction.BAN,"已核实商品发布违规",7));
        }
        assertEquals(GoodsStatus.OFFLINE,item.getStatus());
        verify(context.getBean(UserService.class)).banUser(argThat(request->request.userId().equals(3L)&&request.days()==7&&request.reason().contains("商品 #9")));
    }
    @Test void lockedOrSoldGoodsCannotBeModeratedOutsideTradeResolution(){
        login("system:goods:approve");
        for(GoodsStatus status:List.of(GoodsStatus.LOCKED,GoodsStatus.SOLD)){
            listingForViolation(status);
            assertThrows(BusinessException.class,()->controller.goodsViolation(9L,new AdminCatalogController.GoodsViolation(AdminCatalogController.ViolationAction.WARN,"需要进一步核对交易事实",null)));
        }
        verify(goods,never()).save(any());
        verifyNoInteractions(context.getBean(UserService.class),context.getBean(NotificationService.class));
    }

}
