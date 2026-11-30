// 页面请求绑定稳定账号，正常刷新令牌不丢失当前表单。
export function pageAccount(auth) {
  if (!auth.accessToken) return '';
  if (auth.user?.id !== undefined && auth.user?.id !== null) return 'user:' + auth.user.id;
  if (auth.user?.username) return 'username:' + auth.user.username;
  return 'token:' + auth.accessToken;
}

export function createPageSession(readAccount) {
  let epoch = 0;
  return {
    capture: () => ({ epoch, account: readAccount() }),
    isCurrent: ticket => !!ticket.account && ticket.epoch === epoch && ticket.account === readAccount(),
    invalidate: () => { epoch++; },
  };
}
