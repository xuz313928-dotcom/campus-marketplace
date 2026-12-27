<template>
 <view class="page post-detail">
  <view class="post-toolbar"><button role="button" tabindex="0" @click="backToCollection" @keydown.enter.space.prevent="backToCollection"><text>{{fromMyWorks?'我的动态':'校园动态'}}</text></button></view>
  <StatePanel v-if="loading&&!post" state="loading" title="正在打开动态"/>
  <StatePanel v-if="error" state="error" title="动态暂时无法加载" :description="error" action-text="重试" @action="load"/>
  <view v-if="post" class="post-layout" :class="{'has-media':post.videoUrl||post.images?.length}">
   <view class="post-heading">
   <view class="post-author">
    <image v-if="post.authorAvatar" :src="media(post.authorAvatar)" mode="aspectFill"/>
    <view v-else class="author-avatar">{{(post.authorName||'同学').slice(0,1)}}</view>
    <view v-scroll-reveal="{key:'post-author:'+id,replay:true}" class="author-copy"><text>{{post.authorName||'校园同学'}}</text><text>{{time(post.createdAt)}}{{post.campusName?' · '+post.campusName:''}}</text></view>
    <button v-if="isOwner" :disabled="removing" @click="remove">删除</button><button v-else @click="contact">聊一聊</button>
   </view>
    <text v-scroll-reveal="{key:'post-title:'+id,replay:true}" class="post-title" role="heading" aria-level="1">{{cleanDisplayTitle(post.title)}}</text>
   </view>
   <view v-if="post.videoUrl||post.images?.length" class="post-media">
    <view v-if="post.videoUrl" class="detail-video" :style="{'--post-video-ratio':videoRatio}"><video id="community-video" :src="media(post.videoUrl)" :poster="post.images?.[0]?media(post.images[0]):''" controls :autoplay="autoplay" :muted="videoMuted" :playsinline="true" webkit-playsinline object-fit="contain" @loadedmetadata="videoMetadata" @error="mediaError='视频暂时无法播放，请刷新重试或使用支持 MP4 的浏览器'"/><button class="detail-video-sound" role="button" tabindex="0" :aria-label="videoMuted?'开启视频声音':'关闭视频声音'" :aria-pressed="!videoMuted" @click.stop="videoMuted=!videoMuted" @keydown.enter.prevent.stop="videoMuted=!videoMuted" @keydown.space.prevent.stop="videoMuted=!videoMuted"><span aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z"/><path v-if="videoMuted" d="m16 9 5 6m0-6-5 6"/><template v-else><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></template></svg></span></button></view>
    <view v-else v-scroll-reveal="{key:'post-gallery:'+id,kind:'image',intro:true}" class="post-gallery" :style="{'--post-photo-ratio':photoRatio}">
     <view class="scroll-image-surface"><swiper :current="photoIndex" :circular="post.images.length>1" @change="photoIndex=$event.detail.current"><swiper-item v-for="(url,index) in post.images" :key="url"><image :src="editorialCover||media(url)" :aria-label="cleanDisplayTitle(post.title)+'，第'+(index+1)+'张图片'" mode="aspectFit" @click="preview(url)" @load="photoLoaded(index,$event)" @error="onPhotoError"/></swiper-item></swiper></view>
     <button v-if="editorialCover" class="post-original" @click.stop="preview(post.images[0])">查看原图</button>
     <GalleryNavigation :index="photoIndex" :count="post.images.length" @change="photoIndex=$event"/>
     <text v-if="post.images.length>1" class="photo-count">{{photoIndex+1}} / {{post.images.length}}</text>
    </view>
    <text v-if="mediaError" class="media-error">{{mediaError}}</text>
   </view>
   <button v-if="post.goodsId" class="post-goods" @click="go('/pages/goods/detail?id='+post.goodsId)">
    <image v-if="linkedGoods?.coverImage" :src="(webPortal&&displaySampleCover(linkedGoods))||media(linkedGoods.coverImage)" mode="aspectFill"/>
    <view v-else class="post-goods-placeholder"><uni-icons type="shop" :size="21" color="var(--brand-muted)"/></view>
    <view class="post-goods-copy"><text>{{linkedGoods?.title||'关联商品'}}</text><text>{{linkedGoods?'¥'+money(linkedGoods.price)+' · '+statusText(linkedGoods.status):'查看商品'}}</text></view>

   </button>
   <view v-if="post.status!=='APPROVED'" v-scroll-reveal="{key:'post-status:'+id,replay:true}" class="review-note"><text>{{postStatus(post.status)}}</text><text v-if="post.status==='REJECTED'&&post.rejectReason">{{post.rejectReason}}</text></view>
   <view class="post-content"><text class="post-body">{{post.content}}</text><text v-if="webPortal" class="post-stats">{{post.viewCount||0}} 次浏览</text></view>
   <view id="post-comments" class="comments">
    <view class="comments-heading"><text>评论</text><text>{{post.replyCount||0}}</text></view>
    <text v-if="commentError" class="media-error">{{commentError}}</text>
    <view v-for="reply in replies" :key="reply.id" v-scroll-reveal="{key:'post-reply:'+id+':'+reply.id,replay:true,stagger:true}" class="reply"><view class="reply-avatar">{{(reply.authorName||'同学').slice(0,1)}}</view><view><text class="reply-author">{{reply.authorName||'校园同学'}}</text><text class="reply-content">{{reply.content}}</text><text class="reply-time">{{time(reply.createdAt)}}<text v-if="String(reply.authorId)===String(post.authorId)" class="author-tag">作者</text></text></view></view>
    <text v-if="!replies.length&&!commentError" v-scroll-reveal="{key:'post-comments-empty:'+id,replay:true}" class="empty-comments">还没有评论</text><button v-if="replyMore" :disabled="commentsLoading" :loading="commentsLoading" @click="loadReplies(false)">更多评论</button>
   </view>
   <view class="post-actions">
    <view class="comment-input"><uni-icons type="compose" :size="18" color="var(--brand-muted)"/><input v-model="comment" aria-label="评论内容" :disabled="sending||removing" :focus="commentFocus" :cursor-spacing="24" :adjust-position="true" maxlength="1000" placeholder="说点什么…" confirm-type="send" @focus="commentFocus=true" @blur="commentFocus=false" @confirm="sendComment"/></view>
    <button v-if="commentFocus||comment.trim()" class="send-comment" :disabled="sending||removing||!comment.trim()" :loading="sending" @click="sendComment">发送</button>
    <template v-else><button class="interaction" :disabled="liking||removing" :aria-pressed="!!post.isLiked" :aria-label="post.isLiked?'取消点赞':'点赞'" @click="like"><uni-icons :type="post.isLiked?'heart-filled':'heart'" :size="23" :color="post.isLiked?'var(--brand-accent-ink)':'var(--brand-ink)'"/><text>{{post.likeCount||'赞'}}</text></button><button class="interaction" :disabled="collecting||removing" :aria-pressed="!!post.isCollected" :aria-label="post.isCollected?'取消收藏':'收藏动态'" @click="collect"><uni-icons :type="post.isCollected?'star-filled':'star'" :size="24" :color="post.isCollected?'var(--brand-accent-ink)':'var(--brand-ink)'"/><text>{{post.collectCount||'收藏'}}</text></button><button class="interaction" aria-label="查看评论" :disabled="removing" @click="showComments"><uni-icons type="chatbubble" :size="22" color="var(--brand-ink)"/><text>{{post.replyCount||'评论'}}</text></button></template>
   </view>
  </view>
 </view>
