// Production Pages gateway. Keep the incoming URL and body intact for the Worker.
export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.host !== 'campus-market-xuz313928.pages.dev') return new Response(null, { status: 404 });
    if (url.protocol !== 'https:') {
      url.protocol = 'https:';
      return Response.redirect(url.href, 308);
    }
    return env.MARKET.fetch(request);
  }
};
