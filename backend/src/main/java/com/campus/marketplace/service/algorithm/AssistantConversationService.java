package com.campus.marketplace.service.algorithm;

import com.campus.marketplace.common.entity.AssistantTurn;
import com.campus.marketplace.common.exception.*;
import com.campus.marketplace.repository.AssistantTurnRepository;
import com.campus.marketplace.service.meetup.CreditPolicy;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;

/** 普通助手历史与人工客服独立保存，续聊只使用当前账号的服务端记录。 */
@Service @RequiredArgsConstructor
public class AssistantConversationService {
    private final AssistantTurnRepository turns;
    private final TradingAssistantService assistant;
    private final ObjectMapper json;
    private final CreditPolicy clock;

    public Map<String,Object> ask(Long viewer,String question,Long goodsId,String orderNo,Long reservationId,
                                  List<String> previousQuestions,String conversationId){
        requireViewer(viewer);
        Context supplied=context(goodsId,orderNo,reservationId),selected=supplied;
        AssistantTurn root=null;
        List<String> previous=previousQuestions==null?List.of():previousQuestions;
        if(conversationId!=null&&!conversationId.isBlank()){
            root=root(viewer,conversationId);
            selected=context(root.getGoodsId(),root.getOrderNo(),root.getReservationId());
            if((goodsId!=null||orderNo!=null||reservationId!=null)&&!supplied.equals(selected))
                throw new BusinessException(ErrorCode.DUPLICATE_RESOURCE,"商品或交易已切换，请开始新对话");
            previous=turns.findRecentThread(viewer,root.getId(),PageRequest.of(0,4)).getContent().reversed().stream()
                .map(AssistantTurn::getQuestion).toList();
        }
        // 业务服务重新核验商品及交易权限；模型失败或保存失败不会返回伪造的已保存编号。
        Map<String,Object> reply=assistant.ask(viewer,question,selected.goodsId(),selected.orderNo(),selected.reservationId(),previous);
        AssistantTurn turn=new AssistantTurn();turn.setOwnerId(viewer);turn.setConversationId(root==null?null:root.getId());
        turn.setQuestion(question);turn.setReplyJson(encode(reply));turn.setGoodsId(selected.goodsId());
        turn.setOrderNo(selected.orderNo());turn.setReservationId(selected.reservationId());turn.setCreatedAt(clock.now());
        turn=turns.saveAndFlush(turn);
        return reply(turn,root==null?turn.getId():root.getId());
    }

    @Transactional(readOnly=true)
    public Page<Map<String,Object>> history(Long viewer,int page,int size){
        requireViewer(viewer);
        return turns.findConversations(viewer,PageRequest.of(Math.clamp(page,0,10000),Math.clamp(size,1,100)))
            .map(root->{var recent=turns.findRecentThread(viewer,root.getId(),PageRequest.of(0,1));
                return summary(root,recent.getContent().getFirst(),recent.getTotalElements());});
    }

    @Transactional(readOnly=true)
    public Map<String,Object> detail(Long viewer,String conversationId){
        requireViewer(viewer);AssistantTurn root=root(viewer,conversationId);
        var thread=turns.findThread(viewer,root.getId());
        Map<String,Object> result=summary(root,thread.getLast(),thread.size());
        result.put("turns",thread.stream().map(turn->{Map<String,Object> item=new LinkedHashMap<>();
            item.put("id",String.valueOf(turn.getId()));item.put("question",turn.getQuestion());
            item.put("reply",reply(turn,root.getId()));item.put("createdAt",turn.getCreatedAt());return item;}).toList());
        return result;
    }

    private AssistantTurn root(Long viewer,String value){
        long id;
        try{id=Long.parseLong(value);if(id<=0)throw new NumberFormatException();}
        catch(NumberFormatException ex){throw new BusinessException(ErrorCode.INVALID_PARAMETER,"对话编号不正确");}
        AssistantTurn root=turns.findById(id).orElseThrow(()->new BusinessException(ErrorCode.NOT_FOUND,"对话不存在"));
        if(!Objects.equals(viewer,root.getOwnerId()))throw new BusinessException(ErrorCode.FORBIDDEN,"不能读取其他账号的对话");
        if(root.getConversationId()!=null)throw new BusinessException(ErrorCode.NOT_FOUND,"对话不存在");
        return root;
    }
    private Map<String,Object> summary(AssistantTurn root,AssistantTurn last,long count){
        Context context=context(root.getGoodsId(),root.getOrderNo(),root.getReservationId());
        Map<String,Object> result=new LinkedHashMap<>();result.put("id",String.valueOf(root.getId()));result.put("type","ASSISTANT");
        String subject=root.getQuestion();result.put("subject",subject.substring(0,Math.min(100,subject.length())));
        result.put("context",context.map());result.put("contextType",context.type());
        String preview=String.valueOf(decode(last.getReplyJson()).getOrDefault("answer",""));
        result.put("lastMessagePreview",preview.substring(0,Math.min(160,preview.length())));
        result.put("createdAt",root.getCreatedAt());result.put("updatedAt",last.getCreatedAt());result.put("turnCount",count);return result;
    }
    private Map<String,Object> reply(AssistantTurn turn,Long conversationId){
        Map<String,Object> result=decode(turn.getReplyJson());result.put("answerId",String.valueOf(turn.getId()));
        result.put("conversationId",String.valueOf(conversationId));return result;
    }
    private String encode(Map<String,Object> reply){
        try{return json.writeValueAsString(reply);}
        catch(JsonProcessingException ex){throw new BusinessException(ErrorCode.SYSTEM_ERROR,"对话保存失败，请重试",ex);}
    }
    private Map<String,Object> decode(String reply){
        try{return json.readValue(reply,new TypeReference<LinkedHashMap<String,Object>>(){});}
        catch(JsonProcessingException ex){throw new BusinessException(ErrorCode.SYSTEM_ERROR,"对话记录暂时无法读取",ex);}
    }
    private static void requireViewer(Long viewer){if(viewer==null||viewer<=0)throw new BusinessException(ErrorCode.UNAUTHORIZED);}
    private static Context context(Long goodsId,String orderNo,Long reservationId){
        String order=orderNo==null||orderNo.isBlank()?null:orderNo.trim();
        if(goodsId!=null&&goodsId<=0||reservationId!=null&&reservationId<=0||order!=null&&order.length()>64)
            throw new BusinessException(ErrorCode.INVALID_PARAMETER,"商品或交易编号不正确");
        if((goodsId==null?0:1)+(order==null?0:1)+(reservationId==null?0:1)>1)
            throw new BusinessException(ErrorCode.INVALID_PARAMETER,"一次对话只能关联一件商品或一笔交易");
        return new Context(goodsId,order,reservationId);
    }
    private record Context(Long goodsId,String orderNo,Long reservationId){
        String type(){return orderNo!=null?"ONLINE":reservationId!=null?"MEETUP":goodsId!=null?"GOODS":"GENERAL";}
        Map<String,Object> map(){Map<String,Object> value=new LinkedHashMap<>();value.put("goodsId",goodsId);value.put("orderNo",orderNo);value.put("reservationId",reservationId);return value;}
    }
}
