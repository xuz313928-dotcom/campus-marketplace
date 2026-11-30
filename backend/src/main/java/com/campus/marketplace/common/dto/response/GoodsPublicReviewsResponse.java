package com.campus.marketplace.common.dto.response;
import java.time.LocalDateTime;
import java.util.List;

public record GoodsPublicReviewsResponse(List<Entry> content, long totalElements, int totalPages,
        int number, int size, boolean first, boolean last, Summary summary) {
    public record Entry(String id, String source, String reviewerRole, Integer rating, String content,
            List<String> tags, List<String> images, String reviewerName, String reviewerAvatar,
            boolean anonymous, boolean textHidden, LocalDateTime createdAt) {}
    public record Summary(long totalCount, long onlineCount, long meetupCount, Double averageRating) {}
    public record Opportunity(String source, String id, String status, String role,
            boolean canReview, boolean hasReviewed, String actionPath, LocalDateTime reviewDeadline) {}
}