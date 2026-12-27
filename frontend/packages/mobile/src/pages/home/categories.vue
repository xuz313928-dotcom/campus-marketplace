<template>
  <view class="page market-categories">
    <view class="directory-heading">
      <PageHeader v-if="!desktopPortal" title="全部分类"/>
      <view v-else class="directory-name">
        <EditionTitle class="directory-edition" text="Categories"/>
        <text role="heading" aria-level="1">全部分类</text>
      </view>
      <button
        :class="['market-category', 'market-category-all', !selectedId&&'is-selected']"
        role="button" tabindex="0" aria-label="全部商品" :aria-pressed="!selectedId" :disabled="returning"
        @click="choose('')" @keydown.enter.space.prevent="choose('')"
      >
        <view class="category-picture category-all-picture"><uni-icons type="shop" :size="23" color="currentColor" /></view>
        <text class="category-name">全部商品</text>
        <uni-icons v-if="!desktopPortal&&!selectedId" type="checkmarkempty" :size="18" color="currentColor" />
      </button>
    </view>

    <StatePanel v-if="loading" state="loading" title="正在加载分类" compact />
    <StatePanel v-else-if="failed" state="error" title="分类加载失败" action-text="重试" compact @action="loadCategories(true)" />
    <StatePanel v-else-if="!categories.length" title="暂无分类" compact />
    <view v-else class="market-category-list">
      <button
        v-for="category in categories" :key="category.id"
        :class="['market-category', selectedId===String(category.id)&&'is-selected']"
        role="button" tabindex="0" :data-product-shelf="desktopPortal?category.id:null" :aria-label="category.name" :aria-pressed="selectedId===String(category.id)" :disabled="returning"
        @click="choose(category.id)" @keydown.enter.space.prevent="choose(category.id)"
      >
        <view class="category-picture" aria-hidden="true"><CategoryThumbnail :category="category" :photographic="desktopPortal" /></view>
        <text class="category-name">{{category.name}}</text>
        <uni-icons v-if="selectedId===String(category.id)" type="checkmarkempty" :size="16" color="currentColor" />
      </button>
    </view>
  </view>
</template>

<script setup>
import { go } from '../../lib/api';
import { catalogPath } from '../../web/department.mjs';
import EditionTitle from '../../components/EditionTitle.vue';
import PageHeader from '../../components/PageHeader.vue';
import { ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import CategoryThumbnail from '../../components/CategoryThumbnail.vue';
import StatePanel from '../../components/StatePanel.vue';
import { loadCategoryTree } from '../../lib/category-data.mjs';
import { flattenCategories } from '../../lib/form-validation.mjs';
import { selectMarketCategory, takeMarketCategory } from '../../lib/home-navigation.mjs';

const desktopPortal=typeof __CAMPUS_WEB__!=='undefined'&&__CAMPUS_WEB__;
const selectedId=ref('');
const categories=ref([]);
const loading=ref(true);
const failed=ref(false);
const returning=ref(false);

async function loadCategories(force=false){
  loading.value=true;
  failed.value=false;
  try{categories.value=flattenCategories(await loadCategoryTree(force),'',true);}
  catch{failed.value=true;}
  finally{loading.value=false;}
}

function choose(id){
  if(returning.value)return;
  if(desktopPortal){
    go(catalogPath(categories.value.find(category=>String(category.id)===String(id))));
    return;
  }
  returning.value=true;
  selectMarketCategory(id);
  const openMarket=()=>uni.switchTab({url:'/pages/home/index',fail:()=>{
    takeMarketCategory();
    returning.value=false;
    uni.showToast({title:'集市暂未打开，请重试',icon:'none'});
  }});
  const pages=getCurrentPages();
  if(pages[pages.length-2]?.route==='pages/home/index')uni.navigateBack({fail:openMarket});
  else openMarket();
}

onLoad(options=>{
  selectedId.value=String(options?.selected||'');
  loadCategories();
});
</script>

<style scoped>
.page.market-categories{max-width:600px;min-height:calc(100vh - var(--window-top,44px));padding:8px 14px 20px;padding-bottom:calc(20px + env(safe-area-inset-bottom));background:var(--brand-paper)}
.market-category-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:12px}
.market-categories .market-category{display:flex;align-items:center;gap:8px;width:100%;min-width:0;min-height:66px;margin:0;padding:7px 2px;border-radius:0;border-bottom:1px solid var(--brand-line);background:var(--brand-paper);color:var(--brand-ink);text-align:left;font-size:14px;line-height:1.35}
.market-categories .market-category-all{min-height:59px;margin-bottom:4px;padding:7px 10px;border-bottom:0;border-radius:10px;background:var(--brand-fill);font-size:15px;font-weight:650}
.market-categories .market-category.is-selected{color:var(--brand-accent-ink);font-weight:700}
.market-categories .market-category:active,.market-categories .market-category-all.is-selected{background:var(--brand-accent-soft)}
.category-picture{display:grid;place-items:center;flex:0 0 38px;width:38px;height:38px;border-radius:8px;background:var(--brand-fill)}
.category-all-picture{background:transparent}
.category-picture :deep(.category-thumbnail){width:33px;height:32px}
.category-name{flex:1;min-width:0;overflow-wrap:anywhere}
</style>

