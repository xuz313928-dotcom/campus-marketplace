package com.campus.marketplace.service;

import com.campus.marketplace.common.dto.request.SendMessageRequest;
import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.enums.*;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.utils.SecurityUtil;
import com.campus.marketplace.common.utils.SensitiveWordFilter;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.impl.MessageServiceImpl;
import com.campus.marketplace.websocket.WebSocketSessionManager;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.*;
import org.mockito.junit.jupiter.*;
import org.mockito.quality.Strictness;
import org.springframework.data.domain.*;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.*;
import org.springframework.web.socket.WebSocketSession;

import java.math.BigDecimal;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class MessageChatFeaturesTest {
    @Mock UserRepository users;
    @Mock GoodsRepository goods;
    @Mock OrderRepository orders;
    @Mock MessageRepository messages;
    @Mock ConversationRepository conversations;
    @Mock BlacklistRepository blacklist;
    @Mock SensitiveWordFilter sensitive;
    @Mock ComplianceService compliance;
    @Mock WebSocketSessionManager sockets;
    @Mock RedisTemplate<String, Object> redis;
    @Mock MessageSearchHistoryRepository searches;
    @Spy ObjectMapper mapper = new ObjectMapper().findAndRegisterModules();
    @InjectMocks MessageServiceImpl service;
    @TempDir Path uploads;
    MockedStatic<SecurityUtil> security;
    User sender, receiver;
    Conversation conversation;

    @BeforeEach void setup() {
        sender = user(1L, "alice");
        receiver = user(2L, "bob");
        security = mockStatic(SecurityUtil.class);
        security.when(SecurityUtil::getCurrentUsername).thenReturn("alice");
        security.when(SecurityUtil::isAuthenticated).thenReturn(true);
        when(users.findByUsername("alice")).thenReturn(Optional.of(sender));
        when(users.findById(2L)).thenReturn(Optional.of(receiver));
        conversation = Conversation.builder().user1Id(1L).user2Id(2L).lastMessageId(200L).build();
        conversation.setId(10L);
        when(conversations.findById(10L)).thenReturn(Optional.of(conversation));
        when(conversations.findByTwoUsers(1L, 2L)).thenReturn(Optional.of(conversation));
        when(messages.save(any())).thenAnswer(call -> {
            Message saved = call.getArgument(0);
            if (saved.getId() == null) saved.setId(201L);
            if (saved.getCreatedAt() == null) saved.setCreatedAt(LocalDateTime.now());
            return saved;
        });
        when(compliance.moderateText(anyString(), anyString())).thenAnswer(call ->
                new ComplianceService.TextResult(false, ComplianceAction.PASS, call.getArgument(0), Set.of()));
        ReflectionTestUtils.setField(service, "uploadDir", uploads.toString());
    }

    @AfterEach void cleanup() {
        security.close();
        if (TransactionSynchronizationManager.isSynchronizationActive()) TransactionSynchronizationManager.clearSynchronization();
    }

    User user(Long id, String username) {
        User user = User.builder().username(username).campusId(1L).status(UserStatus.ACTIVE).build();
        user.setId(id);
        user.setAvatar("/uploads/avatars/" + id + ".png");
        return user;
    }

    Goods listing(Long sellerId) {
        Goods item = Goods.builder().title("真实教材").price(new BigDecimal("25.00"))
                .sellerId(sellerId).campusId(1L).status(GoodsStatus.APPROVED)
                .images(new String[]{"/uploads/goods/2026/11/04/book.png"}).build();
        item.setId(7L);
        when(goods.findById(7L)).thenReturn(Optional.of(item));
        return item;
    }

    Message message(Long id, MessageStatus status) {
        Message row = Message.builder().conversationId(10L).senderId(1L).receiverId(2L)
                .messageType(MessageType.TEXT).content("交付沟通").status(status).isRecalled(false)
                .createdAt(LocalDateTime.now()).build();
        row.setId(id);
        return row;
    }

    @Test void goodsCardIsRebuiltFromActualListingInsteadOfClientPriceTitleOrSeller() throws Exception {
        listing(2L);
        service.sendMessage(new SendMessageRequest(2L, MessageType.GOODS_CARD,
                "{\"goodsId\":7,\"title\":\"伪造名称\",\"price\":0.01,\"sellerId\":999,\"status\":\"SOLD\"}"));
        ArgumentCaptor<Message> saved = ArgumentCaptor.forClass(Message.class);
        verify(messages).save(saved.capture());
        var card = mapper.readTree(saved.getValue().getContent());
        assertThat(card.path("goodsId").longValue()).isEqualTo(7L);
        assertThat(card.path("sellerId").longValue()).isEqualTo(2L);
        assertThat(card.path("title").asText()).isEqualTo("真实教材");
        assertThat(card.path("price").decimalValue()).isEqualByComparingTo("25.00");
        assertThat(card.path("coverImage").asText()).endsWith("/book.png");
        assertThat(card.path("status").asText()).isEqualTo("APPROVED");
        verifyNoInteractions(compliance);
    }

    @Test void senderMayShareOwnListingWithoutInventingAThirdPartySeller() {
        listing(1L);
        assertThat(service.sendMessage(new SendMessageRequest(2L, MessageType.GOODS_CARD, "{\"goodsId\":7}"))).isEqualTo(201L);
    }

    @Test void unrelatedOrUnavailableGoodsCannotBeSharedAsTrustedCard() {
        Goods item = listing(3L);
        assertThatThrownBy(() -> service.sendMessage(new SendMessageRequest(2L, MessageType.GOODS_CARD, "{\"goodsId\":7}")))
                .isInstanceOf(BusinessException.class).hasMessageContaining("双方");
        item.setSellerId(2L);
        item.setStatus(GoodsStatus.OFFLINE);
        assertThatThrownBy(() -> service.sendMessage(new SendMessageRequest(2L, MessageType.GOODS_CARD, "{\"goodsId\":7}")))
                .isInstanceOf(BusinessException.class);
        verify(messages, never()).save(any());
        verify(conversations, never()).save(any());
    }

    @ParameterizedTest
    @ValueSource(strings = {"{}", "[]", "not-json", "{\"goodsId\":0}", "{\"goodsId\":-1}",
            "{\"goodsId\":1.5}", "{\"goodsId\":1e3}", "{\"goodsId\":9223372036854775808}",
            "{\"goodsId\":\"0\"}", "{\"goodsId\":\"-1\"}", "{\"goodsId\":\"01\"}",
            "{\"goodsId\":\" 7\"}", "{\"goodsId\":\"7 \"}", "{\"goodsId\":\"+7\"}",
            "{\"goodsId\":\"1.5\"}", "{\"goodsId\":\"1e3\"}", "{\"goodsId\":\"9223372036854775808\"}",
            "{\"goodsId\":{}}", "{\"goodsId\":true}"})
    void malformedGoodsCardIsRejectedBeforeConversationWrite(String content) {
        assertThatThrownBy(() -> service.sendMessage(new SendMessageRequest(2L, MessageType.GOODS_CARD, content)))
                .isInstanceOf(BusinessException.class).hasMessageContaining("有效商品");
        verifyNoInteractions(goods);
        verify(messages, never()).save(any());
        verify(conversations, never()).save(any());
    }

    @ParameterizedTest
    @ValueSource(longs = {7L, 9223372036854775807L})
    void canonicalDecimalTextGoodsIdsAreParsedExactlyWithoutFloatingPoint(long id) throws Exception {
        Goods item = listing(2L);
        item.setId(id);
        when(goods.findById(id)).thenReturn(Optional.of(item));
        String content = mapper.writeValueAsString(Map.of("goodsId", Long.toString(id)));
        assertThat(service.sendMessage(new SendMessageRequest(2L, MessageType.GOODS_CARD, content))).isEqualTo(201L);
        verify(goods).findById(id);
        ArgumentCaptor<Message> saved = ArgumentCaptor.forClass(Message.class);
        verify(messages).save(saved.capture());
        assertThat(mapper.readTree(saved.getValue().getContent()).path("goodsId").longValue()).isEqualTo(id);
    }

    @Test void goodsCardConversationPreviewContainsReadableProductName() {
        Message row = message(200L, MessageStatus.UNREAD);
        row.setMessageType(MessageType.GOODS_CARD);
        row.setContent("{\"goodsId\":7,\"title\":\"真实教材\"}");
        when(conversations.findByUserIdPaginated(eq(1L), any(Pageable.class))).thenReturn(new PageImpl<>(List.of(conversation)));
        when(messages.findAllById(any())).thenReturn(List.of(row));
        assertThat(service.listConversations(0, 20).getContent().getFirst().getLastMessageContent()).isEqualTo("[商品] 真实教材");
        row.setContent("old-invalid-card");
        assertThat(service.listConversations(0, 20).getContent().getFirst().getLastMessageContent()).isEqualTo("[商品]");
    }

    @Test void cursorHistoryUsesExclusiveIdBoundaryAndReturnsActualReadState() {
        Message row = message(110L, MessageStatus.READ);
        row.setReadAt(LocalDateTime.now().minusSeconds(1));
        when(messages.findByConversationIdAndIdLessThanOrderByIdDesc(eq(10L), eq(120L), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(row)));
        var response = service.listMessages(10L, 0, 20, 120L).getContent().getFirst();
        assertThat(response.getMessageId()).isEqualTo(110L);
        assertThat(response.getStatus()).isEqualTo(MessageStatus.READ);
        assertThat(response.getReadAt()).isNotNull();
        assertThat(response.getSenderAvatar()).isEqualTo(sender.getAvatar());
        verify(messages).findByConversationIdAndIdLessThanOrderByIdDesc(eq(10L), eq(120L),
                argThat(page -> page.getPageNumber() == 0 && page.getPageSize() == 20
                        && page.getSort().getOrderFor("id").isDescending()));
        verify(messages, never()).findByConversationIdOrderByIdDesc(anyLong(), any());
    }

    @Test void historyPaginationRejectsOversizedOrMixedOffsetAndCursorQueries() {
        assertThatThrownBy(() -> service.listMessages(10L, 0, 51, null)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> service.listMessages(10L, 1, 20, 120L)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> service.listMessages(10L, 0, 20, -1L)).isInstanceOf(BusinessException.class);
        verifyNoInteractions(messages);
    }

    @Test void cursorHistoryStillRejectsAUserOutsideTheConversation() {
        conversation.setUser1Id(3L);
        conversation.setUser2Id(4L);
        assertThatThrownBy(() -> service.listMessages(10L, 0, 20, 120L))
                .isInstanceOf(BusinessException.class).hasMessageContaining("无权");
        verifyNoInteractions(messages);
    }

    @Test void recalledMessagesDoNotReturnOriginalContentToClients() {
        Message row = message(110L, MessageStatus.READ);
        row.setIsRecalled(true);
        when(messages.findByConversationIdOrderByIdDesc(eq(10L), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(row)));
        var response = service.listMessages(10L, 0, 20).getContent().getFirst();
        assertThat(response.getIsRecalled()).isTrue();
        assertThat(response.getContent()).isNull();
    }

    @Test void validLookingButMissingImageCannotBecomeAMessage() {
        assertThatThrownBy(() -> service.sendMessage(new SendMessageRequest(2L, MessageType.IMAGE,
                "/uploads/messages/2026/11/04/missing.png"))).isInstanceOf(BusinessException.class).hasMessageContaining("图片不存在");
        verify(messages, never()).save(any());
        verify(conversations, never()).save(any());
    }

    @Test void bannedOrDeletedParticipantsCannotSendOrReceiveNewMessages() {
        for (var state : List.of(UserStatus.BANNED, UserStatus.DELETED)) {
            receiver.setStatus(state);
            assertThatThrownBy(() -> service.sendMessage(new SendMessageRequest(2L, MessageType.TEXT, "你好")))
                    .isInstanceOf(BusinessException.class).hasMessageContaining("对方账号");
        }
        receiver.setStatus(UserStatus.ACTIVE);
        sender.setStatus(UserStatus.BANNED);
        assertThatThrownBy(() -> service.sendMessage(new SendMessageRequest(2L, MessageType.TEXT, "你好"))).isInstanceOf(BusinessException.class);
        verify(messages, never()).save(any());
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    void sendSideEffectsOnlyAppearAfterSuccessfulCommit(boolean commit) {
        TransactionSynchronizationManager.initSynchronization();
        service.sendMessage(new SendMessageRequest(2L, MessageType.TEXT, "你好"));
        verifyNoInteractions(redis, sockets);
        var syncs = TransactionSynchronizationManager.getSynchronizations();
        assertThat(syncs).hasSize(1);
        if (commit) {
            syncs.forEach(TransactionSynchronization::afterCommit);
            verify(redis).delete("msg:unread:2");
            verify(sockets).getSession(2L);
        } else {
            syncs.forEach(sync -> sync.afterCompletion(TransactionSynchronization.STATUS_ROLLED_BACK));
            verifyNoInteractions(redis, sockets);
        }
    }

    @Test void markingReadInvalidatesCachedCountInsteadOfProducingNegativeCounters() {
        when(messages.markAsReadByConversation(10L, 1L, MessageStatus.READ)).thenReturn(2);
        assertThat(service.markConversationAsRead(10L)).isEqualTo(2);
        verify(redis).delete("msg:unread:1");
        verify(redis, never()).opsForValue();
    }

    @Test void recallOfUnreadMessageRemovesItsUnreadStateAndNotifiesAfterCommit() {
        Message row = message(110L, MessageStatus.UNREAD);
        when(messages.findById(110L)).thenReturn(Optional.of(row));
        TransactionSynchronizationManager.initSynchronization();
        service.recallMessage(110L);
        assertThat(row.getIsRecalled()).isTrue();
        assertThat(row.getStatus()).isEqualTo(MessageStatus.READ);
        verifyNoInteractions(redis, sockets);
        TransactionSynchronizationManager.getSynchronizations().forEach(TransactionSynchronization::afterCommit);
        verify(redis).delete("msg:unread:2");
        verify(sockets).getSession(2L);
    }
    @Test void receiptQueryReturnsActualStatusesWithNoMessageBodyAndDeduplicatesBoundedIds() {
        var readAt = LocalDateTime.parse("2026-11-04T12:00:00");
        var receipt = new com.campus.marketplace.common.dto.response.MessageReceiptResponse(4L, 10L, MessageStatus.READ, readAt);
        when(messages.findOwnReceipts(10L, 1L, List.of(4L, 5L))).thenReturn(List.of(receipt));
        var result = service.listOwnMessageReceipts(10L, List.of(4L, 5L, 4L));
        assertThat(result).containsExactly(receipt);
        assertThat(result.getFirst().readAt()).isEqualTo(readAt);
        verify(messages).findOwnReceipts(10L, 1L, List.of(4L, 5L));
        verify(messages, never()).save(any());
    }

    @Test void receiptQueryRejectsOtherConversationsBeforeReadingMessageIds() {
        conversation.setUser1Id(8L);conversation.setUser2Id(9L);
        assertThatThrownBy(() -> service.listOwnMessageReceipts(10L, List.of(4L)))
                .isInstanceOf(BusinessException.class).hasMessageContaining("无权");
        verify(messages, never()).findOwnReceipts(any(), any(), any());
    }

    @Test void receiptQueryRequiresOneToOneHundredPositiveIds() {
        List<List<Long>> invalid = new ArrayList<>();
        invalid.add(List.of());invalid.add(Arrays.asList(1L, null));invalid.add(List.of(0L));invalid.add(List.of(-1L));
        invalid.add(java.util.stream.LongStream.rangeClosed(1, 101).boxed().toList());
        for (var ids : invalid) assertThatThrownBy(() -> service.listOwnMessageReceipts(10L, ids))
                .isInstanceOf(BusinessException.class).hasMessageContaining("100");
        assertThatThrownBy(() -> service.listOwnMessageReceipts(10L, null)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> service.listOwnMessageReceipts(0L, List.of(1L))).isInstanceOf(BusinessException.class);
        verify(messages, never()).findOwnReceipts(any(), any(), any());
    }

    @Test void missingReceiptConversationDoesNotFallbackToAnUnscopedMessageRead() {
        assertThatThrownBy(() -> service.listOwnMessageReceipts(999L, List.of(4L)))
                .isInstanceOf(BusinessException.class).hasMessageContaining("不存在");
        verify(messages, never()).findOwnReceipts(any(), any(), any());
    }

}
