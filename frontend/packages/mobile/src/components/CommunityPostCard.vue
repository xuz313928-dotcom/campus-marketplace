<template>
 <view v-scroll-reveal="scrollKey&&{key:scrollKey,stagger:true,replay:true}" class="community-post-card" :class="{'is-text':!post.images?.length&&!post.videoUrl,'is-mobile-tile':mobile}">
  <view v-if="post.videoUrl||post.images?.length" class="post-card-media" data-page="/pages/community/detail" :class="{'is-video':!!post.videoUrl}" role="link" tabindex="0" :aria-label="(post.videoUrl?'观看视频：':'查看动态：')+title" @click="emit('open',post)" @keydown.enter.prevent="emit('open',post)">
   <image v-if="post.images?.[0]&&!photoFailed" :src="editorialCover||media(post.images[0])" mode="aspectFill" lazy-load @error="onPhotoError"/>
   <view v-else class="post-media-failed"><uni-icons :type="post.videoUrl?'videocam-filled':'image'" :size="32" color="currentColor"/></view>
   <view v-if="post.videoUrl" class="post-video-mark" aria-hidden="true"><uni-icons type="videocam-filled" :size="18" color="currentColor"/></view>
  </view>
  <view v-else class="post-text-art" role="link" tabindex="0" :aria-label="'阅读动态：'+title" @click="emit('open',post)" @keydown.enter.prevent="emit('open',post)"><text class="post-card-body">{{post.content||title}}</text></view>
  <view v-if="post.isTop||post.isHot||mine&&post.status!=='APPROVED'" class="post-card-flags"><text v-if="post.isTop">置顶</text><text v-if="post.isHot">热门</text><text v-if="mine&&post.status!=='APPROVED'">{{postStatus(post.status)}}</text></view>
  <view class="post-card-footer">
   <view class="post-card-copy" role="link" tabindex="0" :aria-label="'查看动态与评论：'+title" @click="emit('open',post)" @keydown.enter.prevent="emit('open',post)"><text class="post-card-title">{{title}}</text></view>
   <view v-if="mobile" class="post-card-meta">
    <image v-if="post.authorAvatar" :src="media(post.authorAvatar)" mode="aspectFill" lazy-load/>
    <text v-else class="post-card-avatar">{{authorName.slice(0,1)}}</text>
    <text class="post-card-byline">{{authorName}}</text>
    <view v-if="post.likeCount>0" class="post-card-score" :aria-label="post.likeCount+' 次点赞'">
     <uni-icons type="heart" :size="15" color="currentColor"/><text>{{post.likeCount}}</text>
    </view>
   </view>
  </view>
 </view>
</template>
<script setup>
import {ref,computed,watch} from 'vue';
import {vScrollReveal} from '../lib/scroll-effects.mjs';
import {media} from '../lib/api';
import {webPostCover} from '../web/edition-photos';
import {postStatus} from '../lib/community.mjs';
const props=defineProps({post:{type:Object,required:true},revealKey:{type:String,default:''},mine:{type:Boolean,default:false},mobile:Boolean});
const emit=defineEmits(['open']);
const scrollKey=computed(()=>props.revealKey||(props.post.id!==undefined&&props.post.id!==null?'community-post:'+props.post.id:''));
const photoFailed=ref(false),coverFailed=ref(false);
const editorialCover=computed(()=>typeof __CAMPUS_WEB__!=='undefined'&&__CAMPUS_WEB__&&!props.mine&&!props.mobile&&!coverFailed.value?webPostCover(props.post):'');
function onPhotoError(){
 if(editorialCover.value)coverFailed.value=true;
 else photoFailed.value=true;
}
const authorName=computed(()=>props.post.authorName||'校园同学');
const title=computed(()=>String(props.post.title||'校园动态').replace('【测试】','').replace('[测试]','').trim()||'校园动态');
watch(()=>[props.post.id,props.post.images?.[0],props.post.revision],()=>{photoFailed.value=false;coverFailed.value=false;});
</script>
<style scoped>
.community-post-card{position:relative;min-width:0;align-self:start;background:transparent;color:var(--brand-ink)}
.post-card-media,.post-text-art{position:relative;width:100%;aspect-ratio:var(--post-tile-ratio,4/3);overflow:hidden;background:var(--brand-canvas);cursor:pointer}.post-card-media>image{display:block;width:100%;height:100%}.post-card-media>image :deep(img){object-position:center 38%!important}.post-card-media.is-video{background:var(--brand-ink)}.is-video .post-media-failed{color:var(--brand-paper)}.post-video-mark{position:absolute;top:10px;right:10px;display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;background:rgba(0,0,0,.5);color:var(--brand-paper);pointer-events:none}
.post-media-failed{height:100%;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:12px;font-size:16px;color:var(--brand-muted)}
.post-card-footer{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding-top:18px}.post-card-copy{flex:1;min-width:0;cursor:pointer}.post-card-title{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere;font-size:clamp(24px,2.25vw,32px);font-weight:750;line-height:1.4;letter-spacing:-.04em}
.post-card-flags{position:absolute;left:16px;top:16px;display:flex;gap:8px;pointer-events:none}.post-card-flags text{padding:7px 12px;background:var(--brand-paper);color:var(--brand-ink);font-size:14px;font-weight:600}.post-text-art{display:flex;align-items:center;padding:clamp(28px,5vw,64px);background:var(--brand-accent-soft)}.post-card-body{display:-webkit-box;-webkit-line-clamp:6;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere;white-space:pre-wrap;font-size:clamp(24px,2.8vw,40px);font-weight:650;line-height:1.6;letter-spacing:-.035em}
.community-post-card [role=link]:focus-visible{outline:2px solid var(--brand-accent-ink);outline-offset:4px}
@media(max-width:1199px){.post-card-footer{display:block}.post-card-title{font-size:26px}}
@media(max-width:767px){.post-card-footer{padding-top:14px;display:block}.post-card-title{font-size:25px;line-height:1.45}.post-text-art{padding:28px}.post-card-body{font-size:25px}.post-card-flags{top:12px;left:12px}}
@media(hover:hover){.post-card-media>image{transition:transform .35s cubic-bezier(.2,.7,.2,1)}.post-card-media:hover>image{transform:scale(1.035)}.post-card-copy:hover{color:var(--brand-accent-ink)}}
@media(prefers-reduced-motion:reduce){.post-card-media>image{transition:none!important}.post-card-media:hover>image{transform:none}}
</style>
