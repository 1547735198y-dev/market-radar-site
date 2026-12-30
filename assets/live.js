/* ================= 全局状态、工具函数与盘中实时引擎 (assets/live.js) ================= */
const EM_UT = '7eea3edcaed734bea9cbfc24409ed989';
const THEME_KEY = 'radar_mobile_theme_v1';
const FONT_SCALE_KEY = 'radar_font_scale_v1';
const READER_PX_KEY = 'radar_reader_px_v1';
const READER_WIDE_KEY = 'radar_reader_wide_v1';
const BRIEF_MODE_KEY = 'radar_brief_rmode_v1';
const LIST_VIEW_KEY = 'radar_list_view_v2';
const PORT_HOLD_VIEW_KEY = 'radar_port_hold_view_v1';
const DRAWER_WIDE_KEY = 'radar_drawer_wide_v1';
const PASS_KEY = 'radar_brief_pass_v1';
const AUTO_LIVE_KEY = 'radar_auto_live_v1';
const WATCH_KEY = 'radar_watchlist_v1';
const ALERT_SOUND_KEY = 'radar_alert_sound_v1';
const CHART_SCALE_KEY = 'radar_chart_scale_v1';
const CHART_KMODE_KEY = 'radar_chart_kmode_v1';
const LIVE_POLL_MS = 15000;
const NT_POLL_MS = 60000;
const BREADTH_POLL_MS = 30000;

const STATE = {
  tab: 'overview',
  portSub: 'holdings',
  picksSub: 'etf',
  attackPool: 'dual',
  etfRadarSub: 'etf',
  etfFilter: 'all',
  etfSort: 'score',
  etfKw: '',
  etfShowAll: false,
  secFilter: 'all',
  secKw: '',
  secShowAll: false,
  stockSub: 'attack',
  dualTrack: 'all',
  dualBucket: 'all_act',
  dualAuditFilter: 'all',
  dualKw: '',
  dualShowAll: false,
  defTier: 'all',
  defKw: '',
  fundSub: 'nt',
  listViewMode: 'table',
  portHoldView: 'table',
  supplyMetric: 'total',
  supplyWin: 60,
  supplyDetail: 'ipo',
  liqWin: 'intraday',
  liqVolMode: 'amt',
  earnWin: 20,
  earnScope: 'ex_fin_oil',
  earnMode: 'np_roe',
  earnQuad: 'all',
  earnSort: 'score',
  earnKw: '',
  elderWin: '90d',
  zsetfWin: '1d',
  zsetfFilter: 'in1d',
  amtFilter: 'top10',
  amtSort: 'amount',
  amtKw: '',
  conceptMode: 'live',
  ovCycleView: 'elder90',
  smBuybackTab: 'exec',
  data: null,
  index: null,
  briefs: null,
  briefsIndex: null,
  latestBriefsRaw: null,
  latestPrivate: null,
  briefSlot: '',
  briefReadMode: 'summary',
  briefCompact: true,
  briefOpenMap: {},
  briefExpandAllSec: {},
  briefCheckMap: {},
  readerPx: 17,
  readerWide: false,
  drawerWide: false,
  cmdkOpen: false,
  cmdkKw: '',
  cmdkIdx: 0,
  openFolds: {},
  dirtyTabs: {},
  portAuditOpen: true,
  portAuditIntelAllOpen: false,
  ovMacroTab: 'mainline',
  ovHeroExpanded: false,
  ntAxisMode: 'zoom',
  watchFormOpen: false,
  hoverHoldCode: '',
  fontScale: 1.0,
  briefPass: '',
  briefLocked: false,
  redteamMap: {},
  staticStockMeta: {},
  nameToCode: {},
  liveQuotes: {},
  liveBreadth: null,
  liveConcepts: [],
  liveUpdatedAt: '',
  liveTradeDate: '',
  amtIsLive: false,
  amtLiveAt: '',
  amtLiveDate: '',
  marketLiveAmtYi: null,
  marketEstAmtYi: null,
  marketLiveRatio: null,
  autoLive: true,
  isArchiveView: false,
  latestViewDate: '',
  liveFetching: false,
  lastLiveOkTs: 0,
  lastNtLiveTs: 0,
  lastIntradayVolTs: 0,
  lastBreadthTs: 0,
  lastConceptTs: 0,
  liveTimer: null,
  portAlertsOpen: false,
  liveMode: false,
  watchlist: [],
  alertSound: false,
  activeAlerts: [],
  dismissedAlertKeys: {},
  alertedKeys: {},
  chart: {
    open: false,
    code6: '',
    name: '',
    tsCode: '',
    tab: 'min',
    scaleMode: 'auto',
    kMode: 'elder',
    kFreq: 'day',
    kSub: 'vol',
    stopPrice: null,
    targetBuy: null,
    pivotPrice: null,
    stageMeta: null,
    sector: null,
    sectorSpan: 60,
    sectorShard: null,
    replay: null,
    replayReveal: null,
    loading: false,
    minData: null,
    klineData: null,
    klineData120: null,
    weeklyData: null,
    cache: {}
  }
};

const NT_LIVE_ETFS = [
  { code: '510300', tx: 'sh510300', em: '1.510300', short: '华泰300', full: '华泰柏瑞沪深300ETF', group: '沪深300' },
  { code: '510310', tx: 'sh510310', em: '1.510310', short: '易方达300', full: '易方达沪深300ETF', group: '沪深300' },
  { code: '510330', tx: 'sh510330', em: '1.510330', short: '华夏300', full: '华夏沪深300ETF', group: '沪深300' },
  { code: '159919', tx: 'sz159919', em: '0.159919', short: '嘉实300', full: '嘉实沪深300ETF', group: '沪深300' },
  { code: '510050', tx: 'sh510050', em: '1.510050', short: '上证50', full: '华夏上证50ETF', group: '上证50' },
  { code: '510180', tx: 'sh510180', em: '1.510180', short: '上证180', full: '华安上证180ETF', group: '上证180' },
  { code: '563360', tx: 'sh563360', em: '1.563360', short: '华泰A500', full: '华泰柏瑞中证A500ETF', group: '中证A500' },
  { code: '159352', tx: 'sz159352', em: '0.159352', short: '南方A500', full: '南方中证A500ETF', group: '中证A500' },
  { code: '159338', tx: 'sz159338', em: '0.159338', short: '国泰A500', full: '国泰中证A500ETF', group: '中证A500' },
  { code: '159361', tx: 'sz159361', em: '0.159361', short: '易方达A500', full: '易方达中证A500ETF', group: '中证A500' },
  { code: '512050', tx: 'sh512050', em: '1.512050', short: '华夏A500', full: '华夏中证A500ETF', group: '中证A500' },
  { code: '588000', tx: 'sh588000', em: '1.588000', short: '华夏科创50', full: '华夏科创50ETF', group: '科创50' },
  { code: '588080', tx: 'sh588080', em: '1.588080', short: '易方达科创50', full: '易方达科创50ETF', group: '科创50' },
  { code: '588060', tx: 'sh588060', em: '1.588060', short: '广发科创50', full: '广发科创50ETF', group: '科创50' },
  { code: '159915', tx: 'sz159915', em: '0.159915', short: '易方达创业板', full: '易方达创业板ETF', group: '创业板' },
  { code: '159949', tx: 'sz159949', em: '0.159949', short: '创业板50', full: '华安创业板50ETF', group: '创业板' },
  { code: '159952', tx: 'sz159952', em: '0.159952', short: '广发创业板', full: '广发创业板ETF', group: '创业板' },
  { code: '510500', tx: 'sh510500', em: '1.510500', short: '南方500', full: '南方中证500ETF', group: '中证500' },
  { code: '159922', tx: 'sz159922', em: '0.159922', short: '嘉实500', full: '嘉实中证500ETF', group: '中证500' },
  { code: '512500', tx: 'sh512500', em: '1.512500', short: '华夏500', full: '华夏中证500ETF', group: '中证500' },
  { code: '512100', tx: 'sh512100', em: '1.512100', short: '南方1000', full: '南方中证1000ETF', group: '中证1000' },
  { code: '560010', tx: 'sh560010', em: '1.560010', short: '广发1000', full: '广发中证1000ETF', group: '中证1000' },
  { code: '159845', tx: 'sz159845', em: '0.159845', short: '华夏1000', full: '华夏中证1000ETF', group: '中证1000' },
  { code: '563300', tx: 'sh563300', em: '1.563300', short: '中证2000', full: '华泰柏瑞中证2000ETF', group: '中证2000' }
];

const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fDate = s => (s && s.length === 8) ? `${s.slice(0,4)}-${s.slice(4,6)}-${s.slice(6,8)}` : '—';
const fPct = v => v == null || isNaN(v) ? '—' : (Number(v) > 0 ? '+' : '') + Number(v).toFixed(2) + '%';
const pCls = v => v == null ? 'sub' : (Number(v) > 0.001 ? 'up' : (Number(v) < -0.001 ? 'down' : 'sub'));
const fYi = v => {
  if (v == null || isNaN(v)) return '—';
  const n = Number(v);
  if (Math.abs(n) >= 1e8) return (n / 1e8).toFixed(2) + '亿';
  if (Math.abs(n) >= 1e4) return (n / 1e4).toFixed(0) + '万';
  return n.toFixed(0);
};
const fMV = v => (!v ? '—' : (Number(v) / 1e8).toFixed(0) + '亿');
const fTime = v => {
  const s = String(v || '').padStart(6, '0');
  return s.length === 6 && /^\d+$/.test(s) ? `${s.slice(0,2)}:${s.slice(2,4)}:${s.slice(4,6)}` : (v || '—');
};

function _jsArg(s) {
  return String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;').replace(/\r/g, '\\r').replace(/\n/g, '\\n');
}

function qLinks(code6, stdCode, name, stopPrice) {
  const c6 = String(code6 || '').padStart(6, '0');
  const m = (c6.startsWith('6') || c6.startsWith('5') || c6.startsWith('90')) ? '1' : '0';
  const sc = stdCode || ((c6.startsWith('4') || c6.startsWith('8') || c6.startsWith('92')) ? 'BJ' : ((c6.startsWith('6') || c6.startsWith('5')) ? 'SH' : 'SZ')) + c6;
  const nm = name || (STATE.staticStockMeta[c6] && STATE.staticStockMeta[c6].name) || c6;
  const isStar = typeof isWatched === 'function' ? isWatched(c6) : false;
  const spArg = (stopPrice != null && !isNaN(stopPrice)) ? Number(stopPrice) : 'null';
  return `<span class="qlinks" style="display:inline-flex;align-items:center;gap:4px;" onclick="event.stopPropagation()">`
    + `<button class="chart-btn" title="页内查看全景分时、K线与尽调" onclick="openChartDrawer('${_jsArg(c6)}','${_jsArg(nm)}','',${spArg})">📈看盘</button>`
    + `<button class="star-btn ${isStar ? 'active' : ''}" title="${isStar ? '移出观察池' : '加入盘中观察自选池'}" onclick="toggleWatchQuick('${_jsArg(c6)}','${_jsArg(nm)}')">${isStar ? '★' : '☆'}</button>`
    + `<span class="qlinks-ext"><a href="https://quote.eastmoney.com/unify/r/${m}.${c6}" target="_blank">东</a>`
    + `<a href="https://stockpage.10jqka.com.cn/${c6}/" target="_blank">同</a>`
    + `<a href="https://xueqiu.com/S/${sc}" target="_blank">雪</a></span>`
    + `</span>`;
}

function toast(msg) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 2600);
}

function safeGet(k) {
  try { return window.localStorage ? window.localStorage.getItem(k) : null; } catch (_) { return null; }
}
function safeSet(k, v) {
  try { if (window.localStorage) window.localStorage.setItem(k, v); } catch (_) {}
}
function safeRemove(k) {
  try { if (window.localStorage) window.localStorage.removeItem(k); } catch (_) {}
}

function getCNNow() {
  const cn = new Date(Date.now() + 8 * 3600000);
  const day = cn.getUTCDay();
  const y = cn.getUTCFullYear();
  const mo = String(cn.getUTCMonth() + 1).padStart(2, '0');
  const da = String(cn.getUTCDate()).padStart(2, '0');
  const hh = cn.getUTCHours();
  const mm = cn.getUTCMinutes();
  const ss = cn.getUTCSeconds();
  return {
    day, hh, mm, ss,
    hhmm: hh * 100 + mm,
    ymd: `${y}${mo}${da}`,
    hms: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
  };
}

