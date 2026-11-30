package com.campus.marketplace.controller;
import com.campus.marketplace.common.dto.response.GoodsResponse;
import com.campus.marketplace.common.enums.GoodsStatus;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.service.GoodsService;
import com.campus.marketplace.service.knowledge.KnowledgeRuntimeClient;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageImpl;
import org.springframework.mock.web.MockMultipartFile;
import java.util.List;
import static org.mockito.Mockito.*;
import static org.assertj.core.api.Assertions.*;
class GoodsImageSearchControllerTest {
    final GoodsService goods=mock(GoodsService.class);
    final KnowledgeRuntimeClient runtime=mock(KnowledgeRuntimeClient.class);
    final GoodsImageSearchController controller=new GoodsImageSearchController(goods,runtime);
    @Test void rejectsNonImagesAndOversizedFilesBeforeRetrieval(){
        assertThatThrownBy(()->controller.search(new MockMultipartFile("file","a.txt","text/plain",new byte[]{1}))).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->controller.search(new MockMultipartFile("file","a.jpg","image/jpeg",new byte[8*1024*1024+1]))).isInstanceOf(BusinessException.class);
        verifyNoInteractions(goods,runtime);
    }
    @Test void onlyApprovedScopedCandidatesAreUsedAndVisibilityIsRechecked()throws Exception{
        var first=GoodsResponse.builder().id(1L).coverImage("/uploads/goods/1.jpg").build();
        var sold=GoodsResponse.builder().id(2L).coverImage("/uploads/goods/2.jpg").build();
        when(goods.listGoods(null,null,null,null,GoodsStatus.APPROVED,0,500,"createdAt","DESC",List.of())).thenReturn(new PageImpl<>(List.of(first,sold)),new PageImpl<>(List.of(first)));
        when(runtime.searchImages(any(),any())).thenReturn(new ObjectMapper().readTree("{\"matches\":[{\"id\":2,\"score\":0.95},{\"id\":999,\"score\":0.99},{\"id\":1,\"score\":0.9},{\"id\":1,\"score\":0.8}],\"searched\":2,\"skipped\":0}"));
        var result=controller.search(new MockMultipartFile("file","a.jpg","application/octet-stream",new byte[]{(byte)255,(byte)216,(byte)255})).getData();
        assertThat(result.content()).extracting(GoodsResponse::getId).containsExactly(1L);
        verify(goods,times(2)).listGoods(null,null,null,null,GoodsStatus.APPROVED,0,500,"createdAt","DESC",List.of());
    }
}
