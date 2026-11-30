import { watch } from 'vue';
import { auth, API_BASE, media } from './api';
import { isProtectedUpload, createMediaCache } from './protected-media-policy.mjs';

let appOrigin = '';
// #ifdef H5
appOrigin = window.location.origin;
// #endif
function dispose(path) {
  // #ifdef H5
  if (path.startsWith('blob:')) URL.revokeObjectURL(path);
  // #endif
  // Mini-program downloads are temporary files managed by the platform.
}
const cache = createMediaCache(dispose);
watch(() => [auth.accessToken, auth.user?.id], () => cache.clear(), { flush: 'sync' });

export function acquireImage(value) {
  const url = media(value);
  if (!isProtectedUpload(url, API_BASE, appOrigin)) return { promise: Promise.resolve(url), release() {} };
  const token = auth.accessToken;
  return cache.acquire(url, async () => {
    if (!token) throw new Error('请登录后查看交易凭证');
    // #ifdef H5
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, credentials: 'omit', redirect: 'error', cache: 'no-store' });
    if (!response.ok) throw new Error(response.status === 401 ? '登录已过期，请重新登录后查看图片' : '图片读取失败，请重试');
    const blob = await response.blob();
    if (!blob.type.startsWith('image/')) throw new Error('该材料不是可预览的图片');
    return URL.createObjectURL(blob);
    // #endif
    // #ifndef H5
    return new Promise((resolve, reject) => uni.downloadFile({
      url, header: { Authorization: `Bearer ${token}` }, timeout: 20000,
      success(result) {
        if (result.statusCode === 200 && result.tempFilePath) resolve(result.tempFilePath);
        else reject(new Error(result.statusCode === 401 ? '登录已过期，请重新登录后查看图片' : '图片读取失败，请重试'));
      },
      fail: () => reject(new Error('图片下载失败，请重试')),
    }));
    // #endif
  });
}