function getMarketSessionCN() {
  const cn = getCNNow();
  if (cn.day === 0 || cn.day === 6) return 'closed';
  if ((cn.hhmm >= 915 && cn.hhmm <= 1132) || (cn.hhmm >= 1258 && cn.hhmm <= 1502)) return 'trading';
  if (cn.hhmm > 1132 && cn.hhmm < 1258) return 'noon_break';
  return 'closed';
}

function _elapsedTradingMinutesCN() {
  const cn = getCNNow();
  if (cn.day === 0 || cn.day === 6) return 240;
  const mins = cn.hh * 60 + cn.mm;
  if (mins < 9 * 60 + 30) return 0;
  if (mins <= 11 * 60 + 30) return Math.max(1, mins - (9 * 60 + 30));
  if (mins < 13 * 60) return 120;
  if (mins <= 15 * 60) return 120 + (mins - 13 * 60);
  return 240;
}

function _txCodeOf(code6, tsCode, isIndex) {
  const c = String(code6 || '').trim().padStart(6, '0');
  if (!/^\d{6}$/.test(c)) return '';
  if (tsCode) {
    const u = String(tsCode).toUpperCase();
    if (u.endsWith('.SH')) return 'sh' + c;
    if (u.endsWith('.SZ')) return 'sz' + c;
    if (u.endsWith('.BJ')) return 'bj' + c;
  }
  if (isIndex) {
    return c.startsWith('399') ? ('sz' + c) : ('sh' + c);
  }
  if (c.startsWith('4') || c.startsWith('8') || c.startsWith('92')) return 'bj' + c;
  if (c.startsWith('6') || c.startsWith('5') || c.startsWith('9')) return 'sh' + c;
  return 'sz' + c;
}

function _emSecIdOf(code6, tsCode) {
  const c = String(code6 || '').padStart(6, '0');
  if (tsCode && String(tsCode).endsWith('.SH')) return '1.' + c;
  if (tsCode && (String(tsCode).endsWith('.SZ') || String(tsCode).endsWith('.BJ'))) return '0.' + c;
  return (c.startsWith('6') || c.startsWith('5') || c.startsWith('9')) ? ('1.' + c) : ('0.' + c);
}

function buildStaticStockMeta(data) {
  if (!data) return;
  const mp = {};
  const addRec = (it, isTopAmt) => {
    if (!it) return;
    const c6 = String(it.code6 || it.code || (it.ts_code ? String(it.ts_code).split('.')[0] : '')).padStart(6, '0');
    if (!/^\d{6}$/.test(c6)) return;
    const prev = mp[c6] || {};
    let ma20 = it.ma20 != null ? Number(it.ma20) : prev._ma20;
    if (ma20 == null && it.close != null && it.ext_ma20_pct != null) {
      const denom = 1 + Number(it.ext_ma20_pct) / 100;
      if (denom > 0.1) ma20 = Number(it.close) / denom;
    }
    mp[c6] = {
      ...prev,
      name: it.name || prev.name || '',
      industry: it.industry || prev.industry || '',
      rps50: it.rps50 != null ? it.rps50 : prev.rps50,
      rps120: it.rps120 != null ? it.rps120 : prev.rps120,
      rps250: it.rps250 != null ? it.rps250 : prev.rps250,
      mtp: Boolean(it.mtp || prev.mtp),
      boshi_signals: (it.boshi_signals && it.boshi_signals.length) ? it.boshi_signals : (prev.boshi_signals || []),
      tang_status: it.tang_status || prev.tang_status,
      tang_score: it.tang_score != null ? it.tang_score : prev.tang_score,
      tang_flags: it.tang_flags || prev.tang_flags,
      f5d_tier: it.f5d_tier || prev.f5d_tier,
      f5d_label: it.f5d_label || prev.f5d_label,
      pe_ttm: it.pe_ttm != null ? it.pe_ttm : prev.pe_ttm,
      ocf_np: it.ocf_np != null ? it.ocf_np : prev.ocf_np,
      code33: it.code33 != null ? it.code33 : prev.code33,
      fund_pct: it.fund_pct != null ? it.fund_pct : prev.fund_pct,
      fund_crowded: Boolean(it.fund_crowded || prev.fund_crowded),
      amt_ma50_yi: it.amt_ma50_yi != null ? it.amt_ma50_yi : prev.amt_ma50_yi,
      amt_ma20_yi: it.amt_ma20_yi != null ? it.amt_ma20_yi : prev.amt_ma20_yi,
      pivot_price: it.pivot_price != null ? it.pivot_price : prev.pivot_price,
      trend_stage_label: it.trend_stage_label || prev.trend_stage_label || '',
      vcp_tag: it.vcp_tag || prev.vcp_tag || '',
      stine_setup: it.stine_setup || prev.stine_setup || '',
      reset_signal: it.reset_signal || prev.reset_signal || '',
      rs_nh_before_price: Boolean(it.rs_nh_before_price || prev.rs_nh_before_price),
      _ma20: ma20,
      _wasTopAmt: Boolean(isTopAmt || prev._wasTopAmt)
    };
  };
  (data.top_amount || []).forEach(r => addRec(r, true));
  const buckets = (data.dual_engine && data.dual_engine.buckets) || {};
  Object.values(buckets).forEach(arr => (arr || []).forEach(r => addRec(r, false)));
  ((data.dual_engine && data.dual_engine.stine_superstocks && data.dual_engine.stine_superstocks.rows) || []).forEach(r => addRec(r, false));
  ((data.dual_engine && data.dual_engine.accum_reappear_top) || []).forEach(r => addRec(r, false));
  ((data.tianjie_defensive && data.tianjie_defensive.top16) || []).forEach(r => addRec(r, false));
  ((data.tianjie_defensive && data.tianjie_defensive.excluded_traps) || []).forEach(r => addRec(r, false));
  ((data.industry_etf_rps && data.industry_etf_rps.rows) || []).forEach(r => {
    addRec(r, false);
    if (r.close != null && r.ext_ma20_pct != null && r._static_ma20 == null) {
      const denom = 1 + Number(r.ext_ma20_pct) / 100;
      if (denom > 0.1) r._static_ma20 = Number(r.close) / denom;
    }
  });
  ((data.etf_rotation && data.etf_rotation.rows) || []).forEach(r => addRec(r, false));
  ((data.national_team && data.national_team.etfs) || []).forEach(r => addRec({ code6: r.code, name: r.full_name || r.name }, false));
  ((data.sector_rps_radar && data.sector_rps_radar.rows) || []).forEach(s => {
    if (s.etf_code && s.etf_name) addRec({ code6: s.etf_code, name: s.etf_name }, false);
    (s.leaders || []).forEach(l => addRec(l, false));
  });
  ((data.dual_engine && data.dual_engine.sector_diffusion_top) || []).forEach(it => {
    if (it.first_leader_code && it.first_leader_name) addRec({ ts_code: it.first_leader_code, name: it.first_leader_name }, false);
    if (it.zhongjun_code && it.zhongjun_name) addRec({ ts_code: it.zhongjun_code, name: it.zhongjun_name }, false);
  });
  const z = data.zsetf || {};
  ['top_inflow_1d', 'contrarian_buy_1d', 'top_outflow_1d', 'top_inflow_5d', 'top_inflow_20d'].forEach(k => {
    (z[k] || []).forEach(r => addRec(r, false));
  });
  if (data.regime && data.regime.market_amount_yi && data.regime.market_amount_ratio) {
    data.regime._ma20_amt_yi = Number(data.regime.market_amount_yi) / Math.max(0.05, Number(data.regime.market_amount_ratio));
  }
  STATE.staticStockMeta = mp;
  const n2c = { ...(STATE.nameToCode || {}) };
  Object.entries(mp).forEach(([c6, info]) => {
    const nm = String(info.name || '').replace(/\s+/g, '');
    if (nm.length >= 2) n2c[nm] = c6;
  });
  STATE.nameToCode = n2c;
}

