<template>
  <view class="article-heading" v-scroll-reveal="{key:'article-heading:'+motionKey}">
    <view v-if="category||date" class="article-heading-meta"><text v-if="category" class="article-heading-category">{{category}}</text><text v-if="date">{{date}}</text></view>
    <text class="article-heading-title" role="heading" aria-level="1">{{title}}</text>
  </view>
</template>
<script setup>
import {vScrollReveal} from '../lib/scroll-effects.mjs';
defineProps({title:{type:String,required:true},category:{type:String,default:''},date:{type:String,default:''},motionKey:{type:[String,Number],default:''}});
</script>
