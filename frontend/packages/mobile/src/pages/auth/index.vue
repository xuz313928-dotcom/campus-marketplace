<template>
  <view v-if="!webPortal" class="page narrow auth-page" :class="'auth-flow-'+(needs2FA?'verify':mode)">
    <!-- #ifdef H5 -->
    <view class="account-landscape" aria-hidden="true">
      <image src="../../web/assets/campus-courtyard.webp" mode="aspectFill"/>
    </view>
    <!-- #endif -->
    <view class="hero auth-hero"><text class="title" role="heading" aria-level="1">{{needs2FA?'两步验证':mode==='reset'?'找回密码':mode==='register'?'创建账号':'登录校园集市'}}</text></view>
    <view class="card auth-card">
      <!-- #ifdef H5 -->
      <component :is="'form'" id="campus-auth-form" name="campus-market-login" method="post" autocomplete="off" @submit.prevent="needs2FA?verifyTwoFactor():submit()">
      <!-- #endif -->
      <view v-if="error&&error!==codeError" class="auth-error" role="alert" aria-live="polite">{{error}}</view>
      <view v-if="success&&success!==codeNotice" class="auth-success" role="status">{{success}}</view>
      <template v-if="needs2FA">
        <text class="label">动态码或恢复码</text><uni-easyinput primary-color="var(--brand-accent)" v-auth-field="{name:'two-factor-code',autocomplete:'one-time-code'}" v-model="twoFactorCode" :maxlength="32" :disabled="busy" placeholder="填写验证器中的动态码" @confirm="verifyTwoFactor"/>
        <button class="primary full mt" :loading="busy" :disabled="busy" @click="verifyTwoFactor">验证并登录</button><button class="text-button full mt" :disabled="busy" @click="cancelTwoFactor">返回登录</button>
      </template>
      <template v-else>
        <uni-segmented-control v-if="mode!=='reset'" :current="mode==='login'?0:1" :values="['账号登录','注册账号']" style-type="text" active-color="var(--brand-ink)" @clickItem="changeMode"/>
        <template v-if="mode!=='reset'"><text class="label">{{mode==='login'?'用户名或邮箱':'用户名'}}</text><uni-easyinput primary-color="var(--brand-accent)" v-auth-field="{name:'username',autocomplete:'username',manualEntry:mode==='login'}" v-model="username" prefix-icon="person" :maxlength="mode==='login'?128:20" :disabled="busy" :placeholder="mode==='login'?'输入用户名或绑定邮箱':'3–20位字母、数字或下划线'" confirm-type="next"/></template>
        <template v-if="mode!=='login'"><text class="label">{{mode==='reset'?'绑定邮箱':capabilities.campusEmailOnly?'校园邮箱':'邮箱'}}</text><uni-easyinput primary-color="var(--brand-accent)" v-auth-field="{name:'email',autocomplete:'email'}" v-model="email" prefix-icon="email" :maxlength="128" :disabled="busy||sending" :placeholder="mode==='reset'?'填写注册时绑定的邮箱':capabilities.campusEmailOnly?'例如 name@school.edu.cn':'QQ、163、Gmail 等常用邮箱'"/></template>
        <view class="auth-label-row"><text class="label">{{mode==='reset'?'新密码':'密码'}}</text><button v-if="mode==='login'" class="text-button forgot-link" :disabled="busy" @click="openReset">忘记密码</button></view>
        <uni-easyinput primary-color="var(--brand-accent)" v-auth-field="{name:'password',autocomplete:mode==='login'?'current-password':'new-password',manualEntry:mode==='login'}" v-model="password" type="password" prefix-icon="locked" :maxlength="32" :trim="false" :disabled="busy" :placeholder="mode==='login'?'输入密码':'8–32位，包含大小写字母和数字'" confirm-type="done" @confirm="submit"/>
        <template v-if="mode!=='login'"><text class="label">确认密码</text><uni-easyinput primary-color="var(--brand-accent)" v-auth-field="{name:'password-confirmation',autocomplete:'new-password'}" v-model="confirmation" type="password" prefix-icon="locked" :maxlength="32" :trim="false" :disabled="busy" placeholder="再输入一次密码"/></template>
        <template v-if="showImageChallenge"><text class="label">图形验证码</text><view class="captcha-row"><uni-easyinput primary-color="var(--brand-accent)" v-auth-field="{name:'captcha',autocomplete:'off'}" v-model="captchaCode" :maxlength="6" :disabled="busy||captchaLoading||sending" placeholder="图片中的字符" @confirm="requiresEmailCode?sendEmailCode():submit()"/><button class="captcha-image" :disabled="busy||captchaLoading||sending" aria-label="更换图形验证码" @click="loadCaptcha"><image v-if="captcha.imageBase64&&!captchaLoading" :src="captchaSource" mode="aspectFit"/><text v-else>{{captchaLoading?'加载中…':'点击加载'}}</text></button></view></template>
        <template v-if="requiresEmailCode"><text class="label">邮箱验证码</text><view class="email-code-row"><uni-easyinput primary-color="var(--brand-accent)" v-auth-field="{name:'email-code',autocomplete:'one-time-code'}" v-model="emailCode" :maxlength="6" type="number" :disabled="busy" placeholder="邮件中的6位验证码"/><button class="code-button" :loading="sending" :disabled="busy||sending||countdown>0" @click="sendEmailCode">{{countdown>0?countdown+'秒后重发':codeSent?'重新获取':'获取验证码'}}</button></view></template>
        <view v-if="requiresEmailCode&&(sending||codeError||codeNotice)" class="code-feedback" :class="{'code-feedback-error':codeError}" role="status" aria-live="polite"><text v-if="sending">正在发送验证码…</text><text v-else-if="codeError">{{codeError}}</text><text v-else-if="codeNotice">{{codeNotice}}</text></view>
        <view v-if="mode==='reset'&&!capabilities.passwordResetAvailable" class="auth-service-note">邮箱找回暂未开通，请联系平台客服。</view>
        
        <button class="primary full auth-submit" :loading="busy" :disabled="busy||sending||captchaLoading||mode==='reset'&&!capabilities.passwordResetAvailable" @click="submit">{{mode==='login'?'登录':mode==='register'?(capabilities.registerAutoLogin?'注册并登录':'创建账号'):'重置密码'}}</button>
        <button v-if="mode==='reset'" class="text-button full return-login" :disabled="busy||sending" @click="changeFlow('login')">返回登录</button>
      </template>
      <!-- #ifdef H5 -->
      </component>
      <!-- #endif -->
    </view>
  </view>