/* ================= 1. 腾讯批量实时行情 (ACAO=* + 超时防挂死 + 跨源JSONP兜底) ================= */
async function _liveFetchWithTimeout(url, timeoutMs) {
  const ms = Number(timeoutMs) > 0 ? Number(timeoutMs) : 4200;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (_) {} }, ms) : null;
  try {
    return await fetch(url, {
      cache: 'no-store',
      signal: ctrl ? ctrl.signal : undefined
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function _liveFetchJson(url, timeoutMs) {
  try {
    const r = await _liveFetchWithTimeout(url, timeoutMs);
    if (!r || !r.ok) return null;
    const txt = await r.text();
    if (!txt) return null;
    const clean = txt.replace(/^[a-zA-Z0-9_$]+\s*=\s*/, '').replace(/;\s*$/, '');
    return JSON.parse(clean);
  } catch (_) {
    return null;
  }
}

function _fetchTencentVarJsonp(baseUrl, varPrefix, timeoutMs) {
  return new Promise(resolve => {
    const varName = `${varPrefix}_${Date.now()}_${Math.floor(Math.random() * 1e5)}`;
    const sep = baseUrl.includes('?') ? '&' : '?';
    const s = document.createElement('script');
    let done = false;
    const finish = val => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { delete window[varName]; } catch (_) { window[varName] = undefined; }
      try { if (s.parentNode) s.parentNode.removeChild(s); } catch (_) {}
      resolve(val || null);
    };
    const timer = setTimeout(() => finish(null), Number(timeoutMs) > 0 ? Number(timeoutMs) : 4200);
    s.async = true;
    s.charset = 'utf-8';
    s.src = `${baseUrl}${sep}_var=${varName}&_=${Date.now()}`;
    s.onload = () => finish(window[varName] || null);
    s.onerror = () => finish(null);
    (document.head || document.documentElement).appendChild(s);
  });
}

async function fetchTencentBatchQuotes(txCodes) {
  const uniq = Array.from(new Set((txCodes || []).filter(Boolean)));
  const result = new Map();
  if (!uniq.length) return result;
  const CHUNK = 50;
  const chunks = [];
  for (let i = 0; i < uniq.length; i += CHUNK) chunks.push(uniq.slice(i, i + CHUNK));

  await Promise.all(chunks.map(async batch => {
    try {
      const r = await _liveFetchWithTimeout(`https://qt.gtimg.cn/q=${batch.join(',')}&_=${Date.now()}`, 4500);
      if (!r || !r.ok) return;
      const buf = await r.arrayBuffer();
      let txt = '';
      try { txt = new TextDecoder('gb18030').decode(buf); }
      catch (_) { txt = new TextDecoder('utf-8').decode(buf); }
      txt.split(';').forEach(line => {
        const m = line.match(/v_([a-z]{2}\d{6})="([^"]+)"/);
        if (!m) return;
        const txCode = m[1];
        const parts = m[2].split('~');
        if (parts.length < 38) return;
        const px = Number(parts[3]);
        const pre = Number(parts[4]);
        const pct = Number(parts[32]);
        const high = Number(parts[33] || 0);
        const low = Number(parts[34] || 0);
        const volShou = Number(parts[6] || 0);
        const amtWan = Number(parts[37] || 0);
        const turn = parts[38] !== '' ? Number(parts[38]) : null;
        const tsRaw = String(parts[30] || '').replace(/\D/g, '');
        const tradeDate = tsRaw.length >= 8 ? tsRaw.slice(0, 8) : '';
        const tickTime = tsRaw.length >= 14 ? `${tsRaw.slice(8,10)}:${tsRaw.slice(10,12)}:${tsRaw.slice(12,14)}` : '';
        if (!isNaN(px) && px > 0) {
          result.set(txCode, {
            txCode,
            code6: txCode.slice(2),
            name: parts[1] || '',
            price: px,
            preClose: pre,
            high: high > 0 ? high : null,
            low: low > 0 ? low : null,
            pct: isNaN(pct) ? 0 : Math.round(pct * 100) / 100,
            amount_yi: Math.round((amtWan / 10000) * 100) / 100,
            vol_shou: isNaN(volShou) ? 0 : volShou,
            vol_wanshou: Math.round((volShou / 10000) * 10) / 10,
            turnover_rate: (turn != null && !isNaN(turn)) ? turn : null,
            tradeDate,
            tickTime
          });
        }
      });
    } catch (_) {}
  }));
  return result;
}

/* ================= 2. 成交额 Top 30 盘中实时榜 (新浪主源 + 东财备源) ================= */
async function fetchLiveTopAmount() {
  let rawRows = null;
  let tickAt = '';
  try {
    const r = await _liveFetchWithTimeout(`https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.getHQNodeData?page=1&num=30&sort=amount&asc=0&node=hs_a&_=${Date.now()}`, 3800);
    if (r && r.ok) {
      const arr = await r.json();
      if (Array.isArray(arr) && arr.length >= 10) {
        rawRows = arr.map((it, idx) => {
          const sym = String(it.symbol || '').toLowerCase();
          const c6 = String(it.code || sym.slice(2)).padStart(6, '0');
          if (!tickAt && it.ticktime) tickAt = String(it.ticktime);
          return {
            rank: idx + 1,
            code6: c6,
            std_code: sym ? sym.toUpperCase() : '',
            name: String(it.name || '').replace(/\s+/g, ''),
            close: Math.round(Number(it.trade || 0) * 100) / 100,
            pct: Math.round(Number(it.changepercent || 0) * 100) / 100,
            amount_yi: Math.round((Number(it.amount || 0) / 1e8) * 100) / 100,
            vol_wanshou: Math.round((Number(it.volume || 0) / 1e6) * 10) / 10,
            turnover_rate: it.turnoverratio != null ? Math.round(Number(it.turnoverratio) * 100) / 100 : null,
            pe_live: (it.per != null && Number(it.per) > 0) ? Math.round(Number(it.per) * 10) / 10 : null,
            industry_live: ''
          };
        });
      }
    }
  } catch (_) {}

  if (!rawRows) {
    try {
      const r = await _liveFetchWithTimeout(`https://push2.eastmoney.com/api/qt/clist/get?pn=1&pz=30&po=1&np=1&ut=bd1d9ddb04089700cf9c27f6f7426281&fltt=2&invt=2&fid=f6&fs=m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23,m:0+t:81+s:2048&fields=f12,f13,f14,f2,f3,f5,f6,f8,f9,f100&_=${Date.now()}`, 3200);
      if (r && r.ok) {
        const j = await r.json();
        const diff = (j && j.data && j.data.diff) || [];
        if (diff.length >= 10) {
          rawRows = diff.map((it, idx) => {
            const c6 = String(it.f12 || '').padStart(6, '0');
            const mkt = Number(it.f13) === 1 ? 'SH' : 'SZ';
            return {
              rank: idx + 1,
              code6: c6,
              std_code: mkt + c6,
              name: String(it.f14 || '').replace(/\s+/g, ''),
              close: Math.round(Number(it.f2 || 0) * 100) / 100,
              pct: Math.round(Number(it.f3 || 0) * 100) / 100,
              amount_yi: Math.round((Number(it.f6 || 0) / 1e8) * 100) / 100,
              vol_wanshou: Math.round((Number(it.f5 || 0) / 10000) * 10) / 10,
              turnover_rate: it.f8 != null ? Math.round(Number(it.f8) * 100) / 100 : null,
              pe_live: (it.f9 != null && Number(it.f9) > 0) ? Math.round(Number(it.f9) * 10) / 10 : null,
              industry_live: String(it.f100 || '')
            };
          });
        }
      }
    } catch (_) {}
  }

  if (!rawRows || !rawRows.length || !STATE.data) return false;
  const metaMap = STATE.staticStockMeta || {};
  const merged = rawRows.map(r => {
    const m = metaMap[r.code6] || {};
    const extMa20 = (m._ma20 && r.close > 0) ? Math.round((r.close / m._ma20 - 1) * 1000) / 10 : null;
    const isZt = (r.code6.startsWith('30') || r.code6.startsWith('68')) ? r.pct >= 19.8 : (r.code6.startsWith('8') || r.code6.startsWith('92') ? r.pct >= 29.5 : r.pct >= 9.85);
    return {
      ...m,
      rank: r.rank,
      code6: r.code6,
      std_code: r.std_code || m.std_code || '',
      name: r.name,
      industry: r.industry_live || m.industry || 'A股核心',
      close: r.close,
      pct: r.pct,
      amount_yi: r.amount_yi,
      vol_wanshou: r.vol_wanshou,
      turnover_rate: r.turnover_rate,
      pe_ttm: m.pe_ttm != null ? m.pe_ttm : r.pe_live,
      ext_ma20_pct: extMa20,
      in_zt: isZt,
      zt_stat: isZt ? '涨停' : '',
      is_live_new: !m._wasTopAmt
    };
  });

  STATE.data.top_amount = merged;
  STATE.data.top30_trend = merged.filter(r => r.mtp || ((r.rps50 || 0) >= 85 && (r.rps120 || 0) >= 85)).slice(0, 12);
  STATE.amtIsLive = true;
  STATE.amtLiveAt = tickAt || getCNNow().hms;
  if (STATE.liveTradeDate) STATE.amtLiveDate = STATE.liveTradeDate;
  return true;
}

/* ================= 3. P1 全市场实时涨跌家数 + 涨跌停统计 (腾讯 zhishu + push2ex) ================= */
async function fetchLiveMarketBreadth() {
  try {
    const ts = Date.now();
    const d8 = STATE.liveTradeDate || getCNNow().ymd;
    const [rSh, rSz, rZt, rDt, rZb] = await Promise.all([
      _liveFetchJson(`https://ifzq.gtimg.cn/appstock/app/minute/query?code=sh000001&_=${ts}`, 3600),
      _liveFetchJson(`https://ifzq.gtimg.cn/appstock/app/minute/query?code=sz399106&_=${ts}`, 3600),
      _liveFetchJson(`https://push2ex.eastmoney.com/getTopicZTPool?ut=${EM_UT}&dpt=wz.ztzt&Pageindex=0&pagesize=1&sort=fbt:asc&date=${d8}&_=${ts}`, 2800),
      _liveFetchJson(`https://push2ex.eastmoney.com/getTopicDTPool?ut=${EM_UT}&dpt=wz.ztzt&Pageindex=0&pagesize=1&sort=fund:asc&date=${d8}&_=${ts}`, 2800),
      _liveFetchJson(`https://push2ex.eastmoney.com/getTopicZBPool?ut=${EM_UT}&dpt=wz.ztzt&Pageindex=0&pagesize=1&sort=zdp:desc&date=${d8}&_=${ts}`, 2800)
    ]);
    const shZ = (rSh && rSh.data && rSh.data.sh000001 && rSh.data.sh000001.qt && rSh.data.sh000001.qt.zhishu) || [];
    const szZ = (rSz && rSz.data && rSz.data.sz399106 && rSz.data.sz399106.qt && rSz.data.sz399106.qt.zhishu) || [];
    const up = (Number(shZ[2] || 0) + Number(szZ[2] || 0));
    const flat = (Number(shZ[3] || 0) + Number(szZ[3] || 0));
    const down = (Number(shZ[4] || 0) + Number(szZ[4] || 0));
    const total = up + flat + down;
    if (total < 500) return false;
    const zt = (rZt && rZt.data && rZt.data.tc != null) ? Number(rZt.data.tc) : null;
    const dt = (rDt && rDt.data && rDt.data.tc != null) ? Number(rDt.data.tc) : null;
    const zb = (rZb && rZb.data && rZb.data.tc != null) ? Number(rZb.data.tc) : null;
    STATE.liveBreadth = {
      up, flat, down, total,
      redRatePct: Math.round((up / total) * 1000) / 10,
      zt, dt, zb,
      updatedAt: getCNNow().hms.slice(0, 5)
    };
    STATE.lastBreadthTs = Date.now();
    return true;
  } catch (_) {
    return false;
  }
}

/* ================= 4. P0 盘中实时热点概念板块 (新浪 JSONP 零跨域) ================= */
function fetchLiveConceptPlates() {
  return new Promise(resolve => {
    try {
      const old = document.getElementById('sinaConceptScript');
      if (old) old.remove();
      const s = document.createElement('script');
      s.id = 'sinaConceptScript';
      s.charset = 'gbk';
      s.async = true;
      s.src = `https://vip.stock.finance.sina.com.cn/q/view/newFLJK.php?param=class&_=${Date.now()}`;
      const timer = setTimeout(() => resolve(false), 6000);
      s.onload = () => {
        clearTimeout(timer);
        try {
          const raw = window.S_Finance_bankuai_class;
          if (!raw || typeof raw !== 'object') return resolve(false);
          const staticByName = {};
          ((STATE.data && STATE.data.concept_plates) || []).forEach(p => {
            if (p && p.name) staticByName[p.name] = p;
          });
          const list = [];
          Object.values(raw).forEach(val => {
            const p = String(val || '').split(',');
            if (p.length < 13) return;
            const name = p[1].trim();
            const pct = Number(p[5]);
            const leadRaw = String(p[8] || '').trim();
            const leadCode = leadRaw.replace(/^[a-z]{2}/i, '');
            const leadName = (p[12] || '').trim();
            const leadPct = Number(p[9]);
            if (!name || isNaN(pct)) return;
            const ref = staticByName[name];
            list.push({
              name,
              pct: Math.round(pct * 100) / 100,
              count: Number(p[2] || 0),
              lead_code: /^\d{6}$/.test(leadCode) ? leadCode : '',
              lead_name: leadName,
              lead_pct: isNaN(leadPct) ? null : Math.round(leadPct * 100) / 100,
              etf_code: ref ? ref.etf_code : '',
              etf_pct: ref ? ref.etf_pct : null
            });
          });
          if (list.length >= 6) {
            list.sort((a, b) => b.pct - a.pct);
            STATE.liveConcepts = list.slice(0, 12).map((x, idx) => ({ ...x, rank: idx + 1 }));
            STATE.lastConceptTs = Date.now();
            return resolve(true);
          }
        } catch (_) {}
        resolve(false);
      };
      s.onerror = () => { clearTimeout(timer); resolve(false); };
      document.head.appendChild(s);
    } catch (_) {
      resolve(false);
    }
  });
}

/* ================= 5. 国家队 10 大宽基 ETF 分时脉冲 (腾讯主源 + 东财备源) ================= */
async function refreshNationalTeamMinute(silent) {
  const btn = $('ntRefreshBtn');
  if (btn && !silent) { btn.textContent = '⟳ 直连拉取中…'; btn.disabled = true; }
  try {
    const fetchOneNt = async m => {
      // 优先走独立子域 ifzq.gtimg.cn，避免挤占个股看图抽屉 web.ifzq.gtimg.cn 的浏览器 6 连接池
      for (const host of ['https://ifzq.gtimg.cn', 'https://web.ifzq.gtimg.cn']) {
        try {
          const j = await _liveFetchJson(`${host}/appstock/app/minute/query?code=${m.tx}&_=${Date.now()}`, 3500);
          const node = j && j.data && j.data[m.tx];
          const rows = (node && node.data && node.data.data) || [];
          const td = String((node && node.data && node.data.date) || '');
          const qtArr = (node && node.qt && node.qt[m.tx]) || [];
          const pre = Number(qtArr[4] || 0);
          if (rows.length >= 2) {
            const times = [], amts = [], prices = [], pcts = [];
            let prevCum = 0;
            rows.forEach(row => {
              const p = String(row).trim().split(/\s+/);
              if (p.length < 4) return;
              const tRaw = p[0];
              if (/^\d{4}$/.test(tRaw) && (tRaw < '0930' || tRaw > '1500')) return;
              const tm = tRaw.length === 4 ? `${tRaw.slice(0,2)}:${tRaw.slice(2,4)}` : tRaw;
              if (tm > '11:30' && tm < '13:00') return;
              const px = Number(p[1] || 0);
              const cumAmt = Number(p[3] || 0);
              const delta = Math.max(0, cumAmt - prevCum);
              prevCum = Math.max(prevCum, cumAmt);
              times.push(tm);
              prices.push(px);
              pcts.push(pre > 0 && px > 0 ? Math.round(((px - pre) / pre) * 10000) / 100 : 0);
              amts.push(delta / 1e8);
            });
            if (times.length) {
              const lastP = prices[prices.length - 1] || 0;
              const pct = pre > 0 ? Math.round((lastP - pre) / pre * 10000) / 100 : 0;
              return { ...m, trade_date: td, preClose: pre, close: lastP, pct, times, amts, pcts };
            }
          }
        } catch (_) {}
      }

      try {
        const url = `https://push2.eastmoney.com/api/qt/stock/trends2/get?fields1=f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f11,f12,f13&fields2=f51,f52,f53,f54,f55,f56,f57,f58&ndays=1&iscr=0&secid=${m.em}&_=${Date.now()}`;
        const j = await _liveFetchJson(url, 2600);
        const d = (j && j.data) || {};
        const tr = d.trends || [];
        if (tr.length < 2) return null;
        const pre = Number(d.preClose || 0);
        const times = [], amts = [], prices = [], pcts = [];
        const latestDay = String(tr[tr.length - 1].split(',')[0] || '').split(' ')[0];
        const td = latestDay.replace(/-/g, '');
        tr.forEach(row => {
          const p = row.split(',');
          const dtParts = String(p[0] || '').split(' ');
          if (latestDay && dtParts[0] !== latestDay) return;
          const tm = (dtParts[1] || '').slice(0, 5);
          if (!tm || tm < '09:30' || tm > '15:00' || (tm > '11:30' && tm < '13:00')) return;
          const px = Number(p[2] || 0);
          times.push(tm);
          prices.push(px);
          pcts.push(pre > 0 && px > 0 ? Math.round(((px - pre) / pre) * 10000) / 100 : 0);
          amts.push(Number(p[6] || 0) / 1e8);
        });
        if (!times.length) return null;
        const lastP = prices[prices.length - 1] || 0;
        const pct = pre > 0 ? Math.round((lastP - pre) / pre * 10000) / 100 : 0;
        return { ...m, trade_date: td, preClose: pre, close: lastP, pct, times, amts, pcts };
      } catch (_) { return null; }
    };

    // 分 4 组每组 6 只温和并发，彻底根除 24 路瞬时并发轰炸导致的连接重置与个股分时饿死
    const fetched = [];
    for (let i = 0; i < NT_LIVE_ETFS.length; i += 6) {
      const part = await Promise.all(NT_LIVE_ETFS.slice(i, i + 6).map(fetchOneNt));
      fetched.push(...part);
    }

    const rawValid = fetched.filter(Boolean);
    if (rawValid.length < 3) return false;
    // 严格锁定唯一最新交易日，杜绝跨日旧分时混入当天曲线
    const latestTd = rawValid.map(x => String(x.trade_date || '')).filter(Boolean).sort().pop() || '';
    const valid = latestTd ? rawValid.filter(x => !x.trade_date || x.trade_date === latestTd) : rawValid;
    if (valid.length < 3) return false;

    const timeSet = new Set();
    valid.forEach(x => (x.times || []).forEach(tm => {
      if (tm >= '09:30' && tm <= '15:00' && !(tm > '11:30' && tm < '13:00')) timeSet.add(tm);
    }));
    const baseTimes = Array.from(timeSet).sort();
    const tMap = {};
    baseTimes.forEach((t, i) => { tMap[t] = i; });
    const nT = baseTimes.length;
    if (nT < 2) return false;
    const agg = new Array(nT).fill(0);
    const pctNum = new Array(nT).fill(0);
    const pctDen = new Array(nT).fill(0);
    const medOf = arr => {
      const s = arr.filter(x => x > 0).sort((a, b) => a - b);
      return s.length ? s[Math.floor(s.length / 2)] : 0.001;
    };

    const mats = [];
    const cards = [];
    valid.forEach(r => {
      const arr = new Array(nT).fill(0);
      const pArr = new Array(nT).fill(null);
      r.times.forEach((tm, i) => {
        const idx = tMap[tm];
        if (idx != null) {
          arr[idx] = r.amts[i];
          if (r.pcts && r.pcts[i] != null) pArr[idx] = r.pcts[i];
        }
      });
      // 前向填充偶发缺秒的分时涨跌幅，保证合成曲线平滑无毛刺跳变
      let lastPctVal = pArr.find(v => v != null) ?? 0;
      const tot = arr.reduce((a, b) => a + b, 0);
      const w = Math.max(0.2, tot);
      for (let i = 0; i < nT; i++) {
        agg[i] += arr[i];
        if (pArr[i] != null) lastPctVal = pArr[i];
        pctNum[i] += lastPctVal * w;
        pctDen[i] += w;
      }
      const med = Math.max(medOf(arr.slice(3)), 0.0005);
      mats.push({ r, arr, med });
      let spCnt = 0, spAmt = 0, pkI = nT > 3 ? 3 : 0;
      for (let i = (nT > 3 ? 3 : 0); i < nT; i++) {
        if (arr[i] > arr[pkI]) pkI = i;
        if (i >= 3 && arr[i] >= Math.max(med * 4.5, 0.35)) { spCnt++; spAmt += arr[i]; }
      }
      cards.push({
        code: r.code, name: r.short, full_name: r.full, group: r.group,
        close: Math.round(r.close * 1000) / 1000, pct: r.pct,
        total_amt_yi: Math.round(tot * 100) / 100,
        spike_mins: spCnt, spike_amt_yi: Math.round(spAmt * 100) / 100,
        peak_time: baseTimes[pkI] || '', peak_amt_yi: Math.round((arr[pkI] || 0) * 100) / 100,
        peak_ratio: Math.round(((arr[pkI] || 0) / med) * 10) / 10
      });
    });

    const aggPct = pctNum.map((num, i) => pctDen[i] > 0 ? Math.round((num / pctDen[i]) * 100) / 100 : 0);
    const topByMin = baseTimes.map((_, i) => {
      const top2 = mats
        .map(m => ({ n: m.r.short, v: m.arr[i] || 0 }))
        .filter(x => x.v >= 0.02)
        .sort((a, b) => b.v - a.v)
        .slice(0, 2);
      return top2.map(x => `${x.n} ${x.v.toFixed(2)}亿`).join(' · ');
    });

    const aggMed = Math.max(medOf(agg.slice(3)), 0.05);
    const flags = agg.map((v, i) => {
      if (i < 3) return 0;
      const singleExt = mats.some(m => m.arr[i] >= Math.max(m.med * 8.0, 1.5));
      return (v >= Math.max(aggMed * 3.2, 2.5) || singleExt) ? 1 : 0;
    });

    const groups = [];
    let cur = [];
    flags.forEach((f, i) => {
      if (f) {
        if (cur.length && i - cur[cur.length - 1] > 3) { groups.push(cur); cur = [i]; }
        else cur.push(i);
      }
    });
    if (cur.length) groups.push(cur);

    let pulseTot = 0;
    const waves = groups.map(g => {
      const sI = g[0], eI = g[g.length - 1];
      let wAmt = 0, pk = 0;
      for (let i = sI; i <= eI; i++) { wAmt += agg[i]; if (agg[i] > pk) pk = agg[i]; }
      pulseTot += wAmt;
      const leaders = mats.map(m => {
        let s = 0; for (let i = sI; i <= eI; i++) s += m.arr[i];
        return { name: m.r.short, group: m.r.group, amt_yi: Math.round(s * 100) / 100 };
      }).filter(x => x.amt_yi >= 0.5).sort((a, b) => b.amt_yi - a.amt_yi).slice(0, 3);
      return {
        start: baseTimes[sI], end: baseTimes[eI], mins: eI - sI + 1,
        amt_yi: Math.round(wAmt * 100) / 100, peak_yi: Math.round(pk * 100) / 100,
        peak_ratio: Math.round((pk / aggMed) * 10) / 10, leaders
      };
    }).sort((a, b) => b.amt_yi - a.amt_yi);

    const totalAll = Math.round(agg.reduce((a, b) => a + b, 0) * 100) / 100;
    const sigLvl = (pulseTot >= 60 || waves.some(w => w.peak_yi >= 8)) ? 'strong' : ((pulseTot >= 18 || waves.length >= 2) ? 'moderate' : 'quiet');
    const sigLbl = sigLvl === 'strong' ? '🏛️ 强护盘脉冲（大哥明显出手）' : (sigLvl === 'moderate' ? '🟡 局部托底脉冲' : '⚪ 宽基成交常态（无明显脉冲）');

    if (!STATE.data) STATE.data = {};
    STATE.data.national_team = {
      ok: true, trade_date: latestTd || valid[0].trade_date, signal_level: sigLvl, signal_label: sigLbl,
      total_amt_yi: totalAll, pulse_amt_yi: Math.round(pulseTot * 100) / 100,
      baseline_med_yi: Math.round(aggMed * 1000) / 1000, wave_count: waves.length,
      waves: waves.slice(0, 6), etfs: cards.sort((a, b) => b.total_amt_yi - a.total_amt_yi),
      times: baseTimes, agg_amt_yi: agg.map(v => Math.round(v * 1000) / 1000),
      agg_pct: aggPct, top_by_min: topByMin, spike_flags: flags
    };
    STATE.lastNtLiveTs = Date.now();
    return true;
  } catch (_) {
    return false;
  } finally {
    if (btn && !silent) { btn.textContent = '⟳ 盘中直连分时'; btn.disabled = false; }
  }
}

/* ================= 6. P1 个股/ETF/指数/行业板块 分时 & 60/120日/52周K线指标计算 ================= */
function enrichDailyKlineBars(rawBars, keepN) {
  const bars = (rawBars || []).map(b => ({
    date: String(b.date || ''),
    open: Number(b.open),
    close: Number(b.close),
    high: Number(b.high),
    low: Number(b.low),
    vol: Number(b.vol || 0)
  })).filter(b => b.close > 0);
  if (bars.length < 5) return null;

  const ma = (period, idx) => {
    if (idx + 1 < period) return null;
    let sum = 0;
    for (let j = idx - period + 1; j <= idx; j++) sum += bars[j].close;
    return sum / period;
  };
  const calcEmaArr = (vals, span) => {
    const k = 2 / (span + 1);
    const out = new Array(vals.length);
    let prev = vals[0] || 0;
    out[0] = prev;
    for (let i = 1; i < vals.length; i++) {
      prev = vals[i] * k + prev * (1 - k);
      out[i] = prev;
    }
    return out;
  };
  const closes = bars.map(b => b.close);
  const ema12 = calcEmaArr(closes, 12);
  const ema13 = calcEmaArr(closes, 13);
  const ema26 = calcEmaArr(closes, 26);
  const dif = closes.map((_, i) => ema12[i] - ema26[i]);
  const dea = calcEmaArr(dif, 9);
  const hist = dif.map((d, i) => d - dea[i]);

  const trArr = bars.map((b, i) => {
    if (i === 0) return Math.max(0.0001, b.high - b.low);
    const pc = bars[i - 1].close;
    return Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
  });
  const atr14 = new Array(bars.length);
  atr14[0] = trArr[0];
  for (let i = 1; i < bars.length; i++) {
    atr14[i] = (atr14[i - 1] * 13 + trArr[i]) / 14;
  }
  const rawFi = bars.map((b, i) => (i === 0 ? 0 : (b.close - bars[i - 1].close) * (b.vol || 0)));
  const fi13 = calcEmaArr(rawFi, 13);

  bars.forEach((b, i) => {
    b.ma10 = ma(10, i);
    b.ma20 = ma(20, i);
    b.ma50 = ma(50, i);
    b.ma150 = ma(150, i);
    b.ma200 = ma(200, i);
    b.ema13 = ema13[i];
    b.ema26 = ema26[i];
    b.atr14 = atr14[i];
    b.atrUp2 = ema26[i] + 2 * atr14[i];
    b.atrLo2 = Math.max(0.001, ema26[i] - 2 * atr14[i]);
    b.macdDif = dif[i];
    b.macdDea = dea[i];
    b.macdHist = hist[i];
    b.fi13 = fi13[i];
    if (i === 0) {
      b.impulse = 'BLUE';
    } else {
      const eUp = ema13[i] > ema13[i - 1], eDn = ema13[i] < ema13[i - 1];
      const hUp = hist[i] > hist[i - 1], hDn = hist[i] < hist[i - 1];
      b.impulse = (eUp && hUp) ? 'GREEN' : ((eDn && hDn) ? 'RED' : 'BLUE');
    }
  });
  return keepN > 0 ? bars.slice(-keepN) : bars;
}

function buildWeeklyFromDaily(rawBars, keepN) {
  if (!Array.isArray(rawBars) || rawBars.length < 15) return null;
  const isoWeekKey = ds => {
    const dt = new Date(ds + 'T00:00:00Z');
    if (isNaN(dt.getTime())) return ds.slice(0, 7);
    const day = dt.getUTCDay() || 7;
    dt.setUTCDate(dt.getUTCDate() + 4 - day);
    const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
    const wk = Math.ceil((((dt - yearStart) / 86400000) + 1) / 7);
    return `${dt.getUTCFullYear()}-W${String(wk).padStart(2, '0')}`;
  };
  const wbars = [];
  let curKey = null, cur = null;
  rawBars.forEach(b => {
    if (!(b.close > 0)) return;
    const wk = isoWeekKey(b.date);
    if (wk !== curKey) {
      if (cur) wbars.push(cur);
      curKey = wk;
      cur = { date: b.date, open: b.open, high: b.high, low: b.low, close: b.close, vol: b.vol || 0 };
    } else {
      cur.date = b.date;
      cur.high = Math.max(cur.high, b.high);
      cur.low = Math.min(cur.low, b.low);
      cur.close = b.close;
      cur.vol += (b.vol || 0);
    }
  });
  if (cur) wbars.push(cur);
  if (wbars.length < 8) return null;
  const wma = (p, idx) => {
    if (idx + 1 < p) return null;
    let s = 0;
    for (let j = idx - p + 1; j <= idx; j++) s += wbars[j].close;
    return s / p;
  };
  const wvma = (p, idx) => {
    if (idx + 1 < p) return null;
    let s = 0;
    for (let j = idx - p + 1; j <= idx; j++) s += (wbars[j].vol || 0);
    return s / p;
  };
  wbars.forEach((b, i) => {
    b.wma10 = wma(10, i);
    b.wma30 = wma(30, i);
    b.wvma20 = wvma(20, i);
    b.volRatio20 = (b.wvma20 && b.wvma20 > 0) ? +(b.vol / b.wvma20).toFixed(2) : null;
  });
  return keepN > 0 ? wbars.slice(-keepN) : wbars;
}

async function fetchSectorChartData(industry) {
  const key = 'SEC:' + industry;
  if (STATE.chart.cache[key]) return STATE.chart.cache[key];

  if (!STATE.chart.sectorShard) {
    const resp = await fetch(`./data/static_sector_klines.json?_=${Date.now()}`, { cache: 'no-cache' });
    if (!resp.ok) throw new Error('行业K线数据包暂未生成（HTTP ' + resp.status + '）');
    STATE.chart.sectorShard = await resp.json();
  }
  const shard = STATE.chart.sectorShard;
  const dates = (shard && shard.dates) || [];
  const rows = (shard && shard.sectors && shard.sectors[industry]) || null;
  if (!Array.isArray(rows) || rows.length < 5 || dates.length !== rows.length) {
    throw new Error(`未找到「${industry}」的行业等权K线数据`);
  }
  const rawBars = rows.map((r, i) => ({
    date: dates[i],
    open: Number(r[0]),
    high: Number(r[1]),
    low: Number(r[2]),
    close: Number(r[3]),
    vol: Number(r[4] || 0)
  }));
  const allEnriched = enrichDailyKlineBars(rawBars, 0) || [];
  const packed = {
    ts: Date.now(),
    asOfDate: shard.as_of_date || '',
    klineData: allEnriched.slice(-60),
    klineData120: allEnriched.slice(-120),
    weeklyData: buildWeeklyFromDaily(rawBars, 52)
  };
  STATE.chart.cache[key] = packed;
  return packed;
}

function _extractMinutePayloadNode(j, tx) {
  const mNode = j && j.data && j.data[tx];
  if (!mNode) return null;
  // 标准当日 1 分钟接口: mNode.data.data = ["0930 ...", ...]
  if (mNode.data && Array.isArray(mNode.data.data) && mNode.data.data.length >= 2) {
    return { rows: mNode.data.data, date: String(mNode.data.date || ''), qt: (mNode.qt && mNode.qt[tx]) || [] };
  }
  // 5日分时独立备用网关 (/appstock/app/day/query): mNode.data = [{ date: "20261230", data: [...] }, ...]
  if (Array.isArray(mNode.data) && mNode.data.length && mNode.data[0] && Array.isArray(mNode.data[0].data) && mNode.data[0].data.length >= 2) {
    return { rows: mNode.data[0].data, date: String(mNode.data[0].date || ''), qt: (mNode.qt && mNode.qt[tx]) || [] };
  }
  return null;
}

async function _fetchMinuteMultiSource(tx) {
  const t = Date.now();
  // 通道 1: web.ifzq 主网关
  let j = await _liveFetchJson(`https://web.ifzq.gtimg.cn/appstock/app/minute/query?code=${tx}&_=${t}`, 3200);
  let hit = _extractMinutePayloadNode(j, tx);
  if (hit) return { ...hit, source: '腾讯主源直连' };

  // 通道 2: ifzq 独立子域连接池
  j = await _liveFetchJson(`https://ifzq.gtimg.cn/appstock/app/minute/query?code=${tx}&_=${t + 1}`, 3200);
  hit = _extractMinutePayloadNode(j, tx);
  if (hit) return { ...hit, source: '腾讯备域直连' };

  // 通道 3: 5日分时独立后端服务 (/appstock/app/day/query，彻底绕开 /minute/query 路径限流)
  j = await _liveFetchJson(`https://web.ifzq.gtimg.cn/appstock/app/day/query?code=${tx}&_=${t + 2}`, 3800);
  hit = _extractMinutePayloadNode(j, tx);
  if (hit) return { ...hit, source: '腾讯5日分时备源' };

  // 通道 4: 零跨域 <script> JSONP 兜底（绕过浏览器 fetch 拦截插件或代理 CORS 异常）
  j = await _fetchTencentVarJsonp(`https://ifzq.gtimg.cn/appstock/app/minute/query?code=${tx}`, '_radar_min', 4200);
  hit = _extractMinutePayloadNode(j, tx);
  if (hit) return { ...hit, source: '腾讯JSONP应急通道' };

  return null;
}

async function _fetchKlineMultiSource(tx, period, count) {
  const t = Date.now();
  const q = `param=${tx},${period},,,${count},qfq`;
  let j = await _liveFetchJson(`https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?${q}&_=${t}`, 3600);
  if (j && j.data && j.data[tx]) return j;
  j = await _liveFetchJson(`https://ifzq.gtimg.cn/appstock/app/fqkline/get?${q}&_=${t + 1}`, 3600);
  if (j && j.data && j.data[tx]) return j;
  return await _fetchTencentVarJsonp(`https://ifzq.gtimg.cn/appstock/app/fqkline/get?${q}`, `_radar_k_${period}`, 4200);
}

async function fetchStockChartData(code6, tsCode) {
  const c6 = String(code6 || '').padStart(6, '0');
  const isIdx = /^(399001|399006|399106|399300|899050)$/.test(c6)
    || (tsCode && /^(000001|000016|000300|000510|000688|000852|000905|000985)\.SH$/i.test(tsCode));
  const tx = _txCodeOf(c6, tsCode, isIdx);
  const cached = STATE.chart.cache[tx];
  // 仅当分时与日K均完整有效时才命中缓存，绝不缓存半残空结果！
  if (cached && cached.minData && cached.klineData && (Date.now() - cached.ts < 15000)) {
    return cached;
  }

  const [minHit, rK, rW, qSnapMap] = await Promise.all([
    _fetchMinuteMultiSource(tx),
    _fetchKlineMultiSource(tx, 'day', 240),
    _fetchKlineMultiSource(tx, 'week', 90),
    fetchTencentBatchQuotes([tx])
  ]);

  const snap = qSnapMap && qSnapMap.get(tx);
  if (snap) {
    applyBatchQuotesToState(qSnapMap);
  }

  let minData = null;
  if (minHit && Array.isArray(minHit.rows) && minHit.rows.length) {
    const qt = minHit.qt || [];
    const preClose = Number(qt[4] || (snap && snap.preClose) || 0);
    const name = qt[1] || (snap && snap.name) || '';
    const lastPx = Number(qt[3] || (snap && snap.price) || 0);
    const pct = qt[32] != null && qt[32] !== '' ? Number(qt[32]) : (snap ? snap.pct : 0);
    const high = Number(qt[33] || (snap && snap.high) || 0);
    const low = Number(qt[34] || (snap && snap.low) || 0);
    const amtWan = Number(qt[37] || 0);
    const turn = (qt[38] !== undefined && qt[38] !== '') ? Number(qt[38]) : (snap ? snap.turnover_rate : null);
    const rawPts = [];
    let prevVol = 0, prevAmt = 0;
    minHit.rows.forEach(row => {
      const p = String(row).trim().split(/\s+/);
      if (p.length < 3) return; // 兼容北交所3列格式(无成交额列)
      const tRaw = p[0];
      if (/^\d{4}$/.test(tRaw) && tRaw > '1500') return; // 剔除15:05-15:30盘后定价平线
      const tm = tRaw.length === 4 ? `${tRaw.slice(0,2)}:${tRaw.slice(2,4)}` : tRaw;
      const px = Number(p[1] || 0);
      if (!(px > 0)) return;
      const cumVol = Number(p[2] || 0);
      const cumAmt = p.length >= 4 ? Number(p[3] || 0) : 0;
      const dVol = Math.max(0, cumVol - prevVol);
      const dAmt = Math.max(0, cumAmt - prevAmt);
      prevVol = Math.max(prevVol, cumVol);
      prevAmt = Math.max(prevAmt, cumAmt);
      rawPts.push({ tm, px, cumVol, cumAmt, dVol, dAmt });
    });

    // 自动校准成交量单位：科创板(688/689)为“股”(div=1)，主板/创业板/ETF为“手”(div=100)，指数自动剔除VWAP
    let vwapDiv = null;
    if (!isIdx && rawPts.length) {
      const samples = rawPts.filter(r => r.px > 0 && r.cumVol > 0 && r.cumAmt > 0);
      if (samples.length) {
        const picks = [
          samples[Math.floor(samples.length * 0.2)],
          samples[Math.floor(samples.length * 0.5)],
          samples[samples.length - 1]
        ].filter(Boolean);
        const avgErr = div => picks.reduce((s, r) => s + Math.abs((r.cumAmt / (r.cumVol * div)) - r.px) / r.px, 0) / picks.length;
        const err1 = avgErr(1);
        const err100 = avgErr(100);
        if (err1 < err100 && err1 < 0.25) vwapDiv = 1;
        else if (err100 <= err1 && err100 < 0.25) vwapDiv = 100;
      }
    }

    let runMinPx = Infinity, runMaxPx = -Infinity;
    let runPxVol = 0, runVol = 0;
    const pts = rawPts.map(r => {
      if (r.px < runMinPx) runMinPx = r.px;
      if (r.px > runMaxPx) runMaxPx = r.px;
      runPxVol += r.px * r.dVol;
      runVol += r.dVol;
      let vwap = null;
      if (!isIdx) {
        if (vwapDiv && r.cumVol > 0 && r.cumAmt > 0) {
          const v = r.cumAmt / (r.cumVol * vwapDiv);
          if (isFinite(v) && v >= runMinPx * 0.94 && v <= runMaxPx * 1.06) vwap = v;
        } else if (!vwapDiv && r.cumAmt === 0 && runVol > 0) {
          const v = runPxVol / runVol;
          if (isFinite(v) && v >= runMinPx * 0.98 && v <= runMaxPx * 1.02) vwap = v;
        }
      }
      return { tm: r.tm, px: r.px, dVol: r.dVol, dAmt: r.dAmt, vwap };
    });

    const calcAmtYi = amtWan > 0 ? (Math.round((amtWan / 10000) * 100) / 100) : (snap ? snap.amount_yi : (prevAmt > 0 ? Math.round((prevAmt / 1e8) * 100) / 100 : null));
    minData = {
      date: String(minHit.date || (snap && snap.tradeDate) || ''),
      source: minHit.source || '腾讯直连',
      name,
      preClose,
      lastPx: lastPx || (pts.length ? pts[pts.length - 1].px : 0),
      pct,
      high: high > 0 ? high : (isFinite(runMaxPx) ? runMaxPx : 0),
      low: low > 0 ? low : (isFinite(runMinPx) ? runMinPx : 0),
      amount_yi: calcAmtYi,
      turn,
      pts,
      isIdx
    };
  }

  let klineData = null;
  const kNode = rK && rK.data && rK.data[tx];
  const rawBars = kNode && (kNode.qfqday || kNode.day);
  if (Array.isArray(rawBars) && rawBars.length >= 5) {
    const parsedBars = rawBars.map(b => ({
      date: String(b[0] || ''),
      open: Number(b[1]),
      close: Number(b[2]),
      high: Number(b[3]),
      low: Number(b[4]),
      vol: Number(b[5] || 0)
    }));
    klineData = enrichDailyKlineBars(parsedBars, 60);
  }

  // 解析周 K 线（近 52 周展示，用完整 ~90 周预热计算斯泰恩 10 周神奇均线 & 30 周长底均线 & 20 周均量）
  let weeklyData = null;
  const wNode = rW && rW.data && rW.data[tx];
  const rawW = wNode && (wNode.qfqweek || wNode.week);
  if (Array.isArray(rawW) && rawW.length >= 12) {
    const wbars = rawW.map(b => ({
      date: String(b[0] || ''),
      open: Number(b[1]),
      close: Number(b[2]),
      high: Number(b[3]),
      low: Number(b[4]),
      vol: Number(b[5] || 0)
    })).filter(b => b.close > 0);
    const wma = (p, idx) => {
      if (idx + 1 < p) return null;
      let s = 0;
      for (let j = idx - p + 1; j <= idx; j++) s += wbars[j].close;
      return s / p;
    };
    const wvma = (p, idx) => {
      if (idx + 1 < p) return null;
      let s = 0;
      for (let j = idx - p + 1; j <= idx; j++) s += (wbars[j].vol || 0);
      return s / p;
    };
    wbars.forEach((b, i) => {
      b.wma10 = wma(10, i);
      b.wma30 = wma(30, i);
      b.wvma20 = wvma(20, i);
      b.volRatio20 = (b.wvma20 && b.wvma20 > 0) ? +(b.vol / b.wvma20).toFixed(2) : null;
    });
    weeklyData = wbars.slice(-52);
  }

  const packed = { ts: Date.now(), tx, minData, klineData, weeklyData };
  if (minData && minData.pts && minData.pts.length >= 2 && klineData && klineData.length >= 5) {
    STATE.chart.cache[tx] = packed;
  } else {
    delete STATE.chart.cache[tx];
  }
  return packed;
}

/* ================= A 股 240 分钟 U 型分时累计成交比例与盘中预计量比区间 ================= */
function estimateIntradayVolProjection(curAmtYi, baseAmt50Yi) {
  if (!(curAmtYi > 0) || !(baseAmt50Yi > 0)) return null;
  const elapsed = _elapsedTradingMinutesCN();
  if (elapsed <= 0 || elapsed >= 238) {
    const r = +(curAmtYi / baseAmt50Yi).toFixed(2);
    return { projRatio: r, loRatio: r, hiRatio: r, confirmed: true, text: `量比50d ${r.toFixed(2)}×` };
  }
  // A 股 U 型分时成交占比经验折线节点（开盘 30m 占 ~24%，午盘平缓，尾盘 30m 放量 ~18%）
  const knots = [
    [0, 0.01], [15, 0.14], [30, 0.24], [60, 0.39], [90, 0.50],
    [120, 0.59], [150, 0.68], [180, 0.77], [210, 0.86], [225, 0.92], [240, 1.00]
  ];
  let frac = 0.5;
  for (let i = 1; i < knots.length; i++) {
    if (elapsed <= knots[i][0]) {
      const [m0, f0] = knots[i - 1], [m1, f1] = knots[i];
      frac = f0 + ((elapsed - m0) / Math.max(1, m1 - m0)) * (f1 - f0);
      break;
    }
  }
  frac = Math.max(0.06, Math.min(1.0, frac));
  const mid = curAmtYi / (frac * baseAmt50Yi);
  // 随已交易时间越长，预测不确定区间自然收窄（开盘初 ±22%，尾盘 ±6%）
  const unc = Math.max(0.06, 0.24 * (1 - elapsed / 240));
  return {
    projRatio: +mid.toFixed(2),
    loRatio: +(mid * (1 - unc)).toFixed(2),
    hiRatio: +(mid * (1 + unc)).toFixed(2),
    confirmed: false,
    text: `预计50d量 ${mid.toFixed(2)}× (${(mid * (1 - unc)).toFixed(1)}~${(mid * (1 + unc)).toFixed(1)}×)`
  };
}

/* ================= 7. 全站行情代码收集与统一状态回填 ================= */
function collectAllLiveTxCodes() {
  const set = new Set([
    'sh000001', 'sz399001', 'sz399106', 'sh000300',
    'sh000510', 'sh000905', 'sh000852', 'sh000016',
    'sz399006', 'sh000688'
  ]);
  const d = STATE.data || {};
  ((d.industry_etf_rps && d.industry_etf_rps.rows) || []).forEach(r => set.add(_txCodeOf(r.code6, r.ts_code, false)));
  const buckets = (d.dual_engine && d.dual_engine.buckets) || {};
  Object.values(buckets).forEach(arr => (arr || []).forEach(r => set.add(_txCodeOf(r.code6, r.ts_code, false))));
  ((d.dual_engine && d.dual_engine.stine_superstocks && d.dual_engine.stine_superstocks.rows) || []).forEach(r => set.add(_txCodeOf(r.code6, r.ts_code, false)));
  ((d.dual_engine && d.dual_engine.accum_reappear_top) || []).forEach(r => set.add(_txCodeOf(r.code6, r.ts_code, false)));
  ((d.tianjie_defensive && d.tianjie_defensive.top16) || []).forEach(r => set.add(_txCodeOf(r.code6, r.ts_code, false)));
  ((d.etf_rotation && d.etf_rotation.rows) || []).forEach(r => set.add(_txCodeOf(r.code6, r.ts_code, false)));
  (d.concept_plates || []).forEach(p => { if (p.etf_code) set.add(_txCodeOf(p.etf_code, null, false)); });
  const z = d.zsetf || {};
  ['top_inflow_1d', 'contrarian_buy_1d', 'top_outflow_1d', 'top_inflow_5d', 'top_inflow_20d'].forEach(k => {
    (z[k] || []).forEach(r => set.add(_txCodeOf(r.code6, r.ts_code, false)));
  });
  if (typeof getActivePrivateBundle === 'function') {
    const priv = getActivePrivateBundle();
    ((priv.portfolio && priv.portfolio.holdings) || []).forEach(h => set.add(_txCodeOf(h.code, h.ts_code, false)));
  }
  (STATE.watchlist || []).forEach(w => set.add(_txCodeOf(w.code6, null, false)));
  set.delete('');
  return Array.from(set);
}

function applyBatchQuotesToState(qMap) {
  if (!qMap || !qMap.size) return 0;
  let updated = 0;
  const d = STATE.data;
  const qByCode = new Map();
  let newestDate = '';
  qMap.forEach(q => {
    qByCode.set(q.code6, q);
    if (q.tradeDate && q.tradeDate > newestDate) newestDate = q.tradeDate;
    STATE.liveQuotes[q.code6] = {
      name: q.name,
      price: q.price,
      preClose: q.preClose,
      high: q.high != null ? q.high : (STATE.liveQuotes[q.code6] && STATE.liveQuotes[q.code6].high),
      low: q.low != null ? q.low : (STATE.liveQuotes[q.code6] && STATE.liveQuotes[q.code6].low),
      pct: q.pct,
      amount_yi: q.amount_yi,
      turnover_rate: q.turnover_rate,
      tradeDate: q.tradeDate,
      tickTime: q.tickTime
    };
    updated++;
  });
  if (newestDate) STATE.liveTradeDate = newestDate;
  if (!d) return updated;

  // 1. 深证综指中期信号哨兵 (sz399106)
  const q399 = qMap.get('sz399106');
  if (q399 && q399.price > 500 && d.tao_mid_monitor) {
    const tm = d.tao_mid_monitor;
    const liveC = q399.price;
    const kl = Number(tm.key_level || 2100);
    tm.close = Math.round(liveC * 100) / 100;
    tm.pct_chg = q399.pct;
    tm.dist_pt = Math.round((kl - liveC) * 100) / 100;
    tm.dist_pct = Math.round((kl / liveC - 1) * 10000) / 100;
    const klInt = Math.round(kl);
    tm.triggered = liveC >= kl && (tm.ma50 == null || liveC >= Number(tm.ma50));
    tm.near_trigger = !tm.triggered && tm.dist_pct <= 1.8;
    tm.headline = tm.triggered
      ? `🚨 盘中已站上 ${klInt} 关口！深证综指实时 ${tm.close.toFixed(2)} (${fPct(tm.pct_chg)})`
      : (tm.near_trigger
        ? `⚡ 盘中逼近 ${klInt} 中期分水岭（现 ${tm.close.toFixed(2)}，仅差 +${tm.dist_pct.toFixed(2)}%）`
        : `⏳ 期待指数中期信号 · 深证综指实时 ${tm.close.toFixed(2)}（距 ${klInt} 差 +${tm.dist_pct.toFixed(2)}%）`);
    if (tm.checks && tm.checks.length >= 3) {
      if (tm.ma20 != null) tm.checks[0].passed = liveC >= Number(tm.ma20);
      if (tm.w_ma10 != null) tm.checks[1].passed = liveC >= Number(tm.w_ma10);
      tm.checks[2].passed = liveC >= kl && (tm.ma50 == null || liveC >= Number(tm.ma50));
      tm.passed_count = tm.checks.filter(x => x.passed).length;
    }
    if (d.regime) d.regime.tao_399106_close = tm.close;
  }

  // 2. 六大策略指数 + 埃尔德八大宽基矩阵 + 两市实时成交额
  const reg = d.regime;
  if (reg && Array.isArray(reg.indices)) {
    reg.indices.forEach(ix => {
      const tx = _txCodeOf(String(ix.ts_code || '').split('.')[0], ix.ts_code, true);
      const q = qMap.get(tx);
      if (q) {
        ix.close = Math.round(q.price * 100) / 100;
        ix.pct_chg = q.pct;
      }
    });
  }
  const em = d.elder_market;
  if (em && Array.isArray(em.indices)) {
    em.indices.forEach(ix => {
      const tx = _txCodeOf(ix.code6 || String(ix.ts_code || '').split('.')[0], ix.ts_code, true);
      const q = qMap.get(tx);
      if (q) {
        ix.close = Math.round(q.price * 100) / 100;
        ix.pct_chg = q.pct;
        if (q.amount_yi > 0) ix.amount_yi = Math.round(q.amount_yi * 10) / 10;
        if (ix.ema26 && ix.atr14 > 0) {
          ix.atr_pos = Math.round(((q.price - ix.ema26) / ix.atr14) * 100) / 100;
        }
      }
    });
  }
  const qSh = qMap.get('sh000001');
  const qSz = qMap.get('sz399001');
  if (qSh && qSz && (qSh.amount_yi + qSz.amount_yi) > 100) {
    const curAmt = Math.round((qSh.amount_yi + qSz.amount_yi) * 10) / 10;
    STATE.marketLiveAmtYi = curAmt;
    const elapsed = _elapsedTradingMinutesCN();
    const ma20Amt = (reg && reg._ma20_amt_yi) ? reg._ma20_amt_yi : null;
    if (elapsed > 5 && elapsed < 238) {
      const frac = Math.min(1, Math.pow(elapsed / 240, 0.88));
      const est = Math.round(curAmt / Math.max(0.08, frac));
      STATE.marketEstAmtYi = est;
      STATE.marketLiveRatio = ma20Amt ? Math.round((est / ma20Amt) * 100) / 100 : null;
    } else {
      STATE.marketEstAmtYi = null;
      STATE.marketLiveRatio = ma20Amt ? Math.round((curAmt / ma20Amt) * 100) / 100 : null;
    }
  }

  // 3. 52 大行业 ETF + 同步回填行业板块关联 ETF
  const etfPctByCode = {};
  ((d.industry_etf_rps && d.industry_etf_rps.rows) || []).forEach(r => {
    const q = qByCode.get(r.code6);
    if (q) {
      r.close = Math.round(q.price * 1000) / 1000;
      r.pct = q.pct;
      if (q.amount_yi > 0) r.amount_yi = q.amount_yi;
      if (r._static_ma20) r.ext_ma20_pct = Math.round((q.price / r._static_ma20 - 1) * 1000) / 10;
      etfPctByCode[r.code6] = q.pct;
    }
  });
  ((d.sector_rps_radar && d.sector_rps_radar.rows) || []).forEach(s => {
    if (s.etf_code && etfPctByCode[s.etf_code] != null) s.etf_pct = etfPctByCode[s.etf_code];
  });

  // 4. 双引擎选股 (A轨 + B轨斯泰恩) + 蓄势重现榜
  const buckets = (d.dual_engine && d.dual_engine.buckets) || {};
  const _patchLiveCandidate = r => {
    const q = qByCode.get(r.code6);
    if (q) {
      r.close = Math.round(q.price * 100) / 100;
      r.pct_chg = q.pct;
      if (q.amount_yi > 0) r.amount_yi = q.amount_yi;
      if (q.turnover_rate != null) r.turnover_rate = q.turnover_rate;
      const base50 = Number(r.amt_ma50_yi || r.amt_ma20_yi || 0);
      if (q.amount_yi > 0 && base50 > 0) {
        r._projVol = estimateIntradayVolProjection(q.amount_yi, base50);
      }
      if (r.pivot_price && Number(r.pivot_price) > 0 && q.price > 0) {
        r.dist_from_pivot_pct = Math.round((q.price / Number(r.pivot_price) - 1) * 1000) / 10;
      }
    }
  };
  Object.values(buckets).forEach(arr => (arr || []).forEach(_patchLiveCandidate));
  ((d.dual_engine && d.dual_engine.stine_superstocks && d.dual_engine.stine_superstocks.rows) || []).forEach(_patchLiveCandidate);
  ((d.dual_engine && d.dual_engine.accum_reappear_top) || []).forEach(_patchLiveCandidate);

  // 5. ETF 轮动底仓
  ((d.etf_rotation && d.etf_rotation.rows) || []).forEach(r => {
    const q = qByCode.get(r.code6);
    if (q) {
      r.close = Math.round(q.price * 1000) / 1000;
      r.pct = q.pct;
      if (r.ma20 != null) r.above_ma20 = q.price >= Number(r.ma20);
    }
  });

  // 6. ZSETF 榜单行情价 & 成交额
  const z = d.zsetf || {};
  ['top_inflow_1d', 'contrarian_buy_1d', 'top_outflow_1d', 'top_inflow_5d', 'top_inflow_20d'].forEach(k => {
    (z[k] || []).forEach(r => {
      const q = qByCode.get(r.code6);
      if (q) {
        r.close = Math.round(q.price * 1000) / 1000;
        r.pct = q.pct;
        if (q.amount_yi > 0) r.amount_yi = q.amount_yi;
      }
    });
  });

  // 7. 热点概念关联 ETF 实时涨跌
  (d.concept_plates || []).forEach(p => {
    if (p.etf_code) {
      const q = qByCode.get(p.etf_code);
      if (q) p.etf_pct = q.pct;
    }
  });

  return updated;
}

/* ================= 8. P1 盘中止损 / 低吸 / 颈线突破预警引擎 + Web Audio ================= */
function playAlertBeep() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    [880, 1175].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t0 = ctx.currentTime + idx * 0.14;
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.exponentialRampToValueAtTime(0.09, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.13);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.14);
    });
  } catch (_) {}
}

