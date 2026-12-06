// Optional: serves the built game at http://localhost:5173 (no dependencies needed).
// Usage: node serve.mjs   (set PORT=xxxx to change the port)
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const candidates = [path.join(dir, 'AimForge.html'), path.join(dir, 'dist', 'AimForge.html')];
const port = Number(process.env.PORT) || 5173;

http.createServer((req, res) => {
  const file = candidates.find((f) => existsSync(f));
  if (!file) { res.writeHead(404); res.end('AimForge.html not found. Run: node build.mjs'); return; }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(readFileSync(file));
}).listen(port, '127.0.0.1', () => console.log(`Aim Forge running at http://localhost:${port}  (Ctrl+C to stop)`));
