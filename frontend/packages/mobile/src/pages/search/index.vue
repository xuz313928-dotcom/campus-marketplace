<template>
  <view class="page search-page">
    <view class="catalogue-intro"><EditionTitle class="catalogue-edition" :text="appliedKeyword||!desktopPortal?'Search':'Market'"/><text class="catalogue-title" role="heading" aria-level="1">{{appliedKeyword?'搜索结果':categoryLabel||'闲置集市'}}</text>
      <view v-if="desktopPortal" class="catalogue-picture" :data-collection="selectedCollection" aria-hidden="true"/>
    </view>
    <view v-if="desktopPortal" ref="categoryRail" class="catalogue-categories" aria-label="商品分类">
      <button role="button" tabindex="0" @keydown.enter.space.prevent="openCategory()" :class="['catalogue-category',!categoryId&&'is-current']" :aria-pressed="!categoryId" data-product-shelf="all" @click="openCategory()"><view class="catalogue-category-all"><uni-icons type="shop" :size="30" color="var(--brand-ink)"/></view><text>全部商品</text></button>
      <button role="button" tabindex="0" @keydown.enter.space.prevent="openCategory(entry)" v-for="entry in catalogueCategories" :key="entry.id" :class="['catalogue-category',String(entry.id)===categoryId&&'is-current']" :aria-pressed="String(entry.id)===categoryId" :data-product-shelf="entry.id" @click="openCategory(entry)"><image v-if="collectionPhoto(entry)" :src="collectionPhoto(entry)" mode="aspectFill"/><image v-else-if="categoryArtwork(entry.name,entry.iconUrl)" :src="media(categoryArtwork(entry.name,entry.iconUrl))" mode="aspectFit"/><view v-else class="catalogue-category-all"><uni-icons type="shop" :size="28" color="var(--brand-muted)"/></view><text>{{entry.name}}</text></button>
    </view>
    <view v-if="desktopPortal&&catalogueError" class="catalogue-category-error"><text>{{catalogueError}}</text><button @click="loadCatalogue">重新加载分类</button></view>
    <view class="search-header">
      <view class="search-box"><uni-search-bar v-model="keyword" class="goods-search-input" :focus="focused" :maxlength="100" placeholder="搜商品、品牌、型号" :radius="22" bg-color="transparent" text-color="var(--brand-ink)" cancel-button="none" @confirm="submit" @clear="clearSearch" @focus="focused=true" @blur="focused=false" /><button class="search-by-image" aria-label="以图搜商品" @click="go('/pages/search/image')"><uni-icons type="camera" :size="23" color="var(--brand-ink)"/></button><button class="submit-search" @click="submit">搜索</button></view>
      <text v-if="inputError" class="search-input-error" role="alert">{{inputError}}</text>
    </view>

    <view v-if="!desktopPortal&&!appliedKeyword&&!categoryId" class="search-landing">
      <view v-if="history.length" class="history-section">
        <view class="history-heading"><text>最近搜索</text><button class="clear-history" aria-label="清空本机最近搜索" @click="clearHistory"><uni-icons type="trash" :size="16" color="var(--brand-muted)"/><text>清空</text></button></view>
        <view class="history-chips"><button v-for="term in history" :key="term" class="history-chip" @click="submit({value:term})">{{term}}</button></view>
        
      </view>
      <view class="search-welcome">
        <view class="welcome-icon"><uni-icons type="search" :size="33" color="var(--brand-accent-ink)" /></view>
        <text class="welcome-title">想找什么校园好物？</text>
        
      </view>
    </view>

    <view v-else class="search-results">
      <view class="catalogue-results-bar">
        <view class="catalogue-result-meta" role="status" aria-live="polite">
          <text v-if="!desktopPortal&&categoryLabel" class="catalogue-result-context">{{categoryLabel}}</text>
          <text v-if="!loading&&!error&&loaded" class="catalogue-result-count">{{total}} {{desktopPortal?'件商品':'件'}}</text>
          <text v-else-if="loading" class="catalogue-result-count">正在加载</text>
        </view>
        <view class="catalogue-order-controls" role="group" aria-label="商品排序">
          <button :class="['catalogue-order-button',sort===0&&'is-active']" :aria-pressed="sort===0" role="button" tabindex="0" @click="changeSort(0)" @keydown.enter.space.prevent="changeSort(0)">最新</button>
          <button :class="['catalogue-order-button',sort!==0&&'is-active']" :aria-pressed="sort!==0" :aria-label="priceSortLabel" role="button" tabindex="0" @click="sortPrice" @keydown.enter.space.prevent="sortPrice">
            <text>{{sort===1?'价格：低到高':sort===2?'价格：高到低':'价格'}}</text>
          </button>
        </view>
      </view>
      <StatePanel v-if="error" state="error" title="搜索暂时没有完成" :description="error" action-text="重新搜索" compact @action="retry"/>
      <view v-else-if="desktopPortal&&loading&&!goods.length" class="search-goods-grid catalog-preview" role="status" aria-label="正在寻找好物">
        <view v-for="n in 3" :key="n" class="paper-surface" aria-hidden="true"/>
      </view>
      <StatePanel v-else-if="loading" state="loading" title="正在寻找好物" compact/>
      <StatePanel v-else-if="loaded&&!goods.length" :title="appliedKeyword||categoryId?'没有符合条件的商品':'暂时没有在售商品'"  :action-text="appliedKeyword||categoryId?'查看全部商品':'刷新商品'" icon="search" @action="clearSearch"/>
      <view v-if="goods.length" class="search-goods-grid"><GoodsCard v-for="(item,index) in goods" :priority="desktopPortal&&index<3" :key="item.id" :goods="item" :viewer-id="auth.accessToken?auth.user?.id:''" @select="openGoods"/></view>
      <ListPager v-if="!loading&&!error&&goods.length" :count="goods.length" :total="total" :has-more="hasMore" :loading="loadingMore" :error="moreError" @more="loadMore"/>
    </view>
  </view>
