package com.campus.marketplace.repository;

import com.campus.marketplace.common.entity.BaseEntity;
import com.campus.marketplace.common.entity.Campus;
import com.campus.marketplace.common.entity.Category;
import com.campus.marketplace.common.entity.Goods;
import com.campus.marketplace.common.entity.User;
import com.campus.marketplace.common.enums.GoodsStatus;
import com.campus.marketplace.common.enums.UserStatus;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import static org.assertj.core.api.Assertions.assertThat;

@SpringJUnitConfig(GoodsSearchRepositoryTest.Config.class)
@Transactional
class GoodsSimilarRepositoryTest {
    @Autowired GoodsRepository repository;
    @PersistenceContext EntityManager em;
    final LocalDateTime now=LocalDateTime.parse("2026-10-26T12:00:00");
    Campus campus,otherCampus;Category category,otherCategory;User seller;Goods source;
    <T extends BaseEntity>T save(T row){row.setCreatedAt(now);row.setUpdatedAt(now);em.persist(row);return row;}
    User user(String name,UserStatus status){User u=User.builder().username(name).password("test-unused").campusId(campus.getId()).status(status).build();u.setCreatedAt(now);u.setUpdatedAt(now);em.persist(u);return u;}
    Goods item(String name,Category category,Campus school,String price){return itemAt(name,category,school,price,now);}
    Goods itemAt(String name,Category category,Campus school,String price,LocalDateTime createdAt){Goods row=Goods.builder().title(name).description("真实测试商品").categoryId(category.getId()).category(category).campusId(school==null?null:school.getId()).sellerId(seller.getId()).seller(seller).price(new BigDecimal(price)).status(GoodsStatus.APPROVED).stock(1).build();row.setCreatedAt(createdAt);row.setUpdatedAt(createdAt);em.persist(row);em.flush();em.createNativeQuery("update \"t_goods\" set \"created_at\" = :time where \"id\" = :id").setParameter("time",createdAt).setParameter("id",row.getId()).executeUpdate();return row;}
    @BeforeEach void setup(){
        campus=save(Campus.builder().code("similar-north").name("北校区").build());otherCampus=save(Campus.builder().code("similar-south").name("南校区").build());
        category=save(Category.builder().name("similar-electronics").build());otherCategory=save(Category.builder().name("similar-books").build());
        seller=user("similar-seller",UserStatus.ACTIVE);source=item("原商品",category,campus,"100.00");
    }
    List<Goods> query(int limit){em.flush();return repository.findSimilarAvailableGoods(source.getId(),source.getCampusId(),source.getCategoryId(),source.getPrice(),PageRequest.of(0,limit));}
    @Test void onlySameCampusApprovedNondeletedAvailableGoodsAreReturned(){
        Goods actual=item("可用",category,campus,"101");item("其它校区",category,otherCampus,"100");item("未登记校区",category,null,"100");
        for(GoodsStatus status:GoodsStatus.values()){if(status!=GoodsStatus.APPROVED)item("状态"+status,category,campus,"100").setStatus(status);}
        item("已删",category,campus,"100").setDeleted(true);item("无库存",category,campus,"100").setStock(0);item("未知库存",category,campus,"100").setStock(null);
        item("负数价格",category,campus,"-1");
        assertThat(query(20)).containsExactly(actual);
    }
    @Test void sameCategoryAbsolutePriceThenRecencyAndIdGiveStableRanking(){
        Goods farSame=item("同类高价",category,campus,"1000");
        Goods upper=item("同类110",category,campus,"110");Goods tie=item("同类另一110",category,campus,"110");
        Goods lower=itemAt("同类90",category,campus,"90",now.minusHours(2));
        Goods near=item("同类102",category,campus,"102");Goods exactOther=item("跨类100",otherCategory,campus,"100");
        Goods lowBoundary=item("跨类80",otherCategory,campus,"80");Goods highBoundary=item("跨类120",otherCategory,campus,"120");
        item("跨类过低",otherCategory,campus,"79.99");item("跨类过高",otherCategory,campus,"120.01");
        assertThat(query(20)).containsExactly(near,tie,upper,lower,farSame);
        assertThat(query(20)).containsExactlyElementsOf(query(20));
    }
    @Test void sourceAndInvalidRowsAreExcludedBeforeLimitAndDoNotConsumeRecommendationSlots(){
        for(int i=0;i<4;i++)item("其它校区"+i,category,otherCampus,"100");
        Goods first=item("最近价格",category,campus,"101"),second=item("下一个价格",category,campus,"102");item("第三个价格",category,campus,"103");
        assertThat(query(2)).containsExactly(first,second);
    }
    @Test void unavailableSellerCannotHaveGoodsRecommended(){
        Goods actual=item("可用",category,campus,"101");
        for(UserStatus status:List.of(UserStatus.BANNED,UserStatus.DELETED)){User seller=user("similar-"+status,status);Goods excluded=item("不可用卖家"+status,category,campus,"100");excluded.setSellerId(seller.getId());excluded.setSeller(seller);}
        User deleted=user("similar-soft-deleted",UserStatus.ACTIVE);deleted.setDeletedAt(now);Goods excluded=item("已注销卖家",category,campus,"100");excluded.setSellerId(deleted.getId());excluded.setSeller(deleted);
        assertThat(query(20)).containsExactly(actual);
    }
    @Test void zeroPriceHasNoDivisionOrGlobalFallbackAndUnknownSourceCampusReturnsEmpty(){
        source.setPrice(BigDecimal.ZERO);Goods same=item("同类免费",category,campus,"0"),other=item("跨类免费",otherCategory,campus,"0");item("跨类付费",otherCategory,campus,"1");
        assertThat(query(20)).containsExactly(same);
        source.setCampusId(null);assertThat(query(20)).isEmpty();
    }
    @Test void samePriceDifferentCategoryIsNeverRecommendedEvenWhenItWouldFillEmptySlots(){
        item("不同分类但完全同价",otherCategory,campus,"100.00");item("不同分类且价格接近",otherCategory,campus,"101.00");
        assertThat(query(20)).isEmpty();
        Goods sameCategory=item("同分类真实商品",category,campus,"105.00");
        assertThat(query(20)).containsExactly(sameCategory);
    }}