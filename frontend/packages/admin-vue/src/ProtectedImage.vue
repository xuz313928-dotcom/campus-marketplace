<template>
  <div class="protected-image">
    <el-image v-if="resolved&&!error" :src="resolved" :preview-src-list="[resolved]" fit="cover" @error="error='图片加载失败'"/>
    <el-button v-else-if="error" link type="danger" @click="load">{{error}}，点击重试</el-button>
    <span v-else class="muted">图片加载中…</span>
  </div>
</template>
<script setup lang="ts">
import {ref,watch,onBeforeUnmount} from 'vue'
import {session} from './api'
import {acquireImage} from './protected-media'
const props=defineProps<{src:string}>()
const resolved=ref(''),error=ref('');let version=0,current:ReturnType<typeof acquireImage>|undefined
async function load(){const revision=++version;current?.release();current=undefined;resolved.value='';error.value='';if(!props.src){error.value='图片地址不可用';return}const lease=acquireImage(props.src);current=lease;try{const url=await lease.promise;if(revision===version)resolved.value=url}catch(e){if(revision===version)error.value=(e as Error).message||'图片加载失败'}}
watch(()=>[props.src,session.value?.accessToken,session.value?.userInfo?.id],load,{immediate:true})
onBeforeUnmount(()=>{version++;current?.release()})
</script>
<style scoped>
.protected-image{display:inline-flex;width:160px;height:130px;max-width:100%;align-items:center;justify-content:center;vertical-align:middle;background:var(--brand-fill);border-radius:12px;overflow:hidden}.protected-image .el-image{width:100%;height:100%}.protected-image .el-button{white-space:normal;padding:12px;font-size:12px}
</style>
