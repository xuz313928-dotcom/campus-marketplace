<template>
  <view class="page customer-page profile-edit-page">
    <PageHeader title="资料与设置"/>
    <StatePanel v-if="loading" state="loading" title="正在加载个人资料"/>
    <StatePanel v-else-if="loadError" state="error" title="资料暂未同步" :description="loadError" action-text="重新加载" @action="load"/>
    <template v-else-if="loaded">
      <view class="settings-section">
        <view class="section-heading"><text>个人资料</text></view>
        <button class="avatar-row" :disabled="busy" aria-label="更换头像" @click="chooseAvatar">
          <view class="avatar-preview" aria-hidden="true"><image v-if="avatar&&!avatarFailed" :src="media(avatar)" mode="aspectFill" @error="avatarFailed=true"/><text v-else class="avatar-initial">{{avatarInitial}}</text></view>
          <view class="row-copy"><text class="field-title">头像</text><text v-if="!uploading&&avatarFailed" class="field-caption">头像加载失败，可重新选择</text><text v-else-if="!uploading&&avatar!==baseline.avatar" class="field-caption">保存资料后更新</text></view>
          <text class="avatar-change">{{uploading?'上传中':'更换'}}</text><uni-icons type="right" :size="12" color="var(--brand-muted)"/>
        </button>
        <view class="form-field"><view class="field-heading"><text>昵称</text><text>{{nickname.length}} / 20</text></view><uni-easyinput primary-color="var(--brand-accent)" v-model="nickname" :disabled="busy" :maxlength="20" placeholder="取一个方便大家称呼的昵称" :input-border="false"/></view>
        <view class="form-field bio-field"><view class="field-heading"><text>个人简介</text><text>{{bio.length}} / 200</text></view><uni-easyinput primary-color="var(--brand-accent)" v-model="bio" type="textarea" :disabled="busy" :maxlength="200" placeholder="介绍一下自己，或说说你的交易习惯" :input-border="false"/></view>
        <text v-if="profileError" class="form-error">{{profileError}}</text>
        <text v-if="savedMessage" class="saved-message">{{savedMessage}}</text>
        <button class="save-button" :disabled="busy||!dirty" :loading="saving" @click="saveProfile">{{saving?'正在保存':'保存资料'}}</button>
      </view>
      <view class="settings-section account-section">
        <view class="section-heading"><text>账号信息</text><uni-icons type="locked" :size="17" color="var(--brand-muted)"/></view>
        <view class="account-row"><text>用户名</text><text>{{profile.username}}</text></view>
        <view v-if="profile.campusName" class="account-row"><text>所在校区</text><text>{{profile.campusName}}</text></view>
        <view v-if="profile.email" class="account-row"><text>绑定邮箱</text><text>{{profile.email}}</text></view>
        <view v-if="profile.phone" class="account-row"><text>绑定手机</text><text>{{profile.phone}}</text></view>
        
      </view>
      <view class="settings-section password-section">
        <button class="password-toggle" :disabled="busy" @click="togglePassword"><view><uni-icons type="locked" :size="19" color="var(--brand-ink)"/><text>修改登录密码</text></view><uni-icons :type="passwordOpen?'up':'right'" :size="13" color="var(--brand-muted)"/></button>
        <view v-if="passwordOpen" class="password-form">
          
          <view class="form-field"><text class="field-title">当前密码</text><uni-easyinput primary-color="var(--brand-accent)" v-model="oldPassword" type="password" :disabled="busy" :maxlength="128" placeholder="输入当前登录密码" :input-border="false"/></view>
          <view class="form-field"><text class="field-title">新密码</text><uni-easyinput primary-color="var(--brand-accent)" v-model="newPassword" type="password" :disabled="busy" :maxlength="32" placeholder="8–32 位，含大小写字母和数字" :input-border="false"/></view>
          <view class="form-field"><text class="field-title">确认新密码</text><uni-easyinput primary-color="var(--brand-accent)" v-model="repeatPassword" type="password" :disabled="busy" :maxlength="32" placeholder="再输入一次新密码" :input-border="false"/></view>
          <text v-if="passwordError" class="form-error">{{passwordError}}</text>
          <button class="save-button" :disabled="busy" :loading="changingPassword" @click="changePassword">{{changingPassword?'正在修改':'确认修改'}}</button>
        </view>
      </view>
    </template>
  </view>
