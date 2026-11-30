package com.campus.marketplace.service.algorithm;

import com.campus.marketplace.common.dto.ReviewStatisticsDTO;
import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.enums.UserStatus;
import com.campus.marketplace.common.exception.*;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.GoodsPublicReviewService;
import com.campus.marketplace.service.meetup.CreditPolicy;
import com.campus.marketplace.service.knowledge.KnowledgeRetrievalService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.*;

/** 商品、公开信誉和本人交易事实的只读顾问；所有执行操作仍由对应业务页面鉴权。 */
@Service
@RequiredArgsConstructor
public class TradingAssistantService {
    private final BayesianCreditService credit;
    private final TransactionRiskService risk;
    private final RiskFeatureService features;
    private final OrderRepository orders;
    private final MeetupReservationRepository meetups;
    private final CreditEventRepository events;
    private final PlatformKnowledge knowledge;
    private final GroundedModelClient model;
    private final CreditPolicy clock;
    private final com.campus.marketplace.service.meetup.CreditSettlementService settlements;
    private final com.campus.marketplace.service.meetup.TradeCompletionGuard guard;
    private final GoodsRepository goods;
    private final UserRepository users;
    private final GoodsPublicReviewService reviews;
    private final KnowledgeRetrievalService vectorKnowledge;

    private static final Map<String,String> ADVICE=Map.ofEntries(
        Map.entry("PUBLISH_GUIDE","从集市右上角“发布”填写商品信息与真实图片后提交，商品直接上架，可在“我的 → 我的发布”管理。平台巡查发现违规可下架商品，并对发布者警告或封禁，处理结果通过系统通知查看。"),
        Map.entry("SEARCH_GUIDE","点击集市搜索框进入搜索页，输入品类或明确型号；没有结果时检查分类、校区、标签和价格筛选后重试。"),
        Map.entry("PAYMENT_GUIDE","先查看订单页实时支付可用状态，付款结果以服务端核验为准；沙箱测试须使用沙箱买家环境。"),
        Map.entry("CHAT_GUIDE","从商品详情“聊一聊”核对成色、配件与交付约定，保留平台内沟通证据，不向助手发送敏感认证信息。"),
        Map.entry("VERIFY_ITEM","商品描述属于卖家声明；配件、瑕疵或保修未写明时先问卖家，收到实物并核验后再确认交付。"),
        Map.entry("CHECK_EVIDENCE","同时看有效证据量、公开评价和命中原因。证据不足不等于失信，风险预警不等于违规，也不是安全保证。"),
        Map.entry("PRICE_REFERENCE","同类、同成色的已完成交易价格仅作参考；样本不足时不估造市场价，也不据挂牌价保证性价比。"),
        Map.entry("WAIT_OBSERVATION","履约正证据须等待七天观察期结束且无未决事项；星级不会直接改变信用分。"),
        Map.entry("TRADE_NEXT_STEP","按当前交易状态进入详情处理，页面会再次核验你的身份和可用操作；助手不会代你付款、确认收货或接受预约。"),
        Map.entry("AFTERSALES","需要售后时进入本人订单或预约详情，使用纠纷、退款或申诉入口提交真实证据。"),
        Map.entry("HUMAN_REVIEW","需要确认责任或处理异常时申请平台人工复核；助手不能替代裁决或执行扣分、退款。")
    );

    /** 页面初始化只取当前授权数据，不触发外部 AI，也不建立风险记录或变更交易。 */
    public Map<String,Object> context(Long viewer,Long goodsId,String orderNo,Long reservationId){
        return prepare(viewer,authorizedContext(viewer,goodsId,orderNo,reservationId));
    }

    public Map<String,Object> ask(Long viewer,String question,Long goodsId,String orderNo,Long reservationId){
        return ask(viewer,question,goodsId,orderNo,reservationId,List.of());
    }

    public Map<String,Object> ask(Long viewer,String question,Long goodsId,String orderNo,Long reservationId,List<String> previousQuestions){
        return answer(viewer,question,goodsId,orderNo,reservationId,previousQuestions,true);
    }

    /** 客服等待人工期间的规则答复；关闭客服 AI 时绝不调用外部模型。 */
    public Map<String,Object> askGuidance(Long viewer,String question,Long goodsId,String orderNo,Long reservationId){
        return answer(viewer,question,goodsId,orderNo,reservationId,List.of(),false);
    }

