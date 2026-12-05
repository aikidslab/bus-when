// 로컬 개발용 서버. Vercel에 올리면 이 파일은 쓰이지 않고
// public/ 은 정적 파일로, api/arrivals.js 는 서버리스 함수로 자동 배포됩니다.
//
//   node server.js          → http://localhost:3000
//   PORT=8080 node server.js

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import arrivals from './api/arrivals.js';
import route from './api/route.js';
import stations from './api/stations.js';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const PORT = Number(process.env.PORT ?? 3000);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

// .env 를 아주 단순하게 읽습니다(따옴표/공백 정리 정도만).
try {
  const env = await readFile(new URL('.env', import.meta.url), 'utf8');
  for (const line of env.split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch {
  // .env 없으면 키 없이 GBIS 공개 경로로 동작합니다.
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  const api = {
    '/api/arrivals': arrivals,
    '/api/route': route,
    '/api/stations': stations,
  }[url.pathname];
  if (api) {
    req.query = Object.fromEntries(url.searchParams);
    return api(req, res);
  }

  const rel = url.pathname === '/' ? '/index.html' : url.pathname;
  // 상위 경로 탈출 방지
  const path = join(ROOT, normalize(rel).replace(/^(\.\.[/\\])+/, ''));

  try {
    const body = await readFile(path);
    res.writeHead(200, {
      'content-type': MIME[extname(path)] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('404');
  }
}).listen(PORT, () => {
  const key = process.env.GBIS_SERVICE_KEY ? '공식 API(data.go.kr)' : 'GBIS 공개 경로(키 없음)';
  console.log(`버스언제와  http://localhost:${PORT}   데이터 출처: ${key}`);
});
