import http from 'node:http';
import {pathToFileURL} from 'node:url';

export const NOTIFY_PATH = '/api/payment/alipay/notify';
const BODY_LIMIT = 64 * 1024;

// Tunnel this loopback relay, never the whole API or admin service.
// Signature, merchant, order and amount verification remain in the backend.
export function createNotifyRelay({upstreamPort = 8200} = {}) {
  if (!Number.isInteger(upstreamPort) || upstreamPort < 1 || upstreamPort > 65535) throw new Error('Invalid backend port');
  let active = 0;
  const server = http.createServer(async (req, res) => {
    const reply = (status, value = 'fail') => {
      if (!res.headersSent && !res.destroyed) {
        res.writeHead(status, {'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store'});
        res.end(value);
      }
    };
    if (req.method !== 'POST' || req.url !== NOTIFY_PATH) { reply(404); req.resume(); return; }
    if (!/^application\/x-www-form-urlencoded(?:\s*;|$)/i.test(req.headers['content-type'] || '')) { reply(415); req.resume(); return; }
    const length = req.headers['content-length'];
    if (length !== undefined && (!/^\d+$/.test(length) || Number(length) > BODY_LIMIT)) { reply(413); req.resume(); return; }
    if (active >= 8) { reply(503); req.resume(); return; }
    active++;
    let released = false;
    const release = () => { if (!released) { released = true; active--; } };
    res.once('close', release);
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > BODY_LIMIT) { reply(413); return; }
        chunks.push(chunk);
      }
      const body = Buffer.concat(chunks);
      const upstream = http.request({
        host: '127.0.0.1', port: upstreamPort, path: NOTIFY_PATH, method: 'POST',
        // No browser cookies, authorization, host or user-supplied forwarding headers.
        headers: {'content-type': 'application/x-www-form-urlencoded; charset=utf-8', 'content-length': body.length}
      });
      const deadline = setTimeout(() => upstream.destroy(new Error('Callback forwarding timed out')), 12000);
      deadline.unref();
      res.once('close', () => { clearTimeout(deadline); upstream.destroy(); });
      upstream.once('error', () => { clearTimeout(deadline); reply(502); });
      upstream.once('response', response => {
        let result = '', bytes = 0;
        response.on('data', chunk => {
          bytes += chunk.length;
          if (bytes > 512) { upstream.destroy(); reply(502); return; }
          result += chunk.toString('utf8');
        });
        response.once('error', () => { clearTimeout(deadline); reply(502); });
        response.once('end', () => {
          clearTimeout(deadline);
          if (response.statusCode === 200 && result.trim() === 'success') reply(200, 'success');
          else reply(502);
        });
      });
      upstream.end(body);
    } catch {
      reply(400);
    }
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  server.keepAliveTimeout = 1000;
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.ALIPAY_NOTIFY_RELAY_PORT || 8230);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid relay port');
  const server = createNotifyRelay();
  server.on('error', () => { console.error('Payment notification relay failed to listen'); process.exitCode = 1; });
  server.listen(port, '127.0.0.1', () => console.log(`Sandbox notification relay listening on loopback port ${port}`));
  const stop = () => { server.close(); server.closeAllConnections(); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}