    @SuppressWarnings("unchecked")
    private Map<String,Object> answer(Long viewer,String question,Long goodsId,String orderNo,Long reservationId,List<String> previousQuestions,boolean useModel){
        // 鉴权在事实查询和外部模型调用之前；对话历史不能切换商品或绕过订单参与者校验。
        Map<String,Object> context=context(viewer,goodsId,orderNo,reservationId);
        Map<String,Object> facts=(Map<String,Object>)context.get("facts");
        Map<String,String> evidence=(Map<String,String>)facts.get("evidence");
        String intentQuestion=followUpIntent(question,previousQuestions);
        List<PlatformKnowledge.Rule> platformRules=knowledge.retrieve(intentQuestion,4);
        if(platformRules.isEmpty())platformRules=knowledge.retrieve("商品 信誉 交易流程",4);
        // 文档只补充知识，当前订单、商品与信用事实仍优先来自已鉴权的业务查询。
        List<String> businessFacts=preferredFacts(intentQuestion,evidence);
        var retrieval=vectorKnowledge.retrieve(intentQuestion.substring(0,Math.min(600,intentQuestion.length())),3);
        for(var hit:retrieval.hits())evidence.put(knowledgeId(hit),knowledgeExcerpt(hit));
        List<PlatformKnowledge.Rule> retrieved=new ArrayList<>(platformRules);
        retrieval.hits().forEach(hit->retrieved.add(knowledgeRule(hit)));
        Optional<GroundedModelClient.Selection> selection=useModel?model.select(
            GroundedModelClient.conversationQuestion(question,previousQuestions),facts,retrieved,ADVICE.keySet()):Optional.empty();
        // 模型可能耗时数秒，返回时再次确认资料仍已发布，禁止引用期间被停用的片段。
        retrieval=vectorKnowledge.revalidate(retrieval);
        Set<String> currentKnowledge=new HashSet<>();
        retrieval.hits().forEach(hit->currentKnowledge.add(knowledgeId(hit)));
        evidence.keySet().removeIf(id->id.startsWith("KB-")&&!currentKnowledge.contains(id));
        retrieved.removeIf(rule->rule.id().startsWith("KB-")&&!currentKnowledge.contains(rule.id()));
        List<String> selected=selection.map(GroundedModelClient.Selection::factIds).orElse(List.of());
        LinkedHashSet<String> chosenFacts=new LinkedHashSet<>();
        selected.stream().filter(id->!id.startsWith("KB-")).filter(evidence::containsKey).forEach(chosenFacts::add);
        if(chosenFacts.isEmpty())chosenFacts.addAll(businessFacts);
        List<String> factIds=chosenFacts.stream().filter(evidence::containsKey).limit(4).toList();
        Set<String> answeredFacts=new LinkedHashSet<>(factIds);
        List<String> paragraphs=new ArrayList<>();
        factIds.forEach(id->paragraphs.add(evidence.get(id)));
        if(facts.containsKey("trade")&&!factIds.contains("CREDIT_SETTLEMENT")){
            paragraphs.add(evidence.get("CREDIT_SETTLEMENT"));answeredFacts.add("CREDIT_SETTLEMENT");
        }
        List<String> knowledgeFacts=selection.isPresent()?selected.stream().filter(currentKnowledge::contains).distinct().limit(2).toList():
            retrieval.hits().stream().limit(2).map(TradingAssistantService::knowledgeId).toList();
        knowledgeFacts.forEach(id->paragraphs.add(evidence.get(id)));
        if(paragraphs.isEmpty()){
            boolean productQuestion=contains(question,"这件","这个商品","卖家","商家","成色","价格","配件");
            paragraphs.add(productQuestion?"还没有关联具体商品。请从商品详情进入交易助手，我会读取该商品和卖家的公开记录后分析。":
                "以下按平台当前规则说明："+retrieved.getFirst().text());
        }
        List<String> advice=selection.map(GroundedModelClient.Selection::adviceIds)
            .filter(ids->!ids.isEmpty()).orElseGet(()->fixedAdvice(intentQuestion,facts));
        Set<String> cited=selection.map(s->new HashSet<>(s.citations()))
            .orElseGet(()->new HashSet<>(knowledge.retrieve(intentQuestion,4).stream().map(PlatformKnowledge.Rule::id).toList()));
        if(cited.isEmpty())retrieved.forEach(r->cited.add(r.id()));
        cited.addAll(knowledgeFacts);
        Set<String> availableRules=new HashSet<>();retrieved.forEach(rule->availableRules.add(rule.id()));
        cited.retainAll(availableRules);
        if(cited.isEmpty())platformRules.forEach(rule->cited.add(rule.id()));
        BayesianCredit.Score score=(BayesianCredit.Score)facts.get("credit");
        Map<String,Object> result=new LinkedHashMap<>();
        result.put("mode",selection.isPresent()?"GROUNDED_MODEL":"FIXED_GUIDANCE");
        result.put("message",!useModel?"当前根据真实数据与平台规则提供指引，未调用外部模型":selection.isPresent()?"AI 根据当前商品、交易记录与平台规则选择建议，可逐项核对依据":
            model.configured()?"模型未返回可核对的依据，当前展示真实数据分析与平台指引":"尚未配置模型接口，当前展示真实数据分析与平台指引");
        result.put("providerStatus",model.availability());
        result.put("answer",String.join("\n\n",paragraphs));
        result.put("advice",advice.stream().filter(ADVICE::containsKey).distinct().limit(4).map(ADVICE::get).toList());
        result.put("facts",facts);result.put("context",context);
        result.put("insights",((List<Map<String,String>>)context.get("insights")).stream().filter(item->!answeredFacts.contains(item.get("id"))).toList());
        result.put("actions",context.get("actions"));
        List<String> sources=new ArrayList<>((List<String>)context.get("dataSources"));
        if(!knowledgeFacts.isEmpty())sources.add("已发布知识文档的原文片段（本地语义检索）");
        result.put("dataSources",sources);result.put("knowledgeVersion",knowledge.version());
        result.put("retrieval",Map.of("engine",retrieval.engine(),"status",retrieval.status(),"vectorUsed",retrieval.vectorUsed(),
            "message",retrieval.message(),"matchedCount",retrieval.hits().size(),"elapsedMs",retrieval.elapsedMs()));
        result.put("citations",retrieved.stream().filter(r->cited.contains(r.id())).toList());
        result.put("uncertainties",score.insufficientEvidence()?List.of("信用证据不足，无法保证交易可靠性") : List.of());
        return result;
    }

