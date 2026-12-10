<template>
  <view class="review-composer">
    <view class="composer-heading"><text class="composer-title">评价{{ targetLabel }}</text></view>
    <view class="rating-section">
      <view class="rating-picker" role="group" aria-label="交易体验评分，可用方向键或数字键选择1至5星" :aria-disabled="locked" @keydown="ratingKeyDown">
        <button v-for="star in 5" :key="star" class="rating-star" role="button" :aria-label="star + ' 星，' + ratingLabels[star - 1]" :aria-pressed="Number(rating) === star" :disabled="locked" :tabindex="locked ? -1 : 0" @keydown.enter.prevent="changeRating(star)" @keydown.space.prevent="changeRating(star)" @click="changeRating(star)"><uni-icons :type="Number(rating) >= star ? 'star-filled' : 'star'" :size="30" :color="Number(rating) >= star ? 'var(--brand-accent-ink)' : 'var(--brand-muted)'"/></button>
      </view>
      <view class="rating-description"><text class="rating-value">{{ validRating ? rating + ' 星' : '请选择评分' }}</text><text class="rating-caption">{{ ratingLabel }}</text></view>
    </view>
    <slot name="tags" />
    <view class="comment-heading"><text>写下交易感受</text><text class="comment-requirement">{{ requireContent ? '必填' : '选填' }}</text></view>
    <uni-easyinput class="review-comment" :model-value="content" type="textarea" :disabled="locked" :maxlength="500" :auto-height="false" :cursor-spacing="32" :adjust-position="true" :clearable="false" @focus="emit('focus')" @blur="emit('blur')" primary-color="var(--brand-accent)" placeholder="说说商品成色、沟通和交付体验…" @update:modelValue="changeContent" />
    <view class="comment-footer"><text :class="{ 'count-overflow': content.length > 500 }">{{ content.length }} / 500</text></view>
    <view v-if="error" class="composer-error" role="alert"><uni-icons type="info" size="16" color="var(--brand-accent-ink)"/><text class="composer-error-copy">{{ error }}</text></view>
    <view v-if="deadlineText" class="review-deadline"><uni-icons type="calendar" size="14" color="var(--brand-accent-ink)"/><text class="review-deadline-copy">{{ deadlineText }}</text></view>
    <button class="submit-review" role="button" :tabindex="canSubmit ? 0 : -1" :aria-disabled="!canSubmit" @keydown.enter.prevent="submit" @keydown.space.prevent="submit" :disabled="!canSubmit" :loading="submitting" hover-class="submit-hover" @click="submit">{{ submitting ? '正在提交' : '提交评价' }}</button>
    
  </view>
