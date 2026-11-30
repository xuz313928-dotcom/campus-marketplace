package com.campus.marketplace.controller;

import com.campus.marketplace.common.annotation.RateLimit;
import com.campus.marketplace.common.dto.response.ApiResponse;
import com.campus.marketplace.common.dto.response.GoodsResponse;
import com.campus.marketplace.common.enums.GoodsStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import com.campus.marketplace.service.GoodsService;
import com.campus.marketplace.service.knowledge.KnowledgeRuntimeClient;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import java.io.IOException;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Query photos stay in memory; only approved, campus-visible catalog goods enter retrieval. */
@RestController
@RequiredArgsConstructor
@RequestMapping("/goods")
public class GoodsImageSearchController {
    private final GoodsService goodsService;
    private final KnowledgeRuntimeClient runtime;
    public record Result(List<GoodsResponse> content,int searched,int skipped,long totalAvailable,boolean limited){}

    @PostMapping(value="/image-search",consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    @RateLimit(key="goods:image-search",maxRequests=6,timeWindow=60)
    public ApiResponse<Result> search(@RequestParam("file") MultipartFile file) throws IOException {
        if(file.isEmpty()||file.getSize()>8*1024*1024)
            throw new BusinessException(ErrorCode.INVALID_PARAMETER,"请选择 JPG、PNG 或 WebP 图片，大小不超过 8MB");
        byte[] bytes=file.getBytes();
        // Native mini-program uploads may use application/octet-stream. Validate actual magic bytes instead.
        boolean jpeg=bytes.length>=3&&(bytes[0]&255)==255&&(bytes[1]&255)==216&&(bytes[2]&255)==255;
        boolean png=bytes.length>=8&&Arrays.equals(Arrays.copyOf(bytes,8),new byte[]{(byte)137,80,78,71,13,10,26,10});
        boolean webp=bytes.length>=12&&new String(bytes,0,4,java.nio.charset.StandardCharsets.US_ASCII).equals("RIFF")&&new String(bytes,8,4,java.nio.charset.StandardCharsets.US_ASCII).equals("WEBP");
        if(!jpeg&&!png&&!webp)throw new BusinessException(ErrorCode.INVALID_PARAMETER,"图片格式无法识别，请选择 JPG、PNG 或 WebP 图片");
        var page=goodsService.listGoods(null,null,null,null,GoodsStatus.APPROVED,0,500,"createdAt","DESC",List.of());
        var candidates=page.getContent().stream().filter(g->g.getCoverImage()!=null&&!g.getCoverImage().isBlank())
                .map(g->Map.<String,Object>of("id",g.getId(),"image",g.getCoverImage())).toList();
        if(candidates.isEmpty()) return ApiResponse.success(new Result(List.of(),0,0,page.getTotalElements(),page.hasNext()));
        final com.fasterxml.jackson.databind.JsonNode result;
        try { result=runtime.searchImages(bytes,candidates); }
        catch(IllegalStateException error){throw new BusinessException(ErrorCode.SYSTEM_ERROR,"图片检索暂不可用，请稍后重试或使用文字搜索");}
        // Recheck visibility after potentially slow first-time image indexing, including sold/deleted goods.
        var fresh=goodsService.listGoods(null,null,null,null,GoodsStatus.APPROVED,0,500,"createdAt","DESC",List.of()).getContent().stream()
                .collect(Collectors.toMap(GoodsResponse::getId,Function.identity(),(a,b)->a));
        var allowed=candidates.stream().map(c->(Long)c.get("id")).collect(Collectors.toSet());
        var matches=new ArrayList<GoodsResponse>();var seen=new HashSet<Long>();
        for(var hit:result.path("matches")) {
            long id=hit.path("id").asLong();double score=hit.path("score").asDouble();
            if(allowed.contains(id)&&fresh.containsKey(id)&&Double.isFinite(score)&&score>=0.60&&seen.add(id))matches.add(fresh.get(id));
            if(matches.size()==24)break;
        }
        return ApiResponse.success(new Result(matches,result.path("searched").asInt(),result.path("skipped").asInt(),page.getTotalElements(),page.hasNext()));
    }
}
