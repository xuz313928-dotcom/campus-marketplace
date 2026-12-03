package com.campus.marketplace.service;

import com.campus.marketplace.common.dto.SupportDtos;
import com.campus.marketplace.common.dto.SupportDtos.*;
import com.campus.marketplace.common.entity.SupportConversation;
import com.campus.marketplace.common.entity.AssistantTurn;
import com.campus.marketplace.common.entity.SupportMessage;
import com.campus.marketplace.common.entity.SupportSettings;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import com.campus.marketplace.repository.SupportConversationRepository;
import com.campus.marketplace.repository.AssistantTurnRepository;
import com.campus.marketplace.repository.SupportMessageRepository;
import com.campus.marketplace.repository.SupportSettingsRepository;
import com.campus.marketplace.service.algorithm.GroundedModelClient;
import com.campus.marketplace.service.algorithm.PlatformKnowledge;
import com.campus.marketplace.service.algorithm.TradingAssistantService;
import com.campus.marketplace.service.meetup.CreditPolicy;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.EntityManagerFactory;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.FilterType;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.orm.jpa.persistenceunit.PersistenceManagedTypes;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;
import javax.sql.DataSource;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@SpringJUnitConfig(CustomerSupportServiceTest.Config.class)
class CustomerSupportServiceTest {
    @Autowired CustomerSupportService service;
    @Autowired SupportConversationRepository conversations;
    @Autowired SupportMessageRepository messages;
    @Autowired SupportSettingsRepository settings;
    @Autowired AssistantTurnRepository assistantTurns;
    @Autowired ObjectMapper json;
    @Autowired TradingAssistantService assistant;
    @Autowired GroundedModelClient model;
    @Autowired CreditPolicy clock;
    @Autowired PlatformTransactionManager txManager;
    void tx(Runnable work){new TransactionTemplate(txManager).execute(status->{work.run();return null;});}
    void admin(){SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(9L,null,List.of(new SimpleGrantedAuthority("ROLE_ADMIN"))));}
    @BeforeEach void setup(){
        SecurityContextHolder.clearContext();reset(assistant,model);tx(()->{messages.deleteAllInBatch();conversations.deleteAllInBatch();settings.deleteAllInBatch();assistantTurns.deleteAllInBatch();});admin();
    }
    @AfterEach void cleanup(){SecurityContextHolder.clearContext();}
    Detail create(){return service.create(1L,new Create("交易咨询",null,null,null,UUID.randomUUID().toString()));}
    Detail createAi(){when(model.configured()).thenReturn(true);service.configure(9L,true);return create();}
    Long id(Detail detail){return Long.valueOf(detail.id());}
    Map<String,Object> answer(){return Map.of("mode","GROUNDED_MODEL","answer","以平台已核验的记录为准。","advice",List.of("请在订单详情提交售后申请。"),"citations",List.of(new PlatformKnowledge.Rule("AFTERSALES-APPEAL","售后规则","由平台按证据审核，助手不执行退款。","/pages/orders/index")));}
    Map<String,Object> guidance(){var result=new java.util.HashMap<>(answer());result.put("mode","FIXED_GUIDANCE");return result;}
    @Test void unconfiguredConversationPersistsInRealHumanQueueAndStaffReplyHasItsOwnRole(){
        when(assistant.askGuidance(any(),anyString(),any(),any(),any())).thenReturn(guidance());
        Detail created=create();assertThat(created.status()).isEqualTo("WAITING");assertThat(created.messages()).extracting(SupportDtos.Message::role).containsExactly("SYSTEM");
        Detail sent=service.send(1L,id(created),new Send("如何查询进度","user-1"));assertThat(sent.messages()).extracting(SupportDtos.Message::role).containsExactly("SYSTEM","USER","AI");
        assertThat(sent.messages().getLast().mode()).isEqualTo("FIXED_GUIDANCE");
        assertThat(service.queue(9L,0,20,"WAITING").getContent()).extracting(Summary::id).containsExactly(created.id());
        Detail taken=service.takeover(9L,id(created));assertThat(taken.status()).isEqualTo("HUMAN");assertThat(taken.assignedStaffId()).isEqualTo(9L);
        Detail reply=service.staffSend(9L,id(created),new Send("请在订单详情查看进度","staff-1"));assertThat(reply.messages().getLast().role()).isEqualTo("STAFF");
        assertThat(service.staffSend(9L,id(created),new Send("请在订单详情查看进度","staff-1")).messages()).hasSize(reply.messages().size());
        verify(assistant,never()).ask(any(),any(),any(),any(),any());
    }
    @ParameterizedTest @ValueSource(strings={"MODEL_OFF","SUPPORT_OFF","MODEL_READY"})
    void waitingKeepsItsQueueAndAnswersOnceUntilRealStaffTakeover(String mode){
        boolean ready=!mode.equals("MODEL_OFF"),enabled=!mode.equals("SUPPORT_OFF"),useModel=ready&&enabled;
        when(model.configured()).thenReturn(ready);when(model.configurationRevision()).thenReturn("model-config-1");service.configure(9L,enabled);
        Detail created=service.create(1L,new Create("人工咨询",28L,null,null,"waiting-create",null,true));Long conversation=id(created);
        assertThat(created.status()).isEqualTo("WAITING");assertThat(created.messages()).extracting(SupportDtos.Message::role).containsExactly("SYSTEM");
        assertThat(created.messages().getFirst().content()).contains("尚未由人工接待","继续向助手提问");
        assertThat(service.status(1L).notice()).contains("等待人工","停止自动回复");
        org.mockito.stubbing.Answer<Map<String,Object>> committed=call->{
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
            assertThat(messages.findByConversationIdOrderByIdAsc(conversation)).extracting(SupportMessage::getRole).containsExactly("SYSTEM","USER");
            return useModel?answer():guidance();
        };
        if(useModel)when(assistant.ask(any(),anyString(),any(),any(),any())).thenAnswer(committed);
        else when(assistant.askGuidance(any(),anyString(),any(),any(),any())).thenAnswer(committed);
        Detail sent=service.send(1L,conversation,new Send("waiting-question","waiting-message"));
        assertThat(sent.status()).isEqualTo("WAITING");assertThat(sent.assignedStaffId()).isNull();
        assertThat(sent.messages()).extracting(SupportDtos.Message::role).containsExactly("SYSTEM","USER","AI");
        assertThat(sent.messages().getLast().mode()).isEqualTo(useModel?"GROUNDED_MODEL":"FIXED_GUIDANCE");
        assertThat(sent.messages().getLast().citations()).isNotEmpty();
        assertThat(service.send(1L,conversation,new Send("waiting-question","waiting-message")).messages()).containsExactlyElementsOf(sent.messages());
        assertThat(service.queue(9L,0,20,"WAITING").getContent()).extracting(Summary::id).containsExactly(created.id());
        assertThat(service.adminGet(9L,conversation).messages()).containsExactlyElementsOf(sent.messages());
        assertThat(service.takeover(9L,conversation).status()).isEqualTo("HUMAN");
        Detail human=service.send(1L,conversation,new Send("staff-follow-up","after-takeover"));
        assertThat(human.status()).isEqualTo("HUMAN");assertThat(human.messages().getLast().role()).isEqualTo("USER");
        assertThat(human.messages()).filteredOn(message->message.role().equals("AI")).hasSize(1);
        assertThat(service.staffSend(9L,conversation,new Send("staff-response","staff-answer")).messages().getLast().role()).isEqualTo("STAFF");
        assertThat(service.queue(9L,0,20,"WAITING")).isEmpty();
        verify(assistant,times(useModel?1:0)).ask(any(),anyString(),any(),any(),any());
        verify(assistant,times(useModel?0:1)).askGuidance(any(),anyString(),any(),any(),any());
    }
    @ParameterizedTest @ValueSource(strings={"FIXED_RESPONSE","MODEL_FAILURE"})
    void waitingFallsBackToRealGuidanceWithoutClaimingHumanReception(String outcome){
        when(model.configured()).thenReturn(true);service.configure(9L,true);
        Detail created=service.create(1L,new Create("人工咨询",null,null,null,"waiting-fallback",null,true));
        if(outcome.equals("FIXED_RESPONSE"))when(assistant.ask(any(),anyString(),any(),any(),any())).thenReturn(guidance());
        else{when(assistant.ask(any(),anyString(),any(),any(),any())).thenThrow(new IllegalStateException("provider-diagnostic"));when(assistant.askGuidance(any(),anyString(),any(),any(),any())).thenReturn(guidance());}
        Detail result=service.send(1L,id(created),new Send("waiting-question","fallback-message"));
        assertThat(result.status()).isEqualTo("WAITING");assertThat(result.assignedStaffId()).isNull();
        assertThat(result.messages().getLast().role()).isEqualTo("AI");assertThat(result.messages().getLast().mode()).isEqualTo("FIXED_GUIDANCE");
        assertThat(result.messages()).noneMatch(message->message.content().contains("provider-diagnostic"));
    }
    @ParameterizedTest @ValueSource(strings={"TAKEOVER","CLOSE","DISABLE","DISABLE_ENABLE","MODEL_REVISION","MODEL_DISABLED","NEWER_MESSAGE","GUIDANCE_TAKEOVER"})
    void lateWaitingAnswerCannotCrossTakeoverCloseConfigurationOrNewQuestion(String action)throws Exception{
        boolean guidanceOnly=action.equals("GUIDANCE_TAKEOVER");
        when(model.configured()).thenReturn(!guidanceOnly);when(model.configurationRevision()).thenReturn("model-config-1");service.configure(9L,true);
        Detail created=service.create(1L,new Create("人工咨询",null,null,null,"waiting-race",null,true));Long conversation=id(created);
        CountDownLatch entered=new CountDownLatch(1),release=new CountDownLatch(1);
        org.mockito.stubbing.Answer<Map<String,Object>> delayed=call->{
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
            entered.countDown();assertThat(release.await(5,TimeUnit.SECONDS)).isTrue();
            var result=new java.util.HashMap<>(guidanceOnly?guidance():answer());result.put("answer","old-answer");return result;
        };
        if(guidanceOnly)when(assistant.askGuidance(eq(1L),eq("old-question"),isNull(),isNull(),isNull())).thenAnswer(delayed);
        else when(assistant.ask(eq(1L),eq("old-question"),isNull(),isNull(),isNull())).thenAnswer(delayed);
        var executor=Executors.newSingleThreadExecutor();
        try{
            var pending=executor.submit(()->service.send(1L,conversation,new Send("old-question","waiting-race-first")));
            assertThat(entered.await(5,TimeUnit.SECONDS)).isTrue();
            assertThat(service.send(1L,conversation,new Send("old-question","waiting-race-first")).messages()).hasSize(2);
            switch(action){
                case "TAKEOVER","GUIDANCE_TAKEOVER"->service.takeover(9L,conversation);
                case "CLOSE"->service.close(1L,conversation);
                case "DISABLE"->service.configure(9L,false);
                case "DISABLE_ENABLE"->{service.configure(9L,false);service.configure(9L,true);}
                case "MODEL_REVISION"->when(model.configurationRevision()).thenReturn("model-config-2");
                case "MODEL_DISABLED"->when(model.configured()).thenReturn(false);
                case "NEWER_MESSAGE"->{
                    var fresh=new java.util.HashMap<>(answer());fresh.put("answer","new-answer");
                    when(assistant.ask(eq(1L),eq("new-question"),isNull(),isNull(),isNull())).thenReturn(fresh);
                    service.send(1L,conversation,new Send("new-question","waiting-race-second"));
                }
                default->throw new AssertionError();
            }
            release.countDown();Detail result=pending.get(8,TimeUnit.SECONDS);
            assertThat(result.messages()).noneMatch(message->message.content().contains("old-answer"));
            assertThat(result.status()).isEqualTo(action.contains("TAKEOVER")?"HUMAN":action.equals("CLOSE")?"CLOSED":"WAITING");
            assertThat(result.messages()).filteredOn(message->message.role().equals("AI")).hasSize(action.equals("NEWER_MESSAGE")?1:0);
            if(action.equals("NEWER_MESSAGE"))assertThat(result.messages().getLast().content()).contains("new-answer");
            assertThat(conversations.findById(conversation).orElseThrow().getPendingToken()).isNull();
            verify(assistant,times(guidanceOnly?0:action.equals("NEWER_MESSAGE")?2:1)).ask(any(),anyString(),any(),any(),any());
            verify(assistant,times(guidanceOnly?1:0)).askGuidance(any(),anyString(),any(),any(),any());
        }finally{release.countDown();executor.shutdownNow();executor.awaitTermination(3,TimeUnit.SECONDS);}
    }
    @Test void waitingQueueRecoversExpiredAssistantRequestsWithoutLosingHumanApplication(){
        Detail created=service.create(1L,new Create("人工咨询",null,null,null,"expired-waiting",null,true));Long conversation=id(created);
        tx(()->{SupportConversation row=conversations.findById(conversation).orElseThrow();row.setPendingToken(UUID.randomUUID().toString());row.setPendingSince(clock.now().minusSeconds(60));conversations.save(row);});
        assertThat(service.queue(9L,0,20,"WAITING").getContent()).extracting(Summary::id).containsExactly(created.id());
        assertThat(conversations.findById(conversation).orElseThrow().getPendingToken()).isNull();
        Detail recovered=service.get(1L,conversation);assertThat(recovered.status()).isEqualTo("WAITING");assertThat(recovered.messages()).hasSize(2);
        assertThat(recovered.messages().getLast().content()).contains("可以重新提问","仍在排队");
        assertThat(service.get(1L,conversation).messages()).containsExactlyElementsOf(recovered.messages());
        when(assistant.askGuidance(any(),anyString(),any(),any(),any())).thenReturn(guidance());
        assertThat(service.send(1L,conversation,new Send("new-question","after-expiry")).messages().getLast().mode()).isEqualTo("FIXED_GUIDANCE");
    }
    @Test void explicitHumanCreationPersistsTheInitialQuestionAtomicallyEvenWhenAiIsReady(){
        when(model.configured()).thenReturn(true);service.configure(9L,true);clearInvocations(model);
        Create request=new Create("预约需要帮助",28L,null,null,"initial-human","请帮我核对预约确认步骤。",true);
        Detail result=service.create(1L,request);
        assertThat(result.status()).isEqualTo("WAITING");assertThat(result.goodsId()).isEqualTo(28L);
        assertThat(result.messages()).extracting(SupportDtos.Message::role).containsExactly("SYSTEM","USER");
        assertThat(result.messages().getLast().content()).isEqualTo("请帮我核对预约确认步骤。");
        assertThat(result.lastMessagePreview()).isEqualTo("请帮我核对预约确认步骤。");
        assertThat(service.queue(9L,0,20,"WAITING").getContent()).extracting(Summary::id).containsExactly(result.id());
        verify(assistant).validateContext(1L,28L,null,null);verify(assistant,never()).ask(any(),any(),any(),any(),any());verifyNoInteractions(model);
    }
    @Test void unifiedHumanConversationKeepsTheSameMessagesForStudentAdminAndClosedHistory(){
        when(model.configured()).thenReturn(true);service.configure(9L,true);
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(1L,null,List.of(new SimpleGrantedAuthority("ROLE_USER"))));
        Detail started=service.create(1L,new Create("客服链路验收",null,null,8L,"flow-create","initial-question",true));
        Long conversationId=id(started);
        assertThat(started.status()).isEqualTo("WAITING");
        assertThat(started.messages()).extracting(SupportDtos.Message::role).containsExactly("SYSTEM","USER");
        assertThat(started.messages().getLast().content()).isEqualTo("initial-question");

        admin();
        Summary queued=service.queue(9L,0,20,"WAITING").getContent().getFirst();
        assertThat(queued.id()).isEqualTo(started.id());assertThat(queued.lastMessagePreview()).isEqualTo("initial-question");
        assertThat(queued.contextType()).isEqualTo("MEETUP");assertThat(queued.contextId()).isEqualTo("8");
        Detail accepted=service.takeover(9L,conversationId);
        assertThat(accepted.status()).isEqualTo("HUMAN");assertThat(accepted.assignedStaffId()).isEqualTo(9L);
        assertThat(service.queue(9L,0,20,"WAITING")).isEmpty();
        assertThat(service.queue(9L,0,20,"HUMAN").getContent()).extracting(Summary::id).containsExactly(started.id());

        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(1L,null,List.of(new SimpleGrantedAuthority("ROLE_USER"))));
        Detail supplemented=service.send(1L,conversationId,new Send("follow-up-question","flow-followup"));
        assertThat(supplemented.status()).isEqualTo("HUMAN");
        assertThat(supplemented.messages()).extracting(SupportDtos.Message::role).containsExactly("SYSTEM","USER","SYSTEM","USER");
        admin();
        Detail staffView=service.adminGet(9L,conversationId);
        assertThat(staffView.messages()).containsExactlyElementsOf(supplemented.messages());
        Detail replied=service.staffSend(9L,conversationId,new Send("staff-response","flow-reply"));
        assertThat(replied.messages().getLast().role()).isEqualTo("STAFF");

        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(1L,null,List.of(new SimpleGrantedAuthority("ROLE_USER"))));
        Detail received=service.get(1L,conversationId);
        assertThat(received.messages()).containsExactlyElementsOf(replied.messages());
        assertThat(received.messages()).extracting(SupportDtos.Message::role).containsExactly("SYSTEM","USER","SYSTEM","USER","STAFF");
        assertThat(received.messages().getLast().content()).isEqualTo("staff-response");
        Summary activeHistory=service.mine(1L,0,20,null).getContent().getFirst();
        assertThat(activeHistory.id()).isEqualTo(started.id());assertThat(activeHistory.status()).isEqualTo("HUMAN");
        assertThat(activeHistory.lastMessagePreview()).isEqualTo(received.lastMessagePreview());
        Detail closed=service.close(1L,conversationId);
        assertThat(closed.status()).isEqualTo("CLOSED");
        assertThat(closed.messages().subList(0,received.messages().size())).containsExactlyElementsOf(received.messages());
        assertThat(closed.messages().getLast().role()).isEqualTo("SYSTEM");
        assertThat(service.get(1L,conversationId).messages()).containsExactlyElementsOf(closed.messages());
        Summary closedHistory=service.mine(1L,0,20,"CLOSED").getContent().getFirst();
        assertThat(closedHistory.id()).isEqualTo(started.id());assertThat(closedHistory.status()).isEqualTo("CLOSED");
        assertThat(closedHistory.contextId()).isEqualTo("8");

        admin();
        Detail adminClosed=service.adminGet(9L,conversationId);
        assertThat(adminClosed.messages()).containsExactlyElementsOf(closed.messages());
        assertThat(service.queue(9L,0,20,"CLOSED").getContent()).extracting(Summary::id).containsExactly(started.id());
        assertThat(conversations.count()).isEqualTo(1);assertThat(messages.count()).isEqualTo(6);
        verify(assistant,never()).ask(any(),any(),any(),any(),any());
    }
    @Test void initialCreateRetryKeepsOneQuestionAndRejectsChangesToTheQuestionOrHumanIntent(){
        Create request=new Create("客服帮助",null,null,8L,"initial-retry","我要咨询这笔预约。",true);
        Detail first=service.create(1L,request),retry=service.create(1L,request);
        assertThat(retry.id()).isEqualTo(first.id());assertThat(messages.count()).isEqualTo(2);assertThat(conversations.count()).isEqualTo(1);
        assertThatThrownBy(()->service.create(1L,new Create("客服帮助",null,null,8L,"initial-retry","换一个问题",true))).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->service.create(1L,new Create("客服帮助",null,null,8L,"initial-retry","我要咨询这笔预约。",false))).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->service.create(1L,new Create("客服帮助",null,null,8L,"initial-retry"))).isInstanceOf(BusinessException.class);
        service.takeover(9L,id(first));service.staffSend(9L,id(first),new Send("已收到问题","staff-initial"));service.close(1L,id(first));
        Detail closedRetry=service.create(1L,request);assertThat(closedRetry.status()).isEqualTo("CLOSED");assertThat(closedRetry.messages()).hasSize(5);
        verify(assistant,times(1)).validateContext(1L,null,null,8L);
    }
    @Test void aiInitialQuestionIsCommittedBeforeModelRunsAndRetryDoesNotCallModelAgain(){
        when(model.configured()).thenReturn(true);service.configure(9L,true);
        Create request=new Create("售后帮助",null,null,null,"initial-ai","怎么申请售后？",false);
        when(assistant.ask(eq(1L),eq("怎么申请售后？"),isNull(),isNull(),isNull())).thenAnswer(call->{
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
            SupportConversation row=conversations.findByOwnerIdAndClientRequestId(1L,"initial-ai").orElseThrow();
            assertThat(messages.findByConversationIdOrderByIdAsc(row.getId())).extracting(SupportMessage::getRole).containsExactly("SYSTEM","USER");
            return answer();
        });
        Detail created=service.create(1L,request),retry=service.create(1L,request);
        assertThat(created.messages()).extracting(SupportDtos.Message::role).containsExactly("SYSTEM","USER","AI");
        assertThat(retry.messages()).extracting(SupportDtos.Message::id).containsExactlyElementsOf(created.messages().stream().map(SupportDtos.Message::id).toList());
        verify(assistant,times(1)).ask(any(),any(),any(),any(),any());
    }
    @Test void initialAiFallbackRetainsTheQuestionAndQueuesHumanWithoutInventingAiReply(){
        when(model.configured()).thenReturn(true);service.configure(9L,true);
        when(assistant.ask(any(),any(),any(),any(),any())).thenReturn(Map.of("mode","FIXED_GUIDANCE","answer","不能冒充 AI"));
        Detail result=service.create(1L,new Create("商品帮助",null,null,null,"initial-fallback","我想咨询商品情况",false));
        assertThat(result.status()).isEqualTo("WAITING");assertThat(result.messages()).extracting(SupportDtos.Message::role).containsExactly("SYSTEM","USER","SYSTEM");
        assertThat(result.messages().get(1).content()).isEqualTo("我想咨询商品情况");
    }
    @Test void invalidOrUnauthorizedInitialQuestionsDoNotWriteAnyConversationOrContactAi(){
        for(String initial:List.of(""," ","字".repeat(601))){
            assertThatThrownBy(()->service.create(1L,new Create("帮助",null,null,null,"invalid-initial",initial,true))).isInstanceOf(BusinessException.class);
        }
        doThrow(new BusinessException(ErrorCode.FORBIDDEN)).when(assistant).validateContext(1L,null,"OTHER",null);
        assertThatThrownBy(()->service.create(1L,new Create("帮助",null,"OTHER",null,"unauthorized-initial","首条问题",true))).isInstanceOf(BusinessException.class);
        assertThat(conversations.count()).isZero();assertThat(messages.count()).isZero();verifyNoInteractions(model);
        assertThat(new Create("帮助",null,null,null,"redacted","私密首条消息",true).toString()).doesNotContain("私密首条消息");
    }
    @Test void requestedHumanWithoutInitialMessageKeepsLegacyCreationAndIdempotency(){
        when(model.configured()).thenReturn(true);service.configure(9L,true);
        Create request=new Create("需要人工",null,null,null,"human-no-message",null,true);
        Detail created=service.create(1L,request);assertThat(created.status()).isEqualTo("WAITING");assertThat(created.messages()).hasSize(1);
        assertThat(service.create(1L,request).id()).isEqualTo(created.id());
        assertThatThrownBy(()->service.create(1L,new Create("需要人工",null,null,null,"human-no-message"))).isInstanceOf(BusinessException.class);
    }
    @Test void retryDuringInitialAiAndHumanTakeoverNeverReplaysAiOrOverwritesStaff()throws Exception{
        when(model.configured()).thenReturn(true);service.configure(9L,true);
        Create request=new Create("请核验交易",null,null,null,"initial-inflight","请帮我看交易流程",false);
        CountDownLatch entered=new CountDownLatch(1),release=new CountDownLatch(1);
        when(assistant.ask(any(),any(),any(),any(),any())).thenAnswer(call->{entered.countDown();assertThat(release.await(5,TimeUnit.SECONDS)).isTrue();return answer();});
        var executor=Executors.newSingleThreadExecutor();
        try{
            var pending=executor.submit(()->service.create(1L,request));assertThat(entered.await(5,TimeUnit.SECONDS)).isTrue();
            Detail retry=service.create(1L,request);assertThat(retry.messages()).hasSize(2);
            service.takeover(9L,id(retry));release.countDown();Detail result=pending.get(8,TimeUnit.SECONDS);
            assertThat(result.status()).isEqualTo("HUMAN");assertThat(result.messages()).noneMatch(message->"AI".equals(message.role()));
            assertThat(conversations.count()).isEqualTo(1);verify(assistant,times(1)).ask(any(),any(),any(),any(),any());
        }finally{release.countDown();executor.shutdownNow();executor.awaitTermination(3,TimeUnit.SECONDS);}
    }
    @Test void realGroundedModeIsTheOnlyAiRoleAndModelRunsAfterCommitOutsideTransaction(){
        Detail created=createAi();when(assistant.ask(eq(1L),anyString(),isNull(),isNull(),isNull())).thenAnswer(call->{assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();assertThat(messages.findByConversationIdOrderByIdAsc(id(created))).hasSize(2);return answer();});
        Detail result=service.send(1L,id(created),new Send("怎么申请售后","message-1"));
        assertThat(result.status()).isEqualTo("AI");assertThat(result.messages()).extracting(SupportDtos.Message::role).containsExactly("SYSTEM","USER","AI");
        assertThat(result.messages().getLast().mode()).isEqualTo("GROUNDED_MODEL");assertThat(result.messages().getLast().citations()).hasSize(1);
        assertThat(conversations.findById(id(created)).orElseThrow().getPendingToken()).isNull();
    }
    @Test void fixedGuidanceAndProviderFailureBecomeSystemMessagesAndWaitingInsteadOfFakeAi(){
        Detail first=createAi();when(assistant.ask(any(),anyString(),any(),any(),any())).thenReturn(Map.of("mode","FIXED_GUIDANCE","answer","固定指引不应标记AI"));
        Detail fixed=service.send(1L,id(first),new Send("怎么售后","fixed"));assertThat(fixed.status()).isEqualTo("WAITING");assertThat(fixed.messages()).noneMatch(m->m.role().equals("AI"));
        Detail second=create();when(assistant.ask(any(),anyString(),any(),any(),any())).thenThrow(new IllegalStateException("internal-provider-diagnostic"));
        Detail failed=service.send(1L,id(second),new Send("怎么售后","failure"));assertThat(failed.status()).isEqualTo("WAITING");assertThat(failed.messages()).noneMatch(m->m.content().contains("internal-provider-diagnostic"));
    }
    @Test void messageRetriesAreIdempotentButSameKeyWithDifferentContentIsRejected(){
        Detail created=createAi();when(assistant.ask(any(),anyString(),any(),any(),any())).thenReturn(answer());
        Detail first=service.send(1L,id(created),new Send("查看售后","retry-key"));Detail retry=service.send(1L,id(created),new Send("查看售后","retry-key"));
        assertThat(retry.messages()).extracting(SupportDtos.Message::id).containsExactlyElementsOf(first.messages().stream().map(SupportDtos.Message::id).toList());
        assertThatThrownBy(()->service.send(1L,id(created),new Send("另一条内容","retry-key"))).isInstanceOf(BusinessException.class);
        verify(assistant,times(1)).ask(any(),anyString(),any(),any(),any());
    }
    @Test void creationRetriesReturnOriginalConversationAndRejectChangedContext(){
        Create request=new Create("订单帮助",null,"ORD-TEST",null,"create-id");Detail first=service.create(1L,request),retry=service.create(1L,request);
        assertThat(retry.id()).isEqualTo(first.id());assertThat(conversations.count()).isEqualTo(1);assertThat(messages.count()).isEqualTo(1);
        assertThatThrownBy(()->service.create(1L,new Create("修改主题",null,"ORD-TEST",null,"create-id"))).isInstanceOf(BusinessException.class);
        verify(assistant,times(1)).validateContext(1L,null,"ORD-TEST",null);
    }
    @Test void multipleOrUnauthorizedContextsNeverCreateAConversation(){
        assertThatThrownBy(()->service.create(1L,new Create("帮助",2L,"ORD",null,null))).isInstanceOf(BusinessException.class);verifyNoInteractions(assistant);
        doThrow(new BusinessException(ErrorCode.FORBIDDEN)).when(assistant).validateContext(1L,null,"OTHER",null);
        assertThatThrownBy(()->service.create(1L,new Create("帮助",null,"OTHER",null,null))).isInstanceOf(BusinessException.class);assertThat(conversations.count()).isZero();
    }
    @Test void ownerScopeAppliesToEveryPrivateReadAndMutationEvenForAnAdminCaller(){
        Detail created=create();Long id=id(created);
        assertThat(service.mine(2L,0,20,null)).isEmpty();
        assertThatThrownBy(()->service.get(2L,id)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->service.send(2L,id,new Send("越权","outside"))).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->service.handoff(2L,id)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->service.close(2L,id)).isInstanceOf(BusinessException.class);
        assertThat(service.adminGet(9L,id).id()).isEqualTo(created.id());assertThat(messages.count()).isEqualTo(1);
    }
    @Test void staffMustTakeOverAndOtherStaffCannotImpersonateTheAssignedAgent(){
        Detail created=create();Long id=id(created);
        assertThatThrownBy(()->service.staffSend(9L,id,new Send("人工回复","staff-1"))).isInstanceOf(BusinessException.class);
        service.takeover(9L,id);assertThat(service.takeover(9L,id).messages()).hasSize(2);
        assertThatThrownBy(()->service.takeover(10L,id)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->service.staffSend(10L,id,new Send("人工回复","staff-2"))).isInstanceOf(BusinessException.class);
        service.adminClose(10L,id);assertThat(service.adminClose(9L,id).messages()).hasSize(3);
        assertThatThrownBy(()->service.send(1L,id,new Send("已关闭","closed"))).isInstanceOf(BusinessException.class);
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(1L,null,List.of(new SimpleGrantedAuthority("ROLE_USER"))));
        assertThatThrownBy(()->service.adminGet(1L,id)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->service.configure(1L,true)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->service.queue(1L,0,20,null)).isInstanceOf(BusinessException.class);
    }
    @Test void turningOffAiMakesNextMessageQueueImmediatelyWithoutInvokingModel(){
        Detail created=createAi();service.configure(9L,false);
        Detail result=service.send(1L,id(created),new Send("现在咨询","off"));assertThat(result.status()).isEqualTo("WAITING");assertThat(result.messages().getLast().role()).isEqualTo("SYSTEM");verify(assistant,never()).ask(any(),any(),any(),any(),any());
    }
    @ParameterizedTest @ValueSource(strings={"HANDOFF","TAKEOVER","CLOSE","DISABLE","DISABLE_ENABLE","MODEL_DISABLED"})
    void lateModelResponseCannotOverwriteNewerHumanClosedOrConfigurationState(String action)throws Exception{
        Detail created=createAi();Long conversation=id(created);CountDownLatch entered=new CountDownLatch(1),release=new CountDownLatch(1);
        when(assistant.ask(any(),anyString(),any(),any(),any())).thenAnswer(call->{assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();entered.countDown();assertThat(release.await(5,TimeUnit.SECONDS)).isTrue();return answer();});
        var executor=Executors.newSingleThreadExecutor();
        try{
            var pending=executor.submit(()->service.send(1L,conversation,new Send("咨询处理进度","inflight")));assertThat(entered.await(5,TimeUnit.SECONDS)).isTrue();
            // The second request can acquire DB locks while the model is still blocked; retry never triggers another model call.
            assertThat(service.send(1L,conversation,new Send("咨询处理进度","inflight")).messages()).hasSize(2);
            switch(action){case "HANDOFF"->service.handoff(1L,conversation);case "TAKEOVER"->service.takeover(9L,conversation);case "CLOSE"->service.close(1L,conversation);case "DISABLE"->service.configure(9L,false);case "DISABLE_ENABLE"->{service.configure(9L,false);service.configure(9L,true);}case "MODEL_DISABLED"->when(model.configured()).thenReturn(false);default->throw new AssertionError();}
            release.countDown();Detail finalState=pending.get(8,TimeUnit.SECONDS);
            assertThat(finalState.messages()).noneMatch(m->m.role().equals("AI"));
            assertThat(finalState.status()).isEqualTo(action.equals("TAKEOVER")?"HUMAN":action.equals("CLOSE")?"CLOSED":"WAITING");
            assertThat(conversations.findById(conversation).orElseThrow().getPendingToken()).isNull();verify(assistant,times(1)).ask(any(),anyString(),any(),any(),any());
        }finally{release.countDown();executor.shutdownNow();executor.awaitTermination(3,TimeUnit.SECONDS);}
    }
    @Test void abandonedRequestAfterRestartRecoversAfterLeaseAndDuplicateMessageDoesNotRestartAi(){
        Detail created=createAi();Long id=id(created);
        tx(()->{SupportConversation row=conversations.findById(id).orElseThrow();row.setPendingToken(UUID.randomUUID().toString());row.setPendingSince(clock.now().minusSeconds(60));conversations.save(row);
            SupportMessage message=new SupportMessage();message.setConversationId(id);message.setSenderId(1L);message.setClientMessageId("abandoned");message.setRole("USER");message.setContent("之前的问题");message.setCreatedAt(clock.now().minusSeconds(60));messages.save(message);});
        Detail recovered=service.get(1L,id);assertThat(recovered.status()).isEqualTo("WAITING");assertThat(recovered.messages()).hasSize(3);
        assertThat(service.get(1L,id).messages()).hasSize(3);assertThat(service.send(1L,id,new Send("之前的问题","abandoned")).messages()).hasSize(3);verify(assistant,never()).ask(any(),any(),any(),any(),any());
    }
    @Test void defaultWaitingQueueRecoversAbandonedAiWithoutOpeningTheConversationFirst(){
        Detail created=createAi();Long id=id(created);
        tx(()->{SupportConversation row=conversations.findById(id).orElseThrow();row.setPendingToken(UUID.randomUUID().toString());row.setPendingSince(clock.now().minusSeconds(61));conversations.save(row);});
        assertThat(service.queue(9L,0,20,"WAITING").getContent()).extracting(Summary::id).containsExactly(created.id());
        assertThat(service.get(1L,id).messages()).hasSize(2);assertThat(conversations.findById(id).orElseThrow().getPendingToken()).isNull();
    }    @Test void fullHistoryIsNotSilentlyTruncatedAndPreviewAndDtoLogsAvoidSensitiveText(){
        String originalSubject="查询 api_key=unit-subject-secret 的处理方式";
        Detail created=service.create(1L,new Create(originalSubject,null,null,null,"privacy-create"));Long id=id(created);
        assertThat(service.mine(1L,0,20,null).getContent().getFirst().subject()).doesNotContain("unit-subject-secret");
        assertThat(service.queue(9L,0,20,null).getContent().getFirst().subject()).doesNotContain("unit-subject-secret");
        assertThat(service.get(1L,id).subject()).isEqualTo(originalSubject);
        assertThat(service.create(1L,new Create(originalSubject,null,null,null,"privacy-create")).id()).isEqualTo(created.id());
        tx(()->{for(int i=0;i<125;i++){SupportMessage message=new SupportMessage();message.setConversationId(id);message.setRole("USER");message.setContent("历史消息"+i);message.setCreatedAt(clock.now());messages.save(message);}});
        assertThat(service.get(1L,id).messages()).hasSize(126);
        Detail sent=service.send(1L,id,new Send("api_key=unit-secret-value password=unit-pass 13800138000 "+"说明".repeat(100),"privacy"));
        assertThat(sent.lastMessagePreview()).doesNotContain("unit-secret-value","unit-pass","13800138000");assertThat(sent.lastMessagePreview().codePointCount(0,sent.lastMessagePreview().length())).isLessThanOrEqualTo(120);
        assertThat(new Send("私密消息","id").toString()).doesNotContain("私密消息");assertThat(sent.toString()).doesNotContain("unit-secret-value");
        assertThat(GroundedModelClient.redact("密码怎么重置？")).isEqualTo("密码怎么重置？");
    }
    @Test void databaseUniqueKeysProtectBothCreateAndMessageIdempotency(){
        Detail created=service.create(1L,new Create("咨询",null,null,null,"unique-create"));Long id=id(created);service.send(1L,id,new Send("问题","unique-message"));
        assertThatThrownBy(()->tx(()->{SupportConversation row=new SupportConversation();row.setOwnerId(1L);row.setClientRequestId("unique-create");row.setSubject("duplicate");row.setStatus("WAITING");row.setCreatedAt(clock.now());row.setUpdatedAt(clock.now());conversations.saveAndFlush(row);})).isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(()->tx(()->{SupportMessage row=new SupportMessage();row.setConversationId(id);row.setSenderId(1L);row.setClientMessageId("unique-message");row.setRole("USER");row.setContent("duplicate");row.setCreatedAt(clock.now());messages.saveAndFlush(row);})).isInstanceOf(DataIntegrityViolationException.class);
        assertThat(conversations.count()).isEqualTo(1);assertThat(messages.count()).isEqualTo(3);
    }
    @Test void pagingMessageAndRequestKeysAreValidatedBeforeWrites(){
        Detail created=create();Long id=id(created);
        assertThatThrownBy(()->service.mine(1L,-1,20,null)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->service.queue(9L,0,51,null)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->service.queue(9L,0,20,"INVALID")).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->service.send(1L,id,new Send(" ","key"))).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->service.send(1L,id,new Send("消息","bad key"))).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->service.send(1L,id,new Send("字".repeat(601),"long"))).isInstanceOf(BusinessException.class);
        assertThat(messages.count()).isEqualTo(1);
    }
    AssistantTurn storedTurn(Long owner,Long goods,String question) throws Exception {
        AssistantTurn turn=new AssistantTurn();turn.setOwnerId(owner);turn.setGoodsId(goods);turn.setQuestion(question);
        turn.setReplyJson(json.writeValueAsString(guidance()));turn.setCreatedAt(clock.now());return assistantTurns.saveAndFlush(turn);
    }
    @Test void humanHandoffCopiesRealOwnedQuestionsAndAnswersAndRetriesWithoutDuplicates() throws Exception {
        AssistantTurn first=storedTurn(1L,28L,"商品成色怎样？"),second=storedTurn(1L,28L,"那卖家呢？");
        Create request=new Create("商品咨询",28L,null,null,"history-create",null,true,List.of(String.valueOf(second.getId()),String.valueOf(first.getId())));
        Detail created=service.create(1L,request);assertThat(created.status()).isEqualTo("WAITING");
        var imported=created.messages().stream().filter(message->message.assistantAnswerId()!=null).toList();
        assertThat(imported).extracting(Message::role).containsExactly("USER","AI","USER","AI");
        assertThat(imported).extracting(Message::content).containsExactly(first.getQuestion(),(String)guidance().get("answer"),second.getQuestion(),(String)guidance().get("answer"));
        assertThat(imported.getFirst().assistantAnswerId()).isEqualTo(String.valueOf(first.getId()));
        assertThat(imported.get(1).citations()).isNotEmpty();
        assertThat(service.create(1L,request).messages()).containsExactlyElementsOf(created.messages());
        assertThat(conversations.count()).isEqualTo(1);assertThat(messages.count()).isEqualTo(5);
        assertThatThrownBy(()->service.create(1L,new Create("商品咨询",28L,null,null,"history-create",null,true,List.of(String.valueOf(first.getId())))))
            .hasMessageContaining("问答已变化");
        verify(assistant,never()).ask(any(),anyString(),any(),any(),any());
    }
    @Test void invalidHandoffOwnershipOrContextLeavesNoPartialHumanConversation() throws Exception {
        AssistantTurn other=storedTurn(2L,28L,"他人的问题"),different=storedTurn(1L,29L,"其他商品"),own=storedTurn(1L,28L,"本人问题");
        assertThatThrownBy(()->service.create(1L,new Create("咨询",28L,null,null,"history-other",null,true,List.of(String.valueOf(other.getId())))))
            .hasMessageContaining("其他账号");
        assertThatThrownBy(()->service.create(1L,new Create("咨询",28L,null,null,"history-context",null,true,List.of(String.valueOf(different.getId())))))
            .hasMessageContaining("不一致");
        own.setReplyJson("not-json");assistantTurns.saveAndFlush(own);
        assertThatThrownBy(()->service.create(1L,new Create("咨询",28L,null,null,"history-broken",null,true,List.of(String.valueOf(own.getId())))))
            .hasMessageContaining("无法读取");
        assertThat(conversations.count()).isZero();assertThat(messages.count()).isZero();
    }
    @Configuration @EnableTransactionManagement
    @EnableJpaRepositories(basePackageClasses=SupportConversationRepository.class,includeFilters=@ComponentScan.Filter(type=FilterType.ASSIGNABLE_TYPE,classes={SupportConversationRepository.class,SupportMessageRepository.class,SupportSettingsRepository.class,AssistantTurnRepository.class}))
    static class Config {
        @Bean DataSource dataSource(){return new DriverManagerDataSource("jdbc:h2:mem:customer-support-test;MODE=MySQL;DB_CLOSE_DELAY=-1","sa","");}
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource source){var f=new LocalContainerEntityManagerFactoryBean();f.setDataSource(source);f.setJpaVendorAdapter(new HibernateJpaVendorAdapter());f.setManagedTypes(PersistenceManagedTypes.of(SupportConversation.class.getName(),SupportMessage.class.getName(),SupportSettings.class.getName(),AssistantTurn.class.getName()));f.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto","create-drop","hibernate.cache.use_second_level_cache","false","hibernate.cache.use_query_cache","false"));return f;}
        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory factory){return new JpaTransactionManager(factory);}
        @Bean TradingAssistantService assistant(){return mock(TradingAssistantService.class);}
        @Bean GroundedModelClient model(){return mock(GroundedModelClient.class);}
        @Bean CreditPolicy clock(){return new CreditPolicy(Clock.fixed(Instant.parse("2026-10-26T04:00:00Z"),ZoneId.of("Asia/Shanghai")));}
        @Bean ObjectMapper json(){return new ObjectMapper().findAndRegisterModules();}
        @Bean CustomerSupportService service(SupportConversationRepository conversations,SupportMessageRepository messages,SupportSettingsRepository settings,TradingAssistantService assistant,GroundedModelClient model,CreditPolicy clock,ObjectMapper json,PlatformTransactionManager transactions,AssistantTurnRepository assistantTurns){return new CustomerSupportService(conversations,messages,settings,assistant,model,clock,json,transactions,assistantTurns);}
    }
}