function evaluateLiveAlerts() {
  const alerts = [];
  if (STATE.isArchiveView) {
    STATE.activeAlerts = [];
    if (typeof renderLiveAlertBar === 'function') renderLiveAlertBar();
    return;
  }

  // A. 深证综指 399106 站上动态中期颈线
  const tm = STATE.data && STATE.data.tao_mid_monitor;
  if (tm && tm.ok && tm.triggered) {
    alerts.push({
      key: `idx399106_bull_${Math.round(tm.key_level || 2100)}`,
      kind: 'gold',
      title: `🚨 深证综指已突破中期颈线 ${Math.round(tm.key_level || 2100)} 点`,
      detail: `实时 ${Number(tm.close).toFixed(2)} (${fPct(tm.pct_chg)})`,
      action: "openChartDrawer('399106','深证综指','399106.SZ',null)"
    });
  }

  // B. 已解锁实盘持仓：跌破生效止损或跌破 MA20
  if (typeof isPrivateLocked === 'function' && !isPrivateLocked() && typeof getActivePrivateBundle === 'function') {
    const holdings = (getActivePrivateBundle().portfolio && getActivePrivateBundle().portfolio.holdings) || [];
    holdings.forEach(h => {
      const lq = STATE.liveQuotes[h.code];
      if (!lq || !lq.price) return;
      const px = lq.price;
      const effStop = h.effective_stop != null ? Number(h.effective_stop) : (h.hard_stop != null ? Number(h.hard_stop) : null);
      const ma20 = h.ma20 != null ? Number(h.ma20) : null;
      if (effStop != null && px <= effStop) {
        alerts.push({
          key: `hold_stop_${h.code}`,
          kind: 'stop',
          title: `🛑 持仓触及止损：${h.name} (${h.code})`,
          detail: `现价 ¥${px.toFixed(px < 5 ? 3 : 2)} (${fPct(lq.pct)}) ≤ 止损 ¥${effStop.toFixed(effStop < 5 ? 3 : 2)}`,
          action: `openChartDrawer('${_jsArg(h.code)}','${_jsArg(h.name)}','${_jsArg(h.ts_code || '')}',${effStop})`
        });
      } else if (ma20 != null && px < ma20) {
        alerts.push({
          key: `hold_ma20_${h.code}`,
          kind: 'stop',
          title: `⚠️ 持仓跌破MA20：${h.name} (${h.code})`,
          detail: `现价 ¥${px.toFixed(px < 5 ? 3 : 2)} (${fPct(lq.pct)}) < MA20 ¥${ma20}`,
          action: `openChartDrawer('${_jsArg(h.code)}','${_jsArg(h.name)}','${_jsArg(h.ts_code || '')}',${ma20})`
        });
      }
    });
  }

  // C. 观察自选池：到达目标低吸价 / 向上突破中轴价(欧奈尔+4.5%黄金区) / 跌破预设止损价
  (STATE.watchlist || []).forEach(w => {
    const lq = STATE.liveQuotes[w.code6];
    if (!lq || !lq.price) return;
    const px = lq.price;
    const piv = w.pivotPrice != null ? Number(w.pivotPrice) : null;
    if (w.stopPrice != null && px <= Number(w.stopPrice)) {
      alerts.push({
        key: `watch_stop_${w.code6}`,
        kind: 'stop',
        title: `🛑 观察池破止损：${w.name || w.code6}`,
        detail: `现价 ¥${px.toFixed(px < 5 ? 3 : 2)} (${fPct(lq.pct)}) ≤ 止损 ¥${w.stopPrice}`,
        action: `openChartDrawer('${_jsArg(w.code6)}','${_jsArg(w.name || w.code6)}','',${Number(w.stopPrice)})`
      });
    } else if (piv != null && piv > 0 && px >= piv && px <= piv * 1.045) {
      const distP = ((px / piv - 1) * 100).toFixed(1);
      const sm = STATE.staticStockMeta[w.code6] || {};
      const base50 = Number(sm.amt_ma50_yi || sm.amt_ma20_yi || 0);
      const pv = (lq.amount_yi > 0 && base50 > 0) ? estimateIntradayVolProjection(lq.amount_yi, base50) : null;
      alerts.push({
        key: `watch_pivot_${w.code6}`,
        kind: 'gold',
        title: `🚀 突破中轴黄金买区：${w.name || w.code6}`,
        detail: `现价 ¥${px.toFixed(px < 5 ? 3 : 2)} (中轴¥${piv} +${distP}%)${pv ? ' · ' + pv.text : ''} · 宜14:30尾盘放量确认`,
        action: `openChartDrawer('${_jsArg(w.code6)}','${_jsArg(w.name || w.code6)}','',${w.stopPrice != null ? Number(w.stopPrice) : 'null'})`
      });
    } else if (w.buyPrice != null && px <= Number(w.buyPrice)) {
      alerts.push({
        key: `watch_buy_${w.code6}`,
        kind: 'buy',
        title: `🎯 观察池到达低吸区：${w.name || w.code6}`,
        detail: `现价 ¥${px.toFixed(px < 5 ? 3 : 2)} (${fPct(lq.pct)}) ≤ 目标 ¥${w.buyPrice}`,
        action: `openChartDrawer('${_jsArg(w.code6)}','${_jsArg(w.name || w.code6)}','',${w.stopPrice != null ? Number(w.stopPrice) : 'null'})`
      });
    }
  });

  const visible = alerts.filter(a => !STATE.dismissedAlertKeys[a.key]);
  const hasNewTrigger = visible.some(a => !STATE.alertedKeys[a.key]);
  visible.forEach(a => { STATE.alertedKeys[a.key] = true; });
  STATE.activeAlerts = visible;
  if (hasNewTrigger && STATE.alertSound && getMarketSessionCN() === 'trading') {
    playAlertBeep();
  }
  if (typeof renderLiveAlertBar === 'function') renderLiveAlertBar();
}