<style>
/* Keep the directory and its control on the same reading width as the grid. */
html.campus-web[data-web-page] body #app .page.market-categories {
  width:100%!important;max-width:1360px!important;margin:0 auto!important;
  padding:clamp(28px,4vw,64px) clamp(20px,4vw,60px) clamp(52px,6vw,96px)!important;
  min-height:0!important;box-sizing:border-box;background:var(--brand-paper)!important;
}
html.campus-web #app .market-categories .directory-heading{
  display:flex;align-items:center;justify-content:space-between;gap:20px;
  margin-bottom:clamp(26px,3.2vw,46px);
}
html.campus-web #app .market-categories .directory-name{
  display:flex;align-items:baseline;gap:16px;font-size:18px;color:var(--brand-ink);
}
html.campus-web #app .market-categories .directory-edition{
  font-size:clamp(42px,4.25vw,68px);color:var(--brand-accent);
}
html.campus-web[data-web-page] body #app .page.market-categories .directory-heading .market-category-all{
  flex:none;width:auto!important;min-height:44px!important;gap:7px;
  margin:0!important;padding:0 14px!important;font-size:15px!important;
}
html.campus-web #app .market-categories .market-category-all .category-picture{flex:0 0 24px;height:24px;width:24px}
html.campus-web[data-web-page] body #app .page.market-categories .market-category-all:is(.is-selected,:hover,:focus-visible){
  background:var(--brand-accent-soft)!important;color:var(--brand-accent-ink)!important;
}
html.campus-web[data-web-page] body #app .page.market-categories .market-category-list{
  grid-template-columns:repeat(5,minmax(0,1fr));gap:clamp(25px,3vw,44px) clamp(14px,1.6vw,24px);
}
html.campus-web[data-web-page] body #app .page.market-categories .market-category-list .market-category{
  display:flex;flex-direction:column;gap:14px;justify-content:flex-start;
  min-height:0!important;padding:0!important;text-align:center;
}
html.campus-web #app .market-categories .market-category-list .category-picture{
  position:relative;overflow:hidden;flex:0 0 auto;aspect-ratio:1.24;background:#f6f5f2;transition:background-color .35s;
}
html.campus-web #app .market-categories .market-category-list .market-category:nth-child(3n+1) .category-picture{background:#f3f5f6}
html.campus-web #app .market-categories .market-category-list .market-category:nth-child(3n) .category-picture{background:#f5f3f1}
html.campus-web #app .market-categories .market-category-list .market-category:is(:hover,:focus-visible,.is-selected) .category-picture{background:var(--brand-accent-soft)}
html.campus-web #app .market-categories .market-category-list .category-thumbnail{width:74%;height:74%;max-width:172px;max-height:150px}
html.campus-web #app .market-categories .market-category-list .category-thumbnail.has-photo{position:absolute;inset:0;width:100%;height:100%;max-width:none;max-height:none}
html.campus-web #app .market-categories .market-category-list .category-name{flex:none;max-width:100%;line-height:1.5}
html.campus-web #app .market-categories .market-category-list .market-category>.uni-icons{position:absolute;right:9px;top:9px}
html.campus-web #app .market-categories .market-category:focus-visible{outline:2px solid var(--brand-accent);outline-offset:4px}
@media(max-width:960px){
  html.campus-web[data-web-page] body #app .page.market-categories .market-category-list{grid-template-columns:repeat(3,minmax(0,1fr))}
}
@media(max-width:620px){
  html.campus-web[data-web-page] body #app .page.market-categories .market-category-list{grid-template-columns:repeat(2,minmax(0,1fr))}
  html.campus-web[data-web-page] #app .market-categories .directory-heading .directory-edition{display:none!important}
}
</style>