</template>
<script setup>
import { computed } from 'vue';
const props=defineProps({
  rating:{type:Number,default:0},content:{type:String,default:''},
  disabled:Boolean,submitting:Boolean,requireContent:Boolean,
  targetLabel:{type:String,default:'对方'},deadlineText:{type:String,default:''},error:{type:String,default:''}
});
const emit=defineEmits(['update:rating','update:content','submit','focus','blur']);
const ratingLabels=['很不满意','不太满意','一般','满意','非常满意'];
const locked=computed(()=>props.disabled||props.submitting);
const validRating=computed(()=>Number.isInteger(Number(props.rating))&&Number(props.rating)>=1&&Number(props.rating)<=5);
const ratingLabel=computed(()=>validRating.value?ratingLabels[Number(props.rating)-1]:'点击星星选择');
const canSubmit=computed(()=>!locked.value&&validRating.value&&props.content.length<=500&&(!props.requireContent||props.content.trim().length>0));
function changeRating(value){
  if(locked.value)return;
  const number=Number(value);
  if(Number.isInteger(number)&&number>=1&&number<=5)emit('update:rating',number);
}
function changeContent(value){if(!locked.value)emit('update:content',String(value??'').slice(0,500));}
function ratingKeyDown(event){
  if(locked.value)return;
  const value=validRating.value?Number(props.rating):0;
  let next;
  if(['ArrowRight','ArrowUp'].includes(event.key))next=Math.min(5,value+1);
  else if(['ArrowLeft','ArrowDown'].includes(event.key))next=Math.max(1,value-1);
  else if(event.key==='Home')next=1;
  else if(event.key==='End')next=5;
  else if(/^[1-5]$/.test(event.key))next=Number(event.key);
  if(next!==undefined){event.preventDefault();changeRating(next);}
}
function submit(){if(canSubmit.value)emit('submit');}
</script>
<style scoped>
.review-composer{margin-top:12px;color:var(--brand-ink);min-width:0;overflow-wrap:anywhere;}
.composer-heading{display:flex;flex-direction:column;gap:3px}.composer-title{font-size:15px;font-weight:650}
.rating-section{display:flex;align-items:center;flex-direction:row;gap:12px;margin:10px 0 14px;padding:15px 0;border-radius:0;background:transparent;flex-wrap:wrap;justify-content:space-between;border-bottom:1px solid var(--brand-line);}
.rating-picker{display:flex;align-items:center;gap:2px;max-width:100%;flex-shrink:0}.review-composer .rating-star{display:flex;align-items:center;justify-content:center;width:44px;height:44px;min-width:44px;min-height:44px;margin:0;padding:0;background:transparent;border-radius:6px;line-height:1}.rating-star::after{border:0}.rating-star:focus-visible{outline:2px solid var(--brand-accent);outline-offset:1px}.rating-star[disabled]{opacity:.65}.rating-description{display:flex;align-items:flex-end;gap:2px;flex-direction:column;}.rating-value{color:var(--brand-ink);font-size:14px;font-weight:600;}.rating-caption{color:var(--brand-muted);font-size:14px;}
.comment-heading{display:flex;gap:7px;align-items:center;margin:16px 0 9px;font-size:14px;font-weight:600}.comment-requirement{font-size:14px;font-weight:400;color:var(--brand-muted)}.review-composer :deep(.uni-easyinput__content-textarea){height:110px;min-height:110px;font-size:14px;line-height:1.8;background:transparent}.review-composer :deep(.uni-easyinput__placeholder-class){font-size:14px;line-height:1.8;color:var(--brand-muted)}
.comment-footer{display:flex;gap:8px;margin:7px 0 0;font-size:14px;line-height:1.6;color:var(--brand-muted);justify-content:flex-end;}.comment-footer>text:last-child{white-space:nowrap}.comment-footer .count-overflow{color:var(--brand-accent-ink)}
.review-deadline{display:flex;align-items:flex-start;gap:5px;margin-top:13px;color:var(--brand-accent-ink);font-size:14px;line-height:1.6}.review-deadline>.review-deadline-copy{flex:1;min-width:0}
.composer-error{display:flex;align-items:flex-start;gap:7px;margin-top:12px;padding:11px 12px;border-radius:8px;background:var(--brand-canvas);color:var(--brand-danger);font-size:14px;line-height:1.7}.composer-error>.composer-error-copy{flex:1;min-width:0;overflow-wrap:anywhere}
.review-composer .submit-review{display:flex;align-items:center;justify-content:center;width:100%;min-height:44px;margin:16px 0 0;padding:11px 16px;border:0;border-radius:5px;background:var(--brand-accent);color:var(--brand-paper);font-size:14px;font-weight:600;line-height:1.4;}.submit-review::after{border:0}.submit-review[disabled]{opacity:.5}.submit-hover{opacity:.8}
@media(max-width:360px){.rating-section{padding-left:4px;padding-right:4px;flex-direction:row;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;padding:15px 0;margin:10px 0 14px;border-radius:0;background:transparent;border-bottom:1px solid var(--brand-line);}.comment-footer{font-size:14px;justify-content:flex-end;}}
</style>