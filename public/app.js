/* 버스언제와? — 고촌센트럴자이 버스 도착 알람
 *
 * 알람은 3단계입니다.
 *   ① 뜸   : "정보 없음" 이던 노선에 도착시간이 처음 잡히는 순간
 *   ② 준비 : 남은 시간이 10분 이하  → "슬슬 준비하세요"
 *   ③ 출발 : 남은 시간이 7분 이하   → "얼른 나가세요"
 * 한 대에 대해 각 단계는 한 번씩만 울리고, 조건이 겹치면 더 급한 쪽만 울립니다.
 *
 * "버스놓쳤어" 를 누르면 지금 오고 있는 차를 건너뛰고 다음 차 기준으로 다시 셉니다.
 */

// ─────────────────────────────────────────── 설정 데이터

// 처음 켰을 때 들어 있는 예시 정류장. 검색해서 추가·삭제할 수 있고, 바꾸면 내 목록으로 저장됩니다.
// 강남역은 경기 광역버스가 서기 때문에 GBIS 에 잡혀서, 키가 없어도 도착정보가 나옵니다.
const DEFAULT_STOPS = [
  {
    id: '121000091',
    mobileNo: null,
    name: '강남역9번출구',
    dir: '서울',
    x: 127.0265333,
    y: 37.4978,
    order: [],
  },
  {
    id: '232001116',
    x: 126.7637167,
    y: 37.5928,
    mobileNo: '35168',
    name: '고촌센트럴자이',
    dir: '서울 방면',
    desc: '2번·70D·6601 전부 여기서 탑니다',
    order: ['232000137', '232000146', '232000028'], // 6601, 70D, 2
  },
  {
    id: '232001100',
    x: 126.76385,
    y: 37.5929667,
    mobileNo: '35116',
    name: '고촌센트럴자이',
    dir: '김포 방면',
    desc: '서울에서 돌아오는 방향 + 마을버스',
    order: ['232000137', '232000146', '232000028'],
  },
  {
    id: '232000054',
    x: 126.7622167,
    y: 37.5927,
    mobileNo: '35163',
    name: '캐슬앤파밀리에시티2단지',
    dir: '김포 방면',
    desc: '70D·19번 (서울행 없음)',
    order: ['232000146'],
  },
  {
    id: '232000055',
    x: 126.7624,
    y: 37.59255,
    mobileNo: '35164',
    name: '캐슬앤파밀리에시티2단지',
    dir: '신동 방면',
    desc: '마을버스 17번만 섭니다',
    order: [],
  },
  {
    id: '232000056',
    x: 126.7584333,
    y: 37.5917667,
    mobileNo: '35169',
    name: '캐슬앤파밀리에시티2단지.어린이공원',
    dir: '김포 방면',
    desc: '70D·19번 (서울행 없음)',
    order: ['232000146'],
  },
];

// 자주 타는 노선만 사람이 읽기 편한 설명을 답니다.
const ROUTE_NOTE = {
  232000137: '당산역 행',
  232000146: '김포공항 행',
  232000028: '개화역·송정역 행',
};

const ROUTE_TYPE = { 11: '직행좌석', 12: '좌석', 13: '일반', 14: '광역급행', 30: '마을', 43: '시외' };

// 기본값을 바꿀 때 올립니다. 저장된 설정이 옛 기본값이면 새 값으로 갈아끼웁니다.
const PREFS_VERSION = 4;

const DEFAULT_STOP = '121000091';   // 강남역9번출구 (예시)
const DEFAULT_WATCH = [];   // 처음엔 아무 버스도 안 고른 상태에서 시작합니다

// 내가 담아둔 정류장 목록. 검색해서 추가하면 여기에 쌓입니다.
let STOPS = loadStops();

function loadStops() {
  try {
    const saved = JSON.parse(localStorage.getItem('bus-stops') || 'null');
    if (Array.isArray(saved) && saved.length) return saved;
  } catch { /* 망가졌으면 기본값으로 */ }
  return DEFAULT_STOPS;
}

const saveStops = () => localStorage.setItem('bus-stops', JSON.stringify(STOPS));

const findStop = (id) => STOPS.find((s) => s.id === id) ?? STOPS[0];
const stopName = (s) => s.alias || s.name;                 // 화면에 보이는 정류장 이름
const stopLabel = (id) => stopName(findStop(id));

const DEFAULT_WALK_MIN = 6;

// 똑버스(김포똑버스01, routeId 232000132)는 실시간 차량 위치를 확인하기 전까지 화면에 넣지 않습니다.
// 확인 방법은 scripts/check-ddok.js 참고.

// ─────────────────────────────────────────── 상태

const $ = (id) => document.getElementById(id);
const el = {
  stopEditBtn: $('stopEditBtn'), stopFinder: $('stopFinder'), activeStopsSummary: $('activeStopsSummary'),
  setPickerBtn: $('setPickerBtn'), setPicker: $('setPicker'), setPickerClose: $('setPickerClose'),
  setPickerKicker: $('setPickerKicker'), setSkipBtn: $('setSkipBtn'), setOnOpen: $('setOnOpen'),
  setList: $('setList'), setAddBtn: $('setAddBtn'), setForm: $('setForm'), setNameInput: $('setNameInput'),
  setColorSwatches: $('setColorSwatches'), setFormCancel: $('setFormCancel'), setFormSave: $('setFormSave'),
  stopQuery: $('stopQuery'), stopSearchBtn: $('stopSearchBtn'), stopResults: $('stopResults'),
  myStops: $('myStops'), myStopsCount: $('myStopsCount'), stopFinderClose: $('stopFinderClose'),
  nearBtn: $('nearBtn'), setChips: $('setChips'), resultsClear: $('resultsClear'),
  onboard: $('onboard'),
  keyMove: $('keyMove'), keyMoveHint: $('keyMoveHint'),
  keyInput: $('keyInput'), keySave: $('keySave'), keyClear: $('keyClear'), keyState: $('keyState'),
  settings: $('settings'), settingsBtn: $('settingsBtn'),
  alarmAppear: $('alarmAppear'),
  alarmPrep: $('alarmPrep'), prepMin: $('prepMin'),
  alarmGo: $('alarmGo'), goMin: $('goMin'),
  keepAwake: $('keepAwake'), earphone: $('earphone'),
  testAlarm: $('testAlarm'), quotaUsed: $('quotaUsed'), quotaReset: $('quotaReset'),
  routeList: $('routeList'), updated: $('updated'), error: $('error'),
  refreshBtn: $('refreshBtn'), mapRefresh: $('mapRefresh'), pullHint: $('pullHint'),
  pickBusBtn: $('pickBusBtn'), busPicker: $('busPicker'), pickList: $('pickList'),
  pickHint: $('pickHint'), pickClose: $('pickClose'), pickDone: $('pickDone'), pickTitle: $('pickTitle'),
  onboardKey: $('onboardKey'), onboardSave: $('onboardSave'),
  status: $('status'), watchBtn: $('watchBtn'), homeBtn: $('homeBtn'),
  nextView: $('nextView'), nextList: $('nextList'), nextStopName: $('nextStopName'),
  nextClose: $('nextClose'), nextMissAgain: $('nextMissAgain'),
  mapView: $('mapView'), mapSvg: $('mapSvg'), mapTitle: $('mapTitle'), mapKicker: $('mapKicker'),
  alarmBig: $('alarmBig'),
  mapDest: $('mapDest'), mapBuses: $('mapBuses'), mapClose: $('mapClose'), mapPick: $('mapPick'),
  mapWrap: $('mapWrap'),
  alarm: $('alarm'), alarmKicker: $('alarmKicker'), alarmTitle: $('alarmTitle'),
  alarmSub: $('alarmSub'), alarmStop: $('alarmStop'), alarmSnooze: $('alarmSnooze'),
};

const prefs = loadPrefs();
if (!prefs.alarm) prefs.alarm = {};
// 여러 정류장을 동시에 볼 수 있습니다(activeStops). 예전엔 stopId 하나뿐이었어서,
// 옛 설정을 가진 사람은 그 하나를 그대로 활성 목록으로 물려받습니다 — 화면이
// 갑자기 바뀌면 안 되니까요.
if (!Array.isArray(prefs.activeStops) || !prefs.activeStops.length) {
  prefs.activeStops = [prefs.stopId ?? DEFAULT_STOP];
}
// 알람은 "빈 상태로 시작해서 직접 켜는 것"이 기본입니다. 표시(watch)를 그대로
// 물려받으면 정류장에 오는 버스가 죄다 울려서, 원래 고치려던 상태로 돌아갑니다.
// 정류장을 처음 켤 때의 기본값: 보기(watch)는 정류장의 기본 노선, 알람은 비어 있음.
function ensureStopPrefs(id) {
  if (!prefs.watch[id]) prefs.watch[id] = [...(findStop(id)?.order ?? [])];
  if (!prefs.alarm[id]) prefs.alarm[id] = [];
}
for (const id of prefs.activeStops) {
  if (!prefs.alarm[id]) prefs.alarm[id] = [];
}

let watching = false;
let pollTimer = null;
let tickTimer = null;
let nextPollAt = 0;
let lastRoutes = [];          // 여러 정류장 것이 섞여 있습니다. 각 항목에 route.stopId 가 붙어요.
let firedKeys = new Set();    // `단계:정류장:노선:차량` — 같은 차에 같은 알람이 반복되지 않게
let hitRouteIds = new Set();  // `정류장:노선` — 이번 감시에서 알람이 울린 카드 (표시용)
let skippedVeh = new Set();   // `정류장:차량` — "놓쳤어" 로 건너뛴 차량
let baselinePending = false;  // 감시 시작 직후 첫 조회인지
let wakeLock = null;
let inFlight = false;
let pollQueued = false;   // 조회 중에 들어온 갱신 요청
const queuedStopIds = new Set(); // 그 요청이 특정 정류장을 콕 집었다면 그 목록
const loadedStops = new Set();   // 이번 접속에서 응답을 한 번이라도 받은 정류장
const stopErrors = new Map();    // 정류장 -> 마지막 조회 실패 메시지 (성공하면 지워짐)
let stickyUntil = 0;          // 이 시각까지는 상태줄 문구를 카운트다운으로 덮지 않습니다
let mapStopId = null;         // 노선도에 띄운 노선이 속한 정류장
let mapRouteId = null;        // 노선도에 띄운 노선
let pickedSeq = null;         // 노선도에서 눌러본 정류소
let pickerStopId = null;      // "즐겨 타는 버스 고르기" 시트가 지금 어느 정류장 걸 보여주는지
let editingSetId = null;      // 세트 이름·색 폼이 지금 어느 세트를 고치는 중인지 (없으면 새로 만들기)
// `정류장::노선` -> Set<차량키>. 명시적으로 찍어둔 차만 알람이 울립니다(여러 대 가능).
// 노선을 그냥 "보기"만 하는 것(watchedIds)과는 분리돼 있어서, 화면에 띄운다고
// 아무 차나 오면 다 울리지 않습니다. 같은 노선이 여러 정류장에 걸쳐 동시에 보일 수
// 있어서(예: 2번이 두 정류장 다 지남), 노선ID 하나만으로는 부족해 정류장까지 묶습니다.
let alarmTargets = {};
const tKey = (stopId, routeId) => `${stopId}::${routeId}`;
const armedSet = (stopId, routeId) => {
  const k = tKey(stopId, routeId);
  return alarmTargets[k] ?? (alarmTargets[k] = new Set());
};
const isArmed = (stopId, routeId, key) => (alarmTargets[tKey(stopId, routeId)]?.has(key)) ?? false;
let alarmActive = null;       // 지금 울리고 있는 알람 { stopId, routeId, veh, kind }
const routeCache = new Map(); // routeId -> 노선 정류소 목록

function loadPrefs() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('bus-prefs') || '{}'); } catch { /* 무시 */ }
  return {
    stopId: DEFAULT_STOP,
    activeStops: [DEFAULT_STOP],
    watch: { [DEFAULT_STOP]: [...DEFAULT_WATCH] },
    alarm: { [DEFAULT_STOP]: [...DEFAULT_WATCH] },
    stopSets: [], // { id, name, color, stopIds } — 방향별로 자주 보는 정류장 묶음
    alarmAppear: true,
    alarmPrep: true,
    prepMin: 10,
    alarmGo: true,
    goMin: 7,
    keepAwake: true,
    earphone: false,
    setOnOpen: true,   // 열자마자 정류장 세트 고르는 창을 띄울지 (세트가 하나라도 있을 때만)
    ...saved,
    prefsVersion: PREFS_VERSION,
  };
}

const savePrefs = () => localStorage.setItem('bus-prefs', JSON.stringify(prefs));

// 지금 동시에 보고 있는 정류장들. 삭제된 정류장이 남아 있으면 걸러내고,
// 그러다 하나도 안 남으면(정류장을 지운 경우 등) 첫 정류장으로 되돌립니다.
function activeStopIds() {
  const ids = prefs.activeStops.filter((id) => STOPS.some((s) => s.id === id));
  if (ids.length) return ids;
  const fallback = [STOPS[0]?.id ?? DEFAULT_STOP];
  prefs.activeStops = fallback;
  return fallback;
}
const activeStopObjs = () => activeStopIds().map(findStop);
// 이 정류장에서 "카드로 보여줄" 노선. 정류장에 38개가 오는 곳도 있어서 전부 띄우지 않고
// "즐겨 타는 버스 고르기" 화면에서 고른 것만 보여줍니다. 알람 여부와는 별개입니다.
// 아무것도 안 골랐으면(빈 배열) 그 정류장은 "아직 설정 안 함" 상태라, 폴링에서도
// 빠집니다 — 체크만 해두고 버스를 안 고른 정류장에는 API를 안 씁니다.
const watchedIds = (stopId) => prefs.watch[stopId] ?? [];
// 보여지는 카드 중 "체크해서 알람 받기로 한" 노선. 메인 카드의 체크박스가 이걸 켜고 끕니다.
const alarmedIds = (stopId) => prefs.alarm[stopId] ?? [];
const isRouteAlarmed = (route) => alarmedIds(route.stopId).includes(route.routeId)
  || (alarmTargets[tKey(route.stopId, route.routeId)]?.size > 0);
function setRouteAlarm(stopId, routeId, on) {
  const list = new Set(alarmedIds(stopId));
  if (on) list.add(routeId);
  else { list.delete(routeId); delete alarmTargets[tKey(stopId, routeId)]; } // 체크 끄면 정밀 선택도 같이 정리
  prefs.alarm[stopId] = [...list];
  savePrefs();
  render();
}
const prepMin = () => Number(prefs.prepMin) || 10;
const goMin = () => Number(prefs.goMin) || 7;

// ─────────────────────────────────────────── 호출 횟수 카운터

const quotaKey = () => 'bus-quota-' + new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD
function bumpQuota(by = 1) {
  const n = Number(localStorage.getItem(quotaKey()) || 0) + by;
  localStorage.setItem(quotaKey(), String(n));
  el.quotaUsed.textContent = n;
}
const renderQuota = () => { el.quotaUsed.textContent = Number(localStorage.getItem(quotaKey()) || 0); };

// ─────────────────────────────────────────── 소리 / 진동 / 화면유지

let audioCtx = null;
let toneTimer = null;
let vibeTimer = null;
let keepaliveAudio = null;

/** 사용자 제스처 안에서 호출해 오디오를 깨웁니다. iOS는 이게 없으면 소리가 안 납니다. */
function unlockAudio() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();

  if (!keepaliveAudio) {
    keepaliveAudio = new Audio(quietLoopUrl());
    keepaliveAudio.loop = true;
    keepaliveAudio.volume = 0.02;
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: '버스 기다리는 중', artist: '버스언제와?',
      });
    }
  }
}

/** 거의 안 들리는 1초 루프. 탭이 백그라운드로 가도 타이머가 죽지 않게 붙잡아 둡니다. */
function quietLoopUrl() {
  const sr = 8000, n = sr;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, n * 2, true);
  // 완전한 무음은 일부 브라우저가 재생을 건너뜁니다. 진폭 1의 파형을 넣습니다.
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.sin(i / 400), true);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

/**
 * 사각파(square)는 배음이 많아서 이어폰으로 들으면 유독 날카롭고 따갑게 들립니다.
 * 사인파(sine)로 바꾸고 저음통과 필터를 살짝 걸어, 음악 듣다가 갑자기 울려도
 * "삐-" 하는 경보음보다는 은은한 종소리에 가깝게 만듭니다.
 */
function beep(at, freq, dur, vol) {
  const osc = audioCtx.createOscillator();
  const filt = audioCtx.createBiquadFilter();
  const gain = audioCtx.createGain();
  osc.type = 'sine';
  osc.frequency.value = freq;
  filt.type = 'lowpass';
  filt.frequency.value = 2600; // 고음 배음을 깎아 더 부드럽게
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(vol, at + 0.035); // 어택도 조금 더 완만하게
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(filt).connect(gain).connect(audioCtx.destination);
  osc.start(at);
  osc.stop(at + dur + 0.05);
}

