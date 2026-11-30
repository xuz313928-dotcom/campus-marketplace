package com.campus.marketplace.repository;

import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.entity.Role;
import com.campus.marketplace.common.enums.*;
import jakarta.persistence.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.*;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.orm.jpa.*;
import org.springframework.orm.jpa.persistenceunit.PersistenceManagedTypes;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import javax.sql.DataSource;
import java.time.LocalDateTime;
import java.util.*;
import static org.assertj.core.api.Assertions.assertThat;

@SpringJUnitConfig(MessageHistoryRepositoryTest.Config.class)
@Transactional
class MessageHistoryRepositoryTest {
    @Autowired MessageRepository messages;
    @PersistenceContext EntityManager em;
    User first, second;
    Conversation conversation;
    final LocalDateTime sameTime = LocalDateTime.parse("2026-11-04T12:00:00");

    User user(String name) {
        User user = User.builder().username(name).password("test-only-unused-hash").email(name+"@example.test").build();
        user.setCreatedAt(sameTime);user.setUpdatedAt(sameTime);em.persist(user);return user;
    }
    Conversation conversation(User one, User two) {
        Conversation row = Conversation.builder().user1Id(one.getId()).user2Id(two.getId()).build();
        row.setCreatedAt(sameTime);row.setUpdatedAt(sameTime);em.persist(row);return row;
    }
    Message message(Conversation target, String content) {
        Message row=Message.builder().conversationId(target.getId()).senderId(first.getId()).receiverId(second.getId())
                .messageType(MessageType.TEXT).status(MessageStatus.UNREAD).isRecalled(false)
                .content(content).createdAt(sameTime).build();
        em.persist(row);return row;
    }
    @BeforeEach void fixtures() {
        first=user("chat-history-first");second=user("chat-history-second");
        conversation=conversation(first,second);
    }

    @Test void cursorRetainsAllOlderMessagesWhenNewMessageArrivesWithAnIdenticalTimestamp() {
        List<Message> original=new ArrayList<>();
        for(int i=0;i<5;i++)original.add(message(conversation,"message-"+i));
        em.flush();
        Pageable page=PageRequest.of(0,2,Sort.by(Sort.Direction.DESC,"id"));
        var latest=messages.findByConversationIdOrderByIdDesc(conversation.getId(),page);
        assertThat(latest.getContent()).extracting(Message::getId)
                .containsExactly(original.get(4).getId(),original.get(3).getId());
        message(conversation,"arrived-after-latest-page");em.flush();
        var older=messages.findByConversationIdAndIdLessThanOrderByIdDesc(conversation.getId(),original.get(3).getId(),page);
        assertThat(older.getContent()).extracting(Message::getId)
                .containsExactly(original.get(2).getId(),original.get(1).getId());
        assertThat(older.isLast()).isFalse();
        var oldest=messages.findByConversationIdAndIdLessThanOrderByIdDesc(conversation.getId(),original.get(1).getId(),page);
        assertThat(oldest.getContent()).extracting(Message::getId).containsExactly(original.getFirst().getId());
        assertThat(oldest.isLast()).isTrue();
    }

    @Test void cursorQueryNeverMixesAnotherConversationAndReadStateIsPersisted() {
        Message own=message(conversation,"current conversation");
        User third=user("chat-history-third");
        Conversation other=conversation(first,third);
        message(other,"other conversation");em.flush();
        var found=messages.findByConversationIdAndIdLessThanOrderByIdDesc(conversation.getId(),Long.MAX_VALUE,PageRequest.of(0,50));
        assertThat(found.getContent()).extracting(Message::getId).containsExactly(own.getId());
        assertThat(messages.markAsReadByConversation(conversation.getId(),second.getId(),MessageStatus.READ)).isEqualTo(1);
        em.clear();
        Message read=messages.findById(own.getId()).orElseThrow();
        assertThat(read.getStatus()).isEqualTo(MessageStatus.READ);
        assertThat(read.getReadAt()).isNotNull();
    }


    @Test void receiptProjectionReadsRealStatusAndExcludesOtherConversationOrIncomingMessages() {
        Message outgoing=message(conversation,"outgoing");
        Message incoming=message(conversation,"incoming");incoming.setSenderId(second.getId());incoming.setReceiverId(first.getId());
        User third=user("receipt-third");Conversation other=conversation(first,third);
        Message foreign=message(other,"foreign");em.flush();
        messages.markAsReadByConversation(conversation.getId(),second.getId(),MessageStatus.READ);em.clear();
        var rows=messages.findOwnReceipts(conversation.getId(),first.getId(),List.of(outgoing.getId(),incoming.getId(),foreign.getId()));
        assertThat(rows).hasSize(1);assertThat(rows.getFirst().messageId()).isEqualTo(outgoing.getId());
        assertThat(rows.getFirst().conversationId()).isEqualTo(conversation.getId());
        assertThat(rows.getFirst().status()).isEqualTo(MessageStatus.READ);assertThat(rows.getFirst().readAt()).isNotNull();
    }

    @Configuration
    @EnableJpaRepositories(basePackageClasses=MessageRepository.class,
            includeFilters=@ComponentScan.Filter(type=FilterType.ASSIGNABLE_TYPE,classes=MessageRepository.class))
    static class Config {
        @Bean DataSource dataSource(){return new DriverManagerDataSource("jdbc:h2:mem:message-history;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1","sa","");}
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource source){
            var factory=new LocalContainerEntityManagerFactoryBean();factory.setDataSource(source);
            factory.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
            factory.setManagedTypes(PersistenceManagedTypes.of(Message.class.getName(),Conversation.class.getName(),
                    User.class.getName(),Role.class.getName(),Permission.class.getName(),Campus.class.getName()));
            factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto","create-drop","hibernate.globally_quoted_identifiers","true",
                    "hibernate.globally_quoted_identifiers_skip_column_definitions","true","hibernate.cache.use_second_level_cache","false",
                    "hibernate.cache.use_query_cache","false"));
            return factory;
        }
        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory factory){return new JpaTransactionManager(factory);}
    }
}
