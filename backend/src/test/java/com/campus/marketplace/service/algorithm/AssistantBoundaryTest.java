package com.campus.marketplace.service.algorithm;
import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.meetup.CreditPolicy;
import com.fasterxml.jackson.databind.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.BeforeEach;
import com.campus.marketplace.service.knowledge.KnowledgeRetrievalService;
import java.time.*;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
class AssistantBoundaryTest {
    final BayesianCreditService credit=mock(BayesianCreditService.class);
    final TransactionRiskService risk=mock(TransactionRiskService.class);
    final RiskFeatureService features=mock(RiskFeatureService.class);
    final OrderRepository orders=mock(OrderRepository.class);
    final MeetupReservationRepository meetups=mock(MeetupReservationRepository.class);
    final CreditEventRepository events=mock(CreditEventRepository.class);
    final PlatformKnowledge knowledge=new PlatformKnowledge(new ObjectMapper());
    final GroundedModelClient model=mock(GroundedModelClient.class);
    final CreditPolicy clock=new CreditPolicy(Clock.systemUTC());
    final com.campus.marketplace.service.meetup.CreditSettlementService settlements=mock(com.campus.marketplace.service.meetup.CreditSettlementService.class);
    final com.campus.marketplace.service.meetup.TradeCompletionGuard guard=mock(com.campus.marketplace.service.meetup.TradeCompletionGuard.class);
    final GoodsRepository goods=mock(GoodsRepository.class);
    final UserRepository users=mock(UserRepository.class);
    final com.campus.marketplace.service.GoodsPublicReviewService reviews=mock(com.campus.marketplace.service.GoodsPublicReviewService.class);
    final KnowledgeRetrievalService vectorKnowledge=mock(KnowledgeRetrievalService.class);
    @BeforeEach void emptyKnowledge(){
        when(vectorKnowledge.retrieve(anyString(),anyInt())).thenReturn(new KnowledgeRetrievalService.SearchResult("QDRANT","EMPTY",false,"暂无已发布资料",List.of(),0));
        when(vectorKnowledge.revalidate(any())).thenAnswer(call->call.getArgument(0));
    }
    TradingAssistantService service(){return new TradingAssistantService(credit,risk,features,orders,meetups,events,knowledge,model,clock,settlements,guard,goods,users,reviews,vectorKnowledge);}
    @Test void privateOnlineOrderRejectedBeforeModelOrOtherFacts(){
        var order=Order.builder().buyerId(2L).sellerId(3L).build();when(orders.findByOrderNo("private")).thenReturn(Optional.of(order));
        assertThatThrownBy(()->service().ask(1L,"查订单",null,"private",null)).isInstanceOf(BusinessException.class);
        verifyNoInteractions(model,credit,features,risk);
    }
    @Test void privateMeetupRejectedBeforeModelOrOtherFacts(){
        var order=new MeetupReservation();order.setBuyerId(2L);order.setSellerId(3L);when(meetups.findById(10L)).thenReturn(Optional.of(order));
        assertThatThrownBy(()->service().ask(1L,"查预约",null,null,10L)).isInstanceOf(BusinessException.class);
        verifyNoInteractions(model,credit,features,risk);
    }
    @Test void unavailableProviderReturnsExplicitFixedGuidanceWithCitations(){
        when(credit.score(1L)).thenReturn(BayesianCredit.calculate(List.of(),clock.now(),60,3));
        var answer=service().ask(1L,"为什么信用50分和证据不足",null,null,null);
        assertThat(answer).containsEntry("mode","FIXED_GUIDANCE");
        assertThat(answer.get("answer").toString()).contains("50.00","证据不足");
        assertThat((List<?>)answer.get("citations")).isNotEmpty();
        assertThat(answer.get("message").toString()).contains("尚未配置");
    }
    @Test void requestedRuleGuidanceUsesRealCreditAndKnowledgeWithoutCallingAConfiguredModel(){
        when(credit.score(1L)).thenReturn(BayesianCredit.calculate(List.of(),clock.now(),60,3));when(model.configured()).thenReturn(true);
        var result=service().askGuidance(1L,"为什么信用50分和证据不足",null,null,null);
        assertThat(result).containsEntry("mode","FIXED_GUIDANCE");
        assertThat(result.get("answer").toString()).contains("50.00","证据不足");
        assertThat(result.get("message").toString()).contains("未调用外部模型");
        assertThat((List<?>)result.get("citations")).isNotEmpty();
        verify(model,never()).select(anyString(),anyMap(),anyList(),anySet());
    }
    @Test void requestedRuleGuidanceCannotReadSomebodyElsesOrder(){
        var order=Order.builder().buyerId(2L).sellerId(3L).build();when(orders.findByOrderNo("private")).thenReturn(java.util.Optional.of(order));
        assertThatThrownBy(()->service().askGuidance(1L,"查订单",null,"private",null)).isInstanceOf(BusinessException.class);
        verifyNoInteractions(model,credit,features,risk);
    }
    @Test void ownedOrderExplainsViewersCreditRatherThanSellersPrivateHistory(){
        var order=Order.builder().buyerId(1L).sellerId(2L).status(com.campus.marketplace.common.enums.OrderStatus.COMPLETED).build();
        when(orders.findByOrderNo("mine")).thenReturn(Optional.of(order));
        when(credit.score(1L)).thenReturn(BayesianCredit.calculate(List.of(),clock.now(),60,3));
        var response=service().ask(1L,"交易后我的信用为什么不变",null,"mine",null);
        assertThat(response.get("answer").toString()).contains("50.00");
        verify(credit,never()).score(2L);
    }
    @Test void mixedSubjectsCannotProduceAnAmbiguousAnswer(){
        assertThatThrownBy(()->service().ask(1L,"信用",3L,"mine",null)).isInstanceOf(BusinessException.class);
        verifyNoInteractions(model,credit,features,orders);
    }
    @Test void retrievalFindsRelevantCreditAndAppealRules(){
        assertThat(knowledge.retrieve("信用证据观察期",4)).extracting(PlatformKnowledge.Rule::id).contains("CREDIT-OBSERVATION");
        assertThat(knowledge.retrieve("如何售后申诉",4)).extracting(PlatformKnowledge.Rule::id).contains("AFTERSALES-APPEAL");
        assertThat(knowledge.retrieve("",4)).isEmpty();
    }
    @Test void modelClientDoesNotCallAnUnconfiguredOrInsecureEndpoint(){
        var config=new AlgorithmProperties();var client=new GroundedModelClient(config,new ObjectMapper());
        assertThat(client.select("信用",Map.of(),knowledge.all(),Set.of("HUMAN_REVIEW"))).isEmpty();
        config.setAssistantEnabled(true);config.setAssistantEndpoint("http://localhost:12345");config.setAssistantModel("test");config.setAssistantApiKey("unit-test-only");
        assertThat(client.select("信用",Map.of(),knowledge.all(),Set.of("HUMAN_REVIEW"))).isEmpty();
    }
    @Test void sensitiveQuestionFieldsAreRedacted(){
        assertThat(GroundedModelClient.redact("邮箱 student@example.com 电话13800138000")).doesNotContain("student@example.com","13800138000");
    }
    @Test void noTrainingSamplesCannotProduceModelOrMetric(){
        var models=mock(RiskModelRepository.class);var samples=mock(RiskAssessmentRepository.class);
        var service=new RiskModelService(models,samples,new AlgorithmProperties(),clock,new ObjectMapper(),mock(UserRepository.class),new RiskOutcomeService(mock(org.springframework.jdbc.core.JdbcTemplate.class),new ObjectMapper(),clock),mock(com.campus.marketplace.service.algorithm.RiskAdvisoryExposure.class));
        var result=service.train();assertThat(result).containsEntry("available",false).containsEntry("mode","RULE_ONLY");
        verify(models,never()).save(any());
    }
    @Test void assistantExplainsActualObservationAndDoesNotLeakTradeIdentifiers(){
        var trade=new MeetupReservation();trade.setId(7L);trade.setBuyerId(1L);trade.setSellerId(2L);trade.setStatus("COMPLETED");
        trade.setCompletedAt(LocalDateTime.of(2026,10,20,9,0));trade.setBuyerConfirmed(true);trade.setSellerConfirmed(true);
        when(meetups.findById(7L)).thenReturn(Optional.of(trade));
        when(credit.score(1L)).thenReturn(BayesianCredit.calculate(List.of(),clock.now(),60,3));
        when(settlements.describe(eq("MEETUP"),eq(7L),any(),eq(false))).thenReturn(Map.of("creditStatus","OBSERVING","creditEligibleAt",LocalDateTime.of(2026,10,27,9,0)));
        var result=service().ask(1L,"完成后为什么没变",null,null,7L);
        assertThat(result.get("answer").toString()).contains("观察","2026-10-27 09:00");
        verify(model).select(anyString(),argThat(f->!f.toString().contains("reservationId")&&!f.toString().contains("sellerId")),anyList(),anySet());
    }
    @Test void readinessNeverExposesSecretsAndDoesNotAssertConnectivity(){
        var config=new AlgorithmProperties();var client=new GroundedModelClient(config,new ObjectMapper());
        assertThat((List<?>)client.availability().get("missingConfig")).hasSize(4);
        config.setAssistantEnabled(true);config.setAssistantEndpoint("https://provider.example/v1/chat/completions");
        config.setAssistantApiKey("private-unit-only");config.setAssistantModel("configured-model");
        assertThat(client.availability()).containsEntry("configured",true).containsEntry("connectionVerified",false);
        assertThat(client.availability().toString()).doesNotContain("private-unit-only","provider.example");
        config.setAssistantEndpoint("http://provider.example");assertThat(client.configured()).isFalse();
    }
    @Test void blockedTradeProducesAnExplicitAfterSalesExplanation(){
        var trade=Order.builder().buyerId(1L).sellerId(2L).status(com.campus.marketplace.common.enums.OrderStatus.COMPLETED).build();
        trade.setId(5L);when(orders.findByOrderNo("private-order")).thenReturn(Optional.of(trade));
        when(credit.score(1L)).thenReturn(BayesianCredit.calculate(List.of(),clock.now(),60,3));
        when(guard.onlineBlocked(trade)).thenReturn(true);
        when(settlements.describe(eq("ONLINE"),eq(5L),isNull(),eq(true))).thenReturn(Map.of("creditStatus","BLOCKED"));
        assertThat(service().ask(1L,"为何没计入",null,"private-order",null).get("answer").toString()).contains("暂缓结算","未决争议");
    }
    @Test void fixedGuidanceAnswersPublishingRatherThanPretendingToCallAI(){
        when(credit.score(1L)).thenReturn(BayesianCredit.calculate(List.of(),clock.now(),60,3));
        var result=service().ask(1L,"如何发布商品并查看审核结果",null,null,null);
        assertThat(result.get("mode")).isEqualTo("FIXED_GUIDANCE");
        assertThat(result.get("advice").toString()).contains("发布","直接上架","巡查").doesNotContain("获批后","待审核");
        assertThat((List<PlatformKnowledge.Rule>)result.get("citations")).extracting(PlatformKnowledge.Rule::id).contains("PUBLISH-GOODS");
    }
    @Test void retrievalContainsSpecificSearchAndPaymentGuides(){
        assertThat(knowledge.retrieve("手机搜索不到如何清除筛选",4)).extracting(PlatformKnowledge.Rule::id).contains("DISCOVER-GOODS");
        assertThat(knowledge.retrieve("支付未配置不能付款",4)).extracting(PlatformKnowledge.Rule::id).contains("ONLINE-PAYMENT");
    }
    @Test void supportContextValidationUsesTheSamePrivateTradeBoundariesWithoutCallingModel(){
        var own=Order.builder().buyerId(1L).sellerId(2L).build();when(orders.findByOrderNo("mine")).thenReturn(Optional.of(own));
        service().validateContext(1L,null,"mine",null);
        assertThatThrownBy(()->service().validateContext(3L,null,"mine",null)).isInstanceOf(BusinessException.class);
        MeetupReservation meetup=new MeetupReservation();meetup.setBuyerId(1L);meetup.setSellerId(2L);when(meetups.findById(8L)).thenReturn(Optional.of(meetup));
        service().validateContext(1L,null,null,8L);
        assertThatThrownBy(()->service().validateContext(3L,null,null,8L)).isInstanceOf(BusinessException.class);
        verifyNoInteractions(model,credit,risk,events);
    }
    @Test void supportGoodsContextCannotBypassVisibilityAndMixedContextIsRejectedBeforeReads(){
        assertThatThrownBy(()->service().validateContext(1L,3L,"mine",null)).isInstanceOf(BusinessException.class);
        verifyNoInteractions(features,orders,meetups,model);
        doThrow(new BusinessException(com.campus.marketplace.common.exception.ErrorCode.FORBIDDEN)).when(features).visibleGoods(3L,1L);
        assertThatThrownBy(()->service().validateContext(1L,3L,null,null)).isInstanceOf(BusinessException.class);
        verifyNoInteractions(model,credit,risk,events);
    }
    @Test void credentialValuesAndOrderNumbersAreRedactedButNaturalPasswordHelpIsPreserved(){
        String redacted=GroundedModelClient.redact("Bearer unit-credential api_key=unit-value password=unit-pass ORD2026102612345678 sk-unit-test-only-value");
        assertThat(redacted).doesNotContain("unit-credential","unit-value","unit-pass","ORD2026102612345678","sk-unit-test-only-value");
        assertThat(GroundedModelClient.redact("密码怎么重置？")).isEqualTo("密码怎么重置？");
        assertThat(GroundedModelClient.redact("-----BEGIN PRIVATE KEY-----unit-test-pem-----END PRIVATE KEY-----")).doesNotContain("unit-test-pem");
    }
    private Goods visibleProduct(){
        Goods item=Goods.builder().sellerId(2L).title("小米台灯 1S").description("护眼台灯，三档调光，适合学习。电话13800138000")
            .price(new java.math.BigDecimal("98.00")).condition("WELL_USED").deliveryMethod("MEET,MAIL")
            .status(com.campus.marketplace.common.enums.GoodsStatus.APPROVED).images(new String[]{"/uploads/lamp.png"}).build();
        item.setId(28L);when(features.visibleGoods(28L,1L)).thenReturn(item);
        when(credit.score(2L)).thenReturn(BayesianCredit.calculate(List.of(),clock.now(),60,3));
        User seller=new User();seller.setId(2L);seller.setUsername("seller-account");seller.setNickname("校园灯具");seller.setPhone("13900139000");seller.setEmail("private@example.com");
        when(users.findById(2L)).thenReturn(Optional.of(seller));
        when(reviews.sellerStatistics(2L)).thenReturn(com.campus.marketplace.common.dto.ReviewStatisticsDTO.builder()
            .totalCount(0L).positiveCount(0L).negativeCount(0L).avgRating(0d).positiveRate(0d).build());
        when(risk.preview(28L,1L)).thenReturn(Map.of("goodsId",28L,"riskLevel","INSUFFICIENT_DATA","mode","RULE_ONLY",
            "support",Map.of("historicalPriceSamples",2,"priceWindowDays",90,"created30d",2,"cancelled30d",1,"completed30d",1,"responsibleBreaches30d",0)));
        return item;
    }
    @Test void productContextUsesRealGoodsAndPublicSellerRecordsWithoutCallingModel(){
        visibleProduct();var context=service().context(1L,28L,null,null);
        assertThat(context).containsEntry("kind","GOODS");
        Map<?,?> product=(Map<?,?>)context.get("product");
        assertThat(product.get("title")).isEqualTo("小米台灯 1S");assertThat(product.get("condition")).isEqualTo("明显使用痕迹");
        assertThat(product.get("deliveryMethod")).isEqualTo("当面交易 / 快递寄送");
        assertThat(((Map<?,?>)context.get("seller")).get("displayName")).isEqualTo("校园灯具");
        Map<?,?> facts=(Map<?,?>)context.get("facts");assertThat(facts.get("creditSubject")).isEqualTo("SELLER");
        assertThat(facts.toString()).contains("三档调光","50.00","2 笔","暂无已公开","取消不直接等于违约")
            .doesNotContain("13800138000","13900139000","private@example.com","seller-account","goodsId","sellerId","校园灯具");
        assertThat(context.get("actions").toString()).contains("/pages/goods/detail?id=28","/pages/chat/index?userId=2&goodsId=28")
            .doesNotContain("/pages/risk/","/pages/credit/index?userId");
        verifyNoInteractions(model,events);verify(credit,never()).score(1L);
    }
    @Test void productAndReputationQuestionsReturnDifferentRealEvidence(){
        visibleProduct();
        String product=service().ask(1L,"介绍一下商品成色和配件",28L,null,null).get("answer").toString();
        String reputation=service().ask(1L,"卖家信誉可靠吗",28L,null,null).get("answer").toString();
        assertThat(product).contains("小米台灯 1S","98.00","三档调光","未提及的配件").doesNotContain("13800138000");
        assertThat(reputation).contains("卖家当前履约信用","证据不足","暂无已公开","取消不直接等于违约");
        assertThat(product).isNotEqualTo(reputation);
    }
    @Test void modelSelectsOnlyExistingServerGeneratedEvidenceAndNeverReceivesUiIdentifiers(){
        visibleProduct();when(model.select(anyString(),anyMap(),anyList(),anySet())).thenReturn(Optional.of(
            new GroundedModelClient.Selection(List.of("PRICE-REFERENCE"),List.of("PRICE_REFERENCE"),List.of("PRICE_REFERENCE"))));
        var answer=service().ask(1L,"这件多少钱合适",28L,null,null,List.of("我想买护眼灯"));
        assertThat(answer).containsEntry("mode","GROUNDED_MODEL");
        assertThat(answer.get("answer").toString()).contains("2 笔","不足以给出稳定参考价").doesNotContain("当前履约信用");
        verify(model).select(contains("我想买护眼灯"),argThat(f->!f.toString().contains("goodsId")&&!f.toString().contains("sellerId")
            &&!f.toString().contains("seller-account")&&!f.toString().contains("/uploads/lamp.png")),anyList(),anySet());
    }
    @Test void priceReferenceUsesCompletedComparableTradesOnlyWhenEnoughSamplesExist(){
        visibleProduct();when(risk.preview(28L,1L)).thenReturn(Map.of("support",Map.of("historicalPriceSamples",4,"historicalMedianPrice",85d,"priceWindowDays",90)));
        assertThat(service().ask(1L,"这个价格贵吗",28L,null,null).get("answer").toString()).contains("4 笔已完成交易","85.00","仅作参考");
    }
    @Test void meetupNextStepDependsOnWhoHasAlreadyConfirmedAndPendingCancellation(){
        var meetup=new MeetupReservation();meetup.setId(9L);meetup.setBuyerId(1L);meetup.setSellerId(2L);meetup.setStatus("PARTIALLY_CONFIRMED");meetup.setBuyerConfirmed(true);
        when(meetups.findById(9L)).thenReturn(Optional.of(meetup));
        when(credit.score(anyLong())).thenReturn(BayesianCredit.calculate(List.of(),clock.now(),60,3));
        assertThat(service().ask(1L,"下一步怎么做",null,null,9L).get("answer").toString()).contains("你已确认交付","等待对方");
        assertThat(service().ask(2L,"下一步怎么做",null,null,9L).get("answer").toString()).contains("对方已确认","完成你的确认");
        meetup.setStatus("AWAITING_MEETUP");meetup.setCancelRequesterId(1L);
        assertThat(service().ask(2L,"下一步怎么做",null,null,9L).get("answer").toString()).contains("对方申请取消");
    }
    @Test void onlineContextNeverSendsRecipientDataAndGuidanceRespectsPaymentState(){
        Order order=Order.builder().buyerId(1L).sellerId(2L).orderNo("private-order-7").status(com.campus.marketplace.common.enums.OrderStatus.PENDING_PAYMENT)
            .receiverName("收件人姓名").receiverPhone("13800138000").receiverAddress("本人的详细地址").buyerNote("私人备注").build();
        when(orders.findByOrderNo("private-order-7")).thenReturn(Optional.of(order));
        when(credit.score(anyLong())).thenReturn(BayesianCredit.calculate(List.of(),clock.now(),60,3));
        var seller=service().ask(2L,"下一步发货吗",null,"private-order-7",null);
        assertThat(seller.get("answer").toString()).contains("等待买家付款","先不要发货");
        assertThat(seller.get("facts").toString()).doesNotContain("private-order-7","收件人姓名","13800138000","本人的详细地址","私人备注");
        assertThat(seller.get("actions").toString()).contains("/pages/orders/detail?orderNo=private-order-7");
        assertThat(((Map<?,?>)seller.get("facts")).get("creditSubject")).isEqualTo("VIEWER");
    }
    @Test void productContextCannotReadOtherCampusGoodsOrPrivateTrades(){
        doThrow(new BusinessException(com.campus.marketplace.common.exception.ErrorCode.FORBIDDEN)).when(features).visibleGoods(28L,1L);
        assertThatThrownBy(()->service().context(1L,28L,null,null)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->service().context(1L,28L,"other",null)).isInstanceOf(BusinessException.class);
        verifyNoInteractions(credit,risk,goods,users,reviews,model);
    }
    @Test void publicDescriptionIsBoundedRedactedAndNeverInventsMissingSpecification(){
        Goods item=visibleProduct();item.setDescription("微信号：private-contact；详细地址：本人的私人住址；"+"真实商品说明".repeat(250));
        var response=service().context(1L,28L,null,null);Map<?,?> facts=(Map<?,?>)response.get("facts");
        String description=((Map<?,?>)facts.get("goods")).get("description").toString();
        assertThat(description.length()).isLessThanOrEqualTo(901);assertThat(description).doesNotContain("private-contact","私人住址");
        item.setDescription(null);
        assertThat(service().ask(1L,"配件保修有吗",28L,null,null).get("answer").toString()).contains("未填写详细描述","需进一步沟通");
    }
    @Test void knowledgeUsesCurrentNavigationAndPublicCommerceRules(){
        assertThat(knowledge.all().toString()).doesNotContain("底栏“发布”","先进入待审核","获批后才公开","已审核的在售").contains("直接上架","社区动态的审核规则独立","集市右上角","SELLER-REPUTATION","PRICE-REFERENCE","TRADE-WORKFLOW");
    }
    @Test void shortFollowUpKeepsUserTopicButExplicitNewQuestionChangesIt(){
        visibleProduct();
        String followUp=service().ask(1L,"还有呢",28L,null,null,List.of("卖家信誉怎么样")).get("answer").toString();
        String newQuestion=service().ask(1L,"这个价格贵吗",28L,null,null,List.of("卖家信誉怎么样")).get("answer").toString();
        assertThat(followUp).contains("卖家当前履约信用","暂无已公开").doesNotContain("卖家描述");
        assertThat(newQuestion).contains("参考价","98.00").doesNotContain("卖家当前履约信用");
    }
    @Test void supplementaryInsightsDoNotRepeatEvidenceAlreadyInAnswer(){
        visibleProduct();var answer=service().ask(1L,"介绍一下商品",28L,null,null);
        assertThat(answer.get("answer").toString()).contains("小米台灯 1S");
        List<Map<String,String>> insights=(List<Map<String,String>>)answer.get("insights");
        assertThat(insights).extracting(i->i.get("id")).doesNotContain("GOODS_FACTS").contains("SELLER_CREDIT");
    }
    @Test void publishedSemanticEvidenceIsIncludedInRuleGuidanceWithTraceableSource(){
        when(credit.score(1L)).thenReturn(BayesianCredit.calculate(List.of(),clock.now(),60,3));
        var hit=new KnowledgeRetrievalService.Hit(12L,"v1",0,"平台交易指引","当面验货后，双方分别在预约详情确认交付。","/pages/knowledge/detail?id=12",null,0.88);
        when(vectorKnowledge.retrieve(anyString(),anyInt())).thenReturn(new KnowledgeRetrievalService.SearchResult("QDRANT","READY",true,"已检索",List.of(hit),9));
        var result=service().askGuidance(1L,"见面以后怎样确认",null,null,null);
        assertThat(result.get("answer").toString()).contains("平台交易指引","双方分别");
        assertThat((List<PlatformKnowledge.Rule>)result.get("citations")).extracting(PlatformKnowledge.Rule::path).contains("/pages/knowledge/detail?id=12");
        assertThat(((Map<?,?>)result.get("retrieval")).get("vectorUsed")).isEqualTo(true);
        verify(model,never()).select(anyString(),anyMap(),anyList(),anySet());
    }
    @Test void documentDisabledDuringModelCallIsNotReturnedOrExposedInFacts(){
        when(credit.score(1L)).thenReturn(BayesianCredit.calculate(List.of(),clock.now(),60,3));
        var hit=new KnowledgeRetrievalService.Hit(12L,"v1",0,"旧资料","不再公开的知识片段","/pages/knowledge/detail?id=12",null,0.88);
        when(vectorKnowledge.retrieve(anyString(),anyInt())).thenReturn(new KnowledgeRetrievalService.SearchResult("QDRANT","READY",true,"已检索",List.of(hit),9));
        when(vectorKnowledge.revalidate(any())).thenReturn(new KnowledgeRetrievalService.SearchResult("QDRANT","NO_MATCH",true,"资料已停用",List.of(),9));
        when(model.select(anyString(),anyMap(),anyList(),anySet())).thenReturn(Optional.of(new GroundedModelClient.Selection(List.of("KB-12-v1-0"),List.of("HUMAN_REVIEW"),List.of("KB-12-v1-0"))));
        var result=service().ask(1L,"知识资料",null,null,null);
        assertThat(result.toString()).doesNotContain("不再公开的知识片段","KB-12-v1-0");
        assertThat((List<?>)result.get("citations")).isNotEmpty();
    }
    @Test void unauthorizedTradeNeverTriggersKnowledgeRetrieval(){
        var order=Order.builder().buyerId(2L).sellerId(3L).build();when(orders.findByOrderNo("private")).thenReturn(Optional.of(order));
        assertThatThrownBy(()->service().ask(1L,"知识库查订单",null,"private",null)).isInstanceOf(BusinessException.class);
        verify(vectorKnowledge,never()).retrieve(anyString(),anyInt());
    }

}
