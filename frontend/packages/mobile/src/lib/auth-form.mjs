const defaultReturnPath='/pages/mine/index';
export function safeReturnPath(value){
 let path=String(value||'').trim();
 // UniApp and the desktop shell can each encode the redirect. Stop at the path
 // so percent-encoded characters inside its query keep their original meaning.
 for(let depth=0;depth<3&&!path.startsWith('/');depth++){
  try{const decoded=decodeURIComponent(path);if(decoded===path)break;path=decoded;}catch{return defaultReturnPath;}
 }
 return /^\/pages\/[a-z0-9_/-]+(?:[?][^#]*)?$/i.test(path)&&!/^\/pages\/auth(?:\/|$)/i.test(path)?path:defaultReturnPath;
}
export function passwordIssue(value){return typeof value!=='string'||value.length<8||value.length>32||!/[a-z]/.test(value)||!/[A-Z]/.test(value)||!/[0-9]/.test(value)?'密码须为8–32位，包含大小写字母和数字':'';}
export function emailIssue(value,campusOnly=false){const email=String(value||'').trim();if(!/^[^\s@<>]+@[^\s@<>]+[.][^\s@<>]+$/.test(email))return'请填写有效邮箱';return campusOnly&&!/^[^\s@]+@[^\s@]+[.]edu(?:[.]cn)?$/i.test(email)?'请填写校园 .edu 或 .edu.cn 邮箱':'';}
export function authIssue(mode,{username,password,email,confirmation,code},capabilities={}){if(mode==='login')return!String(username||'').trim()?'请填写用户名或邮箱':!password?'请填写密码':'';if(mode==='register'&&!/^[a-z0-9_]{3,20}$/i.test(String(username||'').trim()))return'用户名须为3–20位字母、数字或下划线';const problem=emailIssue(email,mode==='register'&&capabilities.campusEmailOnly!==false)||passwordIssue(password);if(problem)return problem;if(password!==confirmation)return'两次输入的密码不一致';if((mode==='reset'||capabilities.registrationEmailCodeRequired)&&!/^\d{6}$/.test(String(code||'').trim()))return'请填写6位邮箱验证码';return'';}
