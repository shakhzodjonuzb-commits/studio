import { createServer } from 'node:http';
try { process.loadEnvFile(); } catch { /* no .env: mock mode */ }
const { AI_API_URL: url, AI_API_KEY: key } = process.env;

createServer(async (req, res) => {
  const send = (status: number, body: object) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
  if (req.method !== 'POST' || req.url !== '/api/tryon') return send(404, { error: 'Not found' });
  try {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req as AsyncIterable<Buffer>) {
      size += chunk.length;
      if (size > 6e6) return send(413, { error: 'Too large' });
      chunks.push(chunk);
    }
    if (!url || !key) return send(200, { mock: true });
    const upstream = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: Buffer.concat(chunks).toString(), signal: AbortSignal.timeout(14000) });
    send(upstream.status, (await upstream.json()) as object);
  } catch { send(502, { error: 'AI provider unavailable' }); }
}).listen(8787, '127.0.0.1', () => console.log(url && key ? 'AI proxy ready' : 'AI proxy in mock mode'));
