<template>
  <view class="page customer-page visual-search-page">
    <view class="image-search-header"><view><text class="heading" role="heading" aria-level="1">以图搜商品</text></view><view class="camera-mark"><uni-icons type="camera-filled" :size="30" color="var(--brand-accent-ink)"/></view></view>
    <view class="image-workspace">
      <view v-if="photo" class="query-photo"><image :src="photo" mode="aspectFit" @click="preview"/><button v-if="!loading" class="remove-query" aria-label="清除搜索图片" @click="clear"><uni-icons type="closeempty" :size="18" color="var(--brand-paper)"/></button></view>
      <view v-else class="image-dropzone"><view class="viewfinder"><uni-icons type="images" :size="46" color="var(--brand-accent-ink)"/></view><text>拍照或上传商品图片</text></view>
      <view class="image-pick-actions"><button class="take-photo" :disabled="loading||choosing" @click="choose('camera')"><uni-icons type="camera" :size="20" color="var(--brand-paper)"/><text>拍照找物</text></button><button class="select-photo" :disabled="loading||choosing" @click="choose('album')"><uni-icons type="image" :size="20" color="var(--brand-ink)"/><text>相册选图</text></button></view>
      <view v-if="loading" class="image-search-progress"><uni-icons type="refreshempty" :size="17" color="var(--brand-accent-ink)"/><text>正在寻找相似好物…</text><button @click="cancel">取消</button></view>
      <button v-if="photo&&!loading&&!choosing" class="text-search-link" @click="search">用这张图重新搜索</button>
      
    </view>
    <StatePanel v-if="error" state="error" title="这次图片搜索未完成" :description="error" action-text="重新搜索" @action="search"/>
    <view v-if="searched&&!loading&&!error" class="visual-results">
      <view class="results-title"><text>相似好物</text><text>{{goods.length}} 件</text></view>
      
      
      
      <StatePanel v-if="!goods.length" title="暂未找到相似好物"  action-text="用文字搜索" @action="go('/pages/search/index')"/>
      <view class="image-results-grid"><GoodsCard compact v-for="item in goods" :key="item.id" :goods="item" :viewer-id="auth.accessToken?auth.user?.id:''" @select="go('/pages/goods/detail?id='+$event.id)"/></view>
    </view>
    
    <button class="text-search-link" @click="go('/pages/search/index')">文字搜索 <uni-icons type="right" :size="12" color="var(--brand-muted)"/></button>
  </view>