</template>

<script setup>
import EditionTitle from '../../components/EditionTitle.vue';
import {loadCategoryTree} from '../../lib/category-data.mjs';
import { ref, computed, watch } from 'vue';
import { onLoad, onShow, onHide, onUnload } from '@dcloudio/uni-app';
import { auth, request, query, go, media } from '../../lib/api';
import { usePagedList } from '../../lib/paged-list.mjs';
import { searchHistoryScope, normalizeSearchTerm, readSearchHistory, rememberSearch, clearSearchHistory } from '../../lib/goods-search-history.mjs';
import GoodsCard from '../../components/GoodsCard.vue';
import StatePanel from '../../components/StatePanel.vue';
import ListPager from '../../components/ListPager.vue';
import { collectionKey } from '../../web/campus-edition.mjs';
import { collectionPhoto } from '../../web/collection-photos';
import { leafCategories,catalogPath } from '../../web/department.mjs';
import { categoryArtwork } from '../../lib/category-artwork.mjs';
import { loadSitePresentation } from '../../lib/site-presentation';
// Layout changes at CSS breakpoints. The web catalogue remains available
// across navigation and resizes, while /mobile/ keeps its search landing.
const desktopPortal=typeof __CAMPUS_WEB__!=='undefined'&&__CAMPUS_WEB__;
const categoryRail=ref(null);
function revealCategory(){
 const el=categoryRail.value?.$el||categoryRail.value;
 const current=el?.querySelector?.('.catalogue-category.is-current');
 if(!current)return;
 if(el.scrollWidth>el.clientWidth)el.scrollLeft=current.offsetLeft-(el.clientWidth-current.offsetWidth)/2;
 if(el.scrollHeight>el.clientHeight)el.scrollTop=current.offsetTop-(el.clientHeight-current.offsetHeight)/2;
}