    private static String knowledgeId(KnowledgeRetrievalService.Hit hit){
        return "KB-"+hit.documentId()+"-"+hit.generation()+"-"+hit.chunkNo();
    }
    private static String knowledgeExcerpt(KnowledgeRetrievalService.Hit hit){
        return "资料《"+hit.title()+"》中的相关说明：\n"+hit.text();
    }
    private static PlatformKnowledge.Rule knowledgeRule(KnowledgeRetrievalService.Hit hit){
        String title=hit.title()+(hit.pageNumber()==null?"":" · 第 "+hit.pageNumber()+" 页")+" · 片段 "+(hit.chunkNo()+1);
        return new PlatformKnowledge.Rule(knowledgeId(hit),title,hit.text(),hit.path());
    }

    private Map<String,Object> prepare(Long viewer,AuthorizedContext authorized){
        Map<String,Object> result=new LinkedHashMap<>(),facts=new LinkedHashMap<>();
        Map<String,String> evidence=new LinkedHashMap<>();
        List<Map<String,String>> insights=new ArrayList<>(),actions=new ArrayList<>();
        List<String> sources=new ArrayList<>();
        Long subject=viewer;Goods product=authorized.goods();String kind="GENERAL";
        if(authorized.order()!=null){
            kind="ONLINE";Order o=authorized.order();boolean buyer=Objects.equals(viewer,o.getBuyerId());
            if(o.getGoodsId()!=null)product=goods.findById(o.getGoodsId()).orElse(null);
            boolean blocked=guard.onlineBlocked(o);
            Map<String,Object> trade=new LinkedHashMap<>();
            trade.put("type",kind);trade.put("status",o.getStatus().name());trade.put("role",buyer?"BUYER":"SELLER");
            trade.put("completedAt",o.getCompletedAt());trade.put("amount",o.getActualAmount());trade.put("blocked",blocked);
            trade.put("deliveryMethod",o.getDeliveryMethod()==null?null:o.getDeliveryMethod().name());
            copySettlement(trade,settlements.describe(kind,o.getId(),o.getCompletedAt(),blocked));
            String next=onlineStep(o,buyer,blocked);trade.put("nextStep",next);facts.put("trade",trade);
            addInsight(insights,evidence,"TRADE_STAGE","这笔订单下一步",next,blocked?"warning":"neutral");
            addInsight(insights,evidence,"CREDIT_SETTLEMENT","信用结算进度",settlementText(trade),"neutral");
            actions.add(action("查看订单详情","/pages/orders/detail?orderNo="+encode(o.getOrderNo())));
            sources.add("本人线上订单状态及信用结算计划");
        }else if(authorized.reservation()!=null){
            kind="MEETUP";MeetupReservation m=authorized.reservation();boolean buyer=Objects.equals(viewer,m.getBuyerId());
            if(m.getGoodsId()!=null)product=goods.findById(m.getGoodsId()).orElse(null);
            boolean blocked=guard.meetupBlocked(m.getId());
            Map<String,Object> trade=new LinkedHashMap<>();
            trade.put("type",kind);trade.put("status",m.getStatus());trade.put("role",buyer?"BUYER":"SELLER");
            trade.put("buyerConfirmed",m.isBuyerConfirmed());trade.put("sellerConfirmed",m.isSellerConfirmed());
            trade.put("completedAt",m.getCompletedAt());trade.put("amount",m.getPrice());trade.put("blocked",blocked);
            copySettlement(trade,settlements.describe(kind,m.getId(),m.getCompletedAt(),blocked));
            String next=meetupStep(m,viewer,blocked);trade.put("nextStep",next);facts.put("trade",trade);
            addInsight(insights,evidence,"TRADE_STAGE","这笔预约下一步",next,blocked?"warning":"neutral");
            addInsight(insights,evidence,"CREDIT_SETTLEMENT","信用结算进度",settlementText(trade),"neutral");
            actions.add(action("查看预约详情","/pages/reservations/detail?id="+m.getId()));
            sources.add("本人预约状态、双方确认记录及信用结算计划");
            if(product==null&&m.getTitle()!=null){
                Map<String,Object> snapshot=new LinkedHashMap<>();snapshot.put("title",safeText(m.getTitle(),100));
                snapshot.put("price",m.getPrice());snapshot.put("status",m.getStatus());snapshot.put("source","RESERVATION_SNAPSHOT");
                result.put("product",snapshot);facts.put("goods",new LinkedHashMap<>(snapshot));
                addInsight(insights,evidence,"GOODS_FACTS","预约商品快照","预约时的商品为“"+snapshot.get("title")+"”，约定金额 ¥"+money(m.getPrice())+"。当前商品详情不可用，成色、配件和描述不能据此补全。","neutral");
            }
        }else if(product!=null){
            kind="GOODS";subject=product.getSellerId();
            Map<String,Object> riskFacts=publicRisk(risk.preview(product.getId(),viewer));facts.put("risk",riskFacts);
            Map<String,Object> support=map(riskFacts.get("support"));
            addInsight(insights,evidence,"TRADE_RISK","交易风险核验",riskText(riskFacts),
                Set.of("HIGH","MEDIUM").contains(String.valueOf(riskFacts.get("riskLevel")))?"warning":"neutral");
            addInsight(insights,evidence,"PRICE_REFERENCE","同类成交参考",priceText(support),"neutral");
            if(support.get("created30d") instanceof Number){
                String activity=String.format(Locale.ROOT,"卖家作为交易参与方的近 30 天记录：创建 %s 笔、取消 %s 笔、完成 %s 笔；已认定责任违约 %s 笔。取消不直接等于违约，不能据此推断责任。",
                    count(support.get("created30d")),count(support.get("cancelled30d")),count(support.get("completed30d")),count(support.get("responsibleBreaches30d")));
                addInsight(insights,evidence,"SELLER_ACTIVITY","近期交易证据",activity,"neutral");
            }
            ReviewStatisticsDTO stats=reviews.sellerStatistics(subject);
            if(stats!=null){
                Map<String,Object> reviewFacts=new LinkedHashMap<>();reviewFacts.put("totalCount",stats.getTotalCount());
                reviewFacts.put("positiveCount",stats.getPositiveCount());reviewFacts.put("negativeCount",stats.getNegativeCount());
                reviewFacts.put("avgRating",stats.getAvgRating());reviewFacts.put("positiveRate",stats.getPositiveRate());
                facts.put("sellerReviews",reviewFacts);
                String reviewText=stats.getTotalCount()==null||stats.getTotalCount()==0?"卖家暂无已公开的收获评价；没有评价不代表差评，星级与履约信用分别计算。":
                    String.format(Locale.ROOT,"卖家共收到 %d 条已公开评价，均分 %s / 5，好评 %s 条、差评 %s 条。含线上和线下交易收到的评价，星级与信用分分别计算。",
                        stats.getTotalCount(),decimal(stats.getAvgRating()),count(stats.getPositiveCount()),count(stats.getNegativeCount()));
                addInsight(insights,evidence,"SELLER_REVIEWS","公开评价",reviewText,"neutral");
                sources.add("已按双盲期及撤销规则公开的线上、线下评价统计");
            }
            users.findById(subject).ifPresent(seller->{
                boolean deleted=seller.getDeletedAt()!=null||seller.getStatus()==UserStatus.DELETED;
                Map<String,Object> profile=new LinkedHashMap<>();profile.put("id",seller.getId());
                profile.put("displayName",deleted?"已注销用户":safeText(nonBlank(seller.getNickname())?seller.getNickname():seller.getUsername(),60));
                profile.put("avatar",deleted?null:seller.getAvatar());result.put("seller",profile);
            });
            actions.add(action("查看商品详情","/pages/goods/detail?id="+product.getId()));
            if(!Objects.equals(viewer,subject))actions.add(action("聊一聊","/pages/chat/index?userId="+subject+"&goodsId="+product.getId()));
            else actions.add(action("管理我的发布","/pages/mine/publications"));
            sources.add("当前可访问商品的真实成交统计与风险核验");
        }
        if(product!=null){
            Map<String,Object> productFacts=productFacts(product);facts.put("goods",productFacts);
            Map<String,Object> card=new LinkedHashMap<>(productFacts);card.put("id",product.getId());
            card.put("image",product.getImages()!=null&&product.getImages().length>0?product.getImages()[0]:null);result.put("product",card);
            String summary="“"+productFacts.get("title")+"”标价 ¥"+money(product.getPrice())+"，成色："+productFacts.get("condition")+"，交付方式："+productFacts.get("deliveryMethod")+"。";
            String description=String.valueOf(productFacts.get("description"));
            summary+=description.isBlank()?"卖家未填写详细描述，配件、瑕疵和保修情况需进一步沟通。":"卖家描述："+description+"。未提及的配件、瑕疵、真伪或保修不能据此补全或保证。";
            addInsight(insights,evidence,"GOODS_FACTS","商品信息",summary,"neutral");sources.add("商品当前信息（卖家声明，尚需验货）");
        }
        BayesianCredit.Score score=credit.score(subject);facts.put("credit",score);facts.put("creditSubject","GOODS".equals(kind)?"SELLER":"VIEWER");
        String scoreText=String.format(Locale.ROOT,"%s当前履约信用 %.2f / 100，衰减证据量 %.2f（正证据 %.2f、负证据 %.2f），有效记录正向 %d 笔、负向 %d 笔。%s",
            "GOODS".equals(kind)?"卖家":"你的",score.score(),score.evidenceAmount(),score.positiveEvidence(),score.negativeEvidence(),score.positiveRecords(),score.negativeRecords(),
            score.insufficientEvidence()?"证据不足；无证据时的 50 分是初始状态，不能视为差评，也不能保证可靠。":"请结合商品、公开评价与本次交付核验，分数不是安全保证。");
        addInsight(insights,evidence,"GOODS".equals(kind)?"SELLER_CREDIT":"VIEWER_CREDIT","GOODS".equals(kind)?"卖家履约信誉":"你的履约信用",scoreText,score.insufficientEvidence()?"warning":"neutral");
        sources.add("有效履约证据、责任裁决及贝叶斯时间衰减算法");
        if(Objects.equals(subject,viewer)){
            facts.put("myCreditChanges",events.findByUserIdOrderByIdAsc(viewer).stream().filter(e->!e.isReversed())
                .sorted(Comparator.comparing(CreditEvent::getId).reversed()).limit(5)
                .map(e->Map.of("type",e.getEventType(),"at",e.getCreatedAt(),"reversed",e.isReversed())).toList());
        }
        if("GENERAL".equals(kind)){
            actions.add(action("搜索商品","/pages/search/index"));actions.add(action("我的发布","/pages/mine/publications"));
            actions.add(action("查看我的信用","/pages/credit/index"));
        }
        facts.put("evidence",evidence);facts.put("asOf",clock.now());
        result.put("kind",kind);result.put("facts",facts);result.put("insights",insights);result.put("actions",actions);
        result.put("dataSources",sources);result.put("asOf",facts.get("asOf"));return result;
    }