/** urgent=true 면 더 또렷하고 촘촘하게 (2차 "얼른 나가세요" 용). 그래도 사각파는 아닙니다. */
function startAlarmSound(urgent) {
  unlockAudio();
  if (!audioCtx) return;
  stopAlarmSound();

  // 기본 음량 자체를 낮춰서, 이어폰 모드를 깜빡 안 켜도 놀라지 않을 정도로 맞췄습니다.
  // 이어폰 모드는 그 위에 한 번 더 줄이는 용도입니다.
  const earMul = prefs.earphone ? 0.4 : 1;
  const vol = (urgent ? 0.3 : 0.16) * earMul;
  const gap = urgent ? 0.18 : 0.26;
  // 경보음보다 도어벨에 가까운 두 음(높은음→낮은음)으로, 급할 때만 음을 하나 더 올립니다.
  const notes = urgent ? [988, 784, 988] : [880, 659];
  const cycle = () => {
    const t = audioCtx.currentTime;
    notes.forEach((f, i) => beep(t + i * gap, f, 0.17, vol));
  };
  cycle();
  toneTimer = setInterval(cycle, urgent ? 1100 : 1700);

  if (navigator.vibrate) {
    const pattern = urgent ? [400, 140, 400, 140, 400, 600] : [300, 200, 300, 900];
    navigator.vibrate(pattern);
    vibeTimer = setInterval(() => navigator.vibrate(pattern), urgent ? 2200 : 2800);
  }
}

function stopAlarmSound() {
  clearInterval(toneTimer); toneTimer = null;
  clearInterval(vibeTimer); vibeTimer = null;
  if (navigator.vibrate) navigator.vibrate(0);
}

async function acquireWakeLock() {
  if (!prefs.keepAwake || !('wakeLock' in navigator)) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch { /* 배터리 절약 모드 등에서 거부될 수 있습니다. 치명적이지 않아요. */ }
}

function releaseWakeLock() {
  wakeLock?.release?.();
  wakeLock = null;
}

async function notify(title, body) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const opts = { body, tag: 'bus', renotify: true, requireInteraction: true, icon: '/icon-180.png' };
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (reg) reg.showNotification(title, opts);
    else new Notification(title, opts);
  } catch { /* 알림 실패가 소리까지 막지는 않도록 */ }
}

// ─────────────────────────────────────────── 데이터

/**
 * 내 서비스키. 브라우저에만 저장하고, 요청할 때 헤더로만 보냅니다.
 * 쿼리스트링에 실으면 접속 로그에 그대로 남아서요.
 */
const myKey = () => (localStorage.getItem('bus-service-key') || '').trim();

function setMyKey(k) {
  const v = (k || '').trim();
  if (v) localStorage.setItem('bus-service-key', v);
  else localStorage.removeItem('bus-service-key');
}

const keyHeaders = () => (myKey() ? { 'x-service-key': myKey() } : {});

/**
 * 주소에 #k=... 로 실려 온 키를 받아 저장합니다.
 *
 * 아이폰은 Safari 와 홈 화면 앱의 저장소가 분리돼 있어서, Safari 에서 넣은 키가
 * 설치한 앱으로 안 넘어갑니다. 그래서 키를 담은 링크로 한 번 옮길 수 있게 합니다.
 * 저장한 뒤에는 주소에서 지워서 화면·기록에 남지 않게 합니다.
 */