const searchStorage={
 getStorageSync:key=>uni.getStorageSync(key),
 setStorageSync:(key,value)=>uni.setStorageSync(key,value),
 removeStorageSync:key=>uni.removeStorageSync(key),
};
const catalogueCategories=ref([]),catalogueError=ref('');let catalogueVersion=0;
async function loadCatalogue(){
 if(!desktopPortal||!pageVisible.value)return;const version=++catalogueVersion,context=searchContext();
 void loadSitePresentation();
 try{const rows=await loadCategoryTree();if(!Array.isArray(rows))throw new Error('分类未完整返回，请重试');if(version===catalogueVersion&&pageVisible.value&&context===searchContext()){catalogueCategories.value=leafCategories(rows);catalogueError.value='';}}catch(e){if(version===catalogueVersion&&pageVisible.value&&context===searchContext())catalogueError.value=e.message;}
}
function openCategory(entry){if(pageVisible.value)go(catalogPath(entry));}

let routeKeyword='',routeCategory='',routeCategoryLabel='';
onLoad(options=>{if(typeof options.keyword==='string')routeKeyword=options.keyword;if(/^[1-9]\d*$/.test(String(options.categoryId||''))){routeCategory=String(options.categoryId);routeCategoryLabel=String(options.categoryName||'分类商品').slice(0,60);}});
const categoryId=ref(''),categoryLabel=ref('');
const selectedCollection=computed(()=>collectionKey(catalogueCategories.value.find(item=>String(item.id)===categoryId.value)));
if(desktopPortal)watch([catalogueCategories,categoryId],revealCategory,{flush:'post'});
const pageVisible=ref(false),keyword=ref(''),appliedKeyword=ref(''),sort=ref(0),focused=ref(false),inputError=ref(''),history=ref([]);
const priceSortLabel=computed(()=>sort.value===2?'价格从高到低，切换为从低到高':sort.value===1?'价格从低到高，切换为从高到低':'按价格从低到高排序');
function sortPrice(){return changeSort(sort.value===1?2:1);}
const searchContext=()=>JSON.stringify([searchHistoryScope(auth),!!auth.accessToken,auth.user?.campusId??'']);
const results=usePagedList({
  account:()=>pageVisible.value?searchContext():'',
  path:page=>'/goods'+query({status:'APPROVED',categoryId:categoryId.value||undefined,keyword:appliedKeyword.value,size:desktopPortal?20:16,page,sortBy:sort.value?'price':'createdAt',sortDirection:sort.value===1?'ASC':'DESC'}),
  request:async path=>{
    const response=await request(path);
    const count=response?.totalElements;
    const validCount=(typeof count==='number'||typeof count==='string'&&/^\d+$/.test(count))&&Number.isSafeInteger(Number(count))&&Number(count)>=0;
    if(!response||!Array.isArray(response.content)||response.content.some(row=>!row||row.id==null)||!validCount)throw new Error('搜索结果未完整返回，请重试');
    return response;
  },
});
const {items:goods,total,page,hasMore,loading,loadingMore,error,moreError}=results;
const loaded=computed(()=>page.value>=0);

