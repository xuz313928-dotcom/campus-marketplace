package com.campus.marketplace.common.dto;

import com.campus.marketplace.common.dto.request.CreateGoodsRequest;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Validation;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class CreateGoodsRequestTest {
    private CreateGoodsRequest request(String condition) {
        return new CreateGoodsRequest("校园学习台灯", "实际使用两年，灯罩有划痕，仅含电源线。",
                new BigDecimal("25.00"), 6L, List.of("/uploads/goods/lamp.jpg"), List.of(), condition);
    }

    @Test
    void validatesOnlyKnownConditionsAndAllowsAbsentLegacyValue() {
        try (ValidatorFactory factory = Validation.buildDefaultValidatorFactory()) {
            var validator = factory.getValidator();
            for (String condition : List.of("BRAND_NEW", "LIKE_NEW", "LIGHTLY_USED", "WELL_USED", "HEAVILY_USED")) {
                assertThat(validator.validate(request(condition))).isEmpty();
            }
            assertThat(validator.validate(request(null))).isEmpty();
            for (String condition : List.of("", "NEW", "LIKE_NEW ", "like_new", "全新")) {
                assertThat(validator.validate(request(condition)))
                        .anySatisfy(violation -> assertThat(violation.getPropertyPath().toString()).isEqualTo("condition"));
            }
        }
    }

    @Test
    void originalConstructorDoesNotInventCondition() {
        CreateGoodsRequest reference = request("WELL_USED");
        CreateGoodsRequest legacy = new CreateGoodsRequest(reference.title(), reference.description(), reference.price(),
                reference.categoryId(), reference.images(), reference.tagIds());
        assertThat(legacy.condition()).isNull();
        assertThat(legacy.description()).isEqualTo(reference.description());
        assertThat(legacy.images()).containsExactlyElementsOf(reference.images());
    }

    @Test
    void jsonContractsPreserveProvidedConditionAndAllowOldPayloads() throws Exception {
        ObjectMapper mapper = new ObjectMapper();
        CreateGoodsRequest original = request("LIGHTLY_USED");
        CreateGoodsRequest provided = mapper.readValue(mapper.writeValueAsString(original), CreateGoodsRequest.class);
        assertThat(provided.condition()).isEqualTo("LIGHTLY_USED");
        var legacyJson = mapper.valueToTree(original);
        ((com.fasterxml.jackson.databind.node.ObjectNode) legacyJson).remove("condition");
        CreateGoodsRequest legacy = mapper.treeToValue(legacyJson, CreateGoodsRequest.class);
        assertThat(legacy.condition()).isNull();
        assertThat(legacy.description()).isEqualTo(original.description());
        assertThat(legacy.images()).containsExactlyElementsOf(original.images());
    }
}
