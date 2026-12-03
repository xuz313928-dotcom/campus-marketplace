package com.campus.marketplace.service;

import com.campus.marketplace.common.dto.SupportDtos.*;
import com.campus.marketplace.common.entity.SupportConversation;
import com.campus.marketplace.common.entity.AssistantTurn;
import com.campus.marketplace.common.entity.SupportMessage;
import com.campus.marketplace.common.entity.SupportSettings;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import com.campus.marketplace.common.utils.SecurityUtil;
import com.campus.marketplace.repository.SupportConversationRepository;
import com.campus.marketplace.repository.AssistantTurnRepository;
import com.campus.marketplace.repository.SupportMessageRepository;
import com.campus.marketplace.repository.SupportSettingsRepository;
import com.campus.marketplace.service.algorithm.GroundedModelClient;
import com.campus.marketplace.service.algorithm.PlatformKnowledge;
import com.campus.marketplace.service.algorithm.TradingAssistantService;
import com.campus.marketplace.service.meetup.CreditPolicy;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import java.time.LocalDateTime;
import java.util.*;
import java.util.function.Supplier;

@Service @RequiredArgsConstructor
public class CustomerSupportService {
    private final SupportConversationRepository conversations;
    private final SupportMessageRepository messages;
    private final SupportSettingsRepository settings;
    private final TradingAssistantService assistant;
    private final GroundedModelClient model;
    private final CreditPolicy clock;
    private final ObjectMapper json;
    private final PlatformTransactionManager transactions;
    private final AssistantTurnRepository assistantTurns;
    private static final String SETTINGS_ID="SUPPORT";
    private static final Set<String> STATES=Set.of("AI","WAITING","HUMAN","CLOSED");
    private static final String QUEUED="已提交人工客服申请，正在等待接入，尚未由人工接待。等待期间可以继续向助手提问；人工接入后停止自动回复。";
    private static final String INITIAL_MESSAGE_KEY="create:first";
    private record Ticket(Long conversationId,Long ownerId,String token,String expectedStatus,String settingsRevision,String modelRevision,boolean useModel,String question,Long goodsId,String orderNo,Long reservationId) {
        @Override public String toString(){return "SupportTicket[conversationId="+conversationId+"]";}
    }
    private record Answer(String content,String mode,String citationsJson) {
        @Override public String toString(){return "SupportAnswer[content=REDACTED]";}
    }
    private record Created(Detail detail,Ticket ticket) {}
    private <T>T tx(Supplier<T> work){
        TransactionTemplate template=new TransactionTemplate(transactions);template.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        return template.execute(status->work.get());
    }
    public Availability status(Long viewer){
        requireUser(viewer);boolean enabled=tx(()->settings.findById(SETTINGS_ID).map(SupportSettings::isAiEnabled).orElse(false));
        boolean ready=model.configured();
        return new Availability(enabled,ready,(!enabled?"AI客服尚未启用；等待人工时，助手仍可按真实数据与平台规则提供指引。":!ready?"AI模型尚未就绪；等待人工时，助手仍可按真实数据与平台规则提供指引。":"AI客服已启用；等待人工时，助手继续提供有据建议，模型不可用时回退平台指引。")+"只有后台客服接入后才由人工接待，并停止自动回复。");
    }
    public Availability adminStatus(Long admin){requireAdmin(admin);return status(admin);}
    public Availability configure(Long admin,Boolean enabled){
        requireAdmin(admin);if(enabled==null)throw invalid("请选择是否启用AI客服");
        try{saveSettings(admin,enabled);}catch(DataIntegrityViolationException collision){saveSettings(admin,enabled);}
        return status(admin);
    }
    private void saveSettings(Long admin,boolean enabled){tx(()->{
        SupportSettings row=settings.lockById(SETTINGS_ID).orElseGet(SupportSettings::new);
        if(row.getId()!=null&&row.isAiEnabled()==enabled)return null;
        row.setId(SETTINGS_ID);row.setAiEnabled(enabled);row.setRevision(UUID.randomUUID().toString());row.setUpdatedBy(admin);row.setUpdatedAt(clock.now());settings.saveAndFlush(row);return null;
    });}
    public Page<Summary> mine(Long viewer,int page,int size,String filter){
        requireUser(viewer);PageRequest request=page(page,size);String state=filter(filter);recoverExpired(viewer);
        return tx(()->conversations.findMine(viewer,state,request).map(this::summary));
    }
    public Page<Summary> queue(Long admin,int page,int size,String filter){
        requireAdmin(admin);PageRequest request=page(page,size);String state=filter(filter);recoverExpired(null);
        return tx(()->conversations.findQueue(state,request).map(this::summary));
    }
    /** 首条消息与会话原子保存；外部 AI 仍在事务提交后运行。 */
    @Transactional(propagation=Propagation.NOT_SUPPORTED)
    public Detail create(Long viewer,Create request){
        requireUser(viewer);if(request==null)throw invalid("请填写咨询主题");
        String subject=text(request.subject(),120,"咨询主题");if(subject.contains("\n")||subject.contains("\r"))throw invalid("咨询主题不能换行");
        String requestId=clientKey(request.clientRequestId(),true);
        String orderNo=optionalText(request.orderNo(),64);Long goodsId=request.goodsId(),reservationId=request.reservationId();
        if((goodsId!=null&&goodsId<=0)||(reservationId!=null&&reservationId<=0))throw invalid("关联商品或预约编号无效");
        if((goodsId!=null?1:0)+(orderNo!=null?1:0)+(reservationId!=null?1:0)>1)throw invalid("一次咨询只能关联一个商品、订单或预约");
        String initial=request.initialMessage()==null?null:text(request.initialMessage(),600,"首条消息");
        boolean human=Boolean.TRUE.equals(request.requestHuman());
        List<String> imported=assistantIds(request.assistantAnswerIds());
        if(!human&&!imported.isEmpty())throw invalid("历史问答只可交接到人工咨询");
        Create normalized=new Create(subject,goodsId,orderNo,reservationId,requestId,initial,human,imported);
        Detail existing=requestId==null?null:tx(()->conversations.findByOwnerIdAndClientRequestId(viewer,requestId).map(row->sameCreate(row,normalized)).orElse(null));
        if(existing!=null)return existing;
        assistant.validateContext(viewer,goodsId,orderNo,reservationId);
        boolean ready=!human&&model.configured();
        Created created;
        try{created=tx(()->createRow(viewer,normalized,ready));}
        catch(DataIntegrityViolationException collision){
            if(requestId==null)throw collision;
            return tx(()->conversations.findByOwnerIdAndClientRequestId(viewer,requestId).map(row->sameCreate(row,normalized)).orElseThrow(()->collision));
        }
        return created.ticket()==null?created.detail():answerTicket(created.ticket());
    }
    private Created createRow(Long viewer,Create request,boolean ready){
        SupportSettings config=settings.lockById(SETTINGS_ID).orElse(null);
        List<AssistantTurn> imported=handoffTurns(viewer,request);
        if(request.clientRequestId()!=null){var old=conversations.findByOwnerIdAndClientRequestId(viewer,request.clientRequestId());if(old.isPresent())return new Created(sameCreate(old.get(),request),null);}
        SupportConversation row=new SupportConversation();row.setOwnerId(viewer);row.setClientRequestId(request.clientRequestId());row.setSubject(request.subject());
        row.setGoodsId(request.goodsId());row.setOrderNo(request.orderNo());row.setReservationId(request.reservationId());
        boolean human=Boolean.TRUE.equals(request.requestHuman());
        row.setStatus(!human&&config!=null&&config.isAiEnabled()&&ready?"AI":"WAITING");row.setCreatedAt(clock.now());row.setUpdatedAt(clock.now());
        conversations.saveAndFlush(row);
        append(row,null,null,"SYSTEM","AI".equals(row.getStatus())?"可以发送问题，AI将尝试按真实记录和平台规则给出有据建议；无法回答时转人工。":QUEUED,human?"HUMAN_REQUEST":"STATUS",null);
        for(AssistantTurn turn:imported)appendHistory(row,viewer,turn);
        Ticket ticket=null;
        if(request.initialMessage()!=null){
            append(row,viewer,INITIAL_MESSAGE_KEY,"USER",request.initialMessage(),"INITIAL",null);
            if("AI".equals(row.getStatus())){
                String token=UUID.randomUUID().toString();row.setPendingToken(token);row.setPendingSince(clock.now());conversations.save(row);
                ticket=new Ticket(row.getId(),viewer,token,"AI",config.getRevision(),model.configurationRevision(),true,request.initialMessage(),row.getGoodsId(),row.getOrderNo(),row.getReservationId());
            }
        }
        return new Created(detail(row),ticket);
    }
    private Detail sameCreate(SupportConversation row,Create request){
        if(!Objects.equals(row.getSubject(),request.subject())||!Objects.equals(row.getGoodsId(),request.goodsId())||!Objects.equals(row.getOrderNo(),request.orderNo())||!Objects.equals(row.getReservationId(),request.reservationId()))
            throw conflict("创建请求编号已使用，请刷新后重新发起咨询");
        List<SupportMessage> history=messages.findByConversationIdOrderByIdAsc(row.getId());
        List<String> imported=history.stream().filter(message->"USER".equals(message.getRole())&&message.getAssistantAnswerId()!=null)
            .map(message->String.valueOf(message.getAssistantAnswerId())).distinct().toList();
        if(!imported.equals(request.assistantAnswerIds()))throw conflict("此申请关联的问答已变化，请重新申请");
        boolean originallyHuman=history.stream().findFirst().map(message->"HUMAN_REQUEST".equals(message.getMode())).orElse(false);
        String originalMessage=history.stream().filter(message->"USER".equals(message.getRole())&&"INITIAL".equals(message.getMode())&&INITIAL_MESSAGE_KEY.equals(message.getClientMessageId())).findFirst().map(SupportMessage::getContent).orElse(null);
        if(!Objects.equals(originalMessage,request.initialMessage())||originallyHuman!=Boolean.TRUE.equals(request.requestHuman()))
            throw conflict("创建请求编号已使用，请不要修改首条消息或接待方式后重试");
        return detail(row);
    }
    public Detail get(Long viewer,Long id){requireUser(viewer);return tx(()->{SupportConversation row=owned(id,viewer);expirePending(row);return detail(row);});}
    public Detail adminGet(Long admin,Long id){requireAdmin(admin);return tx(()->{SupportConversation row=locked(id);expirePending(row);return detail(row);});}

