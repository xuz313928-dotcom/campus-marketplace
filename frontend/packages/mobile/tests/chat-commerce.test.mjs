import test from 'node:test';
import assert from 'node:assert/strict';
import { createChatPage, defaultChatHandler, chatMessage, chatProduct, flushChat, deferredChat, plainChat } from './helpers/chat-harness.mjs';

const latest = '/messages/conversations/10/messages?size=50';
const markRead = '/messages/conversations/10/mark-read';
const sendPath = '/messages/send';
const cardContent = JSON.stringify({ goodsId: 30, sellerId: 2, title: chatProduct.title, price: 65, coverImage: chatProduct.images[0], status: 'APPROVED' });
const messageIds = p => Array.from(p.items.value, row => Number(row.messageId));
const sends = p => p.calls.filter(call => call.path === sendPath);

test('加载旧历史使用独占 beforeId，后续最新轮询不丢历史且不跳回底部', async () => {
  let refreshed = false;
  const p = createChatPage(async path => {
    if (path === latest) return { content: Array.from({ length: 50 }, (_, i) => chatMessage((refreshed ? 101 : 100) - i)), last: false };
    if (path === latest + '&beforeId=51') return { content: [chatMessage(50), chatMessage(49)], last: true };
    return defaultChatHandler(path);
  });
  try {
    await p.show(); assert.equal(p.hasMore.value, true);
    p.trackScroll({ detail: { scrollTop: 20, scrollHeight: 3000 } });
    await p.loadOlder(); assert.equal(p.scrollTarget.value, 'message-51'); assert.equal(p.hasMore.value, false);
    refreshed = true; await p.load();
    assert.deepEqual(messageIds(p), Array.from({ length: 53 }, (_, i) => i + 49));
    assert.equal(p.scrollTarget.value, 'message-51'); assert.equal(p.newMessageCount.value, 1);
    assert.equal(p.calls.filter(call => call.path.includes('beforeId=')).length, 1);
  } finally { p.close(); }
});

test('重复触顶不会并发加载同一页历史，旧请求晚到不跨账号回填', async () => {
  const oldPage = deferredChat();
  const p = createChatPage(async path => path === latest ? { content: [chatMessage(50)], last: false } : path.includes('beforeId=50') ? oldPage.promise : defaultChatHandler(path));
  try {
    await p.show(); const first = p.loadOlder(); await p.loadOlder();
    assert.equal(p.calls.filter(call => call.path.includes('beforeId=50')).length, 1);
    p.auth.user = { id: 3 }; oldPage.resolve({ content: [chatMessage(49)], last: true }); await first;
    assert.deepEqual(messageIds(p), []); assert.equal(p.ready.value, false); assert.equal(p.olderLoading.value, false);
  } finally { p.close(); }
});

test('最新消息网络故障保留已有消息和发送入口，恢复后继续合并新消息', async () => {
  let failed = false, recovered = false;
  const p = createChatPage(async path => {
    if (path === latest) { if (failed) throw Error('网络暂时不可用'); return { content: [chatMessage(recovered ? 9 : 8)], last: true }; }
    return defaultChatHandler(path);
  });
  try {
    await p.show(); failed = true; await p.load();
    assert.deepEqual(messageIds(p), [8]); assert.equal(p.canSend.value, true); assert.match(p.error.value, /网络/);
    failed = false; recovered = true; await p.load();
    assert.deepEqual(messageIds(p), [8, 9]); assert.equal(p.error.value, '');
  } finally { p.close(); }
});

test('已读同步网络失败仍显示新消息并给出同步提示，后续成功再清除', async () => {
  let failRead = false, current = 8;
  const p = createChatPage(async path => {
    if (path === latest) return { content: [chatMessage(current)], last: true };
    if (path === markRead && failRead) throw Error('已读服务暂时不可用');
    return defaultChatHandler(path);
  });
  try {
    await p.show(); failRead = true; current = 9; await p.load();
    assert.deepEqual(messageIds(p), [8, 9]); assert.equal(p.ready.value, true); assert.equal(p.canSend.value, true);
    assert.match(p.error.value, /已读.*稍后同步/);
    failRead = false; await p.load(); assert.equal(p.error.value, '');
  } finally { p.close(); }
});

test('首次加载时仅已读回执失败不会丢掉已经成功读取的历史', async () => {
  const p = createChatPage(async path => path === latest ? { content: [chatMessage(8)], last: true } : path === markRead ? Promise.reject(Error('已读服务暂时不可用')) : defaultChatHandler(path));
  try {
    await p.show(); assert.deepEqual(messageIds(p), [8]); assert.equal(p.ready.value, true); assert.match(p.error.value, /已读/);
  } finally { p.close(); }
});

