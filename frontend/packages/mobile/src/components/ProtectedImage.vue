<template>
  <button class="protected-image" type="button" :aria-label="error?'图片加载失败，点击重试':'查看图片大图'" @click="open">
    <image v-if="resolved&&!error" class="protected-image-content" :src="resolved" :mode="mode" @error="imageError"/>
    <view v-else class="protected-image-state">{{error?'加载失败，点此重试':'图片加载中…'}}</view>
  </button>
</template>
<script setup>
import { ref, watch, onBeforeUnmount } from 'vue';
import { auth, notify } from '../lib/api';
import { acquireImage } from '../lib/protected-media';
const props=defineProps({src:{type:String,default:''},mode:{type:String,default:'aspectFill'}});
const resolved=ref(''),error=ref('');let current,version=0;
async function load(){
  const revision=++version;current?.release();current=undefined;resolved.value='';error.value='';
  if(!props.src){error.value='图片地址不可用';return;}
  const lease=acquireImage(props.src);current=lease;
  try{const path=await lease.promise;if(revision===version)resolved.value=path;}
  catch(e){if(revision===version)error.value=e.message||'图片加载失败';}
}
function imageError(){error.value='图片加载失败';}
function open(){if(error.value){notify(error.value);load();return;}if(resolved.value)uni.previewImage({urls:[resolved.value],current:resolved.value});}
watch(()=>[props.src,auth.accessToken,auth.user?.id],load,{immediate:true});
onBeforeUnmount(()=>{version++;current?.release();});
</script>
<style scoped>
.protected-image{position:relative;overflow:hidden;background:var(--brand-fill);border:0;padding:0;border-radius:12px;display:inline-flex;align-items:center;justify-content:center;vertical-align:middle;cursor:pointer}
.protected-image-content{width:100%;height:100%}.protected-image-state{padding:8px;color:var(--brand-muted);font-size:12px;text-align:center}
</style>