    /** The user write commits before the existing 20-second model request; no transaction spans the network call. */
    @Transactional(propagation=Propagation.NOT_SUPPORTED)
    public Detail send(Long viewer,Long id,Send request){
        requireUser(viewer);if(request==null)throw invalid("请填写消息");String content=text(request.content(),600,"消息"),key=clientKey(request.clientMessageId(),false);
        boolean ready=model.configured();String modelRevision=model.configurationRevision();
        Ticket ticket=tx(()->{
            // Always take settings before conversation when both are needed, including the AI completion path.
            SupportSettings config=settings.lockById(SETTINGS_ID).orElse(null);
            SupportConversation row=owned(id,viewer);expirePending(row);
            if(duplicate(row,viewer,key,content,"USER"))return null;
            if("CLOSED".equals(row.getStatus()))throw conflict("会话已结束，请重新申请客服");
            append(row,viewer,key,"USER",content,null,null);
            if("HUMAN".equals(row.getStatus()))return null;
            boolean useModel=config!=null&&config.isAiEnabled()&&ready;
            if("AI".equals(row.getStatus())&&!useModel){waitForHuman(row,"AI客服当前不可用。"+QUEUED);return null;}
            String token=UUID.randomUUID().toString();row.setPendingToken(token);row.setPendingSince(clock.now());conversations.save(row);
            return new Ticket(row.getId(),viewer,token,row.getStatus(),config==null?null:config.getRevision(),modelRevision,useModel,content,row.getGoodsId(),row.getOrderNo(),row.getReservationId());
        });
        if(ticket==null)return get(viewer,id);
        return answerTicket(ticket);
    }
    private Detail answerTicket(Ticket ticket){
        boolean waiting="WAITING".equals(ticket.expectedStatus());Answer answer=null;
        try{answer=grounded(ticket.useModel()?assistant.ask(ticket.ownerId(),ticket.question(),ticket.goodsId(),ticket.orderNo(),ticket.reservationId()):
            assistant.askGuidance(ticket.ownerId(),ticket.question(),ticket.goodsId(),ticket.orderNo(),ticket.reservationId()),waiting);}
        catch(Exception unavailable){/* Never persist provider error text, credentials or a made-up answer. */}
        if(waiting&&ticket.useModel()&&answer==null){
            try{answer=grounded(assistant.askGuidance(ticket.ownerId(),ticket.question(),ticket.goodsId(),ticket.orderNo(),ticket.reservationId()),true);}
            catch(Exception unavailable){/* Real facts may be temporarily unavailable; do not invent them. */}
        }
        Answer result=answer;
        return tx(()->{
            SupportSettings config=settings.lockById(SETTINGS_ID).orElse(null);
            SupportConversation row=owned(ticket.conversationId(),ticket.ownerId());expirePending(row);
            if(!Objects.equals(row.getStatus(),ticket.expectedStatus())||!Objects.equals(row.getPendingToken(),ticket.token()))return detail(row);
            row.setPendingToken(null);row.setPendingSince(null);
            boolean unchanged=Objects.equals(config==null?null:config.getRevision(),ticket.settingsRevision())&&Objects.equals(model.configurationRevision(),ticket.modelRevision());
            if(waiting){
                if(!unchanged||(ticket.useModel()&&(!model.configured()||config==null||!config.isAiEnabled())))
                    append(row,null,null,"SYSTEM","助手配置已更新，本次旧回复未采用。人工申请仍在排队，可以继续提问。","STATUS",null);
                else if(result==null)
                    append(row,null,null,"SYSTEM","暂时未能读取可核验的指引，请稍后重试。人工申请仍在排队，尚未被人工接待。","STATUS",null);
                else append(row,null,null,"AI",result.content(),result.mode(),result.citationsJson());
            }else if(config==null||!config.isAiEnabled()||!unchanged){
                waitForHuman(row,"AI客服设置已变更，本次旧回复未采用。"+QUEUED);
            }else if(!model.configured()){waitForHuman(row,"AI模型配置当前不可用，本次旧回复未采用。"+QUEUED);
            }else if(result==null){waitForHuman(row,"AI暂未返回可核验答复。"+QUEUED);}
            else append(row,null,null,"AI",result.content(),result.mode(),result.citationsJson());
            return detail(row);
        });
    }
    private Answer grounded(Map<String,Object> response,boolean allowGuidance){
        if(response==null)return null;
        String mode=response.get("mode") instanceof String value?value:"";
        if(!"GROUNDED_MODEL".equals(mode)&&!(allowGuidance&&"FIXED_GUIDANCE".equals(mode)))return null;
        String answer=response.get("answer") instanceof String value?value.trim():"";
        if(answer.isEmpty()||!(response.get("citations") instanceof List<?> source)||source.isEmpty())return null;
        try{
            List<PlatformKnowledge.Rule> citations=json.convertValue(source,new TypeReference<List<PlatformKnowledge.Rule>>(){});
            if(citations.stream().anyMatch(r->r==null||r.id()==null||r.title()==null||r.text()==null))return null;
            if(response.get("advice") instanceof List<?> advice){for(Object item:advice)if(item instanceof String value&&!value.isBlank())answer+="\n\n"+value;}
            String stored=json.writeValueAsString(citations);
            return answer.length()>8000||stored.length()>32000?null:new Answer(answer,mode,stored);
        }catch(Exception invalid){return null;}
    }
    public Detail handoff(Long viewer,Long id){requireUser(viewer);return tx(()->{
        SupportConversation row=owned(id,viewer);expirePending(row);
        if("CLOSED".equals(row.getStatus()))throw conflict("会话已结束，请重新申请客服");
        if("AI".equals(row.getStatus()))waitForHuman(row,"已申请人工客服。"+QUEUED);
        return detail(row);
    });}
    public Detail close(Long viewer,Long id){requireUser(viewer);return tx(()->closeRow(owned(id,viewer),false));}
    public Detail adminClose(Long admin,Long id){requireAdmin(admin);return tx(()->closeRow(locked(id),true));}
    private Detail closeRow(SupportConversation row,boolean staff){
        if(!"CLOSED".equals(row.getStatus())){row.setStatus("CLOSED");invalidate(row);append(row,null,null,"SYSTEM",staff?"后台已结束本次客服会话。":"你已结束本次客服会话。","STATUS",null);}
        return detail(row);
    }
    public Detail takeover(Long admin,Long id){requireAdmin(admin);return tx(()->{
        SupportConversation row=locked(id);expirePending(row);
        if("CLOSED".equals(row.getStatus()))throw conflict("会话已结束");
        if("HUMAN".equals(row.getStatus())){
            if(!Objects.equals(row.getAssignedStaffId(),admin))throw conflict("会话已由其他管理员接待");
            return detail(row);
        }
        row.setStatus("HUMAN");row.setAssignedStaffId(admin);invalidate(row);append(row,null,null,"SYSTEM","后台客服已接入会话。","STATUS",null);return detail(row);
    });}
    public Detail staffSend(Long admin,Long id,Send request){
        requireAdmin(admin);if(request==null)throw invalid("请填写消息");String content=text(request.content(),600,"消息"),key=clientKey(request.clientMessageId(),false);
        return tx(()->{
            SupportConversation row=locked(id);expirePending(row);
            if(duplicate(row,admin,key,content,"STAFF"))return detail(row);
            if(!"HUMAN".equals(row.getStatus())||!Objects.equals(row.getAssignedStaffId(),admin))throw conflict("请先接入该会话，再发送人工回复");
            append(row,admin,key,"STAFF",content,null,null);return detail(row);
        });
    }
    private boolean duplicate(SupportConversation row,Long sender,String key,String content,String role){
        var existing=messages.findByConversationIdAndSenderIdAndClientMessageId(row.getId(),sender,key);
        if(existing.isEmpty())return false;
        if(!Objects.equals(existing.get().getContent(),content)||!Objects.equals(existing.get().getRole(),role))throw conflict("消息请求编号已使用，请不要用同一编号发送不同内容");
        return true;
    }
    /** Recover abandoned requests before queue pagination, without holding a transaction over model work. */
    private void recoverExpired(Long owner){
        List<Long> expired=tx(()->conversations.findExpiredPending(owner,clock.now().minusSeconds(60),PageRequest.of(0,100)));
        for(Long id:expired)tx(()->{conversations.lockById(id).ifPresent(this::expirePending);return null;});
    }
    private void expirePending(SupportConversation row){
        if(("AI".equals(row.getStatus())||"WAITING".equals(row.getStatus()))&&row.getPendingToken()!=null&&(row.getPendingSince()==null||!row.getPendingSince().plusSeconds(60).isAfter(clock.now()))){
            if("AI".equals(row.getStatus()))waitForHuman(row,"上次AI请求未能完成。"+QUEUED);
            else{invalidate(row);append(row,null,null,"SYSTEM","上次助手请求未能完成，可以重新提问。人工申请仍在排队，尚未被人工接待。","STATUS",null);}
        }
    }
    private void waitForHuman(SupportConversation row,String notice){row.setStatus("WAITING");invalidate(row);append(row,null,null,"SYSTEM",notice,"HUMAN_QUEUE",null);}
    private static void invalidate(SupportConversation row){row.setPendingToken(null);row.setPendingSince(null);}
    private void append(SupportConversation row,Long sender,String key,String role,String content,String mode,String citations){
        SupportMessage message=new SupportMessage();message.setConversationId(row.getId());message.setSenderId(sender);message.setClientMessageId(key);
        message.setRole(role);message.setContent(content);message.setMode(mode);message.setCitationsJson(citations);message.setCreatedAt(clock.now());messages.save(message);
        row.setLastMessagePreview(preview(content));row.setUpdatedAt(clock.now());conversations.save(row);
    }
    private List<String> assistantIds(List<String> values){
        if(values==null)return List.of();if(values.size()>20)throw invalid("最多交接20轮历史问答");
        try{return values.stream().map(value->{long id=Long.parseLong(value);if(id<=0)throw new NumberFormatException();return id;})
            .distinct().sorted().map(String::valueOf).toList();}
        catch(RuntimeException ex){throw invalid("历史问答编号无效");}
    }
    private List<AssistantTurn> handoffTurns(Long viewer,Create request){
        return request.assistantAnswerIds().stream().map(value->{
            AssistantTurn turn=assistantTurns.findById(Long.valueOf(value)).orElseThrow(()->invalid("历史问答不存在"));
            if(!Objects.equals(turn.getOwnerId(),viewer))throw new BusinessException(ErrorCode.FORBIDDEN,"不能交接其他账号的问答");
            if(!Objects.equals(turn.getGoodsId(),request.goodsId())||!Objects.equals(turn.getOrderNo(),request.orderNo())||!Objects.equals(turn.getReservationId(),request.reservationId()))
                throw invalid("历史问答关联的商品或交易不一致");
            return turn;
        }).toList();
    }
    private void appendHistory(SupportConversation row,Long viewer,AssistantTurn turn){
        try{
            Map<String,Object> reply=json.readValue(turn.getReplyJson(),new TypeReference<Map<String,Object>>(){});
            if(!(reply.get("answer") instanceof String answer)||answer.isBlank())throw invalid("历史问答内容暂时无法读取");
            String citations=reply.get("citations")==null?null:json.writeValueAsString(reply.get("citations"));
            for(String role:List.of("USER","AI")){
                SupportMessage message=new SupportMessage();message.setConversationId(row.getId());message.setSenderId("USER".equals(role)?viewer:null);
                message.setAssistantAnswerId(turn.getId());message.setRole(role);message.setContent("USER".equals(role)?turn.getQuestion():answer);
                message.setMode("USER".equals(role)?"ASSISTANT_HISTORY":String.valueOf(reply.getOrDefault("mode","ASSISTANT_HISTORY")));
                message.setCitationsJson("AI".equals(role)?citations:null);message.setCreatedAt(turn.getCreatedAt());messages.save(message);
            }
        }catch(com.fasterxml.jackson.core.JsonProcessingException ex){throw invalid("历史问答内容暂时无法读取");}
    }
    private SupportConversation locked(Long id){
        if(id==null||id<=0)throw invalid("会话编号无效");
        return conversations.lockById(id).orElseThrow(()->new BusinessException(ErrorCode.NOT_FOUND,"客服会话不存在"));
    }
    private SupportConversation owned(Long id,Long viewer){SupportConversation row=locked(id);if(!Objects.equals(row.getOwnerId(),viewer))throw new BusinessException(ErrorCode.FORBIDDEN,"无权访问该客服会话");return row;}
    private Summary summary(SupportConversation row){return new Summary(String.valueOf(row.getId()),GroundedModelClient.redact(row.getSubject()),row.getStatus(),row.getUpdatedAt(),row.getLastMessagePreview(),contextType(row),contextId(row));}
    private Detail detail(SupportConversation row){
        List<Message> history=messages.findByConversationIdOrderByIdAsc(row.getId()).stream().map(m->new Message(String.valueOf(m.getId()),m.getRole(),m.getContent(),m.getCreatedAt(),m.getMode(),citations(m.getCitationsJson()),m.getAssistantAnswerId()==null?null:String.valueOf(m.getAssistantAnswerId()))).toList();
        return new Detail(String.valueOf(row.getId()),row.getSubject(),row.getStatus(),row.getUpdatedAt(),row.getLastMessagePreview(),contextType(row),contextId(row),history,row.getGoodsId(),row.getOrderNo(),row.getReservationId(),row.getAssignedStaffId());
    }
    private List<PlatformKnowledge.Rule> citations(String value){if(value==null||value.isBlank())return List.of();try{return json.readValue(value,new TypeReference<List<PlatformKnowledge.Rule>>(){});}catch(Exception invalid){return List.of();}}
    private static String contextType(SupportConversation row){return row.getGoodsId()!=null?"GOODS":row.getOrderNo()!=null?"ONLINE":row.getReservationId()!=null?"MEETUP":null;}
    private static String contextId(SupportConversation row){return row.getGoodsId()!=null?String.valueOf(row.getGoodsId()):row.getOrderNo()!=null?row.getOrderNo():row.getReservationId()!=null?String.valueOf(row.getReservationId()):null;}
    private static PageRequest page(int page,int size){if(page<0||size<1||size>50)throw invalid("页码需非负，每页1至50条");return PageRequest.of(page,size,Sort.by(Sort.Order.desc("updatedAt"),Sort.Order.desc("id")));}
    private static String filter(String value){String normalized=value==null||value.isBlank()?null:value.trim().toUpperCase(Locale.ROOT);if(normalized!=null&&!STATES.contains(normalized))throw invalid("客服状态无效");return normalized;}
    private static String text(String value,int max,String name){String normalized=value==null?"":value.trim();if(normalized.isEmpty()||normalized.length()>max||normalized.chars().anyMatch(c->Character.isISOControl(c)&&c!='\n'&&c!='\r'&&c!='\t'))throw invalid(name+"需为1至"+max+"字有效文本");return normalized;}
    private static String optionalText(String value,int max){return value==null||value.isBlank()?null:text(value,max,"关联编号");}
    private static String clientKey(String value,boolean optional){if(optional&&value==null)return null;String key=value==null?"":value.trim().toLowerCase(Locale.ROOT);if(!key.matches("[A-Za-z0-9._:-]{1,64}"))throw invalid("请求编号须为1至64位字母、数字或 . _ : -");return key;}
    private static String preview(String value){String clean=GroundedModelClient.redact(value).replaceAll("\\s+"," ");int count=clean.codePointCount(0,clean.length());return count<=120?clean:clean.substring(0,clean.offsetByCodePoints(0,120));}
    private static void requireUser(Long viewer){if(viewer==null||viewer<=0)throw new BusinessException(ErrorCode.UNAUTHORIZED);}
    private static void requireAdmin(Long viewer){requireUser(viewer);if(!SecurityUtil.hasRole("ADMIN")&&!SecurityUtil.hasRole("SUPER_ADMIN"))throw new BusinessException(ErrorCode.FORBIDDEN,"仅管理员可处理客服会话");}
    private static BusinessException invalid(String message){return new BusinessException(ErrorCode.INVALID_PARAM,message);}
    private static BusinessException conflict(String message){return new BusinessException(ErrorCode.INVALID_OPERATION,message);}
}