test('历史分享商品不会冒充已购订单，仍可点击查看原分享商品', async () => {
  const p = createChatPage(async path => path === latest ? { content: [chatMessage(8, { messageType: 'GOODS_CARD', content: cardContent })], last: true } : path === '/goods/30' ? { ...chatProduct, price: 70 } : defaultChatHandler(path));
  try {
    await p.show(); assert.equal(p.goodsId.value, ''); assert.equal(p.goods.value, null);
    assert.equal(p.calls.some(call => call.path === '/goods/30'),false); assert.equal(sends(p).length, 0);
    p.openProductMessage(p.items.value[0]); assert.equal(p.routes[0], '/pages/goods/detail?id=30');
  } finally { p.close(); }
});

test('任意 JSON 和撤回的商品卡不会恢复咨询商品或打开商品链接', async () => {
  const invalid = chatMessage(8, { messageType: 'GOODS_CARD', content: '{"goodsId":30}' });
  const recalled = chatMessage(9, { messageType: 'GOODS_CARD', content: cardContent, isRecalled: true });
  const p = createChatPage(async path => path === latest ? { content: [recalled, invalid], last: true } : defaultChatHandler(path));
  try {
    await p.show(); assert.equal(p.goodsId.value, ''); assert.equal(p.goods.value, null);
    p.openProductMessage(invalid); p.openProductMessage(recalled); assert.equal(p.routes.length, 0);
    assert.equal(p.calls.some(call => call.path === '/goods/30'), false);
  } finally { p.close(); }
});

test('发商品只提交合法商品编号，标题和价格由后端重建后重新读取', async () => {
  let sent = false;
  const p = createChatPage(async (path, method) => {
    if (path === sendPath && method === 'POST') { sent = true; return 99; }
    if (path === latest) return { content: sent ? [chatMessage(99, { senderId: 1, messageType: 'GOODS_CARD', content: cardContent })] : [], last: true };
    return defaultChatHandler(path);
  });
  try {
    await p.show(); await p.sendProduct({ ...chatProduct, title: '本地被修改的标题', price: 0.01 });
    const sentCall = sends(p)[0]; assert.equal(sentCall.data.receiverId, '2'); assert.equal(sentCall.data.messageType, 'GOODS_CARD');
    assert.deepEqual(JSON.parse(sentCall.data.content), { goodsId: '30' });
    assert.equal(p.goods.value.title, chatProduct.title); assert.equal(p.goods.value.price, 65);
  } finally { p.close(); }
});

test('长按收到的文字支持复制真实内容，不产生新消息', async () => {
  const entry = chatMessage(8, { content: '校门口见\n原装配件都在' });
  const p = createChatPage(async path => path === latest ? { content: [entry], last: true } : defaultChatHandler(path));
  try {
    await p.show(); p.messageActions(p.items.value[0]); assert.deepEqual(plainChat(p.sheets[0].itemList), ['复制']);
    p.sheets[0].success({ tapIndex: 0 }); assert.deepEqual(p.copies, [entry.content]); assert.equal(sends(p).length, 0);
  } finally { p.close(); }
});

test('本人一分钟内消息通过真实撤回接口处理，旧轮询不能复活正文', async () => {
  const entry = chatMessage(99, { senderId: 1, receiverId: 2, content: '刚才说错了' });
  const p = createChatPage(async path => path === latest ? { content: [entry], last: true } : defaultChatHandler(path));
  try {
    await p.show(); p.messageActions(p.items.value[0]);
    const actions = p.sheets[0].itemList; const recallIndex = actions.findIndex(label => label.includes('撤回'));
    assert.ok(recallIndex >= 0); p.sheets[0].success({ tapIndex: recallIndex }); await flushChat();
    assert.ok(p.calls.some(call => call.path === '/messages/messages/99/recall' && call.method === 'POST'));
    assert.equal(p.items.value[0].isRecalled, true); assert.equal(p.items.value[0].content, '');
    assert.equal(sends(p).length, 0);
  } finally { p.close(); }
});

test('长按菜单打开后切换账号，旧复制和撤回回调不能操作新账号', async () => {
  const p = createChatPage(async path => path === latest ? { content: [chatMessage(99, { senderId: 1 })], last: true } : defaultChatHandler(path));
  try {
    await p.show(); p.messageActions(p.items.value[0]); const sheet = p.sheets[0];
    p.auth.user = { id: 3 }; sheet.success({ tapIndex: 0 }); sheet.success({ tapIndex: 1 }); await flushChat();
    assert.equal(p.copies.length, 0); assert.equal(p.calls.some(call => call.path.endsWith('/recall')), false);
  } finally { p.close(); }
});

