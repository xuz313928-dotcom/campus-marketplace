import test from 'node:test';
import assert from 'node:assert/strict';
import { pageAccount, createPageSession } from '../src/lib/page-session.mjs';

const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};

test('切换买卖账号后，较慢的旧预约或信用结果不能覆盖新账号', async () => {
  let account = 'buyer';
  const session = createPageSession(() => account);
  const slow = deferred(), fast = deferred();
  let shown = null;
  const load = async task => {
    const ticket = session.capture();
    const result = await task.promise;
    if (session.isCurrent(ticket)) shown = result;
  };
  const buyerRead = load(slow);
  account = 'seller'; session.invalidate();
  const sellerRead = load(fast);
  fast.resolve({ owner: 'seller', creditScore: 80 });
  await sellerRead;
  slow.resolve({ owner: 'buyer', creditScore: 95 });
  await buyerRead;
  assert.deepEqual(shown, { owner: 'seller', creditScore: 80 });
});

test('确认弹窗期间退出并登录另一账号，不再提交原账号的确认或评价', async () => {
  let account = 'buyer';
  const session = createPageSession(() => account);
  const modal = deferred();
  const sent = [];
  const ticket = session.capture();
  const operation = (async () => {
    if (!await modal.promise || !session.isCurrent(ticket)) return;
    sent.push('confirm');
  })();
  account = ''; session.invalidate();
  account = 'seller'; session.invalidate();
  modal.resolve(true);
  await operation;
  assert.deepEqual(sent, []);
});

test('退出再登录同一账号也使旧请求失效，令牌正常轮换则保留会话', () => {
  const auth = { accessToken: 'first', user: { id: '9007199254740993' } };
  const session = createPageSession(() => pageAccount(auth));
  const ticket = session.capture();
  auth.accessToken = 'renewed';
  assert.equal(session.isCurrent(ticket), true);
  auth.accessToken = ''; session.invalidate();
  auth.accessToken = 'new-login'; session.invalidate();
  assert.equal(session.isCurrent(ticket), false);
  assert.equal(pageAccount(auth), 'user:9007199254740993');
  assert.equal(pageAccount({ accessToken: '', user: auth.user }), '');
  assert.equal(pageAccount({ accessToken: 'x', user: { username: 'student' } }), 'username:student');
});

test('离开销毁的详情页后，上传或操作结果不再回写', async () => {
  const session = createPageSession(() => 'buyer');
  const upload = deferred(), appended = [];
  const ticket = session.capture();
  const work = (async () => {
    const result = await upload.promise;
    if (session.isCurrent(ticket)) appended.push(result);
  })();
  session.invalidate();
  upload.resolve('/uploads/private-evidence.jpg');
  await work;
  assert.deepEqual(appended, []);
});