/* ================= 9. 全局调度器 & 状态栏联动 ================= */
function updateLiveStatusUI() {
  const btn = $('autoLiveBtn');
  const dot = $('autoLiveDot');
  const lbl = $('autoLiveLabel');
  if (!btn || !dot || !lbl) return;
  const sess = getMarketSessionCN();
  if (STATE.isArchiveView) {
    btn.className = 'live-pill-btn';
    dot.className = 'live-dot paused';
    lbl.innerHTML = '归档视图';
    return;
  }
  if (!STATE.autoLive) {
    btn.className = 'live-pill-btn';
    dot.className = 'live-dot paused';
    lbl.innerHTML = '自动已停';
    return;
  }
  const tShort = STATE.liveUpdatedAt ? STATE.liveUpdatedAt.slice(0, 5) : '';
  if (sess === 'trading') {
    btn.className = 'live-pill-btn active';
    dot.className = 'live-dot pulsing';
    lbl.innerHTML = `实时${tShort ? ' ' + tShort : ''}<span class="lp-txt-long"> · 15s</span>`;
  } else if (sess === 'noon_break') {
    btn.className = 'live-pill-btn synced';
    dot.className = 'live-dot';
    lbl.innerHTML = `午休${tShort ? ' ' + tShort : ''}`;
  } else {
    btn.className = 'live-pill-btn synced';
    dot.className = 'live-dot';
    lbl.innerHTML = tShort ? `最新 ${tShort}` : '自动实时';
  }
}

