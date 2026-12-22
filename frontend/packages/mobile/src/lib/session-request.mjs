// Keep every request and refresh bound to the login session that started it.
class SessionExpiredError extends Error {}
const unauthorized = response => response.statusCode === 401 || [401, 40101].includes(response.data?.code);
const successful = response => response.statusCode >= 200 && response.statusCode < 300 && [0, 200].includes(response.data?.code);
const uncertainWrite = '操作可能已提交，请先刷新核对结果，避免重复提交';

export function createSessionRequest({ getSession, transport, saveRefreshedAuth, clearSession, serializeRefresh = work => work() }) {
  let refreshing;
  return async function request(path, method = 'GET', data, sendTransport = transport) {
    const initial = getSession();
    const authRoute = path.startsWith('/auth/');
    const writing = !['GET', 'HEAD'].includes(method.toUpperCase()) && !authRoute;
    const assertCurrent = () => {
      if (getSession().version !== initial.version) throw new Error('登录账号已切换，请重新操作');
    };
    // GET /goods/:id records a view. Only repeat known read-only lists.
    let recover = method === 'GET' && data === undefined && sendTransport === transport &&
      /^\/(goods|categories\/tree|tags|banners|auth\/capabilities)(?:\?|$)/.test(path);
    async function send(token) {
      assertCurrent();
      let response;
      const retryable = recover;
      recover = false;
      try {
        response = await sendTransport(path, method, data, token, retryable ? 8000 : undefined);
      }
      catch (error) {
        assertCurrent();
        if (writing) throw new Error('网络连接异常，' + uncertainWrite);
        if (!retryable || error?.name === 'AbortError') throw error;
      }
      assertCurrent();
      if (retryable && (!response || [502,503,504,520,522,523,524].includes(response.statusCode))) {
        try { response = await sendTransport(path, method, data, token, 12000); }
        finally { assertCurrent(); }
      }
      return response;
    }
    let response = await send(initial.accessToken);
    if (unauthorized(response) && !authRoute) {
      // Another request may already have refreshed this same login session.
      if (getSession().accessToken !== initial.accessToken) {
        response = await send(getSession().accessToken);
      }
      if (unauthorized(response) && getSession().refreshToken) {
        if (!refreshing || refreshing.version !== initial.version) {
          const refresh = { version: initial.version };
          refresh.promise = serializeRefresh(async () => {
            assertCurrent();
            if (getSession().accessToken !== initial.accessToken) return;
            const result = await transport('/auth/refresh', 'POST', { refreshToken: getSession().refreshToken }, '');
            assertCurrent();
            if (unauthorized(result) || [40301, 40401].includes(result.data?.code)) {
              throw new SessionExpiredError('登录已过期或账号不可用，请重新登录');
            }
            if (!successful(result) || typeof result.data?.data?.accessToken !== 'string' || !result.data.data.accessToken.trim()) {
              throw new Error('登录状态暂时无法更新，请稍后重试');
            }
            saveRefreshedAuth(result.data.data);
          }).finally(() => { if (refreshing === refresh) refreshing = undefined; });
          refreshing = refresh;
        }
        try { await refreshing.promise; }
        catch (error) {
          assertCurrent();
          // Network failures and invalid gateway responses do not revoke a login.
          if (error instanceof SessionExpiredError) clearSession();
          throw error;
        }
        assertCurrent();
        response = await send(getSession().accessToken);
      }
    }
    const body = response.data;
    if (unauthorized(response)) {
      if (!authRoute && (initial.accessToken || initial.refreshToken)) clearSession();
      throw new Error(body?.message || '请先登录后再操作');
    }
    if (response.statusCode >= 500) {
      if(authRoute&&body?.code===response.statusCode&&typeof body.message==='string')throw new Error(body.message);
      throw new Error(writing ? '服务暂时异常，' + uncertainWrite : '服务暂时不可用，请稍后重试');
    }
    if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.code !== 'number') {
      throw new Error('服务返回了无法识别的内容，' + (writing ? uncertainWrite : '请稍后重试'));
    }
    if (!successful(response)) throw new Error(body.message || '请求失败，请稍后重试');
    return body.data !== undefined ? body.data : body;
  };
}
