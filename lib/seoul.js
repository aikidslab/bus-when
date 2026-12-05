// 서울시 버스 정보. 경기(GBIS)와 응답 모양이 달라서 여기서 같은 형태로 맞춰줍니다.
//
// 필요한 활용신청 (같은 일반 인증키를 씁니다):
//   서울특별시_정류소정보조회   https://www.data.go.kr/data/15000303/openapi.do  (검색 + 도착정보)
//   서울특별시_버스위치정보조회 https://www.data.go.kr/data/15000332/openapi.do  (노선도 버스 위치, 선택)
//
// 2026-08-21 실제 키로 검증 완료 — 검색·도착정보·위치조회 모두 정상 동작합니다.

const BASE = 'https://apis.data.go.kr/1613000/BusSttnInfoInqireService';
const STATION_BY_UID = 'http://ws.bus.go.kr/api/rest/stationinfo/getStationByUid';
const STATION_BY_NAME = 'http://ws.bus.go.kr/api/rest/stationinfo/getStationByName';
const BUS_POS_BY_RTID = 'http://ws.bus.go.kr/api/rest/buspos/getBusPosByRtid';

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
    const msg = /<(?:returnAuthMsg|errorMessage|headerMsg)>(.*?)<\//.exec(text)?.[1] ?? text.slice(0, 160);
    throw new Error(`XML 오류 응답: ${msg}`);
  }
  return JSON.parse(text);
}

/**
 * 서울 API 는 인증 실패나 한도 초과도 HTTP 200 에 담아 보냅니다.
 * headerCd 를 안 보면 "결과 0건" 으로 조용히 넘어가서 원인을 못 찾습니다.
 */
function checkHeader(json) {
  const h = json?.msgHeader ?? json?.ServiceResult?.msgHeader;
  const cd = h?.headerCd;
  if (cd != null && String(cd) !== '0') {
    throw new Error(str(h.headerMsg) ?? `서울 API 오류 (headerCd ${cd})`);
  }
}

/** 서울 API 는 여러 껍데기를 쓰는데, 실제 목록만 뽑아냅니다. */
function items(json) {
  checkHeader(json);
  return toArray(
    json?.ServiceResult?.msgBody?.itemList
    ?? json?.msgBody?.itemList
    ?? json?.response?.body?.items?.item
  );
}

/**
 * 도착 메시지에서 남은 정거장 수를 뽑습니다.
 * 예: "3분29초후[2번째 전]" → 2, "곧 도착" → 0
 */
function stopsFromMsg(msg) {
  if (!msg) return null;
  const m = /\[(\d+)번째\s*전\]/.exec(msg);
  if (m) return Number(m[1]);
  if (/곧\s*도착|출발대기|회차지/.test(msg)) return 0;
  return null;
}

/** 서울은 첫·막차를 "0400  " 처럼 공백 붙은 4자리로 줍니다. "04:00" 으로 맞춥니다. */
function hhmm(v) {
  const s = str(v);
  if (!s) return null;
  const m = /^(\d{2})(\d{2})$/.exec(s.replace(/\s/g, ''));
  return m ? `${m[1]}:${m[2]}` : null;
}

/** 서울 정류소를 이름으로 찾습니다. 결과는 경기 검색과 같은 모양으로 맞춥니다. */
export async function searchStations(keyword, serviceKey) {
  const q = String(keyword ?? '').trim();
  if (q.length < 2 || !serviceKey) return [];

  const url = `${STATION_BY_NAME}?serviceKey=${encodeURIComponent(serviceKey)}&stSrch=${encodeURIComponent(q)}&resultType=json`;
  return items(await getJson(url))
    .map((s) => ({
      // 경기 정류소ID와 섞이지 않게 접두사를 붙입니다.
      stationId: `seoul:${str(s.arsId)}`,
      mobileNo: str(s.arsId),
      name: str(s.stNm),
      region: '서울',
      x: num(s.tmX ?? s.gpsX),
      y: num(s.tmY ?? s.gpsY),
    }))
    .filter((s) => s.mobileNo && s.name);
}

/**
 * 정류소 하나에 들어오는 모든 노선의 도착정보.
 * GBIS 쪽 normalizeBus 와 같은 필드 이름으로 맞춰서 화면 코드를 그대로 씁니다.
 */