/* ================= 5b. 首页全市场今昨 242 分钟成交额实时对比 (腾讯 day/query JSONP 零 CORS) ================= */
function _buildStd242Minutes() {
  const out = [];
  for (let k = 0; k < 121; k++) {
    const m = 9 * 60 + 30 + k;
    out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  }
  for (let k = 0; k < 121; k++) {
    const m = 13 * 60 + k;
    out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  }
  return out;
}

async function refreshMarketIntradayTurnover(silent) {
  const btn = $('ovIntradayRefreshBtn');
  if (btn && !silent) { btn.textContent = '⟳ 拉取分时…'; btn.disabled = true; }
  try {
    const fetchIdx = async code => {
      for (const host of ['https://ifzq.gtimg.cn', 'https://web.ifzq.gtimg.cn']) {
        const j = await _fetchTencentVarJsonp(`${host}/appstock/app/day/query?code=${code}`, `__txDay_${code}`, 4500);
        const days = j && j.data && j.data[code] && j.data[code].data;
        if (Array.isArray(days) && days.length >= 2) {
          const out = {};
          days.forEach(dObj => {
            const d8 = String((dObj && dObj.date) || '').replace(/-/g, '').trim();
            if (!/^\d{8}$/.test(d8)) return;
            const rows = (dObj && dObj.data) || [];
            const tmap = {};
            rows.forEach(row => {
              const p = String(row).trim().split(/\s+/);
              if (p.length < 4) return;
              const tr = p[0];
              const tm = /^\d{4}$/.test(tr) ? `${tr.slice(0, 2)}:${tr.slice(2, 4)}` : tr.slice(0, 5);
              if (tm < '09:30' || tm > '15:00' || (tm > '11:30' && tm < '13:00')) return;
              const amtYi = Number(p[3] || 0) / 1e8;
              if (isFinite(amtYi) && amtYi >= 0) tmap[tm] = amtYi;
            });
            if (Object.keys(tmap).length >= 2) out[d8] = tmap;
          });
          if (Object.keys(out).length >= 2) return out;
        }
      }
      return null;
    };

    const [shDays, szDays] = await Promise.all([fetchIdx('sh000001'), fetchIdx('sz399001')]);
    if (!shDays || !szDays) {
      if (!silent) toast('腾讯全市场分时接口暂不可达，继续展示最新缓存');
      return false;
    }
    const common = Object.keys(shDays).filter(d => szDays[d]).sort();
    if (common.length < 2) return false;

    const todayD8 = common[common.length - 1];
    const ydayD8 = common[common.length - 2];
    const stdTimes = _buildStd242Minutes();

    const buildCum = (d8, trunc) => {
      const shm = shDays[d8], szm = szDays[d8];
      const keys = Object.keys(shm).concat(Object.keys(szm)).sort();
      const lastTm = keys[keys.length - 1] || '15:00';
      let cSh = 0, cSz = 0;
      const arr = [];
      for (let i = 0; i < stdTimes.length; i++) {
        const tm = stdTimes[i];
        if (trunc && tm > lastTm) break;
        if (shm[tm] != null) cSh = Math.max(cSh, shm[tm]);
        if (szm[tm] != null) cSz = Math.max(cSz, szm[tm]);
        arr.push(cSh + cSz);
      }
      return arr;
    };

    const ydayRaw = buildCum(ydayD8, false);
    const todayRaw = buildCum(todayD8, true);
    if (ydayRaw.length < 200 || todayRaw.length < 2) return false;

    const nToday = todayRaw.length;
    const lastTime = stdTimes[nToday - 1];
    const isFull = nToday >= 240 || lastTime >= '14:58';

    // 全A（含北交所）比例校准：优先用 liquidity_pulse 中对应昨日/今日的全A口径，或叠加北交所实时占比
    const lpSeries = (STATE.data && STATE.data.market_cycle && STATE.data.market_cycle.liquidity_pulse && STATE.data.market_cycle.liquidity_pulse.series) || [];
    const amtByD = {};
    lpSeries.forEach(p => { if (p && p.d && p.amt != null) amtByD[String(p.d)] = Number(p.amt); });
    let yScale = 1.0, tScale = 1.0, scope = '沪深两市';
    if (amtByD[ydayD8] && ydayRaw[ydayRaw.length - 1] > 100) {
      const r = amtByD[ydayD8] / ydayRaw[ydayRaw.length - 1];
      if (r >= 0.98 && r <= 1.08) { yScale = r; scope = '沪深北全A'; }
    }
    if (isFull && amtByD[todayD8] && todayRaw[todayRaw.length - 1] > 100) {
      const r = amtByD[todayD8] / todayRaw[todayRaw.length - 1];
      if (r >= 0.98 && r <= 1.08) { tScale = r; scope = '沪深北全A'; }
    } else if (yScale !== 1.0) {
      tScale = yScale;
    }

    const ydayCum = ydayRaw.map(v => Math.round(v * yScale * 10) / 10);
    const todayCum = todayRaw.map(v => Math.round(v * tScale * 10) / 10);
    const diffCum = todayCum.map((v, i) => Math.round((v - ydayCum[i]) * 10) / 10);

    const todayAmt = todayCum[nToday - 1];
    const ydayAmt = ydayCum[ydayCum.length - 1];
    const ydaySame = ydayCum[nToday - 1];
    const progress = isFull ? 1.0 : Math.max(0.025, Math.min(1.0, ydaySame / Math.max(1, ydayAmt)));
    const estFull = isFull ? todayAmt : Math.round((todayAmt / progress) * 10) / 10;
    const estDiff = Math.round((estFull - ydayAmt) * 10) / 10;
    const estDiffPct = ydayAmt > 0 ? Math.round((estDiff / ydayAmt) * 10000) / 100 : 0;
    const sameDiff = Math.round((todayAmt - ydaySame) * 10) / 10;
    const sameDiffPct = ydaySame > 0 ? Math.round((sameDiff / ydaySame) * 10000) / 100 : 0;

    if (!STATE.data) STATE.data = {};
    if (!STATE.data.market_cycle) STATE.data.market_cycle = {};
    if (!STATE.data.market_cycle.liquidity_pulse) STATE.data.market_cycle.liquidity_pulse = { ok: true, summary: {}, series: [] };
    STATE.data.market_cycle.liquidity_pulse.intraday_vs_yday = {
      ok: true,
      today_date: todayD8,
      yday_date: ydayD8,
      last_time: lastTime,
      is_full: isFull,
      scope,
      today_amt_yi: todayAmt,
      est_full_yi: estFull,
      yday_amt_yi: ydayAmt,
      yday_same_yi: ydaySame,
      est_diff_yi: estDiff,
      est_diff_pct: estDiffPct,
      same_time_diff_yi: sameDiff,
      same_time_diff_pct: sameDiffPct,
      times: stdTimes,
      today_cum: todayCum,
      yday_cum: ydayCum,
      diff_cum: diffCum
    };
    STATE.lastIntradayVolTs = Date.now();
    // 同步精准回填全站实时成交额预测
    STATE.marketLiveAmtYi = Math.round(todayAmt);
    STATE.marketEstAmtYi = isFull ? null : Math.round(estFull);
    if (typeof renderLiquidityPulse === 'function') renderLiquidityPulse();
    if (!silent) toast(`🔥 已刷新全市场今昨分时成交额（截至 ${lastTime} · ${estDiff >= 0 ? '+' : ''}${estDiff.toFixed(0)}亿）`);
    return true;
  } catch (_) {
    if (!silent) toast('刷新全市场分时成交额失败，保留当前快照');
    return false;
  } finally {
    const b2 = $('ovIntradayRefreshBtn');
    if (b2) { b2.textContent = '⟳ 刷新分时'; b2.disabled = false; }
  }
}

