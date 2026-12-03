package com.campus.marketplace.service.algorithm;

import com.campus.marketplace.common.entity.AssistantTurn;
import com.campus.marketplace.common.exception.*;
import com.campus.marketplace.repository.AssistantTurnRepository;
import com.campus.marketplace.service.meetup.CreditPolicy;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.EntityManagerFactory;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.*;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.orm.jpa.*;
import org.springframework.orm.jpa.persistenceunit.PersistenceManagedTypes;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.*;
import javax.sql.DataSource;
import java.time.*;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@SpringJUnitConfig(AssistantConversationServiceTest.Config.class) @Transactional
class AssistantConversationServiceTest {
    @Autowired AssistantTurnRepository repository;
    @Autowired TradingAssistantService assistant;
    @Autowired AssistantConversationService service;
    @Autowired ObjectMapper json;
    @Autowired CreditPolicy clock;
    @BeforeEach void setup(){reset(assistant);when(assistant.ask(anyLong(),anyString(),any(),any(),any(),anyList()))
        .thenAnswer(call->Map.of("answer","服务端答复："+call.getArgument(1),"mode","FIXED_GUIDANCE","citations",List.of(Map.of("id","RULE-1","title","规则原文"))));}

    @Test void realStoredTurnsRecoverAcrossServiceInstancesAndNeverMixWithAnotherAccount(){
        var first=service.ask(7L,"这件商品怎么样？",28L,null,null,List.of(),null);
        String id=(String)first.get("conversationId");
        var second=service.ask(7L,"那卖家呢？",null,null,null,List.of("伪造上下文"),id);
        assertThat(second.get("conversationId")).isEqualTo(id);assertThat(second.get("answerId")).isNotEqualTo(first.get("answerId"));
        verify(assistant).ask(7L,"那卖家呢？",28L,null,null,List.of("这件商品怎么样？"));
        service.ask(9L,"别人的商品咨询",null,null,null,List.of(),null);
        var recovered=new AssistantConversationService(repository,assistant,json,clock);
        var history=recovered.history(7L,0,20);assertThat(history.getTotalElements()).isEqualTo(1);
        assertThat(history.getContent().getFirst()).containsEntry("id",id).containsEntry("turnCount",2L).containsEntry("contextType","GOODS");
        var detail=recovered.detail(7L,id);assertThat(detail.get("context")).isEqualTo(context(28L));
        @SuppressWarnings("unchecked") var turns=(List<Map<String,Object>>)detail.get("turns");
        assertThat(turns).extracting(item->item.get("question")).containsExactly("这件商品怎么样？","那卖家呢？");
        assertThat(turns.getFirst().get("reply")).asInstanceOf(org.assertj.core.api.InstanceOfAssertFactories.MAP)
            .containsEntry("answerId",first.get("answerId")).containsEntry("conversationId",id).containsKey("citations");
        assertThatThrownBy(()->recovered.detail(9L,id)).isInstanceOfSatisfying(BusinessException.class,error->assertThat(error.getErrorCode()).isEqualTo(ErrorCode.FORBIDDEN));
        assertThatThrownBy(()->recovered.detail(7L,(String)second.get("answerId"))).hasMessage("对话不存在");
    }
    @Test void paginationOrdersThreadsByLatestReplyAndKeepsHistoryOncePerThread(){
        var first=service.ask(7L,"旧对话",null,null,null,List.of(),null);
        service.ask(7L,"另一个对话",null,null,null,List.of(),null);
        service.ask(7L,"旧对话的新追问",null,null,null,List.of(),(String)first.get("conversationId"));
        assertThat(service.history(7L,0,1).getContent().getFirst().get("id")).isEqualTo(first.get("conversationId"));
        var page=service.history(7L,1,1);assertThat(page.getTotalElements()).isEqualTo(2);assertThat(page.isLast()).isTrue();
        assertThat(page.getContent().getFirst().get("subject")).isEqualTo("另一个对话");
    }
    @Test void ownershipAndContextAreValidatedBeforeModelCallsAndWrites(){
        String id=(String)service.ask(7L,"商品问题",28L,null,null,List.of(),null).get("conversationId");
        long count=repository.count();clearInvocations(assistant);
        assertThatThrownBy(()->service.ask(7L,"换商品",29L,null,null,List.of(),id)).hasMessageContaining("开始新对话");
        assertThatThrownBy(()->service.ask(9L,"越权追问",null,null,null,List.of(),id)).hasMessageContaining("其他账号");
        assertThatThrownBy(()->service.ask(7L,"多种上下文",28L,"ORD-2",null,List.of(),null)).hasMessageContaining("只能关联");
        assertThatThrownBy(()->service.history(null,0,20)).isInstanceOf(BusinessException.class);
        verifyNoInteractions(assistant);assertThat(repository.count()).isEqualTo(count);
    }
    @Test void failedBusinessReplyIsNotPersistedAsASuccessfulConversation(){
        when(assistant.ask(eq(7L),eq("读取失败"),any(),any(),any(),anyList()))
            .thenThrow(new BusinessException(ErrorCode.NOT_FOUND,"商品不存在"));
        assertThatThrownBy(()->service.ask(7L,"读取失败",28L,null,null,List.of(),null)).hasMessage("商品不存在");
        assertThat(repository.count()).isZero();assertThat(service.history(7L,0,20).isEmpty()).isTrue();
    }
    private Map<String,Object> context(Long goodsId){Map<String,Object> value=new LinkedHashMap<>();value.put("goodsId",goodsId);value.put("orderNo",null);value.put("reservationId",null);return value;}

    @Configuration @EnableTransactionManagement
    @EnableJpaRepositories(basePackageClasses=AssistantTurnRepository.class,includeFilters=@ComponentScan.Filter(type=FilterType.ASSIGNABLE_TYPE,classes=AssistantTurnRepository.class))
    static class Config {
        @Bean DataSource dataSource(){return new DriverManagerDataSource("jdbc:h2:mem:assistant-history;MODE=MySQL;DB_CLOSE_DELAY=-1","sa","");}
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource source){var f=new LocalContainerEntityManagerFactoryBean();f.setDataSource(source);f.setJpaVendorAdapter(new HibernateJpaVendorAdapter());f.setManagedTypes(PersistenceManagedTypes.of(AssistantTurn.class.getName()));f.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto","create-drop","hibernate.cache.use_second_level_cache","false","hibernate.cache.use_query_cache","false"));return f;}
        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory factory){return new JpaTransactionManager(factory);}
        @Bean TradingAssistantService assistant(){return mock(TradingAssistantService.class);}
        @Bean ObjectMapper json(){return new ObjectMapper().findAndRegisterModules();}
        @Bean CreditPolicy clock(){return new CreditPolicy(Clock.fixed(Instant.parse("2026-12-03T00:00:00Z"),ZoneId.of("Asia/Shanghai")));}
        @Bean AssistantConversationService service(AssistantTurnRepository turns,TradingAssistantService assistant,ObjectMapper json,CreditPolicy clock){return new AssistantConversationService(turns,assistant,json,clock);}
    }
}
