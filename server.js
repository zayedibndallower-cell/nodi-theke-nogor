// নদী থেকে নগর — মাল্টিপ্লেয়ার সার্ভার (শূন্য ডিপেন্ডেন্সি, শুধু Node.js)
// চালান: node server.js   তারপর ব্রাউজারে http://localhost:3000
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const rooms = new Map(); // room -> { clients:Set<res>, cleanup:number, seen:Set<string> }

function room(name) {
  if (!rooms.has(name)) rooms.set(name, { clients: new Set(), cleanup: 0, seen: new Set() });
  return rooms.get(name);
}
function broadcast(r, obj) {
  const data = `data: ${JSON.stringify(obj)}\n\n`;
  for (const res of r.clients) { try { res.write(data); } catch (e) { /* বন্ধ সংযোগ */ } }
}
const TYPES = new Set(['pos', 'cleanup', 'hello']);

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, game: 'নদী থেকে নগর', rooms: rooms.size }));
  }

  const eventsMatch = url.pathname.match(/^\/api\/room\/(.+)\/events$/);
  if (eventsMatch && req.method === 'GET') {
    const r = room(decodeURIComponent(eventsMatch[1]));
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    res.write(`data: ${JSON.stringify({ type: 'cleanup', value: r.cleanup, from: 'server' })}\n\n`);
    r.clients.add(res);
    const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch (e) {} }, 25000);
    req.on('close', () => { clearInterval(ping); r.clients.delete(res); });
    return;
  }

  const actionMatch = url.pathname.match(/^\/api\/room\/(.+)\/action$/);
  if (actionMatch && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 8192) req.destroy(); });
    req.on('end', () => {
      let msg;
      try { msg = JSON.parse(body); } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'ভুল তথ্য' }));
      }
      // সার্ভার-পক্ষের যাচাই: অজানা ধরন, অতিরিক্ত মান, ডুপ্লিকেট পুরস্কার ঠেকানো
      if (!TYPES.has(msg.type) || typeof msg.from !== 'string' || msg.from.length > 32) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'অনুমোদিত নয়' }));
      }
      const r = room(decodeURIComponent(actionMatch[1]));
      if (msg.type === 'pos') {
        msg.x = Math.max(-70, Math.min(70, Number(msg.x) || 0));
        msg.z = Math.max(-70, Math.min(70, Number(msg.z) || 0));
      }
      if (msg.type === 'cleanup') {
        const v = Math.max(0, Math.min(8, Math.floor(Number(msg.value) || 0)));
        if (v <= r.cleanup) { // একই অগ্রগতি দুবার গণনা নয়
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ ok: true, deduped: true, cleanup: r.cleanup }));
        }
        r.cleanup = v; msg.value = v;
      }
      msg.name = String(msg.name || 'খেলোয়াড়').slice(0, 24);
      broadcast(r, msg);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, cleanup: r.cleanup, players: r.clients.size }));
    });
    return;
  }

  // স্ট্যাটিক ফাইল (শুধু এই ফোল্ডারের ভেতরের)
  const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  const full = path.join(__dirname, path.normalize(file));
  if (!full.startsWith(__dirname) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('পাওয়া যায়নি');
  }
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.md': 'text/markdown; charset=utf-8', '.json': 'application/json' };
  res.writeHead(200, { 'Content-Type': types[path.extname(full)] || 'application/octet-stream' });
  fs.createReadStream(full).pipe(res);
});

server.listen(PORT, () => {
  console.log(`নদী থেকে নগর চলছে: http://localhost:${PORT}`);
  console.log('বন্ধ করতে Ctrl+C চাপুন।');
});
