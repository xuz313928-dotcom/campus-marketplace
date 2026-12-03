package com.campus.marketplace.repository;

import com.campus.marketplace.common.entity.AssistantTurn;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import java.util.List;

public interface AssistantTurnRepository extends JpaRepository<AssistantTurn,Long> {
    @Query(value="SELECT r.* FROM t_assistant_turn r WHERE r.owner_id=:owner AND r.conversation_id IS NULL "
        +"ORDER BY (SELECT MAX(t.id) FROM t_assistant_turn t WHERE t.owner_id=:owner AND (t.id=r.id OR t.conversation_id=r.id)) DESC",
        countQuery="SELECT COUNT(*) FROM t_assistant_turn WHERE owner_id=:owner AND conversation_id IS NULL",nativeQuery=true)
    Page<AssistantTurn> findConversations(@Param("owner") Long owner,Pageable pageable);

    @Query("select t from AssistantTurn t where t.ownerId=:owner and (t.id=:root or t.conversationId=:root) order by t.id")
    List<AssistantTurn> findThread(@Param("owner") Long owner,@Param("root") Long root);

    @Query("select t from AssistantTurn t where t.ownerId=:owner and (t.id=:root or t.conversationId=:root) order by t.id desc")
    Page<AssistantTurn> findRecentThread(@Param("owner") Long owner,@Param("root") Long root,Pageable pageable);
}
