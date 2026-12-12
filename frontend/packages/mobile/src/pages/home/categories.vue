<template>
  <view class="page market-categories">
    <PageHeader title="全部分类"/>
    <button
      :class="['market-category', 'market-category-all', !selectedId&&'is-selected']"
      role="button" tabindex="0" aria-label="全部商品" :aria-pressed="!selectedId" :disabled="returning"
      @click="choose('')" @keydown.enter.space.prevent="choose('')"
    >
      <view class="category-picture category-all-picture"><uni-icons type="shop" :size="23" color="currentColor" /></view>
      <text class="category-name">全部商品</text>
      <uni-icons v-if="!selectedId" type="checkmarkempty" :size="18" color="currentColor" />
    </button>

    <StatePanel v-if="loading" state="loading" title="正在加载分类" compact />
    <StatePanel v-else-if="failed" state="error" title="分类加载失败" action-text="重试" compact @action="loadCategories(true)" />
    <StatePanel v-else-if="!categories.length" title="暂无分类" compact />
    <view v-else class="market-category-list">
      <button
        v-for="(category,index) in categories" :key="category.id"
        :class="['market-category', selectedId===String(category.id)&&'is-selected']"
        role="button" tabindex="0" :aria-label="category.name" :aria-pressed="selectedId===String(category.id)" :disabled="returning"
        @click="choose(category.id)" @keydown.enter.space.prevent="choose(category.id)"
      >
        <text class="category-index" aria-hidden="true">{{String(index+1).padStart(2,'0')}}.</text>
        <view class="category-picture" aria-hidden="true"><CategoryThumbnail :category="category" /></view>
        <text class="category-name">{{category.name}}</text>
        <uni-icons v-if="selectedId===String(category.id)" type="checkmarkempty" :size="16" color="currentColor" />
      </button>
    </view>
  </view>
</template>

<script setup>
import PageHeader from '../../components/PageHeader.vue';
import { ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import CategoryThumbnail from '../../components/CategoryThumbnail.vue';
import StatePanel from '../../components/StatePanel.vue';
import { loadCategoryTree } from '../../lib/category-data.mjs';
import { flattenCategories } from '../../lib/form-validation.mjs';
import { selectMarketCategory, takeMarketCategory } from '../../lib/home-navigation.mjs';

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
