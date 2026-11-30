<template>
 <main class="web-message-welcome" aria-label="消息与预约">
  <div class="welcome-channel"><a href="#/pages/messages/index" :class="{selected:!reservations}" :aria-current="!reservations?'page':undefined" @click.prevent="emit('navigate','/pages/messages/index')">私信</a><a href="#/pages/messages/index?section=reservations" :class="{selected:reservations}" :aria-current="reservations?'page':undefined" @click.prevent="emit('navigate','/pages/messages/index?section=reservations')">预约</a></div>
  <div :class="['welcome-canvas',!hasCampaign&&'no-campaign']"><BrandStage v-if="hasCampaign" variant="messages"/>
   <section class="welcome-message-copy"><h2>{{reservations?'登录后查看预约':'登录后查看私信'}}</h2>
    <ElButton class="welcome-login" @click="emit('navigate',loginPath)">登录 / 注册</ElButton>
    <a class="welcome-browse" href="#/pages/search/index" @click.prevent="emit('navigate','/pages/search/index')">去集市</a>
   </section>
  </div>
  
 </main>
</template>
<script setup>
import 'element-plus/es/components/button/style/css.mjs';
import {computed} from 'vue';
import {ElButton} from 'element-plus';
import BrandStage from './BrandStage.vue';
import {sitePresentation} from '../lib/site-presentation';
import {campaignsAt} from '../lib/campaign.mjs';
const hasCampaign=computed(()=>campaignsAt(sitePresentation.banners,'MESSAGES').length>0);
const props=defineProps({current:String});const emit=defineEmits(['navigate']);
const loginPath=computed(()=>'/pages/auth/index?redirect='+encodeURIComponent('/pages/messages/index'+(reservations.value?'?section=reservations':'')));
const reservations=computed(()=>new URLSearchParams(props.current?.split('?')[1]||'').get('section')==='reservations');
</script>
<style scoped>
.web-message-welcome{display:flex;flex-direction:column;position:static;flex:1 0 auto;width:min(1180px,calc(100% - 80px));margin:36px auto 48px;padding:0;box-sizing:border-box;color:var(--brand-ink)}
.welcome-channel{flex:none;display:flex;align-items:center;gap:28px;min-height:52px;margin-bottom:24px;border-bottom:1px solid var(--brand-line)}
.welcome-channel a{position:relative;display:flex;align-items:center;min-height:52px;color:var(--brand-muted);font-size:17px;text-decoration:none}
.welcome-channel a.selected{color:var(--brand-accent-ink);font-weight:650}.welcome-channel a.selected::after{content:'';position:absolute;bottom:-1px;left:0;right:0;height:2px;background:var(--brand-accent)}
.welcome-canvas{flex:1;display:grid;grid-template-columns:1.05fr 1fr;min-height:560px;overflow:hidden;border-radius:16px;background:var(--brand-paper)}
.welcome-canvas.no-campaign{width:100%;grid-template-columns:minmax(0,1fr);max-width:720px;min-height:480px;margin:0 auto}
.welcome-message-copy{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;min-width:0;padding:44px 42px}
.welcome-message-copy h2{margin:0 0 36px;font-size:clamp(32px,3.1vw,44px);font-weight:750;line-height:1.25;letter-spacing:-.04em;color:var(--brand-ink)}
.welcome-message-copy .welcome-login.el-button{width:100%;min-height:48px;margin-top:0;padding:12px 20px;border-radius:999px;border-color:var(--brand-ink);background:var(--brand-ink);color:var(--brand-paper);font-size:16px;font-weight:550}
.welcome-login:hover{opacity:.9}
.welcome-browse{box-sizing:border-box;display:flex;align-items:center;justify-content:center;width:100%;min-height:44px;margin-top:12px;border:1px solid var(--brand-line);border-radius:999px;font-size:15px;font-weight:600;color:var(--brand-ink);text-decoration:none}
@media(hover:hover){.welcome-browse:hover{background:var(--brand-fill)}}
.welcome-channel a:focus-visible,.welcome-login:focus-visible,.welcome-browse:focus-visible{outline:2px solid var(--brand-accent);outline-offset:4px}
@media(max-width:1023px){.web-message-welcome{width:calc(100% - 48px);margin:28px auto 40px}.welcome-message-copy{padding:32px 28px}.welcome-canvas{min-height:520px}}
@media(max-width:767px){.web-message-welcome{width:calc(100% - 32px);margin:20px auto 32px}.welcome-channel{gap:24px;margin-bottom:18px}.welcome-canvas{grid-template-columns:minmax(0,1fr);min-height:0}.welcome-canvas :deep(.brand-stage--messages){height:380px;min-height:380px}.welcome-canvas :deep(.brand-stage-copy){padding:24px}.welcome-canvas :deep(.brand-stage h1){font-size:32px;margin:12px 0}.welcome-canvas :deep(.brand-stage-foot){bottom:16px;right:16px}.welcome-message-copy{padding:28px 24px}.welcome-message-copy h2{font-size:32px}.welcome-canvas.no-campaign{min-height:460px}}
</style>
