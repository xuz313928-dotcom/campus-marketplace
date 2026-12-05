package com.campus.marketplace.service.meetup;

import com.campus.marketplace.common.entity.Goods;
import com.campus.marketplace.common.entity.MeetupCase;
import com.campus.marketplace.common.entity.MeetupReservation;
import com.campus.marketplace.common.entity.User;
import com.campus.marketplace.common.enums.GoodsStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.security.PermissionCodes;
import com.campus.marketplace.repository.GoodsRepository;
import com.campus.marketplace.repository.MeetupCaseRepository;
import com.campus.marketplace.repository.MeetupEventRepository;
import com.campus.marketplace.repository.MeetupReservationRepository;
import com.campus.marketplace.repository.MeetupReviewRepository;
import com.campus.marketplace.repository.OrderRepository;
import com.campus.marketplace.repository.UserRepository;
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
import org.springframework.cache.concurrent.ConcurrentMapCache;
import org.springframework.cache.transaction.TransactionAwareCacheDecorator;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** Verifies the observable reservation lifecycle without Redis, a web server, or external accounts. */
@ExtendWith(MockitoExtension.class)
class MeetupServiceTest {
    @org.mockito.Mock com.campus.marketplace.service.algorithm.TransactionRiskService transactionRisk;

    @Mock private MeetupReservationRepository reservations;
    @Mock private MeetupEventRepository events;
    @Mock private MeetupCaseRepository cases;
    @Mock private MeetupReviewRepository reviews;
    @Mock private GoodsRepository goodsRepository;
    @Mock private OrderRepository orders;
    @Mock private UserRepository users;
    @Mock private CreditLedgerService credit;
    @Mock private NotificationService notifications;
    @Mock private CacheManager cacheManager;
    @Mock private CreditSettlementService settlements;
    @Mock private com.campus.marketplace.repository.MeetupEvidenceRepository evidence;
    @org.mockito.Spy private CreditPolicy policy = new CreditPolicy(java.time.Clock.system(java.time.ZoneId.of("Asia/Shanghai")));
    @InjectMocks private MeetupService service;

    private MeetupReservation reservation;
    private Goods goods;
    private final List<MeetupCase> pendingCases = new ArrayList<>();

    @BeforeEach
    void setUp() {
        goods = new Goods();
        goods.setId(50L);
        goods.setSellerId(20L);
        goods.setStatus(GoodsStatus.APPROVED);
        goods.setTitle("Used textbook");
        goods.setPrice(new BigDecimal("25.00"));

        reservation = new MeetupReservation();
        reservation.setId(100L);
        reservation.setGoodsId(goods.getId());
        reservation.setBuyerId(10L);
        reservation.setSellerId(20L);
        reservation.setTitle(goods.getTitle());
        reservation.setPrice(goods.getPrice());
        reservation.setStatus("AWAITING_MEETUP");
        reservation.setActiveGoodsId(goods.getId());

        lenient().when(reservations.lockById(100L)).thenReturn(Optional.of(reservation));
        lenient().when(goodsRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(goods));
        lenient().when(users.findByUsername(anyString())).thenAnswer(invocation -> {
            User user = new User();
            user.setId(Long.valueOf(invocation.getArgument(0, String.class)));
            return Optional.of(user);
        });
        User activeSeller = new User();
        activeSeller.setId(20L);
        lenient().when(users.findById(20L)).thenReturn(Optional.of(activeSeller));
        lenient().when(cases.countUnresolved(100L))
                .thenAnswer(invocation -> pendingCases.stream().filter(item -> "PENDING".equals(item.getStatus()) || "PENDING".equals(item.getAppealStatus())).count());
        lenient().when(cases.findByReservationIdOrderByIdAsc(100L)).thenReturn(pendingCases);
        lenient().when(cases.findReservationId(anyLong())).thenReturn(Optional.of(100L));
        lenient().when(settlements.describe(org.mockito.ArgumentMatchers.anyString(),anyLong(),org.mockito.ArgumentMatchers.any(),org.mockito.ArgumentMatchers.anyBoolean())).thenReturn(Map.of("creditStatus","OBSERVING"));
        lenient().when(cases.findById(anyLong())).thenAnswer(invocation -> pendingCases.stream()
                .filter(item -> item.getId().equals(invocation.getArgument(0))).findFirst());
        TransactionSynchronizationManager.initSynchronization();
    }

