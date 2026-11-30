<template>
 <aside v-if="layout==='community'" class="web-community-rail" aria-label="社区快捷入口">
  <div class="web-creator-card">
   <div class="web-creator-identity"><ElAvatar :size="42" :src="avatar">{{name.slice(0,1)}}</ElAvatar><div><strong>{{auth.accessToken?name:'校园社区'}}</strong><ElButton text @click="open(auth.accessToken?'/pages/mine/index':'/pages/auth/index')">{{auth.accessToken?'个人主页':'登录后参与讨论'}}<ElIcon><ArrowRight/></ElIcon></ElButton></div></div>
   <div class="web-creator-actions"><ElButton :icon="Picture" @click="open('/pages/community/publish?type=image',true)">发图文</ElButton><ElButton :icon="VideoCamera" @click="open('/pages/community/publish?type=video',true)">发视频</ElButton></div>
  </div>
  <nav class="web-community-links" aria-label="我的社区"><a href="#/pages/community/index?mine=1" @click.prevent="open('/pages/community/index?mine=1',true)"><ElIcon><EditPen/></ElIcon>我的动态<ElIcon class="link-arrow"><ArrowRight/></ElIcon></a><a href="#/pages/community/index?collected=1" @click.prevent="open('/pages/community/index?collected=1',true)"><ElIcon><Star/></ElIcon>收藏的动态<ElIcon class="link-arrow"><ArrowRight/></ElIcon></a><a href="#/pages/mine/publications" @click.prevent="open('/pages/mine/publications',true)"><ElIcon><Shop/></ElIcon>管理我的商品<ElIcon class="link-arrow"><ArrowRight/></ElIcon></a></nav>
  <a class="web-community-market" href="#/" @click.prevent="open('/pages/home/index')"><span>校园闲置</span><strong>去集市，发现好物</strong><ElIcon><ArrowRight/></ElIcon></a>
 </aside>
 <aside v-else-if="layout==='inbox'" class="web-inbox-rail" aria-label="消息中心">
  <div class="web-inbox-heading"><ElIcon><ChatDotRound/></ElIcon><strong>消息中心</strong></div>
  <nav class="web-inbox-links" aria-label="消息中心导航"><a v-for="link in inboxLinks" :key="link.path" :href="'#'+link.path" :class="{'is-current':workspaceLinkActive(current,link.path)}" :aria-current="workspaceLinkActive(current,link.path)?'page':undefined" @click.prevent="open(link.path,true)"><ElIcon><component :is="icons[link.icon]"/></ElIcon>{{link.label}}</a></nav>
 </aside>
 <aside v-else-if="layout==='orders'" class="web-orders-rail" aria-label="交易中心">
  <div class="web-inbox-heading"><ElIcon><Shop/></ElIcon><strong>交易中心</strong></div>
  <nav class="web-inbox-links" aria-label="交易中心导航"><a v-for="link in ordersLinks" :key="link.path" :href="'#'+link.path" :class="{'is-current':workspaceLinkActive(current,link.path)}" :aria-current="workspaceLinkActive(current,link.path)?'page':undefined" @click.prevent="open(link.path,true)"><ElIcon><component :is="icons[link.icon]"/></ElIcon>{{link.label}}</a></nav>
 </aside>
 <aside v-else-if="layout==='account'" class="web-account-rail" aria-label="个人工作台">
  <div class="web-account-heading"><ElAvatar :size="36" :src="avatar">{{name.slice(0,1)}}</ElAvatar><div><strong>我的校园空间</strong><span>{{name}}</span></div></div>
  <nav class="web-account-groups" aria-label="个人工作台导航">
   <section v-for="group in accountWorkspaceGroups" :key="group.title" class="web-workspace-group">
    <h2>{{group.title}}</h2>
    <a v-for="link in group.links" :key="link.path" :href="'#'+link.path" :class="{'is-current':workspaceLinkActive(current,link.path)}" :aria-current="workspaceLinkActive(current,link.path)?'page':undefined" @click.prevent="open(link.path,true)"><ElIcon><component :is="icons[link.icon]"/></ElIcon><span>{{link.label}}</span></a>
   </section>
  </nav>
 </aside>
</template>
<script setup>
import {computed} from 'vue';
import {ElAvatar,ElButton,ElIcon} from 'element-plus';
import {ArrowRight,Picture,VideoCamera,EditPen,Shop,Star,ShoppingCart,Calendar,Refresh,User,View,Medal,Setting,ChatDotRound,Bell,Warning} from '@element-plus/icons-vue';
import {auth,media} from '../lib/api';
import {inboxLinks,ordersLinks,accountWorkspaceGroups,workspaceLinkActive} from './navigation.mjs';
defineProps({layout:String,current:String});
const emit=defineEmits(['navigate']);
const name=computed(()=>auth.user?.nickname||auth.user?.username||'你好，同学');
const avatar=computed(()=>media(auth.user?.avatar));
const icons={cart:ShoppingCart,shop:Shop,edit:EditPen,calendar:Calendar,refresh:Refresh,user:User,star:Star,view:View,medal:Medal,settings:Setting,chat:ChatDotRound,bell:Bell,help:Warning};
function open(path,privatePage=false){emit('navigate',path,privatePage);}
</script>
