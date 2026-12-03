package com.campus.marketplace.service.algorithm;

import com.campus.marketplace.common.entity.AssistantTurn;
import org.hibernate.boot.MetadataSources;
import org.hibernate.boot.registry.StandardServiceRegistryBuilder;
import org.hibernate.tool.schema.spi.SchemaManagementToolCoordinator;
import org.hibernate.tool.schema.spi.DelayedDropRegistryNotAvailableImpl;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import java.io.StringWriter;
import java.util.*;
import static org.assertj.core.api.Assertions.*;

class AssistantTurnColumnTypeTest {
    @ParameterizedTest
    @CsvSource({"org.hibernate.dialect.PostgreSQLDialect,text","org.hibernate.dialect.MySQLDialect,longtext"})
    void structuredReplyUsesDialectLongTextWithoutARealDatabase(String dialect,String expected){
        StringWriter ddl=new StringWriter();Map<String,Object> settings=new HashMap<>();
        settings.put("hibernate.dialect",dialect);settings.put("hibernate.temp.use_jdbc_metadata_defaults",false);
        settings.put("hibernate.cache.use_second_level_cache",false);settings.put("hibernate.cache.use_query_cache",false);
        settings.put("jakarta.persistence.schema-generation.database.action","none");
        settings.put("jakarta.persistence.schema-generation.scripts.action","create");
        settings.put("jakarta.persistence.schema-generation.scripts.create-target",ddl);
        var registry=new StandardServiceRegistryBuilder().applySettings(settings).build();
        try{
            var metadata=new MetadataSources(registry).addAnnotatedClass(AssistantTurn.class).buildMetadata();
            var column=metadata.getEntityBinding(AssistantTurn.class.getName()).getProperty("replyJson").getValue().getColumns().getFirst();
            assertThat(column.getSqlType(metadata)).isEqualTo(expected);
            SchemaManagementToolCoordinator.process(metadata,registry,settings,DelayedDropRegistryNotAvailableImpl.INSTANCE);
            assertThat(ddl.toString().toLowerCase(Locale.ROOT)).contains("reply_json "+expected+" not null");
        }finally{StandardServiceRegistryBuilder.destroy(registry);}
    }
}