    @AfterEach
    void tearDown() {
        TransactionSynchronizationManager.clearSynchronization();
        SecurityContextHolder.clearContext();
    }

    @Test
    void bannedOrDeletedSellerCannotReceiveNewReservations() {
        login(10L, false);
        User seller = new User();
        seller.setId(20L);
        when(users.findById(20L)).thenReturn(Optional.of(seller));
        for (var state : List.of(com.campus.marketplace.common.enums.UserStatus.BANNED,
                com.campus.marketplace.common.enums.UserStatus.DELETED)) {
            seller.setStatus(state);
            assertThatThrownBy(() -> service.create(50L, "Library", policy.now().plusHours(1)))
                    .isInstanceOf(BusinessException.class).hasMessageContaining("卖家账号不可用");
        }
        seller.setStatus(com.campus.marketplace.common.enums.UserStatus.ACTIVE);
        seller.setDeletedAt(LocalDateTime.now());
        assertThatThrownBy(() -> service.create(50L, "Library", policy.now().plusHours(1)))
                .isInstanceOf(BusinessException.class).hasMessageContaining("卖家账号不可用");
        verify(reservations, never()).save(org.mockito.ArgumentMatchers.any());
        verifyNoInteractions(events, notifications);
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    void bothConfirmationOrdersCompleteAndSellTheGoodsExactlyOnce(boolean buyerFirst) {
        login(buyerFirst ? 10L : 20L, false);
        Map<String, Object> first = service.confirm(100L);
        assertThat(first.get("status")).isEqualTo("PARTIALLY_CONFIRMED");
        assertThat(goods.getStatus()).isEqualTo(GoodsStatus.APPROVED);
        assertThat(reservation.getActiveGoodsId()).isEqualTo(50L);
        verifyNoInteractions(credit);

        login(buyerFirst ? 20L : 10L, false);
        Map<String, Object> completed = service.confirm(100L);
        assertCompleted(completed);
        LocalDateTime completedAt = reservation.getCompletedAt();

        login(10L, false);
        assertCompleted(service.confirm(100L));
        login(20L, false);
        assertCompleted(service.confirm(100L));
        assertThat(reservation.getCompletedAt()).isEqualTo(completedAt);
        verify(settlements).schedule(org.mockito.ArgumentMatchers.eq("MEETUP"),org.mockito.ArgumentMatchers.eq(100L),org.mockito.ArgumentMatchers.eq(10L),org.mockito.ArgumentMatchers.eq(20L),org.mockito.ArgumentMatchers.any(LocalDateTime.class));
        verify(goodsRepository).save(goods);
    }

    @Test
    void repeatingFirstConfirmationDoesNotCompleteOrRewardTheReservation() {
        login(10L, false);
        service.confirm(100L);
        Map<String, Object> repeated = service.confirm(100L);

        assertThat(repeated.get("status")).isEqualTo("PARTIALLY_CONFIRMED");
        assertThat(reservation.isBuyerConfirmed()).isTrue();
        assertThat(reservation.isSellerConfirmed()).isFalse();
        assertThat(reservation.getActiveGoodsId()).isEqualTo(50L);
        assertThat(goods.getStatus()).isEqualTo(GoodsStatus.APPROVED);
        verifyNoInteractions(credit);
        verify(goodsRepository, never()).save(goods);
    }

    @Test
    void resolvingDisputeAutomaticallyCompletesBothConfirmedReservationOnlyOnce() {
        addCase(200L);
        confirmBothWithPendingDispute();
        login(30L, true);
        service.decide(200L, "REJECTED", null, "No violation found");

        assertCompletedState();
        assertThat(pendingCases.getFirst().getStatus()).isEqualTo("REJECTED");
        login(10L, false);
        assertCompleted(service.confirm(100L));
        login(20L, false);
        assertCompleted(service.confirm(100L));
        verify(settlements).schedule(org.mockito.ArgumentMatchers.eq("MEETUP"),org.mockito.ArgumentMatchers.eq(100L),org.mockito.ArgumentMatchers.eq(10L),org.mockito.ArgumentMatchers.eq(20L),org.mockito.ArgumentMatchers.any(LocalDateTime.class));
        verify(goodsRepository).save(goods);
    }

    @Test
    void completionWaitsUntilTheLastPendingDisputeIsResolved() {
        addCase(200L);
        addCase(201L);
        confirmBothWithPendingDispute();
        login(30L, true);
        service.decide(200L, "REJECTED", null, "First case closed");

        assertThat(reservation.getStatus()).isEqualTo("PARTIALLY_CONFIRMED");
        assertThat(reservation.getActiveGoodsId()).isEqualTo(50L);
        assertThat(goods.getStatus()).isEqualTo(GoodsStatus.APPROVED);
        verifyNoInteractions(credit);

        service.decide(201L, "INSUFFICIENT", null, "Last case closed");
        assertCompletedState();
        verify(settlements).schedule(org.mockito.ArgumentMatchers.eq("MEETUP"),org.mockito.ArgumentMatchers.eq(100L),org.mockito.ArgumentMatchers.eq(10L),org.mockito.ArgumentMatchers.eq(20L),org.mockito.ArgumentMatchers.any(LocalDateTime.class));
    }

    @Test
    void closingDisputeBeforeSecondConfirmationDoesNotCompletePrematurely() {
        addCase(200L);
        login(10L, false);
        service.confirm(100L);
        login(30L, true);
        service.decide(200L, "REJECTED", null, "No violation found");

        assertThat(reservation.getStatus()).isEqualTo("PARTIALLY_CONFIRMED");
        assertThat(goods.getStatus()).isEqualTo(GoodsStatus.APPROVED);
        verifyNoInteractions(credit);

        login(20L, false);
        assertCompleted(service.confirm(100L));
        verify(settlements).schedule(org.mockito.ArgumentMatchers.eq("MEETUP"),org.mockito.ArgumentMatchers.eq(100L),org.mockito.ArgumentMatchers.eq(10L),org.mockito.ArgumentMatchers.eq(20L),org.mockito.ArgumentMatchers.any(LocalDateTime.class));
    }

    @Test
    void alreadyCompletedReservationAcceptsRepeatedConfirmationWithoutRewards() {
        reservation.setStatus("COMPLETED");
        reservation.setBuyerConfirmed(true);
        reservation.setSellerConfirmed(true);
        reservation.setCompletedAt(LocalDateTime.now().minusHours(1));
        reservation.setActiveGoodsId(null);
        goods.setStatus(GoodsStatus.SOLD);

        login(10L, false);
        assertCompleted(service.confirm(100L));
        login(20L, false);
        assertCompleted(service.confirm(100L));

        verifyNoInteractions(credit);
        verify(goodsRepository, never()).save(goods);
    }

    @Test
    void soldGoodsDetailCacheIsInvalidatedAfterCommitEvenWithTransactionAwareCache() {
        ConcurrentMapCache cache = new ConcurrentMapCache("goods:detail");
        cache.put(50L, "APPROVED");
        when(cacheManager.getCache("goods:detail")).thenReturn(new TransactionAwareCacheDecorator(cache));

        login(10L, false);
        service.confirm(100L);
        login(20L, false);
        service.confirm(100L);
        assertThat(cache.get(50L)).isNotNull();

        // Invoke commit callbacks while synchronization is active, as Spring does.
        for (TransactionSynchronization synchronization : TransactionSynchronizationManager.getSynchronizations()) {
            synchronization.afterCommit();
        }
        assertThat(cache.get(50L)).isNull();
    }

    @Test
    void completedViewHidesReviewActionAfterMyReview() {
        reservation.setStatus("COMPLETED"); reservation.setCompletedAt(policy.now()); reservation.setBuyerConfirmed(true); reservation.setSellerConfirmed(true);
        var reviewed=new com.campus.marketplace.common.entity.MeetupReview(); reviewed.setReviewerId(10L);
        when(reviews.findByReservationIdAndReviewerId(100L,10L)).thenReturn(Optional.of(reviewed));
        login(10L,false);
        Map<String,Object> view=service.confirm(100L);
        assertThat(view.get("viewerRole")).isEqualTo("BUYER");
        assertThat(view.get("hasReviewed")).isEqualTo(true); assertThat(view.get("canReview")).isEqualTo(false);
        assertThat(view.get("actions")).asList().doesNotContain("review");
    }

    @Test
    void pendingDisputeExplainsWhyBothConfirmationsDoNotComplete() {
        addCase(200L); login(10L,false); service.confirm(100L); login(20L,false);
        var view=service.confirm(100L);
        assertThat(view.get("statusLabel")).isEqualTo("争议处理中，暂停完成");
        assertThat(view.get("pendingCaseCount")).isEqualTo(1L);
        verifyNoInteractions(credit);
    }


    @ParameterizedTest
    @ValueSource(longs = {10L, 20L})
    void pendingCancellationBlocksEitherPartysStaleConfirmation(long userId) {
        reservation.setCancelRequesterId(10L);
        reservation.setCancelReason("Schedule changed");
        login(userId, false);

        assertThatThrownBy(() -> service.confirm(100L))
                .isInstanceOf(BusinessException.class).hasMessageContaining("取消协商");
        assertThat(reservation.getStatus()).isEqualTo("AWAITING_MEETUP");
        assertThat(reservation.isBuyerConfirmed()).isFalse();
        assertThat(reservation.isSellerConfirmed()).isFalse();
        assertThat(reservation.getCancelRequesterId()).isEqualTo(10L);
        assertThat(reservation.getActiveGoodsId()).isEqualTo(50L);
        verifyNoInteractions(events, settlements, credit);
        verify(reservations, never()).save(reservation);
    }

    @Test
    void repeatingMyCancellationRequestPreservesOriginalRequestWithoutDuplicateEvent() {
        login(10L, false);
        service.cancel(100L, "Original reason");
        var repeated = service.cancel(100L, "Retry must not rewrite reason");

        assertThat(reservation.getCancelRequesterId()).isEqualTo(10L);
        assertThat(reservation.getCancelReason()).isEqualTo("Original reason");
        assertThat(repeated.get("status")).isEqualTo("AWAITING_MEETUP");
        assertThat(repeated.get("actions")).asList().doesNotContain("confirm", "respondCancel");
        verify(events).save(org.mockito.ArgumentMatchers.any());
        verify(reservations).save(reservation);
        assertThat(TransactionSynchronizationManager.getSynchronizations()).hasSize(1);
    }

    @Test
    void counterpartyCannotOverwritePendingCancellationRequest() {
        reservation.setCancelRequesterId(10L);
        reservation.setCancelReason("Buyer requested cancellation");
        login(20L, false);

        assertThatThrownBy(() -> service.cancel(100L, "Overwrite request"))
                .isInstanceOf(BusinessException.class).hasMessageContaining("取消申请");
        assertThat(reservation.getCancelRequesterId()).isEqualTo(10L);
        assertThat(reservation.getCancelReason()).isEqualTo("Buyer requested cancellation");
        verifyNoInteractions(events, settlements, credit);
        verify(reservations, never()).save(reservation);
    }

    @ParameterizedTest
    @ValueSource(strings = {"PENDING_SELLER", "PARTIALLY_CONFIRMED", "COMPLETED", "CANCELLED", "REJECTED", "EXPIRED"})
    void staleCancellationResponseCannotMutateOtherStates(String state) {
        reservation.setStatus(state);
        reservation.setCancelRequesterId(10L);
        login(20L, false);

        assertThatThrownBy(() -> service.respondCancel(100L, true))
                .isInstanceOf(BusinessException.class).hasMessageContaining("取消");
        assertThat(reservation.getStatus()).isEqualTo(state);
        assertThat(reservation.getActiveGoodsId()).isEqualTo(50L);
        verifyNoInteractions(events, settlements, credit);
        verify(reservations, never()).save(reservation);
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    void cancellationResponseCannotReleaseAlreadyConfirmedGoods(boolean buyerConfirmed) {
        reservation.setBuyerConfirmed(buyerConfirmed);
        reservation.setSellerConfirmed(!buyerConfirmed);
        reservation.setCancelRequesterId(10L);
        login(20L, false);

        assertThatThrownBy(() -> service.respondCancel(100L, true))
                .isInstanceOf(BusinessException.class).hasMessageContaining("取消");
        assertThat(reservation.getStatus()).isEqualTo("AWAITING_MEETUP");
        assertThat(reservation.getActiveGoodsId()).isEqualTo(50L);
        verifyNoInteractions(events, settlements, credit);
        verify(reservations, never()).save(reservation);
    }

    @Test
    void acceptingCancellationClearsNegotiationAndRejectsLateRepeatedResponse() {
        reservation.setCancelRequesterId(10L);
        login(20L, false);
        var cancelled = service.respondCancel(100L, true);

        assertThat(cancelled.get("status")).isEqualTo("CANCELLED");
        assertThat(cancelled.get("cancelRequesterId")).isNull();
        assertThat(reservation.getActiveGoodsId()).isNull();
        assertThatThrownBy(() -> service.respondCancel(100L, true))
                .isInstanceOf(BusinessException.class);
        verify(events).save(org.mockito.ArgumentMatchers.any());
        verify(reservations).save(reservation);
        // 首次成功取消会读取展示状态；迟到响应不得再查询或触发任何结算写入。
        verify(settlements).describe("MEETUP", 100L, null, false);
        org.mockito.Mockito.verifyNoMoreInteractions(settlements);
        verifyNoInteractions(credit);
    }

    @Test
    void decliningCancellationRestoresTheNormalBilateralConfirmationFlow() {
        reservation.setCancelRequesterId(10L);
        login(20L, false);
        var resumed = service.respondCancel(100L, false);

        assertThat(resumed.get("actions")).asList().contains("confirm", "requestCancel");
        assertThat(reservation.getCancelRequesterId()).isNull();
        service.confirm(100L);
        login(10L, false);
        assertCompleted(service.confirm(100L));
    }



    @Test
    void sameCampusBuyerCanCreateReservation() {
        prepareCreation(1L, 1L, false);
        var created = service.create(50L, "Library", policy.now().plusHours(1));
        assertThat(created.get("status")).isEqualTo("PENDING_SELLER");
        verify(transactionRisk).linkTrade(42L,"MEETUP",100L);
        verify(reservations).save(org.mockito.ArgumentMatchers.any(MeetupReservation.class));
    }

    @Test
    void crossCampusBuyerCannotReserveOrHoldGoods() {
        prepareCreation(1L, 2L, false);
        assertThatThrownBy(() -> service.create(50L, "Library", policy.now().plusHours(1)))
                .isInstanceOf(BusinessException.class).hasMessageContaining("跨校区");
        verify(reservations, never()).save(org.mockito.ArgumentMatchers.any(MeetupReservation.class));
        verifyNoInteractions(events, settlements, credit);
    }

    @Test
    void existingCrossCampusPermissionAllowsReservation() {
        prepareCreation(1L, 2L, true);
        var created = service.create(50L, "Library", policy.now().plusHours(1));
        assertThat(created.get("status")).isEqualTo("PENDING_SELLER");
        verify(reservations).save(org.mockito.ArgumentMatchers.any(MeetupReservation.class));
    }

    @ParameterizedTest
    @ValueSource(strings = {"cancel", "reject"})
    void cancellationReasonAcceptsExactlyTwoHundredCharactersAfterTrim(String operation) {
        String reason = "x".repeat(200);
        if ("reject".equals(operation)) {
            reservation.setStatus("PENDING_SELLER");
            login(20L, false);
            service.reject(100L, " " + reason + " ");
        } else {
            login(10L, false);
            service.cancel(100L, " " + reason + " ");
        }
        assertThat(reservation.getCancelReason()).isEqualTo(reason);
        verify(reservations).save(reservation);
    }

    @ParameterizedTest
    @ValueSource(strings = {"cancel", "reject"})
    void cancellationReasonRejectsTwoHundredAndOneCharactersBeforeMutation(String operation) {
        if ("reject".equals(operation)) {
            reservation.setStatus("PENDING_SELLER");
            login(20L, false);
        } else {
            login(10L, false);
        }
        String state = reservation.getStatus();
        assertThatThrownBy(() -> {
            if ("reject".equals(operation)) service.reject(100L, "x".repeat(201));
            else service.cancel(100L, "x".repeat(201));
        }).isInstanceOf(BusinessException.class).hasMessageContaining("200");
        assertThat(reservation.getCancelReason()).isNull();
        assertThat(reservation.getCancelRequesterId()).isNull();
        assertThat(reservation.getStatus()).isEqualTo(state);
        verify(reservations, never()).save(reservation);
        verifyNoInteractions(events, settlements, credit);
    }

    @Test
    void mapLocationIsNormalizedPersistedAndReturnedWithTheReservation() {
        prepareCreation(1L, 1L, false);
        var created = service.create(50L, " 校园图书馆 ", policy.now().plusHours(1), " 校园路 1 号 ",
                new BigDecimal("39.123456789"), new BigDecimal("116.987654321"), "GCJ02");
        var saved = org.mockito.ArgumentCaptor.forClass(MeetupReservation.class);
        verify(reservations).save(saved.capture());
        assertThat(saved.getValue().getMeetupPlace()).isEqualTo("校园图书馆");
        assertThat(saved.getValue().getMeetupAddress()).isEqualTo("校园路 1 号");
        assertThat(saved.getValue().getMeetupLatitude()).isEqualByComparingTo("39.1234568");
        assertThat(saved.getValue().getMeetupLongitude()).isEqualByComparingTo("116.9876543");
        assertThat(saved.getValue().getMeetupCoordinateSystem()).isEqualTo("GCJ02");
        assertThat(created).containsEntry("meetupAddress", "校园路 1 号").containsEntry("meetupCoordinateSystem", "GCJ02");
        assertThat((BigDecimal) created.get("meetupLatitude")).isEqualByComparingTo(saved.getValue().getMeetupLatitude());
        assertThat((BigDecimal) created.get("meetupLongitude")).isEqualByComparingTo(saved.getValue().getMeetupLongitude());
    }

    @Test
    void legacyTextOnlyReservationKeepsCoordinatesAndCoordinateSystemUnknown() {
        prepareCreation(1L, 1L, false);
        var created = service.create(50L, "Library", policy.now().plusHours(1));
        assertThat(created).containsKeys("meetupAddress", "meetupLatitude", "meetupLongitude", "meetupCoordinateSystem");
        assertThat(created.get("meetupAddress")).isNull();
        assertThat(created.get("meetupLatitude")).isNull();
        assertThat(created.get("meetupLongitude")).isNull();
        assertThat(created.get("meetupCoordinateSystem")).isNull();
    }

    @Test
    void optionalAddressCanBeStoredWithoutInventingMapCoordinates() {
        prepareCreation(1L, 1L, false);
        var created = service.create(50L, "Library", policy.now().plusHours(1), " 地 ".trim().repeat(255), null, null, null);
        assertThat(created.get("meetupAddress")).isEqualTo("地".repeat(255));
        assertThat(created.get("meetupLatitude")).isNull();
        assertThat(created.get("meetupCoordinateSystem")).isNull();
    }

    @Test
    void oversizedAddressIsRejectedBeforeHoldingTheGoods() {
        prepareCreation(1L, 1L, false);
        assertThatThrownBy(() -> service.create(50L, "Library", policy.now().plusHours(1), "地".repeat(256), null, null, null))
                .isInstanceOf(BusinessException.class).hasMessageContaining("255");
        verify(reservations, never()).save(org.mockito.ArgumentMatchers.any(MeetupReservation.class));
        verifyNoInteractions(events, settlements, credit);
    }

    @Test
    void coordinatesMustBePairedInRangeAndExplicitlyGcj02BeforeAnyMutation() {
        prepareCreation(1L, 1L, false);
        Object[][] rejected = {
                {new BigDecimal("39"), null, "GCJ02", "成对"},
                {null, new BigDecimal("116"), "GCJ02", "成对"},
                {new BigDecimal("90.0000001"), new BigDecimal("116"), "GCJ02", "范围"},
                {new BigDecimal("-90.0000001"), new BigDecimal("116"), "GCJ02", "范围"},
                {new BigDecimal("39"), new BigDecimal("180.0000001"), "GCJ02", "范围"},
                {new BigDecimal("39"), new BigDecimal("-180.0000001"), "GCJ02", "范围"},
                {new BigDecimal("39"), new BigDecimal("116"), "WGS84", "GCJ02"},
                {new BigDecimal("39"), new BigDecimal("116"), null, "GCJ02"},
                {null, null, "GCJ02", "未提供经纬度"},
                {new BigDecimal("1E-100000"), new BigDecimal("116"), "GCJ02", "小数位"}
        };
        for (Object[] row : rejected) {
            assertThatThrownBy(() -> service.create(50L, "Library", policy.now().plusHours(1), null,
                    (BigDecimal) row[0], (BigDecimal) row[1], (String) row[2]))
                    .isInstanceOf(BusinessException.class).hasMessageContaining((String) row[3]);
        }
        verify(reservations, never()).save(org.mockito.ArgumentMatchers.any(MeetupReservation.class));
        verifyNoInteractions(events, settlements, credit);
    }

    @ParameterizedTest
    @org.junit.jupiter.params.provider.CsvSource({"90,180", "-90,-180", "0,0"})
    void coordinateBoundariesAndRealZeroCoordinatesAreAccepted(String latitude, String longitude) {
        prepareCreation(1L, 1L, false);
        var created = service.create(50L, "Library", policy.now().plusHours(1), null,
                new BigDecimal(latitude), new BigDecimal(longitude), "GCJ02");
        assertThat((BigDecimal) created.get("meetupLatitude")).isEqualByComparingTo(latitude);
        assertThat((BigDecimal) created.get("meetupLongitude")).isEqualByComparingTo(longitude);
        assertThat(created.get("meetupCoordinateSystem")).isEqualTo("GCJ02");
    }
    private void prepareCreation(Long buyerCampus, Long goodsCampus, boolean crossCampusPermission) {
        lenient().when(transactionRisk.assessForTrade(50L,10L)).thenReturn(Map.of("assessmentId",42L));
        User buyer = new User();
        buyer.setId(10L);
        buyer.setCampusId(buyerCampus);
        goods.setCampusId(goodsCampus);
        when(users.findByUsername("10")).thenReturn(Optional.of(buyer));
        lenient().when(reservations.save(org.mockito.ArgumentMatchers.any(MeetupReservation.class)))
                .thenAnswer(invocation -> {
                    MeetupReservation created = invocation.getArgument(0);
                    created.setId(100L);
                    return created;
                });
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                "10", "", crossCampusPermission
                    ? List.of(new SimpleGrantedAuthority(PermissionCodes.SYSTEM_CAMPUS_CROSS)) : List.of()));
    }


