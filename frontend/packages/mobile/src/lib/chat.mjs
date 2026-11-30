import { positiveId, messageTime } from './message-inbox.mjs';

const MAX_RECALL_AGE_MS = 60_000;
const TIME_BREAK_MS = 5 * 60_000;
const GOODS_STATUSES = new Set(['PENDING', 'APPROVED', 'REJECTED', 'LOCKED', 'SOLD', 'OFFLINE']);

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function compareIds(left, right) {
  return left.length - right.length || (left < right ? -1 : left > right ? 1 : 0);
}

/**
 * Latest-page refreshes and older-history pages overlap. Keep earlier pages,
 * deduplicate by server ID, and never undo already observed read/recall states.
 */
export function mergeChatMessages(existing, incoming) {
  const messages = new Map();
  for (const rows of [existing, incoming]) {
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      if (!isRecord(row)) continue;
      const id = positiveId(row.messageId);
      if (!id) continue;
      const previous = messages.get(id);
      const next = { ...previous, ...row };
      if (previous?.status === 'READ' || row.status === 'READ') {
        next.status = 'READ';
        if (!next.readAt && previous?.readAt) next.readAt = previous.readAt;
      }
      if (previous?.isRecalled === true || row.isRecalled === true) {
        next.isRecalled = true;
        // A late pre-recall page must not make recalled contents available again.
        next.content = '';
      }
      messages.set(id, next);
    }
  }
  return [...messages.entries()].sort(([left], [right]) => compareIds(left, right)).map(([, row]) => row);
}

// Backend LocalDateTime has no timezone suffix; preserve its local calendar
// fields, including nanosecond strings, instead of relying on Date string parsing.
function sentAt(value) {
  if (!messageTime(value, new Date(NaN))) return null;
  const parts = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?$/.exec(value.trim());
  if (!parts) return null;
  const [, year, month, day, hour, minute, second = '0', fraction = ''] = parts;
  const date = new Date(0);
  date.setFullYear(Number(year), Number(month) - 1, Number(day));
  date.setHours(Number(hour), Number(minute), Number(second), Number(fraction.padEnd(3, '0').slice(0, 3)));
  return Number.isFinite(date.getTime()) ? date.getTime() : null;
}

function clockTime(now) {
  if (typeof now !== 'number' && Object.prototype.toString.call(now) !== '[object Date]') return NaN;
  return new Date(Number(now)).getTime();
}

function timeLabel(value, now) {
  const label = messageTime(value, new Date(clockTime(now)));
  if (!label) return '';
  if (/^\d{2}:\d{2}$/.test(label) || label.startsWith('昨天 ')) return label;
  const time = /[T ](\d{2}:\d{2})/.exec(value)?.[1];
  return time ? label + ' ' + time : label;
}

/** Insert time separators only at the first known time and after a 5 minute gap. */
export function chatTimeline(messages, now = new Date()) {
  const timeline = [];
  let previousTime = null;
  for (const message of mergeChatMessages([], messages)) {
    const key = positiveId(message.messageId);
    const timestamp = sentAt(message.createdAt);
    if (timestamp !== null && (previousTime === null || timestamp - previousTime >= TIME_BREAK_MS)) {
      timeline.push({ kind: 'time', key: 'time-' + key, label: timeLabel(message.createdAt, now) });
    }
    timeline.push({ kind: 'message', key: 'message-' + key, message });
    previousTime = timestamp;
  }
  return timeline;
}

function cardPrice(value) {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+(?:\.\d{1,2})?$/.test(value))) return null;
  const price = Number(value);
  if (!Number.isFinite(price) || price < 0.01 || price > 99_999_999.99 || Math.abs(price * 100 - Math.round(price * 100)) > 0.000001) return null;
  return price;
}

function cardImage(value) {
  if (typeof value !== 'string' || /[\s\\\u0000-\u001f]/.test(value)) return '';
  return (/^\/(?!\/)/.test(value) || /^https?:\/\/[^/]+(?:\/|$)/i.test(value)) ? value : '';
}

/** Only a validated product-card payload is a navigable product message. */
export function parseGoodsCard(content) {
  if (typeof content !== 'string' || !content || content.length > 10_000) return null;
  let card;
  try { card = JSON.parse(content); } catch { return null; }
  if (!isRecord(card)) return null;
  const goodsId = positiveId(card.goodsId);
  const title = typeof card.title === 'string' ? card.title.trim() : '';
  const price = cardPrice(card.price);
  if (!goodsId || !title || title.length > 100 || price === null) return null;
  return {
    goodsId,
    title,
    price,
    image: cardImage(card.coverImage || card.image),
    sellerId: positiveId(card.sellerId),
    status: GOODS_STATUSES.has(card.status) ? card.status : '',
  };
}

/** This controls the menu; the server remains authoritative at recall time. */
export function canRecallMessage(message, viewerId, now = new Date()) {
  if (!isRecord(message) || !positiveId(message.messageId) || message.isRecalled) return false;
  const sender = positiveId(message.senderId);
  if (!sender || sender !== positiveId(viewerId)) return false;
  const created = sentAt(message.createdAt);
  const current = clockTime(now);
  if (created === null || !Number.isFinite(current)) return false;
  const age = current - created;
  return age >= 0 && age < MAX_RECALL_AGE_MS;
}

/** Only loaded outgoing UNREAD rows outside the latest response need receipts. */
export function chatReceiptBatch(messages, viewerId, conversationId, latestIds = [], cursor = '') {
  const viewer = positiveId(viewerId), conversation = positiveId(conversationId);
  if (!viewer || !conversation) return [];
  const latest = new Set([...latestIds].map(value => positiveId(value)).filter(Boolean));
  const ids = [...new Set((Array.isArray(messages) ? messages : []).filter(row =>
    isRecord(row) && positiveId(row.senderId) === viewer && positiveId(row.conversationId) === conversation &&
    row.status === 'UNREAD' && !row.isRecalled && positiveId(row.messageId) && !latest.has(positiveId(row.messageId))
  ).map(row => positiveId(row.messageId)))].sort(compareIds);
  const after = positiveId(cursor);
  const ordered = after ? [...ids.filter(id => compareIds(id, after) > 0), ...ids.filter(id => compareIds(id, after) <= 0)] : ids;
  return ordered.slice(0, 100);
}

/** Receipts patch status only; they cannot insert messages or replace a body. */
export function mergeChatReceipts(messages, receipts, viewerId, conversationId, requestedIds) {
  const viewer = positiveId(viewerId), conversation = positiveId(conversationId);
  const requested = new Set((Array.isArray(requestedIds) ? requestedIds : []).map(positiveId));
  if (!viewer || !conversation || !Array.isArray(receipts)) return messages;
  const loaded = new Map((Array.isArray(messages) ? messages : []).map(row => [positiveId(row.messageId), row]));
  const patches = [];
  for (const receipt of receipts) {
    if (!isRecord(receipt)) continue;
    const id = positiveId(receipt.messageId), original = loaded.get(id);
    if (!requested.has(id) || !original || positiveId(original.senderId) !== viewer ||
        positiveId(original.conversationId) !== conversation || positiveId(receipt.conversationId) !== conversation ||
        !['READ', 'UNREAD'].includes(receipt.status)) continue;
    patches.push({ ...original, status: receipt.status, readAt: typeof receipt.readAt === 'string' ? receipt.readAt : null });
  }
  return mergeChatMessages(messages, patches);
}
