<template>
  <view class="page customer-page narrow listing-editor">
    <PageHeader :title="editingId?'编辑闲置':'发布闲置'"/>
    <StatePanel v-if="!auth.accessToken" title="登录后发布闲置" action-text="去登录" @action="go('/pages/auth/index')" />
    <StatePanel v-else-if="editingId && editError" state="error" title="无法编辑商品" :description="editError" action-text="重新读取" @action="loadEdit"/>
    <StatePanel v-else-if="editingId && revision===null" state="loading" title="正在读取商品"/>
    <template v-else>
      <view v-if="uncertainPublish||error&&!invalidField" id="publish-error" class="submit-error" role="alert"><uni-icons type="info" :size="19" color="var(--brand-accent-ink)" /><view><text>{{uncertainPublish?'上次发布结果尚未确认，请先检查我的发布，避免重复提交。':error}}</text><button v-if="uncertainPublish" class="retry-publish" :disabled="retryConfirming" @click="confirmRetryPublish">已核对未发布，重新提交</button></view></view>
      <view class="compose-layout">
      <view id="publish-images" :class="['card photo-card',invalidField==='images'&&'has-error']">
        <view class="section-heading"><text class="section-title">商品照片<text class="required-mark">*</text></text><text class="photo-count">{{images.length}} / 9</text></view>
        <view class="publish-photos" :class="{ 'has-photos':images.length }">
          <view v-for="(url,index) in images" :key="url" class="publish-photo">
            <button class="photo-preview" :aria-label="'预览第 '+(index+1)+' 张照片'" @click="preview(url)"><image :src="media(url)" :mode="index===0?'aspectFit':'aspectFill'" /></button>
            <text v-if="index===0" class="cover-label">封面</text>
            <button class="photo-menu" :disabled="busy||uploading" :aria-label="'管理第 '+(index+1)+' 张照片'" @click.stop="photoActions(index)"><uni-icons type="more-filled" :size="23" color="var(--brand-paper)" /></button>
          </view>
          <button v-if="images.length<9" class="photo-add" :disabled="busy||uploading" :loading="uploading" @click="choose"><uni-icons v-if="!uploading" type="images" :size="29" color="var(--brand-muted)" /><text>{{uploading?uploadProgress:'添加照片'}}</text></button>
        </view>
        <text v-if="invalidField==='images'" class="field-error" role="alert">{{error}}</text>
        
      </view>
      <view class="card information-card">
        <view id="publish-title" class="form-field">
          <view class="field-heading"><text class="field-label">商品标题<text class="required-mark">*</text></text><button v-if="focusedField==='title'" class="editing-done" @click="finishEditing">完成</button></view>
          <uni-easyinput v-model="title" :maxlength="100" :disabled="busy" :focus="focusedField==='title'" :error-message="invalidField==='title'" :clearable="false" :cursor-spacing="16" confirm-type="next" placeholder="品牌、型号、成色，至少 5 个字" primary-color="var(--brand-accent)" @focus="focusInput('title')" @blur="blurField('title')" @keyboardheightchange="keyboardChanged" @confirm="editDescription" @input="clearFieldError('title')" />
          <text v-if="invalidField==='title'" class="field-error" role="alert">{{error}}</text>
        </view>
        <view id="publish-description" class="form-field description-field">
          <view class="field-heading"><text class="field-label">详细介绍<text class="required-mark">*</text></text><button v-if="focusedField==='description'" class="editing-done" @click="finishEditing">完成</button><button v-else class="description-help" :aria-expanded="descriptionHelp" @click="descriptionHelp=!descriptionHelp">{{descriptionHelp?'收起提示':'怎么写'}}</button></view>
          <view v-if="descriptionHelp" class="description-guidance">成色、使用情况、瑕疵和配件。</view>
          <uni-easyinput v-model="description" type="textarea" :maxlength="2000" :disabled="busy" :focus="focusedField==='description'" :error-message="invalidField==='description'" :cursor-spacing="18" placeholder="说说使用情况、瑕疵和配件，至少 10 个字" primary-color="var(--brand-accent)" @focus="focusInput('description')" @blur="blurField('description')" @keyboardheightchange="keyboardChanged" @input="clearFieldError('description')" />
          <view class="description-footer"><text v-if="invalidField==='description'" class="field-error" role="alert">{{error}}</text><text class="character-count">{{description.length}} / 2000</text></view>
        </view>
        <view v-if="!meetupOnly" id="publish-type" class="form-field">
          <view class="field-heading"><text class="field-label">交易类型<text class="required-mark">*</text></text></view>
          <uni-data-checkbox selected-color="var(--brand-accent)" selected-text-color="var(--brand-paper)" v-model="goodsType" class="condition-options" mode="tag" :localdata="goodsTypeOptions" :disabled="busy" />
          <view v-if="goodsType==='VIRTUAL'" class="virtual-delivery-hint"><text class="virtual-hint-title">虚拟商品交付</text><text>卖家交付后由买家确认；7 天无异议自动收货。</text><uni-data-checkbox v-model="virtualDeliveryMode" class="condition-options" mode="tag" :localdata="virtualDeliveryModeOptions" :disabled="busy" /></view>
        </view>
        <view v-if="goodsType==='PHYSICAL'" id="publish-condition" :class="['form-field',invalidField==='condition'&&'has-error']">
          <view class="field-heading"><text class="field-label">商品成色<text class="required-mark">*</text></text></view>
          <uni-data-checkbox v-model="condition" class="condition-options" mode="tag" :localdata="conditionOptions" :disabled="busy" selected-color="var(--brand-muted)" selected-text-color="var(--brand-accent-ink)" @change="clearFieldError('condition')" />
          <text v-if="invalidField==='condition'" class="field-error" role="alert">{{error}}</text>
        </view>
        <view id="publish-category" :class="['form-field',invalidField==='category'&&'has-error']">
          <view class="field-heading"><text class="field-label">商品分类<text class="required-mark">*</text></text></view>
          <StatePanel v-if="categoryError" state="error" title="分类加载失败" :description="categoryError" action-text="重新加载" compact @action="loadCategories" />
          <picker :range="categories" range-key="name" :value="categoryIndex" :disabled="busy||categoriesLoading||!categories.length" @change="selectCategory" @click="finishEditing">
            <view class="category-select"><text :class="!selectedCategory&&'muted'">{{categoriesLoading?'正在加载分类…':selectedCategory?.name||'选择商品分类'}}</text></view>
          </picker>
          <text v-if="invalidField==='category'" class="field-error" role="alert">{{error}}</text>
        </view>
        <view id="publish-price" class="form-field price-field">
          <view class="field-heading"><text class="field-label">售价<text class="required-mark">*</text></text><button v-if="focusedField==='price'" class="editing-done" @click="finishEditing">完成</button><text v-else class="field-unit">元</text></view>
          <uni-easyinput v-model="price" type="digit" :maxlength="11" :disabled="busy" :focus="focusedField==='price'" :error-message="invalidField==='price'" :clearable="false" :cursor-spacing="18" confirm-type="done" placeholder="0.00" primary-color="var(--brand-accent)" @focus="focusInput('price')" @blur="blurField('price')" @keyboardheightchange="keyboardChanged" @confirm="finishEditing" @input="clearFieldError('price')"><template #left><text class="price-prefix">¥</text></template></uni-easyinput>
          <text v-if="invalidField==='price'" class="field-error" role="alert">{{error}}</text>
        </view>
        <TagPicker v-model="tagIds" :tags="tags" :loading="tagsLoading" :error="tagsError" :disabled="busy" @retry="loadTags" />
      </view>
      
      </view>
      <view v-show="!focusedField&&!keyboardHeight" class="publish-submit">
        <view class="submit-inner"><text v-if="uploading" class="submit-state">{{uploadProgress}}</text><text v-else-if="price&&Number(price)>0" class="submit-price">¥<text>{{price}}</text></text><button class="primary publish-button" :loading="busy" :disabled="busy||uploading||openingPublications||!!editingId&&(tagsLoading||!!tagsError)||(!uncertainPublish&&(categoriesLoading||!categories.length))" @click="uncertainPublish?checkPublications():submit()">{{editingId?(busy?'正在保存…':'保存修改'):busy?'正在发布…':uncertainPublish?'核对我的发布':'发布商品'}}</button></view>
      </view>
    </template>
  </view>
