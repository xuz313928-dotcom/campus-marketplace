import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionRequest } from '../src/lib/session-request.mjs';
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const ok = data => ({ statusCode: 200, data: { code: 200, data } });
const unauthorized = { statusCode: 401, data: {} };
function harness(transport) {
  let session = { version: 1, accessToken: 'a', refreshToken: 'ra' };
  let cleared = 0;
  const request = createSessionRequest({
    getSession: () => session, transport,
    saveRefreshedAuth: value => { session = { ...session, ...value }; },
    clearSession: () => { cleared++; session = { version: session.version + 1, accessToken: '', refreshToken: '' }; }
  });
  return { request, session: () => session, cleared: () => cleared, switch: () => { session = { version: session.version + 1, accessToken: 'b', refreshToken: 'rb' }; } };
}
test('商品列表弱网失败只恢复一次，复用总等待预算', async () => {
  const attempts=[];
  const h=harness(async (...args)=>{attempts.push(args[4]);return attempts.length===1?{statusCode:522}:ok('loaded')});
  assert.equal(await h.request('/goods?page=1'),'loaded');
  assert.deepEqual(attempts,[8000,12000]);
  let count=0;
  const fail=harness(async()=>{count++;throw new Error('网络连接失败')});
  await assert.rejects(fail.request('/categories/tree'),/网络/);
  assert.equal(count,2);
  await assert.rejects(fail.request('/goods/8'),/网络/);
  assert.equal(count,3);
});
test('切换账号后不重发旧商品请求', async()=>{
  let count=0;
  const h=harness(async()=>{count++;h.switch();throw new Error('网络连接失败')});
  await assert.rejects(h.request('/goods'),/账号已切换/);
  assert.equal(count,1);
});
test('late success from the previous account cannot populate current account pages', async () => {
  const pending = deferred(); const h = harness(() => pending.promise);
  const result = h.request('/credit/my'); h.switch(); pending.resolve(ok({ creditScore: 90 }));
  await assert.rejects(result, /账号已切换/); assert.equal(h.session().accessToken, 'b');
});
test('late 401 cannot refresh or clear the newly logged in account', async () => {
  const pending = deferred(); const calls = [];
  const h = harness((...args) => { calls.push(args); return pending.promise; });
  const result = h.request('/meetups'); h.switch(); pending.resolve(unauthorized);
  await assert.rejects(result, /账号已切换/); assert.equal(calls.length, 1); assert.equal(h.cleared(), 0);
});
test('refresh response arriving after account switch cannot overwrite the new login', async () => {
  const pending = deferred(), started = deferred();
  const h = harness(path => { if (path === '/auth/refresh') { started.resolve(); return pending.promise; } return Promise.resolve(unauthorized); });
  const result = h.request('/credit/my'); await started.promise; h.switch(); pending.resolve(ok({ accessToken: 'a2' }));
  await assert.rejects(result, /账号已切换/); assert.equal(h.session().accessToken, 'b'); assert.equal(h.cleared(), 0);
});
test('parallel requests share one refresh and retry using the refreshed token', async () => {
  const pending = deferred(), started = deferred(); let refreshCount = 0; const tokens = [];
  const h = harness((path, method, data, token) => {
    if (path === '/auth/refresh') { refreshCount++; started.resolve(); return pending.promise; }
    tokens.push(token); return Promise.resolve(token === 'a' ? unauthorized : ok(path));
  });
  const first = h.request('/credit/my'), second = h.request('/meetups');
  await started.promise; pending.resolve(ok({ accessToken: 'a2', refreshToken: 'ra2' }));
  assert.deepEqual(await Promise.all([first, second]), ['/credit/my', '/meetups']);
  assert.equal(refreshCount, 1); assert.deepEqual(tokens, ['a', 'a', 'a2', 'a2']); assert.equal(h.session().version, 1);
});
test('expired refresh clears only its own login session', async () => {
  const h = harness(() => Promise.resolve(unauthorized));
  await assert.rejects(h.request('/credit/my'), /登录已过期/); assert.equal(h.cleared(), 1); assert.equal(h.session().accessToken, '');
});
test('a slow old-token 401 retries the already refreshed token without a second refresh', async () => {
  const slow = deferred(); let refreshCount = 0;
  const h = harness((path, method, data, token) => {
    if (path === '/auth/refresh') { refreshCount++; return Promise.resolve(ok({ accessToken: 'a2' })); }
    if (path === '/slow' && token === 'a') return slow.promise;
    return Promise.resolve(token === 'a' ? unauthorized : ok(path));
  });
  const late = h.request('/slow'); assert.equal(await h.request('/fast'), '/fast');
  slow.resolve(unauthorized); assert.equal(await late, '/slow'); assert.equal(refreshCount, 1);
});

test('续期网络中断保留登录，网络恢复后用户可重新请求', async () => {
  let offline = true, refreshes = 0;
  const h = harness(async (path, method, data, token) => {
    if (path === '/auth/refresh') {
      refreshes++;
      if (offline) throw new Error('网络连接失败');
      return ok({ accessToken: 'renewed' });
    }
    return token === 'a' ? unauthorized : ok('loaded');
  });
  await assert.rejects(h.request('/credit/my'), /网络/);
  assert.equal(h.cleared(), 0);
  assert.equal(h.session().accessToken, 'a');
  assert.equal(h.session().refreshToken, 'ra');
  offline = false;
  assert.equal(await h.request('/credit/my'), 'loaded');
  assert.equal(refreshes, 2);
});