async function refreshAllLive(opts) {
  const o = opts || {};
  const lockAge = Date.now() - (STATE.liveFetchStartedAt || 0);
  if (STATE.liveFetching) {
    // 防止慢接口死锁阻塞手动点击刷新：静默轮询 7 秒超时解锁，用户手动点击 2 秒即可抢占解锁！
    if (o.silent && lockAge < 7000) return 0;
    if (!o.silent && lockAge < 2000) return 0;
  }
  if (STATE.isArchiveView && !o.force) return 0;
  STATE.liveFetching = true;
  STATE.liveFetchStartedAt = Date.now();

  const topBtn = $('liveBtn');
  if (topBtn && !o.silent) { topBtn.textContent = '⟳ 刷新中'; topBtn.disabled = true; }
  try {
    const txCodes = collectAllLiveTxCodes();
    const needNt = Boolean(o.includeNt || (Date.now() - STATE.lastNtLiveTs >= NT_POLL_MS));
    const needBreadth = Boolean(o.force || (Date.now() - STATE.lastBreadthTs >= BREADTH_POLL_MS));
    const needConcept = Boolean(o.force || (Date.now() - STATE.lastConceptTs >= NT_POLL_MS));
    const needIntradayVol = Boolean(o.force || (Date.now() - (STATE.lastIntradayVolTs || 0) >= BREADTH_POLL_MS));

    const [qMap, amtOk, ntOk, brOk, conOk, ivOk] = await Promise.all([
      fetchTencentBatchQuotes(txCodes),
      fetchLiveTopAmount(),
      needNt ? refreshNationalTeamMinute(true) : Promise.resolve(false),
      needBreadth ? fetchLiveMarketBreadth() : Promise.resolve(false),
      needConcept ? fetchLiveConceptPlates() : Promise.resolve(false),
      needIntradayVol ? refreshMarketIntradayTurnover(true) : Promise.resolve(false)
    ]);
    const qCnt = applyBatchQuotesToState(qMap);
    if (qCnt > 0 || amtOk || ntOk || brOk || conOk || ivOk) {
      STATE.liveUpdatedAt = getCNNow().hms;
      STATE.lastLiveOkTs = Date.now();
      STATE.liveMode = true;
      evaluateLiveAlerts();
      if (typeof renderLiveTargets === 'function') renderLiveTargets({ silent: !!o.silent });
    }
    updateLiveStatusUI();
    if (!o.silent) {
      const parts = [];
      if (qCnt) parts.push(`${qCnt}只实时行情`);
      if (amtOk) parts.push('成交额Top30');
      if (brOk) parts.push('涨跌家数');
      if (ntOk) parts.push('宽基分时');
      toast(parts.length ? `⚡ 全站已刷新：${parts.join(' + ')} (${STATE.liveUpdatedAt})` : '暂未获取到新行情');
    }
    return qCnt;
  } catch (e) {
    if (!o.silent) toast('实时刷新受限：' + (e.message || '网络波动'));
    return 0;
  } finally {
    STATE.liveFetching = false;
    if (topBtn && !o.silent) { topBtn.textContent = '⟳ 刷新'; topBtn.disabled = false; }
  }
}

