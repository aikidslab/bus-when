// 경기버스정보(GBIS) 도착정보 조회 래퍼.
//
// 1순위: 공공데이터포털 공식 API (환경변수 GBIS_SERVICE_KEY 필요)
//        https://apis.data.go.kr/6410000/busarrivalservice/v2/getBusArrivalListv2
// 2순위: GBIS 공개 엔드포인트 (키 불필요, 키가 없거나 공식 API가 실패할 때만 사용)
//
// 두 경로의 응답 스키마가 사실상 같아서 같은 정규화 함수를 씁니다.

const OFFICIAL = 'https://apis.data.go.kr/6410000/busarrivalservice/v2/getBusArrivalListv2';
const FALLBACK = 'https://m.gbis.go.kr/api/stationArrivals';
// 차량 위치는 공식 API에만 있습니다.
const LOCATION = 'https://apis.data.go.kr/6410000/buslocationservice/v2/getBusLocationListv2';

// 응답이 1건이면 배열이 아니라 객체로 오는 경우가 있어서 항상 배열로 맞춥니다.
const toArray = (v) => (Array.isArray(v) ? v : v ? [v] : []);

// '' / null / undefined 는 정보 없음(null), 그 외에는 숫자로.
function num(v) {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function str(v) {
  if (v === '' || v === null || v === undefined) return null;
  return String(v);
}

// 차량 번호판. "경기79바9520", "서울74사9415" 처럼 지역 + 숫자 + 한글 + 숫자 4자리.
const PLATE_RE = /^[가-힣]{2}\s?\d{2,3}[가-힣]\s?\d{4}$/;
const isPlate = (s) => typeof s === 'string' && PLATE_RE.test(s.trim());

/**
 * 도착 예정 초(predictTimeSec)는 차 위치가 새로 올라올 때만 바뀌는 "찍어둔 값"입니다.
 * 반대로 분(predictTime)은 그 사이에도 계속 줄어듭니다. 실측(15초 간격, 10분): 6601 이
 * 1정거장 전에서 초는 121 로 75초 넘게 얼어 있는데 분은 2 → 1 로 내려갔고,
 * 얼마 안 가 정류장에 들어왔습니다. 초를 그대로 믿고 화면에서 깎으면 최대 1~2분
 * 늦게 보입니다("버스가 왔는데 아직 1분 남았다").
 *
 * 분은 반올림 값이라 실제 남은 시간은 (분+0.5)×60초 이하입니다. 초가 그보다 크면
 * 낡은 값이니 그 상한으로 눌러줍니다. 초가 더 작거나 같으면(방금 갱신) 그대로 둡니다.
 */
//
// 그리고 갱신 직후 값도 실제보다 늦습니다. 같은 실측에서 2번 버스는 예상이 2~5분 전부터
// 한결같이 45~75초 늦게(마지막 갱신 98초 → 실제 도착은 약 50초 뒤) 나왔고, 6601 도
// 직접 타 본 분이 "도착했는데 1분 남았다"고 했습니다. 서버 예상이 정류장에서 출발할 때까지의
// 시간(정차 포함)에 가깝게 잡히는 것으로 보입니다. 정류장에 나가는 사람한테 늦게 알리는 쪽이
// 훨씬 나쁘니, 일정하게 45초 앞당겨 보여줍니다(표본이 적어 보수적으로 잡은 값 — 더 모이면 조정).
const EARLY_BIAS_SEC = 45;

function freshSec(sec, min) {
  if (sec == null || min == null) return sec;
  return Math.max(0, Math.min(sec, min * 60 + 30) - EARLY_BIAS_SEC);
}

function normalizeBus(b) {
  const rows = [1, 2].map((i) => {
    // 공식 도착정보(v2)는 plateNo/vehId/stationNm 칸이 밀려서 내려옵니다.
    // 실제 응답: plateNo1=2, vehId1="N", stationNm1="경기79바9520" — 번호판이
    // 정류소명 칸에 들어 있고 나머지는 번호판도 차량ID도 아닙니다.
    // 이걸 그대로 쓰면 ① 위치정보의 같은 차와 ID가 안 맞아 한 대가 두 대로 보이고,
    // ② 노선마다 차량ID가 전부 "N" 이라 첫 차에 울린 알람이 다음 차를 막고,
    // ③ 노선도에 정류소명 대신 번호판이 찍힙니다.
    // 값이 모양에 맞을 때만 쓰고, 번호판은 stationNm 에서 찾습니다. 나중에 API 가
    // 고쳐져도 같은 규칙으로 정상 동작합니다.
    const rawPlate = str(b[`plateNo${i}`]);
    const rawVeh = str(b[`vehId${i}`]);
    const rawStn = str(b[`stationNm${i}`]);
    const rawMin = num(b[`predictTime${i}`]);
    const predictSec = freshSec(num(b[`predictTimeSec${i}`]), rawMin);
    return {
      // 분도 보정한 초에서 다시 계산해야 카드·알람·"걸어가면 못 탑니다" 가 서로 같은 시간을 씁니다.
      predictMin: predictSec != null ? Math.round(predictSec / 60) : rawMin,
      predictSec,
      stopsAway: num(b[`locationNo${i}`]),
      plateNo: isPlate(rawPlate) ? rawPlate : (isPlate(rawStn) ? rawStn : null),
      vehId: rawVeh && /^\d+$/.test(rawVeh) ? rawVeh : null,
      remainSeat: num(b[`remainSeatCnt${i}`]),
      lowPlate: num(b[`lowPlate${i}`]) === 1,
      isLast: str(b[`endBus${i}`]) === '1',
      atStation: isPlate(rawStn) ? null : rawStn,
      // 0:교차로통과 1:정류소 도착 2:정류소 출발
      stateCd: num(b[`stateCd${i}`]),
    };
  });

  return {
    routeId: String(b.routeId),
    routeName: String(b.routeName ?? ''),
    routeTypeCd: num(b.routeTypeCd),
    destName: str(b.routeDestName),
    firstTime: str(b.firstTime),
    lastTime: str(b.lastTime),
    // flag: RUN/PASS=운행중, STOP=운행종료, WAIT=회차지대기
    flag: str(b.flag),
    running: num(b.runBusFlag) === 1,
    // 이 노선에서 우리 정류소가 몇 번째인지. 차량 위치와 빼면 "몇 정거장 전"이 나옵니다.
    staOrder: num(b.staOrder),
    turnSeq: num(b.turnSeq),
    // 도착예정 차량이 실제로 잡힌 것만 남김
    arrivals: rows.filter((r) => r.predictMin !== null),
  };
}

function normalize(json) {
  const body = json?.response?.msgBody;
  const header = json?.response?.msgHeader;
  // 위와 같은 이유로 4(결과 없음)는 빈 목록입니다. 여기서 던지면 정류장 하나가
  // 통째로 실패해 간이 데이터로 폴백해 버립니다 — 막차 끊긴 새벽에 특히 그렇습니다.
  if (header && Number(header.resultCode) === 4) return [];
  if (header && Number(header.resultCode) !== 0) {
    throw new Error(`GBIS resultCode ${header.resultCode}: ${header.resultMessage ?? ''}`);
  }
  return toArray(body?.busArrivalList).map(normalizeBus);
}

async function getJson(url, timeoutMs = 8000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    // 일일 한도가 걸린 건 공공데이터포털 쪽뿐입니다. GBIS 공개 경로는 안 셉니다.
    if (url.startsWith('https://apis.data.go.kr/')) countCall();
    const res = await fetch(url, {
      signal: ac.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'bus-eonjewa/1.0' },
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
    // 공공데이터포털은 인증 실패 시 200 + XML 에러 문서를 주기도 합니다.
    if (text.trimStart().startsWith('<')) {
      const msg = /<returnAuthMsg>(.*?)<\/returnAuthMsg>/.exec(text)?.[1] ?? text.slice(0, 200);
      throw new Error(`XML error response: ${msg}`);
    }
    return JSON.parse(text);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 정류소 도착정보를 가져옵니다.
 * @param {string} stationId GBIS 정류소 ID (예: 232001116)
 * @param {string} [serviceKey] 공공데이터포털 서비스키(디코딩된 원본 값)
 * @returns {Promise<{source:'official'|'gbis', routes:object[], warning?:string}>}
 */
export async function fetchArrivals(stationId, serviceKey) {
  if (!/^\d+$/.test(String(stationId))) throw new Error('stationId는 숫자여야 합니다.');

  if (serviceKey) {
    const url = `${OFFICIAL}?serviceKey=${encodeURIComponent(serviceKey)}&stationId=${stationId}&format=json`;
    try {
      return { source: 'official', routes: normalize(await getJson(url)) };
    } catch (err) {
      // 공식 API가 죽거나 일일 할당량을 넘겨도 앱이 멈추지 않도록 폴백합니다.
      const routes = normalize(await getJson(`${FALLBACK}?stationId=${stationId}`));
      return { source: 'gbis', routes, warning: `공식 API 실패로 폴백: ${err.message}` };
    }
  }

  return { source: 'gbis', routes: normalize(await getJson(`${FALLBACK}?stationId=${stationId}`)) };
}

/**
 * 노선의 운행 중인 차량 위치를 가져옵니다. 공식 API 키가 반드시 필요합니다
 * (GBIS 공개 경로에는 위치 엔드포인트가 없습니다).
 *
 * 똑버스(DRT)가 위치를 보고하는지 확인하는 용도로도 씁니다 — scripts/check-ddok.js 참고.
 *
 * @param {string} routeId GBIS 노선 ID (예: 6601 = 232000137, 김포똑버스01 = 232000132)
 * @param {string} serviceKey 공공데이터포털 서비스키(디코딩된 원본 값)
 */
export async function fetchBusLocations(routeId, serviceKey) {
  if (!serviceKey) throw new Error('버스위치 조회는 공공데이터포털 서비스키가 필요합니다.');
  const url = `${LOCATION}?serviceKey=${encodeURIComponent(serviceKey)}&routeId=${routeId}&format=json`;
  const json = await getJson(url);

  const header = json?.response?.msgHeader;
  // resultCode 4 = "결과가 존재하지 않습니다". 조회는 성공했고 그 노선에 지금
  // 굴러다니는 차가 없다는 뜻입니다 — 심야·출근전용·수요응답(똑버스) 노선은
  // 하루 대부분을 이 상태로 보냅니다. 실패가 아니라 빈 결과로 돌려줘야
  // 화면에 "조회 실패" 경고가 잘못 뜨지 않습니다.
  if (header && Number(header.resultCode) === 4) return [];
  if (header && Number(header.resultCode) !== 0) {
    throw new Error(`GBIS resultCode ${header.resultCode}: ${header.resultMessage ?? ''}`);
  }

  return toArray(json?.response?.msgBody?.busLocationList).map((b) => ({
    plateNo: str(b.plateNo),
    vehId: str(b.vehId),
    stationId: str(b.stationId),
    stationSeq: num(b.stationSeq),      // 지금 몇 번째 정류소에 있는지
    remainSeat: num(b.remainSeatCnt),
    lowPlate: num(b.lowPlate) === 1,
    isEndBus: num(b.endBus) === 1,
    crowded: num(b.crowded),
    // 0:교차로통과 1:정류소 도착 2:정류소 출발
    // 위치는 정류소 통과 이벤트로만 갱신돼서, 같은 stationSeq 라도 이 값으로
    // "아직 서 있다" 와 "이미 떠났다" 를 갈라야 합니다.
    stateCd: num(b.stateCd),
  }));
}

/**
 * 정류소를 이름이나 정류소번호로 찾습니다.
 *
 * GBIS 공개 경로라 서비스키가 필요 없습니다. 그래서 키를 아직 발급받지 않은
 * 사람도 정류장을 골라 담는 것까지는 할 수 있습니다.
 */
export async function searchStations(keyword) {
  const q = String(keyword ?? '').trim();
  if (q.length < 2) return [];

  const json = await getJson(`https://m.gbis.go.kr/api/stationSearch?keyword=${encodeURIComponent(q)}`);
  return toArray(json?.records).map((s) => ({
    stationId: String(s.stationId),
    mobileNo: str(s.mobileNo) ?? str(s.mobileNoSi),
    name: str(s.stationName),
    region: str(s.regionName),
    x: num(s.x),
    y: num(s.y),
  }));
}

/**
 * 좌표 주변 정류소. 이름을 몰라도 "지금 내 옆" 정류장을 담을 수 있게 합니다.
 * GBIS 공개 경로라 서비스키가 필요 없습니다.
 */
export async function nearbyStations(lat, lng) {
  const y = Number(lat), x = Number(lng);
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('좌표가 올바르지 않습니다.');

  const json = await getJson(`https://m.gbis.go.kr/api/aroundStation?locationX=${x}&locationY=${y}`);
  return toArray(json?.response?.msgBody?.busStationAroundList ?? json?.records)
    .map((s) => ({
      stationId: String(s.stationId),
      mobileNo: str(s.mobileNo) ?? str(s.mobileNoSi),
      name: str(s.stationName),
      region: str(s.regionName),
      x: num(s.x),
      y: num(s.y),
      meters: num(s.distance),   // GBIS 가 직접 재서 줍니다
    }))
    .filter((s) => s.name)
    .sort((a, b) => (a.meters ?? 1e9) - (b.meters ?? 1e9));
}

/**
 * 노선의 전체 정류소 목록과 기본 정보. 노선도를 그리는 데 씁니다.
 *
 * 공식 "경기도_버스노선 조회" 는 별도 활용신청이 필요해서, 키 없이 되는
 * GBIS 공개 경로를 씁니다. 노선 모양은 실시간 값이 아니라 자주 안 바뀝니다.
 */
export async function fetchRoute(routeId) {
  if (!/^\d+$/.test(String(routeId))) throw new Error('routeId는 숫자여야 합니다.');

  // 노선 길이(정류소 목록)만 있으면 거리 계산은 됩니다. 상세정보는 이름·회차역용이라
  // 실패해도 나머지를 살립니다. 둘을 묶어 놓으면 한쪽 장애로 전부 날아갑니다.
  const [stationsRes, detailRes] = await Promise.allSettled([
    getJson(`https://m.gbis.go.kr/api/routeStations?routeId=${routeId}`),
    getJson(`https://m.gbis.go.kr/api/routeDetail?routeId=${routeId}`),
  ]);
  if (stationsRes.status === 'rejected') throw stationsRes.reason;

  const stationsJson = stationsRes.value;
  const d = (detailRes.status === 'fulfilled' ? detailRes.value?.record : null) ?? {};
  const stations = toArray(stationsJson?.records).map((s) => ({
    seq: num(s.stationSeq),
    stationId: String(s.stationId),
    mobileNo: str(s.mobileNo) ?? str(s.mobileNoSi),
    name: str(s.stationName),
    isTurn: str(s.turnYn) === 'Y',
    x: num(s.x),
    y: num(s.y),
  }));

  // 정류소 간격이 구간마다 크게 달라서(서울 구간은 넓고 시내는 촘촘) 정거장 수로
  // 그리면 노선도가 실제 거리를 왜곡합니다. 누적 거리를 같이 넘겨 비율을 맞춥니다.
  let cum = 0;
  let prev = null;
  for (const s of stations) {
    if (prev && s.x && s.y && prev.x && prev.y) cum += haversineKm(prev, s);
    s.distKm = cum;
    if (s.x && s.y) prev = s;
  }

  return {
    routeId: String(routeId),
    routeName: String(d.routeName ?? ''),
    routeTypeCd: num(d.routeTypeCd),
    // 회차 정류소 — 여기를 기점으로 상행/하행이 갈립니다.
    turnStationName: str(d.turnStNm),
    startName: str(d.startStationName),
    endName: str(d.endStationName),
    totalKm: cum,
    stations,
  };
}

/**
 * 도착정보의 차와 위치정보의 같은 차를 한 대로 잇습니다.
 *
 * 도착정보(v2)의 차량 식별 칸은 믿을 수 없어서(normalizeBus 참고), ID 로는 둘을 못 맞춥니다.
 * 대신 "몇 정거장 전인가" 로 짝짓습니다 — 도착정보는 앞 2대만 주고, 위치정보는 그 2대를
 * 포함한 전체 운행 차량을 주니 가까운 차부터 하나씩 이어 붙이면 됩니다.
 * 위치정보가 한 정류장쯤 늦게 갱신될 수 있어 ±1 까지 허용하고, 한 번 이은 차는
 * 다시 쓰지 않아서 나란히 달리는 두 대도 각자 따로 잡힙니다.
 *
 * 이어진 도착정보는 위치정보의 차량ID·번호판·빈자리로 덮습니다. 빈자리는 도착정보 쪽이
 * 엉뚱한 값(1석)을 줘서, 네이버(68석)와 맞는 위치정보 값을 믿습니다.
 */
function reconcileArrivals(route) {
  const buses = (route.approaching ?? [])
    .filter((b) => b.stopsAway != null && !b.justPassed);
  const claimed = new Set();

  for (const a of route.arrivals) {
    if (a.stopsAway == null) continue;
    let best = null;
    for (const b of buses) {
      if (claimed.has(b)) continue;
      const gap = Math.abs(b.stopsAway - a.stopsAway);
      if (gap <= 1 && (!best || gap < best.gap)) best = { b, gap };
    }
    if (!best) continue;
    claimed.add(best.b);
    a.vehId = best.b.vehId ?? a.vehId;
    a.plateNo = best.b.plateNo ?? a.plateNo;
    a.remainSeat = best.b.remainSeat ?? a.remainSeat;
  }
}

function haversineKm(a, b) {
  const R = 6371;
  const rad = (v) => (v * Math.PI) / 180;
  const dLat = rad(b.y - a.y);
  const dLon = rad(b.x - a.x);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.y)) * Math.cos(rad(b.y)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * 도착예정 시간이 안 잡히는 노선에 대해 "지금 어디쯤 오고 있나"를 채워 넣습니다.
 *
 * 도착정보 API는 예정시간이 없으면 위치(locationNo)도 같이 비워버립니다.
 * 배차가 긴 노선은 그 상태가 대부분이라, 위치정보 API로 따로 물어봐서
 * "예정시간은 몰라도 N정거장 전에 오고는 있다"를 알 수 있게 합니다.
 *
 * 위치정보 권한이 없거나(403) 실패하면 조용히 넘어갑니다 — 도착정보만으로도 앱은 돌아갑니다.
 */
export async function attachApproaching(routes, serviceKey, onlyRouteIds = null) {
  if (!serviceKey) return routes;

  // 위치는 노선마다 따로 불러야 합니다. 노선이 38개인 정류장도 있어서
  // 전부 부르면 한 번 갱신에 38건이 나가고 타임아웃까지 납니다.
  // 그래서 사용자가 지켜보기로 한 노선만 봅니다. 지정이 없으면 몇 개만 맛보기로.
  const want = onlyRouteIds?.length ? new Set(onlyRouteIds.map(String)) : null;
  const MAX = 6;

  const targets = routes
    .filter((r) => r.flag !== 'STOP' && r.staOrder !== null)
    .filter((r) => (want ? want.has(String(r.routeId)) : true))
    .slice(0, MAX);
  if (!targets.length) return routes;

  await Promise.all(targets.map(async (route) => {
    try {
      const [buses, info] = await Promise.all([
        cachedLocations(route.routeId, serviceKey),
        routeInfo(route.routeId),
      ]);
      const total = info?.stations.length ?? null;

      route.approaching = buses
        .map((b) => {
          const ahead = route.staOrder - b.stationSeq;

          // 위치는 정류소를 지날 때만 갱신됩니다. 그래서 우리 정류장 순번이 찍혀 있어도
          // "지금 서 있는" 경우와 "이미 출발해 다음 구간을 달리는" 경우가 섞입니다.
          // stateCd 로 갈라야 코앞에 온 것처럼 한참 멈춰 보이는 일이 없습니다.
          const stillHere = ahead === 0 && b.stateCd === 1; // 1 = 정류소 도착

          // 순환 노선이라 우리를 지나친 차는 한 바퀴 돌아 다시 옵니다.
          //
          // total(노선 길이)은 비공식 경로에서 가져오는 값이라 가끔 못 받습니다.
          // 그때도 "몇 정거장인지 모른다" 일 뿐 차가 없는 건 아니므로, null 로 두되
          // 목록에서 빼지는 않습니다. 예전에 여기서 버려서 운행 중인 버스가
          // 통째로 "정보 없음" 으로 보이는 일이 있었습니다.
          const stopsAway = ahead > 0 ? ahead : (stillHere ? 0 : (total ? ahead + total : null));

          // 지나갔는지는 회차역을 경계로 판단합니다.
          // 우리 정류장 ~ 회차역 사이에 있으면 방금 우리를 지나 회차역으로 가는 중이고,
          // 그 밖이면 회차를 마치고 우리 쪽으로 돌아오는 중입니다.
          const fromUs = total ? (b.stationSeq - route.staOrder + total) % total : 0;
          const toTurn = total && route.turnSeq ? (route.turnSeq - route.staOrder + total) % total : 0;
          const justPassed = toTurn > 0 && (fromUs >= 1 || (fromUs === 0 && !stillHere)) && fromUs <= toTurn;

          return {
            ...b,
            stopsAway,
            atOurStop: stillHere,
            justDeparted: ahead === 0 && !stillHere,
            // 방금 출발한 차는 한 바퀴를 다 돌아야 하므로 노선 전체 길이입니다.
            metersToUs: (ahead === 0 && !stillHere && info?.totalKm)
              ? Math.round(info.totalKm * 1000)
              : metersBetween(info, b.stationSeq, route.staOrder),
            justPassed,
          };
        })
        // 운행 중인 차는 버리지 않습니다. 거리를 못 재는 차는 뒤로 보낼 뿐입니다.
        .filter((b) => b.stopsAway === null || b.stopsAway >= 0)
        .sort((a, b) => (a.stopsAway ?? 1e9) - (b.stopsAway ?? 1e9));

      reconcileArrivals(route);
    } catch (err) {
      // 삼키면 "버스가 없다" 와 "조회를 못 했다" 가 화면에서 똑같아 보입니다.
      // 실제로 운행 중인 버스가 통째로 안 보이는 사고가 났었습니다. 이유를 남깁니다.
      route.locationError = String(err?.message ?? err);
    }
  }));

  return routes;
}

// 실시간성이 이 앱의 핵심이라 캐시는 중복 호출만 걷어낼 만큼만 짧게 둡니다.
// GBIS 자체 갱신이 그보다 느려서 더 줄여도 얻는 게 없습니다.
const LOCATION_TTL_MS = 5_000;
const locationCache = new Map();

/** 실제로 GBIS 를 부른 횟수. 캐시로 아낀 건 세지 않습니다. */
export let upstreamCalls = 0;
export const countCall = () => { upstreamCalls += 1; };
export const takeCallCount = () => { const n = upstreamCalls; upstreamCalls = 0; return n; };

async function cachedLocations(routeId, serviceKey) {
  const hit = locationCache.get(routeId);
  if (hit && Date.now() - hit.at < LOCATION_TTL_MS) return hit.buses;
  const buses = await fetchBusLocations(routeId, serviceKey);
  locationCache.set(routeId, { at: Date.now(), buses });
  return buses;
}

// 노선 모양은 거의 안 바뀌므로 프로세스 안에서 캐시합니다.
const routeCache = new Map();

async function routeInfo(routeId) {
  const hit = routeCache.get(routeId);
  if (hit && Date.now() - hit.at < 6 * 60 * 60 * 1000) return hit.info;
  try {
    const info = await fetchRoute(routeId);
    routeCache.set(routeId, { at: Date.now(), info });
    return info;
  } catch {
    return null;
  }
}

/**
 * 노선을 따라 fromSeq → toSeq 남은 거리(m).
 *
 * 위치 API 가 차량 좌표를 안 주기 때문에, 차가 마지막으로 지난 정류소부터
 * 우리 정류장까지의 실제 노선 거리를 정류소 좌표로 계산합니다.
 * 정류소 사이 어디쯤인지는 알 수 없어 "여기까지는 남았다" 는 상한값입니다.
 */
function metersBetween(info, fromSeq, toSeq) {
  if (!info?.totalKm) return null;
  const from = info.stations.find((s) => s.seq === fromSeq);
  const to = info.stations.find((s) => s.seq === toSeq);
  if (!from || !to) return null;
  const km = ((to.distKm - from.distKm) % info.totalKm + info.totalKm) % info.totalKm;
  return Math.round(km * 1000);
}
