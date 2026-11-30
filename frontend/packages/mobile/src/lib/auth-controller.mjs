import {ref,computed,watch} from 'vue';
import {authIssue,emailIssue,safeReturnPath} from './auth-form.mjs';

export function createAuthForm({auth,request,saveAuth,notify,go,setInterval=globalThis.setInterval,clearInterval=globalThis.clearInterval}){
// UniApp's wrapper does not forward these attributes to its native input.
const manualAuthFields=new WeakSet();
const vAuthField=(element,{value})=>{
  const input=element.querySelector?.('input');
  if(!input)return;
  input.id='auth-'+value.name;
  input.name='campus-market-'+value.name;
  input.autocomplete=value.autocomplete==='off'?'off':'section-campusmarket '+value.autocomplete;
  // Both portals share an origin. Open blank; enable normal entry on the first interaction.
  if(value.manualEntry&&!manualAuthFields.has(input)){
    manualAuthFields.add(input);
    input.readOnly=true;
    const unlock=()=>{
      input.readOnly=false;
      input.removeEventListener('pointerdown',unlock);
      input.removeEventListener('focus',unlock);
    };
    input.addEventListener('pointerdown',unlock);
    input.addEventListener('focus',unlock);
  }else if(!value.manualEntry)input.readOnly=false;
};
const codeError=ref(''),codeNotice=ref('');
const mode=ref('login'),username=ref(''),password=ref(''),email=ref(''),confirmation=ref(''),emailCode=ref(''),captchaCode=ref(''),captcha=ref({}),busy=ref(false),error=ref(''),success=ref(''),needs2FA=ref(false),twoFactorCode=ref(''),captchaLoading=ref(false),sending=ref(false),codeSent=ref(false),countdown=ref(0),returnTo=ref('/pages/mine/index');
const capabilities=ref({campusEmailOnly:false,registrationCaptchaRequired:true,registerAutoLogin:false,registrationEmailCodeRequired:false,emailCodeAvailable:false,passwordResetAvailable:false}),capabilitiesKnown=ref(false);
const requiresEmailCode=computed(()=>mode.value==='reset'||mode.value==='register'&&capabilities.value.registrationEmailCodeRequired);
const showImageChallenge=computed(()=>!needs2FA.value&&(mode.value==='login'||!requiresEmailCode.value||!codeSent.value));
const captchaSource=computed(()=>captcha.value.imageBase64?.startsWith('data:')?captcha.value.imageBase64:'data:image/png;base64,'+captcha.value.imageBase64);
let disposed=false,pageVersion=0,captchaVersion=0,timer;
const loginContext=()=>JSON.stringify([auth.accessToken||'',auth.user?.id??null]);
const currentOperation=(version,context)=>!disposed&&version===pageVersion&&context===loginContext();
function clearSecrets(){password.value='';confirmation.value='';emailCode.value='';twoFactorCode.value='';}
function clearCode(){clearInterval(timer);countdown.value=0;codeSent.value=false;emailCode.value='';}
const stopContext=watch(loginContext,()=>{pageVersion++;captchaVersion++;busy.value=false;sending.value=false;captchaLoading.value=false;clearSecrets();clearCode();codeError.value='';codeNotice.value='';needs2FA.value=false;captcha.value={};captchaCode.value='';error.value='';},{flush:'sync'});
const stopEmail=watch(email,()=>{if(!busy.value&&!sending.value){clearCode();codeError.value='';codeNotice.value='';}});
async function loadCapabilities(){const context=loginContext();try{const value=await request('/auth/capabilities');if(!disposed&&context===loginContext()){capabilities.value={...capabilities.value,...value};capabilitiesKnown.value=true;}}catch{}}
async function loadCaptcha(){if(disposed||captchaLoading.value)return;const version=++captchaVersion,context=loginContext();captchaLoading.value=true;const current=()=>!disposed&&version===captchaVersion&&context===loginContext();try{const result=await request('/captcha/image');if(current()){captcha.value=result;captchaCode.value='';}}catch(e){if(current()){captcha.value={};error.value=e.message;}}finally{if(current())captchaLoading.value=false;}}
async function changeFlow(next){if(disposed||busy.value||sending.value)return;pageVersion++;captchaVersion++;captchaLoading.value=false;captcha.value={};captchaCode.value='';mode.value=next;clearSecrets();clearCode();error.value='';success.value='';codeError.value='';codeNotice.value='';await loadCaptcha();}
function changeMode(event){if(![0,1].includes(event?.currentIndex))return;const next=event.currentIndex===0?'login':'register';if(next!==mode.value)return changeFlow(next);}
function openReset(){if(username.value.includes('@'))email.value=username.value.trim();return changeFlow('reset');}
function finish(data){if(!data||typeof data.accessToken!=='string'||!data.accessToken.trim())throw Error('登录响应缺少访问凭证');const path=returnTo.value;saveAuth(data);clearSecrets();needs2FA.value=false;notify(data.registered?'注册成功':'登录成功');go(path);}
async function humanProof(){if(!captcha.value.captchaId||!captchaCode.value.trim())throw Error('请填写图形验证码');return request('/captcha/verify','POST',{type:'image',captchaId:captcha.value.captchaId,captchaCode:captchaCode.value.trim()});}
async function submit(){if(disposed||busy.value||sending.value||captchaLoading.value)return;error.value='';success.value='';const problem=authIssue(mode.value,{username:username.value,password:password.value,email:email.value,confirmation:confirmation.value,code:emailCode.value},capabilities.value);if(problem){error.value=problem;return;}if(mode.value==='reset'&&!capabilities.value.passwordResetAvailable){error.value='邮箱找回暂未开通，请联系平台管理员';return;}const version=pageVersion,context=loginContext(),current=()=>currentOperation(version,context);busy.value=true;try{if(mode.value==='register'){let proof;if(!capabilities.value.registrationEmailCodeRequired){proof=await humanProof();if(!current())return;}const data=await request(capabilities.value.registrationEmailCodeRequired?'/auth/register/by-email':'/auth/register','POST',{username:username.value.trim(),password:password.value,email:email.value.trim(),code:emailCode.value.trim(),captchaToken:proof?.captchaToken,autoLogin:true});if(!current())return;if(data?.accessToken){finish(data);return;}clearSecrets();mode.value='login';clearCode();success.value='注册成功，请登录';await loadCaptcha();}else if(mode.value==='reset'){await request('/auth/password/reset/email','POST',{email:email.value.trim(),code:emailCode.value.trim(),newPassword:password.value});if(!current())return;username.value=email.value.trim();clearSecrets();clearCode();mode.value='login';success.value='密码已重置，请使用新密码登录';await loadCaptcha();}else{const verified=await humanProof();if(!current())return;const data=await request('/auth/login','POST',{username:username.value.trim(),password:password.value,captchaToken:verified.captchaToken});if(!current())return;if(data?.requires2FA){needs2FA.value=true;twoFactorCode.value='';return;}finish(data);}}catch(e){if(current()){error.value=e.message;if(mode.value==='login'||mode.value==='register'&&!requiresEmailCode.value)await loadCaptcha();}}finally{if(!disposed&&version===pageVersion)busy.value=false;}}
async function sendEmailCode(){
 if(disposed||busy.value||sending.value||countdown.value>0)return;
 error.value='';success.value='';codeError.value='';codeNotice.value='';
 const failCode=message=>{error.value=message;codeError.value=message;};
 if(!capabilities.value.emailCodeAvailable){failCode('邮箱验证服务尚未开通，请稍后重试或联系平台管理员');return;}
 const issue=emailIssue(email.value,mode.value==='register'&&capabilities.value.campusEmailOnly);
 if(issue){failCode(issue);return;}
 if(codeSent.value){codeSent.value=false;await loadCaptcha();codeNotice.value='请填写新的图形验证码，再点击获取验证码';return;}
 const version=pageVersion,context=loginContext(),current=()=>currentOperation(version,context);sending.value=true;
 try{
  const verified=await humanProof();if(!current())return;
  const route=mode.value==='reset'?'/auth/password/reset/code/email':'/auth/register/code';
  const response=await request(route,'POST',{email:email.value.trim(),captchaToken:verified.captchaToken});if(!current())return;
  codeSent.value=true;countdown.value=Math.max(1,Number(response?.resendAfterSeconds)||60);
  success.value=mode.value==='reset'?'如该邮箱已注册，验证码将发送至邮箱，请查看收件箱':'验证码已发送，请查看收件箱';codeNotice.value=success.value;
  clearInterval(timer);timer=setInterval(()=>{if(countdown.value>0)countdown.value--;else clearInterval(timer);},1000);
 }catch(e){if(current()){failCode(e.message);await loadCaptcha();}}
 finally{if(current())sending.value=false;}
}
async function verifyTwoFactor(){if(disposed||busy.value)return;if(!twoFactorCode.value.trim()){error.value='请输入动态码或恢复码';return;}const version=pageVersion,context=loginContext();busy.value=true;error.value='';try{const data=await request('/auth/login','POST',{username:username.value.trim(),password:password.value,twoFactorCode:twoFactorCode.value.trim()});if(currentOperation(version,context))finish(data);}catch(e){if(currentOperation(version,context))error.value=e.message;}finally{if(!disposed&&version===pageVersion)busy.value=false;}}
async function cancelTwoFactor(){if(disposed||busy.value)return;needs2FA.value=false;twoFactorCode.value='';password.value='';error.value='';await loadCaptcha();}
function initialize(options){returnTo.value=safeReturnPath(options?.redirect);void loadCapabilities();return loadCaptcha();}
function dispose(){disposed=true;pageVersion++;captchaVersion++;clearSecrets();clearInterval(timer);busy.value=false;sending.value=false;captchaLoading.value=false;stopContext();stopEmail();}
return {vAuthField,mode,username,password,email,confirmation,emailCode,captchaCode,captcha,busy,error,success,needs2FA,twoFactorCode,captchaLoading,sending,codeSent,countdown,returnTo,capabilities,capabilitiesKnown,requiresEmailCode,showImageChallenge,captchaSource,codeError,codeNotice,loadCapabilities,loadCaptcha,changeFlow,changeMode,openReset,submit,sendEmailCode,verifyTwoFactor,cancelTwoFactor,initialize,dispose};
}
