<template>
  <view class="similar-goods">
    <view class="similar-heading"><view class="similar-heading-copy"><view class="similar-title"><uni-icons type="shop" size="20" color="var(--brand-accent-ink)"/><text>相似好物</text></view></view><button class="browse-market" role="button" tabindex="0" @click="browseMarket" @keydown.enter.space.prevent="browseMarket">逛集市</button></view>
    <StatePanel v-if="loading&&!items.length" compact state="loading" title="正在找相似好物"/>
    <StatePanel v-else-if="error&&!items.length" compact state="error" title="相似好物暂未加载" :description="error" action-text="重试" @action="load"/>
    <view v-else-if="!items.length" class="similar-empty"><uni-icons type="shop" size="28" color="var(--brand-muted)"/><text>暂时没有合适的相似好物</text></view>
    <view v-else class="similar-grid"><GoodsCard v-for="item in items" :key="item.id" :goods="item" compact :viewer-id="auth.accessToken ? auth.user?.id : ''" @select="openGoods"/></view>
    <view v-if="error&&items.length" class="refresh-error"><text>刷新失败，以下为上次加载的结果：{{error}}</text><button :disabled="loading" @click="load">重试</button></view>
    <text v-if="navigationError" class="navigation-error" role="alert">{{navigationError}}</text>
    
  </view>
</template>
<script setup>
import { catalogPath } from '../web/department.mjs';
const webPortal=typeof __CAMPUS_WEB__!=='undefined'&&__CAMPUS_WEB__;
function browseMarket(){go(webPortal?catalogPath():'/pages/home/index');}
import { ref,watch,onBeforeUnmount } from 'vue';
import { auth,request,go } from '../lib/api';
import { pageAccount } from '../lib/page-session.mjs';
import GoodsCard from './GoodsCard.vue';
import StatePanel from './StatePanel.vue';
const props=defineProps({goodsId:{type:[String,Number],required:true},active:{type:Boolean,default:true},refreshKey:{type:Number,default:0}});
const items=ref([]),loading=ref(false),error=ref(''),navigating=ref(false),navigationError=ref('');
let generation=0;
const validId=value=>/^[1-9]\d*$/.test(String(value??''));
function reset(){generation++;items.value=[];loading.value=false;error.value='';navigating.value=false;navigationError.value='';}
function capture(){const version=generation,account=pageAccount(auth),id=String(props.goodsId);return {id,current:()=>props.active&&generation===version&&pageAccount(auth)===account&&String(props.goodsId)===id};}
async function load(){
  if(!props.active||!validId(props.goodsId)||loading.value)return;
  const task=capture();loading.value=true;error.value='';
  try{
    const result=await request('/goods/'+encodeURIComponent(task.id)+'/similar?limit=12');
    if(!task.current())return;
    if(!Array.isArray(result))throw new Error('推荐数据暂时无法读取，请重试');
    const seen=new Set([task.id]);
    items.value=result.filter(item=>{
      const id=String(item?.id??'');
      if(!validId(id)||seen.has(id)||item.status!=='APPROVED'||(item.stock!=null&&Number(item.stock)<=0))return false;
      seen.add(id);return true;
    }).slice(0,12);
  }catch(e){if(task.current())error.value=e.message||'加载失败，请重试';}
  finally{if(task.current())loading.value=false;}
}
function openGoods(item){
  if(!props.active||navigating.value||!items.value.includes(item)||!validId(item.id))return;
  const task=capture();navigating.value=true;navigationError.value='';
  const finish=()=>{if(task.current())navigating.value=false;};
  const fail=()=>{if(task.current())navigationError.value='暂时无法打开商品，请再试一次';finish();};
  const options={url:'/pages/goods/detail?id='+encodeURIComponent(item.id),success:finish,fail,complete:finish};
  try{
    // 推荐连逛保留返回路径；接近小程序页面栈上限时为聊天、下单留出空间。
    const depth=typeof getCurrentPages==='function'?getCurrentPages().length:1;
    if(depth>=8)uni.redirectTo(options);else uni.navigateTo(options);
  }catch{fail();}
}
watch(()=>[String(props.goodsId),props.active,props.refreshKey,pageAccount(auth)],(value,previous)=>{
  if(!previous||value[0]!==previous[0]||value[3]!==previous[3])reset();
  else{generation++;loading.value=false;navigating.value=false;navigationError.value='';}
  if(props.active)void load();
},{immediate:true,flush:'sync'});
onBeforeUnmount(reset);
</script>
<style scoped>
.similar-goods{color:var(--brand-ink)}.similar-heading{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px}.similar-heading-copy{min-width:0}.similar-title{display:flex;align-items:center;gap:6px;font-size:18px;font-weight:700}.similar-goods .browse-market{display:flex;align-items:center;gap:3px;flex-shrink:0;min-height:44px;padding:6px 0 6px 10px;background:transparent;font-size:15px;color:var(--brand-muted);line-height:1.5;margin:0}.similar-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;align-items:start}.similar-empty{display:flex;align-items:center;flex-direction:column;gap:10px;text-align:center;background:var(--brand-paper);border-radius:12px;padding:28px 16px;color:var(--brand-muted);font-size:13px}.navigation-error{display:block;margin:12px 0 0;color:var(--brand-danger);font-size:12px;line-height:1.6}@media(min-width:900px){.similar-grid{grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}.similar-title{font-size:20px}}@media(max-width:360px){.similar-grid{gap:8px}}
.refresh-error{display:flex;align-items:center;gap:8px;margin:12px 0;font-size:12px;color:var(--brand-danger);line-height:1.6}.refresh-error text{flex:1}.similar-goods .refresh-error button{min-height:32px;margin:0;padding:6px 12px;background:var(--brand-paper);border-radius:16px;font-size:12px;color:var(--brand-danger);line-height:1.5}
</style>
