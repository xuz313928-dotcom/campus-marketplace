<template>
  <view class="page home-page">
    <DepartmentHome v-if="departmentEnabled" :active="pageVisible" :navigation-busy="openingSearch||openingDestination" @search="openSearch" @publish="openPage('/pages/publish/index')" :goods="goods" :categories="categories" :loading="loading" :error="error" :total="total" :has-more="hasMore" :category-id="categoryId" :sort="sort" :has-filters="hasAppliedFilters" :videos="videoPosts" @category="selectCategory" @sort="setSort" @filters="openFilters" @refresh="refresh" @load-more="loadMore" @all="showAllGoods"/>
    <view v-if="!departmentEnabled" class="discovery-panel">
      <view class="search-row">
        <view v-if="feedMode==='all'" class="market-search-field">
          <button role="button" tabindex="0" class="market-search" data-page="/pages/search/index" :disabled="openingSearch" aria-label="打开商品搜索" @click="openSearch" @keydown.enter.space.prevent="!openingSearch&&openSearch()">
            <uni-icons type="search" :size="18" color="var(--brand-muted)"/>
            <text class="market-search-placeholder">搜教材、数码、生活好物</text>
          </button>
          <button role="button" tabindex="0" class="camera-search" data-page="/pages/search/image" aria-label="拍照或选图搜索商品" @click="openPage('/pages/search/image')" @keydown.enter.space.prevent="openPage('/pages/search/image')"><uni-icons type="camera" :size="20" color="var(--brand-ink)"/></button>
        </view>
        <view v-else class="my-feed-intro"><text>我的发布</text></view>
        <button role="button" tabindex="0" class="quick-publish" data-page="/pages/publish/index" @click="openPage('/pages/publish/index')" aria-label="发布闲置" @keydown.enter.space.prevent="openPage('/pages/publish/index')"><uni-icons type="plusempty" :size="19" color="currentColor"/><text>发布</text></button>
      </view>
    </view>
    <CampaignHero v-if="!departmentEnabled&&feedMode==='all'" class="market-campaign" :active="pageVisible" />
    <view v-if="!departmentEnabled&&feedMode==='all'" class="category-panel">
      <view class="category-rail">
        <button role="button" tabindex="0" v-for="category in featuredCategories" :key="category.id" :class="['category-item', String(categoryId)===String(category.id)&&'is-selected']" :aria-pressed="String(categoryId)===String(category.id)" @click="selectCategory(category.id)" @keydown.enter.space.prevent="selectCategory(category.id)">
          <view class="category-art"><CategoryThumbnail :category="category" /></view>
          <text class="category-label">{{category.name}}</text>
        </button>
        <button role="button" tabindex="0" class="category-item category-menu" data-page="/pages/home/categories" aria-label="浏览全部分类" @click="openCategories" @keydown.enter.space.prevent="openCategories">
          <view class="category-art"><uni-icons type="list" :size="23" color="var(--brand-ink)"/></view>
          <text class="category-label">全部分类</text>
        </button>
      </view>
    </view>

    <view v-if="!departmentEnabled&&feedMode==='all'" class="market-feed">
      <view class="feed-toolbar">
        <view class="feed-heading">
          <text class="feed-title" role="heading" aria-level="2">{{selectedCategoryLabel||'全部商品'}}</text>
          <button role="button" tabindex="0" v-if="categoryId" class="clear-category" aria-label="清除分类" @click="selectCategory('')" @keydown.enter.space.prevent="selectCategory('')"><uni-icons type="closeempty" :size="15" color="var(--brand-muted)"/></button>
        </view>
        <view class="feed-sorts">
          <button role="button" tabindex="0" :class="['feed-sort', sort===0 && 'is-active']" aria-label="按最新排序" :aria-pressed="sort===0" @click="setSort(0)" @keydown.enter.space.prevent="setSort(0)">最新</button>
          <button role="button" tabindex="0" :class="['feed-sort', sort!==0 && 'is-active']" :aria-label="sort===2?'价格从高到低':sort===1?'价格从低到高':'按价格排序'" :aria-pressed="sort!==0" @click="setSort(sort===1?2:1)" @keydown.enter.space.prevent="setSort(sort===1?2:1)">
            <text>价格</text><uni-icons :type="sort===2?'arrow-down':'arrow-up'" :size="12" color="currentColor" />
          </button>
          <button role="button" tabindex="0" :class="['filter-toggle', hasAppliedFilters && 'filter-applied']" aria-label="筛选商品" :aria-expanded="filtersOpen" @click="openFilters" @keydown.enter.space.prevent="openFilters"><uni-icons type="settings" :size="19" color="currentColor"/><view v-if="hasAppliedFilters" class="filter-dot" /></button>
        </view>
      </view>
      <button role="button" tabindex="0" v-if="hasAppliedFilters" class="applied-filter" aria-label="清除价格和标签筛选" :disabled="loading" @click="clearMarketFilters" @keydown.enter.space.prevent="!loading&&clearMarketFilters()">
        <text>{{appliedFilterLabel}}</text><uni-icons type="closeempty" :size="14" color="currentColor"/>
      </button>
      <view v-if="appliedKeyword&&!loading&&!error" class="search-result-summary"><text>“{{appliedKeyword}}”的搜索结果</text><text>{{total}} 件</text></view>
      <StatePanel v-if="error" state="error" title="商品加载失败" action-text="重试" @action="refresh" />
      <view v-if="loading&&!goods.length" class="goods-grid market-skeleton" role="status" aria-label="正在加载商品">
        <view v-for="slot in 4" :key="slot" class="market-skeleton-card" aria-hidden="true"><view/><view/><view/></view>
      </view>
      <StatePanel v-else-if="!goods.length&&!error" title="暂无商品" :action-text="categoryId||hasAppliedFilters?'清除筛选重搜':'查看全部商品'" @action="broadenSearch" />
      <view v-if="goods.length" class="goods-grid">
        <GoodsCard v-for="item in goods" :key="item.id" data-page="/pages/goods/detail" :goods="item" :viewer-id="auth.accessToken ? auth.user?.id : ''" @select="openPage('/pages/goods/detail?id='+$event.id)" />
      </view>
      <button role="button" tabindex="0" v-if="hasMore" class="load-more-button" :loading="loading" :disabled="loading" @click="loadMore" @keydown.enter.space.prevent="!loading&&loadMore()">{{loading?'加载中':'加载更多'}}<uni-icons v-if="!loading" type="arrow-down" :size="14" color="var(--brand-muted)"/></button>
    </view>

    <uni-popup ref="filterPopup" class="market-filter-popup" type="bottom" background-color="transparent" :safe-area="false" @change="filterVisibilityChanged">
      <view class="filter-sheet">
        <view class="sheet-handle" />
        <view class="filter-sheet-heading"><view><text class="sheet-title">筛选</text></view><button role="button" tabindex="0" class="sheet-close" @click="closeFilters" aria-label="关闭筛选" @keydown.enter.space.prevent="closeFilters"><uni-icons type="closeempty" :size="22" color="var(--brand-muted)" /></button></view>
        <view class="price-range"><view class="price-field"><text class="price-field-label">最低价格</text><uni-easyinput v-model="minPrice" type="digit" prefix-icon="wallet" placeholder="不限" :maxlength="12" :input-border="false" primary-color="var(--brand-accent)" /></view><text class="range-separator">—</text><view class="price-field"><text class="price-field-label">最高价格</text><uni-easyinput v-model="maxPrice" type="digit" prefix-icon="wallet" placeholder="不限" :maxlength="12" :input-border="false" primary-color="var(--brand-accent)" /></view></view>
        <TagPicker v-model="draftTags" :tags="tags" :loading="tagsLoading" :error="tagsError" :disabled="loading" @retry="loadTags" />
        <text v-if="filterError" class="filter-error">{{filterError}}</text>
        <view class="filter-sheet-actions"><button role="button" tabindex="0" class="sheet-reset" :disabled="loading" @click="resetFilters" @keydown.enter.space.prevent="!loading&&resetFilters()">重置</button><button role="button" tabindex="0" class="sheet-apply" :loading="loading" :disabled="loading" @click="applyFilters" @keydown.enter.space.prevent="!loading&&applyFilters()">查看结果</button></view>
      </view>
    </uni-popup>
  </view>
