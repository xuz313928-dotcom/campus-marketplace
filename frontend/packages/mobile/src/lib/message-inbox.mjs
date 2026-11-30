const compactText = value => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';

export function positiveId(value) {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0 ? String(value) : '';
  return typeof value === 'string' && /^[1-9]\d*$/.test(value) ? value : '';
}

export function unreadCount(value) {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+$/.test(value))) return 0;
  const count = Number(value);
  return Number.isSafeInteger(count) && count >= 0 ? count : 0;
}

export function conversationName(entry) {
  return compactText(entry?.otherUsername) || '校园同学';
}

export function messagePreview(entry) {
  const content = compactText(entry?.lastMessageContent);
  if (/^\/(?:api\/)?uploads\//.test(content)) return '[图片]';
  return content || '暂无消息，点击开始聊天';
}

export function matchesConversation(entry, query, unreadOnly = false) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
  if (unreadOnly && unreadCount(entry.unreadCount) === 0) return false;
  const keyword = compactText(query).toLowerCase();
  if (!keyword) return true;
  const name = compactText(entry.otherUsername);
  const preview = compactText(entry.lastMessageContent) ? messagePreview(entry) : '';
  return (name + '\n' + preview).toLowerCase().includes(keyword);
}

// LocalDateTime 不带时区，按服务端返回的日历日期展示；缺少时间不补造“刚刚”。
export function messageTime(value, now = new Date()) {
  const match = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?$/.exec(value.trim());
  if (!match) return '';
  const [, y, m, d, h, min, sec = '00'] = match;
  const year = Number(y), month = Number(m), day = Number(d);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const monthDays = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (!year || month < 1 || month > 12 || day < 1 || day > monthDays[month - 1] || Number(h) > 23 || Number(min) > 59 || Number(sec) > 59) return '';
  const dateLabel = y + '-' + m + '-' + d;
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) return dateLabel;
  const isToday = year === now.getFullYear() && month === now.getMonth() + 1 && day === now.getDate();
  if (isToday) return h + ':' + min;
  const yesterday = new Date(now.getTime());
  yesterday.setDate(yesterday.getDate() - 1);
  if (year === yesterday.getFullYear() && month === yesterday.getMonth() + 1 && day === yesterday.getDate()) return '昨天 ' + h + ':' + min;
  return year === now.getFullYear() ? m + '-' + d : dateLabel;
}