async function refreshNationalTeamLive() {
  const ok = await refreshNationalTeamMinute(false);
  if (ok && typeof renderNationalTeam === 'function') renderNationalTeam();
  await refreshAllLive({ silent: true, includeNt: false, force: true });
  if (ok) toast(`🌊 已直连刷新 24 只全宽基总盘当日分时曲线 (${STATE.liveUpdatedAt || getCNNow().hms})`);
}

async function refreshHoldingsAndResonanceLive(silent) {
  return await refreshAllLive({ silent: !!silent, includeNt: false, force: true });
}

function initAutoLivePref() {
  const saved = safeGet(AUTO_LIVE_KEY);
  STATE.autoLive = saved === null ? true : (saved === '1');
  STATE.alertSound = safeGet(ALERT_SOUND_KEY) === '1';
  updateLiveStatusUI();
}

function toggleAutoLive() {
  if (STATE.isArchiveView) {
    if ($('dateSel') && STATE.latestViewDate) {
      $('dateSel').value = STATE.latestViewDate;
      loadArchiveDate(STATE.latestViewDate);
    }
    return;
  }
  STATE.autoLive = !STATE.autoLive;
  safeSet(AUTO_LIVE_KEY, STATE.autoLive ? '1' : '0');
  updateLiveStatusUI();
  if (STATE.autoLive) {
    toast('⚡ 已开启全站自动实时更新（盘中每 15 秒刷新）');
    refreshAllLive({ silent: true, includeNt: false });
  } else {
    toast('⏸ 已暂停自动实时更新（仍可随时手动点刷新）');
  }
}

function startLiveScheduler() {
  if (STATE.liveTimer) clearInterval(STATE.liveTimer);
  if (STATE.autoLive && !STATE.isArchiveView) {
    // 首屏先秒刷批量报价与市场广度，24只宽基分时延后 3.5 秒温和拉取，避免首屏抢占个股看图连接池
    refreshAllLive({ silent: true, includeNt: false, force: true });
    setTimeout(() => {
      if (STATE.autoLive && !STATE.isArchiveView) refreshNationalTeamMinute(true);
    }, 3500);
  }
  STATE.liveTimer = setInterval(() => {
    updateLiveStatusUI();
    if (!STATE.autoLive || STATE.isArchiveView) return;
    if (document.visibilityState === 'hidden') return;
    const sess = getMarketSessionCN();
    if (sess === 'trading') {
      const ntDue = (STATE.tab === 'amount' && STATE.fundSub === 'nt') || (Date.now() - STATE.lastNtLiveTs >= NT_POLL_MS);
      refreshAllLive({ silent: true, includeNt: ntDue });
    }
  }, LIVE_POLL_MS);

  if (!window.__RADAR_VIS_BOUND__) {
    window.__RADAR_VIS_BOUND__ = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && STATE.autoLive && !STATE.isArchiveView) {
        const sess = getMarketSessionCN();
        if (sess === 'trading' || (Date.now() - STATE.lastLiveOkTs > 60000)) {
          refreshAllLive({ silent: true, includeNt: Date.now() - STATE.lastNtLiveTs >= NT_POLL_MS });
        }
      }
    });
  }
}
