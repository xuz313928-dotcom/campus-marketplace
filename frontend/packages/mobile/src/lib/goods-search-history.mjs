const PREFIX = 'campus-goods-search-history:v1:';
const LIMIT = 8;

export function searchHistoryScope(auth) {
  if (!auth?.accessToken) return 'guest';
  const id = auth.user?.id;
  if (typeof id === 'number' && Number.isSafeInteger(id) && id > 0) return 'user:' + id;
  if (typeof id === 'string' && /^[1-9]\d*$/.test(id)) return 'user:' + id;
  const username = typeof auth.user?.username === 'string' ? auth.user.username.trim() : '';
  return username ? 'name:' + username : '';
}

export function normalizeSearchTerm(value) {
  return typeof value === 'string' ? value.replace(/\s+/gu, ' ').trim() : '';
}

function storageKey(scope) {
  if (typeof scope !== 'string' || !(scope === 'guest' || /^user:[1-9]\d*$/.test(scope) || /^name:.+$/u.test(scope))) return '';
  return PREFIX + encodeURIComponent(scope);
}

function validHistory(value) {
  if (!Array.isArray(value)) return [];
  const result = [], seen = new Set();
  for (const item of value) {
    const term = normalizeSearchTerm(item);
    if (!term || term.length > 100 || seen.has(term)) continue;
    result.push(term);seen.add(term);
    if (result.length === LIMIT) break;
  }
  return result;
}

export function readSearchHistory(storage, scope) {
  const key = storageKey(scope);
  if (!key) return [];
  try { return validHistory(storage.getStorageSync(key)); }
  catch { return []; }
}

export function rememberSearch(storage, scope, keyword) {
  const key = storageKey(scope);
  if (!key) return [];
  const previous = readSearchHistory(storage, scope), term = normalizeSearchTerm(keyword);
  if (!term || term.length > 100) return previous;
  const next = validHistory([term, ...previous]);
  // 记录来自真实提交；本机存储被禁用时仍可在当前页面使用，不能阻断商品查询。
  try { storage.setStorageSync(key, next); } catch { /* 搜索本身不依赖本机存储。 */ }
  return next;
}

export function clearSearchHistory(storage, scope) {
  const key = storageKey(scope);
  if (key) { try { storage.removeStorageSync(key); } catch { /* 允许在当前页面清空显示。 */ } }
  return [];
}
