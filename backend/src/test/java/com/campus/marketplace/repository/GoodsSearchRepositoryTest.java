package com.campus.marketplace.repository;
import com.campus.marketplace.common.entity.*;
import com.campus.marketplace.common.enums.GoodsStatus;
import com.campus.marketplace.repository.specification.GoodsSearchSpecification;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.FilterType;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.orm.jpa.*;
import org.springframework.orm.jpa.persistenceunit.PersistenceManagedTypes;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import javax.sql.DataSource;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import static org.assertj.core.api.Assertions.assertThat;
@SpringJUnitConfig(GoodsSearchRepositoryTest.Config.class)
@Transactional
class GoodsSearchRepositoryTest {
 @Autowired GoodsRepository repository;
 @jakarta.persistence.PersistenceContext EntityManager em;
 Category digital,books,living;Campus north,south;User seller;Goods iphone,xiaomi,mate,ipad,caseItem;
 <T extends BaseEntity> T save(T row){row.setCreatedAt(LocalDateTime.parse("2026-10-20T12:00:00"));row.setUpdatedAt(row.getCreatedAt());em.persist(row);return row;}
 Goods goods(String title,String description,Category category,Campus campus,String price,GoodsStatus status){
  return save(Goods.builder().title(title).description(description).categoryId(category.getId()).category(category).sellerId(seller.getId()).seller(seller).campusId(campus.getId()).price(new BigDecimal(price)).status(status).build());
 }
 @BeforeEach void fixtures(){
  north=save(Campus.builder().code("north").name("北校区").build());south=save(Campus.builder().code("south").name("南校区").build());
  digital=save(Category.builder().name("数码电子").build());books=save(Category.builder().name("图书教材").build());living=save(Category.builder().name("生活用品").build());
  seller=User.builder().username("qa-search").password("unused-test-hash").email("qa@example.test").campusId(north.getId()).build();
  seller.setCreatedAt(LocalDateTime.now());seller.setUpdatedAt(LocalDateTime.now());em.persist(seller);
  iphone=goods("全新iPhone 14 Pro 256GB","未拆封，原装配件齐全",digital,north,"5000",GoodsStatus.APPROVED);
  xiaomi=goods("小米13 Ultra 白色512GB","徕卡三摄拍照，电池健康度95%",digital,north,"3000",GoodsStatus.APPROVED);
  mate=goods("华为 Mate 50","八成新",digital,north,"2000",GoodsStatus.APPROVED);
  ipad=goods("iPad Pro 11寸","Apple Pencil，学习办公",digital,north,"3500",GoodsStatus.APPROVED);
  goods("华为 MatePad Pro 12.6","学习娱乐",digital,north,"2500",GoodsStatus.APPROVED);
  goods("MacBook Air M2","轻薄便携",digital,north,"6000",GoodsStatus.APPROVED);
  goods("AirPods Pro 2代","主动降噪",digital,north,"900",GoodsStatus.APPROVED);
  goods("小米台灯 1S","护眼学习",living,north,"80",GoodsStatus.APPROVED);
  goods("RedmiBook Pro 15","笔记本电脑",digital,north,"2700",GoodsStatus.APPROVED);
  caseItem=goods("iPhone 14 手机壳","硅胶保护壳",digital,north,"20",GoodsStatus.APPROVED);
  goods("计算机网络（第8版）","无笔记",books,north,"20",GoodsStatus.APPROVED);
  em.flush();
 }
 Page<Goods> search(String keyword,Long category,BigDecimal min,BigDecimal max,Long campus,List<Long> ids,int page,int size){
  return repository.findAll(GoodsSearchSpecification.matching(keyword,category,min,max,GoodsStatus.APPROVED,campus,ids),PageRequest.of(page,size,Sort.by("createdAt","id").descending()));
 }
 List<String> titles(String keyword){return search(keyword,null,null,null,null,null,0,100).stream().map(Goods::getTitle).toList();}
 @Test void phoneFindsModelOnlyTitlesWithoutReturningTabletsLaptopsLampsOrCases(){
  assertThat(titles("手机")).containsExactlyInAnyOrder(iphone.getTitle(),xiaomi.getTitle(),mate.getTitle());
  assertThat(titles("PHONE")).containsExactlyInAnyOrder(iphone.getTitle(),xiaomi.getTitle(),mate.getTitle());
 }
 @Test void brandAndPhoneWordsAreIntersectedIncludingUnspacedChinese(){
  assertThat(titles("苹果手机")).containsExactly(iphone.getTitle());
  assertThat(titles("小米 手机")).containsExactly(xiaomi.getTitle());
  assertThat(titles("华为手机")).containsExactly(mate.getTitle());
  assertThat(titles("手机壳")).containsExactly(caseItem.getTitle());
 }
 @Test void mixedCaseModelWhitespaceAndFullWidthInputMatch(){
  assertThat(titles("  ＩＰＨＯＮＥ１４　ＰＲＯ ")).containsExactly(iphone.getTitle());
  assertThat(titles("iphone 14 pro")).containsExactly(iphone.getTitle());
 }
 @Test void familiarProductAndCategoryNamesFindModelTitles(){
  assertThat(titles("平板")).containsExactlyInAnyOrder(ipad.getTitle(),"华为 MatePad Pro 12.6");
  assertThat(titles("耳机")).containsExactly("AirPods Pro 2代");
  assertThat(titles("教材")).containsExactly("计算机网络（第8版）");
  assertThat(titles("数码")).contains(iphone.getTitle(),ipad.getTitle()).doesNotContain("小米台灯 1S");
 }
 @Test void enabledTagsMatchWithoutDuplicatingGoodsAndDisabledTagsStayIgnored(){
  Tag first=save(Tag.builder().name("同城面交").enabled(true).build()),second=save(Tag.builder().name("面交优先").enabled(true).build());
  save(GoodsTag.builder().goodsId(iphone.getId()).tagId(first.getId()).build());save(GoodsTag.builder().goodsId(iphone.getId()).tagId(second.getId()).build());em.flush();
  assertThat(titles("面交")).containsExactly(iphone.getTitle());
  first.setEnabled(false);second.setEnabled(false);em.flush();
  assertThat(titles("面交")).isEmpty();
 }
 @Test void filtersAndCampusVisibilityRemainMandatory(){
  assertThat(search("手机",digital.getId(),new BigDecimal("2500"),new BigDecimal("4000"),north.getId(),null,0,100).getContent()).containsExactly(xiaomi);
  assertThat(search("手机",books.getId(),null,null,north.getId(),null,0,100)).isEmpty();
  assertThat(search("手机",null,null,null,north.getId(),List.of(iphone.getId()),0,100).getContent()).containsExactly(iphone);
  goods("小米14","其他校区",digital,south,"1000",GoodsStatus.APPROVED);
  for(GoodsStatus status:List.of(GoodsStatus.PENDING,GoodsStatus.SOLD,GoodsStatus.OFFLINE))goods("iPhone 15 "+status,"不可公开",digital,north,"2000",status);
  var deleted=goods("iPhone 16","已删除",digital,north,"2000",GoodsStatus.APPROVED);deleted.markDeleted();em.flush();
  assertThat(search("手机",null,null,null,north.getId(),null,0,100).getTotalElements()).isEqualTo(3);
 }
 @Test void bannedOrDeletedSellersDisappearFromPublicSearchWithoutDeletingGoods(){
  seller.setStatus(com.campus.marketplace.common.enums.UserStatus.BANNED);em.flush();
  assertThat(titles("手机")).isEmpty();
  seller.setStatus(com.campus.marketplace.common.enums.UserStatus.ACTIVE);em.flush();
  assertThat(titles("手机")).hasSize(3);
  seller.setDeletedAt(LocalDateTime.now());em.flush();
  assertThat(titles("手机")).isEmpty();
  assertThat(repository.findById(iphone.getId())).isPresent();
 }
 @Test void wildcardCharactersAreSearchedLiterally(){
  assertThat(titles("%")).containsExactly(xiaomi.getTitle());
  var literal=goods("折扣100%_原装!","符号检索",living,north,"10",GoodsStatus.APPROVED);em.flush();
  assertThat(titles("%_")).containsExactly(literal.getTitle());
  assertThat(titles("!")).containsExactly(literal.getTitle());
 }
 @Test void paginationCountAndOrderingStayStable(){
  var first=search("手机",null,null,null,north.getId(),null,0,1);
  var second=search("手机",null,null,null,north.getId(),null,1,1);
  assertThat(first.getTotalElements()).isEqualTo(3);assertThat(second.getTotalElements()).isEqualTo(3);
  assertThat(first.getContent().getFirst().getId()).isGreaterThan(second.getContent().getFirst().getId());
  assertThat(search("手机",null,null,null,north.getId(),null,2,1).isLast()).isTrue();
  assertThat(search("不存在的商品",null,null,null,null,null,0,10)).isEmpty();
 }
    @Configuration
    @EnableJpaRepositories(basePackageClasses=GoodsRepository.class,
        includeFilters=@ComponentScan.Filter(type=FilterType.ASSIGNABLE_TYPE,classes=GoodsRepository.class))
    static class Config {
        @Bean DataSource dataSource() { return new DriverManagerDataSource("jdbc:h2:mem:goods-search;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1","sa",""); }
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource ds) {
            var f=new LocalContainerEntityManagerFactoryBean();f.setDataSource(ds);f.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
            f.setManagedTypes(PersistenceManagedTypes.of(Goods.class.getName(),Category.class.getName(),Campus.class.getName(),User.class.getName(),Role.class.getName(),Permission.class.getName(),Tag.class.getName(),GoodsTag.class.getName()));
            f.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto","create-drop","hibernate.globally_quoted_identifiers","true","hibernate.globally_quoted_identifiers_skip_column_definitions","true","hibernate.cache.use_second_level_cache","false","hibernate.cache.use_query_cache","false"));return f;
        }
        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory factory) { return new JpaTransactionManager(factory); }
    }
}
