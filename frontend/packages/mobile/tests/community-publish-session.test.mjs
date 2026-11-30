import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ref, computed, watch, reactive, effectScope } from 'vue';
import { parse } from 'vue/compiler-sfc';
import { communityDraftError } from '../src/lib/community.mjs';
import { createSessionRequest } from '../src/lib/session-request.mjs';
const source = parse(readFileSync(new URL('../src/pages/community/publish.vue', import.meta.url), 'utf8')).descriptor.scriptSetup.content.replace(/^import .*;$/gm, '');
const deferred = () => { let resolve; const promise = new Promise(done => resolve = done); return { promise, resolve }; };
function page(overrides = {}) {
  const auth = reactive({ user: { id: 2 }, accessToken: 'old-access' }), routes = [], notices = [], hooks = {}, scope = effectScope();
  const deps = { ref, computed, watch, auth, request: async () => 12, uploadImages: async () => [], uploadPostVideo: async () => '/uploads/posts/clip.mp4', media: x => x, money: x => x, notify: x => notices.push(x), go() {}, communityDraftError, onLoad: fn => hooks.load = fn, onHide: fn => hooks.hide = fn, onUnload: fn => hooks.unload = fn, uni: { redirectTo: x => routes.push(x.url), setNavigationBarTitle() {}, createVideoContext: () => ({ pause() {} }) }, ...overrides };
  const state = scope.run(() => new Function(...Object.keys(deps), source + ';return { title, content, images, videoUrl, selectedGoods, busy, uploading, error, submit, pickVideo, pickImages };')(...Object.values(deps)));
  hooks.load({ type: 'video' });
  return { ...state, auth, routes, notices, close() { hooks.unload?.(); scope.stop(); } };
}
function fill(p) { p.title.value = '花开的慢镜头'; p.content.value = '视频发布验收'; p.images.value = ['/uploads/posts/cover.png']; p.videoUrl.value = '/uploads/posts/clip.mp4'; p.selectedGoods.value = { id: 8, title: '教材' }; }
test('同账号令牌续期和用户资料刷新保留视频发布草稿', () => {
  const p = page(); try { fill(p); p.auth.accessToken = 'renewed'; p.auth.user = { id: 2, nickname: '更新资料' }; assert.equal(p.title.value, '花开的慢镜头'); assert.equal(p.videoUrl.value, '/uploads/posts/clip.mp4'); assert.equal(p.images.value.length, 1); assert.equal(p.selectedGoods.value.id, 8); } finally { p.close(); }
});
test('真实发布流程遇到401续期后只提交一次并跳转已创建动态', async () => {
  let p, created = 0;
  const request = createSessionRequest({ getSession: () => ({ version: 1, accessToken: p.auth.accessToken, refreshToken: 'refresh' }), clearSession() {}, saveRefreshedAuth: data => { p.auth.accessToken = data.accessToken; p.auth.user = { id: 2 }; }, transport: async (path, method, data, token) => {
    if (path === '/auth/refresh') return { statusCode: 200, data: { code: 200, data: { accessToken: 'renewed' } } };
    if (token === 'old-access') return { statusCode: 401, data: { code: 2005 } };
    assert.equal(path, '/posts'); assert.equal(data.videoUrl, '/uploads/posts/clip.mp4'); created++; return { statusCode: 200, data: { code: 200, data: 72 } };
  } });
  p = page({ request }); try { fill(p); await p.submit(); assert.equal(created, 1); assert.deepEqual(p.routes, ['/pages/community/detail?id=72']); assert.deepEqual(p.notices, ['已提交，审核后公开展示']); assert.equal(p.busy.value, false); } finally { p.close(); }
});
test('上传过程中同账号续期仍接收上传结果，不清空正文', async () => {
  const pending = deferred(), p = page({ uploadPostVideo: () => pending.promise });
  try { fill(p); const work = p.pickVideo(['album']); p.auth.accessToken = 'renewed'; assert.equal(p.uploading.value, true); pending.resolve('/uploads/posts/new.mp4'); await work; assert.equal(p.videoUrl.value, '/uploads/posts/new.mp4'); assert.equal(p.title.value, '花开的慢镜头'); } finally { p.close(); }
});
test('切换账号清空原草稿并忽略旧账号晚到的创建结果', async () => {
  const pending = deferred(), p = page({ request: () => pending.promise });
  try { fill(p); const work = p.submit(); p.auth.user = { id: 3 }; assert.equal(p.title.value, ''); assert.equal(p.videoUrl.value, ''); p.title.value = '新账号草稿'; pending.resolve(42); await work; assert.equal(p.title.value, '新账号草稿'); assert.deepEqual(p.routes, []); assert.deepEqual(p.notices, []); } finally { p.close(); }
});
test('退出登录清空素材并阻止提交', async () => {
  let calls = 0; const p = page({ request: async () => { calls++; } });
  try { fill(p); p.auth.accessToken = ''; assert.equal(p.title.value, ''); assert.equal(p.videoUrl.value, ''); await p.submit(); assert.equal(calls, 0); } finally { p.close(); }
});
