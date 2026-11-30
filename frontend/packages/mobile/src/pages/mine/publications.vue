<template>
  <view class="page customer-page selling-page">
    <MyPublicationsPanel :active="pageVisible"/>
  </view>
</template>

<script setup>
import { ref } from 'vue';
import { onShow, onHide, onUnload } from '@dcloudio/uni-app';
import MyPublicationsPanel from '../../components/MyPublicationsPanel.vue';

const pageVisible=ref(false);
onShow(()=>{pageVisible.value=true;});
onHide(()=>{pageVisible.value=false;});
onUnload(()=>{pageVisible.value=false;});
</script>

<style scoped>
.selling-page{max-width:820px;box-sizing:border-box;margin:0 auto;padding:12px 14px 28px;background:var(--brand-canvas)}
.selling-page :deep(.publish-heading){margin-top:0}
@media(min-width:768px){.selling-page{padding:16px 20px 32px}}
@media(max-width:360px){.selling-page{padding:10px 10px 24px}}
</style>