for (const status of [429, 500, 502, 503]) {
  test(`续期接口 ${status} 不误删登录`, async () => {
    const h = harness(async path => path === '/auth/refresh'
      ? { statusCode: status, data: { code: status, message: '服务暂不可用' } }
      : unauthorized);
    await assert.rejects(h.request('/meetups'), /暂时无法更新|暂不可用/);
    assert.equal(h.cleared(), 0);
    assert.equal(h.session().refreshToken, 'ra');
  });
}

for (const accessToken of ['', '  ', 123, null]) {
  test(`续期返回无效令牌 ${JSON.stringify(accessToken)} 不覆盖登录或重放请求`, async () => {
    let requests = 0;
    const h = harness(async path => {
      if (path === '/auth/refresh') return ok({ accessToken });
      requests++; return unauthorized;
    });
    await assert.rejects(h.request('/goods', 'POST', { title: '尚未提交' }), /暂时无法更新/);
    assert.equal(h.cleared(), 0);
    assert.equal(h.session().accessToken, 'a');
    assert.equal(requests, 1);
  });
}

test('HTTP 200 的业务令牌失效会续期，成功后只重试一次', async () => {
  let refreshes = 0;
  const h = harness(async (path, method, data, token) => {
    if (path === '/auth/refresh') { refreshes++; return ok({ accessToken: 'renewed' }); }
    return token === 'a' ? { statusCode: 200, data: { code: 40101 } } : ok('current');
  });
  assert.equal(await h.request('/credit/my'), 'current');
  assert.equal(refreshes, 1);
});

for (const code of [40101, 40301, 40401]) {
  test(`续期明确拒绝账号 ${code} 才清除当前登录`, async () => {
    const h = harness(async path => path === '/auth/refresh'
      ? { statusCode: 200, data: { code, data: { accessToken: 'must-not-save' } } }
      : unauthorized);
    await assert.rejects(h.request('/credit/my'), /登录已过期|账号不可用/);
    assert.equal(h.cleared(), 1);
  });
}

test('续期返回非鉴权业务错误时不接受其中的令牌', async () => {
  const h = harness(async path => path === '/auth/refresh'
    ? { statusCode: 200, data: { code: 500, data: { accessToken: 'must-not-save' } } }
    : unauthorized);
  await assert.rejects(h.request('/credit/my'), /暂时无法更新/);
  assert.equal(h.cleared(), 0);
  assert.equal(h.session().accessToken, 'a');
});

test('写入网络中断提示先核对结果，不自动重发或退出登录', async () => {
  let calls = 0;
  const h = harness(async () => { calls++; throw new Error('网络连接失败'); });
  await assert.rejects(h.request('/goods', 'POST', { title: '新商品' }), /先.*核对.*重复提交/);
  assert.equal(calls, 1);
  assert.equal(h.cleared(), 0);
});

test('HTTP 200 非法响应不能被当作发布成功', async () => {
  const h = harness(async () => ({ statusCode: 200, data: '<html>gateway</html>' }));
  await assert.rejects(h.request('/goods', 'POST', {}), /无法识别.*核对/);
  assert.equal(h.cleared(), 0);
});

test('权限不足不触发续期，登录失败不清除另一个有效会话', async () => {
  let calls = 0;
  const h = harness(async path => {
    calls++;
    return path === '/auth/login' ? unauthorized : { statusCode: 403, data: { code: 403, message: '权限不足' } };
  });
  await assert.rejects(h.request('/admin/users'), /权限不足/);
  await assert.rejects(h.request('/auth/login', 'POST', {}));
  assert.equal(calls, 2);
  assert.equal(h.cleared(), 0);
});

test('访客的受限接口401不撤销匿名会话，也不影响并行公开商品请求',async()=>{
 const pending=deferred();let cleared=0;let session={version:1,accessToken:'',refreshToken:''};
 const request=createSessionRequest({getSession:()=>session,transport:path=>path==='/credit/user/1'?Promise.resolve(unauthorized):pending.promise,saveRefreshedAuth:()=>{},clearSession:()=>{cleared++;session={...session,version:session.version+1};}});
 const reviews=request('/goods/1/public-reviews');await assert.rejects(request('/credit/user/1'),/请先登录/);pending.resolve(ok({content:[]}));assert.deepEqual(await reviews,{content:[]});assert.equal(cleared,0);
});


test('two browser tabs reuse a single rotated login instead of clearing the second tab', async () => {
  let stored = { accessToken: 'old', refreshToken: 'old-refresh' };
  let queue = Promise.resolve(), refreshes = 0, cleared = 0;
  const tabs = [0, 1].map(() => {
    let session = { version: 1, ...stored };
    return createSessionRequest({
      getSession: () => session,
      serializeRefresh: work => {
        const result = queue.then(() => { session = { ...session, ...stored }; return work(); });
        queue = result.catch(() => {}); return result;
      },
      transport: async (path, method, body, token) => {
        if (path !== '/auth/refresh') return token === 'fresh' ? ok(path) : unauthorized;
        refreshes++;
        if (refreshes > 1) return unauthorized;
        return ok({ accessToken: 'fresh', refreshToken: 'fresh-refresh' });
      },
      saveRefreshedAuth: value => { stored = value; session = { ...session, ...value }; },
      clearSession: () => { cleared++; stored = {}; session.version++; }
    });
  });
  assert.deepEqual(await Promise.all([tabs[0]('/messages'), tabs[1]('/orders')]), ['/messages', '/orders']);
  assert.equal(refreshes, 1);
  assert.equal(cleared, 0);
  assert.equal(stored.refreshToken, 'fresh-refresh');
});
