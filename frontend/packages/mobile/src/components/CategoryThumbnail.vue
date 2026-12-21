<template>
  <view class="category-thumbnail">
    <image v-if="source" :key="source" class="category-cutout" :src="source" mode="aspectFit" @error="failed(source)" />
    <view v-else class="category-generic"><uni-icons type="shop" :size="28" color="var(--brand-muted)" /></view>
  </view>
</template>
<script setup>
import { computed, ref, watch } from 'vue';
import { media } from '../lib/api';
import { categoryArtwork } from '../lib/category-artwork.mjs';
const props=defineProps({category:{type:Object,required:true}});
const failedUrls=ref([]);
const configured=computed(()=>props.category.iconUrl ? media(categoryArtwork(props.category.name,props.category.iconUrl)) : '');
const fallback=computed(()=>categoryArtwork(props.category.name));
const source=computed(()=>[configured.value,fallback.value].find(url=>url&&!failedUrls.value.includes(url))||'');
function failed(url){if(url&&!failedUrls.value.includes(url))failedUrls.value=[...failedUrls.value,url];}
watch(()=>[props.category.id,props.category.iconUrl,props.category.name],()=>{failedUrls.value=[];},{flush:'sync'});
</script>
<style scoped>
.category-thumbnail{display:flex;align-items:center;justify-content:center;width:62px;height:58px;flex:none;background:transparent}
.category-cutout{display:block;width:100%;height:100%}
.category-generic{display:flex;align-items:center;justify-content:center;width:100%;height:100%;background:transparent}
@media(max-width:360px){.category-thumbnail{width:54px;height:52px}}
</style>