function importKeyFromUrl() {
  const m = /[#&?]k=([^&]+)/.exec(location.hash + location.search);
  if (!m) return false;
  try { setMyKey(decodeURIComponent(m[1])); } catch { return false; }
  history.replaceState(null, '', location.pathname);
  return true;
}

// 내 키가 없으면 공용 경로를 쓰는 셈이라 하루 횟수를 제한합니다.
// 넉넉히 잡아 한 번쯤 써보기엔 충분하고, 계속 쓰려면 키를 받게 됩니다.
const FREE_DAILY = 120;
const freeKey = () => 'bus-free-' + new Date().toLocaleDateString('sv-SE');
const freeUsed = () => Number(localStorage.getItem(freeKey()) || 0);
const freeLeft = () => Math.max(0, FREE_DAILY - freeUsed());

async function fetchStop(stopId) {
  if (!myKey()) {
    if (freeLeft() <= 0) {
      const err = new Error(`키 없이 쓸 수 있는 하루 ${FREE_DAILY}회를 다 썼어요. 위에 내 API 키를 넣어주세요.`);
      err.quota = true;
      throw err;
    }
    localStorage.setItem(freeKey(), String(freeUsed() + 1));
  }
  // 위치는 노선마다 따로 부르니, 지켜보는 노선만 알려줍니다.
  // 안 그러면 노선 38개짜리 정류장에서 한 번에 38건이 나갑니다.
  const watch = (prefs.watch[stopId] ?? []).join(',');
  const res = await fetch(
    `/api/arrivals?stationId=${encodeURIComponent(stopId)}${watch ? `&routes=${watch}` : ''}`,
    { cache: 'no-store', headers: keyHeaders() },
  );
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  // 서버가 실제로 공공데이터포털을 부른 횟수만 셉니다(도착 1 + 노선별 위치 N).
  if (json.upstream) bumpQuota(json.upstream);
  return json;
}

const vehKey = (a) => a.vehId || a.plateNo || 'x';
// 같은 물리적 버스가 두 정류장에 동시에 잡힐 수 있습니다(예: 옆 정류장 두 곳을
// 같이 보는 경우). 차량키만으로 "놓쳤어요/이미 울림"을 기억하면 한쪽 정류장에서
// 건너뛴 차가 다른 정류장에서도 같이 사라져 버립니다. 정류장까지 묶어서 구분합니다.
const stopVehKey = (route, a) => `${route.stopId}:${vehKey(a)}`;

/** 0정거장은 "우리 정류장에 있다"는 뜻입니다. "0정거장 전"이라고 쓰면 이상해요. */
const stopsLabel = (stops) => (
  stops == null ? '운행 중' : stops === 0 ? '지금 정류장' : `${stops}정거장 전`
);

// ── 남은 시간 정밀 표시 ─────────────────────────────
//
// GBIS 는 분(반올림)과 함께 초(predictTimeSec)도 줍니다. 분만 쓰면 최대 30초가 날아가고,
// 갱신 사이 15초 동안 숫자가 얼어붙습니다. 초를 받아서 매초 직접 깎아 보여줍니다.

let lastFetchAt = 0;  // 가장 최근에 성공한 응답을 받은 시각 (화면 "업데이트" 표시용)

/**
 * 응답 시점 이후 흐른 시간을 뺀, 지금 이 순간의 남은 초.
 *
 * 기준 시각은 그 차가 속한 노선을 받아온 시각(bus.at = route.fetchedAt)입니다.
 * 정류장이 여러 곳이면 정류장마다 받은 시각이 다른데(방금 체크한 한 곳만 조회하거나,
 * 한 곳이 실패하는 경우), 하나뿐인 전역 시각을 쓰면 다른 정류장 숫자가 그만큼 뛰어오릅니다.
 */
function liveSec(bus) {
  if (bus?.sec == null) return null;
  return Math.max(0, bus.sec - Math.round((Date.now() - (bus.at ?? lastFetchAt)) / 1000));
}

function fmtRemain(sec) {
  if (sec == null) return null;
  // 서버가 주는 예상 시간은 위치가 갱신될 때만 정확해서 오차가 ±1분쯤 됩니다. 초 단위로
  // 보여주면 정확해 보여서 오히려 믿고 늦게 나가게 됩니다. 가까울수록 뭉뚱그려 보여줍니다.
  if (sec <= 30) return '곧 도착';
  if (sec <= 90) return '1분 이내';
  if (sec < 180) return `약 ${Math.round(sec / 60)}분`;
  return `${Math.round(sec / 60)}분`;
}

/** 1km 미만은 미터로. 뛰어갈지 말지 판단하는 데 쓰입니다. */
function fmtMeters(m) {
  if (m == null) return null;
  if (m < 1000) return `${Math.round(m / 10) * 10}m`;
  return `${(m / 1000).toFixed(1)}km`;
}

// 매초 숫자만 다시 칠하려고 등록해 둡니다. 통째로 다시 그리면 마커 이동 애니메이션이 끊깁니다.
let liveNodes = [];

function regLive(node, bus) {
  liveNodes = liveNodes.filter((x) => x.node !== node); // 같은 칸 중복 등록 방지
  liveNodes.push({ node, bus });
  return node;
}

function tickLive() {
  // 다시 그려지며 떨어져 나간 칸은 버립니다.
  liveNodes = liveNodes.filter(({ node }) => node.isConnected);
  for (const { node, bus } of liveNodes) {
    const s = liveSec(bus);
    if (s != null) node.textContent = fmtRemain(s);
  }
}

/** 도착 정보 한 줄이 가리키는 차의, 위치 정보 쪽 항목. 차량ID·번호판이 같으면 같은 차입니다. */
const approachOf = (route, a) => (route.approaching ?? [])
  .find((b) => (a.vehId && b.vehId === a.vehId) || (a.plateNo && b.plateNo === a.plateNo)) ?? null;

/** "○○ 정류장 출발 · 9522 · 저상" 처럼, 지금 오는 차에 대해 알 수 있는 걸 한 줄로. */
function busDetail(a, here) {
  const STATE = { 0: '통과', 1: '도착', 2: '출발' };   // GBIS stateCd: 교차로통과/정류소도착/정류소출발
  const where = a.atStation
    ? `📍 ${a.atStation}${STATE[a.stateCd] ? ` ${STATE[a.stateCd]}` : ''}`
    : null;
  const plate = (a.plateNo ?? here?.plateNo)?.replace(/\D/g, '').slice(-4);
  const crowded = { 2: '보통', 3: '혼잡', 4: '매우 혼잡' }[here?.crowded];   // 1(여유)은 값이 없을 때도 와서 뺍니다
  return [
    where,
    plate ? `차량 ${plate}` : null,
    a.lowPlate ? '저상' : null,
    crowded ? `혼잡도 ${crowded}` : null,
    a.isLast ? '막차' : null,
  ].filter(Boolean).join(' · ');
}

// 빈자리 수는 좌석버스(직행좌석/좌석/광역급행)에서만 의미가 있습니다.
// 일반·마을버스는 항상 0으로 내려와서 오해를 부릅니다.
const hasSeatInfo = (route) => [11, 12, 14].includes(route.routeTypeCd);

/** 화면·알람에 쓸 대표 차량. "놓쳤어" 로 건너뛴 차는 제외합니다. */
const nextArrival = (route) => route.arrivals.find((a) => !skippedVeh.has(stopVehKey(route, a))) ?? null;

// ─────────────────────────────────────────── 알람 판정

/**
 * 카드를 화면에 띄우는 것(watchedIds, "즐겨 타는 버스 고르기")과
 * 그 카드에 알람을 걸지(alarmedIds, 메인 카드 체크박스)는 별개입니다.
 * 고른 버스는 항상 카드로 보이고, 체크한 것만 알람이 웁니다.
 */
/**
 * 알람은 두 갈래입니다.
 *
 *  · 노선 체크(alarmedIds) — "이 노선, 가장 빨리 오는 차로" 라는 기본 알고리즘.
 *    메인 카드의 체크박스로 켜고 끕니다. 여러 세션에 걸쳐 그대로 남아요.
 *  · 정밀 선택(alarmTargets) — 노선도에서 특정 차를 콕 찍은 것. 이게 있는 노선은
 *    기본 알고리즘 대신 찍어둔 그 차(들)만 봅니다.
 */
function checkAlarms(routes) {
  if (!watching) return;
  const seedOnly = baselinePending;
  baselinePending = false;

  const evalBus = (route, a, key) => {
    const appearKey = `appear:${route.stopId}:${route.routeId}:${key}`;
    const prepKey = `prep:${route.stopId}:${route.routeId}:${key}`;
    const goKey = `go:${route.stopId}:${route.routeId}:${key}`;

    // 감시를 막 시작했는데 이미 정보가 떠 있는 차는 "뜬 순간" 알람 대상이 아닙니다.
    if (seedOnly) firedKeys.add(appearKey);

    // 분은 반올림된 값이라 30초까지 어긋납니다. 초가 있으면 초로 재요.
    const secLeft = a.predictSec ?? a.predictMin * 60;

    // 급한 순서대로 딱 하나만 울립니다.
    if (prefs.alarmGo && secLeft <= goMin() * 60 && !firedKeys.has(goKey)) {
      firedKeys.add(goKey); firedKeys.add(prepKey); firedKeys.add(appearKey);
      fire(route, a, 'go');
    } else if (prefs.alarmPrep && secLeft <= prepMin() * 60 && !firedKeys.has(prepKey)) {
      firedKeys.add(prepKey); firedKeys.add(appearKey);
      fire(route, a, 'prep');
    } else if (prefs.alarmAppear && !firedKeys.has(appearKey)) {
      firedKeys.add(appearKey);
      fire(route, a, 'appear');
    }
  };

  for (const route of routes) {
    const precise = alarmTargets[tKey(route.stopId, route.routeId)];

    if (precise && precise.size) {
      // 정밀 선택이 있으면 그 차(들)만 봅니다 — 기본 알고리즘은 이 노선에서 쉽니다.
      for (const key of [...precise]) {
        const a = route.arrivals.find((x) => vehKey(x) === key);
        if (!a) {
          if (!(route.approaching ?? []).some((b) => (b.vehId || b.plateNo) === key)) precise.delete(key);
          continue;
        }
        evalBus(route, a, key);
      }
      continue;
    }

    if (!alarmedIds(route.stopId).includes(route.routeId)) continue; // 체크 안 한 노선은 조용히 넘어갑니다
    const a = nextArrival(route);
    if (a) evalBus(route, a, vehKey(a));
  }
}

const KIND = {
  appear: { kicker: '버스 떴어요', urgent: false },
  prep: { kicker: '슬슬 준비하세요', urgent: false },
  go: { kicker: '얼른 나가세요!', urgent: true },
};

function fire(route, arrival, kind) {
  hitRouteIds.add(tKey(route.stopId, route.routeId));
  const { kicker, urgent } = KIND[kind];

  alarmActive = { stopId: route.stopId, routeId: route.routeId, veh: vehKey(arrival), kind };

  // 울릴 때가 버스 위치를 제일 봐야 할 때라, 노선도를 띄우고 그 위에 배너로 얹습니다.
  openRouteMap(route.stopId, route.routeId);
  document.body.classList.add('alarming');
  el.alarm.hidden = false;
  el.alarm.classList.toggle('urgent', urgent);
  el.alarm.classList.remove('silenced'); // 새 알람은 다시 울려야 합니다
  renderAlarm();

  startAlarmSound(urgent);
  notify(`${kicker} — ${route.routeName}번`, el.alarmSub.textContent);
  render();
}

/** 알람 배너의 숫자를 최신값으로 갱신합니다. 울리는 동안 계속 따라갑니다. */
function renderAlarm() {
  if (!alarmActive || el.alarm.hidden) return;
  const route = lastRoutes.find((r) => r.stopId === alarmActive.stopId && r.routeId === alarmActive.routeId);
  if (!route) return;

  const a = route.arrivals.find((x) => vehKey(x) === alarmActive.veh)
    ?? (route.approaching ?? []).find((b) => (b.vehId || b.plateNo) === alarmActive.veh)
    ?? nextArrival(route);

  // 정류장을 여러 곳 보고 있으면 알람이 어느 정류장 얘기인지 밝혀야 헷갈리지 않습니다.
  const stopTag = activeStopIds().length > 1
    ? ` (${stopLabel(route.stopId)})` : '';
  el.alarmKicker.textContent = KIND[alarmActive.kind].kicker + stopTag
    + (el.alarm.classList.contains('silenced') ? ' · 소리 껐어요' : '');
  el.alarmTitle.textContent = `${route.routeName}번`;
  const sec = a?.predictSec ?? (a?.predictMin != null ? a.predictMin * 60 : null);
  if (sec != null) {
    const live = { sec, at: route.fetchedAt };
    el.alarmBig.textContent = fmtRemain(liveSec(live));
    regLive(el.alarmBig, live);
  } else {
    el.alarmBig.textContent = a?.stopsAway != null ? `${a.stopsAway}정거장` : '—';
  }

  const meters = (route.approaching ?? [])
    .find((b) => (b.vehId || b.plateNo) === alarmActive.veh)?.metersToUs;

  el.alarmSub.textContent = [
    a?.stopsAway != null ? stopsLabel(a.stopsAway) : null,
    fmtMeters(meters),
    hasSeatInfo(route) && a?.remainSeat != null && a.remainSeat >= 0
      ? (a.remainSeat > 0 ? `빈자리 ${a.remainSeat}석` : '자리 없음') : null,
    route.destName ? cleanDest(route.destName) + ' 행' : null,
  ].filter(Boolean).join(' · ');
}

/** "알겠어요" — 그 버스를 타러 나가는 경우. 감시를 끝냅니다. */
function dismissAlarm() {
  hideAlarmBanner();
  closeAllSheets();
  stopWatch('버스 잘 타세요. 다시 필요하면 눌러주세요.');
}

function hideAlarmBanner() {
  stopAlarmSound();
  alarmActive = null;
  el.alarm.hidden = true;
  document.body.classList.remove('alarming');
}

/**
 * 열려 있는 오버레이를 한 번에 다 닫습니다(홈으로 돌아가기, 알람 끄기 등).
 * 몇 겹 열려 있었는지는 세어둔 값 대신 "지금 실제로 열려 있는 개수"로 구합니다 —
 * 카운터를 따로 들고 있으면 빠른 연속 조작에 실제 히스토리와 어긋나기 쉽습니다.
 */
function closeAllSheets() {
  const openCount = [el.mapView, el.nextView, el.busPicker, el.stopFinder, el.setPicker]
    .filter((s) => !s.hidden).length;
  el.mapView.hidden = true;
  el.nextView.hidden = true;
  el.busPicker.hidden = true;
  el.stopFinder.hidden = true;
  el.setPicker.hidden = true;
  closeSetForm();
  mapRouteId = null;
  endLaunchPicker();
  if (openCount > 0) history.go(-openCount);
}

// ─────────────────────────────────────────── "버스놓쳤어"

/** 지금 오고 있는 차를 건너뛰고 다음 차 기준으로 알람을 다시 겁니다. */
function skipCurrentBuses() {
  let skipped = 0;

  for (const route of lastRoutes) {
    if (!alarmedIds(route.stopId).includes(route.routeId)) continue;
    const a = nextArrival(route);
    if (!a) continue;

    skippedVeh.add(stopVehKey(route, a));
    skipped++;

    // 준비/출발 알람은 차량별 키라서 다음 차에 자동으로 다시 울립니다.
    // "뜬 순간" 알람만 손봅니다.
    const appearKey = `appear:${route.stopId}:${route.routeId}`;
    if (nextArrival(route)) {
      // 다음 차가 이미 화면에 보이면 "떴어요" 는 울릴 이유가 없습니다.
      firedKeys.add(appearKey);
    } else {
      // 다음 차 정보가 아직 없으면, 뜨는 순간 알려줘야죠.
      firedKeys.delete(appearKey);
    }
  }

  hitRouteIds = new Set();
  return skipped;
}

/** "버스놓쳤어" — 지금 차를 건너뛰고, 갈아탈 수 있는 모든 노선을 전체화면으로 보여줍니다. */
async function onMissed() {
  unlockAudio();
  hideAlarmBanner();

  if (!watching) await startWatch({ silent: true });
  skipCurrentBuses();

  if (el.nextView.hidden) pushSheet();
  el.nextView.hidden = false;
  renderNextView();     // 이전 데이터로 먼저 그리고
  await poll();         // 최신값으로 갱신
  setStatus('놓친 차는 건너뛰고 다음 차를 지켜보는 중이에요.', 6);
}

/** 다음 차 전체화면. 지금 보고 있는 정류장들을 한꺼번에 모아서 뭘 탈지 바로 고르게 합니다. */
async function renderNextView() {
  if (el.nextView.hidden) return;

  const stops = activeStopObjs();
  // 정류장마다 도보 시간이 다를 수 있어서, 한 곳만 볼 때는 원래처럼 자세히,
  // 여러 곳이면 목록에 걸어서 몇 분인지를 각 줄에서 따로 보여줍니다.
  el.nextStopName.textContent = stops.length === 1
    ? `${stops[0].name} (${stops[0].mobileNo ?? '-'}) · ${stops[0].dir} · 걸어서 ${DEFAULT_WALK_MIN}분`
    : `${stops.map(stopName).slice(0, 2).join(' · ')}`
      + `${stops.length > 2 ? ` 외 ${stops.length - 2}곳` : ''} · 정류장마다 도보 시간이 달라요`;

  // 탈 수 있는 차만: 감시 중인 노선 우선, 도착정보 있는 것 우선
  const rows = lastRoutes
    .map((r) => ({ route: r, arr: nextArrival(r), walk: DEFAULT_WALK_MIN }))
    .sort((a, b) => {
      const wa = alarmedIds(a.route.stopId).includes(a.route.routeId) ? 0 : 1;
      const wb = alarmedIds(b.route.stopId).includes(b.route.routeId) ? 0 : 1;
      if (wa !== wb) return wa - wb;
      if (!a.arr && !b.arr) return 0;
      if (!a.arr) return 1;
      if (!b.arr) return -1;
      return a.arr.predictMin - b.arr.predictMin;
    });

  // 실제로 걸어가서 탈 수 있는 것 중 가장 빠른 차를 추천으로 표시
  const best = rows.find((r) => r.arr && r.arr.predictMin >= r.walk);
  const bestKey = best && tKey(best.route.stopId, best.route.routeId);

  el.nextList.replaceChildren();

  for (const { route, arr, walk } of rows) {
    const li = document.createElement('li');
    const isBest = tKey(route.stopId, route.routeId) === bestKey;
    const isWatched = alarmedIds(route.stopId).includes(route.routeId);
    li.className = 'next-item' + (isBest ? ' best' : '') + (isWatched ? '' : ' dim');

    const badge = document.createElement('span');
    badge.className = `route-badge t${route.routeTypeCd ?? 13}`;
    badge.textContent = route.routeName;

    const body = document.createElement('div');
    body.className = 'next-body';
    const name = document.createElement('div');
    name.className = 'next-name';
    // 정류장을 여러 곳 보고 있으면 이름 옆에 어느 정류장인지 같이 답니다.
    const stopTag = stops.length > 1 ? ` · ${stopLabel(route.stopId)}` : '';
    name.textContent = (ROUTE_NOTE[route.routeId] ?? `${cleanDest(route.destName)} 행`) + stopTag;
    const sub = document.createElement('div');
    sub.className = 'next-sub';
    sub.textContent = [
      arr && arr.stopsAway !== null ? `${arr.stopsAway}정거장 전` : null,
      hasSeatInfo(route) && arr && arr.remainSeat !== null && arr.remainSeat >= 0
        ? (arr.remainSeat > 0 ? `빈자리 ${arr.remainSeat}석` : '자리 없음') : null,
      isBest ? '지금 나가면 탈 수 있어요' : null,
      arr && arr.predictMin < walk ? `걸어가면 ${walk}분 — 못 탑니다` : null,
    ].filter(Boolean).join(' · ') || `${route.firstTime ?? ''}~${route.lastTime ?? ''}`;
    body.append(name, sub);

    const time = document.createElement('div');
    time.className = 'next-time';
    const n = document.createElement('div');
    const w = document.createElement('div');
    w.className = 'w';
    if (arr) {
      n.className = 'n' + (isBest ? ' best' : '');
      n.textContent = `${arr.predictMin}분`;
      w.textContent = arr.predictMin >= walk ? `여유 ${arr.predictMin - walk}분` : '';
    } else {
      const near = route.approaching?.[0];
      n.className = 'n none';
      if (route.flag === 'STOP') n.textContent = '운행종료';
      else if (near) { n.textContent = `${near.stopsAway}정거장 전`; w.textContent = '예정시간 미정'; }
      else n.textContent = '정보 없음';
    }
    time.append(n, w);

    li.append(badge, body, time);
    el.nextList.append(li);
  }
}

// ─────────────────────────────────────────── 폴링

/**
 * `stopIds` 를 안 주면 "설정 끝난" 정류장(버스를 하나라도 고른 정류장)만 돕니다.
 * 체크만 해두고 아직 버스를 안 고른 정류장은 반복 조회에서 빠집니다 — 정류장을
 * 여러 개 체크해도 실제로 고른 버스만큼만 API를 씁니다.
 *
 * `stopIds` 를 주면(예: 방금 체크한 정류장 하나) 그 정류장만 예외적으로 한 번
 * 불러옵니다. "즐겨 타는 버스 고르기" 를 처음 열 때 목록을 채우는 용도입니다 —
 * 그 뒤로는 노선을 실제로 고르기 전까진 이 정류장이 다시 자동으로 불리지 않습니다.
 */
async function poll(opts = {}) {
  const targets = opts.stopIds ?? activeStopIds().filter((id) => watchedIds(id).length > 0);

  // 이미 조회 중이면 끝난 뒤 한 번 더 돕니다. 그냥 버리면 정류장을 막 바꿨을 때
  // "불러오는 중…" 에서 멈춰버립니다(감시 중이 아니면 재시도도 안 되니까요).
  // 어느 정류장을 불러달라고 했는지도 같이 기억해야 합니다 — 안 그러면 "버스 고르기"를
  // 연 정류장(아직 설정 전이라 기본 대상이 아닌 곳)이 끝내 조회되지 않습니다.
  if (inFlight) {
    pollQueued = true;
    for (const id of opts.stopIds ?? []) queuedStopIds.add(id);
    return;
  }
  if (!targets.length) {
    // 부를 정류장이 없어도 감시 중이면 타이머는 이어가야 합니다. 여기서 끊기면 나중에
    // 버스를 다시 고르고 알람을 걸어도 아무도 다시 조회하지 않습니다.
    render();
    schedule();
    return;
  }
  inFlight = true;
  try {
    const results = await Promise.allSettled(
      targets.map((id) => fetchStop(id).then((data) => ({ id, data }))),
    );

    // 문제가 있으면 반드시 화면에 띄웁니다.
    //
    // 예전엔 폴백 사실을 console.warn 으로만 남겼습니다. 그래서 키를 넣어둔 채로
    // 공식 API 가 실패해도 화면은 멀쩡해 보였고, 위치·차량번호·빈자리가 통째로
    // 빠진 간이 데이터를 며칠씩 쓰고 있었습니다. 조용한 폴백은 고장보다 나쁩니다.
    //
    // 정류장이 여러 개면 하나가 실패해도 나머지는 살립니다 — 노선 하나의 오류를
    // 페이지 전체 경고로 승격시켰다가 "다 고장난 것처럼" 보인 적이 있었습니다.
    const problems = [];
    let anyKeyless = false;
    const freshByStop = new Map();

    results.forEach((r, i) => {
      const id = targets[i];
      const sName = stopLabel(id);
      if (r.status === 'rejected') {
        const msg = r.reason?.quota ? r.reason.message : r.reason?.message ?? String(r.reason);
        problems.push(`${sName}: ${msg}`);
        stopErrors.set(id, msg);
        if (r.reason?.quota) { stopWatch(''); el.onboardKey.focus(); }
        return;
      }
      const { data } = r.value;
      anyKeyless = anyKeyless || data.keyless;
      loadedStops.add(id);
      stopErrors.delete(id);
      const fetchedAt = Date.now();   // 매초 남은 시간을 깎는 기준 — 정류장마다 받은 시각이 다릅니다
      freshByStop.set(id, sortRoutes(data.routes).map((route) => ({ ...route, stopId: id, fetchedAt })));

      if (!data.keyless && data.source === 'gbis') {
        problems.push(
          `${sName}: ⚠️ 내 키로 공식 API를 못 불러서 간이 정보로 보는 중이에요. `
          + '버스 위치·차량번호·빈자리가 빠집니다.'
          + (data.warning ? ` (${data.warning})` : ''),
        );
      }
      if (data.locationError) {
        const q = /LIMITED_NUMBER_OF_SERVICE_REQUESTS|한도/i.test(data.locationError);
        const who = (data.locationErrorRoutes ?? []).slice(0, 4).join('·');
        const more = (data.locationErrorRoutes ?? []).length > 4 ? ' 외' : '';
        problems.push(q
          ? `${sName}: 버스 위치 조회가 오늘 한도를 넘었어요. 도착시간은 계속 나옵니다.`
          : `${sName}: ${who ? `${who}${more} 노선의 ` : ''}버스 위치를 못 가져왔어요 — ${data.locationError}`);
      }
    });

    // 새로 받은 정류장 것만 갈아끼우고, 이번에 안 부른(=이미 설정된) 정류장의
    // 기존 데이터는 그대로 둡니다.
    lastRoutes = [
      ...lastRoutes.filter((r) => !freshByStop.has(r.stopId)),
      ...[...freshByStop.values()].flat(),
    ];

    el.error.textContent = problems.join('\n');
    el.error.hidden = !problems.length;
    // "업데이트" 시각은 실제로 새 데이터를 받았을 때만 바꿉니다. 전부 실패했는데 방금
    // 갱신된 것처럼 보이면 낡은 숫자를 믿게 됩니다.
    if (freshByStop.size) {
      lastFetchAt = Date.now();
      el.updated.textContent = new Date().toLocaleTimeString('ko-KR', {
        hour: '2-digit', minute: '2-digit', second: '2-digit',
      });
      renderKeyState(anyKeyless);
    }
    checkAlarms(lastRoutes);
    render();
    renderNextView();
    drawRouteMap();
    renderAlarm();   // 울리는 동안 남은 시간이 계속 따라갑니다
    renderBusPicker();
  } catch (err) {
    // 위는 정류장별로 개별 처리하니 여기까지 올라오는 건 예상 못 한 오류입니다.
    // 그래도 삼키면 inFlight 가 안 풀려 앱이 멈추니 화면에 띄우고 넘어갑니다.
    el.error.textContent = `예상 못 한 오류: ${err.message}`;
    el.error.hidden = false;
  } finally {
    inFlight = false;
    schedule();   // 감시 중이 아니어도 화면을 보고 있으면 자동으로 이어서 갱신합니다
    if (pollQueued) {
      // 기본 대상(설정 끝난 정류장)에, 기다리던 동안 콕 집어 요청된 정류장을 합쳐서 돕니다.
      const extra = [...queuedStopIds];
      pollQueued = false;
      queuedStopIds.clear();
      const live = activeStopIds();
      poll({ stopIds: [...new Set([...live.filter((id) => watchedIds(id).length > 0), ...extra.filter((id) => live.includes(id))])] });
    }
  }
}

/**
 * 알람을 걸어둔 차 중 곧(1차 알람 기준 분 이내) 올 게 있는지.
 * 화면이 꺼져 있어도 그건 놓치면 안 되니 그때만 더 자주 봅니다.
 */
function hasUrgentAlarm() {
  for (const [key, keys] of Object.entries(alarmTargets)) {
    if (!keys?.size) continue;
    const sep = key.indexOf('::');
    const stopId = key.slice(0, sep), routeId = key.slice(sep + 2);
    const route = lastRoutes.find((r) => r.stopId === stopId && r.routeId === routeId);
    if (!route) continue;
    for (const vk of keys) {
      const a = route.arrivals.find((x) => vehKey(x) === vk);
      if (a?.predictMin != null && a.predictMin <= prepMin()) return true;
    }
  }
  return false;
}

function schedule() {
  clearTimeout(pollTimer);
  const visible = document.visibilityState === 'visible';

  // 알람을 안 켜둔 채 화면도 안 보고 있으면 부를 이유가 없습니다. 다시 열면
  // visibilitychange 가 곧바로 한 번 갱신하고 이 타이머를 이어갑니다.
  if (!watching && !visible) { nextPollAt = 0; return; }

  // 버스를 고르거나 정류장을 편집하는 동안은 조회를 멈춥니다. 볼 화면도 아니고
  // 호출만 나갑니다. 닫으면 다시 시작해요.
  if (!el.busPicker.hidden || !el.stopFinder.hidden || !el.setPicker.hidden) { nextPollAt = Date.now() + 3000; pollTimer = setTimeout(schedule, 3000); return; }

  const sec = nextPollSec(visible);
  nextPollAt = Date.now() + sec * 1000;
  pollTimer = setTimeout(poll, sec * 1000);
}

/**
 * 골라둔 버스 중 가장 빨리 오는 차의 남은 초. 없으면 null.
 * 갱신 주기를 정하는 데만 씁니다.
 */
function soonestSec() {
  let best = null;
  for (const route of lastRoutes) {
    if (!watchedIds(route.stopId).includes(route.routeId)) continue;
    const a = nextArrival(route);
    if (!a) continue;
    const s = liveSec({ sec: a.predictSec ?? (a.predictMin != null ? a.predictMin * 60 : null), at: route.fetchedAt });
    if (s != null && (best == null || s < best)) best = s;
  }
  return best;
}

/**
 * 다음 조회까지 몇 초 기다릴지.
 *
 * 알람을 안 걸어도 화면을 보고 있는 동안은 저절로 갱신돼야 합니다(예전엔 감시를 시작하거나
 * 새로고침 버튼을 눌러야만 갱신돼서, 화면의 숫자가 몇 분씩 낡은 채로 흘러갔습니다).
 * 대신 호출 한도를 아끼려고 버스가 멀면 느슨하게, 가까워질수록 촘촘하게 봅니다.
 *  · 3분 안: 10초 / 10분 안: 20초 / 그보다 멀거나 정보 없음: 30초
 * 예전엔 4~5초까지 내려가 하루 한도를 30분 만에 다 썼습니다 — 10초가 바닥입니다.
 */
function nextPollSec(visible) {
  // 화면이 꺼져 있을 땐(알람 감시 중일 때만 여기 옵니다) 60초, 임박한 알람이 있으면 30초
  if (!visible) return hasUrgentAlarm() ? 30 : 60;

  const soon = soonestSec();
  let sec = soon == null ? 30 : soon <= 180 ? 10 : soon <= 600 ? 20 : 30;
  if (watching) sec = Math.min(sec, 15);         // 알람을 걸어둔 동안은 예전처럼 촘촘하게
  else if (!myKey()) sec = Math.max(sec, 40);    // 키 없이 쓰는 하루 120회를 금방 안 쓰게
  return sec;
}

/** 빨리 오는 차 순서로 세웁니다. 도착시간이 없는 차는 정거장 수로 어림합니다(실측 1.5분/정거장). */
function sortRoutes(routes) {
  const eta = (r) => {
    const a = r.arrivals[0];
    if (a?.predictMin != null) return a.predictMin;
    const near = r.approaching?.[0];
    if (near) return near.stopsAway * 1.5;
    return Infinity; // 운행 종료·정보 없음은 맨 뒤
  };
  return [...routes].sort((a, b) => eta(a) - eta(b)
    || String(a.routeName).localeCompare(String(b.routeName), 'ko'));
}

// ─────────────────────────────────────────── 감시 시작/종료

/** 지금 보고 있는 정류장들 전체에서, 카드로 고른 노선이 하나라도 있는지 개수. */
const totalWatched = () => activeStopIds().reduce((n, id) => n + watchedIds(id).length, 0);

/** 알람을 걸어둔 차가 하나라도 있는지. 이게 있어야 "버스언제와?" 를 누르는 의미가 있습니다. */
// 체크해둔 노선(기본 알고리즘) + 노선도에서 콕 찍은 차(정밀 선택) 둘 다, 보고 있는 정류장 전체에서 셉니다.
const hasArmedTargets = () => activeStopIds().some((id) => alarmedIds(id).length > 0)
  || Object.values(alarmTargets).some((s) => s?.size);
const countArmed = () => activeStopIds().reduce((n, id) => n + alarmedIds(id).length, 0)
  + Object.values(alarmTargets).reduce((n, s) => n + (s?.size ?? 0), 0);

/**
 * 하단 버튼이 지금 눌러서 뭔가 되는 상태인지 눈으로 보이게 합니다.
 * 고른 게 없으면 회색 대신 "버튼을 누르면 고르는 화면으로" 안내하고,
 * 있으면 몇 개 감시하는지 숫자로 드러납니다.
 */
function refreshWatchButton() {
  if (watching) {
    el.watchBtn.disabled = false;
    el.watchBtn.textContent = '그만 볼래';
    el.watchBtn.classList.add('on');
    return;
  }
  const n = countArmed();
  el.watchBtn.classList.remove('on');
  el.watchBtn.disabled = false; // 눌러도 되는 상태를 문구로 안내하니 항상 눌립니다
  // 버스를 이미 골라둔 사람에게 "버스 고르기"는 틀린 안내입니다. 지금 부족한 게
  // 카드인지 체크인지에 따라 다음에 할 일을 그대로 적어줍니다.
  el.watchBtn.textContent = n > 0 ? `버스언제와? (${n}개 감시 시작)`
    : totalWatched() ? '알람 켤 버스를 체크하세요'
    : '버스언제와? (버스 고르기)';
}

async function startWatch({ silent = false } = {}) {
  if (!hasArmedTargets()) {
    if (!totalWatched()) {
      openBusPicker(activeStopIds()[0]); // 고른 버스가 아예 없으면 죽은 버튼 대신 바로 고르는 화면으로 안내합니다
    } else {
      setStatus('알람받을 노선을 카드에서 체크해주세요.', 5);
    }
    return;
  }

  unlockAudio();                 // 반드시 클릭 핸들러 안에서
  keepaliveAudio?.play().catch(() => {});

  if ('Notification' in window && Notification.permission === 'default') {
    try { await Notification.requestPermission(); } catch { /* 무시 */ }
  }

  watching = true;
  firedKeys = new Set();
  hitRouteIds = new Set();
  skippedVeh = new Set();
  baselinePending = true;
  acquireWakeLock(); // 버튼 모양은 곧이어 render() -> refreshWatchButton() 이 맞춥니다
  render();
  if (!silent) await poll();
  startTicker();
}

function stopWatch(message) {
  watching = false;
  alarmTargets = {}; // 감시가 끝나면 찍어둔 차도 같이 풀립니다
  schedule();        // 감시는 끝나도 화면을 보고 있는 동안은 자동 갱신(느슨한 주기)으로 이어집니다
  // tickTimer 는 끄지 않습니다 — 새로고침 잠금 카운트다운이 계속 돌아야 합니다.
  stopAlarmSound();
  keepaliveAudio?.pause();
  releaseWakeLock();
  // 버튼 모양은 render() -> refreshWatchButton() 이 알아서 맞춥니다(알람 다 풀렸으니 비활성화).
  // 설정에서 기준 분을 바꿔도 문구가 따라가게 실제 값을 씁니다.
  setStatus(message ?? `선택한 버스가 오면 ${prepMin()}분 전·${goMin()}분 전에 알람을 보냅니다.`);
  render();
}

// 감시 중이 아니어도 새로고침 잠금 표시는 계속 돌아야 해서 타이머는 항상 켜둡니다.
function startTicker() {
  clearInterval(tickTimer);
  tickTimer = setInterval(() => {
    paintRefresh();
    tickLive();   // 갱신 사이에도 남은 시간이 매초 줄어듭니다
    if (!watching) return;
    if (Date.now() < stickyUntil) return; // 안내 문구를 잠깐 붙잡아 둡니다
    const left = Math.max(0, Math.round((nextPollAt - Date.now()) / 1000));
    const names = activeStopIds()
      .flatMap((stopId) => alarmedIds(stopId)
        .map((routeId) => lastRoutes.find((r) => r.stopId === stopId && r.routeId === routeId)?.routeName))
      .filter(Boolean);
    setStatus(`${names.join(' · ') || '선택한 노선'} 지켜보는 중 · ${left}초 뒤 갱신`);
  }, 1000);
}

// ─────────────────────────────────────────── 수동 새로고침
//
// 평소에는 자동으로 안 부릅니다. 급할 때만 눌러서 당겨오되,
// 연타로 일일 호출 한도를 태우지 않게 15초 동안 잠급니다.

const REFRESH_LOCK_MS = 5_000;
let refreshLockUntil = 0;

const refreshButtons = () => [el.refreshBtn, el.mapRefresh].filter(Boolean);

function manualRefresh() {
  if (Date.now() < refreshLockUntil || inFlight) return;
  refreshLockUntil = Date.now() + REFRESH_LOCK_MS;
  for (const b of refreshButtons()) {
    b.classList.remove('spinning');
    void b.offsetWidth; // 애니메이션 재시작
    b.classList.add('spinning');
  }
  paintRefresh();
  poll();
}

/**
 * 아래로 당겨서 새로고침.
 *
 * 스크롤이 맨 위일 때만 잡습니다. 노선도 화면은 손가락으로 확대/이동하는 곳이라 제외합니다.
 */
function initPullToRefresh() {
  const TRIGGER = 70;
  let startY = null;
  let pulled = 0;

  const atTop = () => {
    const sheet = [el.mapView, el.nextView, el.busPicker, el.stopFinder, el.setPicker].find((s) => !s.hidden);
    if (sheet) return false;               // 시트 안에서는 시트 스크롤이 우선
    return (window.scrollY || 0) <= 0;
  };

  const paint = () => {
    const shown = Math.min(pulled, TRIGGER * 1.6);
    el.pullHint.style.transform = `translateY(${shown - 54}px)`;
    el.pullHint.classList.toggle('ready', pulled >= TRIGGER);
    el.pullHint.textContent = pulled >= TRIGGER ? '↻ 놓으면 새로고침' : '↓ 당겨서 새로고침';
  };

  const reset = () => {
    startY = null; pulled = 0;
    el.pullHint.style.transition = 'transform .2s';
    el.pullHint.style.transform = 'translateY(-100%)';
    setTimeout(() => { el.pullHint.style.transition = ''; }, 220);
  };

  document.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1 || !atTop()) return;
    startY = e.touches[0].clientY;
    pulled = 0;
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (startY === null) return;
    const dy = e.touches[0].clientY - startY;
    if (dy <= 0) { reset(); return; }
    if (!atTop()) { reset(); return; }
    e.preventDefault();
    pulled = dy * 0.5;   // 고무줄처럼 덜 따라오게
    paint();
  }, { passive: false });

  document.addEventListener('touchend', () => {
    if (startY === null) return;
    const fire = pulled >= TRIGGER;
    reset();
    if (fire) manualRefresh();
  }, { passive: true });
}