test('相册和拍照入口传递真实 sourceType 与对应选择数量', async () => {
  const p = createChatPage();
  try {
    await p.show(); await p.sendImage(['album']); await p.sendImage(['camera']);
    assert.equal(p.uploads[0][0], 'message'); assert.equal(p.uploads[0][1], 9); assert.equal(p.uploads[0][2], false);
    assert.deepEqual(plainChat(p.uploads[0][3].sourceType), ['album']);
    assert.equal(p.uploads[1][1], 1); assert.deepEqual(plainChat(p.uploads[1][3].sourceType), ['camera']);
    assert.equal(sends(p).length, 0);
  } finally { p.close(); }
});

test('多图上传中途失败保留已成功上传的图片，可继续发送而不重新上传', async () => {
  const first = '/uploads/messages/first.png';
  const p = createChatPage(defaultChatHandler, { uploadImages: async (_category, _count, _details, options) => { options.onUploaded(first); throw Error('第二张图片上传失败'); } });
  try {
    await p.show(); await p.sendImage(['album']);
    assert.deepEqual(plainChat(p.pendingImages.value), [first]); assert.equal(sends(p).length, 0);
    await p.retryImages(); assert.deepEqual(plainChat(p.pendingImages.value), []);
    assert.equal(p.uploads.length, 1); assert.deepEqual(sends(p).map(call => call.data.content), [first]);
  } finally { p.close(); }
});

test('多图发送中途失败只保留未发送图片，重试不会重发已成功那张', async () => {
  const urls = ['/uploads/messages/one.png', '/uploads/messages/two.png', '/uploads/messages/three.png'];
  let failed = false;
  const p = createChatPage(async (path, _method, body) => {
    if (path === sendPath && body.content === urls[1] && !failed) { failed = true; throw Error('消息服务暂时不可用'); }
    return defaultChatHandler(path);
  }, { uploadImages: async () => urls });
  try {
    await p.show(); await p.sendImage(['album']);
    assert.deepEqual(plainChat(p.pendingImages.value), urls.slice(1)); assert.match(p.sendError.value, /服务/);
    await p.retryImages(); assert.deepEqual(plainChat(p.pendingImages.value), []);
    assert.deepEqual(sends(p).map(call => call.data.content), [urls[0], urls[1], urls[1], urls[2]]);
    assert.equal(p.uploads.length, 1);
  } finally { p.close(); }
});

test('已有待发送图片时再次部分上传失败，已上传新图追加保留且不重复入队', async () => {
  const old = '/uploads/messages/old.png', fresh = '/uploads/messages/new.png';
  const p = createChatPage(defaultChatHandler, { uploadImages: async (_category, _count, _details, options) => { options.onUploaded(fresh); throw Error('后续图片上传失败'); } });
  try {
    await p.show(); p.pendingImages.value = [old]; await p.sendImage(['album']);
    assert.deepEqual(plainChat(p.pendingImages.value), [old, fresh]); assert.equal(sends(p).length, 0);
    await p.retryImages(); assert.deepEqual(sends(p).map(call => call.data.content), [old, fresh]);
  } finally { p.close(); }
});

test('发送结果不确定时保留待发送图片，禁止直接重试造成重复消息', async () => {
  const p = createChatPage(async path => path === sendPath ? Promise.reject(Error('可能已提交，请先刷新核对')) : defaultChatHandler(path), { uploadImages: async () => ['/uploads/messages/one.png'] });
  try {
    await p.show(); await p.sendImage(['album']); assert.equal(p.uncertainSend.value, true);
    await p.retryImages(); assert.equal(sends(p).length, 1); assert.equal(p.pendingImages.value.length, 1);
  } finally { p.close(); }
});

