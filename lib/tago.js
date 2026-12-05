// 국토교통부 TAGO — 전국 버스 정보 (서울 제외).
//
// 필요한 활용신청 (같은 일반 인증키):
//   국토교통부_(TAGO)_버스정류소정보  https://www.data.go.kr/data/15098534/openapi.do
//   국토교통부_(TAGO)_버스도착정보    https://www.data.go.kr/data/15098530/openapi.do
//   국토교통부_(TAGO)_버스위치정보    https://www.data.go.kr/data/15098533/openapi.do
//
// 도시코드 138개를 확인해보니 서울만 빠져 있습니다. 서울은 서울시 전용 API 를 써야 합니다.
// 경기도는 TAGO 에도 있지만, GBIS 가 초 단위 도착시간과 정류소 도착/출발 구분값까지 줘서
// 그쪽이 더 정확합니다. 그래서 TAGO 는 "그 외 전국" 담당입니다.

const STOP = 'https://apis.data.go.kr/1613000/BusSttnInfoInqireService';
const ARRIVE = 'https://apis.data.go.kr/1613000/ArvlInfoInqireService';

const toArray = (v) => (Array.isArray(v) ? v : v ? [v] : []);

function num(v) {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function str(v) {
  if (v === '' || v === null || v === undefined) return null;
  const s = String(v).trim();
  return s || null;
}

async function getJson(url) {
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 160)}`);
  if (text.trimStart().startsWith('<')) {
    const msg = /<returnAuthMsg>(.*?)<\/returnAuthMsg>/.exec(text)?.[1] ?? text.slice(0, 160);
    throw new Error(`TAGO 오류: ${msg}`);
  }
  const json = JSON.parse(text);
  const h = json?.response?.header;
  // resultCode 00 이 정상. 03 은 결과 없음이라 오류로 보지 않습니다.
  if (h && h.resultCode !== '00' && h.resultCode !== '03') {
    throw new Error(`TAGO ${h.resultCode}: ${h.resultMsg ?? ''}`);
  }
  return json;
}

const items = (json) => toArray(json?.response?.body?.items?.item);

/** 정류소ID 에 도시코드를 같이 담아 둡니다. 도착정보를 부를 때 둘 다 필요해서요. */
const packId = (cityCode, nodeId) => `tago:${cityCode}:${nodeId}`;

export const isTagoStop = (id) => String(id ?? '').startsWith('tago:');

export function unpackId(id) {
  const [, cityCode, ...rest] = String(id).split(':');
  return { cityCode, nodeId: rest.join(':') };
}

const mapStation = (s) => ({
  stationId: packId(s.citycode, s.nodeid),
  mobileNo: str(s.nodeno),
  name: str(s.nodenm),
  region: null,          // 도시명은 목록 조회가 또 필요해서 생략합니다
  x: num(s.gpslong),
  y: num(s.gpslati),
});

/** 좌표 주변 정류소. 도시코드를 몰라도 되니 "내 위치로 찾기" 에 딱 맞습니다. */
export async function nearbyStations(lat, lng, serviceKey) {
  if (!serviceKey) return [];
  const url = `${STOP}/getCrdntPrxmtSttnList?serviceKey=${encodeURIComponent(serviceKey)}`
    + `&gpsLati=${Number(lat)}&gpsLong=${Number(lng)}&_type=json&numOfRows=30`;
  return items(await getJson(url)).map(mapStation).filter((s) => s.name);
}

/** 이름으로 찾기. TAGO 는 도시코드가 있어야 해서 도시를 지정해야 합니다. */
export async function searchStations(keyword, cityCode, serviceKey) {
  const q = String(keyword ?? '').trim();
  if (q.length < 2 || !cityCode || !serviceKey) return [];
  const url = `${STOP}/getSttnNoList?serviceKey=${encodeURIComponent(serviceKey)}`
    + `&cityCode=${cityCode}&nodeNm=${encodeURIComponent(q)}&_type=json&numOfRows=30`;
  return items(await getJson(url)).map(mapStation).filter((s) => s.name);
}

/** 도시코드 목록. 이름 검색에서 도시를 고르게 하려고 씁니다. */
export async function cityCodes(serviceKey) {
  if (!serviceKey) return [];
  const url = `${STOP}/getCtyCodeList?serviceKey=${encodeURIComponent(serviceKey)}&_type=json&numOfRows=300`;
  return items(await getJson(url))
    .map((c) => ({ code: String(c.citycode), name: str(c.cityname) }))
    .filter((c) => c.name);
}

/**
 * 정류소 도착정보. GBIS 쪽과 같은 모양으로 맞춰서 화면 코드를 그대로 씁니다.
 *
 * TAGO 는 차량번호·빈자리·정류소 도착여부를 안 줍니다. 그래서 "이 차로 알람" 은
 * 노선 단위로만 걸리고, "방금 출발" 판정도 못 합니다. 그 대신 전국이 됩니다.
 */
export async function fetchArrivals(stationId, serviceKey) {
  if (!serviceKey) throw new Error('전국(TAGO) 정류장은 서비스키가 있어야 조회됩니다.');
  const { cityCode, nodeId } = unpackId(stationId);

  const url = `${ARRIVE}/getSttnAcctoArvlPrearngeInfoList?serviceKey=${encodeURIComponent(serviceKey)}`
    + `&cityCode=${cityCode}&nodeId=${encodeURIComponent(nodeId)}&_type=json&numOfRows=60`;

  // 같은 노선이 두 번 나오면 앞차·뒤차입니다. 노선별로 묶어 줍니다.
  const byRoute = new Map();
  for (const r of items(await getJson(url))) {
    const key = String(r.routeid);
    const row = {
      predictSec: num(r.arrtime),
      predictMin: num(r.arrtime) == null ? null : Math.round(num(r.arrtime) / 60),
      stopsAway: num(r.arrprevstationcnt),
      plateNo: null,
      vehId: null,
      remainSeat: null,
      lowPlate: false,
      isLast: false,
      atStation: null,
      stateCd: null,
    };

    if (!byRoute.has(key)) {
      byRoute.set(key, {
        routeId: `tago:${key}`,
        routeName: String(r.routeno ?? ''),
        routeTypeCd: routeTypeOf(str(r.routetp)),
        destName: null,      // TAGO 도착정보에는 행선지가 없습니다
        firstTime: null,
        lastTime: null,
        flag: 'PASS',
        running: true,
        staOrder: null,
        turnSeq: null,
        arrivals: [],
      });
    }
    byRoute.get(key).arrivals.push(row);
  }

  const routes = [...byRoute.values()];
  for (const r of routes) r.arrivals.sort((a, b) => (a.predictSec ?? 1e9) - (b.predictSec ?? 1e9));
  return { source: 'tago', routes };
}

/** TAGO 는 노선유형을 글자로 줍니다. 화면 색을 맞추려고 GBIS 코드로 옮깁니다. */
function routeTypeOf(tp) {
  if (!tp) return 13;
  if (tp.includes('마을')) return 30;
  if (tp.includes('직행') || tp.includes('좌석')) return 11;
  if (tp.includes('광역') || tp.includes('급행')) return 14;
  if (tp.includes('시외') || tp.includes('고속')) return 43;
  return 13;
}