</template>
<script setup>
import {webPostCover,displaySampleCover} from '../../web/edition-photos';
import {vScrollReveal} from '../../lib/scroll-effects.mjs';
import { ref,computed,watch } from 'vue';
import { onLoad,onShow,onHide,onUnload } from '@dcloudio/uni-app';
import { auth,request,go,media,money,time,statusText,requireAuth,notify,confirm } from '../../lib/api';
import { postStatus,queueCommunityUpdate } from '../../lib/community.mjs';
import StatePanel from '../../components/StatePanel.vue';
import GalleryNavigation from '../../components/GalleryNavigation.vue';
const webPortal=typeof __CAMPUS_WEB__!=='undefined'&&__CAMPUS_WEB__;
const fromMyWorks=ref(false);
function backToCollection(){if(fromMyWorks.value)uni.navigateBack({delta:1,fail:()=>go('/pages/mine/index')});else go('/pages/community/index');}
const photoRatio=ref(4/5),coverFailed=ref(false);
const editorialCover=computed(()=>webPortal&&!coverFailed.value?webPostCover(post.value):'');
function onPhotoError(){
 if(editorialCover.value)coverFailed.value=true;
 else mediaError.value='部分图片加载失败，可以刷新后重试';
}
const videoRatio=ref(16/9),autoplay=ref(false),videoMuted=ref(false);
const id=ref(''),post=ref(null),linkedGoods=ref(null),loading=ref(false),error=ref(''),mediaError=ref(''),photoIndex=ref(0),comment=ref(''),replies=ref([]),replyPage=ref(0),replyMore=ref(false),commentsLoading=ref(false),commentError=ref(''),sending=ref(false),liking=ref(false),collecting=ref(false),removing=ref(false),commentFocus=ref(false);
let revision=0,replyRevision=0,pageActive=false;
const isOwner=computed(()=>auth.accessToken&&String(auth.user?.id)===String(post.value?.authorId));
function publishPostUpdate(){if(post.value)queueCommunityUpdate(post.value,auth.accessToken?auth.user?.id:'');}
function cleanDisplayTitle(value){return String(value||'').replace('【测试】','').replace('[测试]','').trim()||'校园动态';}
async function load(){if(sending.value||liking.value||collecting.value||removing.value)return;const current=++revision;replyRevision++;loading.value=true;error.value='';post.value=null;linkedGoods.value=null;replies.value=[];mediaError.value='';photoIndex.value=0;photoRatio.value=4/5;coverFailed.value=false;videoRatio.value=16/9;try{const data=await request('/posts/'+id.value);if(current!==revision)return;post.value=data;publishPostUpdate();loadReplies(true);if(data.goodsId){try{const goods=await request('/goods/'+data.goodsId);if(current===revision)linkedGoods.value=goods;}catch{}}}catch(e){if(current===revision)error.value=e.message;}finally{if(current===revision)loading.value=false;}}
async function loadReplies(reset=true){if(commentsLoading.value&&!reset)return;const current=++replyRevision;commentsLoading.value=true;commentError.value='';if(reset){replies.value=[];replyPage.value=0;replyMore.value=false;}try{const data=await request('/replies/post/'+id.value+'?page='+replyPage.value+'&size=20');if(current!==replyRevision)return;if(!Array.isArray(data?.content))throw new Error('评论数据未完整返回');replies.value.push(...data.content);replyMore.value=!data.last;replyPage.value++;}catch(e){if(current===replyRevision)commentError.value=e.message;}finally{if(current===replyRevision)commentsLoading.value=false;}}
async function sendComment(){if(!post.value||removing.value||sending.value||!comment.value.trim()||!requireAuth())return;const current=revision;sending.value=true;try{await request('/replies','POST',{postId:Number(id.value),content:comment.value.trim()});if(current!==revision)return;comment.value='';post.value.replyCount=(post.value.replyCount||0)+1;publishPostUpdate();await loadReplies(true);}catch(e){if(current===revision)notify(e.message);}finally{if(current===revision)sending.value=false;}}
async function like(){if(!post.value||removing.value||liking.value||!requireAuth())return;const current=revision,liked=!!post.value.isLiked;liking.value=true;try{await request('/community/posts/'+id.value+'/like',liked?'DELETE':'POST');if(current!==revision)return;post.value.isLiked=!liked;post.value.likeCount=Math.max(0,(post.value.likeCount||0)+(liked?-1:1));publishPostUpdate();}catch(e){if(current===revision)notify(e.message);}finally{if(current===revision)liking.value=false;}}
async function collect(){if(!post.value||removing.value||collecting.value||!requireAuth())return;const current=revision,collected=!!post.value.isCollected;collecting.value=true;try{await request('/community/posts/'+id.value+'/collect',collected?'DELETE':'POST');if(current!==revision)return;post.value.isCollected=!collected;post.value.collectCount=Math.max(0,(post.value.collectCount||0)+(collected?-1:1));publishPostUpdate();notify(collected?'已取消收藏':'已收藏');}catch(e){if(current===revision)notify(e.message);}finally{if(current===revision)collecting.value=false;}}
async function remove(){if(!post.value||!isOwner.value||removing.value||sending.value||liking.value||collecting.value)return;const current=revision;removing.value=true;try{if(!await confirm('删除这条动态','删除后无法恢复，关联商品会保留。')||current!==revision)return;await request('/posts/'+id.value,'DELETE');if(current!==revision)return;queueCommunityUpdate({id:id.value,deleted:true},auth.user?.id);notify('动态已删除');uni.navigateBack({delta:1,fail:()=>go(fromMyWorks.value?'/pages/mine/index':'/pages/community/index')});}catch(e){if(current===revision)notify(e.message);}finally{if(current===revision)removing.value=false;}}
function showComments(){uni.pageScrollTo({selector:'#post-comments',duration:200});}
function photoLoaded(index,{detail}){
 if(index===0&&detail.width>0&&detail.height>0){
  photoRatio.value=Math.min(1.65,Math.max(.72,detail.width/detail.height));
 }
}
function contact(){if(post.value&&requireAuth())go('/pages/chat/index?userId='+post.value.authorId+(post.value.goodsId?'&goodsId='+post.value.goodsId:''));}
function preview(url){uni.previewImage({urls:post.value.images.map(media),current:media(url)});}
function videoMetadata({detail}){if(detail?.width>0&&detail?.height>0)videoRatio.value=detail.width/detail.height;}
function stopVideo(){uni.createVideoContext('community-video')?.pause();}
watch([()=>auth.user?.id,()=>!!auth.accessToken],()=>{revision++;replyRevision++;post.value=null;replies.value=[];comment.value='';sending.value=false;liking.value=false;collecting.value=false;removing.value=false;commentFocus.value=false;commentsLoading.value=false;if(id.value)load();},{flush:'sync'});
function selectPost(value){
 const next=String(value||'');if(next&&next===id.value)return;
 stopVideo();revision++;replyRevision++;id.value=next;post.value=null;linkedGoods.value=null;replies.value=[];comment.value='';
 sending.value=false;liking.value=false;collecting.value=false;removing.value=false;commentsLoading.value=false;commentFocus.value=false;
 if(!/^[1-9]\d*$/.test(next)){loading.value=false;error.value='动态编号无效';return;}
 return load();
}
function syncBrowserPost(){
 // #ifdef H5
 if(!pageActive||typeof window==='undefined')return;
 const [path,query='']=window.location.hash.replace(/^#/,'').split('?');
 if(path==='/pages/community/detail'){const options=new URLSearchParams(query);autoplay.value=options.get('autoplay')==='1';if(options.get('id')!==id.value)videoMuted.value=autoplay.value;selectPost(options.get('id'));}
 // #endif
}
onLoad(options=>{fromMyWorks.value=options.from==='mine';autoplay.value=options.autoplay==='1';videoMuted.value=autoplay.value;selectPost(options.id);
 // #ifdef H5
 if(typeof window!=='undefined')window.addEventListener('hashchange',syncBrowserPost);
 // #endif
});
onShow(()=>{pageActive=true;syncBrowserPost();});
onHide(()=>{pageActive=false;commentFocus.value=false;stopVideo();});
onUnload(()=>{pageActive=false;revision++;replyRevision++;stopVideo();
 // #ifdef H5
 if(typeof window!=='undefined')window.removeEventListener('hashchange',syncBrowserPost);
 // #endif
});
</script>
<style scoped>
.post-gallery .post-original{position:absolute;right:14px;bottom:14px;z-index:2;padding:0 14px;line-height:34px;font-size:14px;background:rgba(20,16,13,.72);color:#fff;border-radius:3px}
.page.post-detail{--post-media-height:clamp(440px,calc(100dvh - var(--web-header-height,44px) - 112px),740px);width:100%;max-width:1180px;margin:0 auto;padding:20px 24px 40px;min-height:0;background:var(--brand-paper);color:var(--brand-ink)}
:global(html:not(.campus-web) .post-detail .post-toolbar){display:none}
.post-toolbar{margin:0 0 20px}.post-toolbar>button{display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:0;background:transparent;border-radius:0;font-size:14px;font-weight:500}
.post-layout{display:grid;grid-template-areas:"author" "review" "media" "content" "goods" "comments" "actions";min-width:0;max-width:760px;margin:0 auto}.post-layout>*{min-width:0}
.post-author{grid-area:author;display:flex;align-items:center;gap:12px;padding:0 0 20px}
.post-author>image,.author-avatar{width:42px;height:42px;border-radius:50%;flex-shrink:0}.author-avatar,.reply-avatar{display:flex;align-items:center;justify-content:center;background:var(--brand-fill);color:var(--brand-ink)}
.author-copy{flex:1;min-width:0}.author-copy>text{display:block;font-size:15px;font-weight:650;overflow-wrap:anywhere}.author-copy>text:last-child{margin-top:3px;font-size:12px;color:var(--brand-muted);font-weight:400}
.post-author>button{flex-shrink:0;min-height:40px;margin:0;padding:8px 16px;background:transparent;border:1px solid var(--brand-line);border-radius:22px;font-size:13px;font-weight:500}
.review-note{grid-area:review;margin:0 0 20px;padding:12px 14px;background:var(--brand-fill);border-radius:6px}.review-note text{display:block;font-size:13px;line-height:1.7}.review-note text:first-child{font-weight:700}
.post-media{grid-area:media;min-width:0;align-self:start}.post-gallery{position:relative;background:var(--brand-canvas);overflow:hidden;border-radius:6px}.post-gallery swiper{height:clamp(320px,120vw,600px)}.post-gallery image{display:block;width:100%;height:100%;cursor:zoom-in}.photo-count{position:absolute;bottom:14px;right:14px;padding:4px 10px;border-radius:20px;background:rgba(var(--brand-ink-rgb),.55);color:var(--brand-paper);font-size:12px}
.detail-video{position:relative;aspect-ratio:var(--post-video-ratio,1.777778);max-height:var(--post-media-height);overflow:hidden;border-radius:6px;background:var(--brand-ink)}.detail-video video{display:block;width:100%;height:100%;aspect-ratio:inherit;max-height:var(--post-media-height)}
.post-detail .detail-video-sound{position:absolute;top:6px;right:6px;z-index:2;display:flex;align-items:center;justify-content:center;width:44px;height:44px;min-height:44px;margin:0;padding:0;border:0;border-radius:50%;background:transparent;color:var(--brand-paper)}.detail-video-sound>span{display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;background:rgba(0,0,0,.55)}.detail-video-sound svg{width:16px;height:16px}.detail-video-sound:focus-visible{outline:2px solid var(--brand-paper);outline-offset:2px}
.post-content{grid-area:content;padding:24px 0}.post-title{display:block;font-size:26px;line-height:1.4;font-weight:750;letter-spacing:-.6px;overflow-wrap:anywhere}.post-body{display:block;margin-top:16px;font-size:16px;line-height:1.85;white-space:pre-wrap;overflow-wrap:anywhere}.post-stats{display:block;margin-top:18px;font-size:12px;color:var(--brand-muted)}
.post-goods{grid-area:goods;display:flex;align-items:center;gap:12px;width:100%;margin:0 0 24px;padding:12px;background:var(--brand-canvas);border:1px solid var(--brand-line);border-radius:6px;text-align:left}.post-goods>image{flex-shrink:0;width:60px;height:60px;border-radius:4px}.post-goods-copy{flex:1;min-width:0}.post-goods-placeholder{display:grid;place-items:center;flex:none;width:48px;height:48px;border-radius:8px;background:var(--brand-fill)}.post-goods text{display:block;font-size:14px;line-height:1.6;overflow-wrap:anywhere}.post-goods text:last-child{margin-top:4px;color:var(--brand-accent-ink);font-weight:650}
.comments{grid-area:comments;padding:22px 0;min-width:0;border-top:1px solid var(--brand-line);scroll-margin-top:calc(var(--web-header-height,44px) + 24px)}.comments-heading{display:flex;align-items:center;gap:10px;font-size:17px;font-weight:700}.comments-heading text:last-child{font-size:13px;color:var(--brand-muted);font-weight:400}.reply{display:flex;gap:12px;padding:20px 0;border-bottom:1px solid var(--brand-line)}.reply-avatar{flex-shrink:0;width:34px;height:34px;border-radius:50%;font-size:13px}.reply>view:last-child{flex:1;min-width:0}.reply-author{display:block;font-size:13px;font-weight:600}.reply-content{display:block;margin-top:6px;font-size:15px;line-height:1.75;white-space:pre-wrap;overflow-wrap:anywhere}.reply-time{display:block;margin-top:7px;font-size:12px;color:var(--brand-muted)}.author-tag{margin-left:8px;color:var(--brand-accent-ink)}.empty-comments{display:block;padding:28px 0;font-size:14px;color:var(--brand-muted)}.comments>button{min-height:44px;background:transparent;font-size:14px;font-weight:500}
.post-actions{grid-area:actions;position:sticky;bottom:0;display:flex;align-items:center;gap:14px;width:100%;padding:16px 0;background:var(--brand-paper);border-top:1px solid var(--brand-line);z-index:10}.comment-input{display:flex;align-items:center;gap:8px;flex:1;min-width:0;height:46px;padding:0 14px;border:1px solid var(--field-border);border-radius:24px;background:var(--brand-paper)}.comment-input:focus-within{border-color:var(--field-focus)}.comment-input input{flex:1;min-width:0;height:44px;padding:0;background:transparent;font-size:14px}.post-actions .interaction{display:flex;align-items:center;justify-content:center;gap:4px;flex-shrink:0;min-height:44px;min-width:44px;padding:0;border-radius:0;background:transparent;font-size:12px;font-weight:500}.post-actions .send-comment{flex-shrink:0;min-width:64px;min-height:44px;padding:10px 18px;border-radius:24px;background:var(--brand-accent);color:var(--brand-paper);font-size:14px}.media-error{display:block;padding:12px 0;font-size:13px;color:var(--brand-danger)}
@media(min-width:1024px){
 .page.post-detail{width:calc(100% - 80px);margin:28px auto 48px;padding:0}
 .post-heading{grid-area:author;min-width:0}
 .post-layout.has-media{display:grid;max-width:none;grid-template-columns:minmax(0,1.18fr) minmax(360px,1fr);grid-template-areas:"media author" "media review" "media content" "media goods" "media comments" "media actions";grid-template-rows:auto auto auto auto 1fr auto;column-gap:48px;align-items:start}
 .has-media>.post-media{position:sticky;top:calc(var(--web-header-height,44px) + 24px)}
 .post-gallery swiper{height:var(--post-media-height)}
 .post-author{padding-bottom:22px;border-bottom:1px solid var(--brand-line)}
 .post-title{font-size:32px;line-height:1.35}.post-content{padding:24px 0}.comments{align-self:stretch;min-height:140px}.post-actions{align-self:end}
}
@media(max-width:767px){
 .page.post-detail{padding:8px 18px calc(100px + env(safe-area-inset-bottom));margin:0 auto}.post-toolbar{margin-bottom:12px}.post-title{font-size:24px}.post-body{font-size:15px}.post-actions{position:fixed;left:0;right:0;bottom:0;padding:12px 16px calc(12px + env(safe-area-inset-bottom));gap:9px}.post-actions .interaction{min-width:38px;gap:3px}.comment-input{padding:0 11px}
}
@media(hover:hover){.post-author>button:hover,.post-goods:hover{border-color:var(--brand-ink)}.post-actions .interaction:hover,.post-toolbar>button:hover{color:var(--brand-accent-ink);transform:scale(1.05)}}
@media(prefers-reduced-motion:reduce){.post-actions .interaction,.post-toolbar>button{transition:none;transform:none}}
</style>