async function submit(event){
  if(!pageVisible.value)return false;
  if(typeof event?.value==='string')keyword.value=event.value;
  const term=normalizeSearchTerm(keyword.value);
  if(!term)return clearSearch()||false;
  if(term.length>100){inputError.value='搜索词最多输入 100 个字';return false;}
  if(loading.value&&term===appliedKeyword.value)return false;
  if(term!==appliedKeyword.value)sort.value=0;
  keyword.value=term;appliedKeyword.value=term;inputError.value='';focused.value=false;
  history.value=rememberSearch(searchStorage,searchHistoryScope(auth),term);
  uni.hideKeyboard();
  return results.reload();
}
function retry(){if(pageVisible.value&&(desktopPortal||appliedKeyword.value||categoryId.value)&&!loading.value)return results.reload();}
function loadMore(){if(pageVisible.value&&(desktopPortal||appliedKeyword.value||categoryId.value))return results.more();}
function changeSort(value){
  if(!pageVisible.value||!(desktopPortal||appliedKeyword.value||categoryId.value)||![0,1,2].includes(value)||sort.value===value)return;
  sort.value=value;return results.reload();
}
function clearSearch(){
  results.cancel(true);categoryId.value='';categoryLabel.value='';keyword.value='';appliedKeyword.value='';sort.value=0;inputError.value='';focused.value=!desktopPortal&&pageVisible.value;
  if(desktopPortal&&pageVisible.value)return results.reload();
}
function clearHistory(){history.value=clearSearchHistory(searchStorage,searchHistoryScope(auth));}
function openGoods(item){if(pageVisible.value&&item?.id!=null)go('/pages/goods/detail?id='+encodeURIComponent(item.id));}
function stop(){catalogueVersion++;pageVisible.value=false;focused.value=false;results.cancel();}
watch(searchContext,()=>{clearSearch();history.value=readSearchHistory(searchStorage,searchHistoryScope(auth));if(desktopPortal&&pageVisible.value)void loadCatalogue();},{flush:'sync'});
onShow(()=>{
  pageVisible.value=true;history.value=readSearchHistory(searchStorage,searchHistoryScope(auth));if(desktopPortal)void loadCatalogue();
  if(routeCategory){categoryId.value=routeCategory;categoryLabel.value=routeCategoryLabel;routeCategory='';if(!routeKeyword)return results.reload();}
  if(routeKeyword){const term=routeKeyword;routeKeyword='';return submit({value:term});}
  if(appliedKeyword.value||categoryId.value){if(!loaded.value)return retry();}
  else if(desktopPortal){if(!loaded.value)return results.reload();}
  else focused.value=true;
});
onHide(stop);
onUnload(()=>{stop();results.cancel(true);});
</script>

