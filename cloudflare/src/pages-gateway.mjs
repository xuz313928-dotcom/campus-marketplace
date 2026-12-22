// Production Pages gateway. Keep the incoming URL and body intact for the Worker.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.host !== 'campus-market-xuz313928.pages.dev') return new Response(null, { status: 404 });
    if (url.protocol !== 'https:') {
      url.protocol = 'https:';
      return Response.redirect(url.href, 308);
    }
    const response = await env.MARKET.fetch(request);
    // Only build outputs whose file names change with their content can skip revalidation.
    if (request.method === 'GET' && response.status === 200 &&
        /^\/(?:admin\/|mobile\/)?assets\/[\w.-]+[.-][\w-]{6,}\.(?:js|css|woff2?|ttf|webp|avif|png|jpe?g|svg|mp4|webm)$/.test(url.pathname) &&
        !/private|no-store/i.test(response.headers.get('Cache-Control') || '')) {
      const asset = new Response(response.body, response);
      asset.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      return asset;
    }
    return response;
  }
};
