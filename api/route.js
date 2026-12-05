import { fetchRoute } from '../lib/gbis.js';

// 노선 모양은 거의 안 바뀌므로 길게 캐시합니다.
const TTL_MS = 6 * 60 * 60 * 1000; // 6시간
const cache = new Map(); // routeId -> { at, payload }

export default async function handler(req, res) {
  const routeId = String(
    (req.query?.routeId ?? new URL(req.url, 'http://x').searchParams.get('routeId')) || ''
  );

  const json = (status, body) => {
    res.statusCode = status;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(body));
  };

  if (!/^\d+$/.test(routeId)) return json(400, { error: 'routeId(숫자)가 필요합니다.' });

  const hit = cache.get(routeId);
  if (hit && Date.now() - hit.at < TTL_MS) return json(200, { ...hit.payload, cached: true });

  try {
    const payload = await fetchRoute(routeId);
    cache.set(routeId, { at: Date.now(), payload });
    json(200, payload);
  } catch (err) {
    json(502, { error: String(err.message ?? err) });
  }
}