export async function fetchArrivals(arsId, serviceKey) {
  if (!serviceKey) throw new Error('서울 정류장은 서비스키가 있어야 조회됩니다.');

  const url = `${STATION_BY_UID}?serviceKey=${encodeURIComponent(serviceKey)}&arsId=${encodeURIComponent(arsId)}&resultType=json`;
  const routes = items(await getJson(url)).map((r) => {
    const rows = [1, 2].map((i) => {
      const sec = num(r[`traTime${i}`]);
      const msg = str(r[`arrmsg${i}`]);
      return {
        predictSec: sec,
        predictMin: sec == null ? null : Math.round(sec / 60),
        stopsAway: stopsFromMsg(msg),
        plateNo: str(r[`plainNo${i}`]),
        vehId: str(r[`vehId${i}`]),
        remainSeat: null,          // 서울은 빈자리 수를 안 줍니다
        lowPlate: num(r[`busType${i}`]) === 1,
        isLast: num(r[`isLast${i}`]) === 1,
        atStation: str(r[`stationNm${i}`]),
        // 서울은 stateCd 대신 isArrive(도착 여부)를 줍니다. 1 = 정류소 도착.
        stateCd: num(r[`isArrive${i}`]) === 1 ? 1 : 0,
        message: msg,
      };
    });

    return {
      routeId: `seoul:${str(r.busRouteId)}`,
      routeName: String(r.rtNm ?? ''),
      routeTypeCd: num(r.routeType),
      destName: str(r.adirection) ? `${str(r.adirection)} 방향` : null,
      firstTime: hhmm(r.firstTm),
      lastTime: hhmm(r.lastTm),
      flag: 'PASS',
      running: true,
      staOrder: num(r.staOrd),
      turnSeq: null,
      arrivals: rows.filter((x) => x.predictSec !== null),
    };
  });

  return { source: 'seoul', routes };
}

/**
 * 노선별로 지금 굴러다니는 차를 전부 붙입니다. 도착정보는 앞 2대까지만 주기 때문에,
 * "몇 대가 어디쯤 오나" 는 위치 API 로만 알 수 있습니다. 차량번호(plainNo)도 여기서 옵니다 —
 * 서울 도착정보의 plainNo 는 늘 비어 있습니다.
 *
 * 서울도 하루 한도가 있어서, 지켜보는 노선만 부릅니다. 정류장 하나에 36개 노선이
 * 오는 곳도 있어서 전부 부르면 한도가 순식간에 날아갑니다.
 *
 * @param {object[]} routes fetchArrivals 결과의 routes
 * @param {string} serviceKey 공공데이터포털 인증키
 * @param {string[]} onlyRouteIds 위치를 조회할 노선 ID (`seoul:` 접두사 포함). 비면 아무것도 안 부릅니다.
 */
export async function attachApproaching(routes, serviceKey, onlyRouteIds = []) {
  if (!serviceKey) return routes;
  const want = new Set(onlyRouteIds);
  const targets = routes.filter((r) => want.has(r.routeId));
  if (!targets.length) return routes;

  await Promise.all(targets.map(async (route) => {
    try {
      const rtid = String(route.routeId).replace(/^seoul:/, '');
      const url = `${BUS_POS_BY_RTID}?serviceKey=${encodeURIComponent(serviceKey)}`
        + `&busRouteId=${encodeURIComponent(rtid)}&resultType=json`;
      const list = items(await getJson(url));

      // 위치는 구간 순번(sectOrd), 우리 정류장은 정류소 순번(staOrd) 이라 한 칸 어긋납니다.
      // 실제 노선 5개에서 도착정보의 "N번째 전" 과 맞춰 확인한 보정값입니다.
      const ours = route.staOrder;
      route.approaching = list
        .map((b) => {
          const sect = num(b.sectOrd);
          const stopsAway = (ours != null && sect != null) ? ours - sect - 1 : null;
          return {
            vehId: str(b.vehId),
            plateNo: str(b.plainNo),
            stopsAway,
            remainSeat: null,               // 서울은 빈자리 수를 안 줍니다
            // 1:여유 2:보통 3:혼잡 (0/null 이면 미제공)
            crowded: num(b.congetion),
            lowPlate: num(b.busType) === 1,
            atOurStop: stopsAway === 0,
            // 이미 지나간 차. 서울 노선은 대부분 직선이라 음수면 지나친 것으로 봅니다.
            justPassed: stopsAway != null && stopsAway < 0,
            metersToUs: null,               // 서울은 구간 거리 누적이 노선정보조회에 있어 생략
          };
        })
        .filter((b) => b.stopsAway === null || b.stopsAway >= 0)
        .sort((a, b) => (a.stopsAway ?? 1e9) - (b.stopsAway ?? 1e9));

      // 도착정보에 차량번호가 없으니, 같은 vehId 를 찾아 채워 넣습니다.
      for (const a of route.arrivals) {
        if (a.plateNo || !a.vehId) continue;
        a.plateNo = list.find((b) => str(b.vehId) === a.vehId)?.plainNo ?? null;
      }
    } catch (err) {
      // 삼키면 "차가 없다" 와 "조회를 못 했다" 가 화면에서 똑같아 보입니다.
      route.locationError = String(err?.message ?? err);
    }
  }));

  return routes;
}

export const isSeoulStop = (id) => String(id ?? '').startsWith('seoul:');
export const seoulArsId = (id) => String(id ?? '').replace(/^seoul:/, '');