function paintRefresh() {
  const left = Math.ceil((refreshLockUntil - Date.now()) / 1000);
  for (const b of refreshButtons()) {
    if (left > 0) {
      b.disabled = true;
      b.textContent = left;
    } else {
      b.disabled = false;
      b.textContent = '↻';
      b.classList.remove('spinning');
    }
  }
}

/** stickySec 을 주면 그 시간만큼은 갱신 카운트다운이 이 문구를 덮지 않습니다. */
function setStatus(t, stickySec = 0) {
  el.status.textContent = t;
  if (stickySec) stickyUntil = Date.now() + stickySec * 1000;
}

// ─────────────────────────────────────────── 렌더링

/** '당산역광역환승센터(2번승강장)' → '당산역광역환승센터' */
const cleanDest = (d) => String(d ?? '').replace(/\(.*?\)?$/, '').trim() || String(d ?? '');

/** 노선 카드 하나. 정류장을 여러 곳 보고 있어도 카드 자체는 늘 같은 모양입니다. */
function buildRouteCard(route) {
  const a = nextArrival(route);
  const on = isRouteAlarmed(route);

  const li = document.createElement('li');
  li.className = 'route' + (on ? ' watched' : ' off') + (hitRouteIds.has(tKey(route.stopId, route.routeId)) ? ' hit' : '');

  // 체크 = "이 노선, 가장 빨리 오는 차로 알람"(기본 알고리즘). 고른 노선은 체크와
  // 무관하게 항상 카드로 보이고, 체크한 것만 알람이 웁니다.
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.checked = on;
  cb.addEventListener('click', (e) => e.stopPropagation()); // 카드 클릭(노선도 열기)과 분리
  cb.addEventListener('change', () => setRouteAlarm(route.stopId, route.routeId, cb.checked));
  li.append(cb);

  // 번호 아래에 운행 대수. 오른쪽 시간 칸에 같이 두면 자리가 엉킵니다.
  const badgeCol = document.createElement('div');
  badgeCol.className = 'route-badge-col';
  const badge = document.createElement('span');
  badge.className = `route-badge t${route.routeTypeCd ?? 13}`;
  badge.textContent = route.routeName;
  badgeCol.append(badge);

  const running = route.approaching?.length ?? route.arrivals.length;
  if (running > 0) {
    const cnt = document.createElement('span');
    cnt.className = 'route-count';
    cnt.textContent = `${running}대 운행`;
    badgeCol.append(cnt);
  }
  li.append(badgeCol);

  const body = document.createElement('div');
  body.className = 'route-body';

  const dest = document.createElement('div');
  dest.className = 'route-dest';
  dest.textContent = ROUTE_NOTE[route.routeId] ?? (route.destName ? `${cleanDest(route.destName)} 행` : '—');

  const note = document.createElement('div');
  note.className = 'route-note';
  note.textContent = ROUTE_NOTE[route.routeId]
    ? (route.firstTime && route.lastTime ? `${route.firstTime}~${route.lastTime}` : '')
    : [ROUTE_TYPE[route.routeTypeCd], route.firstTime && route.lastTime ? `${route.firstTime}~${route.lastTime}` : null]
        .filter(Boolean).join(' · ');

  body.append(dest, note);
  const live = document.createElement('div');   // 지금 오는 차의 현재 위치·차량 정보 (카드 아래 한 줄)
  live.className = 'route-live';
  li.append(body);

  const time = document.createElement('div');
  time.className = 'route-time';
  const big = document.createElement('div');
  const sub = document.createElement('div');
  sub.className = 'sub';

  if (a) {
    const sec = a.predictSec ?? a.predictMin * 60;
    big.className = 'big' + (a.predictMin <= goMin() ? ' soon' : '');
    const liveBus = { sec, at: route.fetchedAt };
    big.textContent = fmtRemain(liveSec(liveBus));
    regLive(big, liveBus);
    const after = route.arrivals.filter((x) => x !== a && !skippedVeh.has(stopVehKey(route, x)))[0];
    const here = approachOf(route, a);
    // 거리는 그 차가 마지막으로 알린 정류장 위치 기준이라 실제 GPS 거리와 수백 m 어긋날 수 있어 "약"을 붙입니다.
    const meters = here?.metersToUs != null && !here.atOurStop ? `약 ${fmtMeters(here.metersToUs)}` : null;
    if (here?.metersToUs != null && here.metersToUs < 1000) sub.classList.add('near');
    live.textContent = [
      busDetail(a, here),
      after ? `다음 차 ${after.predictMin}분${after.stopsAway != null ? ` · ${after.stopsAway}정거장 전` : ''}` : null,
    ].filter(Boolean).join(' · ');
    sub.textContent = [
      a.stopsAway !== null ? `${a.stopsAway}정거장 전` : null,
      meters,
      hasSeatInfo(route) && a.remainSeat !== null && a.remainSeat >= 0
        ? (a.remainSeat > 0 ? `빈자리 ${a.remainSeat}` : '자리 없음') : null,
    ].filter(Boolean).join(' · ');
  } else {
    // 예정시간이 없어도, 위치정보로 "오고는 있다"를 알 수 있으면 그걸 보여줍니다.
    const near = route.approaching?.[0];
    big.className = 'big none' + (near ? ' coming' : '');
    if (route.flag === 'STOP') big.textContent = '운행종료';
    else if (route.flag === 'WAIT') big.textContent = '차고지 대기';
    else if (near) big.textContent = stopsLabel(near.stopsAway);
    else big.textContent = '정보 없음';
    if (near && near.stopsAway == null) big.className = 'big none coming';

    // 운행 대수는 번호 아래로 옮겼습니다.
    sub.textContent = near ? '' : '카드를 누르면 특정 차만 골라 알람받을 수 있어요';
  }
  time.append(big, sub);
  li.append(time, live);

  li.addEventListener('click', () => openRouteMap(route.stopId, route.routeId));
  return li;
}

/** 상단 "정류장" 아래 요약 줄. 지금 몇 곳을 동시에 보고 있는지 이름으로 보여줍니다. */
function renderActiveStopsSummary() {
  const stops = activeStopObjs();
  // 정류장이 하나면 자리가 넉넉하니 별명 옆에 원래 이름도 같이 보여줍니다.
  const names = stops.length === 1 && stops[0].alias
    ? [`${stops[0].alias} (${stops[0].name})`]
    : stops.map(stopName);
  el.activeStopsSummary.title = stops.map((s) => (s.alias ? `${s.alias} (${s.name})` : s.name)).join('\n');
  el.activeStopsSummary.textContent = names.length <= 2
    ? names.join(' · ')
    : `${names.slice(0, 2).join(' · ')} 외 ${names.length - 2}곳`;
}

function render() {
  refreshWatchButton();
  renderActiveStopsSummary();
  refreshSetPickerBtn();
  el.routeList.replaceChildren();

  const stops = activeStopObjs();
  const multi = stops.length > 1;

  // 정류장이 하나뿐이면 예전처럼 하단 버튼 하나로 충분합니다. 여러 곳을 보고 있으면
  // 정류장마다 고를 버스가 다르니, 이 전역 버튼은 숨기고 정류장별 머리글에 답니다.
  el.pickBusBtn.hidden = multi;
  if (!multi) el.pickBusBtn.textContent = watchedIds(stops[0]?.id).length ? '＋ 버스 추가·변경' : '＋ 버스 고르기';

  for (const stop of stops) {
    const stopRoutes = lastRoutes.filter((r) => r.stopId === stop.id);
    const w = watchedIds(stop.id);

    if (multi) {
      const head = document.createElement('li');
      head.className = 'stop-section-head';
      const name = document.createElement('span');
      name.className = 'stop-section-name';
      name.textContent = stopName(stop) + (stop.dir ? ` · ${stop.dir}` : '');
      if (stop.alias) {
        const orig = document.createElement('small');
        orig.className = 'stop-orig';
        orig.textContent = ` (${stop.name})`;
        name.append(orig);
      }
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'linkish';
      addBtn.textContent = w.length ? '＋ 버스 추가·변경' : '＋ 버스 고르기';
      addBtn.addEventListener('click', () => openBusPicker(stop.id));
      head.append(name, addBtn);
      el.routeList.append(head);
    }

    // 체크만 해두고 아직 버스를 안 고른 정류장. 폴링 대상이 아니라서 데이터도 없습니다 —
    // 여기서 "버스 고르기"를 열어야 그때 딱 한 번 조회해서 뭐가 오는지 보여줍니다.
    if (!w.length) {
      const li = document.createElement('li');
      li.className = 'no-bus';
      li.innerHTML = stopRoutes.length
        ? '<p>어떤 버스를 타세요?</p>'
          + `<small>이 정류장에 ${stopRoutes.length}개 노선이 옵니다.<br />자주 타는 것만 고르면 그것만 보여드려요.</small>`
        : '<p>탭해서 버스를 골라주세요</p>'
          + '<small>어떤 버스를 탈지 고르면 그 버스만 보여드려요.</small>';
      li.addEventListener('click', () => openBusPicker(stop.id));
      el.routeList.append(li);
      continue;
    }

    const shown = stopRoutes.filter((r) => w.includes(r.routeId));
    if (!shown.length) {
      // 노선은 골랐는데 아직 이번 조회 데이터가 안 왔습니다(막 체크했거나, 첫 로딩).
      const li = document.createElement('li');
      li.className = 'route off';
      li.innerHTML = '<div class="route-body"><div class="route-dest">불러오는 중…</div></div>';
      el.routeList.append(li);
      continue;
    }

    for (const route of shown) el.routeList.append(buildRouteCard(route));
  }
}

/**
 * 노선도의 도착 줄을 누르면 그 차 기준으로 알람을 겁니다. 다시 누르면 해제.
 *
 * 누르는 순간 알람 창이 뜨면 노선도가 가려져서 어디쯤 오는지 못 봅니다.
 * 그래서 "지금 이미 지나 있는 단계"는 울린 것으로 처리하고 노선도에 그대로 머뭅니다.
 */