    private static Map<String,Object> productFacts(Goods g){
        Map<String,Object> result=new LinkedHashMap<>();result.put("title",safeText(g.getTitle(),100));
        result.put("description",safeText(g.getDescription(),900));result.put("price",g.getPrice());result.put("originalPrice",g.getOriginalPrice());
        result.put("condition",condition(g.getCondition()));result.put("deliveryMethod",delivery(g.getDeliveryMethod()));
        result.put("status",g.getStatus()==null?null:g.getStatus().name());result.put("source","SELLER_DECLARED_UNVERIFIED");return result;
    }
    /** 明确字段白名单，风险上下文永不携带商品、卖家或案件标识。 */
    private static Map<String,Object> publicRisk(Map<String,Object> original){
        Map<String,Object> result=pick(original,"observedAt","mode","riskLevel","riskScore","ruleScore","anomalyScore","lambda","threshold","ruleHits","missingFeatures","insufficientEvidence","calibration","featureDeviations","deviationNote","notice");
        result.put("support",pick(map(original==null?null:original.get("support")),"featureWindowEndedAt","created30d","cancelled30d","closed30d","responsibleBreaches30d","completed30d","historicalPriceSamples","historicalMedianPrice","priceWindowDays","cancelDefinition"));
        result.put("features",pick(map(original==null?null:original.get("features")),"cancelRate30d","breachRate30d","counterpartyConcentration30d","orders24h","priceDeviation","creditProbability","creditEvidence"));
        return result;
    }
    private static Map<String,Object> pick(Map<String,?> from,String... keys){
        Map<String,Object> result=new LinkedHashMap<>();if(from!=null)for(String key:keys)if(from.containsKey(key))result.put(key,from.get(key));return result;
    }
    @SuppressWarnings("unchecked") private static Map<String,Object> map(Object value){return value instanceof Map<?,?>?(Map<String,Object>)value:Map.of();}
    private static void copySettlement(Map<String,Object> trade,Map<String,Object> state){trade.putAll(pick(state,"creditEligibleAt","creditStatus"));}
    private static void addInsight(List<Map<String,String>> insights,Map<String,String> evidence,String id,String title,String text,String tone){
        evidence.put(id,text);insights.add(Map.of("id",id,"title",title,"text",text,"tone",tone));
    }
    private static Map<String,String> action(String label,String path){return Map.of("label",label,"path",path);}
    private static String safeText(String value,int limit){
        String text=GroundedModelClient.redact(value==null?"":value)
            .replaceAll("(?i)https?://\\S+","[链接已隐藏]")
            .replaceAll("(?:联系地址|详细地址|收货地址|微信号|支付宝账号|银行卡号|身份证号|经纬度)\\s*[:：=]\\s*[^，,。；;\\n]+","[个人信息已隐藏]")
            .replaceAll("[\\p{Cntrl}&&[^\\n\\t]]","").trim();
        return text.length()>limit?text.substring(0,limit)+"…":text;
    }
    private static String condition(String code){return switch(String.valueOf(code)){
        case "BRAND_NEW"->"全新";case "LIKE_NEW"->"几乎全新";case "LIGHTLY_USED"->"轻微使用痕迹";
        case "WELL_USED"->"明显使用痕迹";case "HEAVILY_USED"->"较多使用痕迹";default->"卖家未标注";};}
    private static String delivery(String code){
        if(code==null||code.isBlank())return "卖家未标注";
        Set<String> values=new HashSet<>(Arrays.asList(code.split("[,，|]")));List<String> result=new ArrayList<>();
        if(values.contains("MEET")||values.contains("FACE_TO_FACE"))result.add("当面交易");
        if(values.contains("MAIL")||values.contains("EXPRESS"))result.add("快递寄送");
        return result.isEmpty()?"请在商品详情核对":String.join(" / ",result);
    }
    private static String onlineStep(Order o,boolean buyer,boolean blocked){
        String prefix="这笔订单"+o.getStatus().getDescription()+"，你是"+(buyer?"买家":"卖家")+"。";
        if(blocked)return prefix+"存在未决售后、争议或申诉，先进入订单详情处理；不能据此认定已满足信用结算条件。";
        return prefix+switch(o.getStatus()){
            case PENDING_PAYMENT->buyer?"核对商品与交付信息，在订单详情使用可用支付渠道付款；结果以服务端核验为准。":"等待买家付款，先不要发货。";
            case PAID->buyer?"等待卖家交付；收到并验货前不要确认收货。":"在订单详情按约定交付并登记实际发货或交付信息。";
            case SHIPPED,DELIVERED->buyer?"查看交付进度，实际收到并验货无误后确认收货；有问题先申请售后。":"等待买家实际验货并确认收货，可在平台消息中沟通。";
            case COMPLETED,REVIEWED->"可在订单详情查看评价记录；是否还能评价以详情页可用入口为准，履约信用按观察期和结算状态更新。";
            case REFUNDING->"退款处理中，请到订单详情查看处理进度并按要求补充证据。";
            case REFUNDED->"已退款，进入详情核对退款结果与处理记录。";
            case CANCELLED->"订单已结束，查看取消记录；需要交易时重新核对商品可售状态。";
        };
    }
    private static String meetupStep(MeetupReservation m,Long viewer,boolean blocked){
        boolean buyer=Objects.equals(viewer,m.getBuyerId());String prefix="你是这笔预约的"+(buyer?"买家":"卖家")+"。";
        if(blocked)return prefix+"当前有未决争议或申诉，即使双方已确认也要先处理案件；请进入预约详情查看进度。";
        if(m.getCancelRequesterId()!=null&&"AWAITING_MEETUP".equals(m.getStatus()))
            return prefix+(Objects.equals(viewer,m.getCancelRequesterId())?"取消申请已发出，等待对方处理。":"对方申请取消，请进入预约详情查看并回复申请。");
        return prefix+switch(String.valueOf(m.getStatus())){
            case "PENDING_SELLER"->buyer?"预约等待卖家接受，先通过平台消息核对时间和商品情况。":"买家已发起预约，请进入预约详情核对约定后接受或拒绝。";
            case "AWAITING_MEETUP"->"已约好见面。按约定当面验货、线下结算后，买卖双方分别确认交付。";
            case "PARTIALLY_CONFIRMED"->(buyer?m.isBuyerConfirmed():m.isSellerConfirmed())?"你已确认交付，等待对方确认；单方确认不代表交易完成。":"对方已确认，请先核对实物和交付，再在预约详情完成你的确认。";
            case "COMPLETED"->"双方已完成交付确认；到预约详情查看或提交评价，可用入口取决于评价期限和是否已评。";
            case "CANCELLED"->"预约已取消，可查看处理记录，后续交易需重新预约。";
            case "REJECTED"->"预约已被拒绝，可先与卖家沟通再决定是否重新预约。";
            case "EXPIRED"->"预约已过期，不应按旧预约继续确认；重新与卖家约定。";
            default->"当前状态需在预约详情核对，助手不会代替你确认交付。";
        };
    }
    private static String settlementText(Map<String,Object> trade){
        String state=String.valueOf(trade.get("creditStatus"));String text="本笔交易："+creditState(state)+"。";
        if(trade.get("creditEligibleAt")!=null)text+="观察期截止时间："+trade.get("creditEligibleAt").toString().replace('T',' ')+"。";
        if("BLOCKED".equals(state))text+="仍有未决争议、申诉或退款，请从交易详情查看并处理。";
        return text;
    }
    private static String riskText(Map<String,Object> risk){
        String level=switch(String.valueOf(risk.get("riskLevel"))){case "HIGH"->"较高，需要重点核验";case "MEDIUM"->"存在需核验信号";case "LOW"->"当前信号较低";case "INSUFFICIENT_DATA"->"数据不足";default->"暂未返回";};
        String detail="";
        if(risk.get("ruleHits") instanceof List<?> hits&&!hits.isEmpty()){
            List<String> reasons=hits.stream().filter(RiskRules.Hit.class::isInstance).map(RiskRules.Hit.class::cast)
                .limit(3).map(hit->hit.reason()+"（实际值 "+decimal(hit.value())+"）").toList();
            if(!reasons.isEmpty())detail="实际核验信号："+String.join("；",reasons)+"。";
        }
        return "交易风险状态："+level+"。"+detail+("RULE_ONLY".equals(risk.get("mode"))?"当前使用规则核验，训练样本不足时不生成模型结论。":"")+"预警不直接扣分、不代表违规，也不保证交易安全。";
    }
    private static String priceText(Map<String,Object> support){
        Object n=support.get("historicalPriceSamples"),median=support.get("historicalMedianPrice");
        if(n instanceof Number samples&&samples.intValue()>=3&&median instanceof Number)
            return "近 "+count(support.get("priceWindowDays"))+" 天同分类、同成色的 "+samples.intValue()+" 笔已完成交易，中位成交价 ¥"+money((Number)median)+"。商品配件和瑕疵可能不同，该价格仅作参考。";
        return "同分类、同成色的已完成交易样本"+(n instanceof Number?"为 "+count(n)+" 笔":"暂不可用")+"，不足以给出稳定参考价；不会将挂牌价当作市场成交价。";
    }
    private static List<String> preferredFacts(String question,Map<String,String> evidence){
        LinkedHashSet<String> selected=new LinkedHashSet<>();
        if(contains(question,"价格","贵","便宜","性价比","值不值"))Collections.addAll(selected,"GOODS_FACTS","PRICE_REFERENCE");
        if(contains(question,"信誉","信用","卖家","商家","可靠","信任","50分","证据"))Collections.addAll(selected,"SELLER_CREDIT","SELLER_REVIEWS","SELLER_ACTIVITY","VIEWER_CREDIT","CREDIT_SETTLEMENT");
        if(contains(question,"风险","安全","骗","异常"))Collections.addAll(selected,"TRADE_RISK","SELLER_ACTIVITY","SELLER_CREDIT");
        if(contains(question,"下一步","流程","付款","支付","收货","确认","预约","完成","没变","结算","没计入","售后","退款","评价"))Collections.addAll(selected,"TRADE_STAGE","CREDIT_SETTLEMENT");
        if(contains(question,"商品","介绍","成色","配件","描述","保修","适合","配送","快递"))selected.add("GOODS_FACTS");
        List<String> matched=selected.stream().filter(evidence::containsKey).limit(4).toList();
        if(!matched.isEmpty())return matched;
        if(evidence.containsKey("TRADE_STAGE"))return List.of("TRADE_STAGE","CREDIT_SETTLEMENT");
        if(evidence.containsKey("GOODS_FACTS"))return List.of("GOODS_FACTS","SELLER_CREDIT");
        return contains(question,"信用","分数","证据","信誉")?List.of("VIEWER_CREDIT"):List.of();
    }
    /** 仅无新主题的短追问继承最近用户主题；不继承回答、商品标识或任何执行权限。 */
    private static String followUpIntent(String question,List<String> previousQuestions){
        if(question==null||previousQuestions==null||previousQuestions.isEmpty())return question;
        String shortQuestion=question.replaceAll("[\\p{P}\\s]","");
        if(shortQuestion.length()>16||!Set.of("还有呢","然后呢","具体呢","为什么呢","再说说","展开说说","详细一点","再详细一点","还有什么","还有吗","那怎么办","接下来呢","那然后呢").contains(shortQuestion))return question;
        for(int i=previousQuestions.size()-1;i>=Math.max(0,previousQuestions.size()-4);i--){
            String previous=previousQuestions.get(i);
            if(contains(previous,"价格","贵","便宜","性价比","信誉","信用","卖家","商家","风险","商品","成色","配件","下一步","流程","预约","确认","付款","支付","收货","退款","评价","发布","搜索"))
                return question+"，继续解释："+safeText(previous,600);
        }
        return question;
    }
    private static List<String> fixedAdvice(String question,Map<String,Object> facts){
        LinkedHashSet<String> chosen=new LinkedHashSet<>();
        if(contains(question,"发布","审核","上架"))chosen.add("PUBLISH_GUIDE");
        if(contains(question,"搜索","搜不到","筛选","找商品"))chosen.add("SEARCH_GUIDE");
        if(contains(question,"支付","付款"))chosen.add("PAYMENT_GUIDE");
        if(contains(question,"价格","贵","便宜","性价比"))chosen.add("PRICE_REFERENCE");
        if(contains(question,"信用","信誉","风险","卖家","商家"))chosen.add("CHECK_EVIDENCE");
        if(contains(question,"售后","退款","申诉","纠纷"))chosen.add("AFTERSALES");
        if(facts.containsKey("trade")){chosen.add("TRADE_NEXT_STEP");chosen.add("WAIT_OBSERVATION");}
        if(facts.containsKey("goods")){chosen.add("VERIFY_ITEM");chosen.add("CHAT_GUIDE");}
        if(chosen.isEmpty())chosen.add("CHECK_EVIDENCE");chosen.add("HUMAN_REVIEW");return chosen.stream().limit(4).toList();
    }
    private static boolean contains(String question,String... words){return question!=null&&Arrays.stream(words).anyMatch(question::contains);}
    private static boolean nonBlank(String text){return text!=null&&!text.isBlank();}
    private static String count(Object value){return value instanceof Number n?String.valueOf(n.longValue()):"未返回";}
    private static String decimal(Number value){return value==null?"未返回":String.format(Locale.ROOT,"%.2f",value.doubleValue());}
    private static String money(Number value){return decimal(value);}
    private static String encode(String value){return URLEncoder.encode(value==null?"":value,StandardCharsets.UTF_8);}
    private static String creditState(String state){return switch(state){
        case "OBSERVING"->"正履约证据仍在观察期或等待结算检查";
        case "BLOCKED"->"正履约证据暂缓结算";
        case "REWARDED"->"已登记正履约证据，当前分数按有效证据与时间衰减重算";
        case "MONTHLY_LIMIT"->"同一对手该成交自然月已有有效正证据，本笔不重复计入";
        case "REVOKED"->"本笔正履约证据已撤销";
        case "NOT_COMPLETED"->"尚未完成交易，观察期尚未开始";
        case "LEGACY"->"历史交易未排期，不能推定已生效";
        default->"信用结算状态暂不可用，请查看交易详情";
    };}
    /** 与客服复用同一权限边界，仅校验，不读取算法事实或调用模型。 */
    public void validateContext(Long viewer,Long goodsId,String orderNo,Long reservationId){authorizedContext(viewer,goodsId,orderNo,reservationId);}
    private record AuthorizedContext(Goods goods,Order order,MeetupReservation reservation) {}
    private AuthorizedContext authorizedContext(Long viewer,Long goodsId,String orderNo,Long reservationId){
        if(viewer==null||viewer<=0)throw new BusinessException(ErrorCode.UNAUTHORIZED);
        if((goodsId!=null?1:0)+(orderNo!=null&&!orderNo.isBlank()?1:0)+(reservationId!=null?1:0)>1)
            throw new BusinessException(ErrorCode.INVALID_PARAM,"一次咨询请选择商品、订单或预约中的一项");
        if(goodsId!=null&&goodsId<=0||reservationId!=null&&reservationId<=0)throw new BusinessException(ErrorCode.INVALID_PARAM);
        Order order=null;MeetupReservation reservation=null;Goods product=null;
        if(orderNo!=null&&!orderNo.isBlank()){
            order=orders.findByOrderNo(orderNo.trim()).orElseThrow(()->new BusinessException(ErrorCode.NOT_FOUND,"订单不存在"));
            requireParticipant(viewer,order.getBuyerId(),order.getSellerId());
        }
        if(reservationId!=null){
            reservation=meetups.findById(reservationId).orElseThrow(()->new BusinessException(ErrorCode.NOT_FOUND,"预约不存在"));
            requireParticipant(viewer,reservation.getBuyerId(),reservation.getSellerId());
        }
        if(goodsId!=null)product=features.visibleGoods(goodsId,viewer);
        return new AuthorizedContext(product,order,reservation);
    }
    private static void requireParticipant(Long id,Long buyer,Long seller){
        if(!Objects.equals(id,buyer)&&!Objects.equals(id,seller))throw new BusinessException(ErrorCode.FORBIDDEN,"只能读取本人参与的订单或预约");
    }
}
