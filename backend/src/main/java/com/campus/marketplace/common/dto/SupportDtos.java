package com.campus.marketplace.common.dto;
import com.campus.marketplace.service.algorithm.PlatformKnowledge;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;
import java.util.List;

public final class SupportDtos {
    private SupportDtos() {}
    public record Create(@NotBlank @Size(max=120) String subject,Long goodsId,@Size(max=64) String orderNo,Long reservationId,@Size(max=64) String clientRequestId,
            @Size(min=1,max=600) @Pattern(regexp="(?s).*\\S.*",message="首条消息不能为空白") String initialMessage,Boolean requestHuman,@Size(max=20) List<@NotBlank @Size(max=128) String> assistantAnswerIds) {
        public Create(String subject,Long goodsId,String orderNo,Long reservationId,String clientRequestId){this(subject,goodsId,orderNo,reservationId,clientRequestId,null,false,List.of());}
        public Create(String subject,Long goodsId,String orderNo,Long reservationId,String clientRequestId,String initialMessage,Boolean requestHuman){this(subject,goodsId,orderNo,reservationId,clientRequestId,initialMessage,requestHuman,List.of());}
        @Override public String toString(){return "SupportCreate[content=REDACTED]";}
    }
    public record Send(@NotBlank @Size(max=600) String content,@NotBlank @Size(max=64) String clientMessageId) {
        @Override public String toString(){return "SupportSend[content=REDACTED]";}
    }
    public record Configure(@NotNull Boolean aiEnabled) {}
    public record Availability(boolean aiEnabled,boolean modelReady,String notice) {}
    public record Summary(String id,String subject,String status,LocalDateTime updatedAt,String lastMessagePreview,String contextType,String contextId) {
        @Override public String toString(){return "SupportSummary[id="+id+",status="+status+"]";}
    }
    public record Message(String id,String role,String content,LocalDateTime createdAt,String mode,List<PlatformKnowledge.Rule> citations,String assistantAnswerId) {
        public Message(String id,String role,String content,LocalDateTime createdAt,String mode,List<PlatformKnowledge.Rule> citations){this(id,role,content,createdAt,mode,citations,null);}
        @Override public String toString(){return "SupportMessage[id="+id+",role="+role+"]";}
    }
    public record Detail(String id,String subject,String status,LocalDateTime updatedAt,String lastMessagePreview,String contextType,String contextId,
            List<Message> messages,Long goodsId,String orderNo,Long reservationId,Long assignedStaffId) {
        @Override public String toString(){return "SupportDetail[id="+id+",status="+status+"]";}
    }
}