/**
 * 노선도에서 차를 고르는 동작과 "감시 시작"을 분리합니다.
 * 여기선 고르기만 하고, 실제로 알림 권한을 받고 폴링을 시작하는 건
 * 하단 "버스언제와?" 버튼을 눌러야 합니다 — 그래야 그 버튼이 의미가 있습니다.
 * (이미 감시 중이면 추가로 고른 차도 바로 반영됩니다.)
 */
/**
 * 노선도까지 들어와서 특정 차를 콕 찍는 건 이미 충분히 의도적인 행동이라,
 * 홈으로 돌아가 버튼을 또 누르게 하지 않고 그 자리에서 바로 감시를 시작합니다.
 */
async function toggleAlarmTarget(route, bus) {
  const set = armedSet(route.stopId, route.routeId);

  if (set.has(bus.key)) {
    set.delete(bus.key);
    setStatus(`${route.routeName}번 — 그 차를 뺐어요.`, 6);
    drawRouteMap();
    render();
    if (watching) poll();
    return;
  }

  const wasWatching = watching;
  set.add(bus.key);
  seedFiredStages(route.stopId, route.routeId, bus);
  if (!wasWatching) await startWatch({ silent: true }); // 여기서 바로 알람이 살아납니다

  const when = bus.min !== null ? `${bus.min}분 뒤 오는 차` : `${bus.stopsAway}정거장 전 그 차`;
  const rest = bus.min === null ? '도착시간 뜨면 알려드려요.'
    : bus.min <= goMin() ? '이미 나갈 시간이에요.'
    : `${[prepMin(), goMin()].filter((m) => m < bus.min).join('분·')}분 남으면 울립니다.`;
  setStatus(`${route.routeName}번 ${when}로 맞췄어요. ${rest}`, 8);

  drawRouteMap();
  render();
  await poll();
}

/** 고른 시점에 이미 지나 있는 알람 단계는 울린 것으로 표시해 둡니다. */
function seedFiredStages(stopId, routeId, bus) {
  const appearKey = `appear:${stopId}:${routeId}:${bus.key}`;
  if (bus.min === null) {
    // 아직 도착시간이 없는 차 — 시간이 뜨는 순간은 알려주는 게 맞습니다.
    firedKeys.delete(appearKey);
    return;
  }
  firedKeys.add(appearKey);
  if (bus.min <= prepMin()) firedKeys.add(`prep:${stopId}:${routeId}:${bus.key}`);
  if (bus.min <= goMin()) firedKeys.add(`go:${stopId}:${routeId}:${bus.key}`);
}

/** "즐겨 타는 버스 고르기" 화면의 체크 — 카드에 보여줄지만 정합니다. 알람은 메인 카드 체크박스가 따로 켭니다. */
function toggleRoute(stopId, routeId, on) {
  const list = new Set(watchedIds(stopId));
  const alarmList = new Set(alarmedIds(stopId));
  if (on) {
    // 카드에 띄우기만 합니다. 알람은 메인 카드에서 직접 체크해야 켜집니다 —
    // "고른다 = 본다" 와 "울린다" 는 다른 의도이고, 고르자마자 울리기 시작하면
    // 예전처럼 "아무 버스나 오면 다 울리는" 상태로 되돌아갑니다.
    list.add(routeId);
  } else {
    list.delete(routeId);
    alarmList.delete(routeId); // 카드를 끄면 알람도 같이 정리합니다 — 안 보이는데 울리면 혼란스러워요
    delete alarmTargets[tKey(stopId, routeId)]; // 정밀 선택도 같이 정리
  }
  prefs.watch[stopId] = [...list];
  prefs.alarm[stopId] = [...alarmList];
  savePrefs();
  render();
}

// ─────────────────────────────────────────── 노선도 (원형)

const SVG_NS = 'http://www.w3.org/2000/svg';
// 원을 뷰박스에 최대한 크게 채웁니다. 바깥 여백은 정류장 이름이 들어갈 만큼만 남깁니다.
const CX = 160, CY = 158, R = 134;

// 노선도에 이름을 달 만한 지점. 위에 있을수록 먼저 자리를 차지합니다.
// (목적지로 삼는 역이 최우선, 그다음 눈에 띄는 경유 지점)
//
// 표시 이름은 실제 정류소명에서 출구·환승센터 같은 꼬리표만 뗀 것입니다.
// 임의로 줄이면 없는 지명이 되거나 다른 역과 헷갈립니다.
// (예: '마곡사거리' 를 '마곡' 으로 줄이면 5호선 마곡역과 혼동됩니다)
const LANDMARKS = [
  ['당산역', '당산역'],
  ['김포공항역', '김포공항역'],
  ['송정역', '송정역'],
  ['개화역', '개화역'],
  ['고촌역', '고촌역'],
  ['풍무역', '풍무역'],
  ['사우역', '사우역'],
  ['걸포북변', '걸포북변역'],
  ['마곡사거리', '마곡사거리'],
];

const MAX_LANDMARKS = 5;

// 실제로 내려서 갈아타는 역. 나머지 경유 지점과 구분되게 빨갛게 칠합니다.
const DEST_STATIONS = new Set(['당산역', '김포공항역', '개화역', '송정역']);

/** 두 각도 사이의 최소 차이(도). */
const angGap = (a, b) => {
  const d = Math.abs(((a - b) % 360 + 360) % 360);
  return Math.min(d, 360 - d);
};

/**
 * 노선을 원에 앉히는 좌표계.
 *
 * 각도는 **거리** 비율로 잡습니다. 정거장 수로 잡으면 정류소가 촘촘한 시내 구간이
 * 실제보다 크게, 간격이 넓은 서울 구간이 작게 그려져서 노선이 왜곡됩니다.
 * (2번 기준 개화역이 정거장 수로는 4.1%인데 거리로는 6.9%)
 * 실측으로도 도착시간과의 상관이 거리 0.986 > 정거장 수 0.971 이었습니다.
 *
 * 정거장 수는 점의 촘촘함으로 자연히 드러나므로 두 정보가 같이 읽힙니다.
 */
function buildGeo(info, ourSeq) {
  const n = info.stations.length;
  const totalKm = info.totalKm || 0;
  const bySeq = new Map(info.stations.map((s) => [s.seq, s]));
  const base = bySeq.get(ourSeq)?.distKm ?? 0;
  const wrap = (v, m) => ((v % m) + m) % m;

  // 우리 정류소에서 진행방향으로 얼마나 더 가야 그 정류소인지
  const fwdKm = (seq) => wrap((bySeq.get(seq)?.distKm ?? 0) - base, totalKm || 1);
  const fwdStops = (seq) => wrap(seq - ourSeq, n);
  // 그 정류소에 있는 차가 우리한테 오기까지 남은 거리
  const kmToUs = (seq) => wrap(base - (bySeq.get(seq)?.distKm ?? 0), totalKm || 1);

  // 좌표가 없는 노선이면 정거장 수로 물러섭니다.
  const frac = totalKm ? (seq) => fwdKm(seq) / totalKm : (seq) => fwdStops(seq) / n;
  const angleAt = (seq) => 90 - frac(seq) * 360;

  // 남은 정거장 수 → 그 차가 서 있는 정류소 순번
  const seqBehind = (stops) => wrap(ourSeq - stops - 1, n) + 1;

  return { n, totalKm, bySeq, fwdStops, kmToUs, angleAt, seqBehind };
}

/**
 * 큐레이션 목록에 없는 정류소를 짧은 이름으로 만듭니다.
 * 임의로 잘라내면 없는 지명이 되므로, 점(.)으로 나뉜 첫 덩어리만 쓰고
 * 그래도 길면 아예 라벨을 포기합니다.
 */
function shortName(name) {
  const head = String(name ?? '').replace(/\(.*?\)/g, '').split('.')[0].trim();
  return head && head.length <= 9 ? head : null;
}

/**
 * 노선에서 이름을 달 정류소를 고릅니다.
 * 우선순위대로 담되, 이미 담은 라벨이나 우리 정류소와 각도가 너무 붙으면 건너뜁니다.
 */
function pickLandmarks(stations, ourSeq, geo, turnSeq, ourName) {
  const best = new Map(); // 라벨 -> 진행방향으로 가장 먼저 만나는 정류소
  for (const s of stations) {
    const i = LANDMARKS.findIndex(([k]) => (s.name ?? '').includes(k));
    if (i === -1) continue;
    const ahead = geo.fwdStops(s.seq);
    if (ahead === 0) continue;
    const label = LANDMARKS[i][1];
    const prev = best.get(label);
    if (!prev || ahead < prev.ahead) best.set(label, { prio: i, ahead, label, seq: s.seq });
  }
  const curated = [...best.values()].sort((a, b) => a.prio - b.prio);

  // 회차역은 노선의 반환점이라 비율을 읽는 기준이 됩니다. 항상 먼저 자리를 줍니다.
  const turn = stations.find((s) => s.seq === turnSeq);
  if (turn) {
    const already = curated.find((c) => c.seq === turnSeq);
    if (already) already.isTurn = true;
    else {
      const label = shortName(turn.name);
      if (label) curated.unshift({ prio: -1, ahead: geo.fwdStops(turnSeq), label, seq: turnSeq, isTurn: true });
    }
  }

  // 한 바퀴 돌아 같은 이름으로 다시 서는 정류소(도로 건너편). 루프 구조가 한눈에 보입니다.
  const back = stations.find((s) => s.seq !== ourSeq && s.name === ourName);
  if (back) {
    curated.push({ prio: -0.5, ahead: geo.fwdStops(back.seq), label: shortName(back.name) ?? back.name, seq: back.seq, isBack: true });
    curated.sort((a, b) => a.prio - b.prio);
  }

  // 버스가 우리 쪽으로 다가오는 구간(원의 왼편)에도 눈금이 있어야 어디쯤인지 읽힙니다.
  const aux = [];
  for (const seq of [1, ourSeq - 1]) {
    const s = stations.find((x) => x.seq === seq);
    if (!s || seq === ourSeq || seq === turnSeq) continue;
    const label = shortName(s.name);
    if (label) aux.push({ prio: 100, ahead: geo.fwdStops(seq), label, seq });
  }

  const chosen = [];
  for (const c of [...curated, ...aux]) {
    if (chosen.length >= MAX_LANDMARKS) break;
    const a = geo.angleAt(c.seq);
    const clash = angGap(a, 90) < 11
      || chosen.some((x) => angGap(geo.angleAt(x.seq), a) < 11 || x.label === c.label);
    if (!clash) chosen.push(c);
  }
  return chosen.sort((a, b) => a.ahead - b.ahead);
}

const mk = (tag, attrs = {}) => {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
};

/**
 * 오는 순서대로 칠합니다. 첫째차 빨강, 둘째차 노랑, 셋째차 초록.
 *
 * 배차 간격이 넓은 노선들이라 "몇 분 이내" 같은 절대 기준으로 나누면
 * 대부분 같은 색으로 뭉쳐서 순서가 안 읽힙니다.
 *
 * 회색은 두 경우:
 *   · 회차역 전에 우리를 지나쳐 간 차 (반투명까지 함께)
 *   · 넷째차부터 — 어차피 한참 걸립니다
 */
const BUS_COLORS = ['#e5342b', '#ffb020', '#35c66b'];
const GREY = '#6b7280';

/** 지나간 차를 빼고 다시 순번을 매깁니다. 색은 "앞으로 올 순서"를 뜻해야 하니까요. */
function rankBuses(buses) {
  let rank = 0;
  for (const b of buses) b.rank = b.passed ? -1 : rank++;
  return buses;
}

const busColor = (b) => (!b || b.passed || b.rank < 0 || b.rank >= BUS_COLORS.length)
  ? GREY : BUS_COLORS[b.rank];

const polar = (deg, r = R) => ({
  x: CX + r * Math.cos((deg * Math.PI) / 180),
  y: CY + r * Math.sin((deg * Math.PI) / 180),
});

/** a1 → a2 반시계방향 호 (버스 진행 방향과 같음). */
function arcPath(a1, a2, r = R) {
  const p1 = polar(a1, r), p2 = polar(a2, r);
  const travel = ((a1 - a2) % 360 + 360) % 360;
  return `M ${p1.x} ${p1.y} A ${r} ${r} 0 ${travel > 180 ? 1 : 0} 0 ${p2.x} ${p2.y}`;
}

/** 도착정보와 위치정보를 합쳐 이 노선에서 달리는 차 목록을 만듭니다. */
function busesOn(route) {
  const ourSeq = route.staOrder;
  const out = new Map();

  // 도착예정이 잡힌 차 — 남은 시간까지 압니다.
  for (const a of route.arrivals) {
    if (a.stopsAway === null) continue;
    const key = a.vehId || a.plateNo || `a${out.size}`;
    out.set(key, {
      key, seq: ourSeq - a.stopsAway, stopsAway: a.stopsAway,
      min: a.predictMin, sec: a.predictSec ?? (a.predictMin != null ? a.predictMin * 60 : null),
      at: route.fetchedAt, // 남은 시간을 깎는 기준 — liveSec 참고
      plateNo: a.plateNo, remainSeat: a.remainSeat, atStation: a.atStation,
      meters: (route.approaching ?? []).find((b) => (b.vehId || b.plateNo) === key)?.metersToUs ?? null,
    });
  }
  // 도착정보에 안 잡힌 나머지 운행 차량. 도착정보는 앞 2대까지만 주기 때문에
  // 실제로 몇 대가 어디 있는지는 위치정보로 채웁니다.
  for (const b of route.approaching ?? []) {
    const key = b.vehId || b.plateNo || `b${out.size}`;
    if (out.has(key)) continue;
    out.set(key, {
      key, seq: ourSeq - b.stopsAway, stopsAway: b.stopsAway,
      min: null, sec: null, plateNo: b.plateNo, remainSeat: b.remainSeat, atStation: null,
      meters: b.metersToUs ?? null,
      justDeparted: b.justDeparted === true,
      // 방금 우리를 지나쳐 간 차. 다시 오려면 노선 절반 넘게 돌아야 합니다.
      passed: b.justPassed === true,
    });
  }

  return [...out.values()].sort((a, b) => a.stopsAway - b.stopsAway);
}

// ─────────────────────────────────────────── 뒤로가기
//
// 전체화면은 진짜 페이지가 아니라 덮개라서, 아무것도 안 하면 폰의 뒤로가기나
// 스와이프가 앱을 통째로 닫아버립니다. 히스토리에 한 칸 넣어 두고 그걸로 닫습니다.

// 열려 있는 칸 수를 직접 세면 안 됩니다. history.back() 은 비동기라, 되감기가
// 끝나기 전에 새 화면을 열면 숫자가 어긋나서 앱 밖으로 나가버립니다.
// 히스토리에 표식을 남기고 그 표식만 보고 판단합니다.
const onSheetEntry = () => history.state?.busSheet === true;

function pushSheet() {
  history.pushState({ busSheet: true }, '');
}

/** 화면의 ← 버튼도 히스토리를 거쳐 닫아야 뒤로가기와 어긋나지 않습니다. */
function closeSheet() {
  if (onSheetEntry()) history.back();   // 되감기면 popstate 가 닫습니다
  else closeTopSheet();
}

function closeTopSheet() {
  if (!el.mapView.hidden) {
    el.mapView.hidden = true;
    mapRouteId = null;
    pickedSeq = null;
  } else if (!el.nextView.hidden) {
    el.nextView.hidden = true;
  } else if (!el.busPicker.hidden) {
    el.busPicker.hidden = true;
  } else if (!el.stopFinder.hidden) {
    el.stopFinder.hidden = true;
  } else if (!el.setPicker.hidden) {
    el.setPicker.hidden = true;
    closeSetForm();
    endLaunchPicker();
  }
}

window.addEventListener('popstate', closeTopSheet);

// ─────────────────────────────────────────── 노선도 확대·축소
//
// SVG 안쪽 요소는 갱신 때마다 다시 그리지만 <svg> 자체는 그대로라,
// transform 을 svg 에 걸어두면 확대 상태가 갱신에도 유지됩니다.

let mapScale = 1, mapTx = 0, mapTy = 0;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function applyMapTransform() {
  // 확대한 만큼만 움직일 수 있게 막아 화면 밖으로 날아가지 않게 합니다.
  const box = el.mapSvg.getBoundingClientRect();
  const maxX = Math.max(0, (box.width * mapScale - box.width) / 2);
  const maxY = Math.max(0, (box.height * mapScale - box.height) / 2);
  mapTx = clamp(mapTx, -maxX, maxX);
  mapTy = clamp(mapTy, -maxY, maxY);
  el.mapSvg.style.transform = `translate(${mapTx}px, ${mapTy}px) scale(${mapScale})`;
}

function resetMapZoom() {
  mapScale = 1; mapTx = 0; mapTy = 0;
  el.mapSvg.style.transform = '';
}

