import { reactive } from 'vue';
import { favoriteReads } from './favorite-reads.mjs';
import { postVideoError } from './community.mjs';
import { createSessionRequest } from './session-request.mjs';
import { markMarketEntry } from './home-navigation.mjs';
import { requestLoginPrompt } from './login-prompt.mjs';
import {openDesktopPage} from './desktop-context.mjs';

const saved = uni.getStorageSync('campus-mobile-auth') || {};
export const auth = reactive({ accessToken: saved.accessToken || '', refreshToken: saved.refreshToken || '', user: saved.user || null });
let defaultBase = 'http://127.0.0.1:8200/api';
// #ifdef H5
defaultBase = '/api';
// #endif
export const API_BASE = import.meta.env.VITE_API_BASE_URL || defaultBase;
let sessionVersion = 0;
const pendingReads=new Map();
function storeAuth(data) { auth.accessToken = data.accessToken; auth.refreshToken = data.refreshToken || auth.refreshToken; auth.user = data.userInfo || data.user || auth.user; uni.setStorageSync('campus-mobile-auth', { ...auth }); }
export function saveAuth(data) { pendingReads.clear(); favoriteReads.invalidate(); sessionVersion++; storeAuth(data); }
export function clearAuth() { favoriteReads.invalidate(); sessionVersion++; auth.accessToken = ''; auth.refreshToken = ''; auth.user = null; uni.removeStorageSync('campus-mobile-auth'); }
function transport(path, method, data, token, readTimeout) {
  // #ifdef H5
  if (!token && method==='GET' && data===undefined && API_BASE==='/api' && typeof window!=='undefined') {
    const early=window.takeProductRequest?.(path);
    if(early)return early.then(result=>result||transport(path,method,data,token,readTimeout));
  }
  // #endif
  return new Promise((resolve, reject) => uni.request({ url: API_BASE + path, method, data, timeout: /^\/logistics\/order\/\d+\/sync$/.test(path) || path === '/algorithms/assistant' || method === 'POST' && /^\/support\/conversations\/[1-9]\d*\/messages$/.test(path) ? 35000 : (readTimeout || 20000), header: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, success: resolve, fail: () => reject(new Error('网络连接失败，请检查网络后重试')) }));
}
function serializeRefresh(work) {
  const run = () => {
    const stored = uni.getStorageSync('campus-mobile-auth') || {};
    if (stored.refreshToken !== auth.refreshToken) {
      if (!stored.accessToken) clearAuth();
      else if (String(stored.user?.id) !== String(auth.user?.id)) saveAuth(stored);
      else storeAuth(stored);
    }
    return work();
  };
  // #ifdef H5
  if (typeof navigator !== 'undefined' && navigator.locks) return navigator.locks.request('campus-account-refresh', run);
  // #endif
  return run();
}
const sessionRequest = createSessionRequest({
  serializeRefresh,
  getSession: () => ({ version: sessionVersion, accessToken: auth.accessToken, refreshToken: auth.refreshToken }),
  transport,
  saveRefreshedAuth: storeAuth,
  clearSession: clearAuth
});
export async function request(path,method='GET',data,sendTransport){
  const read=method.toUpperCase()==='GET'&&data===undefined&&sendTransport===undefined;
  const key=sessionVersion+':'+(auth.user?.campusId??'')+':'+path;
  if(read&&pendingReads.has(key))return pendingReads.get(key);
  if(!read)pendingReads.clear();
  const operation=sessionRequest(path,method,data,sendTransport).then(value=>{
    if(!read)pendingReads.clear();
    if(['POST','DELETE'].includes(method.toUpperCase())&&/^\/favorites\/[1-9]\d*$/.test(path))favoriteReads.invalidate();
    return value;
  }).finally(()=>{if(pendingReads.get(key)===operation)pendingReads.delete(key);});
  if(read)pendingReads.set(key,operation);
  return operation;
}
export function loadFavoritePage(path,force=false){
  const account=auth.accessToken?sessionVersion+':'+(auth.user?.id??auth.user?.username??'current')+':campus:'+(auth.user?.campusId??''):'';
  return favoriteReads.read(account,path,()=>request(path),{force});
}
export function warmFavorites(){
  if(auth.accessToken)return loadFavoritePage('/favorites?page=0&size=20').catch(()=>{});
}