    private void confirmBothWithPendingDispute() {
        login(10L, false);
        service.confirm(100L);
        login(20L, false);
        Map<String, Object> waiting = service.confirm(100L);
        assertThat(waiting.get("status")).isEqualTo("PARTIALLY_CONFIRMED");
        assertThat(reservation.isBuyerConfirmed()).isTrue();
        assertThat(reservation.isSellerConfirmed()).isTrue();
        assertThat(reservation.getCompletedAt()).isNull();
        assertThat(reservation.getActiveGoodsId()).isEqualTo(50L);
        assertThat(goods.getStatus()).isEqualTo(GoodsStatus.APPROVED);
        verifyNoInteractions(credit);
    }

    private void addCase(long id) {
        MeetupCase item = new MeetupCase();
        item.setId(id);
        item.setReservationId(100L);
        item.setReporterId(10L);
        item.setAccusedId(20L);
        item.setStatus("PENDING");
        pendingCases.add(item);
    }

    private void login(long id, boolean admin) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                Long.toString(id), "", admin ? List.of(new SimpleGrantedAuthority("ROLE_ADMIN")) : List.of()));
    }

    private void assertCompleted(Map<String, Object> result) {
        assertThat(result.get("status")).isEqualTo("COMPLETED");
        assertThat(result.get("actions")).asList().contains("review");
        assertCompletedState();
    }

    private void assertCompletedState() {
        assertThat(reservation.getStatus()).isEqualTo("COMPLETED");
        assertThat(reservation.getCompletedAt()).isNotNull();
        assertThat(reservation.getActiveGoodsId()).isNull();
        assertThat(goods.getStatus()).isEqualTo(GoodsStatus.SOLD);
    }
}