</template>
<script setup>
import {onLoad,onUnload} from '@dcloudio/uni-app';
import {watch} from 'vue';
import {auth,request,saveAuth,notify,go} from '../../lib/api';
import {createAuthForm} from '../../lib/auth-controller.mjs';
const webPortal=typeof __CAMPUS_WEB__!=='undefined'&&__CAMPUS_WEB__;
const {vAuthField,mode,username,password,email,confirmation,emailCode,captchaCode,captcha,busy,error,success,needs2FA,twoFactorCode,captchaLoading,sending,codeSent,countdown,returnTo,capabilities,capabilitiesKnown,requiresEmailCode,showImageChallenge,captchaSource,codeError,codeNotice,loadCapabilities,loadCaptcha,changeFlow,changeMode,openReset,submit,sendEmailCode,verifyTwoFactor,cancelTwoFactor,initialize,dispose}=createAuthForm({auth,request,saveAuth,notify,go});
if(!webPortal)watch([mode,needs2FA],()=>uni.setNavigationBarTitle({title:needs2FA.value?'两步验证':mode.value==='reset'?'找回密码':mode.value==='register'?'创建账号':'登录校园集市'}),{immediate:true});
onLoad(options=>{if(!webPortal)return initialize(options);});
onUnload(dispose);
</script>
<style scoped>
.auth-page{max-width:480px}.auth-hero{padding:14px 2px 20px;background:transparent}.auth-hero .title{font-size:25px;letter-spacing:-.6px}.auth-hero .muted{display:block;margin-top:8px;font-size:13px}.auth-card{padding:22px 20px;border-radius:12px}.auth-error,.auth-success,.auth-service-note{font-size:12px;line-height:1.65;padding:10px 12px;border-radius:6px;margin:0 0 14px}.auth-error{color:var(--brand-danger);background:var(--brand-canvas)}.auth-success{color:var(--brand-success);background:var(--brand-fill)}.auth-service-note{color:var(--brand-muted);background:var(--brand-fill);margin-top:14px}.auth-label-row{display:flex;align-items:center;justify-content:space-between}.auth-label-row .label{margin-bottom:8px}.forgot-link{font-size:12px;min-height:44px;margin:8px 0 0;padding:10px 0 10px 16px;color:var(--brand-muted)}.captcha-row,.email-code-row{display:flex;align-items:center;gap:10px}.captcha-row :deep(.uni-easyinput),.email-code-row :deep(.uni-easyinput){min-width:0;flex:1}.captcha-image{display:flex;align-items:center;justify-content:center;width:112px;height:44px;flex-shrink:0;margin:0;padding:0;background:var(--brand-fill);font-size:12px}.captcha-image image{width:112px;height:44px}.code-button{height:44px;line-height:44px;padding:0 12px;margin:0;font-size:12px;color:var(--brand-ink);background:var(--brand-fill);flex-shrink:0}.auth-submit{margin-top:24px;min-height:46px}.return-login{margin-top:12px;min-height:44px}.auth-page :deep(.uni-easyinput__content){min-height:44px}.auth-page :deep(.uni-segmented-control){margin-bottom:20px}@media(max-width:380px){.auth-card{padding:18px 14px}.captcha-image,.captcha-image image{width:98px}.email-code-row{gap:6px}.code-button{padding:0 8px}}
.code-feedback{margin-top:9px;min-height:20px;font-size:12px;line-height:1.6;color:var(--brand-accent-ink);overflow-wrap:anywhere}.code-feedback-error{color:var(--brand-danger)}.auth-page .code-button{min-width:104px;white-space:nowrap}.auth-page .auth-submit{margin-top:18px}@media(max-width:480px){.auth-page{padding:18px 16px 30px;background:var(--brand-paper);min-height:calc(100vh - 44px)}.auth-card{padding:0;border-radius:0}.auth-hero{padding:5px 0 18px}.auth-hero .title{font-size:24px}.auth-hero .muted{display:none}.auth-page .label{margin-top:18px}.auth-page .captcha-image{border:1px solid var(--brand-line);border-radius:6px}.auth-page .code-button{min-height:44px;border-radius:6px;background:var(--brand-ink);color:var(--brand-paper)}.auth-page .auth-submit{border-radius:6px;background:var(--brand-ink);color:var(--brand-paper)}.auth-page .auth-error,.auth-page .auth-success{margin-top:12px}}
</style>
