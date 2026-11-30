<template>
 <view v-if="count>1" class="gallery-navigation" role="group" aria-label="切换图片">
  <button class="gallery-arrow" aria-label="上一张图片" role="button" tabindex="0" @click.stop="step(-1)" @keydown.enter.space.prevent.stop="step(-1)">
   <uni-icons type="left" size="19" color="currentColor" aria-hidden="true"/>
  </button>
  <button class="gallery-arrow" aria-label="下一张图片" role="button" tabindex="0" @click.stop="step(1)" @keydown.enter.space.prevent.stop="step(1)">
   <uni-icons type="right" size="19" color="currentColor" aria-hidden="true"/>
  </button>
 </view>
</template>

<script setup>
import {campaignIndex} from '../lib/campaign.mjs';

const props=defineProps({index:Number,count:Number});
const emit=defineEmits(['change']);

function step(direction){
 emit('change',campaignIndex(props.index,props.count,direction));
}
</script>

<style scoped>
.gallery-navigation{position:absolute;inset:0;z-index:1;display:flex;align-items:center;justify-content:space-between;padding:0 8px;pointer-events:none}
.gallery-navigation .gallery-arrow{box-sizing:border-box;display:grid;place-items:center;flex:0 0 44px;width:44px;height:44px;min-height:44px;margin:0;padding:0;border:1px solid rgb(255 255 255 / 60%);border-radius:50%;background:rgb(24 24 26 / 70%);color:#fff;line-height:1;pointer-events:auto;cursor:pointer}
.gallery-arrow::after{border:0}
.gallery-arrow :deep(.uni-icons){line-height:1}
.gallery-arrow:focus-visible{outline:2px solid var(--brand-accent);outline-offset:2px}
@media(hover:hover){.gallery-navigation .gallery-arrow:hover{background:rgb(24 24 26 / 90%)}}
</style>
