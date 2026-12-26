/** Static files and the race server on one port. Started by start.js. */
import { readFile, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Admin } from './admin.js';
import { Daily } from './daily.js';
import { Guard } from './guard.js';
import { Hub } from './hub.js';
import { Records } from './records.js';
import { Week } from './week.js';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};
const VIRTUAL = /vethernet|wsl|virtualbox|vmware|hyper-v|docker|loopback|tailscale|zerotier|vpn/i;

/** Only /public and /shared are reachable. */
export function resolveFile(url) {
  let path;
  try {
    path = decodeURIComponent(new URL(url, 'http://x').pathname);
  } catch {
    return null;
  }
  if (path === '/') path = '/index.html';
  const base = join(ROOT, path.startsWith('/shared/') ? '' : 'public');
  const full = normalize(join(base, path));
  const allowed = path.startsWith('/shared/') ? join(ROOT, 'shared') + sep : base + sep;
  if (!full.startsWith(allowed) || !TYPES[extname(full)]) return null;
  try {
    const stat = statSync(full);
    return stat.isFile() ? { full, stat } : null;
  } catch {
    return null;
  }
}

function serve(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end();
  const file = resolveFile(req.url);
  if (!file) return res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Tapılmadı');
  const etag = `"${file.stat.size}-${Math.round(file.stat.mtimeMs)}"`;
  const head = { 'content-type': TYPES[extname(file.full)], 'cache-control': 'no-cache', etag, 'x-content-type-options': 'nosniff' };
  if (req.headers['if-none-match'] === etag) return res.writeHead(304, head).end();
  if (req.method === 'HEAD') return res.writeHead(200, { ...head, 'content-length': file.stat.size }).end();
  // read whole: the files are small, and a stream would stay open when the download is cut off
  readFile(file.full, (err, data) => {
    if (err) return res.writeHead(500).end();
    res.writeHead(200, { ...head, 'content-length': data.length }).end(data);
  });
}

function lanAddresses() {
  return Object.entries(networkInterfaces())
    .filter(([name]) => !VIRTUAL.test(name))
    .flatMap(([, list]) => (list ?? []).filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')).map((a) => a.address));
}

/** The other files are kept beside the records; null keeps everything in memory. Without a host the whole network can connect. */
export function startServer(port, recordsFile, host) {
  const beside = (name) => recordsFile && join(dirname(recordsFile), name);
  const office = { records: new Records(recordsFile), daily: new Daily(beside('daily.json')), week: new Week(beside('week.json')) };
  const urls = [];
  const hub = new Hub(office, urls, new Guard(beside('guard.json')));
  const admin = new Admin(hub, beside('admin.txt'));
  const server = createServer((req, res) => (admin.owns(req.url) ? admin.handle(req, res) : serve(req, res)));
  hub.attach(server);
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen({ port, host }, () => {
      const real = server.address().port;
      if (!host) urls.push(...lanAddresses().map((ip) => `http://${ip}:${real}`));
      resolve({ server, hub, office, admin, port: real, urls });
    });
  });
}
