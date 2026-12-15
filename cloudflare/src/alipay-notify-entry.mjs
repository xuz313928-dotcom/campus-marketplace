// Pages advanced mode. Only the original marketplace Worker has payment keys and D1 access.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/payment/alipay/notify' || url.search) return new Response(null, {status:404});
    if (request.method !== 'POST') return new Response(null, {status:405, headers:{Allow:'POST'}});
    const type = request.headers.get('content-type') || '';
    if (!/^application\/x-www-form-urlencoded\s*(?:;|$)/i.test(type)) return new Response('failure', {status:415});
    const response = await env.MARKET.fetch('https://market.internal/api/payment/alipay/notify', {
      method:'POST', headers:{'content-type':type}, body:request.body, redirect:'manual'
    });
    return response;
  }
};
