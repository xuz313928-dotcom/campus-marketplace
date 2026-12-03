package com.campus.marketplace.controller;
import com.campus.marketplace.common.dto.response.ApiResponse;
import com.campus.marketplace.common.utils.SecurityUtil;
import com.campus.marketplace.service.algorithm.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;
import java.util.List;
@RestController @RequestMapping("/algorithms") @RequiredArgsConstructor
public class AlgorithmController {
    private final TransactionRiskService risk;
    private final TradingAssistantService assistant;
    private final GroundedModelClient model;
    private final AssistantConversationService conversations;
    public record Question(@NotBlank @Size(max=600) String question,Long goodsId,@Size(max=64) String orderNo,Long reservationId,
                           @Size(max=4) List<@NotBlank @Size(max=600) String> previousQuestions,@Size(max=128) String conversationId) {
        public Question(String question,Long goodsId,String orderNo,Long reservationId){this(question,goodsId,orderNo,reservationId,List.of(),null);}
        public Question(String question,Long goodsId,String orderNo,Long reservationId,List<String> previousQuestions){this(question,goodsId,orderNo,reservationId,previousQuestions,null);}
    }
    @GetMapping("/risk/goods/{id}") public ApiResponse<?> risk(@PathVariable Long id){return ApiResponse.success(risk.preview(id,SecurityUtil.getCurrentUserId()));}
    @PostMapping("/risk/goods/{id}") public ApiResponse<?> assess(@PathVariable Long id){return ApiResponse.success(risk.assess(id,SecurityUtil.getCurrentUserId()));}
    @GetMapping("/assistant/status") public ApiResponse<?> assistantStatus(){return ApiResponse.success(model.availability());}
    @GetMapping("/assistant/context") public ApiResponse<?> assistantContext(@RequestParam(required=false) Long goodsId,
            @RequestParam(required=false) String orderNo,@RequestParam(required=false) Long reservationId){
        return ApiResponse.success(assistant.context(SecurityUtil.getCurrentUserId(),goodsId,orderNo,reservationId));
    }
    @GetMapping("/assistant/history") public ApiResponse<?> history(@RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="20") int size){
        return ApiResponse.success(conversations.history(SecurityUtil.getCurrentUserId(),page,size));
    }
    @GetMapping("/assistant/history/{id}") public ApiResponse<?> historyDetail(@PathVariable String id){
        return ApiResponse.success(conversations.detail(SecurityUtil.getCurrentUserId(),id));
    }
    @PostMapping("/assistant") public ApiResponse<?> ask(@Valid @RequestBody Question q){
        return ApiResponse.success(conversations.ask(SecurityUtil.getCurrentUserId(),q.question(),q.goodsId(),q.orderNo(),q.reservationId(),
            q.previousQuestions()==null?List.of():q.previousQuestions(),q.conversationId()));
    }
}