</template>
<script setup>
import PageHeader from '../../components/PageHeader.vue';
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import { onShow, onHide } from '@dcloudio/uni-app';
import StatePanel from '../../components/StatePanel.vue';
import { auth, request, requireAuth, uploadImages, media, saveAuth, clearAuth, go, notify } from '../../lib/api';
import { createPageSession, pageAccount } from '../../lib/page-session.mjs';
const profile=ref({}),loaded=ref(false),loading=ref(false),loadError=ref('');
const nickname=ref(''),bio=ref(''),avatar=ref(''),avatarFailed=ref(false),baseline=ref({nickname:'',bio:'',avatar:''});
const uploading=ref(false),saving=ref(false),profileError=ref(''),savedMessage=ref('');
const passwordOpen=ref(false),oldPassword=ref(''),newPassword=ref(''),repeatPassword=ref(''),passwordError=ref(''),changingPassword=ref(false);
const session=createPageSession(()=>pageAccount(auth));
const avatarSession=createPageSession(()=>pageAccount(auth)),passwordSession=createPageSession(()=>pageAccount(auth));
const active=ref(true),disposed=ref(false),pendingAvatar=ref(null),pendingRelogin=ref(false);
const busy=computed(()=>loading.value||uploading.value||saving.value||changingPassword.value);
const dirty=computed(()=>nickname.value.trim()!==baseline.value.nickname||bio.value.trim()!==baseline.value.bio||avatar.value!==baseline.value.avatar);
const textValue=value=>typeof value==='string'?value:'';
const avatarInitial=computed(()=>Array.from(nickname.value.trim()||profile.value.username||'')[0]?.toUpperCase()||'我');
const validAvatarPath=value=>typeof value==='string'&&/^\/(?:api\/)?uploads\/[A-Za-z0-9_./-]+\.(?:jpe?g|png|gif|webp)$/i.test(value)&&!value.includes('..');
function clearPasswords(){oldPassword.value='';newPassword.value='';repeatPassword.value='';}
function clearState(){
  pendingAvatar.value=null;pendingRelogin.value=false;profile.value={};loaded.value=false;loading.value=false;loadError.value='';
  nickname.value='';bio.value='';avatar.value='';avatarFailed.value=false;baseline.value={nickname:'',bio:'',avatar:''};
  uploading.value=false;saving.value=false;profileError.value='';savedMessage.value='';
  passwordOpen.value=false;passwordError.value='';changingPassword.value=false;clearPasswords();
}
function reset(){session.invalidate();avatarSession.invalidate();passwordSession.invalidate();clearState();}
watch(()=>pageAccount(auth),reset,{flush:'sync'});
watch(avatar,()=>{avatarFailed.value=false;},{flush:'sync'});
function applyProfile(value){
  profile.value=value;nickname.value=textValue(value.nickname);bio.value=textValue(value.bio);avatar.value=textValue(value.avatar);
  baseline.value={nickname:nickname.value.trim(),bio:bio.value.trim(),avatar:avatar.value};loaded.value=true;
}
async function load(){
  if(busy.value)return;
  if(!requireAuth()){reset();return;}
  const ticket=session.capture();loading.value=true;loadError.value='';
  try{
    const value=await request('/users/profile');
    if(!session.isCurrent(ticket))return;
    if(!value||typeof value!=='object'||Array.isArray(value)||!Number.isInteger(value.id)||value.id<=0||typeof value.username!=='string'||!value.username.trim()||(auth.user?.id!=null&&String(value.id)!==String(auth.user.id)))throw Error('个人资料返回异常，请重试');
    applyProfile(value);
  }catch(error){if(session.isCurrent(ticket)){loaded.value=false;profile.value={};loadError.value=error?.message||'资料加载失败，请重试';}}
  finally{if(session.isCurrent(ticket))loading.value=false;}
}
async function chooseAvatar(){
  if(busy.value||!loaded.value||!auth.accessToken)return;
  const ticket=avatarSession.capture();uploading.value=true;profileError.value='';savedMessage.value='';
  try{
    const urls=await uploadImages('avatar',1);
    if(!avatarSession.isCurrent(ticket))return;
    const value=Array.isArray(urls)?urls[0]:null;
    if(!validAvatarPath(value))throw Error('头像上传结果异常，请重新选择图片');
    if(active.value)avatar.value=value;else pendingAvatar.value={ticket,url:value};
  }catch(error){if(avatarSession.isCurrent(ticket)&&!/cancel/i.test(error?.errMsg||error?.message||'')){const message=error?.message||'头像上传失败，请重试';if(active.value)profileError.value=message;else pendingAvatar.value={ticket,error:message};}}
  finally{if(avatarSession.isCurrent(ticket))uploading.value=false;}
}
async function saveProfile(){
  if(busy.value||!loaded.value||!auth.accessToken||!dirty.value)return;
  profileError.value='';savedMessage.value='';
  const patch={};
  const nextNickname=nickname.value.trim(),nextBio=bio.value.trim();
  if(nextNickname!==baseline.value.nickname){if(!nextNickname||nextNickname.length>20){profileError.value='昵称需为 1–20 个字符';return;}patch.nickname=nextNickname;}
  if(nextBio.length>200){profileError.value='个人简介不能超过 200 个字符';return;}
  if(nextBio!==baseline.value.bio)patch.bio=nextBio;
  if(avatar.value!==baseline.value.avatar){
    if(!validAvatarPath(avatar.value)){profileError.value='请先上传有效头像';return;}
    patch.avatar=avatar.value;
  }
  const ticket=session.capture();saving.value=true;
  try{
    await request('/users/profile','PUT',patch);
    if(!session.isCurrent(ticket))return;
    applyProfile({...profile.value,...patch});
    const user={...auth.user};
    for(const key of ['nickname','bio','avatar'])if(Object.prototype.hasOwnProperty.call(patch,key))user[key]=patch[key];
    saveAuth({accessToken:auth.accessToken,refreshToken:auth.refreshToken,userInfo:user});
    savedMessage.value='资料已保存';notify('资料已保存');
  }catch(error){if(session.isCurrent(ticket))profileError.value=error?.message||'保存失败，请重试';}
  finally{if(session.isCurrent(ticket))saving.value=false;}
}
function togglePassword(){if(busy.value)return;passwordOpen.value=!passwordOpen.value;passwordError.value='';clearPasswords();}
async function changePassword(){
  if(busy.value||!loaded.value||!auth.accessToken)return;
  passwordError.value='';
  if(!oldPassword.value.trim()){passwordError.value='请输入当前密码';return;}
  if(newPassword.value.length<8||newPassword.value.length>32||!/[a-z]/.test(newPassword.value)||!/[A-Z]/.test(newPassword.value)||!/[0-9]/.test(newPassword.value)){passwordError.value='新密码需为 8–32 位，包含大小写字母和数字';return;}
  if(newPassword.value!==repeatPassword.value){passwordError.value='两次输入的新密码不一致';return;}
  if(newPassword.value===oldPassword.value){passwordError.value='新密码不能与当前密码相同';return;}
  const ticket=passwordSession.capture(),submittedToken=auth.accessToken;changingPassword.value=true;
  const payload={oldPassword:oldPassword.value,newPassword:newPassword.value};
  try{
    await request('/users/password','PUT',payload);
    if(!passwordSession.isCurrent(ticket)||(disposed.value&&auth.accessToken!==submittedToken))return;
    const wasActive=active.value;clearPasswords();clearAuth();reset();
    if(wasActive&&!disposed.value){notify('密码已修改，请重新登录');go('/pages/auth/index');}else if(!disposed.value)pendingRelogin.value=true;
  }catch(error){if(passwordSession.isCurrent(ticket)&&!disposed.value){clearPasswords();passwordError.value=error?.message||'密码修改失败，请重试';}}
  finally{payload.oldPassword='';payload.newPassword='';if(passwordSession.isCurrent(ticket))changingPassword.value=false;}
}
function leave(){
  const needsRefresh=saving.value;active.value=false;session.invalidate();loading.value=false;saving.value=false;
  clearPasswords();passwordOpen.value=false;passwordError.value='';
  if(needsRefresh){loaded.value=false;savedMessage.value='';}
}
function show(){
  active.value=true;
  if(pendingRelogin.value){pendingRelogin.value=false;notify('密码已修改，请重新登录');go('/pages/auth/index');return;}
  if(passwordError.value)passwordOpen.value=true;
  const pending=pendingAvatar.value;pendingAvatar.value=null;
  if(pending&&avatarSession.isCurrent(pending.ticket)){if(pending.url)avatar.value=pending.url;else profileError.value=pending.error;}
  // 回到页面同步后台改动；草稿、原生选图和密码操作期间保留用户输入。
  if(!loaded.value||(!dirty.value&&!busy.value&&!passwordOpen.value))return load();
}
function dispose(){active.value=false;disposed.value=true;session.invalidate();avatarSession.invalidate();clearState();}
onShow(show);onHide(leave);onBeforeUnmount(dispose);
</script>
<style scoped>
.profile-edit-page{max-width:760px;margin:0 auto;padding:14px 14px 30px;background:var(--brand-canvas);color:var(--brand-ink)}.settings-section{background:var(--brand-paper);padding:18px 18px 16px;border-radius:8px;margin-bottom:12px}.section-heading{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:16px;font-weight:700;line-height:1.5}.section-caption{font-size:14px;font-weight:400;color:var(--brand-muted)}.profile-edit-page .avatar-row{display:flex;align-items:center;gap:12px;width:100%;min-height:104px;padding:18px 0;background:transparent;border-radius:0;text-align:left;border-bottom:1px solid var(--brand-line);font-weight:400}.row-copy{flex:1;min-width:0}.field-title{display:block;font-size:14px;color:var(--brand-ink);line-height:1.5}.field-caption{display:block;font-size:14px;color:var(--brand-muted);margin-top:5px}.avatar-preview{display:flex;align-items:center;justify-content:center;width:64px;height:64px;flex:0 0 64px;background:var(--brand-fill);border-radius:50%;overflow:hidden}.avatar-initial{font-size:24px;font-weight:650;color:var(--brand-accent-ink)}.avatar-change{display:inline-flex;align-items:center;justify-content:center;min-height:44px;flex-shrink:0;font-size:14px;font-weight:600;color:var(--brand-accent-ink)}.avatar-preview image{width:100%;height:100%;display:block}.form-field{margin-top:18px}.field-heading{display:flex;align-items:center;justify-content:space-between;font-size:14px;line-height:1.5;margin-bottom:8px;color:var(--brand-ink)}.field-heading text:last-child{font-size:14px;color:var(--brand-muted)}.form-field>.field-title{margin-bottom:8px}.form-field :deep(.uni-easyinput__content){min-height:44px}.form-field :deep(.uni-easyinput__content-input){font-size:14px}.bio-field :deep(.uni-easyinput__content-textarea){min-height:94px;font-size:14px;line-height:1.6}.profile-edit-page .save-button{width:100%;min-height:44px;background:var(--brand-ink);color:var(--brand-paper);border-radius:8px;margin-top:18px;font-size:14px;font-weight:600;line-height:1.4}.form-error{display:block;margin-top:12px;font-size:14px;line-height:1.6;color:var(--brand-danger);overflow-wrap:anywhere}.saved-message{display:block;margin-top:12px;font-size:14px;color:var(--brand-accent-ink)}.account-section .section-heading{margin-bottom:8px}.account-row{display:flex;align-items:flex-start;justify-content:space-between;gap:18px;padding:12px 0;border-bottom:1px solid var(--brand-line);font-size:14px;line-height:1.6}.account-row text:first-child{flex-shrink:0;color:var(--brand-muted)}.account-row text:last-child{text-align:right;overflow-wrap:anywhere;min-width:0;color:var(--brand-muted)}.account-caption{display:block;font-size:14px;line-height:1.6;color:var(--brand-muted);margin-top:10px}.profile-edit-page .password-toggle{display:flex;align-items:center;justify-content:space-between;width:100%;padding:0;min-height:36px;background:transparent;border-radius:0;font-size:14px;font-weight:600}.password-toggle>view{display:flex;align-items:center;gap:10px}.profile-edit-page button:active{opacity:.75}.profile-edit-page button:focus-visible{outline:2px solid var(--brand-accent);outline-offset:2px}@media(min-width:600px){.profile-edit-page{padding:18px 22px 30px}.settings-section{padding:21px 24px}.section-caption{font-size:14px}}@media(max-width:360px){.profile-edit-page{padding:12px 10px 25px}.settings-section{padding:16px 14px}.section-caption{display:none}}
</style>



