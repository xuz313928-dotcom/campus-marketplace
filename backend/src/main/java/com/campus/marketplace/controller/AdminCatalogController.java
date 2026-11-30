package com.campus.marketplace.controller;

import com.campus.marketplace.common.dto.response.ApiResponse;
import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.enums.*;
import com.campus.marketplace.common.exception.*;
import com.campus.marketplace.common.utils.SecurityUtil;
import com.campus.marketplace.repository.*;
import com.campus.marketplace.service.AuditLogService;
import com.campus.marketplace.service.NotificationService;
import com.campus.marketplace.service.UserService;
import com.campus.marketplace.common.dto.request.BanUserRequest;
import com.campus.marketplace.common.security.PermissionCodes;
import org.springframework.security.access.AccessDeniedException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import java.util.*;

/** 运营查询只返回显式字段，包含已下架商品和两种交易评价。 */
@RestController
@RequestMapping("/admin/catalog")
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class AdminCatalogController {
    private final GoodsRepository goods;
    private final ReviewRepository reviews;
    private final MeetupReviewRepository meetupReviews;
    private final NotificationRepository notifications;
    private final PermissionRepository permissions;
    private final AuditLogService audit;
    private final ReportRepository reports;
    private final UserRepository users;
    private final UserService userService;
    private final NotificationService notice;
    private final MeetupReservationRepository reservations;
    private final OrderRepository orders;


    public record Decision(@NotBlank @Size(min=5,max=200) String reason, @NotBlank String status) {}
    public enum ViolationAction { WARN, BAN }
    public record GoodsViolation(
        @NotNull ViolationAction action,
        @NotBlank @Size(min=5,max=200) String reason,
        @Min(0) @Max(3650) Integer days
    ) {}

    private Pageable page(int page,int size){return PageRequest.of(Math.max(0,page),Math.max(1,Math.min(100,size)),Sort.by("id").descending());}
    private static <T> Specification<T> text(String keyword,String... fields){
        return (r,q,b)->{
            if(keyword==null||keyword.isBlank())return b.conjunction();
            String value="%"+keyword.trim().replace("!","!!").replace("%","!%").replace("_","!_")+"%";
            return b.or(Arrays.stream(fields).map(f->b.like(r.get(f),value,'!')).toArray(jakarta.persistence.criteria.Predicate[]::new));
        };
    }
    private static <T> Specification<T> equal(String key,Object value){
        return (r,q,b)->value==null?b.conjunction():b.equal(r.get(key),value);
    }
    private void record(String type,Long id,String reason,String before,String after){
        audit.logAction(SecurityUtil.getCurrentUserId(),SecurityUtil.getCurrentUsername(),AuditActionType.UPDATE,
            type,id,reason+"；状态："+before+" → "+after,"SUCCESS",null,null);
    }

    @GetMapping("/goods")
    @PreAuthorize("hasAuthority('system:goods:view')")
    public ApiResponse<?> goods(@RequestParam(required=false) String keyword,@RequestParam(required=false) GoodsStatus status,
            @RequestParam(required=false) Long categoryId,@RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="20") int size){
        Specification<Goods> spec=AdminCatalogController.<Goods>text(keyword,"title","description").and(equal("status",status)).and(equal("categoryId",categoryId));
        return ApiResponse.success(goods.findAll(spec,page(page,size)).map(this::goodsRow));
    }
    private Map<String,Object> goodsRow(Goods g){
        Map<String,Object> r=new LinkedHashMap<>();
        r.put("id",g.getId());r.put("title",g.getTitle());r.put("description",g.getDescription());r.put("price",g.getPrice());
        r.put("sellerId",g.getSellerId());r.put("categoryId",g.getCategoryId());r.put("campusId",g.getCampusId());
        r.put("status",g.getStatus());r.put("stock",g.getStock());r.put("images",g.getImages());r.put("createdAt",g.getCreatedAt());
        return r;
    }
    @PutMapping("/goods/{id}/status")
    @PreAuthorize("hasAuthority('system:goods:approve')")
    @Transactional
    @org.springframework.cache.annotation.CacheEvict(value="goods:detail", key="#id")
    public ApiResponse<?> goodsStatus(@PathVariable Long id,@Valid @RequestBody Decision decision){
        var g=goods.findByIdForUpdate(id).orElseThrow(()->new BusinessException(ErrorCode.GOODS_NOT_FOUND));
        var before=g.getStatus();
        requireUnoccupied(g);
        if("OFFLINE".equals(decision.status()) && (before==GoodsStatus.APPROVED||before==GoodsStatus.PENDING||before==GoodsStatus.REJECTED))
            g.setStatus(GoodsStatus.OFFLINE);
        else if("APPROVED".equals(decision.status()) && (before==GoodsStatus.OFFLINE||before==GoodsStatus.REJECTED||before==GoodsStatus.PENDING)) {
            User seller=users.findById(g.getSellerId()).orElseThrow(()->new BusinessException(ErrorCode.USER_NOT_FOUND));
            if(!seller.isActive()||seller.getDeletedAt()!=null)
                throw new BusinessException(ErrorCode.OPERATION_FAILED,"发布者账号状态不允许重新上架");
            g.setStatus(GoodsStatus.APPROVED);
        }
        else throw new BusinessException(ErrorCode.INVALID_PARAMETER,"当前状态不可执行此操作；已锁定或售出商品须从交易流程处理");
        goods.save(g);record("GOODS",id,decision.reason(),before.name(),g.getStatus().name());
        notice.sendNotification(g.getSellerId(),NotificationType.SYSTEM_ANNOUNCEMENT,
            g.getStatus()==GoodsStatus.OFFLINE?"商品下架通知":"商品已重新上架",
            "商品《"+g.getTitle()+"》"+(g.getStatus()==GoodsStatus.OFFLINE?"已下架":"已重新上架")+"。原因："+decision.reason(),
            id,"goods","/goods/"+id);
        return ApiResponse.success(goodsRow(g));
    }

    @PostMapping("/goods/{id}/violation")
    @PreAuthorize("hasAuthority('system:goods:approve')")
    @Transactional(rollbackFor=Exception.class)
    @org.springframework.cache.annotation.CacheEvict(value="goods:detail", key="#id")
    public ApiResponse<?> goodsViolation(@PathVariable Long id,@Valid @RequestBody GoodsViolation request){
        if(request.action()==ViolationAction.BAN&&!SecurityUtil.hasAuthority(PermissionCodes.SYSTEM_USER_BAN))
            throw new AccessDeniedException("没有账号封禁权限");
        if(request.action()==ViolationAction.BAN&&(request.days()==null||request.days()<0||request.days()>3650))
            throw new BusinessException(ErrorCode.INVALID_PARAMETER,"请填写0至3650天的封禁期限，0表示永久");
        Goods item=goods.findByIdForUpdate(id).orElseThrow(()->new BusinessException(ErrorCode.GOODS_NOT_FOUND));
        GoodsStatus before=item.getStatus();
        if(!Set.of(GoodsStatus.APPROVED,GoodsStatus.PENDING,GoodsStatus.REJECTED,GoodsStatus.OFFLINE).contains(before))
            throw new BusinessException(ErrorCode.OPERATION_FAILED,"交易锁定或已售商品请从交易纠纷处理，不能直接下架");
        requireUnoccupied(item);
        User seller=users.findById(item.getSellerId()).orElseThrow(()->new BusinessException(ErrorCode.USER_NOT_FOUND));
        if(Objects.equals(seller.getId(),SecurityUtil.getCurrentUserId()))
            throw new BusinessException(ErrorCode.OPERATION_FAILED,"不能通过违规处理处罚当前操作账号");
        if(request.action()==ViolationAction.BAN&&seller.getStatus()==UserStatus.BANNED)
            throw new BusinessException(ErrorCode.OPERATION_FAILED,"发布者已封禁，请到用户管理查看当前处罚");
        if(seller.getStatus()==UserStatus.DELETED)
            throw new BusinessException(ErrorCode.OPERATION_FAILED,"发布者账号已注销");
        String reason=request.reason().trim();
        String outcome="警告发布者";
        if(request.action()==ViolationAction.BAN){
            userService.banUser(new BanUserRequest(seller.getId(),"商品 #"+id+" 违规："+reason,request.days()));
            outcome=request.days()==0?"永久封禁发布者":"封禁发布者"+request.days()+"天";
        }
        item.setStatus(GoodsStatus.OFFLINE);goods.save(item);
        record("GOODS",id,outcome+" #"+seller.getId()+"；违规原因："+reason,before.name(),GoodsStatus.OFFLINE.name());
        notice.sendNotification(seller.getId(),
            request.action()==ViolationAction.BAN?NotificationType.USER_BANNED:NotificationType.SYSTEM_ANNOUNCEMENT,
            "商品违规处理",
            "商品《"+item.getTitle()+"》已下架。处理："+outcome+"。原因："+reason,
            id,"goods","/goods/"+id);
        Map<String,Object> result=new LinkedHashMap<>(goodsRow(item));
        result.put("action",request.action());result.put("handledSellerId",seller.getId());
        result.put("reason",reason);result.put("banDays",request.action()==ViolationAction.BAN?request.days():null);
        return ApiResponse.success(result);
    }

    private void requireUnoccupied(Goods item){
        if(reservations.existsByActiveGoodsId(item.getId())
                || orders.existsByGoodsIdAndStatusNot(item.getId(),OrderStatus.CANCELLED))
            throw new BusinessException(ErrorCode.OPERATION_FAILED,"商品有进行中的交易，请从交易纠纷处理");
    }

    @GetMapping("/reviews")
    @PreAuthorize("hasAuthority('system:review:manage')")
    public ApiResponse<?> reviews(@RequestParam(defaultValue="MEETUP") String type,@RequestParam(required=false) String keyword,
            @RequestParam(required=false) String status,@RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="20") int size){
        if("MEETUP".equals(type)){
            Specification<MeetupReview> spec=text(keyword,"content");
            if(status!=null&&!status.isBlank()){
                if("VOIDED".equals(status))spec=spec.and(equal("voided",true));
                else if("NORMAL".equals(status)||"HIDDEN".equals(status))spec=spec.and(equal("hiddenText","HIDDEN".equals(status))).and(equal("voided",false));
                else throw new BusinessException(ErrorCode.INVALID_PARAMETER,"线下评价状态无效");
            }
            return ApiResponse.success(meetupReviews.findAll(spec,page(page,size)).map(this::meetupRow));
        }
        if(!"ONLINE".equals(type))throw new BusinessException(ErrorCode.INVALID_PARAMETER,"评价类型无效");
        ReviewStatus selected=null;
        if(status!=null&&!status.isBlank()){try{selected=ReviewStatus.valueOf(status);}catch(IllegalArgumentException e){throw new BusinessException(ErrorCode.INVALID_PARAMETER,"线上评价状态无效");}}
        return ApiResponse.success(reviews.findAll(AdminCatalogController.<Review>text(keyword,"content").and(equal("status",selected)),page(page,size)).map(this::reviewRow));
    }
    private Map<String,Object> meetupRow(MeetupReview r){
        Map<String,Object> row=new LinkedHashMap<>();
        row.put("id",r.getId());row.put("tradeId",r.getReservationId());row.put("reviewerId",r.getReviewerId());row.put("revieweeId",r.getRevieweeId());
        row.put("rating",r.getStars());row.put("content",r.getContent());row.put("status",r.isVoided()?"VOIDED":r.isHiddenText()?"HIDDEN":"NORMAL");row.put("createdAt",r.getCreatedAt());
        return row;
    }
    private Map<String,Object> reviewRow(Review r){
        Map<String,Object> row=new LinkedHashMap<>();
        row.put("id",r.getId());row.put("tradeId",r.getOrderId());row.put("reviewerId",r.authorId());row.put("revieweeId",r.recipientId());
        row.put("rating",r.getRating());row.put("content",r.getContent());row.put("status",r.getStatus());row.put("createdAt",r.getCreatedAt());
        return row;
    }
    @PutMapping("/reviews/{type}/{id}/status")
    @PreAuthorize("hasAuthority('system:review:manage')")
    @Transactional
    public ApiResponse<?> reviewStatus(@PathVariable String type,@PathVariable Long id,@Valid @RequestBody Decision decision){
        if(!Set.of("NORMAL","HIDDEN").contains(decision.status()))throw new BusinessException(ErrorCode.INVALID_PARAMETER,"请选择保留或隐藏评价");
        if("MEETUP".equals(type)){
            var r=meetupReviews.findById(id).orElseThrow(()->new BusinessException(ErrorCode.NOT_FOUND));
            if(r.isVoided())throw new BusinessException(ErrorCode.INVALID_PARAMETER,"已作废评价不能恢复，请从争议复核流程处理");
            String before=r.isHiddenText()?"HIDDEN":"NORMAL";r.setHiddenText("HIDDEN".equals(decision.status()));meetupReviews.save(r);
            record("MEETUP_REVIEW",id,decision.reason(),before,decision.status());return ApiResponse.success(meetupRow(r));
        }
        if(!"ONLINE".equals(type))throw new BusinessException(ErrorCode.INVALID_PARAMETER,"评价类型无效");
        var r=reviews.findById(id).orElseThrow(()->new BusinessException(ErrorCode.NOT_FOUND));
        String before=r.getStatus().name();r.setStatus(ReviewStatus.valueOf(decision.status()));reviews.save(r);
        record("REVIEW",id,decision.reason(),before,decision.status());return ApiResponse.success(reviewRow(r));
    }

    @GetMapping("/reports")
    @PreAuthorize("hasAuthority('system:report:handle')")
    public ApiResponse<?> reports(@RequestParam(required=false) String keyword,@RequestParam(required=false) ReportStatus status,
            @RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="20") int size){
        return ApiResponse.success(reports.findAll(AdminCatalogController.<Report>text(keyword,"reason","handleResult").and(equal("status",status)),page(page,size))
                .map(com.campus.marketplace.common.dto.response.ReportResponse::from));
    }
    @GetMapping("/notifications")
    @PreAuthorize("hasAuthority('system:broadcast')")
    public ApiResponse<?> notifications(@RequestParam(required=false) String keyword,@RequestParam(required=false) NotificationStatus status,
            @RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="20") int size){
        return ApiResponse.success(notifications.findAll(AdminCatalogController.<Notification>text(keyword,"title","content").and(equal("status",status)),page(page,size)));
    }
    @GetMapping("/access")
    @PreAuthorize("isAuthenticated()")
    public ApiResponse<?> access(){return ApiResponse.success(org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication().getAuthorities().stream().map(org.springframework.security.core.GrantedAuthority::getAuthority).toList());}
    @GetMapping("/permissions")
    @PreAuthorize("hasAuthority('system:role:assign')")
    public ApiResponse<?> permissions(){
        return ApiResponse.success(permissions.findAll(Sort.by("name")).stream().map(p->Map.of("name",p.getName(),"description",Objects.toString(p.getDescription(),p.getName()))).toList());
    }
}