function initMapZoom() {
  const wrap = el.mapWrap;
  if (!wrap) return;

  const spread = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  let gesture = null;
  let lastTap = 0;

  wrap.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      gesture = { kind: 'pinch', d: spread(e.touches), s: mapScale };
    } else if (e.touches.length === 1 && mapScale > 1) {
      gesture = { kind: 'pan', x: e.touches[0].clientX, y: e.touches[0].clientY, tx: mapTx, ty: mapTy };
    }
  }, { passive: true });

  wrap.addEventListener('touchmove', (e) => {
    if (!gesture) return;
    if (gesture.kind === 'pinch' && e.touches.length === 2) {
      e.preventDefault();
      mapScale = clamp(gesture.s * (spread(e.touches) / gesture.d), 1, 5);
      applyMapTransform();
    } else if (gesture.kind === 'pan' && e.touches.length === 1) {
      e.preventDefault();
      mapTx = gesture.tx + (e.touches[0].clientX - gesture.x);
      mapTy = gesture.ty + (e.touches[0].clientY - gesture.y);
      applyMapTransform();
    }
  }, { passive: false });

  wrap.addEventListener('touchend', (e) => {
    gesture = null;
    if (mapScale <= 1.02) resetMapZoom();

    // 두 번 톡 치면 원래대로
    if (e.touches.length === 0 && e.changedTouches.length === 1) {
      const now = Date.now();
      if (now - lastTap < 300) resetMapZoom();
      lastTap = now;
    }
  }, { passive: true });

  // 데스크톱에서도 확인할 수 있게 휠 확대를 붙여둡니다.
  wrap.addEventListener('wheel', (e) => {
    e.preventDefault();
    mapScale = clamp(mapScale * (e.deltaY < 0 ? 1.12 : 1 / 1.12), 1, 5);
    if (mapScale === 1) { mapTx = 0; mapTy = 0; }
    applyMapTransform();
  }, { passive: false });
}

/** 정류소 점 위에 넉넉한 투명 클릭 영역을 깝니다. 점 자체는 너무 작아서 누르기 어렵습니다. */
function addStopHit(station, p, geo) {
  if (!station) return;
  const hit = mk('circle', { cx: p.x, cy: p.y, r: 6, class: 'stop-hit' });
  hit.addEventListener('click', (e) => {
    e.stopPropagation();
    pickedSeq = pickedSeq === station.seq ? null : station.seq;
    showPick(station, geo);
    drawRouteMap();
  });
  el.mapSvg.append(hit);
}

function showPick(station, geo) {
  if (!station || pickedSeq === null) {
    el.mapPick.textContent = '정류장을 누르면 정류소 번호가 나와요';
    el.mapPick.classList.remove('on');
    return;
  }
  const stops = geo.fwdStops(station.seq);
  const km = geo.kmToUs(station.seq);
  el.mapPick.classList.add('on');
  el.mapPick.replaceChildren();

  const name = document.createElement('b');
  name.textContent = station.name;
  const meta = document.createElement('span');
  meta.textContent = ' · ' + [
    station.mobileNo ? `정류소번호 ${station.mobileNo}` : null,
    `${station.seq}번째`,
    stops === 0 ? '내가 타는 곳' : `여기서 ${geo.n - stops}정거장 · ${km.toFixed(1)}km 오면 도착`,
  ].filter(Boolean).join(' · ');
  el.mapPick.append(name, meta);
}

function openRouteMap(stopId, routeId) {
  // 노선도는 경기 노선 정류소 목록으로 그립니다. 서울 노선은 아직 지원 안 해요.
  if (/^(seoul|tago):/.test(String(routeId))) {
    setStatus('이 지역은 아직 노선도를 못 그립니다. 도착시간·알람은 됩니다.', 6);
    return;
  }
  const wasOpen = !el.mapView.hidden;
  mapStopId = stopId;
  mapRouteId = routeId;
  pickedSeq = null;
  resetMapZoom();
  showPick(null, null);
  if (!wasOpen) pushSheet();
  el.mapView.hidden = false;
  el.mapSvg.replaceChildren();
  drawRouteMap();

  if (!routeCache.has(routeId)) {
    fetch(`/api/route?routeId=${routeId}`)
      .then((r) => r.json())
      .then((data) => { if (!data.error) { routeCache.set(routeId, data); drawRouteMap(); } })
      .catch(() => {});
  }
}

function drawRouteMap() {
  if (el.mapView.hidden || !mapRouteId) return;

  const route = lastRoutes.find((r) => r.stopId === mapStopId && r.routeId === mapRouteId);
  const info = routeCache.get(mapRouteId);
  if (!route) return;

  const stop = findStop(mapStopId);
  el.mapTitle.textContent = `${route.routeName}번`;
  el.mapKicker.textContent = ROUTE_NOTE[route.routeId] ?? ROUTE_TYPE[route.routeTypeCd] ?? '노선도';
  el.mapDest.textContent = `${cleanDest(route.destName)} 행`;

  if (!info) return;

  const ourSeq = route.staOrder;
  const geo = buildGeo(info, ourSeq);
  const buses = rankBuses(busesOn(route)
    .filter((b) => b.stopsAway != null)   // 위치를 못 재는 차는 원 위에 찍을 수 없습니다
    .map((b) => ({ ...b, seq: geo.seqBehind(b.stopsAway) })));

  el.mapSvg.replaceChildren();

  // 1) 노선 원
  el.mapSvg.append(mk('circle', { cx: CX, cy: CY, r: R, class: 'ring' }));

  // 알람을 걸어둔 차가 있으면 그 중 가장 가까운 차를 기준으로 보여줍니다.
  const armed = alarmTargets[tKey(route.stopId, route.routeId)];
  const headIdx = armed?.size ? Math.max(0, buses.findIndex((b) => armed.has(b.key))) : 0;
  const head = buses[headIdx];

  // 2) 기준 버스 → 우리 정류소 남은 구간
  if (head) {
    el.mapSvg.append(mk('path', {
      d: arcPath(geo.angleAt(head.seq), 90), class: 'ring-done', stroke: busColor(head),
    }));
  }

  // 3) 진행 방향 화살표. 정류소가 우선이라 맨 아래에 깔고, 원 안쪽으로 넣어 점과 겹치지 않게 합니다.
  const ARROWS = 6;
  for (let i = 0; i < ARROWS; i++) {
    const a = 90 + (i + 0.5) * (360 / ARROWS);
    const p = polar(a);
    el.mapSvg.append(mk('path', {
      d: 'M -4 -3.2 L 4 0 L -4 3.2 Z',
      class: 'dir-arrow',
      transform: `translate(${p.x} ${p.y}) rotate(${a - 90})`,
    }));
  }

  // 4) 정류소 점. 거리 비율로 앉히므로 점이 촘촘한 곳이 곧 정거장이 많은 구간입니다.
  //    누르면 정류소 번호를 볼 수 있게 넉넉한 클릭 영역을 같이 깝니다.
  for (const s of info.stations) {
    if (s.seq === ourSeq) continue;
    const p = polar(geo.angleAt(s.seq));
    el.mapSvg.append(mk('circle', {
      cx: p.x, cy: p.y, r: 2.4,
      class: 'stop-dot' + (pickedSeq === s.seq ? ' picked' : ''),
    }));
    addStopHit(s, p, geo);
  }

  // 5) 주요 역 — 실제 노선 비율 그대로의 위치에 이름을 답니다.
  const ourName = geo.bySeq.get(ourSeq)?.name;
  const marks = pickLandmarks(info.stations, ourSeq, geo, route.turnSeq, ourName);
  marks.forEach((m, i) => {
    const a = geo.angleAt(m.seq);
    const p = polar(a);
    const dest = DEST_STATIONS.has(m.label);
    if (m.isTurn) el.mapSvg.append(mk('circle', { cx: p.x, cy: p.y, r: 9, class: 'turn-ring' }));
    el.mapSvg.append(mk('circle', {
      cx: p.x, cy: p.y, r: dest ? 5.2 : 4.2,
      class: 'stop-dot mark' + (dest ? ' dest' : ''),
    }));

    // 앞 라벨과 가까우면 한 칸 바깥으로 밀어 겹침을 피합니다.
    const prev = marks[i - 1];
    const tight = prev && angGap(a, geo.angleAt(prev.seq)) < 26;
    // 긴 이름일수록 더 바깥으로. 안 그러면 글자 끝이 원에 겹칩니다.
    const pad = (tight ? 32 : 20) + Math.max(0, m.label.length - 4) * 2.5;
    const lp = polar(a, R + pad);
    const twoLine = m.isTurn || m.isBack;
    const t = mk('text', { x: lp.x, y: lp.y + (twoLine ? -2 : 3.5), class: 'map-mark' + (dest ? ' dest' : '') });
    t.textContent = m.label;
    el.mapSvg.append(t);

    if (m.isTurn || m.isBack) {
      const sub = mk('text', { x: lp.x, y: lp.y + 10, class: 'map-turn' });
      sub.textContent = m.isTurn ? '↺ 회차' : '반대편';
      el.mapSvg.append(sub);
    }
    addStopHit(geo.bySeq.get(m.seq), p, geo);
  });

  // 5) 우리 정류소 — 항상 하단 정중앙
  const home = polar(90);
  el.mapSvg.append(mk('circle', { cx: home.x, cy: home.y, r: 13, class: 'home-ring' }));
  el.mapSvg.append(mk('circle', { cx: home.x, cy: home.y, r: 7, class: 'home-dot' }));
  // 이름은 원 안쪽에. 바깥 하단은 개화역·송정역처럼 가까운 주요 역 자리로 비워둡니다.
  const hl = mk('text', { x: home.x, y: home.y - 20, class: 'map-label home' });
  hl.textContent = stop.name;
  el.mapSvg.append(hl);
  addStopHit(geo.bySeq.get(ourSeq), home, geo);

  // 6) 가운데 — 기준 차(알람 걸어둔 차, 없으면 가장 가까운 차)
  const c1 = mk('text', { x: CX, y: CY - 26, class: 'map-center-1' });
  const c2 = mk('text', { x: CX, y: CY + 2, class: 'map-center-2' });
  const c3 = mk('text', { x: CX, y: CY + 24, class: 'map-center-3' });
  if (head && isArmed(route.stopId, route.routeId, head.key)) {
    c1.setAttribute("fill", busColor(head));
    c1.textContent = '🔔 알람 건 차';
  }
  el.mapSvg.append(c1);
  if (!head) {
    c2.textContent = route.flag === 'STOP' ? '운행종료' : '없음';
  } else {
    c2.setAttribute("fill", busColor(head));
    if (head.sec != null) {
      c2.textContent = fmtRemain(liveSec(head));
      regLive(c2, head);
    } else {
      c2.textContent = head.stopsAway == null ? '운행 중'
        : head.stopsAway === 0 ? '지금 정류장' : `${head.stopsAway}정거장`;
    }
    const dist = fmtMeters(head.meters) ?? `${geo.kmToUs(head.seq).toFixed(1)}km`;
    c3.textContent = head.sec != null
      ? `${stopsLabel(head.stopsAway)} · ${dist}`
      : `${dist} · 예정시간 미정`;
  }
  el.mapSvg.append(c2, c3);

  // 7) 버스 마커 — 가까운 순서대로 빨강·노랑·초록.
  //    이모지(🚌)는 글꼴에 색이 박혀 있어 색을 못 바꿔서 버스 모양을 직접 그립니다.
  buses.forEach((b, i) => {
    const p = polar(geo.angleAt(b.seq));
    const color = busColor(b);
    // 이미 우리를 지나쳐 반대편으로 가는 차는 흐리게. 한눈에 구분되게요.
    const isTarget = isArmed(route.stopId, route.routeId, b.key);
    const g = mk('g', {
      class: 'bus' + (b.passed ? ' passed' : '') + (isTarget ? ' targeted' : ''),
      transform: `translate(${p.x} ${p.y})`,
    });

    if (isTarget) g.append(mk('circle', { r: 19, class: 'bus-target-ring', stroke: color }));
    if (i === headIdx && !b.passed) g.append(mk('circle', { r: 12, fill: color, class: 'bus-pulse' }));

    // 바퀴 (차체보다 먼저 그려서 아래로 살짝 삐져나오게)
    for (const cx of [-6.5, 6.5]) {
      g.append(mk('circle', { cx, cy: 8, r: 3, class: 'bus-wheel' }));
    }
    // 차체
    g.append(mk('rect', { x: -13, y: -11, width: 26, height: 19, rx: 5.5, fill: color, class: 'bus-body' }));
    // 앞유리
    g.append(mk('rect', { x: -9.5, y: -8, width: 19, height: 5, rx: 1.8, class: 'bus-window' }));

    el.mapSvg.append(g);

    // 숫자만 있으면 분인지 정거장인지 구분이 안 됩니다. 단위를 붙여 아이콘 바로 위에,
    // 아이콘 중심에 맞춰 답니다. (차체 위끝 -11, 바퀴 아래끝 +11)
    const tag = mk('text', { x: p.x, y: p.y - 16, class: 'bus-tag' + (b.passed ? ' passed' : '') });
    tag.setAttribute('fill', color);
    tag.textContent = b.min !== null ? `${b.min}분`
      : (b.stopsAway === 0 ? '정류장' : `${b.stopsAway}정거장`);
    el.mapSvg.append(tag);
  });

  // 8) 아래 목록
  el.mapBuses.replaceChildren();
  if (!buses.length) {
    const li = document.createElement('li');
    li.className = 'map-empty';
    li.textContent = route.flag === 'STOP'
      ? '오늘 운행이 끝났습니다.'
      : '지금 잡히는 차가 없어요.';
    el.mapBuses.append(li);
  } else {
    buses.forEach((b, i) => {
      const color = busColor(b);
      const targeted = isArmed(route.stopId, route.routeId, b.key);
      const li = document.createElement('li');
      li.className = 'map-bus-row' + (targeted ? ' targeted' : '') + (b.passed ? ' passed' : '');
      li.style.borderColor = color;
      li.addEventListener('click', () => toggleAlarmTarget(route, b));

      // 숫자 하나만 두면 분인지 정거장인지 헷갈립니다. 분·정거장을 각각 동그라미로.
      const n = document.createElement('div');
      n.className = 'map-bus-nums';
      const minCell = b.sec != null ? Math.round(liveSec(b) / 60) : '?';
      for (const [val, unit, filled] of [
        [minCell, '분', true],
        [b.stopsAway, '정거장', false],
      ]) {
        const cell = document.createElement('div');
        cell.className = 'num';
        const dot = document.createElement('span');
        dot.className = 'dot' + (filled ? ' filled' : '');
        if (filled) dot.style.background = color;
        else { dot.style.borderColor = color; dot.style.color = color; }
        dot.textContent = val;
        const u = document.createElement('em');
        u.textContent = unit;
        cell.append(dot, u);
        n.append(cell);
      }

      const body = document.createElement('div');
      body.className = 'map-bus-body';
      const t = document.createElement('div');
      t.className = 'map-bus-t';
      t.style.color = color;
      if (b.sec != null) {
        t.textContent = fmtRemain(liveSec(b));
        regLive(t, b);
      } else {
        t.textContent = b.passed ? '지나감 · 한 바퀴 뒤'
          : b.justDeparted ? '방금 출발' : '예정시간 미정';
      }
      const s = document.createElement('div');
      s.className = 'map-bus-s';
      // 도착정보에 현재 정류소가 없으면(위치정보로만 잡힌 차) 노선 순번으로 이름을 찾습니다.
      const atName = b.atStation ?? geo.bySeq.get(b.seq)?.name;
      // 분·정거장은 위 동그라미가 이미 보여주니 여기선 빼고 나머지만 씁니다.
      s.textContent = [
        fmtMeters(b.meters) ?? `${geo.kmToUs(b.seq).toFixed(1)}km`,
        atName ? cleanDest(atName) : null,
        hasSeatInfo(route) && b.remainSeat !== null && b.remainSeat >= 0
          ? (b.remainSeat > 0 ? `빈자리 ${b.remainSeat}` : '자리 없음') : null,
      ].filter(Boolean).join(' · ');
      body.append(t, s);

      const bell = document.createElement('span');
      bell.className = 'map-bus-bell';
      bell.textContent = targeted ? `🔔 이 차로 알람` : '눌러서 이 차로 알람';
      body.append(bell);

      li.append(n, body);
      el.mapBuses.append(li);
    });
  }
}

// ─────────────────────────────────────────── 즐겨 타는 버스 고르기

/**
 * "즐겨 타는 버스 고르기" 를 stopId 로 지정해서 엽니다(정류장마다 오는 버스가 다르니까요).
 * 이 정류장을 아직 한 번도 안 불러봤으면(체크만 해두고 버스를 안 고른 상태) 여기서
 * 딱 한 번 조회합니다 — 그래야 뭐가 오는지 보고 고를 수 있으니까요. 그 뒤로는 노선을
 * 실제로 고르기 전까진 이 정류장이 반복 조회에 다시 끼지 않습니다.
 */
function openBusPicker(stopId) {
  pickerStopId = stopId ?? activeStopIds()[0];
  if (el.busPicker.hidden) pushSheet();
  el.busPicker.hidden = false;
  el.pickTitle.textContent = activeStopIds().length > 1
    ? `즐겨 타는 버스 고르기 — ${stopLabel(pickerStopId)}`
    : '즐겨 타는 버스 고르기';

  const hasData = loadedStops.has(pickerStopId);
  stopErrors.delete(pickerStopId);  // 다시 열면 지난 실패는 잊고 새로 시도
  renderBusPicker(); // 데이터가 없으면 "불러오는 중" 부터 보여줍니다
  if (!hasData) poll({ stopIds: [pickerStopId] });
}