export function query(params) { const values = Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null); return values.length ? '?' + values.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join('&') : ''; }
export function go(path) {
  if(requestLoginPrompt(path))return;
  // #ifdef H5
  if(typeof window!=='undefined'&&typeof path==='string')window.warmProductImages?.(path);
  // #endif
  // Explicit API members survive UniApp H5 tree shaking; never pass window.uni wholesale.
  const navigation={navigateTo:options=>uni.navigateTo(options),redirectTo:options=>uni.redirectTo(options),switchTab:options=>uni.switchTab(options)};
  openDesktopPage(path,navigation,{onMarketEntry:markMarketEntry,onFail:()=>notify('页面暂未打开，请重试')});
}
export function requireAuth() { if (auth.accessToken) return true; const pages=typeof getCurrentPages==='function'?getCurrentPages():[];const current=pages[pages.length-1];const route=current?.route;const options=Object.fromEntries(Object.entries(current?.options||{}).filter(([key,value])=>!/token|password|cookie|authorization/i.test(key)&&String(value).length<=256));const redirect=route&&!route.startsWith('pages/auth/')?'/'+route+query(options):'/pages/mine/index';go('/pages/auth/index?redirect='+encodeURIComponent(redirect));return false; }
export function notify(message) { uni.showToast({ title: message, icon: 'none', duration: 2500 }); }
export function money(value) { return Number(value || 0).toFixed(2); }
export function time(value) { return value ? String(value).replace('T', ' ').slice(0, 16) : '待定'; }
export function media(value) {
  if (!value) return '';
  // #ifdef H5
  if(typeof window!=='undefined'&&typeof value==='string'&&value.startsWith('https://')){
    const bundled=window.catalogImage?.(value);
    if(bundled)return bundled;
  }
  // #endif
  if (/^(https?:|data:|blob:)/.test(value)) return value;
  const normalized = String(value).startsWith('/') ? String(value) : '/' + String(value);
  const origin = API_BASE.startsWith('http')
    ? API_BASE.replace(/\/api\/?$/, '')
    : (typeof window !== 'undefined' ? window.location.origin : '');
  if (normalized.startsWith('/api/')) return origin + normalized;
  return normalized.startsWith('/uploads/')
    ? (API_BASE.startsWith('http') ? API_BASE.replace(/\/$/, '') : origin + '/api') + normalized
    : origin + normalized;
}
// File requests share the same login-session checks and single refresh as JSON requests.
export function uploadRequest(path, options) {
  const { onTask, onProgress, assertCurrent, ...fileOptions } = options;
  return request(path, 'POST', undefined, (_path, _method, _data, token) => new Promise((resolve, reject) => {
    try {
      assertCurrent?.();
      const task = uni.uploadFile({ ...fileOptions, url: API_BASE + path,
        header: token ? { Authorization: 'Bearer ' + token } : {},
        success: response => {
          let data; try { data = JSON.parse(response.data); } catch { data = undefined; }
          resolve({ statusCode: response.statusCode, data });
        },
        fail: () => reject(new Error('上传连接中断，请重试'))
      });
      onTask?.(task);
      if (onProgress) task.onProgressUpdate?.(event => onProgress(event.progress));
    } catch (error) { reject(error); }
  }));
}
export async function uploadImages(category = 'goods', count = 9, details = false, options = {}) {
  const version = sessionVersion;
  const assertSession = () => {
    if (!auth.accessToken || version !== sessionVersion) throw new Error('登录账号已切换，请重新选择图片');
  };
  assertSession();
  const result = await new Promise((resolve, reject) => uni.chooseImage({ count, sourceType: options.sourceType || ['album', 'camera'], sizeType: ['compressed'], success: resolve, fail: reject }));
  assertSession();
  const urls = [];
  for (const filePath of result.tempFilePaths) {
    assertSession();
    const uploaded = await uploadRequest('/files/upload', { filePath, name: 'file', formData: { category }, assertCurrent: assertSession });
    assertSession();
    if (!uploaded?.url) throw new Error('上传响应异常');
    if (details) {
      const source = result.tempFiles?.find(file => file.path === filePath) || result.tempFiles?.[urls.length];
      let size = Number(source?.size || 0);
      if (!size) { const info = await new Promise((resolve, reject) => uni.getFileInfo({ filePath, success: resolve, fail: reject })); assertSession(); size = info.size; }
      if (!size) throw new Error('无法读取图片大小，请重新选择图片');
      urls.push({ url: uploaded.url, size, name: source?.name || uploaded.filename || 'evidence.jpg' });
    } else { urls.push(uploaded.url); options.onUploaded?.(uploaded.url, urls.length); }
  }
  return urls;
}
export const confirm = (title, content, options = {}) => new Promise(resolve => uni.showModal({ title, content, confirmText: options.confirmText || '确认', cancelText: options.cancelText || '取消', success: result => resolve(result.confirm), fail: () => resolve(false) }));
export const statusText = (value) => ({ PENDING_PAYMENT: '待付款', PAID: '待发货', SHIPPED: '待收货', DELIVERED: '待确认收货', COMPLETED: '已完成', REVIEWED: '已评价', CANCELLED: '已取消', REFUNDING: '退款处理中', REFUNDED: '已退款', APPROVED: '在售', LOCKED: '交易中', PENDING: '审核中', REJECTED: '未通过', SOLD: '已售出', OFFLINE: '已下架', PENDING_SELLER: '待卖家接受', AWAITING_MEETUP: '待见面', PARTIALLY_CONFIRMED: '等待双方确认', EXPIRED: '已过期', FAILED: '处理失败' }[value] || value || '处理中');

// Reuse the authenticated file service; never keep an upload result after the account changes.
export async function uploadPostVideo(onProgress=()=>{},options={}) {
  const version=sessionVersion;
  const assertCurrent=()=>{if(!auth.accessToken||version!==sessionVersion)throw new Error('登录账号已切换，请重新选择视频');};
  assertCurrent();
  // https://uniapp.dcloud.net.cn/api/media/video.html — camera/album support varies by H5 browser.
  const sources=Array.isArray(options.sourceType)?options.sourceType.filter(value=>['album','camera'].includes(value)):[];
  const chosen=await new Promise((resolve,reject)=>uni.chooseVideo({sourceType:sources.length?sources:['album','camera'],extension:['mp4'],compressed:true,maxDuration:60,success:resolve,fail:reject}));
  assertCurrent();const issue=postVideoError(chosen);if(issue)throw new Error(issue);
  const result=await uploadRequest('/files/upload',{filePath:chosen.tempFilePath,name:'file',formData:{category:'post'},timeout:180000,assertCurrent,onProgress:percent=>{if(version===sessionVersion)onProgress(percent);}});
  assertCurrent();
  if(!result?.url)throw new Error('视频上传响应异常');
  return result.url;
}