</template>
<script setup>
import { ref,watch } from 'vue';
import { onLoad, onUnload } from '@dcloudio/uni-app';
import { auth,uploadRequest,go } from '../../lib/api';
import GoodsCard from '../../components/GoodsCard.vue';
import StatePanel from '../../components/StatePanel.vue';
const photo=ref(''),loading=ref(false),choosing=ref(false),searched=ref(false),error=ref(''),goods=ref([]),limited=ref(false),skipped=ref(0);
let revision=0,task=null;
function cancel(){revision++;task?.abort();task=null;loading.value=false;}
function clear(){cancel();photo.value='';goods.value=[];error.value='';searched.value=false;limited.value=false;skipped.value=0;}
watch([()=>auth.user?.id,()=>!!auth.accessToken,()=>auth.user?.campusId],clear,{flush:'sync'});
async function choose(source){
  if(choosing.value||loading.value)return;
  const current=++revision;choosing.value=true;
  try{
    const result=await new Promise((resolve,reject)=>uni.chooseImage({count:1,sourceType:[source],sizeType:['compressed'],success:resolve,fail:reject}));
    if(current!==revision)return;
    const path=result.tempFilePaths?.[0];if(!path)throw new Error('没有选中图片，请重试');
    let size=Number(result.tempFiles?.[0]?.size||0);
    if(!size){const info=await new Promise((resolve,reject)=>uni.getFileInfo({filePath:path,success:resolve,fail:reject}));size=info.size;}
    if(current!==revision)return;
    if(!size||size>8*1024*1024)throw new Error('请选择不超过 8MB 的图片');
    photo.value=path;await search();
  }catch(e){if(current===revision&&!String(e.errMsg||'').includes('cancel'))error.value=e.message||(source==='camera'?'无法打开相机，请允许相机权限或改用相册选图':'无法读取照片，请重新选择');}
  finally{choosing.value=false;}
}
async function search(){
  if(loading.value||!photo.value)return;
  const current=++revision;loading.value=true;error.value='';goods.value=[];searched.value=false;
  try{
    const result=await uploadRequest('/goods/image-search',{filePath:photo.value,name:'file',timeout:120000,onTask:value=>{task=value;},assertCurrent:()=>{if(current!==revision)throw new Error('图片搜索已取消');}});
    if(current!==revision)return;
    if(!Array.isArray(result?.content))throw new Error('搜索结果未完整返回，请重试');
    goods.value=result.content;limited.value=result.limited===true;skipped.value=Number(result.skipped)||0;searched.value=true;
  }catch(e){if(current===revision)error.value=e.message;}
  finally{if(current===revision){loading.value=false;task=null;}}
}
function preview(){if(photo.value)uni.previewImage({urls:[photo.value],current:photo.value});}
onLoad(()=>{uni.setNavigationBarTitle?.({title:'拍照搜好物'});});
onUnload(()=>{cancel();});
</script>
<style scoped>
.visual-search-page{max-width:960px;padding:22px 16px 35px;background:var(--brand-canvas);min-height:100%}.image-search-header{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:20px}.eyebrow{display:block;font-size:14px;color:var(--brand-accent-ink);letter-spacing:1px;margin-bottom:9px}.heading{display:block;font-size:23px;line-height:1.3;font-weight:750;color:var(--brand-ink)}.intro{display:block;font-size:14px;color:var(--brand-muted);line-height:1.6;margin-top:8px}.camera-mark{display:flex;align-items:center;justify-content:center;background:var(--brand-fill);border-radius:8px;width:60px;height:60px;flex-shrink:0}.image-workspace{background:var(--brand-paper);padding:15px;border-radius:8px;border:1px solid var(--brand-line)}.image-dropzone{padding:32px 10px;background:var(--brand-canvas);border:1px dashed var(--brand-line);display:flex;flex-direction:column;align-items:center;gap:12px;font-size:14px;color:var(--brand-accent-ink);border-radius:5px}.viewfinder{display:flex;align-items:center;justify-content:center;width:80px;height:80px;border:1px solid var(--brand-accent-line);border-radius:8px;margin-bottom:5px}.image-pick-actions{display:flex;gap:10px;margin-top:14px}.image-pick-actions button{flex:1;display:flex;align-items:center;justify-content:center;gap:7px;margin:0;min-height:44px;font-size:14px;font-weight:600;border-radius:4px;padding:8px}.take-photo{background:var(--brand-ink);color:var(--brand-paper)}.select-photo{background:var(--brand-fill);color:var(--brand-ink)}.privacy-note{display:block;text-align:center;margin-top:12px;font-size:14px;color:var(--brand-muted);line-height:1.5}.query-photo{position:relative;height:230px;background:var(--brand-canvas);border-radius:5px;overflow:hidden}.query-photo image{width:100%;height:100%}.remove-query{position:absolute;right:10px;top:10px;margin:0;padding:0;background:rgba(var(--brand-ink-rgb), 0.55);width:30px;min-height:30px;line-height:30px;border-radius:50%}.image-search-progress{display:flex;align-items:center;gap:7px;padding-top:14px;font-size:14px;color:var(--brand-accent-ink)}.image-search-progress text{flex:1}.image-search-progress button{padding:3px 5px;background:transparent;color:var(--brand-muted);font-size:14px;min-height:28px}.visual-results{margin-top:24px}.results-title{display:flex;align-items:center;justify-content:space-between;color:var(--brand-ink);font-size:18px;font-weight:700}.results-title>text:last-child{font-size:14px;font-weight:400;color:var(--brand-muted)}.results-note{display:block;font-size:14px;line-height:1.6;color:var(--brand-muted);margin:7px 0 14px}.image-results-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.photo-tips{margin:26px 4px 0;font-size:14px;color:var(--brand-muted)}.tips-heading{display:block;font-size:14px;color:var(--brand-ink);font-weight:600;margin-bottom:15px}.photo-tips>view{display:flex;gap:10px;align-items:flex-start;margin:12px 0;line-height:1.7}.tip-number{color:var(--brand-accent-ink);font-size:14px;font-weight:700}.text-search-link{display:flex;gap:5px;align-items:center;justify-content:center;background:transparent;color:var(--brand-muted);font-size:14px;margin:24px auto 0;padding:6px;min-height:35px;font-weight:400}@media(min-width:768px){.visual-search-page{padding:28px 24px}.image-workspace{max-width:540px;margin:auto}.image-results-grid{grid-template-columns:repeat(4,minmax(0,1fr))}.image-search-header{max-width:570px;margin:0 auto 24px}.photo-tips{max-width:540px;margin:26px auto 0}}
@media(max-width:767px){
.visual-search-page{padding:0 16px calc(34px + env(safe-area-inset-bottom));background:var(--brand-canvas)}
.image-search-header{padding:20px 0 14px;margin-bottom:4px}
.eyebrow{font-size:14px;margin-bottom:10px}
.heading{font-size:29px;letter-spacing:-.8px}
.intro{font-size:14px;margin-top:9px}
.camera-mark{width:72px;height:72px;border-radius:14px}
.image-workspace{padding:16px;border-radius:14px;border:1px solid var(--brand-line);box-shadow:0 5px 18px rgba(var(--brand-ink-rgb), 0.05)}
.image-dropzone{min-height:308px;padding:28px 14px;border-radius:9px;gap:13px;font-size:16px;text-align:center}
.viewfinder{width:96px;height:96px;border-radius:12px;margin-bottom:7px}
.image-pick-actions{gap:10px;margin-top:18px}
.image-pick-actions button{min-height:56px;border-radius:8px;font-size:15px}
.image-pick-actions button:active{transform:scale(.985)}
.query-photo{height:308px;border-radius:9px}
.image-search-progress{padding-top:16px;font-size:14px}
.privacy-note{margin-top:14px;font-size:14px}
.photo-tips{margin:32px 4px 0}
.tips-heading{font-size:17px;margin-bottom:17px}
.photo-tips>view{margin:14px 0;line-height:1.8;font-size:14px}
.text-search-link{margin-top:30px;font-size:14px}
}
</style>
