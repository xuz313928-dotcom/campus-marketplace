import { isAllowedAlipayUrl } from './transaction.mjs';
export function openAlipay(paymentUrl) {
  // #ifdef H5
  const allowed = isAllowedAlipayUrl;
  if (/^https:\/\//.test(paymentUrl)) { if (!allowed(paymentUrl)) throw new Error('支付链接域名无效，请联系平台处理'); window.location.assign(paymentUrl); return; }
  const parsed = new DOMParser().parseFromString(paymentUrl, 'text/html');
  const original = parsed.querySelector('form');
  if (!original || !allowed(original.action)) throw new Error('支付表单无效，请稍后重试');
  const form = document.createElement('form');
  form.action = original.action; form.method = 'POST'; form.target = '_self';
  for (const source of original.querySelectorAll('input[name]')) { const input = document.createElement('input'); input.type = 'hidden'; input.name = source.name; input.value = source.value; form.appendChild(input); }
  document.body.appendChild(form); form.submit(); return;
  // #endif
  // #ifndef H5
  throw new Error('请在浏览器中打开校园集市订单，使用支付宝完成付款');
  // #endif
}
