import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../worker.js';
import { createLocalDB } from './local-db.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const db = createLocalDB();
const port = Number(process.env.JBTI_PORT || 8765);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.pdf': 'application/pdf' };
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    if (req.method === 'POST' || url.pathname === '/chips' || req.method === 'OPTIONS') {
      const chunks = []; let size = 0;
      for await (const chunk of req) { size += chunk.length; if (size > 16384) { res.writeHead(413); res.end(); return; } chunks.push(chunk); }
      const body = chunks.length ? Buffer.concat(chunks) : undefined;
      const result = await worker.fetch(new Request(url, { method: req.method, headers: req.headers, ...(body ? { body } : {}) }), { JBTI_DB: db }, { waitUntil: p => p.catch(() => {}) });
      res.writeHead(result.status, Object.fromEntries(result.headers)); res.end(Buffer.from(await result.arrayBuffer())); return;
    }
    const path = resolve(root, '.' + (url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)));
    const contentType = path === resolve(root, 'opportunities.json') ? 'application/json' : types[extname(path)];
    if (!path.startsWith(root.endsWith(sep) ? root : root + sep) || !contentType || path.includes('/.')) { res.writeHead(404); res.end(); return; }
    let data = await readFile(path);
    if (path.endsWith('/index.html')) data = Buffer.from(data.toString().replace("API_BASE: 'https://small-limit-15c4.kevinkong-hkkchina.workers.dev/'", `API_BASE: 'http://127.0.0.1:${port}'`));
    res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-store' }); res.end(data);
  } catch { res.writeHead(404); res.end('Not found'); }
});
server.listen(port, '127.0.0.1', () => console.log(`JBTI local preview: http://127.0.0.1:${port} (local SQLite, AI fallback)`));
process.on('SIGTERM', () => server.close(() => { db.close(); process.exit(0); }));