test('举报提交真实 USER 对象和会话关联，重复点击仅发送一次', async () => {
  const submitted = deferredChat(); const p = createChatPage(async path => path === '/reports' ? submitted.promise : defaultChatHandler(path));
  let closed = 0; p.reportPopup.value = { close() { closed++; } };
  try {
    await p.show(); p.reportReason.value = '对方多次发送骚扰和虚假交易信息'; const first = p.submitReport(); await p.submitReport();
    const reports = p.calls.filter(call => call.path === '/reports'); assert.equal(reports.length, 1);
    assert.equal(reports[0].method, 'POST'); assert.equal(reports[0].data.targetType, 'USER'); assert.equal(reports[0].data.targetId, '2');
    assert.match(reports[0].data.reason, /^会话 #10：/); assert.ok(reports[0].data.reason.includes(p.reportReason.value));
    submitted.resolve(19); await first; assert.equal(closed, 1); assert.ok(p.notices.includes('举报已提交'));
  } finally { p.close(); }
});

test('举报或商品选择加载后切换账号，迟到响应不通知、不关闭新弹窗或回填旧商品', async () => {
  const submitted = deferredChat(), products = deferredChat();
  const p = createChatPage(async path => path === '/reports' ? submitted.promise : path.startsWith('/orders/chat/') ? products.promise : path.startsWith('/goods/view-history?') ? [] : defaultChatHandler(path));
  let closed = 0; p.reportPopup.value = { close() { closed++; } };
  try {
    await p.show(); p.reportReason.value = '对方多次发送骚扰和虚假交易信息'; const reporting = p.submitReport(); const loading = p.loadProducts();
    p.auth.user = { id: 3 }; const closedAfterSwitch = closed;
    submitted.resolve(19); products.resolve({ content: [{ ...chatProduct, sellerId: 1 }] }); await Promise.all([reporting, loading]);
    assert.equal(p.notices.length, 0); assert.equal(closed, closedAfterSwitch); assert.deepEqual(plainChat(p.products.value), []);
    assert.equal(p.reporting.value, false); assert.equal(p.productsLoading.value, false);
  } finally { p.close(); }
});

const descendingMessages = (top, size = 50) => Array.from({ length: size }, (_, i) => chatMessage(top - i));
const assertGap = (p, before, after) => {
  assert.equal(String(p.historyGap.value?.beforeId), String(before));
  assert.equal(String(p.historyGap.value?.afterId), String(after));
};

test('历史已到底时新满页形成缺口，优先补 before61 而非全局最小ID', async () => {
  let top = 50;
  const p = createChatPage(async path => {
    if (path === latest) return { content: descendingMessages(top), last: top === 50 };
    if (path === latest + '&beforeId=1') return { content: [], last: true };
    if (path === latest + '&beforeId=61') return { content: descendingMessages(60), last: false };
    return defaultChatHandler(path);
  });
  try {
    await p.show(); await p.loadOlder(); assert.equal(p.hasMore.value, false);
    top = 110; await p.load(); assertGap(p, 61, 50);
    assert.deepEqual(messageIds(p), [...Array.from({ length: 50 }, (_, i) => i + 1), ...Array.from({ length: 50 }, (_, i) => i + 61)]);
    const timeline = plainChat(p.timeline.value), gapIndex = timeline.findIndex(row => row.kind === 'gap');
    const nextPageIndex = timeline.findIndex(row => row.kind === 'message' && row.message.messageId === 61);
    assert.ok(gapIndex >= 0 && gapIndex < nextPageIndex);
    await p.loadOlder();
    assert.ok(p.calls.some(call => call.path === latest + '&beforeId=61'));
    assert.equal(p.historyGap.value, null); assert.deepEqual(messageIds(p), Array.from({ length: 110 }, (_, i) => i + 1));
  } finally { p.close(); }
});

test('缺口逐页向旧边界推进，加载完整前保留缺口入口', async () => {
  let top = 50;
  const p = createChatPage(async path => {
    if (path === latest) return { content: descendingMessages(top), last: false };
    const match = /[?&]beforeId=(\d+)$/.exec(path);
    if (match) return { content: descendingMessages(Number(match[1]) - 1), last: false };
    return defaultChatHandler(path);
  });
  try {
    await p.show(); top = 200; await p.load(); assertGap(p, 151, 50);
    await p.loadOlder(); assertGap(p, 101, 50);
    await p.loadOlder(); assertGap(p, 51, 50);
    await p.loadOlder(); assert.equal(p.historyGap.value, null);
    assert.deepEqual(messageIds(p), Array.from({ length: 200 }, (_, i) => i + 1));
    assert.deepEqual(p.calls.filter(call => call.path.includes('beforeId=')).map(call => /beforeId=(\d+)/.exec(call.path)[1]), ['151', '101', '51']);
  } finally { p.close(); }
});

test('连续新满页保留最旧缺口边界，已加载中间页不会掩盖更早缺口', async () => {
  let top = 50;
  const p = createChatPage(async path => {
    if (path === latest) return { content: descendingMessages(top), last: false };
    const match = /[?&]beforeId=(\d+)$/.exec(path);
    if (match) return { content: descendingMessages(Number(match[1]) - 1), last: false };
    return defaultChatHandler(path);
  });
  try {
    await p.show(); top = 110; await p.load(); assertGap(p, 61, 50);
    top = 210; await p.load(); assertGap(p, 161, 50);
    await p.loadOlder(); assertGap(p, 111, 50);
    await p.loadOlder(); assertGap(p, 61, 50);
    await p.loadOlder(); assert.equal(p.historyGap.value, null);
    assert.deepEqual(messageIds(p), Array.from({ length: 210 }, (_, i) => i + 1));
  } finally { p.close(); }
});

test('有重叠的满页轮询不制造缺口或重复记录', async () => {
  let top = 50;
  const p = createChatPage(async path => path === latest ? { content: descendingMessages(top), last: false } : defaultChatHandler(path));
  try {
    await p.show(); top = 90; await p.load();
    assert.equal(p.historyGap.value, null); assert.deepEqual(messageIds(p), Array.from({ length: 90 }, (_, i) => i + 1));
  } finally { p.close(); }
});

test('补缺口网络失败保留游标和已加载记录，重试同一游标后完成', async () => {
  let top = 50, failGap = true;
  const p = createChatPage(async path => {
    if (path === latest) return { content: descendingMessages(top), last: false };
    if (path === latest + '&beforeId=61') { if (failGap) throw Error('补页网络暂时不可用'); return { content: descendingMessages(60), last: false }; }
    return defaultChatHandler(path);
  });
  try {
    await p.show(); top = 110; await p.load(); const before = messageIds(p);
    await p.loadOlder(); assertGap(p, 61, 50); assert.deepEqual(messageIds(p), before); assert.match(p.olderError.value, /网络/);
    failGap = false; await p.loadOlder(); assert.equal(p.historyGap.value, null);
    assert.deepEqual(messageIds(p), Array.from({ length: 110 }, (_, i) => i + 1)); assert.equal(p.olderError.value, '');
  } finally { p.close(); }
});

test('补缺口返回服务端空页后结束缺口，不补造不存在的消息', async () => {
  let top = 50;
  const p = createChatPage(async path => path === latest ? { content: descendingMessages(top), last: false } : path.includes('beforeId=61') ? { content: [], last: true } : defaultChatHandler(path));
  try {
    await p.show(); top = 110; await p.load(); const before = messageIds(p);
    await p.loadOlder(); assert.equal(p.historyGap.value, null); assert.deepEqual(messageIds(p), before);
  } finally { p.close(); }
});

test('补旧缺口的迟到响应不能清掉轮询期间扩大的新缺口', async () => {
  let top = 50; const oldGap = deferredChat();
  const p = createChatPage(async path => {
    if (path === latest) return { content: descendingMessages(top), last: false };
    if (path === latest + '&beforeId=61') return oldGap.promise;
    if (path === latest + '&beforeId=161') return { content: descendingMessages(160), last: false };
    return defaultChatHandler(path);
  });
  try {
    await p.show(); top = 110; await p.load(); assertGap(p, 61, 50);
    const filling = p.loadOlder(); top = 210; await p.load(); assertGap(p, 161, 50);
    oldGap.resolve({ content: descendingMessages(60), last: false }); await filling;
    assertGap(p, 161, 50); assert.ok(messageIds(p).includes(51));
    await p.loadOlder(); assertGap(p, 111, 50);
  } finally { p.close(); }
});

test('账号切换立即清除缺口，补页迟到不能恢复旧记录或旧缺口', async () => {
  let top = 50; const oldGap = deferredChat();
  const p = createChatPage(async path => path === latest ? { content: descendingMessages(top), last: false } : path.includes('beforeId=61') ? oldGap.promise : defaultChatHandler(path));
  try {
    await p.show(); top = 110; await p.load(); assertGap(p, 61, 50);
    const filling = p.loadOlder(); p.auth.user = { id: 3 };
    assert.equal(p.historyGap.value, null); oldGap.resolve({ content: descendingMessages(60), last: false }); await filling;
    assert.deepEqual(messageIds(p), []); assert.equal(p.historyGap.value, null); assert.equal(p.ready.value, false);
  } finally { p.close(); }
});

test('发送未结束进入商品页返回不保留已确认成功的相同草稿，也不重复发送',async()=>{
  const pending=deferredChat();let sent=false;
  const p=createChatPage(async(path,method)=>{
    if(path===sendPath){await pending.promise;sent=true;return 91;}
    if(path===latest)return {content:sent?[chatMessage(91,{senderId:1,receiverId:2,content:'校门口见'})]:[],last:true};
    return defaultChatHandler(path);
  },{route:{userId:'2',conversationId:'10',goodsId:'30'}});
  try{await p.show();p.content.value='校门口见';const work=p.send();p.openGoods();p.hooks.hide();assert.deepEqual(p.routes,['/pages/goods/detail?id=30']);pending.resolve();await work;await p.show();assert.equal(p.content.value,'');assert.equal(p.items.value.at(-1).content,'校门口见');await p.send();assert.equal(sends(p).length,1);assert.equal(p.busy.value,false);}finally{p.close();}
});
test('隐藏后发送结果未知仍保留草稿与核对状态，返回不能直接重发',async()=>{
  const pending=deferredChat();const p=createChatPage(async(path)=>path===sendPath?pending.promise:defaultChatHandler(path));
  try{await p.show();p.content.value='校门口见';const work=p.send();p.hooks.hide();pending.reject(Error('网络连接异常，操作可能已提交，请先刷新核对结果'));await work;await p.show();assert.equal(p.content.value,'校门口见');assert.equal(p.uncertainSend.value,true);assert.match(p.sendError.value,/核对/);await p.send();assert.equal(sends(p).length,1);}finally{p.close();}
});
test('发送延迟时返回聊天仍保持发送锁，实际失败后保留原草稿供重试',async()=>{
  const pending=deferredChat();const p=createChatPage(async path=>path===sendPath?pending.promise:defaultChatHandler(path));
  try{await p.show();p.content.value='校门口见';const work=p.send();p.hooks.hide();await p.show();assert.equal(p.busy.value,true);await p.send();assert.equal(sends(p).length,1);pending.reject(Error('对方暂时不能接收消息'));await work;assert.equal(p.content.value,'校门口见');assert.equal(p.busy.value,false);assert.equal(p.uncertainSend.value,false);assert.match(p.sendError.value,/不能接收/);}finally{p.close();}
});
test('隐藏期间图片POST成功移除已发送图片，返回后仅继续剩余图片',async()=>{
  const pending=deferredChat();let sent=0;const p=createChatPage(async path=>path===sendPath?(++sent===1?pending.promise:92):defaultChatHandler(path),{uploadImages:async()=>['/uploads/messages/one.jpg','/uploads/messages/two.jpg']});
  try{await p.show();const work=p.sendImage();await flushChat();p.hooks.hide();pending.resolve(91);await work;assert.deepEqual(plainChat(p.pendingImages.value),['/uploads/messages/two.jpg']);await p.show();await p.retryImages();assert.deepEqual(sends(p).map(call=>call.data.content),['/uploads/messages/one.jpg','/uploads/messages/two.jpg']);assert.equal(p.pendingImages.value.length,0);}finally{p.close();}
});
test('隐藏期间真正卸载或切换账号，旧发送成功不能清除新草稿或回填消息',async()=>{
  for(const change of [p=>p.hooks.unload(),p=>{p.auth.user={id:3}}]){
    const pending=deferredChat();const p=createChatPage(async path=>path===sendPath?pending.promise:defaultChatHandler(path));
    try{await p.show();p.content.value='旧草稿';const work=p.send();p.hooks.hide();change(p);p.content.value='新草稿';pending.resolve(91);await work;assert.equal(p.content.value,'新草稿');assert.equal(p.items.value.length,0);assert.equal(p.busy.value,false);}finally{p.close();}
  }
});

const receiptPath='/messages/conversations/10/receipts?messageIds=';
const ownMessage=(id,status='UNREAD')=>chatMessage(id,{senderId:1,receiverId:2,status});
test('已加载100条本人消息后，真实批量回执同步轮询最新50条覆盖不到的旧50条',async()=>{
  let peerRead=false;
  const p=createChatPage(async path=>{
    if(path===latest)return {content:Array.from({length:50},(_,i)=>ownMessage(100-i,peerRead?'READ':'UNREAD')),last:false};
    if(path===latest+'&beforeId=51')return {content:Array.from({length:50},(_,i)=>ownMessage(50-i)),last:true};
    if(path.startsWith(receiptPath))return path.slice(receiptPath.length).split(',').map(id=>({messageId:id,conversationId:10,status:peerRead?'READ':'UNREAD',readAt:peerRead?'2026-11-04T12:00:00':null}));
    return defaultChatHandler(path);
  });
  try{await p.show();await p.loadOlder();await flushChat();peerRead=true;await p.load();assert.equal(p.items.value.filter(row=>row.status==='UNREAD').length,50);await p.syncReceipts(Date.now()+20000);assert.equal(p.items.value.every(row=>row.status==='READ'),true);assert.equal(p.items.value[0].readAt,'2026-11-04T12:00:00');assert.equal(p.calls.filter(call=>call.path.includes('beforeId=')).length,1);assert.equal(p.calls.filter(call=>call.path.startsWith(receiptPath)).length,2);}finally{p.close();}
});
test('旧未读回执每15秒至多一次、每批100条，并轮转后续消息',async()=>{
  const p=createChatPage(async path=>path===latest?{content:Array.from({length:50},(_,i)=>ownMessage(250-i)),last:false}:path.startsWith(receiptPath)?[]:defaultChatHandler(path));
  try{await p.show();p.items.value=Array.from({length:250},(_,i)=>ownMessage(i+1));const now=Date.now();await p.syncReceipts(now);await p.syncReceipts(now+14999);assert.equal(p.calls.filter(call=>call.path.startsWith(receiptPath)).length,1);await p.syncReceipts(now+15000);const batches=p.calls.filter(call=>call.path.startsWith(receiptPath)).map(call=>call.path.slice(receiptPath.length).split(','));assert.equal(batches.length,2);assert.deepEqual(batches[0],Array.from({length:100},(_,i)=>String(i+1)));assert.deepEqual(batches[1],Array.from({length:100},(_,i)=>String(i+101)));}finally{p.close();}
});
test('最新50条已覆盖或没有本人旧未读消息时，不发送额外回执查询',async()=>{
  const p=createChatPage(async path=>path===latest?{content:Array.from({length:50},(_,i)=>ownMessage(50-i)),last:true}:defaultChatHandler(path));
  try{await p.show();await p.syncReceipts(Date.now()+20000);assert.equal(p.calls.some(call=>call.path.startsWith(receiptPath)),false);}finally{p.close();}
});
test('离页、卸载、账号或路由变化后迟到回执不能回填或跨会话改变状态',async()=>{
  for(const change of [p=>p.hooks.hide(),p=>p.hooks.unload(),p=>{p.auth.user={id:3}},p=>p.hooks.load({userId:'3',conversationId:'11'})]){
    const wait=deferredChat();const p=createChatPage(async path=>path.startsWith(receiptPath)?wait.promise:defaultChatHandler(path));
    try{await p.show();p.items.value=[ownMessage(1)];const work=p.syncReceipts();change(p);wait.resolve([{messageId:1,conversationId:10,status:'READ',readAt:'2026-11-04T12:00:00'}]);await work;assert.equal(p.items.value.some(row=>row.status==='READ'),false);}finally{p.close();}
  }
});


test('聊天交易入口只跳真实订单和预约页面，防连点且不自动创建交易',async()=>{
 const p=createChatPage();try{await p.show();p.openTrade('unexpected');assert.equal(p.routes.length,0);p.openTrade('orders');p.openTrade('orders');p.openTrade('reservations');assert.deepEqual(p.routes,['/pages/orders/index']);assert.equal(p.navigating.value,true);assert.equal(p.calls.filter(c=>c.method==='POST'&&c.path!=='/messages/conversations/10/mark-read').length,0);p.hooks.hide();await p.show();p.openTrade('reservations');assert.equal(p.routes.at(-1),'/pages/reservations/index');}finally{p.close();}
});
test('交易入口跳转失败可重试，旧页面失败不干扰新导航，离页不能跳转',async()=>{
 const p=createChatPage();try{await p.show();p.openTrade('orders');p.navigations[0].fail();assert.equal(p.navigating.value,false);assert.equal(p.notices.length,1);p.openTrade('orders');const stale=p.navigations[1];p.hooks.hide();p.openTrade('reservations');assert.equal(p.routes.length,2);await p.show();p.openTrade('reservations');stale.fail();assert.equal(p.navigating.value,true);assert.equal(p.notices.length,1);p.auth.user={id:3};p.navigations.at(-1).fail();assert.equal(p.notices.length,1);}finally{p.close();}
});
test('快捷提问只填写可编辑草稿，不自动发送，不猜测历史文本里的商品',async()=>{
 const p=createChatPage(async path=>path===latest?{content:[chatMessage(2,{content:'MacBook还在吗？'})],last:true}:defaultChatHandler(path));try{await p.show();assert.equal(p.goods.value,null);assert.equal(p.calls.some(c=>c.path.startsWith('/goods/')),false);p.chooseQuick('方便拍一下商品细节吗？');assert.equal(p.content.value,'方便拍一下商品细节吗？');assert.equal(sends(p).length,0);p.content.value+=' 有无维修';assert.match(p.content.value,/有无维修/);p.hooks.hide();p.chooseQuick('隐藏后旧点击');assert.match(p.content.value,/有无维修/);}finally{p.close();}
});


test('连续消息仅在同一发送者且没有时间或撤回分隔时合并显示',async()=>{
 const rows=[chatMessage(1,{senderId:1}),chatMessage(2,{senderId:1}),chatMessage(3,{senderId:2}),chatMessage(4,{senderId:1}),chatMessage(5,{senderId:1,isRecalled:true}),chatMessage(6,{senderId:1})];
 const p=createChatPage(async path=>path===latest?{content:rows,last:true}:defaultChatHandler(path));try{await p.show();const messages=p.timeline.value.filter(x=>x.kind==='message');assert.deepEqual(Array.from(messages.filter(x=>!x.message.isRecalled),x=>!!x.continued),[false,true,false,false,false]);assert.equal(p.items.value.length,6);assert.equal(p.items.value[1].content,rows[1].content);}finally{p.close();}
});
test('更多菜单保留订单预约入口，离页旧菜单不能抢导航',async()=>{
 const p=createChatPage();try{await p.show();p.showMore();let menu=p.sheets.at(-1);assert.equal(menu.itemList.length,6);assert.ok(menu.itemList.includes('交易订单'));assert.ok(menu.itemList.includes('我的预约'));menu.success({tapIndex:3});assert.equal(p.routes.at(-1),'/pages/orders/index');p.hooks.hide();await p.show();p.showMore();menu=p.sheets.at(-1);menu.success({tapIndex:4});assert.equal(p.routes.at(-1),'/pages/reservations/index');p.hooks.hide();let count=p.routes.length;menu.success({tapIndex:3});assert.equal(p.routes.length,count);}finally{p.close();}
});
test('快捷回复按买卖身份提供完整草稿，选择不会自动发送',async()=>{
 const p=createChatPage();try{await p.show();assert.equal(p.quickPhrases.value[1],'方便拍一下商品细节吗？');p.chooseQuick(p.quickPhrases.value[1]);assert.equal(p.content.value,'方便拍一下商品细节吗？');assert.equal(sends(p).length,0);p.goods.value={...chatProduct,seller:{id:1}};assert.equal(p.quickPhrases.value[1],'可以当面验货。');p.chooseQuick(p.quickPhrases.value[1]);assert.equal(p.content.value,'可以当面验货。');assert.equal(sends(p).length,0);}finally{p.close();}
});

const purchase=(no='ORD1',more={})=>({orderNo:no,goodsId:30,goodsTitle:'购买时的商品',goodsImage:'/uploads/goods/photo.jpg',buyerId:1,sellerId:2,actualAmount:42,status:'PAID',...more});
test('聊天已购列表只读双方付款订单，卡片显示实付价并打开对应订单',async()=>{
 const p=createChatPage(async path=>path.startsWith('/orders/chat/2/purchases?')?{content:[purchase()],last:true}:defaultChatHandler(path));try{await p.show();assert.equal(p.products.value.length,1);assert.equal(p.purchaseOrder.value.orderNo,'ORD1');assert.equal(p.goods.value.price,42);assert.equal(p.goods.value.status,'PAID');p.openPurchase();assert.equal(p.routes.at(-1),'/pages/orders/detail?orderNo=ORD1');assert.equal(p.calls.some(c=>c.path.startsWith('/goods/my')||c.path.startsWith('/goods/view-history')),false);assert.equal(sends(p).length,0);}finally{p.close();}
});
test('选择另一件已购商品不发送消息，订单按页加载且按订单号去重',async()=>{
 const p=createChatPage(async path=>path.startsWith('/orders/chat/')?{content:[purchase(path.includes('page=1')?'ORD2':'ORD1')],last:path.includes('page=1')}:defaultChatHandler(path));try{await p.show();let closed=0;p.productPopup.value={close:()=>closed++};await p.loadProducts(false);assert.equal(p.products.value.length,2);assert.equal(p.productsMore.value,false);p.selectPurchase(p.products.value[1]);assert.equal(p.purchaseOrder.value.orderNo,'ORD2');assert.equal(closed,1);assert.equal(sends(p).length,0);p.selectPurchase({orderNo:'FORGED'});assert.equal(p.purchaseOrder.value.orderNo,'ORD2');}finally{p.close();}
});
test('没有购单保持真实空态，账号切换后迟到订单不能恢复卡片',async()=>{
 const deferred=deferredChat();let slow=false;const p=createChatPage(async path=>path.startsWith('/orders/chat/')?(slow?deferred.promise:{content:[],last:true}):defaultChatHandler(path));try{await p.show();assert.equal(p.purchaseOrder.value,null);assert.equal(p.goods.value,null);slow=true;const pending=p.loadProducts();p.auth.user={id:9};deferred.resolve({content:[purchase()],last:true});await pending;assert.equal(p.products.value.length,0);assert.equal(p.purchaseOrder.value,null);assert.equal(p.goods.value,null);}finally{p.close();}
});

test('从具体订单联系卖家优先关联该笔已购订单，不误选同卖家最新其他商品',async()=>{
 const p=createChatPage(async path=>path==='/orders/OLD-ORDER'?purchase('OLD-ORDER',{actualAmount:66}):path.startsWith('/orders/chat/')?{content:[purchase('NEW-ORDER')],last:true}:defaultChatHandler(path),{route:{userId:'2',conversationId:'10',orderNo:'OLD-ORDER'}});try{await p.show();assert.equal(p.purchaseOrder.value.orderNo,'OLD-ORDER');assert.equal(p.goods.value.price,66);p.openPurchase();assert.equal(p.routes.at(-1),'/pages/orders/detail?orderNo=OLD-ORDER');assert.equal(sends(p).length,0);}finally{p.close();}
});

test('输入行高和窗口变化时保持消息末尾，查看旧记录时保留阅读位置',async()=>{
 const p=createChatPage();try{await p.show();p.trackScroll({detail:{scrollTop:0,scrollHeight:400}});p.scrollTarget.value='message-8';p.composerResized();await flushChat();assert.equal(p.scrollTarget.value,'chat-bottom');p.trackScroll({detail:{scrollTop:20,scrollHeight:3000}});p.scrollTarget.value='message-4';p.composerResized();p.resize({size:{windowHeight:500}});await flushChat();assert.equal(p.scrollTarget.value,'message-4');assert.equal(p.atBottom.value,false);}finally{p.close();}
});
