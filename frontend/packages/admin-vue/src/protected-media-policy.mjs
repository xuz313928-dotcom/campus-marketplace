// Avoid the browser URL API: this policy also runs in Weixin's JavaScript runtime.
function address(value, origin = '') {
  if (typeof value !== 'string' || /[\s\\]/.test(value)) return null;
  if (value.startsWith('/') && !value.startsWith('//')) value = origin + value;
  const match = /^(https?):\/\/(\[[0-9a-f:]+\]|[a-z0-9.-]+)(?::(\d{1,5}))?(\/[^?#]*)?(?:\?[^#]*)?(?:#.*)?$/i.exec(value);
  if (!match) return null;
  const scheme = match[1].toLowerCase(), host = match[2].toLowerCase();
  const port = match[3] || (scheme === 'https' ? '443' : '80');
  if (+port < 1 || +port > 65535) return null;
  let path;
  try { path = decodeURIComponent(match[4] || '/'); } catch { return null; }
  if (path.includes('\\') || /\/(?:\.|\.\.)(?:\/|$)/.test(path)) return null;
  return { origin: `${scheme}://${host}:${+port}`, path };
}

export function isProtectedUpload(url, apiBase, appOrigin = '') {
  const api = address(apiBase, appOrigin);
  const target = address(url, appOrigin);
  if (!api || !target || api.origin !== target.origin) return false;
  const prefix = api.path.replace(/\/$/, '') + '/uploads/';
  if (!target.path.startsWith(prefix)) return false;
  // Cloud media uses flat UUID filenames; local uploads retain category directories.
  return /^(?:(?:general|messages)\/[^/].*|[^/]+\.(?:png|jpe?g|webp|gif))$/i.test(target.path.slice(prefix.length));
}

export function createMediaCache(dispose) {
  const entries = new Map();
  function remove(key, entry) {
    entry.removed = true;
    if (entries.get(key) === entry) entries.delete(key);
    if (entry.url) { dispose(entry.url); entry.url = ''; }
  }
  return {
    clear() { for (const [key, entry] of entries) remove(key, entry); },
    acquire(key, loader) {
      let entry = entries.get(key);
      if (!entry) {
        entry = { refs: 0, removed: false, url: '', promise: null };
        const current = entry;
        current.promise = Promise.resolve().then(() => { if (current.removed) throw new Error('登录或页面已改变，请重新加载图片'); return loader(); }).then(url => {
          if (current.removed) { dispose(url); throw new Error('登录或页面已改变，请重新加载图片'); }
          current.url = url;
          return url;
        }).catch(error => { remove(key, current); throw error; });
        entries.set(key, entry);
      }
      entry.refs++;
      let released = false;
      return { promise: entry.promise, release() { if (!released) { released = true; if (--entry.refs === 0) remove(key, entry); } } };
    },
  };
}
