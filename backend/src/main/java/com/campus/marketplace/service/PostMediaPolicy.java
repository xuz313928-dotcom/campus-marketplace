package com.campus.marketplace.service;

import com.campus.marketplace.common.enums.GoodsStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.common.exception.ErrorCode;
import com.campus.marketplace.repository.GoodsRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Objects;

/** A post may showcase only the author's available goods and a real uploaded MP4. */
@Component
@RequiredArgsConstructor
public class PostMediaPolicy {
    private final GoodsRepository goodsRepository;
    @Value("${file.upload.dir:./uploads}") private String uploadDir;

    public void validate(Long authorId, Long goodsId, String videoUrl) {
        if (goodsId != null) {
            var goods = goodsRepository.findById(goodsId)
                    .orElseThrow(() -> new BusinessException(ErrorCode.GOODS_NOT_FOUND));
            if (!Objects.equals(authorId, goods.getSellerId()))
                throw new BusinessException(ErrorCode.FORBIDDEN, "只能关联自己发布的商品");
            if (goods.getStatus() != GoodsStatus.APPROVED)
                throw new BusinessException(ErrorCode.INVALID_PARAM, "请选择在售的商品");
        }
        if (videoUrl == null || videoUrl.isBlank()) return;
        if (!videoUrl.matches("/uploads/posts/\\d{4}/\\d{2}/\\d{2}/[a-zA-Z0-9_]+\\.mp4"))
            throw new BusinessException(ErrorCode.INVALID_PARAM, "请先上传 MP4 商品视频");
        Path base = Path.of(uploadDir).toAbsolutePath().normalize();
        Path file = base.resolve(videoUrl.substring("/uploads/".length())).normalize();
        if (!file.startsWith(base.resolve("posts")) || !Files.isRegularFile(file))
            throw new BusinessException(ErrorCode.INVALID_PARAM, "视频文件不存在，请重新上传");
    }
}
