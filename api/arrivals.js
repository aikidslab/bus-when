import { fetchArrivals, attachApproaching, takeCallCount } from '../lib/gbis.js';
import * as seoul from '../lib/seoul.js';
import * as tago from '../lib/tago.js';

// 실시간성이 이 앱의 핵심이라 최소한만 캐시합니다. 같은 순간 중복 요청만 막는 용도.
const TTL_MS = 2500;
const cache = new Map(); // `${stationId}|${키지문}` -> { at, payload }

/**
 * 이 요청에 쓸 서비스키.
 *
 * 사용자가 자기 키를 넣었으면 그걸 씁니다(헤더로 받습니다 — 쿼리스트링에 실으면
 * 접속 로그에 그대로 남습니다). 서버는 키를 저장하지 않고 이 요청에만 씁니다.
 *
 * 환경변수 키는 개인 배포용 기본값입니다. 공용으로 배포할 때는 넣지 마세요.
 * 넣어두면 키를 안 넣은 사람들이 전부 그 키의 하루 한도를 나눠 씁니다.
 */
function serviceKey(req) {
  const own = req.headers?.['x-service-key'];
  if (typeof own === 'string' && own.trim()) return own.trim();
  return process.env.GBIS_SERVICE_KEY || null;
}

// 키가 바뀌면 캐시도 갈라야 합니다. 키 자체는 남기지 않고 길이+앞뒤 몇 글자만 씁니다.
const keyTag = (k) => (k ? `${k.length}:${k.slice(0, 4)}${k.slice(-4)}` : 'none');

export default async function handler(req, res) {
  const url = new URL(req.url, 'http://x');
  const stationId = String((req.query?.stationId ?? url.searchParams.get('stationId')) || '');

  const json = (status, body, store = false) => {
    res.statusCode = status;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.setHeader('cache-control', store ? 'private, max-age=2' : 'no-store');
    res.end(JSON.stringify(body));
  };

  // 위치를 조회할 노선. 지켜보는 노선만 부르지 않으면 호출이 노선 수만큼 늘어납니다.
  const wantRoutes = String(
    (req.query?.routes ?? url.searchParams.get('routes')) || ''
  ).split(',').map((s) => s.trim()).filter(Boolean);

  const isSeoul = seoul.isSeoulStop(stationId);
  const isTago = tago.isTagoStop(stationId);
  if (!isSeoul && !isTago && !/^\d+$/.test(stationId)) {
    return json(400, { error: 'stationId 형식이 올바르지 않습니다.' });
  }

  const key = serviceKey(req);
  const slot = `${stationId}|${keyTag(key)}|${wantRoutes.join(',')}`;

  const hit = cache.get(slot);
  if (hit && Date.now() - hit.at < TTL_MS) return json(200, { ...hit.payload, cached: true });

  try {
    // 서울·전국(TAGO) 정류장은 각자 API로 갑니다. 둘 다 키가 있어야 합니다.
    if (isSeoul || isTago) {
      const who = isSeoul ? '서울' : '전국(TAGO)';
      if (!key) return json(200, {
        stationId, fetchedAt: new Date().toISOString(), upstream: 0, keyless: true,
        source: isSeoul ? 'seoul' : 'tago', routes: [],
        warning: `${who} 정류장은 API 키가 있어야 조회됩니다. 위에 키를 넣어주세요.`,
      });
      const result = isSeoul
        ? await seoul.fetchArrivals(seoul.seoulArsId(stationId), key)
        : await tago.fetchArrivals(stationId, key);

      // 서울도 경기처럼 "지금 몇 대가 어디쯤" 을 붙입니다. 차량번호도 여기서 채워집니다.
      // 지켜보는 노선만 부릅니다 — 36개 노선 정류장에서 전부 부르면 한도가 날아갑니다.
      if (isSeoul) await seoul.attachApproaching(result.routes, key, wantRoutes);

      const failedSeoul = (result.routes ?? []).filter((r) => r.locationError);
      const payload = {
        stationId, fetchedAt: new Date().toISOString(),
        locationError: failedSeoul[0]?.locationError ?? null,
        locationErrorRoutes: failedSeoul.map((r) => r.routeName).filter(Boolean),
        upstream: takeCallCount() + 1, keyless: false, ...result,
      };
      cache.set(slot, { at: Date.now(), payload });
      return json(200, payload);
    }

    const result = await fetchArrivals(stationId, key);
    // 예정시간이 없는 노선은 "지금 몇 정거장 전에 오고 있나"를 채워 봅니다.
    // 위치정보는 키가 있어야 하고, 권한이 없으면 조용히 빠집니다.
    //
    // 도착정보를 폴백(m.gbis.go.kr)으로 받아왔더라도 위치는 따로 물어봅니다.
    // 둘은 완전히 다른 엔드포인트이고, 폴백 응답에도 staOrder·turnSeq 가 그대로 들어옵니다.
    // 예전엔 source==='official' 일 때만 불러서, 도착 API 가 한 번 느려 폴백되면
    // 예정시간 없는 노선이 통째로 "정보 없음" 으로 보였습니다.
    if (key) await attachApproaching(result.routes, key, wantRoutes);

    // 위치 조회가 실패한 노선이 있으면 화면에서 이유를 보여줄 수 있게 올려보냅니다.
    //
    // 어느 노선이 실패했는지도 같이 올립니다. 예전엔 실패한 노선 하나의 메시지를
    // 페이지 전체 경고로 띄웠는데, 22개 중 1개만 실패해도 화면 전체가 빨개져서
    // "늘 떠 있는 경고" 가 됐습니다. 그러면 진짜 고장났을 때 아무도 안 봅니다.
    const failed = result.routes.filter((r) => r.locationError);
    const locationError = failed[0]?.locationError ?? null;
    const locationErrorRoutes = failed.map((r) => r.routeName).filter(Boolean);

    const payload = {
      stationId,
      locationError,
      locationErrorRoutes,
      fetchedAt: new Date().toISOString(),
      // 이번 요청이 실제로 공공데이터포털을 몇 번 불렀는지. 캐시로 아낀 건 빠집니다.
      upstream: takeCallCount(),
      // 키 없이 도는 체험 모드인지. 화면에서 안내를 띄우는 데 씁니다.
      keyless: !key,
      ...result,
    };
    cache.set(slot, { at: Date.now(), payload });
    json(200, payload);
  } catch (err) {
    json(502, { error: String(err.message ?? err) });
  }
}