<style scoped>
.search-page{max-width:1120px;box-sizing:border-box;margin:0 auto;padding:0 0 24px;min-height:calc(100vh - 44px);background:var(--brand-canvas);color:var(--brand-ink)}
.search-header{padding:12px 16px 14px;background:var(--brand-paper)}.search-box{display:flex;align-items:center;gap:4px;min-width:0;border:2px solid var(--brand-ink);padding:2px;border-radius:8px;background:var(--brand-paper)}
.goods-search-input{flex:1;min-width:0}.search-box :deep(.uni-searchbar){padding:0 4px 0 7px;min-width:0}.goods-search-input :deep(.uni-searchbar__box){height:38px;min-width:0;padding:0}.goods-search-input :deep(.uni-searchbar__box-search-input){padding:0;height:38px;min-height:38px;font-size:14px;background:transparent}.goods-search-input :deep(.uni-searchbar__text-placeholder){font-size:13px}.goods-search-input :deep(.uni-searchbar__box-icon-search){padding:0 6px 0 3px}.goods-search-input :deep(.uni-searchbar__box-icon-clear){padding:0 4px}
.search-page .submit-search{flex-shrink:0;display:flex;align-items:center;justify-content:center;min-height:38px;min-width:62px;padding:7px 16px;border:0;border-radius:8px;background:var(--brand-accent);font-size:14px;font-weight:700;color:var(--brand-paper)}
.search-input-error{display:block;padding:8px 4px 0;color:var(--brand-danger);font-size:12px}.search-landing{background:var(--brand-paper);padding:8px 20px 30px;min-height:360px}.history-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:16px;font-weight:650}
.search-page .clear-history{display:flex;align-items:center;gap:4px;min-height:40px;padding:4px 0 4px 10px;background:transparent;font-size:11px;font-weight:400;color:var(--brand-muted)}
.history-chips{display:flex;align-items:center;flex-wrap:wrap;gap:9px;margin:9px 0 12px}.search-page .history-chip{max-width:100%;min-height:36px;padding:8px 14px;background:var(--brand-canvas);border-radius:8px;color:var(--brand-muted);font-size:12px;font-weight:400;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.history-note{display:block;font-size:10px;color:var(--brand-muted)}.search-welcome{display:flex;flex-direction:column;align-items:center;text-align:center;padding:48px 10px 40px}.welcome-icon{display:flex;align-items:center;justify-content:center;width:68px;height:68px;border-radius:8px;background:var(--brand-fill);margin-bottom:21px}.welcome-title{font-size:17px;font-weight:650;color:var(--brand-ink)}
.search-results{padding:0 12px 20px}




.search-goods-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;align-items:start}
@media(min-width:700px){.search-header{padding:18px 24px}.search-landing{padding:8px 28px 40px}.search-results{padding:0 20px 24px}.search-goods-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}}
@media(min-width:1000px){.search-goods-grid{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media(max-width:360px){.search-header{padding:10px 10px 12px}.search-landing{padding-left:16px;padding-right:16px}.search-results{padding:0 10px 20px}.search-page .submit-search{min-width:56px;padding-left:13px;padding-right:13px}}
.search-by-image{flex:0 0 40px;margin:0;padding:0;background:transparent;border-radius:0;min-height:40px}.search-header .search-box{border-radius:5px;border-color:var(--brand-line)}.search-header .submit-search{background:var(--brand-ink);color:var(--brand-paper);border-radius:4px}
@media(max-width:767px){
.search-page{width:100%;max-width:none;min-height:100%;padding-bottom:calc(28px + env(safe-area-inset-bottom));background:var(--brand-canvas)}
.search-page .catalogue-intro,.search-page .catalogue-categories,.search-page .catalogue-category-error{display:none!important}
.search-header{padding:12px 14px 14px}
.search-results{padding-left:12px;padding-right:12px}
.search-goods-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
}

.catalogue-results-bar{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:64px;margin:0 0 20px;padding:4px 0;background:transparent}
.catalogue-result-meta{display:flex;align-items:baseline;gap:8px;flex:1;min-width:0;color:var(--brand-muted);font-size:15px;line-height:1.5;font-variant-numeric:tabular-nums}
.catalogue-result-count{flex-shrink:0}.catalogue-result-context{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--brand-ink);font-weight:550}
.catalogue-order-controls{display:flex;align-items:center;gap:20px;flex:none}
.catalogue-order-controls .catalogue-order-button{position:relative;box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:6px;min-width:64px;min-height:44px;margin:0;padding:8px 10px;border:0;border-radius:0;background:transparent;color:var(--brand-muted);font-size:16px;font-weight:450;line-height:1.5;cursor:pointer;white-space:nowrap}
.catalogue-order-button::after{border:0}.catalogue-order-button.is-active{color:var(--brand-ink);font-weight:650}.catalogue-order-button.is-active::before{position:absolute;right:12px;bottom:2px;left:12px;height:2px;border-radius:1px;background:var(--brand-ink);content:''}
.catalogue-order-button:focus-visible{outline:2px solid var(--brand-accent);outline-offset:2px;border-radius:4px}.catalogue-order-direction{display:flex;flex-direction:column;justify-content:center;gap:0;width:12px;height:22px;line-height:1}.catalogue-order-direction :deep(.uni-icons){display:block;line-height:10px}
@media(hover:hover){.catalogue-order-button:hover{color:var(--brand-ink)}}
@media(max-width:479px){.catalogue-results-bar{gap:10px;min-height:56px;margin-bottom:14px;padding:2px 0}.catalogue-result-meta{font-size:14px}.catalogue-order-controls{gap:8px}.catalogue-order-controls .catalogue-order-button{min-width:56px;padding:8px;font-size:15px}.catalogue-order-button.is-active::before{right:10px;left:10px}}

</style>