</template>
<script setup>
import {loadCategoryTree} from '../../lib/category-data.mjs';
import { ref, computed, watch } from 'vue';
import { onShow, onHide, onTabItemTap, onReachBottom, onPullDownRefresh } from '@dcloudio/uni-app';
import { auth, request, query } from '../../lib/api';
import { pageAccount } from '../../lib/page-session.mjs';
import { marketEntryVersion, takeMarketCategory } from '../../lib/home-navigation.mjs';
import { priceRangeError, flattenCategories } from '../../lib/form-validation.mjs';
import StatePanel from '../../components/StatePanel.vue';
import TagPicker from '../../components/TagPicker.vue';
import GoodsCard from '../../components/GoodsCard.vue';
import CampaignHero from '../../components/CampaignHero.vue';
import CategoryThumbnail from '../../components/CategoryThumbnail.vue';
import DepartmentHome from '@campus/department-home';
const webPortal=typeof __CAMPUS_WEB__!=='undefined'&&__CAMPUS_WEB__;
const departmentEnabled=webPortal||typeof window!=='undefined'&&typeof document!=='undefined';
import { availableTags, selectedTagIds } from '../../lib/catalog-tags.mjs';
const keyword=ref(''),categoryId=ref(''),categories=ref([]),goods=ref([]),minPrice=ref(''),maxPrice=ref(''),sort=ref(0),loading=ref(false),error=ref(''),page=ref(0),hasMore=ref(false),filterError=ref(''),filterPopup=ref(null),filtersOpen=ref(false),appliedPrice=ref({min:'',max:''});
const tags=ref([]),draftTags=ref([]),appliedTags=ref([]),tagsLoading=ref(false),tagsError=ref('');
const hasAppliedFilters=computed(()=>hasAppliedPrice.value||appliedTags.value.length>0);
const appliedFilterLabel=computed(()=>[hasAppliedPrice.value?appliedPriceLabel.value:'',...appliedTags.value.map(id=>tags.value.find(t=>String(t.id)===String(id))?.name||'已选标签')].filter(Boolean).join(' · '));
const appliedKeyword=ref(''),total=ref(0);
const feedMode=ref('all'),pageVisible=ref(false);
const featuredCategories=computed(()=>categories.value.filter(category=>!category.name.includes(' / ')).slice(0,4));
const videoPosts=ref([]);
const publicationsActive=computed(()=>pageVisible.value&&feedMode.value==='mine');
const openingSearch=ref(false),openingDestination=ref(false);
let searchNavigationVersion=0;
function openSearch(){
  if(!pageVisible.value||openingSearch.value||openingDestination.value)return;
  const navigation=++searchNavigationVersion;
  openingSearch.value=true;
  uni.navigateTo({url:'/pages/search/index',fail:()=>{
    if(navigation!==searchNavigationVersion||!pageVisible.value)return;
    openingSearch.value=false;
    uni.showToast({title:'搜索页暂时未打开，请重试',icon:'none'});
  }});
}
function openPage(path){
  if(!pageVisible.value||openingSearch.value||openingDestination.value)return;
  const navigation=++searchNavigationVersion;openingDestination.value=true;
  const fail=()=>{if(navigation===searchNavigationVersion&&pageVisible.value){openingDestination.value=false;uni.showToast({title:'页面暂未打开，请重试',icon:'none'});}};
  try{uni.navigateTo({url:path,fail});}catch{fail();}
}
let requestVersion=0,appliedQuery=null,resumeQuery=null,filterRevision=0,hasLoaded=false,loadingPage=-1;
let lastMarketEntry=marketEntryVersion();
const selectedCategoryLabel=computed(()=>categoryId.value?(categories.value.find(category=>String(category.id)===String(categoryId.value))?.name||'所选分类'):'');
let categoryVersion=0,tagVersion=0,tagsLoaded=false,videoRequestVersion=0,videoTimer=null;
const feedContext=()=>JSON.stringify([pageAccount(auth),auth.user?.campusId??'']);
const hasAppliedPrice=computed(()=>appliedPrice.value.min!==''||appliedPrice.value.max!=='');
const appliedPriceLabel=computed(()=>{const {min,max}=appliedPrice.value;return min!==''&&max!==''?'¥'+min+' – ¥'+max:min!==''?'¥'+min+' 以上':'¥'+max+' 以内';});
async function load(reset=true,priceRange=appliedPrice.value,tagFilter=appliedTags.value,restoredQuery=null,keepRows=false){
  if(feedMode.value!=='all'||!reset&&(loading.value||!appliedQuery))return false;
  const querySnapshot=reset?(restoredQuery||{status:'APPROVED',tags:tagFilter.join(','),keyword:keyword.value.trim(),categoryId:categoryId.value,minPrice:priceRange.min,maxPrice:priceRange.max,size:24,sortBy:sort.value?'price':'createdAt',sortDirection:sort.value===1?'ASC':'DESC'}):appliedQuery;
  const version=++requestVersion,requestedPage=reset?0:page.value+1,context=feedContext();
  const current=()=>version===requestVersion&&context===feedContext();
  loading.value=true;loadingPage=requestedPage;error.value='';
  if(reset){resumeQuery=querySnapshot;if(!keepRows){goods.value=[];page.value=0;hasMore.value=false;appliedQuery=null;hasLoaded=false;}}
  try{
    const result=await request('/goods'+query({...querySnapshot,page:requestedPage}));
    if(!current())return false;
    if(!Array.isArray(result?.content)||typeof result.last!=='boolean')throw new Error('商品分页数据不完整，请重新加载');
    goods.value=reset?result.content||[]:[...goods.value,...(result.content||[])];
    page.value=requestedPage;hasMore.value=result.last===false;appliedQuery=querySnapshot;hasLoaded=true;
    if(reset){appliedKeyword.value=querySnapshot.keyword;total.value=Number(result.totalElements)||0;appliedTags.value=querySnapshot.tags?querySnapshot.tags.split(','):[];appliedPrice.value={min:querySnapshot.minPrice,max:querySnapshot.maxPrice};}
    return true;
  }catch(e){if(current())error.value=e.message;return false;}
  finally{if(current()){loading.value=false;loadingPage=-1;}}
}
async function refresh(){
  if(feedMode.value!=='all')return false;
  const results=await Promise.all([loadCategories(true),tagsLoaded||filtersOpen.value||appliedTags.value.length?loadTags(true):null,load(true,appliedPrice.value,appliedTags.value,appliedQuery||resumeQuery,true)]);
  scheduleVideoPosts();
  return results[2];
}
let pullVersion=0,pulling=false;
async function pullRefresh(){
  if(!pageVisible.value||filtersOpen.value||loading.value){uni.stopPullDownRefresh();return;}
  const version=++pullVersion;pulling=true;
  try{await refresh();}finally{if(version===pullVersion){pulling=false;uni.stopPullDownRefresh();}}
}
function search(event){
  // 键盘确认携带当前输入值，不能依赖组件 v-model 更新的先后顺序。
  if(typeof event?.value==='string')keyword.value=event.value;
  return load(true);
}
function broadenSearch(){
  const hadFilters=!!categoryId.value||hasAppliedFilters.value;
  categoryId.value='';draftTags.value=[];minPrice.value='';maxPrice.value='';
  if(!hadFilters)keyword.value='';
  return load(true,{min:'',max:''},[]);
}
function isAllGoodsQuery(value){
  return value&&!value.categoryId&&!value.keyword&&!value.tags&&value.minPrice===''&&value.maxPrice===''&&value.sortBy==='createdAt';
}
function showAllGoods(){
  const alreadyLoadingAll=loading.value&&loadingPage===0&&isAllGoodsQuery(resumeQuery);
  feedMode.value='all';categoryId.value='';keyword.value='';appliedKeyword.value='';sort.value=0;
  minPrice.value='';maxPrice.value='';draftTags.value=[];appliedTags.value=[];appliedPrice.value={min:'',max:''};filterError.value='';
  if(filtersOpen.value)closeFilters();
  uni.pageScrollTo({scrollTop:0,duration:0});
  // A tab tap can follow onShow for the same initial query. Reuse that in-flight request.
  if(alreadyLoadingAll)return false;
  return load(true,{min:'',max:''},[]);
}
function clearSearch(){keyword.value='';search();}
function selectCategory(id){if(categoryId.value===id&&!error.value)return;categoryId.value=id;return search();}
function setSort(value){
  if(sort.value===value&&!error.value)return;
  sort.value=value;
  return load(true,appliedPrice.value,appliedTags.value,null,true);
}
function loadMore(){return load(false);}
function openCategories(){
  const selected=categoryId.value;
  openPage('/pages/home/categories'+(selected?'?selected='+encodeURIComponent(selected):''));
}
function clearMarketFilters(){return load(true,{min:'',max:''},[]);}
function openFilters(){
  filterRevision++;
  draftTags.value=selectedTagIds(appliedTags.value,tags.value);loadTags();
  minPrice.value=appliedPrice.value.min;maxPrice.value=appliedPrice.value.max;filterError.value='';
  filterPopup.value?.open();
}
function closeFilters(){filterPopup.value?.close();}
function restoreTabs(){uni.showTabBar({animation:false,fail:()=>{/* 路由切换期间可能已离开底栏页面，返回时由 onShow 再恢复。 */}});}
function filterVisibilityChanged(event){
  filtersOpen.value=event.show;
  if(event.show){uni.hideTabBar({animation:false,fail:()=>{/* H5 返回转场时底栏可能尚未恢复，筛选面板已覆盖底栏。 */}});}
  else{
    filterRevision++;
    restoreTabs();
    minPrice.value=appliedPrice.value.min;maxPrice.value=appliedPrice.value.max;filterError.value='';
  }
}
async function applyFilters(){
  filterError.value=priceRangeError(minPrice.value,maxPrice.value);
  if(filterError.value)return;
  const revision=filterRevision;
  const success=await load(true,{min:minPrice.value,max:maxPrice.value},selectedTagIds(draftTags.value,tags.value));
  if(success&&revision===filterRevision&&filtersOpen.value)closeFilters();
  else if(!success&&revision===filterRevision&&filtersOpen.value&&error.value)filterError.value=error.value;
}
async function resetFilters(){
  minPrice.value='';maxPrice.value='';draftTags.value=[];filterError.value='';
  const revision=filterRevision;
  const success=await load(true,{min:'',max:''},[]);
  if(success&&revision===filterRevision&&filtersOpen.value)closeFilters();
  else if(!success&&revision===filterRevision&&filtersOpen.value&&error.value)filterError.value=error.value;
}
async function loadCategories(force=false){
  const version=++categoryVersion,context=feedContext();
  const current=()=>version===categoryVersion&&context===feedContext();
  try{const rows=flattenCategories(await loadCategoryTree(force===true),'',true);if(current())categories.value=rows;}
  catch{/* 分类独立页提供重试。 */}
}
async function loadTags(force=false){
  if(tagsLoading.value||tagsLoaded&&!tagsError.value&&force!==true)return;
  const version=++tagVersion,context=feedContext(),current=()=>version===tagVersion&&context===feedContext();
  tagsLoading.value=true;tagsError.value='';
  try{const rows=availableTags(await request('/tags'));if(current()){tags.value=rows;draftTags.value=selectedTagIds(draftTags.value,tags.value);tagsLoaded=true;}}
  catch(e){if(current())tagsError.value=e.message;}
  finally{if(current())tagsLoading.value=false;}
}
async function loadVideoPosts(){
  const version=++videoRequestVersion;
  try{const result=await request('/posts'+query({page:0,size:8}));if(version!==videoRequestVersion)return;videoPosts.value=Array.isArray(result?.content)?result.content.filter(post=>post?.videoUrl).slice(0,6):[];}
  catch{if(version===videoRequestVersion)videoPosts.value=[];}
}
function scheduleVideoPosts(){
  if(!webPortal)return;
  if(videoTimer)clearTimeout(videoTimer);
  videoTimer=setTimeout(()=>{videoTimer=null;if(pageVisible.value&&feedMode.value==='all')loadVideoPosts();},120);
}
function invalidateRequests(){if(videoTimer){clearTimeout(videoTimer);videoTimer=null;}requestVersion++;categoryVersion++;tagVersion++;videoRequestVersion++;filterRevision++;loading.value=false;loadingPage=-1;tagsLoading.value=false;}
watch(feedContext,()=>{
  searchNavigationVersion++;openingSearch.value=false;openingDestination.value=false;
  invalidateRequests();resumeQuery=appliedQuery||resumeQuery;appliedQuery=null;hasLoaded=false;
  goods.value=[];page.value=0;hasMore.value=false;error.value='';total.value=0;appliedKeyword.value='';
  categories.value=[];tags.value=[];tagsLoaded=false;videoPosts.value=[];tagsError.value='';
  const version=requestVersion;
  // 登录状态可能在同一轮依次更新令牌与用户资料，等状态稳定后只查询一次。
  Promise.resolve().then(()=>{if(pageVisible.value&&feedMode.value==='all'&&version===requestVersion){loadCategories();if(appliedTags.value.length)loadTags();scheduleVideoPosts();load(true,appliedPrice.value,appliedTags.value,resumeQuery);}});
},{flush:'sync'});
function ensurePublicFeed(){
  loadCategories();if(appliedTags.value.length)loadTags();scheduleVideoPosts();
  if(!hasLoaded&&!loading.value)return load(true,appliedPrice.value,appliedTags.value,resumeQuery);
}
function setFeedMode(event){
  if(event?.currentIndex!==0&&event?.currentIndex!==1)return;
  const next=event.currentIndex===1?'mine':'all';
  if(next===feedMode.value)return;
  invalidateRequests();if(filtersOpen.value)closeFilters();
  feedMode.value=next;
  if(pageVisible.value&&next==='all')return ensurePublicFeed();
}
onShow(()=>{
  pageVisible.value=true;searchNavigationVersion++;openingSearch.value=false;openingDestination.value=false;if(!filtersOpen.value)restoreTabs();
  const entry=marketEntryVersion();
  const selected=takeMarketCategory();
  if(selected!==undefined){
    lastMarketEntry=entry;
    if(String(selected)!==String(categoryId.value)||error.value){
      loadCategories();
      return selectCategory(selected);
    }
  }
  if(entry!==lastMarketEntry){lastMarketEntry=entry;loadCategories();return showAllGoods();}
  if(feedMode.value==='all')return ensurePublicFeed();
});
onTabItemTap(()=>{lastMarketEntry=marketEntryVersion();loadCategories();return showAllGoods();});
onReachBottom(()=>!webPortal&&pageVisible.value&&hasMore.value&&!loading.value&&!error.value?loadMore():false);
onPullDownRefresh(pullRefresh);
onHide(()=>{if(videoTimer){clearTimeout(videoTimer);videoTimer=null;}if(pulling){pulling=false;pullVersion++;uni.stopPullDownRefresh();}pageVisible.value=false;searchNavigationVersion++;openingSearch.value=false;openingDestination.value=false;invalidateRequests();if(filtersOpen.value)closeFilters();});
</script>
<style scoped>
.home-page{max-width:600px;min-height:100%;padding:0 0 24px;background:var(--brand-paper)}
.discovery-panel,.category-panel,.feed-toolbar{background:var(--brand-paper)}
.discovery-panel{padding:10px 12px 4px}
.search-row,.market-search-field,.market-search,.camera-search,.quick-publish{display:flex;align-items:center}
.search-row{gap:8px}
.market-search-field{flex:1;min-width:0;background:var(--brand-fill);border-radius:10px}
.home-page :is(.market-search,.camera-search,.quick-publish){min-height:44px;margin:0;border:0;line-height:1.25}
.home-page .market-search{flex:1;min-width:0;gap:8px;justify-content:flex-start;padding:0 8px 0 10px;background:transparent}
.market-search-placeholder{overflow:hidden;font-size:14px;color:var(--brand-muted);text-overflow:ellipsis;white-space:nowrap}
.home-page .camera-search{flex:0 0 44px;width:44px;padding:0;justify-content:center;background:transparent}
.home-page .camera-search::before{position:absolute;left:0;width:1px;height:19px;background:var(--brand-line);content:''}
.home-page .quick-publish{flex:none;gap:3px;min-width:60px;padding:0 8px;justify-content:center;border-radius:10px;background:transparent;color:var(--brand-accent-ink);font-size:13px;font-weight:650}
.my-feed-intro{flex:1;font-size:19px;font-weight:700}
.home-page :deep(.market-campaign){width:calc(100% - 24px);height:auto;aspect-ratio:16/9;max-height:none;margin:5px 12px 4px;border-radius:10px}
.category-panel{padding:8px 12px 0}
.category-rail{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px;min-height:66px}
.home-page .category-item{display:grid;justify-items:center;align-content:center;gap:4px;width:100%;min-width:0;min-height:66px;margin:0;padding:2px 0 3px;border-radius:9px;background:transparent;color:var(--brand-ink);line-height:1.25;font-weight:550}
.home-page .category-item.is-selected{background:transparent;color:var(--brand-accent-ink)}
.category-art{display:grid;place-items:center;width:38px;height:38px}
.category-art :deep(.category-thumbnail){width:40px;height:38px}
.category-menu{grid-column:5}
.category-menu .category-art{background:transparent}
.category-label{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}
.feed-toolbar{min-height:50px;display:flex;align-items:center;justify-content:space-between;gap:4px;padding:0 8px 0 12px}
.feed-heading,.feed-sorts{display:flex;align-items:center;min-width:0}
.feed-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:17px;font-weight:750;color:var(--brand-ink);line-height:1.3}
.feed-sorts{flex:none}
.home-page :is(.feed-sort,.filter-toggle,.clear-category){display:flex;gap:2px;align-items:center;justify-content:center;min-width:44px;min-height:44px;margin:0;padding:0 4px;border-radius:7px;background:transparent;color:var(--brand-muted);font-size:13px;line-height:1.1}
.home-page .feed-sort.is-active,.home-page .filter-toggle.filter-applied{color:var(--brand-accent-ink);font-weight:700}
.filter-dot{position:absolute;right:9px;top:9px;width:6px;height:6px;border-radius:50%;background:var(--brand-accent)}
.home-page :is(.market-search,.camera-search,.category-item,.feed-sort,.filter-toggle,.clear-category):active{background:var(--brand-fill)}
.home-page .applied-filter{display:flex;align-items:center;gap:6px;max-width:calc(100% - 24px);min-height:44px;margin:4px 12px 0;padding:4px 10px;border-radius:8px;background:var(--brand-accent-soft);color:var(--brand-accent-ink);font-size:13px;text-align:left;line-height:1.3}
.home-page .applied-filter>text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.search-result-summary{display:flex;justify-content:space-between;gap:8px;padding:4px 12px;font-size:13px;color:var(--brand-muted)}
.goods-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px 10px;padding:4px 12px 0}
.home-page .goods-grid :deep(.goods-card),.market-skeleton-card{box-sizing:border-box;padding:0;border:0;border-radius:0;background:transparent;box-shadow:none}
.home-page .goods-grid :deep(.goods-photo-wrap){height:auto;padding:0;aspect-ratio:4/3;border-radius:3px}
.home-page .goods-grid :deep(.goods-copy){padding:8px 0 0}
.home-page .goods-grid :deep(.goods-name){display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:14px;line-height:20px}
.home-page .goods-grid :deep(.goods-price){font-size:17px;line-height:22px;font-weight:750;color:var(--brand-accent-ink)}
.home-page .goods-grid :deep(.goods-price-row){margin-top:3px}
.market-skeleton-card>view{border-radius:5px;background:var(--brand-fill)}
.market-skeleton-card>view:first-child{aspect-ratio:4/3;border-radius:7px}
.market-skeleton-card>view:nth-child(2){width:70%;height:12px;margin:11px 4px 8px}
.market-skeleton-card>view:nth-child(3){width:36%;height:14px;margin:0 4px 7px}
.home-page .load-more-button{display:flex;align-items:center;justify-content:center;gap:8px;margin:12px auto 0;min-height:44px;padding:6px 20px;border-radius:8px;background:var(--brand-paper);color:var(--brand-muted);font-size:14px}
.home-page :deep(.market-filter-popup){z-index:1000}
.filter-sheet{max-width:600px;margin:auto;box-sizing:border-box;padding:8px 16px calc(16px + env(safe-area-inset-bottom));background:var(--brand-paper);border-radius:18px 18px 0 0;max-height:82vh;max-height:82dvh;overflow-y:auto;overscroll-behavior:contain}
.sheet-handle{width:32px;height:4px;border-radius:4px;background:var(--brand-line);margin:0 auto 6px}
.filter-sheet-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
.sheet-title{color:var(--brand-ink);font-weight:750;font-size:19px}
.home-page .sheet-close{display:grid;place-items:center;min-width:44px;min-height:44px;padding:0;margin:0;background:var(--brand-fill);border-radius:50%}
.price-range{display:flex;align-items:center;gap:10px}
.price-field{flex:1;min-width:0}
.price-field-label{display:block;font-size:14px;color:var(--brand-ink);margin-bottom:5px}
.range-separator{margin-top:22px;color:var(--brand-muted)}
.filter-error{display:block;font-size:13px;color:var(--brand-danger);margin:10px 0}
.filter-sheet-actions{display:flex;gap:8px;margin-top:16px;position:sticky;bottom:0;background:var(--brand-paper);padding:6px 0 2px}
.home-page .filter-sheet-actions button{flex:1;margin:0;min-height:46px;padding:8px;border-radius:10px;font-size:15px}
.home-page .sheet-reset{background:var(--brand-fill);color:var(--brand-ink)}
.home-page .sheet-apply{background:var(--brand-accent);color:var(--brand-paper)}
</style>




