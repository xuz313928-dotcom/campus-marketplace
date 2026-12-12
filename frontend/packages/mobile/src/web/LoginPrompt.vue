<template>
 <ElDialog :model-value="true" class="campus-login-dialog" width="420px" align-center append-to-body :title="title" @close="$emit('close')" @opened="focusFirst">
  <template #header>
   <div class="login-landscape" aria-hidden="true"><img :src="courtyard" alt=""/></div>
   <div class="campus-login-brand"><img :src="logo" alt="" width="32" height="32"/><h2>{{title}}</h2></div></template>
  <component :is="'form'" class="campus-login-form" ref="form" name="campus-market-login" method="post" autocomplete="off" @submit.prevent="needs2FA?verifyTwoFactor():submit()">
   <p v-if="error&&error!==codeError" class="campus-login-feedback is-error" role="alert">{{error}}</p>
   <p v-if="success&&success!==codeNotice" class="campus-login-feedback" role="status">{{success}}</p>
   <template v-if="needs2FA">
    <component :is="'label'" class="campus-login-field-label" for="auth-two-factor">动态码或恢复码</component>
    <ElInput v-model="twoFactorCode" v-auth-field="{name:'two-factor',autocomplete:'one-time-code'}" maxlength="32" placeholder="输入验证器中的动态码"/>
    <ElButton class="campus-login-submit" native-type="submit" :loading="busy">验证并登录</ElButton>
    <component :is="'button'" class="campus-login-link campus-login-back" type="button" :disabled="busy" @click="cancelTwoFactor">返回账号登录</component>
   </template>
   <template v-else>
    <div v-if="mode!=='reset'" class="campus-login-tabs" role="tablist" aria-label="账号入口">
     <component :is="'button'" class="campus-login-tab" v-for="(tab,index) in ['账号登录','注册账号']" :key="tab" type="button" role="tab" :aria-selected="mode===(index===0?'login':'register')" :class="{active:mode===(index===0?'login':'register')}" :disabled="busy||sending" @click="changeMode({currentIndex:index})">{{tab}}</component>
    </div>
    <template v-if="mode!=='reset'">
     <component :is="'label'" class="campus-login-field-label" for="auth-username">{{mode==='login'?'用户名或邮箱':'用户名'}}</component>
     <ElInput v-model="username" v-auth-field="{name:'username',autocomplete:'username',manualEntry:mode==='login'}" :maxlength="mode==='login'?128:20" :placeholder="mode==='login'?'输入用户名或邮箱':'设置用户名'"/>
    </template>
    <template v-if="mode!=='login'">
     <component :is="'label'" class="campus-login-field-label" for="auth-email">{{capabilities.campusEmailOnly&&mode==='register'?'校园邮箱':'邮箱'}}</component>
     <ElInput v-model="email" v-auth-field="{name:'email',autocomplete:'email'}" type="email" maxlength="254" placeholder="输入邮箱地址"/>
    </template>
    <div class="campus-login-label"><component :is="'label'" class="campus-login-field-label" for="auth-password">{{mode==='reset'?'新密码':'密码'}}</component><component :is="'button'" v-if="mode==='login'" class="campus-login-link" type="button" :disabled="busy" @click="openReset">忘记密码</component></div>
    <ElInput v-model="password" v-auth-field="{name:'password',autocomplete:mode==='login'?'current-password':'new-password',manualEntry:mode==='login'}" type="password" show-password maxlength="32" :placeholder="mode==='login'?'输入密码':'8–32 位，含大小写字母和数字'"/>
    <template v-if="mode!=='login'"><component :is="'label'" class="campus-login-field-label" for="auth-confirmation">确认密码</component><ElInput v-model="confirmation" v-auth-field="{name:'confirmation',autocomplete:'new-password'}" type="password" show-password maxlength="32" placeholder="再次输入密码"/></template>
    <template v-if="showImageChallenge">
     <component :is="'label'" class="campus-login-field-label" for="auth-captcha">图形验证码</component>
     <div class="campus-login-captcha"><ElInput v-model="captchaCode" v-auth-field="{name:'captcha',autocomplete:'off'}" maxlength="8" placeholder="图片中的字符"/><component :is="'button'" class="campus-login-refresh" type="button" aria-label="刷新图形验证码" :disabled="captchaLoading" @click="loadCaptcha"><img v-if="captcha.imageBase64" :src="captchaSource" alt="图形验证码"/><span v-else>{{captchaLoading?'加载中':'重新加载'}}</span></component></div>
    </template>
    <template v-if="requiresEmailCode">
     <component :is="'label'" class="campus-login-field-label" for="auth-email-code">邮箱验证码</component>
     <div class="campus-login-email"><ElInput v-model="emailCode" v-auth-field="{name:'email-code',autocomplete:'one-time-code'}" maxlength="6" inputmode="numeric" placeholder="6 位验证码"/><ElButton :loading="sending" :disabled="countdown>0||busy||captchaLoading" @click="sendEmailCode">{{countdown>0?countdown+'s':'获取验证码'}}</ElButton></div>
     <p v-if="codeError||codeNotice" class="campus-login-code" :class="{'is-error':codeError}" role="status">{{codeError||codeNotice}}</p>
    </template>
    <ElButton class="campus-login-submit" native-type="submit" :loading="busy" :disabled="sending||captchaLoading||(mode==='reset'&&!capabilities.passwordResetAvailable)">{{mode==='login'?'登录':mode==='register'?'创建账号':'重置密码'}}</ElButton>
    <component :is="'button'" v-if="mode==='reset'" class="campus-login-link campus-login-back" type="button" :disabled="busy||sending" @click="changeFlow('login')">返回账号登录</component>
   </template>
  </component>
  <template #footer><component :is="'button'" class="campus-login-skip" type="button" @click="$emit('close')">暂不登录，先逛逛 </component></template>
 </ElDialog>
</template>
<script setup>
import 'element-plus/es/components/dialog/style/css.mjs';
import 'element-plus/es/components/input/style/css.mjs';
import 'element-plus/es/components/button/style/css.mjs';
import {ref,computed,onMounted,onBeforeUnmount,nextTick} from 'vue';
import {ElDialog,ElInput,ElButton} from 'element-plus';
import './login-prompt.css';
import courtyard from './assets/campus-courtyard.webp';
import {auth,request,saveAuth,notify} from '../lib/api';
import {createAuthForm} from '../lib/auth-controller.mjs';
const props=defineProps({redirect:{type:String,default:'/pages/home/index'},logo:{type:String,default:'/static/branding/campus.svg'}});
const emit=defineEmits(['close','authenticated']);
const {vAuthField,mode,username,password,email,confirmation,emailCode,captchaCode,captcha,busy,error,success,needs2FA,twoFactorCode,captchaLoading,sending,codeSent,countdown,returnTo,capabilities,capabilitiesKnown,requiresEmailCode,showImageChallenge,captchaSource,codeError,codeNotice,loadCapabilities,loadCaptcha,changeFlow,changeMode,openReset,submit,sendEmailCode,verifyTwoFactor,cancelTwoFactor,initialize,dispose}=createAuthForm({auth,request,saveAuth,notify,go:path=>emit('authenticated',path)});
const form=ref(null);
const title=computed(()=>needs2FA.value?'两步验证':mode.value==='reset'?'找回密码':mode.value==='register'?'加入校园集市':'登录校园集市');
function focusFirst(){void nextTick(()=>form.value?.querySelector('input')?.focus({preventScroll:true}));}
onMounted(()=>initialize({redirect:props.redirect}));
onBeforeUnmount(dispose);
</script>