</template>
<script setup>
import {loadCategoryTree} from '../../lib/category-data.mjs';
import PageHeader from '../../components/PageHeader.vue';
import { ref, computed, watch, nextTick } from 'vue';
import { onLoad, onShow, onHide, onUnload } from '@dcloudio/uni-app';
import { auth, request, uploadImages, media, notify, go } from '../../lib/api';
import { flattenCategories, listingIssue } from '../../lib/form-validation.mjs';
import StatePanel from '../../components/StatePanel.vue';
import TagPicker from '../../components/TagPicker.vue';
import { availableTags, selectedTagIds } from '../../lib/catalog-tags.mjs';
const title=ref(''),description=ref(''),price=ref(''),images=ref([]),categories=ref([]),categoryId=ref(''),condition=ref(''),goodsType=ref('PHYSICAL'),virtualDeliveryMode=ref('SERVICE'),busy=ref(false),uploading=ref(false),error=ref(''),categoryError=ref(''),categoriesLoading=ref(false);
const uploadProgress=ref('上传中…'),invalidField=ref(''),focusedField=ref(''),keyboardHeight=ref(0),descriptionHelp=ref(false);
const tags=ref([]),tagIds=ref([]),tagsLoading=ref(false),tagsError=ref('');
const uncertainPublish=ref(false),retryConfirming=ref(false),openingPublications=ref(false),publishedId=ref('');
const editingId=ref(''),revision=ref(null),editError=ref(''),editLoading=ref(false);
const originalDelivery=ref('BOTH');
const meetupOnly=ref(true);
async function loadPaymentMode(){
  const version=sessionVersion;
  try{
    const mode=await request('/payment/availability');
    if(version===sessionVersion)meetupOnly.value=mode?.mode==='MEETUP_ONLY';
  }catch{if(version===sessionVersion)meetupOnly.value=true;}
}
onLoad(options=>{
  if(options?.edit===undefined)return;
  editingId.value=String(options.edit)||'invalid';
  uni.setNavigationBarTitle?.({title:'编辑商品'});
});
async function loadEdit(){
  if(!editingId.value || revision.value!==null || editLoading.value || !auth.accessToken)return;
  if(!/^[1-9]\d*$/.test(editingId.value)){editError.value='商品编号无效';return;}
  const version=sessionVersion;
  editLoading.value=true;
  editError.value='';
  try{
    const item=await request('/goods/'+editingId.value+'/edit','GET');
    if(version!==sessionVersion)return;
    if(String(item?.id)!==editingId.value || !Number.isSafeInteger(item.revision))throw Error('商品信息已变化，请重新打开');
    title.value=item.title;
    description.value=item.description;
    price.value=String(item.price);
    images.value=[...(item.images||[])];
    categoryId.value=item.categoryId;
    condition.value=item.condition||'';
    goodsType.value=item.goodsType||'PHYSICAL';
    virtualDeliveryMode.value=item.virtualDeliveryMode||'SERVICE';
    originalDelivery.value=['EXPRESS','SELF_PICKUP'].includes(item.deliveryMethod)?item.deliveryMethod:'BOTH';
    tagIds.value=[...(item.tagIds||[])];
    revision.value=item.revision;
  }catch(e){if(version===sessionVersion)editError.value=e.message||'读取失败，请重试';}
  finally{if(version===sessionVersion)editLoading.value=false;}
}
const conditionOptions=[
  {value:'BRAND_NEW',text:'全新'},
  {value:'LIKE_NEW',text:'几乎全新'},
  {value:'LIGHTLY_USED',text:'轻微使用痕迹'},
  {value:'WELL_USED',text:'明显使用痕迹'},
  {value:'HEAVILY_USED',text:'重度使用痕迹'}
];
const goodsTypeOptions=[{value:'PHYSICAL',text:'实物商品'},{value:'VIRTUAL',text:'虚拟商品'}];
const virtualDeliveryModeOptions=[{value:'SERVICE',text:'服务 / 代课'},{value:'ACCOUNT_ITEM',text:'账号 / 游戏道具'},{value:'DIGITAL_FILE',text:'数字资料'}];
const categoryIndex=computed(()=>Math.max(0,categories.value.findIndex(c=>String(c.id)===String(categoryId.value))));
const selectedCategory=computed(()=>categories.value.find(c=>String(c.id)===String(categoryId.value)));
function selectCategory(event){categoryId.value=categories.value[Number(event.detail.value)]?.id??'';clearFieldError('category');}
let sessionVersion=0,focusRevision=0,navigationRevision=0,pageVisible=true;
function resetDraft(){title.value='';description.value='';price.value='';images.value=[];categoryId.value='';condition.value='';goodsType.value='PHYSICAL';virtualDeliveryMode.value='SERVICE';tagIds.value=[];invalidField.value='';focusedField.value='';keyboardHeight.value=0;descriptionHelp.value=false;publishedId.value='';uncertainPublish.value=false;retryConfirming.value=false;openingPublications.value=false;focusRevision++;navigationRevision++;}
watch([()=>auth.user?.id,()=>!!auth.accessToken],()=>{
  sessionVersion++;meetupOnly.value=true;resetDraft();revision.value=null;editError.value='';editLoading.value=false;error.value='';categoryError.value='';categories.value=[];
  busy.value=false;uploading.value=false;categoriesLoading.value=false;tags.value=[];tagsLoading.value=false;tagsError.value='';
},{flush:'sync'});
function resetEditing(){focusRevision++;focusedField.value='';keyboardHeight.value=0;}
function finishEditing(){resetEditing();uni.hideKeyboard?.();}
function revealField(field,onlyWhenClipped=false){
  if(typeof document!=='undefined'&&typeof window!=='undefined'){
    const section=document.getElementById('publish-'+field);if(!section)return;
    const input=section.querySelector('input,textarea')||section,rect=input.getBoundingClientRect();
    const header=[...document.querySelectorAll('.web-header,uni-page-head')].find(el=>el.getBoundingClientRect().height>0);
    const viewport=window.visualViewport,top=Math.max(header?.getBoundingClientRect().bottom||0,viewport?.offsetTop||0)+12,bottom=(viewport?.offsetTop||0)+(viewport?.height||window.innerHeight)-16;
    if(!onlyWhenClipped||rect.top<top||rect.bottom>bottom)window.scrollBy({top:rect.top-top-Math.max(0,(bottom-top-rect.height)/2),behavior:'auto'});
  }else if(!onlyWhenClipped)uni.pageScrollTo({selector:'#publish-'+field,duration:220});
}
function focusInput(field){if(!pageVisible)return;const revision=++focusRevision;focusedField.value=field;void nextTick(()=>{if(pageVisible&&revision===focusRevision)revealField(field,true);});}
function blurField(field){if(focusedField.value===field){focusRevision++;focusedField.value='';}}
function keyboardChanged(event){if(!pageVisible)return;keyboardHeight.value=Math.max(0,Number(event.detail?.height)||0);if(!keyboardHeight.value)resetEditing();else{const field=focusedField.value;void nextTick(()=>{if(pageVisible&&field===focusedField.value)revealField(field,true);});}}
async function editDescription(){const version=sessionVersion,revision=++focusRevision;focusedField.value='';await nextTick();if(pageVisible&&version===sessionVersion&&revision===focusRevision)focusedField.value='description';}
function clearFieldError(field){if(invalidField.value===field){invalidField.value='';error.value='';}}
async function choose(sourceType){
  if(uploading.value||busy.value||!auth.accessToken||images.value.length>=9)return;
  finishEditing();
  const version=sessionVersion;uploading.value=true;
  if(!uncertainPublish.value&&(!invalidField.value||invalidField.value==='images')){error.value='';invalidField.value='';}
  uploadProgress.value='选择照片…';
  try{
    const selectedSource=Array.isArray(sourceType)&&sourceType.length?sourceType:await new Promise((resolve,reject)=>uni.showActionSheet({itemList:['拍照上传','从相册选择'],success:result=>resolve(result.tapIndex===0?['camera']:['album']),fail:reject}));
    if(version!==sessionVersion)return;
    uploadProgress.value='上传中…';
    await uploadImages('goods',selectedSource[0]==='camera'?1:9-images.value.length,false,{
      sourceType:selectedSource,
      onUploaded:(url,count)=>{if(version===sessionVersion){images.value.push(url);clearFieldError('images');uploadProgress.value='已上传 '+count+' 张';}}
    });
  }
  catch(e){if(version===sessionVersion&&!String(e.errMsg||'').includes('cancel'))showError(e.message||'图片上传失败，请重新选择。','images');}
  finally{if(version===sessionVersion)uploading.value=false;}
}
function setCover(index){if(busy.value||uploading.value||index<0||index>=images.value.length)return;const [cover]=images.value.splice(index,1);if(cover)images.value.unshift(cover);}
function movePhoto(index,direction){if(busy.value||uploading.value||index<0||index>=images.value.length)return;const target=index+direction;if(target<0||target>=images.value.length)return;[images.value[index],images.value[target]]=[images.value[target],images.value[index]];}
function removePhoto(index){if(busy.value||uploading.value||index<0||index>=images.value.length)return;images.value.splice(index,1);clearFieldError('images');}
async function photoActions(index){
  if(busy.value||uploading.value||!auth.accessToken||!images.value[index])return;
  finishEditing();
  const version=sessionVersion,url=images.value[index],actions=[];
  if(index>0)actions.push('设为封面','向前移动');
  if(index<images.value.length-1)actions.push('向后移动');
  actions.push('删除照片');
  try{
    const selection=await new Promise((resolve,reject)=>uni.showActionSheet({itemList:actions,success:resolve,fail:reject}));
    if(version!==sessionVersion||busy.value||uploading.value)return;
    const current=images.value.indexOf(url);if(current<0)return;
    const action=actions[selection.tapIndex];
    if(action==='设为封面')setCover(current);
    else if(action==='向前移动')movePhoto(current,-1);
    else if(action==='向后移动')movePhoto(current,1);
    else if(action==='删除照片')removePhoto(current);
  }catch(e){if(version===sessionVersion&&!String(e.errMsg||'').includes('cancel'))showError(e.message||'照片操作失败，请重试。','images');}
}
function preview(url){if(!images.value.includes(url))return;finishEditing();uni.previewImage({current:media(url),urls:images.value.map(media)});}
function showError(message,field=''){
  error.value=message;invalidField.value=field;if(pageVisible)finishEditing();else resetEditing();const version=sessionVersion;
  void nextTick(()=>{if(pageVisible&&version===sessionVersion)revealField(field||'error');});
}
async function checkPublications(){
  if(!pageVisible||openingPublications.value||!auth.accessToken)return;
  const version=sessionVersion,revision=++navigationRevision;openingPublications.value=true;finishEditing();
  const fail=()=>{if(pageVisible&&version===sessionVersion&&revision===navigationRevision){openingPublications.value=false;notify('页面暂未打开，请重试');}};
  try{uni.navigateTo({url:'/pages/mine/publications',fail});}catch{fail();}
}
async function confirmRetryPublish(){
  if(!pageVisible||!uncertainPublish.value||retryConfirming.value||busy.value||!auth.accessToken)return;
  const version=sessionVersion;retryConfirming.value=true;
  try{
    const result=await new Promise(resolve=>uni.showModal({title:'确认未发布成功？',content:'先检查「我的发布」。如果已有这件商品，请勿重复发布；确认没有后，再重新提交。',confirmText:'确认未发布',cancelText:'继续核对',success:resolve,fail:()=>resolve({confirm:false})}));
    if(pageVisible&&version===sessionVersion&&result.confirm){uncertainPublish.value=false;error.value='';invalidField.value='';}
  }finally{if(version===sessionVersion)retryConfirming.value=false;}
}
function completePublish(id){if(editingId.value){notify('修改已保存');const url='/pages/goods/detail?id='+id;if(uni.redirectTo)uni.redirectTo({url,fail:()=>go(url)});else go(url);return;}notify('发布成功，已上架');resetDraft();go('/pages/goods/detail?id='+id);}
async function submit(){
  if(!pageVisible||busy.value||uploading.value||!auth.accessToken||uncertainPublish.value||publishedId.value)return;
  if(editingId.value && (revision.value===null || editError.value || tagsLoading.value || tagsError.value))return;
  const issue=listingIssue({title:title.value,description:description.value,price:price.value,images:images.value,categoryId:selectedCategory.value?.id});
  if(issue){showError(issue.message,issue.field);return;}
  if(goodsType.value==='PHYSICAL'&&!conditionOptions.some(option=>option.value===condition.value)){showError('请按实际情况选择商品成色。','condition');return;}
  finishEditing();const version=sessionVersion;busy.value=true;error.value='';invalidField.value='';
  try{
    const payload={title:title.value.trim(),description:description.value.trim(),price:Number(price.value),categoryId:selectedCategory.value.id,images:[...images.value],tagIds:selectedTagIds(tagIds.value,tags.value),condition:goodsType.value==='VIRTUAL'?'VIRTUAL':condition.value,goodsType:goodsType.value,virtualDeliveryMode:goodsType.value==='VIRTUAL'?virtualDeliveryMode.value:null,deliveryMethod:goodsType.value==='VIRTUAL'?'VIRTUAL':originalDelivery.value};
    const id=editingId.value
      ?await request('/goods/'+editingId.value+'/edit','PUT',{...payload,revision:revision.value})
      :await request('/goods','POST',payload);
    if(version!==sessionVersion)return;
    if(!['string','number'].includes(typeof id)||!(/^[1-9]\d*$/.test(String(id)))||typeof id==='number'&&!Number.isSafeInteger(id))throw new Error('发布结果暂未确认，请先核对我的发布，避免重复提交。');
    publishedId.value=String(id);if(pageVisible)completePublish(id);
  }catch(e){if(version===sessionVersion){uncertainPublish.value=!editingId.value&&/操作可能已提交|发布结果暂未确认/.test(e.message||'');showError(e.message||'发布失败，请稍后重试。');}}finally{if(version===sessionVersion)busy.value=false;}
}
async function loadCategories(){
  if(categoriesLoading.value||!auth.accessToken)return;
  const version=sessionVersion;categoriesLoading.value=true;categoryError.value='';
  try{const result=flattenCategories(await loadCategoryTree());if(version!==sessionVersion)return;categories.value=result;if(!result.length)categoryError.value='暂无可用分类，请稍后重试。';}
  catch(e){if(version===sessionVersion)categoryError.value=e.message;}
  finally{if(version===sessionVersion)categoriesLoading.value=false;}
}
async function loadTags(){
  if(tagsLoading.value||!auth.accessToken)return;
  const version=sessionVersion;tagsLoading.value=true;tagsError.value='';
  try{
    const result=availableTags(await request('/tags'));
    if(version!==sessionVersion)return;
    tags.value=result;
    const valid=selectedTagIds(tagIds.value,result);
    if(valid.length!==tagIds.value.length)notify('部分标签已停用，已从选择中移除');
    tagIds.value=valid;
  }catch(e){if(version===sessionVersion)tagsError.value=e.message;}
  finally{if(version===sessionVersion)tagsLoading.value=false;}
}
onShow(()=>{pageVisible=true;resetEditing();navigationRevision++;openingPublications.value=false;if(publishedId.value){completePublish(publishedId.value);return;}if(auth.accessToken){void loadPaymentMode();loadCategories();if(editingId.value)void loadEdit().then(()=>{if(pageVisible&&revision.value!==null)loadTags();});else loadTags();}});
onHide(()=>{pageVisible=false;resetEditing();navigationRevision++;openingPublications.value=false;});
onUnload(()=>{pageVisible=false;resetEditing();sessionVersion++;navigationRevision++;openingPublications.value=false;retryConfirming.value=false;busy.value=false;uploading.value=false;categoriesLoading.value=false;tagsLoading.value=false;focusedField.value='';keyboardHeight.value=0;});
</script>
<style scoped>
.listing-editor{padding:10px 12px calc(94px + env(safe-area-inset-bottom));background:var(--brand-canvas)}.listing-editor .card{padding:15px 14px;border-radius:12px;box-shadow:none;margin-bottom:10px}.section-heading{margin-bottom:12px;display:flex;align-items:center;justify-content:space-between}.section-title{font-size:16px;font-weight:700;color:var(--brand-ink)}.required-mark{color:var(--brand-accent-ink);margin-left:4px;font-size:14px}.photo-count{font-size:14px;color:var(--brand-muted);font-variant-numeric:tabular-nums}.publish-photos{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.publish-photo{position:relative;aspect-ratio:1;overflow:hidden;border-radius:8px;background:var(--brand-fill)}.listing-editor .photo-preview{width:100%;height:100%;display:block;min-height:0;padding:0;border:0;border-radius:0;background:none}.photo-preview image{width:100%;height:100%;display:block}.cover-label{position:absolute;left:0;bottom:0;border-radius:0 6px 0 0;padding:4px 9px;background:var(--brand-accent);color:var(--brand-paper);font-size:14px;pointer-events:none}.listing-editor .photo-menu{position:absolute;right:0;bottom:0;width:44px;height:44px;min-height:44px;display:flex;align-items:center;justify-content:center;padding:0;border:0;border-radius:8px 0 0 0;background:rgba(var(--brand-ink-rgb), 0.65)}.listing-editor .photo-add{margin:0;min-width:0;min-height:0;aspect-ratio:1;display:flex;flex-direction:column;gap:8px;align-items:center;justify-content:center;border:1px dashed var(--brand-line);border-radius:8px;background:var(--brand-canvas);color:var(--brand-muted);font-size:14px;font-weight:400;line-height:1.4}.form-field{padding:0 0 14px;scroll-margin-top:12px}.field-heading{display:flex;align-items:center;justify-content:space-between;min-height:44px;margin-bottom:1px;gap:8px}.field-label{font-size:14px;font-weight:600;color:var(--brand-ink)}.listing-editor .editing-done,.listing-editor .description-help{margin:0;min-height:44px;padding:0 0 0 10px;display:flex;align-items:center;gap:5px;border:0;background:none;color:var(--brand-muted);font-size:14px;font-weight:400}.listing-editor .description-help{color:var(--brand-muted)}.description-guidance{margin-bottom:9px;padding:10px 11px;background:var(--brand-canvas);border-radius:6px;color:var(--brand-muted);font-size:14px;line-height:1.6}.description-footer{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;min-height:20px;margin-top:6px}.character-count{margin-left:auto;color:var(--brand-muted);font-size:14px;white-space:nowrap;font-variant-numeric:tabular-nums}.field-unit{font-size:14px;color:var(--brand-muted)}.field-error{display:block;color:var(--brand-danger);font-size:14px;line-height:1.5;margin-top:6px}.description-footer .field-error{margin-top:0}.has-error{outline:1px solid var(--brand-danger);outline-offset:2px;border-radius:6px}.condition-options :deep(.checklist-group){gap:7px}.condition-options :deep(.checklist-box.is--tag){box-sizing:border-box;min-height:44px;margin:0;padding:10px 12px;border:1px solid var(--brand-line);border-radius:7px}.condition-options :deep(.checklist-text){font-size:14px}.category-select{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:48px;padding:0 12px;border:1px solid var(--brand-line);border-radius:var(--field-radius);font-size:14px}.category-select>text{min-width:0;overflow-wrap:anywhere}.price-prefix{padding-left:13px;font-size:19px;font-weight:600;color:var(--brand-ink)}.price-field{padding-bottom:0}.information-card :deep(.uni-easyinput__content){min-height:48px}.information-card :deep(.uni-easyinput__content-input){height:48px;font-size:16px}.information-card :deep(.uni-easyinput__content-textarea){height:112px;min-height:112px;font-size:16px;line-height:1.6}.information-card :deep(.uni-easyinput__placeholder-class){font-size:14px}.publish-notice{display:block;padding:2px 4px 15px;color:var(--brand-muted);font-size:14px;line-height:1.6}.submit-error>view{flex:1;min-width:0}.listing-editor .retry-publish{display:block;margin:5px 0 0;min-height:44px;padding:0;background:none;border:0;color:var(--brand-accent-ink);font-size:14px;font-weight:500;text-align:left}.submit-error{display:flex;align-items:flex-start;gap:8px;padding:12px;margin-bottom:10px;background:var(--brand-canvas);border-radius:8px;color:var(--brand-danger);font-size:14px;line-height:1.5}.publish-submit{position:fixed;z-index:20;left:0;right:0;bottom:var(--window-bottom,0px);border-top:1px solid var(--brand-line);padding:10px 16px calc(10px + env(safe-area-inset-bottom));background:var(--brand-paper)}.submit-inner{display:flex;align-items:center;justify-content:space-between;gap:14px;max-width:692px;margin:0 auto}.submit-state{color:var(--brand-muted);font-size:14px}.submit-price{font-size:14px;font-weight:600;color:var(--brand-ink);min-width:0;overflow-wrap:anywhere}.submit-price>text{font-size:24px;margin-left:2px}.listing-editor .publish-button{margin:0;min-width:148px;min-height:48px;padding:0 24px;border:0;border-radius:24px;background:var(--brand-accent);color:var(--brand-paper);font-size:16px;font-weight:600;flex-shrink:0}.listing-editor .publish-button[disabled]{background:var(--brand-fill);color:var(--brand-muted);opacity:1}
@media(max-width:360px){.listing-editor{padding-left:10px;padding-right:10px}.listing-editor .card{padding-left:12px;padding-right:12px}.condition-options :deep(.checklist-box.is--tag){padding-left:9px;padding-right:9px}.listing-editor .publish-button{min-width:138px;padding:0 20px}}
.virtual-delivery-hint{display:flex;flex-direction:column;gap:7px;margin-top:10px;padding:11px 12px;background:var(--brand-canvas);border:1px solid var(--brand-line);border-radius:8px;color:var(--brand-muted);font-size:14px;line-height:1.6}.virtual-hint-title{font-size:14px;font-weight:650;color:var(--brand-muted)}
</style>
