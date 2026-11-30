<template><uni-tag :text="text" :circle="true" :custom-style="tagStyle" /></template>
<script setup>
import { computed } from 'vue';
const props=defineProps({text:{type:String,default:''},tone:{type:String,default:'neutral'}});
const colors={neutral:['#f3f4f7','#525866'],warning:['#fff6d8','#785c18'],success:['#eef7f2','#226348'],danger:['#fff2ee','#95452f'],info:['#f0f5fb','#325c86']};
const tagStyle=computed(()=>{const [background,color]=colors[props.tone]||colors.neutral;return 'background-color:'+background+';border-color:'+background+';color:'+color+';font-size:14px;font-weight:500;padding:4px 10px;line-height:20px;white-space:normal;cursor:default;';});
</script>