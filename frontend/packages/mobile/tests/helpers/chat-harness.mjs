import { chatPurchases } from '../../src/lib/chat-purchases.mjs';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { pageAccount, createPageSession } from '../../src/lib/page-session.mjs';
import { mergeChatMessages, chatTimeline, parseGoodsCard, canRecallMessage, chatReceiptBatch, mergeChatReceipts } from '../../src/lib/chat.mjs';

const vue = createRequire(import.meta.url)('vue');
export const flushChat = async () => { for (let i = 0; i < 3; i++) await new Promise(resolve => setImmediate(resolve)); };
export const deferredChat = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
export const plainChat = value => JSON.parse(JSON.stringify(value));
export const chatProduct = { id: 30, title: '校园二手电热水壶', price: 65, status: 'APPROVED', images: ['/uploads/goods/photo.jpg'], seller: { id: 2, username: 'seller' } };
export const chatConversation = { conversationId: 10, otherUserId: 2, otherUsername: '真实卖家', otherAvatar: '/uploads/avatar/peer.png' };
function localTime(date) {
  const pad = value => String(value).padStart(2, '0');
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + 'T' + pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds());
}
export const chatMessage = (id, extra = {}) => ({ messageId: id, conversationId: 10, senderId: 2, receiverId: 1, senderUsername: '卖家', messageType: 'TEXT', content: '消息 ' + id, status: 'UNREAD', isRecalled: false, createdAt: localTime(new Date(Date.now() - 20_000)), ...extra });
export async function defaultChatHandler(path) {
  if (path.startsWith('/messages/conversations?')) return { content: [chatConversation], last: true, totalPages: 1 };
  if (path.startsWith('/messages/conversations/10/messages?')) return { content: [], last: true };
  if (path === '/users/2') return { id: 2, username: '真实卖家' };
  if (path.startsWith('/orders/chat/')) return {content:[],last:true};
  if (path === '/goods/30') return chatProduct;
  return {};
}

export function createChatPage(handler = defaultChatHandler, options = {}) {
  const source = fs.readFileSync(new URL('../../src/pages/chat/index.vue', import.meta.url), 'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import.*$/gm, '');
  const auth = vue.reactive({ accessToken: 'account-one', user: { id: 1, username: 'buyer', avatar: '/uploads/avatar/self.png' } });
  const hooks = {}, calls = [], routes = [], notices = [], sheets = [], modals = [], copies = [], uploads = [], polls = [], navigations = [];
  const scope = vue.effectScope();
  const names = ['composerResized', 'resize', 'selectPurchase', 'purchaseOrder', 'productsMore', 'openPurchase', 'openTrade', 'navigating', 'chooseQuick', 'quickPhrases', 'syncReceipts', 'load', 'refresh', 'loadOlder', 'loadContext', 'send', 'sendImage', 'retryImages', 'retrySend', 'sendProduct', 'messageActions', 'recall', 'openGoods', 'openProductMessage', 'showMore', 'submitReport', 'openProductPicker', 'loadProducts', 'trackScroll', 'scrollBottom', 'goods', 'goodsId', 'userId', 'conversationId', 'name', 'items', 'content', 'error', 'sendError', 'ready', 'canSend', 'busy', 'loading', 'hasMore', 'olderError', 'olderLoading', 'historyGap', 'timeline', 'atBottom', 'newMessageCount', 'scrollTarget', 'contextError', 'pendingImages', 'uncertainSend', 'products', 'productsLoading', 'productError', 'productPopup', 'reportPopup', 'reportReason', 'reportError', 'reporting'];
  const state = scope.run(() => vm.runInNewContext(source + ';({' + names.join(',') + '})', {
    ...vue, auth,takeConversationEntry:()=>null, chatPurchases, pageAccount, createPageSession, mergeChatMessages, chatTimeline, parseGoodsCard, canRecallMessage, chatReceiptBatch, mergeChatReceipts,
    request: async (path, method = 'GET', data) => { calls.push({ path, method, data }); return handler(path, method, data); },
    uploadImages: async (...args) => { uploads.push(args); return options.uploadImages ? options.uploadImages(...args) : []; },
    requireAuth: () => !!auth.accessToken, go: path => routes.push(path), notify: text => notices.push(text), time: String, money: String, media: String, statusText: String,
    setInterval: fn => { polls.push(fn); return polls.length; }, clearInterval() {},
    uni: {
      navigateTo: config => {navigations.push(config);routes.push(config.url);},
      showActionSheet: config => sheets.push(config), showModal: config => modals.push(config), setClipboardData: config => copies.push(config.data),
      createSelectorQuery: () => ({ select() { return this; }, boundingClientRect(callback) { callback({ height: 400 }); return this; }, exec() {} }),
      getSystemInfoSync: () => ({ windowHeight: 652, statusBarHeight: 0 }), hideKeyboard() {}, onWindowResize() {}, offWindowResize() {},
    },
    onLoad: fn => hooks.load = fn, onShow: fn => hooks.show = fn, onHide: fn => hooks.hide = fn, onUnload: fn => hooks.unload = fn,
  }));
  hooks.load(options.route || { userId: '2', conversationId: '10' });
  return { ...state, auth, hooks, calls, routes, notices, sheets, modals, copies, uploads, polls, navigations,
    show: async () => { hooks.show(); await flushChat(); },
    close: () => { hooks.unload(); scope.stop(); },
  };
}