function renderBusPicker() {
  if (el.busPicker.hidden || !pickerStopId) return;
  const stopId = pickerStopId;
  const stop = findStop(stopId);
  const routes = lastRoutes.filter((r) => r.stopId === stopId);
  const watched = new Set(watchedIds(stopId));

  if (!routes.length) {
    el.pickList.replaceChildren();
    const err = stopErrors.get(stopId);
    if (err) {
      el.pickHint.textContent = `${stopName(stop)} · 노선을 못 불러왔어요 — ${err}`;
      const li = document.createElement('li');
      li.className = 'pick-retry';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'linkish';
      btn.textContent = '다시 시도';
      btn.addEventListener('click', () => {
        stopErrors.delete(stopId);
        renderBusPicker();
        poll({ stopIds: [stopId] });
      });
      li.append(btn);
      el.pickList.append(li);
    } else if (loadedStops.has(stopId)) {
      el.pickHint.textContent = `${stopName(stop)} · 지금 오는 노선이 없어요 (막차가 끊겼거나 운행 정보가 없어요)`;
    } else {
      el.pickHint.textContent = `${stopName(stop)} · 노선을 불러오는 중…`;
    }
    return;
  }

  el.pickHint.textContent =
    `${stopName(stop)} · 노선 ${routes.length}개 · 체크한 ${watched.size}개가 메인 화면에 카드로 보여요 (알람은 메인에서 체크박스로 켜고 꺼요)`;

  el.pickList.replaceChildren();
  for (const route of routes) {
    const on = watched.has(route.routeId);
    const li = document.createElement('li');
    li.className = 'pick-item' + (on ? ' on' : '');

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = on;

    const badge = document.createElement('span');
    badge.className = `route-badge t${route.routeTypeCd ?? 13}`;
    badge.textContent = route.routeName;

    const body = document.createElement('div');
    body.className = 'pick-body';
    const name = document.createElement('div');
    name.className = 'pick-name';
    name.textContent = ROUTE_NOTE[route.routeId] ?? (route.destName ? `${cleanDest(route.destName)} 행` : '—');
    const sub = document.createElement('div');
    sub.className = 'pick-sub';
    sub.textContent = [
      ROUTE_TYPE[route.routeTypeCd],
      route.arrivals[0]?.predictMin != null ? `${route.arrivals[0].predictMin}분 뒤` : null,
      route.firstTime && route.lastTime ? `${route.firstTime}~${route.lastTime}` : null,
    ].filter(Boolean).join(' · ');
    body.append(name, sub);

    li.append(cb, badge, body);
    li.addEventListener('click', (e) => {
      const next = e.target === cb ? cb.checked : !watched.has(route.routeId);
      toggleRoute(stopId, route.routeId, next);
      renderBusPicker();
    });
    el.pickList.append(li);
  }
}

// ─────────────────────────────────────────── 정류장 찾기 / 내 키

/** 더 이상 안 보는 정류장의 조회 결과·상태를 지웁니다(다시 켜면 처음부터 불러옵니다). */
function forgetStop(id) {
  lastRoutes = lastRoutes.filter((r) => r.stopId !== id);
  loadedStops.delete(id);
  stopErrors.delete(id);
}

/**
 * 정류장을 동시에 볼지 뺄지. 예전엔 드롭다운으로 하나만 골랐는데, 이제 "내 정류장"
 * 목록의 체크박스로 여러 개를 한꺼번에 켤 수 있습니다.
 *
 * 처음 체크하는 정류장(버스를 한 번도 안 고른 곳)은 여기서 API를 부르지 않습니다.
 * "버스 고르기"를 열 때 딱 한 번만 조회합니다 — 체크만 해두고 안 쓰는 정류장에
 * 괜히 호출이 나가지 않게요. 예전에 골라둔 적 있는 정류장을 다시 체크한 거라면
 * (재방문) 바로 갱신해서 빈 화면이 잠깐 보이는 것도 막습니다.
 */
function toggleActiveStop(id, on) {
  const set = new Set(prefs.activeStops);
  if (on) {
    set.add(id);
    // 처음 켜는 정류장이면, 미리 정해둔 기본 노선(있다면)을 물려받습니다.
    // 이미 한 번이라도 설정해본 정류장이면 사용자가 고른 걸 그대로 둡니다.
    ensureStopPrefs(id);
  } else {
    if (set.size <= 1) { setStatus('정류장은 최소 한 곳은 보고 있어야 해요.', 5); renderMyStops(); return; }
    set.delete(id);
    forgetStop(id); // 안 보는 정류장 데이터는 정리
  }
  prefs.activeStops = [...set];
  savePrefs();
  renderMyStops();
  render();
  if (on && watchedIds(id).length > 0) {
    // 감시 중에 새로 켠 정류장은, 이미 떠 있던 차를 "방금 나타났다"며 울리면 안 됩니다.
    if (watching) baselinePending = true;
    poll({ stopIds: [id] });
  }
}

function stopRow(s, { added }) {
  const li = document.createElement('li');
  li.className = 'finder-item';

  const body = document.createElement('div');
  body.className = 'fi-body';
  const name = document.createElement('div');
  name.className = 'fi-name';
  name.textContent = s.name;
  const sub = document.createElement('div');
  sub.className = 'fi-sub';
  sub.textContent = [s.meters != null ? `${s.meters}m` : null, s.mobileNo && `번호 ${s.mobileNo}`, s.region, s.dir].filter(Boolean).join(' · ');
  body.append(name, sub);

  const tools = document.createElement('div');
  tools.className = 'mine-tools';
  tools.append(toolBtn('📍', '지도에서 보기', s.x == null, () => openInMap(s)));

  const btn = document.createElement('button');
  btn.type = 'button';
  if (added) {
    btn.textContent = '담김';
    btn.disabled = true;
  } else {
    btn.textContent = '담기';
    btn.addEventListener('click', () => {
      addStop(s);
      btn.textContent = '담김';   // 메인 화면에서 찾는 중이라 결과는 그대로 두고 표시만 바꿉니다
      btn.disabled = true;
    });
  }
  tools.append(btn);

  li.append(body, tools);
  return li;
}

function renderMyStops() {
  el.myStops.replaceChildren();
  el.myStopsCount.textContent = STOPS.length ? `${STOPS.length}곳` : '';

  if (!STOPS.length) {
    const p = document.createElement('li');
    p.className = 'finder-empty';
    p.textContent = '담아둔 정류장이 없어요. 메인 화면에서 검색해 담아주세요.';
    el.myStops.append(p);
    return;
  }

  const active = new Set(activeStopIds());

  STOPS.forEach((s, i) => {
    const on = active.has(s.id);
    const li = document.createElement('li');
    li.className = 'finder-item' + (on ? ' current' : '');

    // 체크 = 메인 화면에서 이 정류장도 같이 봅니다. 여러 개 체크하면 한 화면에
    // 정류장별로 묶여서 나옵니다 — 근처 정류장을 한꺼번에 보고 싶을 때 씁니다.
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = on;
    cb.title = '메인 화면에서 같이 보기';
    cb.addEventListener('click', (e) => e.stopPropagation());
    cb.addEventListener('change', () => toggleActiveStop(s.id, cb.checked));

    const body = document.createElement('div');
    body.className = 'fi-body';
    const name = document.createElement('div');
    name.className = 'fi-name';
    if (s.alias) {
      name.innerHTML = `<span class="fi-alias">${escapeHtml(s.alias)}</span>`;
    } else {
      name.textContent = s.name;
    }
    const sub = document.createElement('div');
    sub.className = 'fi-sub';
    sub.textContent = [
      s.alias ? `원래 이름: ${s.name}` : null,
      s.mobileNo && `번호 ${s.mobileNo}`,
      (prefs.watch[s.id] ?? []).length ? `버스 ${prefs.watch[s.id].length}개` : '버스 미선택',
    ].filter(Boolean).join(' · ');
    body.append(name, sub);

    const tools = document.createElement('div');
    tools.className = 'mine-tools';
    tools.append(
      toolBtn('📍', '지도에서 보기', s.x == null, () => openInMap(s)),
      toolBtn('↑', '위로', i === 0, () => moveStop(i, -1)),
      toolBtn('↓', '아래로', i === STOPS.length - 1, () => moveStop(i, 1)),
      toolBtn('✏️', '이름 바꾸기', false, () => renameStop(s)),
      ...(s.alias ? [toolBtn('↺', '원래 이름으로 되돌리기', false, () => resetStopName(s))] : []),
      toolBtn('✕', '빼기', false, () => removeStop(s.id), 'danger'),
    );

    li.append(cb, body, tools);
    el.myStops.append(li);
  });
}

const escapeHtml = (t) => String(t).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * 정류장을 네이버지도에서 엽니다.
 *
 * 이름이 같은 정류장이 길 양쪽에 있어서 번호만으로는 어느 방향인지 모릅니다.
 * 앱이 깔려 있으면 nmap:// 로 바로 열고, 없으면 웹 지도로 넘어갑니다.
 */
function openInMap(stop) {
  if (stop?.x == null || stop?.y == null) {
    setStatus('이 정류장은 좌표 정보가 없어요.', 5);
    return;
  }
  const name = encodeURIComponent(stopName(stop) || '정류장');
  const app = `nmap://place?lat=${stop.y}&lng=${stop.x}&name=${name}&appname=bus.eonjewa.web`;
  const web = `https://map.naver.com/p/?c=${stop.x},${stop.y},18,0,0,0,dh`;

  // 앱이 없으면 스킴이 아무 일도 안 하므로, 잠시 뒤 웹으로 넘깁니다.
  const fallback = setTimeout(() => { window.location.href = web; }, 1200);
  const cancel = () => clearTimeout(fallback);
  window.addEventListener('pagehide', cancel, { once: true });
  document.addEventListener('visibilitychange', cancel, { once: true });

  window.location.href = app;
}

function toolBtn(label, title, disabled, onClick, cls = '') {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.title = title;
  b.setAttribute('aria-label', title);
  b.disabled = disabled;
  if (cls) b.className = cls;
  b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
  return b;
}

/** 자주 쓰는 정류장을 위로 올려두면 고르기 쉬워집니다. */
function moveStop(i, dir) {
  const j = i + dir;
  if (j < 0 || j >= STOPS.length) return;
  const next = [...STOPS];
  [next[i], next[j]] = [next[j], next[i]];
  STOPS = next;
  saveStops();
  renderMyStops();
}

/** 같은 이름 정류장이 양쪽에 있어서(예: 서울 방면 / 김포 방면) 별명이 필요합니다. */
function renameStop(s) {
  const v = prompt(`원래 이름: ${s.name}\n\n뭐라고 부를까요?\n(글자를 모두 지우고 확인을 누르면 원래 이름으로 돌아가요)`, s.alias ?? '');
  if (v === null) return;
  setStopAlias(s, v.trim());
}

/** ↺ 버튼: 별명을 지우고 원래 이름으로 되돌립니다. */
function resetStopName(s) {
  setStopAlias(s, '');
  setStatus(`원래 이름 "${s.name}" 으로 되돌렸어요.`, 4);
}

function setStopAlias(s, alias) {
  STOPS = STOPS.map((x) => (x.id === s.id ? { ...x, alias: alias || undefined } : x));
  saveStops();
  renderMyStops();
  render(); // 메인 화면 정류장 머리글에도 바로 반영되게
}

function addStop(s) {
  const id = String(s.stationId ?? s.id);
  if (!STOPS.some((x) => x.id === id)) {
    STOPS = [...STOPS, {
      id,
      mobileNo: s.mobileNo ?? null,
      name: s.name,
      dir: s.region ?? '',
      x: s.x ?? null,
      y: s.y ?? null,
      order: [],
    }];
    saveStops();
  }

  // 담자마자 활성 목록에 넣습니다. 새 정류장은 버스를 아직 안 골랐으니(order 없음)
  // 여기선 조회하지 않습니다 — "버스 고르기" 를 열 때 딱 한 번만 부릅니다.
  const set = new Set(prefs.activeStops);
  set.add(id);
  prefs.activeStops = [...set];
  savePrefs();
  renderMyStops();
  render();
  setStatus(`${s.name} 담았어요. 버스를 고르면 알려드려요.`, 5);
}

function removeStop(id) {
  if (STOPS.length <= 1) { setStatus('정류장은 최소 하나는 남겨두세요.', 5); return; }
  STOPS = STOPS.filter((s) => s.id !== id);
  delete prefs.watch[id];
  delete prefs.alarm[id];
  prefs.activeStops = prefs.activeStops.filter((x) => x !== id);
  if (!prefs.activeStops.length) prefs.activeStops = [STOPS[0].id];
  forgetStop(id);
  // 그 정류장을 겨냥해 노선도에서 콕 찍어둔 차(정밀 선택)도 같이 정리합니다.
  for (const k of Object.keys(alarmTargets)) if (k.startsWith(`${id}::`)) delete alarmTargets[k];
  // 세트에 들어있던 정류장이면 세트에서도 뺍니다.
  prefs.stopSets = (prefs.stopSets ?? []).map((s) => ({ ...s, stopIds: s.stopIds.filter((sid) => sid !== id) }));
  saveStops();
  savePrefs();
  renderMyStops();
  render();
}

// ─────────────────────────────────────────── 정류장 세트 (방향별 묶음)
//
// "서울 갈 때" 세 곳, "집 갈 때" 세 곳처럼 자주 같이 보는 정류장 묶음을 이름·색과
// 함께 저장해두고, 별 버튼 한 번으로 그 조합을 통째로 켭니다.

const SET_COLORS = ['#e0891f', '#2f5fd0', '#1f7a4d', '#c0392f', '#8e44ad', '#1aa3a3'];

/** 지금 활성 정류장 구성과 정확히 같은 세트가 있으면 그 id. (순서는 안 따집니다.) */
function matchingSetId() {
  const now = new Set(activeStopIds());
  const hit = (prefs.stopSets ?? []).find((s) => {
    const ids = s.stopIds.filter((id) => STOPS.some((x) => x.id === id));
    return ids.length === now.size && ids.every((id) => now.has(id));
  });
  return hit?.id ?? null;
}

function openSetPicker() {
  if (el.setPicker.hidden) pushSheet();
  el.setPicker.hidden = false;
  closeSetForm();
  renderSetList();
  el.setPickerKicker.textContent = launchPending ? '오늘은 어디로 가세요?' : '자주 타는 방향끼리 묶어두기';
  el.setSkipBtn.hidden = !launchPending;
}

/**
 * 앱을 열자마자 세트 고르는 창을 띄웁니다. 늘 보던 화면보다 "오늘은 어느 방향이지?"를
 * 먼저 묻는 편이 왔다 갔다 하는 사람한테 낫습니다. 세트를 고르거나 창을 닫을 때까지는
 * 조회를 미뤄서, 어차피 바뀔 정류장에 API를 쓰지 않습니다.
 */
let launchPending = false;

function endLaunchPicker() {
  if (!launchPending) return;
  launchPending = false;
  el.setSkipBtn.hidden = true;
  poll();   // 세트를 안 고르고 닫았으니 지금 보던 정류장 그대로 조회
}

/**
 * 저장된 세트가 없으면 빈 별(☆)로 둡니다. 채워진 노란 별을 계속 띄워두면
 * "이미 즐겨찾기 해둔 상태"처럼 보여서 처음 쓰는 사람이 누를 필요를 못 느낍니다.
 * 하나라도 저장하면 채워진 별로 바뀌고, 지금 보고 있는 정류장 구성이 특정 세트와
 * 똑같으면 그 세트의 색으로 물들여서 "지금 어느 세트를 보는 중인지"도 알려줍니다.
 */
/**
 * 메인 화면의 즐겨찾기 칩. 세트 이름을 누르면 바로 그 세트로 바뀌고,
 * 지금 보는 정류장 구성과 같은 세트는 그 세트의 색으로 강조됩니다.
 */
function renderSetChips() {
  const sets = prefs.stopSets ?? [];
  const currentId = matchingSetId();
  el.setChips.replaceChildren();

  for (const set of sets) {
    const b = document.createElement('button');
    b.type = 'button';
    const on = set.id === currentId;
    b.className = 'set-chip' + (on ? ' on' : '');
    b.style.setProperty('--chip', set.color);
    b.setAttribute('aria-pressed', String(on));
    b.title = set.stopIds.map((id) => STOPS.find((s) => s.id === id)).filter(Boolean).map(stopName).join(' · ');
    b.textContent = `★ ${set.name}`;
    b.addEventListener('click', () => applyStopSet(set.id));
    el.setChips.append(b);
  }

  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'set-chip add';
  add.textContent = sets.length ? '＋ 세트 관리' : '☆ 즐겨찾기 세트 만들기';
  add.addEventListener('click', openSetPicker);
  el.setChips.append(add);
}

function refreshSetPickerBtn() {
  renderSetChips();
  const sets = prefs.stopSets ?? [];
  const has = sets.length > 0;
  el.setPickerBtn.textContent = has ? '★' : '☆';
  el.setPickerBtn.classList.toggle('has-sets', has);
  const current = sets.find((s) => s.id === matchingSetId());
  el.setPickerBtn.style.color = current ? current.color : '';
}

