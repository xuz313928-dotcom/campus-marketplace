<template>
  <view class="my-works-panel">
    <StatePanel v-if="!auth.accessToken" title="登录后查看我的动态" icon="person" action-text="登录 / 注册" @action="go('/pages/auth/index')"/>
    <StatePanel v-else-if="loading" state="loading" title="正在加载我的动态"/>
    <StatePanel v-else-if="error" state="error" title="我的动态暂未加载" :description="error" action-text="重新加载" @action="load"/>
    <slot v-else-if="page>=0&&!items.length" name="empty">
        <StatePanel icon="images" title="还没有发布动态" action-text="发布第一条动态" @action="emit('publish')"/>
      </slot>
    <template v-else>
      <view class="my-works-grid"><CommunityPostCard v-for="post in items" :key="post.id" :post="post" mine @open="openPost"/></view>
      <ListPager v-if="items.length" :count="items.length" :total="total" :has-more="hasMore" :loading="loadingMore" :error="moreError" @more="loadMore"/>
    </template>
  </view>
</template>
<script setup>
import {watch,onBeforeUnmount} from 'vue';
import {auth,request,query,go} from '../lib/api';
import {pageAccount} from '../lib/page-session.mjs';
import {usePagedList} from '../lib/paged-list.mjs';
import CommunityPostCard from './CommunityPostCard.vue';
import StatePanel from './StatePanel.vue';
import ListPager from './ListPager.vue';
const props=defineProps({active:{type:Boolean,default:true}});
const emit=defineEmits(['open','publish']);
const account=()=>auth.user?.id&&pageAccount(auth)?JSON.stringify([pageAccount(auth),auth.user.id,auth.user.campusId??'']):'';
const works=usePagedList({request,path:page=>'/posts/user/'+encodeURIComponent(auth.user.id)+query({page,size:12}),account});
const {items,total,page,hasMore,loading,loadingMore,error,moreError}=works;
let alive=true,activationVersion=0;
function load(){if(!alive||!props.active||!account())return Promise.resolve(false);return works.reload();}
function loadMore(){if(!alive||!props.active||!account())return Promise.resolve(false);return works.more();}
function openPost(post){if(alive&&props.active&&account())emit('open',post);}
watch([()=>props.active,account],([active,currentAccount],previous)=>{
 const version=++activationVersion;
 works.cancel(!previous||currentAccount!==previous[1]||!currentAccount);
 if(active&&currentAccount)Promise.resolve().then(()=>{if(alive&&props.active&&version===activationVersion)return load();});
},{immediate:true,flush:'sync'});
onBeforeUnmount(()=>{alive=false;activationVersion++;works.cancel(true);});
</script>
<style scoped>
.my-works-panel{min-width:0}.my-works-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:28px 24px}.my-works-panel :deep(.state-panel){border:0;border-radius:0;box-shadow:none;min-height:220px}.my-works-panel :deep(.post-card-title){font-size:18px;line-height:1.5;letter-spacing:0;font-weight:600}.my-works-panel :deep(.post-card-footer){padding-top:12px}.my-works-panel :deep(.post-text-art){padding:24px}.my-works-panel :deep(.post-card-body){font-size:20px;line-height:1.6}.my-works-panel :deep(.post-card-flags){top:10px;left:10px}.my-works-panel :deep(.post-card-flags text){font-size:14px;padding:4px 8px}
@media(max-width:767px){.my-works-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:24px 14px}.my-works-panel :deep(.post-card-title){font-size:16px}.my-works-panel :deep(.post-card-body){font-size:17px;-webkit-line-clamp:4}.my-works-panel :deep(.post-text-art){padding:16px}.my-works-panel :deep(.state-panel){min-height:220px}}
</style>
