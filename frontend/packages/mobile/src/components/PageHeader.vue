<template>
  <view class="page-heading" :data-page-kind="kind" :data-task="header?.current.id" :class="{'has-actions':!!$slots.actions,'has-edition':!!edition}">
    <view v-if="icon" class="page-heading-icon"><uni-icons :type="icon" :size="20" color="var(--brand-accent-ink)" /></view>
    <view class="page-heading-copy"><EditionTitle v-if="edition" class="page-heading-edition" :text="edition"/><text class="page-heading-title" role="heading" aria-level="1">{{ title }}</text><text v-if="subtitle" class="page-heading-subtitle">{{ subtitle }}</text></view>
    <view v-if="header" class="task-photo" aria-hidden="true"/>
    <view v-if="header" class="task-links" role="navigation" aria-label="相关功能">
      <template v-for="item in header.links" :key="item.id">
        <text v-if="item===header.current" aria-current="page">{{ title }}</text>
        <button v-else role="link" tabindex="0" @click="go(item.path)" @keydown.enter.space.prevent="go(item.path)">{{item.label}}<uni-badge v-if="item.id==='notices'&&noticeCount>0" :text="String(noticeCount)" :max-num="99" size="small"/></button>
      </template>
    </view>
    <view v-if="$slots.actions" class="page-heading-actions"><slot name="actions" /></view>
  </view>
</template>
<script setup>
import {computed} from 'vue';
import {taskHeader} from '../web/task-links.mjs';
import {go} from '../lib/api';
import {pageEdition,pageKind} from '../lib/page-edition.mjs';
import EditionTitle from './EditionTitle.vue';
const props=defineProps({ task:String, noticeCount:Number, title:{type:String,required:true}, subtitle:{type:String,default:''}, icon:{type:String,default:''} });
const header=computed(()=>typeof __CAMPUS_WEB__!=='undefined'&&__CAMPUS_WEB__&&kind.value==='index'?taskHeader(props.task):null);
const edition=computed(()=>pageEdition(props.title));
const kind=computed(()=>pageKind(props.title));
</script>
<style scoped>
.page-heading{display:flex;align-items:center;gap:8px;margin:0 0 14px;}
.page-heading-icon{display:flex;align-items:center;justify-content:center;flex-shrink:0;width:24px;height:28px;border-radius:0;background:transparent;}
.page-heading-copy{flex:1;min-width:0}.page-heading-title{display:block;font-size:24px;font-weight:750;color:var(--market-ink,var(--brand-ink));line-height:1.35;letter-spacing:0;overflow-wrap:anywhere;}
.page-heading-subtitle{display:block;font-size:14px;line-height:1.6;color:var(--market-muted,var(--brand-muted));margin-top:4px;}
.page-heading-actions{display:flex;align-items:center;flex-wrap:wrap;justify-content:flex-end;gap:8px;flex-shrink:0}
@media(max-width:480px){.page-heading{flex-wrap:wrap;gap:10px;margin-bottom:20px}.page-heading-copy{flex-basis:50%}.page-heading-actions{max-width:100%}}
/* The H5 navigation bar already names the mobile page. Keep one visible title. */
html:not(.campus-web) .page-heading{margin:0;gap:0}
html:not(.campus-web) .page-heading.has-actions{justify-content:flex-end;min-height:44px;margin-bottom:12px}
html:not(.campus-web) .page-heading-icon{display:none}
html:not(.campus-web) .page-heading-copy{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
</style>
