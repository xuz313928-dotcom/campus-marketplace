<template>
  <view :class="['state-panel', 'state-panel-' + state, compact && 'state-panel-compact']">
    <uni-load-more v-if="state === 'loading'" status="loading" :show-text="false" icon-type="circle" color="var(--brand-accent-ink)" />
    <view v-else class="state-symbol"><uni-icons :type="state === 'error' ? 'info' : icon" :size="compact ? 26 : 36" :color="state === 'error' ? 'var(--brand-accent-ink)' : 'var(--brand-muted)'" /></view>
    <view class="state-copy"><text class="state-title">{{ title || defaults[state] }}</text><text v-if="description" class="state-description">{{ description }}</text></view>
    <button v-if="actionText && state !== 'loading'" class="secondary state-action" @click="$emit('action')">{{ actionText }}</button>
    <slot />
  </view>
</template>
<script setup>
defineProps({ state: { type: String, default: 'empty' }, title: { type: String, default: '' }, description: { type: String, default: '' }, actionText: { type: String, default: '' }, compact: Boolean, icon:{type:String,default:'shop'} });
defineEmits(['action']);
const defaults = { loading: '正在加载…', error: '暂时加载失败', empty: '这里还没有内容' };
</script>
<style scoped>

.state-panel{display:flex;flex-direction:column;align-items:center;gap:14px;background:var(--market-surface,var(--brand-paper));border:1px solid var(--market-border,var(--brand-line));border-radius:12px;text-align:center;padding:40px 24px;margin-bottom:16px;}
.state-symbol{display:flex;align-items:center;justify-content:center;width:56px;height:56px;border-radius:50%;background:var(--brand-fill);}
.state-copy{max-width:46ch;min-width:0}
.state-title{display:block;color:var(--market-ink,var(--brand-ink));font-size:18px;font-weight:650;line-height:1.5;}
.state-description{display:block;color:var(--market-muted,var(--brand-muted));font-size:14px;line-height:1.65;margin-top:6px;overflow-wrap:anywhere;}
.state-action{min-width:96px;min-height:44px;padding:9px 16px;border-radius:999px;font-size:14px;}
.state-panel-error{background:var(--brand-canvas);border-color:var(--brand-line)}.state-panel-error .state-symbol{background:var(--brand-fill)}
.state-panel-compact{padding:16px 12px;gap:8px;border:0;background:transparent}.state-panel-compact .state-symbol{width:28px;height:28px;border-radius:0;background:transparent;}.state-panel-compact .state-title{font-size:14px}
</style>
