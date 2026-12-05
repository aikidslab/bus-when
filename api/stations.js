import { searchStations, nearbyStations } from '../lib/gbis.js';
import * as seoul from '../lib/seoul.js';
import * as tago from '../lib/tago.js';

// 정류소 목록은 실시간 값이 아니라 자주 안 바뀝니다. 같은 검색어는 재사용합니다.
const TTL_MS = 10 * 60 * 1000;
const cache = new Map(); // 검색어 -> { at, rows }

const userKey = (req) =>
  (typeof req.headers?.['x-service-key'] === 'string' && req.headers['x-service-key'].trim())
  || process.env.GBIS_SERVICE_KEY || null;

export default async function handler(req, res) {
  const url = new URL(req.url, 'http://x');
  const q = String((req.query?.q ?? url.searchParams.get('q')) || '').trim();

  const json = (status, body) => {
    res.statusCode = status;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.setHeader('cache-control', status === 200 ? 'public, max-age=600' : 'no-store');
    res.end(JSON.stringify(body));
  };

  // 좌표가 오면 주변 정류소를 돌려줍니다. 이름을 몰라도 담을 수 있게요.
  const lat = url.searchParams.get('lat');
  const lng = url.searchParams.get('lng');
  if (lat && lng) {
    const k = userKey(req);
    // 경기(GBIS)는 키 없이도 되고, 전국(TAGO)은 키가 있을 때만.
    // 경기 밖에서는 GBIS 가 빈 결과를 주므로 TAGO 가 받아 줍니다.
    const [gg, all] = await Promise.allSettled([
      nearbyStations(lat, lng),
      k ? tago.nearbyStations(lat, lng, k) : Promise.resolve([]),
    ]);
    const ggRows = gg.status === 'fulfilled' ? gg.value : [];
    const tagoRows = all.status === 'fulfilled' ? all.value : [];

    // 같은 정류장이 양쪽에 있으면 좌표가 겹칩니다. 경기 것을 우선합니다(정보가 더 많음).
    const seen = new Set(ggRows.map((s) => `${s.x?.toFixed(4)},${s.y?.toFixed(4)}`));
    const merged = [...ggRows, ...tagoRows.filter((s) => !seen.has(`${s.x?.toFixed(4)},${s.y?.toFixed(4)}`))];

    if (!merged.length && all.status === 'rejected') {
      return json(502, { error: String(all.reason?.message ?? all.reason) });
    }
    return json(200, { rows: merged, near: true, seoul: k ? 'ok' : 'nokey' });
  }

  if (q.length < 2) return json(400, { error: '두 글자 이상 입력해 주세요.' });

  const key = userKey(req);
  const slot = `${q}|${key ? 'k' : 'n'}`;

  const hit = cache.get(slot);
  if (hit && Date.now() - hit.at < TTL_MS) return json(200, { q, rows: hit.rows, cached: true });

  // 경기는 키 없이도 되고, 서울은 키가 있을 때만. 한쪽이 실패해도 나머지는 보여줍니다.
  const [gg, sel] = await Promise.allSettled([
    searchStations(q),
    key ? seoul.searchStations(q, key) : Promise.resolve([]),
  ]);

  const rows = [
    ...(gg.status === 'fulfilled' ? gg.value : []),
    ...(sel.status === 'fulfilled' ? sel.value : []),
  ];

  if (!rows.length && gg.status === 'rejected' && sel.status === 'rejected') {
    return json(502, { error: String(gg.reason?.message ?? gg.reason) });
  }

  cache.set(slot, { at: Date.now(), rows });
  json(200, {
    q,
    rows,
    // 서울 결과가 왜 없는지 화면에서 안내할 수 있게 알려줍니다.
    seoul: key ? (sel.status === 'fulfilled' ? 'ok' : 'error') : 'nokey',
    seoulError: sel.status === 'rejected' ? String(sel.reason?.message ?? sel.reason) : undefined,
  });
}
