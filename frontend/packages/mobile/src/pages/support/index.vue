<template>
  <view class="page support-redirect">
    <StatePanel :state="redirectError?'error':'loading'" :title="redirectError?'暂时无法打开咨询':'正在进入助手与客服'" :description="redirectError" :action-text="redirectError?(target?'重新打开':'打开助手首页'):''" compact @action="retry"/>
  </view>
</template>
<script setup>
import { ref } from 'vue';
import { onLoad,onShow,onHide,onUnload } from '@dcloudio/uni-app';
import StatePanel from '../../components/StatePanel.vue';
import { resolveSupportRoute,supportEntryPath } from '../../lib/support-client.mjs';

const target=ref(''),redirectError=ref(''),opening=ref(false);
let visible=false,alive=true,version=0;
onLoad(options=>{
  version++;opening.value=false;
  const resolved=resolveSupportRoute(options);target.value=resolved.path;redirectError.value=resolved.error;
});
function redirect(){
  if(!alive||!visible||opening.value||!target.value)return;
  const current=++version;opening.value=true;redirectError.value='';
  uni.redirectTo({url:target.value,
    fail:()=>{if(alive&&visible&&current===version)redirectError.value='助手页面暂时没有打开，请重试。';},
    complete:()=>{if(alive&&visible&&current===version)opening.value=false;},
  });
}
function retry(){if(!target.value)target.value=supportEntryPath();redirect();}
function stop(){visible=false;version++;opening.value=false;}
onShow(()=>{visible=true;if(target.value)redirect();});
onHide(stop);
onUnload(()=>{stop();alive=false;});
</script>
<style scoped>
.support-redirect{max-width:720px;padding-top:28px;min-height:calc(100vh - 44px);background:var(--brand-canvas)}
</style>