function renderSetList() {
  refreshSetPickerBtn();
  el.setList.replaceChildren();
  const sets = prefs.stopSets ?? [];
  const currentId = matchingSetId();

  if (!sets.length) {
    const li = document.createElement('li');
    li.className = 'finder-empty';
    li.textContent = '아직 세트가 없어요. 지금 보고 있는 정류장들로 하나 만들어보세요.';
    el.setList.append(li);
    return;
  }

  for (const set of sets) {
    const names = set.stopIds
      .map((id) => STOPS.find((s) => s.id === id))
      .filter(Boolean)
      .map(stopName);

    const li = document.createElement('li');
    li.className = 'finder-item' + (set.id === currentId ? ' current' : '');

    const dot = document.createElement('span');
    dot.className = 'set-dot';
    dot.style.background = set.color;

    const body = document.createElement('div');
    body.className = 'fi-body';
    const name = document.createElement('div');
    name.className = 'fi-name';
    name.textContent = `★ ${set.name}`;
    const sub = document.createElement('div');
    sub.className = 'fi-sub';
    sub.textContent = names.length ? names.join(' · ') : '정류장이 없어요';
    body.append(name, sub);

    const tools = document.createElement('div');
    tools.className = 'mine-tools';
    tools.append(
      toolBtn('🔄', '지금 보고 있는 정류장으로 갱신', false, () => updateStopSetFromCurrent(set.id)),
      toolBtn('✏️', '이름·색 바꾸기', false, () => openSetForm(set)),
      toolBtn('✕', '삭제', false, () => deleteStopSet(set.id), 'danger'),
    );

    li.append(dot, body, tools);
    li.addEventListener('click', (e) => {
      if (e.target.closest('.mine-tools')) return; // 도구 버튼은 따로 처리
      applyStopSet(set.id);
    });
    el.setList.append(li);
  }
}

/** 이름·색을 고르는 작은 폼. set 을 넘기면 수정, 안 넘기면 "지금 보는 정류장으로 새로 만들기". */
function openSetForm(set) {
  editingSetId = set?.id ?? null;
  el.setNameInput.value = set?.name ?? '';
  const chosenColor = set?.color ?? SET_COLORS[(prefs.stopSets ?? []).length % SET_COLORS.length];

  el.setColorSwatches.replaceChildren();
  for (const color of SET_COLORS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'swatch' + (color === chosenColor ? ' selected' : '');
    b.style.background = color;
    b.dataset.color = color;
    b.setAttribute('aria-label', '색 고르기');
    b.addEventListener('click', () => {
      el.setColorSwatches.querySelectorAll('.swatch').forEach((s) => s.classList.remove('selected'));
      b.classList.add('selected');
    });
    el.setColorSwatches.append(b);
  }

  el.setForm.hidden = false;
  el.setNameInput.focus();
}

function closeSetForm() {
  el.setForm.hidden = true;
  editingSetId = null;
}

function saveSetForm() {
  const name = el.setNameInput.value.trim();
  if (!name) { setStatus('세트 이름을 입력해주세요.', 4); el.setNameInput.focus(); return; }
  const color = el.setColorSwatches.querySelector('.swatch.selected')?.dataset.color ?? SET_COLORS[0];

  if (editingSetId) {
    prefs.stopSets = prefs.stopSets.map((s) => (s.id === editingSetId ? { ...s, name, color } : s));
  } else {
    prefs.stopSets = [...(prefs.stopSets ?? []), {
      id: `set-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
      name, color, stopIds: activeStopIds(),
    }];
  }
  savePrefs();
  closeSetForm();
  renderSetList();
  setStatus(`"${name}" 세트를 저장했어요.`, 5);
}

function updateStopSetFromCurrent(id) {
  const ids = activeStopIds();
  prefs.stopSets = prefs.stopSets.map((s) => (s.id === id ? { ...s, stopIds: ids } : s));
  savePrefs();
  renderSetList();
  setStatus('지금 보고 있는 정류장으로 세트를 갱신했어요.', 5);
}

function deleteStopSet(id) {
  const set = (prefs.stopSets ?? []).find((s) => s.id === id);
  if (!set) return;
  if (!confirm(`"${set.name}" 세트를 지울까요?`)) return;
  prefs.stopSets = prefs.stopSets.filter((s) => s.id !== id);
  savePrefs();
  renderSetList();
}

/**
 * 세트를 켭니다. 저장된 정류장 중 지금도 있는 것만 활성화하고, 이미 버스를 골라둔
 * 적 있는 정류장만 바로 조회합니다(체크만 해두고 버스를 안 고른 정류장은 그대로
 * "버스 고르기" 대기 상태 — 다른 곳에서 정류장을 켤 때와 똑같은 규칙입니다).
 */
function applyStopSet(id) {
  const set = (prefs.stopSets ?? []).find((s) => s.id === id);
  if (!set) return;
  const ids = set.stopIds.filter((sid) => STOPS.some((s) => s.id === sid));
  if (!ids.length) { setStatus('이 세트의 정류장이 모두 사라졌어요. 다시 만들어주세요.', 6); return; }

  prefs.activeStops = ids;
  for (const sid of ids) ensureStopPrefs(sid);
  savePrefs();
  for (const gone of [...new Set(lastRoutes.map((r) => r.stopId))]) {
    if (!ids.includes(gone)) forgetStop(gone); // 이전 세트의 데이터는 정리
  }
  renderMyStops();
  render();
  launchPending = false;   // 아래에서 직접 조회하니 닫을 때 또 부르지 않게
  el.setSkipBtn.hidden = true;
  closeSheet();
  setStatus(`★ "${set.name}" 세트로 바꿨어요.`, 5);

  const toFetch = ids.filter((sid) => watchedIds(sid).length > 0);
  if (toFetch.length) {
    if (watching) baselinePending = true;
    poll({ stopIds: toFetch });
  }
}

/** 지금 내 위치 주변 정류장. 이름을 몰라도 담을 수 있습니다. */
function findNearby() {
  if (!navigator.geolocation) { setStatus('이 브라우저는 위치를 알 수 없어요.', 5); return; }

  showResultNote('내 위치 확인 중…');
  navigator.geolocation.getCurrentPosition(
    async ({ coords }) => {
      showResultNote('주변 정류장 찾는 중…');
      try {
        const res = await fetch(`/api/stations?lat=${coords.latitude}&lng=${coords.longitude}`, { headers: keyHeaders() });
        const data = await res.json();
        if (data.error) throw new Error(data.error);
        renderResults(data.rows ?? [], '주변에 정류장이 없어요.');
      } catch (err) {
        showResultNote(`주변 검색 실패: ${err.message}`);
      }
    },
    (err) => showResultNote(
      err.code === err.PERMISSION_DENIED
        ? '위치 권한이 꺼져 있어요. 브라우저 설정에서 허용해 주세요.'
        : `위치를 못 가져왔어요: ${err.message}`,
    ),
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
  );
}

function showResultNote(text) {
  el.stopResults.replaceChildren();
  const li = document.createElement('li');
  li.className = 'finder-empty';
  li.textContent = text;
  el.stopResults.append(li);
}

function renderResults(rows, emptyText) {
  el.stopResults.replaceChildren();
  if (!rows.length) return showResultNote(emptyText);
  for (const s of rows.slice(0, 25)) {
    el.stopResults.append(stopRow(s, { added: STOPS.some((x) => x.id === String(s.stationId)) }));
  }
}

async function searchStops() {
  const q = el.stopQuery.value.trim();
  if (q.length < 2) { setStatus('두 글자 이상 입력해 주세요.', 4); return; }

  el.stopResults.replaceChildren();
  const loading = document.createElement('li');
  loading.className = 'finder-empty';
  loading.textContent = '찾는 중…';
  el.stopResults.append(loading);

  try {
    const res = await fetch(`/api/stations?q=${encodeURIComponent(q)}`, { headers: keyHeaders() });
    const data = await res.json();
    el.stopResults.replaceChildren();

    const rows = data.rows ?? [];

    // 서울 쪽이 왜 비었는지 알려줍니다. 조용히 0건이면 원인을 못 찾아요.
    if (data.seoul && data.seoul !== 'ok') {
      const note = document.createElement('li');
      note.className = 'finder-empty';
      note.textContent = data.seoul === 'nokey'
        ? '서울 정류장은 API 키를 넣어야 검색됩니다.'
        : `서울 검색 실패 — ${String(data.seoulError ?? '').includes('NOT REGISTERED')
            ? '서울 API 활용신청이 아직 안 됐거나 반영 전입니다(최대 1시간).'
            : data.seoulError}`;
      el.stopResults.append(note);
    }

    if (!rows.length) {
      const p = document.createElement('li');
      p.className = 'finder-empty';
      p.textContent = '결과가 없어요. 이름 일부나 정류소번호로 다시 찾아보세요.';
      el.stopResults.append(p);
      return;
    }
    for (const s of rows.slice(0, 25)) {
      el.stopResults.append(stopRow(s, { added: STOPS.some((x) => x.id === String(s.stationId)) }));
    }
  } catch (err) {
    el.stopResults.replaceChildren();
    const p = document.createElement('li');
    p.className = 'finder-empty';
    p.textContent = `검색 실패: ${err.message}`;
    el.stopResults.append(p);
  }
}

function renderKeyState(keyless) {
  const has = !!myKey();
  el.keyInput.value = has ? '••••••••••••' : '';
  el.keyState.textContent = has
    ? '내 키로 동작 중입니다. 버스 위치·거리까지 나옵니다.'
    : keyless === false
      ? '이 서버에 기본 키가 설정돼 있어 전 기능이 동작합니다.'
      : `키 없이 체험 중입니다. 도착시간·알람은 되지만 버스 위치와 거리는 안 나옵니다. (오늘 ${freeLeft()}회 남음)`;

  // 내 키를 넣기 전까지는 한 줄 입력칸을 계속 띄웁니다. 넣으면 사라지고,
  // 그 뒤로는 설정에서만 보이고 바꿀 수 있습니다.
  el.onboard.hidden = has;
}

// ─────────────────────────────────────────── 초기화

function initUI() {
  renderMyStops();
  renderKeyState();

  const openStopFinder = () => {
    if (el.stopFinder.hidden) {
      pushSheet();               // 폰 뒤로가기로도 닫히게
      el.stopFinder.hidden = false;
      renderMyStops(); // "버스 N개" 처럼 그새 바뀐 내용을 새로 반영합니다
    } else {
      closeSheet();
    }
  };
  el.stopEditBtn.addEventListener('click', openStopFinder);
  el.activeStopsSummary.addEventListener('click', openStopFinder);
  el.stopFinderClose.addEventListener('click', closeSheet);

  el.setPickerBtn.addEventListener('click', openSetPicker);
  el.setPickerClose.addEventListener('click', closeSheet);
  el.setAddBtn.addEventListener('click', () => openSetForm());
  el.setFormCancel.addEventListener('click', closeSetForm);
  el.setFormSave.addEventListener('click', saveSetForm);
  el.homeBtn.addEventListener('click', () => {
    closeAllSheets();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  // openBusPicker(stopId) — 클릭 이벤트 객체가 stopId 자리로 들어가면 안 되니 감싸서 호출합니다.
  el.pickBusBtn.addEventListener('click', () => openBusPicker(activeStopIds()[0]));
  el.pickClose.addEventListener('click', closeSheet);
  el.pickDone.addEventListener('click', closeSheet);

  // 첫 화면 한 줄 키 입력
  el.onboardSave.addEventListener('click', () => {
    const v = el.onboardKey.value.trim();
    if (!v) { el.onboardKey.focus(); return; }
    setMyKey(v);
    el.onboardKey.value = '';
    renderKeyState();
    poll();
  });
  el.onboardKey.addEventListener('keydown', (e) => { if (e.key === 'Enter') el.onboardSave.click(); });

  el.stopSearchBtn.addEventListener('click', searchStops);
  el.nearBtn.addEventListener('click', findNearby);
  el.stopQuery.addEventListener('keydown', (e) => { if (e.key === 'Enter') searchStops(); });
  // 결과 목록이 있을 때만 "닫기" 링크를 보여줍니다.
  new MutationObserver(() => { el.resultsClear.hidden = !el.stopResults.children.length; })
    .observe(el.stopResults, { childList: true });
  el.resultsClear.addEventListener('click', () => el.stopResults.replaceChildren());

  el.keySave.addEventListener('click', () => {
    const v = el.keyInput.value.trim();
    if (!v || v.startsWith('•')) { setStatus('키를 붙여넣고 저장을 눌러주세요.', 5); return; }
    setMyKey(v);
    renderKeyState();
    poll();
  });
  el.keyMove.addEventListener('click', async () => {
    if (!myKey()) { setStatus('먼저 키를 저장해 주세요.', 5); return; }
    const link = `${location.origin}/#k=${encodeURIComponent(myKey())}`;
    let copied = false;
    try { await navigator.clipboard.writeText(link); copied = true; } catch { /* 권한 없으면 아래에 표시 */ }
    el.keyMoveHint.hidden = false;
    el.keyMoveHint.textContent = copied
      ? '링크를 복사했어요. 홈 화면 앱을 연 다음 이 링크를 붙여넣어 한 번 열면 키가 옮겨집니다.'
      : `이 링크를 홈 화면 앱에서 한 번 열면 키가 옮겨집니다: ${link}`;
  });

  el.keyClear.addEventListener('click', () => {
    setMyKey('');
    renderKeyState();
    setStatus('키를 지웠어요. 체험 모드로 돌아갑니다.', 6);
    poll();
  });

  el.alarmAppear.checked = prefs.alarmAppear;
  el.alarmPrep.checked = prefs.alarmPrep;
  el.prepMin.value = prefs.prepMin;
  el.alarmGo.checked = prefs.alarmGo;
  el.goMin.value = prefs.goMin;
  el.keepAwake.checked = prefs.keepAwake;
  el.earphone.checked = prefs.earphone;
  el.setOnOpen.checked = prefs.setOnOpen !== false;
  savePrefs(); // 기본값 마이그레이션 결과를 한 번 확정해 둡니다
  renderQuota();

  el.settingsBtn.addEventListener('click', () => {
    const open = el.settings.hidden;
    el.settings.hidden = !open;
    el.settingsBtn.setAttribute('aria-expanded', String(open));
  });

  const bind = (input, key, cast = (v) => v) => {
    input.addEventListener('change', () => {
      prefs[key] = cast(input.type === 'checkbox' ? input.checked : input.value);
      savePrefs();
      render();
    });
  };
  const range = (lo, hi, dflt) => (v) => Math.min(hi, Math.max(lo, Number(v) || dflt));
  bind(el.alarmAppear, 'alarmAppear');
  bind(el.alarmPrep, 'alarmPrep');
  bind(el.prepMin, 'prepMin', range(1, 40, 10));
  bind(el.alarmGo, 'alarmGo');
  bind(el.goMin, 'goMin', range(1, 30, 7));
  bind(el.keepAwake, 'keepAwake');
  bind(el.earphone, 'earphone');
  bind(el.setOnOpen, 'setOnOpen');
  el.setSkipBtn.addEventListener('click', closeSheet);

  el.quotaReset.addEventListener('click', () => {
    localStorage.setItem(quotaKey(), '0');
    renderQuota();
  });

  el.testAlarm.addEventListener('click', () => {
    unlockAudio();
    startAlarmSound(true);
    setTimeout(stopAlarmSound, 3000);
  });

  el.watchBtn.addEventListener('click', () => (watching ? stopWatch() : startWatch()));
  el.nextClose.addEventListener('click', closeSheet);
  el.mapClose.addEventListener('click', closeSheet);
  for (const b of refreshButtons()) b.addEventListener('click', manualRefresh);
  el.nextMissAgain.addEventListener('click', onMissed);
  // 배너를 누르면 소리·진동만 끕니다. 버스가 어디쯤인지는 계속 봐야 하니 배너는 남습니다.
  el.alarm.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    stopAlarmSound();
    el.alarm.classList.add('silenced');
    renderAlarm();
  });
  el.alarmStop.addEventListener('click', () => dismissAlarm());
  el.alarmSnooze.addEventListener('click', onMissed); // 못 타면 곧장 "다음 차" 화면으로

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      if (watching) acquireWakeLock();      // 화면 잠금 해제 후 다시 잡아줍니다
      if (launchPending) return;            // 세트 고르는 중엔 고른 뒤에 조회합니다
      // 앱을 다시 열었을 때 숫자가 낡았으면(15초 넘게) 기다리지 않고 바로 갱신합니다.
      const stale = Date.now() - lastFetchAt > 15_000;
      if (stale || Date.now() >= nextPollAt) poll();
      else schedule();
    } else {
      schedule();                           // 백그라운드: 감시 중이면 60초(또는 30초) 주기, 아니면 멈춤
    }
  });

  initMapZoom();
  initPullToRefresh();
  navigator.serviceWorker?.register('/sw.js').catch(() => {});

  // 배포 후에도 이미 열려 있던 탭은 새로고침 전까지 예전 JS를 그대로 메모리에 들고
  // 있습니다. 새 서비스워커가 넘겨받는 순간 자동으로 새로고침해서, 열어둔 채로도
  // 항상 최신 로직으로 동작하게 합니다.
  navigator.serviceWorker?.addEventListener('controllerchange', () => location.reload());
}

importKeyFromUrl();   // #k=... 로 넘어온 키가 있으면 먼저 저장
initUI();
render();
startTicker();  // 새로고침 잠금 표시는 감시와 무관하게 항상 돕니다
// 세트가 있으면 먼저 "어느 세트?"를 묻고, 그 답이 정해진 뒤에 조회합니다.
launchPending = prefs.setOnOpen !== false && (prefs.stopSets ?? []).length > 0;
if (launchPending) openSetPicker();
else poll();
