/* ================= GJD 国家队宽基追踪引擎 (assets/gjd_tracker.js) =================
 * 融合升级「资金与周期 -> 国家队 & 宽基申赎」：
 * 1. 首屏双层上班判定结论卡 + 近 1 年历史交易日回看（严格零未来函数）+ 70% 份额源未日更自检
 * 2. 核心双图：GJD 每日份额变化估算（日净申赎柱 + 起点0累计线） & GJD 加仓指数估算 vs 沪深300
 * 3. 日内累计成交额（今日累计 vs 20日同时点均值累计） + 核心池近 20 日成交额柱图
 * 4. 核心 20 只宽基 ETF 明细表（支持腾讯 qt.gtimg.cn 外盘/内盘实时刷新与表头排序）
 * 5. 折叠式：汇金历次出手与政策事件轴 + 2025 年报官方持仓基准表
 */

const GJD_STATE = {
  data: null,
  loading: false,
  failed: false,
  range: '1y',        // '3m' | '6m' | '1y'
  asof: '',           // '' = 今日最新; 'YYYY-MM-DD' = 历史回看日
  sortKey: 'amt_yi',
  sortDir: -1,
  refreshing: false,
  liveQuotes: null,   // 前端直连腾讯 qt.gtimg.cn 刷新的实时覆盖
  liveQuoteTime: '',
  liveQuoteDate: '',
  algoOpen: {},       // 各卡片算法说明展开状态
};

function _gjdFmt(n, d = 2) {
  if (n == null || isNaN(Number(n))) return '—';
  return Number(n).toLocaleString('zh-CN', { minimumFractionDigits: d, maximumFractionDigits: d });
}

function _gjdSigned(n, d = 2) {
  if (n == null || isNaN(Number(n))) return '—';
  const v = Number(n);
  return (v > 0 ? '+' : '') + _gjdFmt(v, d);
}

function _gjdWeekday(iso) {
  if (!iso || iso.length < 10) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return wd[new Date(y, m - 1, d).getDay()] || '';
}

function _gjdShortDate(iso, withYear = false) {
  if (!iso || iso.length < 10) return '—';
  return withYear ? iso.slice(2) : iso.slice(5);
}

async function ensureGjdTrackerData() {
  if (GJD_STATE.data && GJD_STATE.data.ok) return GJD_STATE.data;
  if (window.__GJD_TRACKER__ && window.__GJD_TRACKER__.ok) {
    GJD_STATE.data = window.__GJD_TRACKER__;
    return GJD_STATE.data;
  }
  if (GJD_STATE.loading) return null;
  GJD_STATE.loading = true;
  try {
    const res = await fetch('./data/static_gjd_tracker.json?t=' + Date.now(), { cache: 'no-cache' });
    if (res && res.ok) {
      const obj = await res.json();
      if (obj && obj.ok) {
        GJD_STATE.data = obj;
        GJD_STATE.failed = false;
        return GJD_STATE.data;
      }
    }
    GJD_STATE.failed = true;
  } catch (_) {
    GJD_STATE.failed = true;
  } finally {
    GJD_STATE.loading = false;
  }
  return GJD_STATE.data;
}

function setGjdRange(r) {
  if (!['3m', '6m', '1y'].includes(r)) return;
  GJD_STATE.range = r;
  renderGjdTracker();
}

function setGjdAsof(isoDate) {
  GJD_STATE.asof = isoDate || '';
  renderGjdTracker();
}

function toggleGjdAlgo(key) {
  GJD_STATE.algoOpen[key] = !GJD_STATE.algoOpen[key];
  const el = $('gjdAlgo_' + key);
  if (el) el.classList.toggle('hidden', !GJD_STATE.algoOpen[key]);
}

function sortGjdTable(key) {
  if (GJD_STATE.sortKey === key) {
    GJD_STATE.sortDir = -GJD_STATE.sortDir;
  } else {
    GJD_STATE.sortKey = key;
    GJD_STATE.sortDir = -1;
  }
  renderGjdTable();
}

/* ---------- 腾讯 qt.gtimg.cn 直连刷新（零 CORS，支持 HTTPS 静态站直接拿外盘/内盘） ---------- */
function _fetchTencentViaScript(txCodes) {
  return new Promise(resolve => {
    const url = 'https://qt.gtimg.cn/q=' + txCodes.join(',') + '&_=' + Date.now();
    const s = document.createElement('script');
    s.src = url;
    s.charset = 'gbk';
    let done = false;
    const finish = ok => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { s.remove(); } catch (_) {}
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), 6000);
    s.onload = () => finish(true);
    s.onerror = () => finish(false);
    document.head.appendChild(s);
  });
}

async function refreshGjdLiveQuotes(silent) {
  const data = GJD_STATE.data;
  if (!data || !Array.isArray(data.etfs) || !data.etfs.length) return false;
  if (GJD_STATE.refreshing) return false;
  GJD_STATE.refreshing = true;
  const btn = $('gjdLiveRefreshBtn');
  if (btn && !silent) { btn.disabled = true; btn.textContent = '⟳ 刷新内外盘中…'; }
  try {
    const txList = data.etfs.map(e => e.tx).filter(Boolean);
    const ok = await _fetchTencentViaScript(txList);
    if (!ok) {
      if (!silent && typeof toast === 'function') toast('腾讯实时行情连接超时，继续展示最新快照');
      return false;
    }
    const map = {};
    let maxDate = '';
    let maxHhmm = '';
    data.etfs.forEach(e => {
      const raw = window['v_' + e.tx];
      if (!raw || typeof raw !== 'string') return;
      const p = raw.split('~');
      if (p.length < 40) return;
      const px = Number(p[3] || 0);
      const pre = Number(p[4] || 0);
      const outer = Number(p[7] || 0);
      const inner = Number(p[8] || 0);
      const pct = p[32] !== '' ? Number(p[32]) : (pre > 0 ? ((px - pre) / pre * 100) : 0);
      const amtYi = Number(p[37] || 0) / 10000;
      const ts = String(p[30] || '');
      const qd = ts.length >= 8 ? `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}` : '';
      const qh = ts.length >= 12 ? `${ts.slice(8, 10)}:${ts.slice(10, 12)}` : '';
      if (qd && qd > maxDate) maxDate = qd;
      if (qh && qh > maxHhmm) maxHhmm = qh;
      const totOI = outer + inner;
      const activeNetYi = totOI > 0 && amtYi > 0 ? ((outer - inner) / totOI) * amtYi : null;
      map[e.code] = {
        close: px > 0 ? Math.round(px * 1000) / 1000 : e.close,
        pct: Math.round(pct * 100) / 100,
        amt_yi: Math.round(amtYi * 100) / 100,
        outer_vol: outer,
        inner_vol: inner,
        active_net_yi: activeNetYi != null ? Math.round(activeNetYi * 100) / 100 : null,
      };
    });
    if (Object.keys(map).length >= 8) {
      GJD_STATE.liveQuotes = map;
      GJD_STATE.liveQuoteDate = maxDate || data.quote_date || data.trade_date;
      GJD_STATE.liveQuoteTime = maxHhmm || data.quote_hhmm || '15:00';
      if (GJD_STATE.asof) GJD_STATE.asof = '';
      renderGjdTracker();
      if (!silent && typeof toast === 'function') {
        toast(`已刷新 20 只 GJD 核心宽基实时快照与内外盘（${GJD_STATE.liveQuoteTime}）`);
      }
      return true;
    }
    return false;
  } finally {
    GJD_STATE.refreshing = false;
    const b2 = $('gjdLiveRefreshBtn');
    if (b2) { b2.disabled = false; b2.textContent = '⟳ 联网刷新内外盘'; }
  }
}

/* ---------- 视图上下文计算（支持「今日最新」与「任意历史回看日」统一零未来函数口径） ---------- */
function _gjdProgressAt(hhmm, slots, shape) {
  if (!hhmm || hhmm >= '15:00') return 1.0;
  if (hhmm <= '09:30') return 0.03;
  if (!Array.isArray(slots) || !Array.isArray(shape) || slots.length !== shape.length) return 1.0;
  for (let i = 0; i < slots.length; i++) {
    if (hhmm <= slots[i]) return Math.max(0.03, Number(shape[i] || 1));
  }
  return 1.0;
}

function _gjdPctRank(val, arr) {
  const valid = arr.filter(x => x != null && !isNaN(Number(x))).map(Number);
  if (valid.length < 10 || val == null || isNaN(Number(val))) return null;
  let le = 0;
  for (let i = 0; i < valid.length; i++) {
    if (valid[i] <= Number(val)) le++;
  }
  return le / valid.length;
}

function _gjdComputeVerdict(ctx) {
  const P = (GJD_STATE.data && GJD_STATE.data.params) || { HOT_PCT: 0.9, PERSIST_WIN: 20, EARLY_HHMM: '10:00' };
  const hot = !ctx.early && ctx.poolPct != null && ctx.poolPct >= P.HOT_PCT;
  const pctTxt = ctx.poolPct == null ? '分位不可得' : `过去一年 ${(ctx.poolPct * 100).toFixed(1)}% 分位`;
  const volTxt = ctx.early
    ? `盘初（${P.EARLY_HHMM} 前）进度太小，暂不判断放量`
    : (ctx.isHist ? `全天成交额处在${pctTxt}` : `估算全天成交额 ${_gjdFmt(ctx.poolEstYi, 1)} 亿元，处在${pctTxt}`);
  const dirOK = ctx.dirVal != null && ctx.dirVal > 0;
  const dirNeg = ctx.dirVal != null && ctx.dirVal < 0;

  let level = 'cool';
  let title = '没看出上班迹象';
  let sub = '';
  let reason = '';

  if (ctx.persistStatus === 'ok' && ctx.persistOn) {
    level = 'hot';
    title = '有一定上班迹象';
    sub = ctx.early ? '盘初，暂不判断放量' : (hot ? '今天还加了把劲' : '今天没放量');
    reason = `份额持续净申购：截至 ${ctx.persistAsof} 的近 ${P.PERSIST_WIN} 个份额日里 ${ctx.persistNPos} 日净申购，`
      + `累计 ${_gjdSigned(ctx.persistS20, 2)} 亿份，高于过去一年 ${(Number(ctx.persistPr || 0) * 100).toFixed(1)}% 的同类窗口。${volTxt}。`;
  } else if (ctx.early) {
    title = ctx.persistStatus !== 'ok' ? '份额数据不足' : '没看出上班迹象';
    sub = '盘初，暂不判断放量';
    reason = `${volTxt}。`;
  } else if (hot && dirOK) {
    level = 'mid';
    title = '有护盘迹象';
    sub = ctx.isHist ? '放量且份额净申购' : '放量且主动净买入';
    reason = `份额尚未满足持续净申购窗口，但当日${volTxt}，且资金方向为正（${_gjdSigned(ctx.dirVal, 2)} 亿元）。`;
  } else if (hot && dirNeg) {
    level = 'warn';
    title = '放量了，但方向不对';
    sub = ctx.isHist ? '放量但份额净赎回' : '放量但主动净卖出';
    reason = `当日${volTxt}，但资金方向偏弱（${_gjdSigned(ctx.dirVal, 2)} 亿元），单纯放量不代表护盘买入。`;
  } else if (hot) {
    level = 'warn';
    title = '放量了，方向待确认';
    sub = ctx.staleDay ? '份额源未日更' : '缺少方向读数';
    reason = `当日${volTxt}，但缺少有效方向数据。`;
  } else {
    sub = '份额未持续净申购 · 当日未放量';
    if (ctx.persistStatus === 'ok' && ctx.persistNPos != null) {
      reason = `截至 ${ctx.persistAsof} 近 ${P.PERSIST_WIN} 个份额日有 ${ctx.persistNPos} 日净申购`
        + `（累计 ${_gjdSigned(ctx.persistS20, 2)} 亿份），未达持续入场阈值；${volTxt}。`;
    } else {
      reason = `份额历史窗口尚不完整；${volTxt}。`;
    }
  }
  return { level, title, sub, reason, hot };
}

function _gjdBuildActiveContext() {
  const D = GJD_STATE.data;
  const dates = D.dates || [];
  const ser = D.series || {};
  const intr = D.intraday || {};
  const lastIdx = dates.length - 1;
  const asofIdx = GJD_STATE.asof ? dates.indexOf(GJD_STATE.asof) : -1;
  const isHist = asofIdx >= 0 && asofIdx < lastIdx;
  const viewIdx = isHist ? asofIdx : lastIdx;

  // 份额截止索引（严格对齐：回看日最多看到回看日当日及之前已公布的份额）
  const shareMaxIdx = Math.min(viewIdx, Number(D.latest_share_idx != null ? D.latest_share_idx : lastIdx));
  const shareAsOfDate = dates[shareMaxIdx] || D.latest_share_date || '';

  // 构建当日/回看日指标
  let poolActualYi = ser.pool_amt_yi ? ser.pool_amt_yi[viewIdx] : null;
  let poolEstYi = poolActualYi;
  let poolPct = ser.pool_pct250 ? ser.pool_pct250[viewIdx] : null;
  let avg20Yi = null;
  let multSameTime = null;
  let dirVal = null;
  let dirLabel = isHist ? '份额申赎近似净额' : '主动净买入 (腾讯内外盘)';
  let early = false;
  let hhmm = '15:00';
  let phaseLabel = '收盘';
  let progress = 1.0;

  // 计算 viewIdx 之前 20 日均额（严格零未来函数）
  const priorAmts = (ser.pool_amt_yi || []).slice(Math.max(0, viewIdx - 20), viewIdx).filter(x => x != null);
  if (priorAmts.length) {
    avg20Yi = priorAmts.reduce((a, b) => a + b, 0) / priorAmts.length;
  }

  if (!isHist) {
    const lq = GJD_STATE.liveQuotes;
    const todayIso = (typeof getCNNow === 'function')
      ? (() => { const n = getCNNow(); return `${n.ymd.slice(0,4)}-${n.ymd.slice(4,6)}-${n.ymd.slice(6,8)}`; })()
      : D.trade_date;
    const qDate = (lq && GJD_STATE.liveQuoteDate) || D.quote_date || D.trade_date;
    hhmm = (lq && GJD_STATE.liveQuoteTime) || D.quote_hhmm || '15:00';
    const isFull = (qDate < todayIso) || (hhmm >= '15:00');
    phaseLabel = isFull ? '收盘' : (hhmm >= '11:30' && hhmm < '13:00' ? '午休' : `盘中 ${hhmm}`);
    early = !isFull && hhmm < ((D.params && D.params.EARLY_HHMM) || '10:00');
    progress = isFull ? 1.0 : _gjdProgressAt(hhmm, intr.slots, intr.avg20_shape);

    if (lq) {
      let sumAmt = 0, sumNet = 0, netCnt = 0;
      D.etfs.forEach(e => {
        const q = lq[e.code];
        const a = q ? q.amt_yi : e.amt_yi;
        const n = q ? q.active_net_yi : e.active_net_yi;
        if (a != null) sumAmt += Number(a);
        if (n != null) { sumNet += Number(n); netCnt++; }
      });
      poolActualYi = Math.round(sumAmt * 100) / 100;
      poolEstYi = progress > 0 ? Math.round((poolActualYi / progress) * 100) / 100 : poolActualYi;
      const hist250 = (ser.pool_amt_yi || []).slice(Math.max(0, lastIdx - 250), lastIdx);
      poolPct = _gjdPctRank(poolEstYi, hist250);
      dirVal = netCnt > 0 ? Math.round(sumNet * 100) / 100 : null;
    } else if (D.today) {
      poolActualYi = D.today.pool_actual_yi;
      poolEstYi = D.today.pool_est_yi;
      poolPct = D.today.pool_pct250;
      dirVal = D.today.active_net_yi != null ? D.today.active_net_yi : (ser.pool_net_amt_yi ? ser.pool_net_amt_yi[shareMaxIdx] : null);
      if (D.today.active_net_yi == null) dirLabel = '份额申赎近似净额 (T+1)';
    }
    multSameTime = (poolActualYi != null && avg20Yi && avg20Yi > 0 && progress > 0)
      ? Math.round((poolActualYi / (avg20Yi * progress)) * 100) / 100
      : null;
  } else {
    phaseLabel = '历史收盘';
    dirVal = ser.pool_net_amt_yi ? ser.pool_net_amt_yi[viewIdx] : null;
    multSameTime = (poolActualYi != null && avg20Yi && avg20Yi > 0)
      ? Math.round((poolActualYi / avg20Yi) * 100) / 100
      : null;
  }

  const persistOn = !!(ser.persist_on && ser.persist_on[viewIdx]);
  const persistStatus = (ser.persist_status && ser.persist_status[viewIdx]) || 'insufficient';
  const persistAsof = (ser.persist_asof && ser.persist_asof[viewIdx]) || shareAsOfDate;
  const persistNPos = ser.persist_n_pos ? ser.persist_n_pos[viewIdx] : null;
  const persistS20 = ser.persist_s20 ? ser.persist_s20[viewIdx] : null;
  const persistPr = ser.persist_pr ? ser.persist_pr[viewIdx] : null;
  const staleDay = !!(ser.stale_flags && ser.stale_flags[shareMaxIdx]);

  const verdict = _gjdComputeVerdict({
    isHist,
    early,
    persistOn,
    persistStatus,
    persistAsof,
    persistNPos,
    persistS20,
    persistPr,
    poolPct,
    poolEstYi,
    dirVal,
    staleDay,
  });

  return {
    D,
    isHist,
    viewIdx,
    viewDate: dates[viewIdx] || D.trade_date,
    shareMaxIdx,
    shareAsOfDate,
    phaseLabel,
    hhmm,
    early,
    progress,
    poolActualYi,
    poolEstYi,
    poolPct,
    avg20Yi,
    multSameTime,
    dirVal,
    dirLabel,
    persistOn,
    persistStatus,
    persistAsof,
    persistNPos,
    persistS20,
    persistPr,
    staleDay,
    verdict,
  };
}

function _gjdSliceRange(ctx) {
  const D = ctx.D;
  const dates = D.dates || [];
  const ser = D.series || {};
  const endIdx = ctx.shareMaxIdx;
  const wantDays = GJD_STATE.range === '3m' ? 63 : (GJD_STATE.range === '6m' ? 126 : 242);
  // 区间起点（基准日）= endIdx - wantDays，确保区间内交易日数 ≈ wantDays（含基准日共 wantDays+1 点）
  const baseIdx = Math.max(0, endIdx - wantDays);
  const subDates = dates.slice(baseIdx, endIdx + 1);
  const subTot = (ser.total_shares_yi || []).slice(baseIdx, endIdx + 1);
  const subDaily = (ser.daily_net_shares_yi || []).slice(baseIdx, endIdx + 1);
  const subHs = (ser.hs300_close || []).slice(baseIdx, endIdx + 1);
  const subStale = (ser.stale_flags || []).slice(baseIdx, endIdx + 1);

  const baseShare = Number(subTot[0] || 0);
  const cumNet = subTot.map((v, i) => (i === 0 ? 0 : (v != null ? Math.round((Number(v) - baseShare) * 100) / 100 : null)));
  const addIdx = subTot.map(v => (v != null && baseShare > 0 ? Math.round((100 * Number(v) / baseShare) * 100) / 100 : null));
  // 基准日不画柱子（从基准日下一交易日起算，保证 Σ柱 == 区间末 - 基准日）
  const barDaily = subDaily.map((v, i) => (i === 0 ? 0 : (v != null ? Number(v) : 0)));

  return {
    baseIdx,
    endIdx,
    nTradingDays: Math.max(0, subDates.length - 1),
    dates: subDates,
    totalShares: subTot,
    barDaily,
    cumNet,
    addIdx,
    hs300: subHs,
    stale: subStale,
    baseDate: subDates[0] || '',
    endDate: subDates[subDates.length - 1] || '',
    baseShare,
    endShare: Number(subTot[subTot.length - 1] || 0),
    cumTotal: cumNet.length ? cumNet[cumNet.length - 1] : 0,
    endAddIdx: addIdx.length ? addIdx[addIdx.length - 1] : 100,
  };
}

/* ---------- 渲染 1：顶部 GJD 上班结论卡 + 历史回看 + 数据质量自检 ---------- */
function _renderGjdHero(ctx) {
  const host = $('gjdHeroBox');
  if (!host) return;
  const D = ctx.D;
  const v = ctx.verdict;
  const q = D.quality || {};
  const dates = D.dates || [];

  const levelCls = v.level === 'hot' ? 'is-hot' : (v.level === 'mid' ? 'is-mid' : (v.level === 'warn' ? 'is-warn' : 'is-cool'));
  const pctDisplay = ctx.poolPct != null ? `${(ctx.poolPct * 100).toFixed(1)}%` : '—';
  const dirCls = ctx.dirVal == null ? 'sub' : (ctx.dirVal > 0 ? 'up' : (ctx.dirVal < 0 ? 'down' : 'sub'));

  // 倒序回看下拉选项（近 1 年每日）
  const optsHtml = [`<option value="" ${!ctx.isHist ? 'selected' : ''}>今日 · ${esc(D.trade_date)} ${esc(ctx.phaseLabel)}（最新）</option>`];
  for (let i = dates.length - 2; i >= 0; i--) {
    const d = dates[i];
    optsHtml.push(`<option value="${esc(d)}" ${GJD_STATE.asof === d ? 'selected' : ''}>${esc(d)} ${_gjdWeekday(d)}</option>`);
  }

  const covOk = q.observed_sessions === q.expected_sessions && q.expected_sessions > 0;
  const resOk = q.residual_yi != null && Math.abs(Number(q.residual_yi)) < 0.05;
  const staleOk = Number(q.stale_day_count || 0) === 0;
  const missOk = Number(q.missing_cells || 0) === 0;

  host.innerHTML = `<div class="card gjd-hero-card">`
    + `<div class="gjd-hero-top">`
    + `<div>`
    + `<div class="gjd-title-line"><span class="gjd-main-title">🏛️ 宽基 ETF 跟踪 · 今日 GJD 上班了吗</span>`
    + `<span class="gjd-asof-chip">数据截至 <b>${esc(ctx.viewDate)}</b> · ${esc(ctx.phaseLabel)}</span></div>`
    + `<div class="sub gjd-subtitle">核心池 ${D.pool_size || 20} 只汇金重仓宽基 ETF｜主判看份额持续净申购(T+1)，副判看成交额过去 1 年分位与资金方向；仅描述份额与量价痕迹，看不到买家身份。</div>`
    + `</div>`
    + `<div class="gjd-hero-ctrl">`
    + `<label class="gjd-lookback-lbl"><span>回看</span>`
    + `<select class="gjd-select" aria-label="选择回看的交易日" onchange="setGjdAsof(this.value)">${optsHtml.join('')}</select></label>`
    + `<button class="mini-action-btn" id="gjdLiveRefreshBtn" type="button" onclick="refreshGjdLiveQuotes(false)" title="直连腾讯行情刷新 20 只核心宽基成交额与外盘/内盘主动净买入">⟳ 联网刷新内外盘</button>`
    + `</div>`
    + `</div>`
    + `<div class="gjd-verdict-grid">`
    + `<div class="gjd-verdict-main ${levelCls}">`
    + `<div class="gjd-vm-tag">${ctx.isHist ? '回看日结论' : '今日结论'}</div>`
    + `<div class="gjd-vm-title">${esc(v.title)}</div>`
    + `<div class="gjd-vm-sub">${esc(v.sub || '—')}</div>`
    + `<div class="gjd-vm-reason">${esc(v.reason)}</div>`
    + `</div>`
    + `<div class="gjd-kpi-box">`
    + `<div class="gjd-kpi-lbl">核心池(20只)成交额</div>`
    + `<div class="gjd-kpi-val mono">${_gjdFmt(ctx.poolActualYi, 1)} <small>亿</small></div>`
    + `<div class="gjd-kpi-meta">过去1年 <b>${pctDisplay}</b> 分位${ctx.multSameTime != null ? ` · 同时点 <b>${ctx.multSameTime.toFixed(2)}x</b>` : ''}</div>`
    + `<div class="gjd-kpi-foot">20日均额 ${_gjdFmt(ctx.avg20Yi, 1)} 亿${(!ctx.isHist && ctx.progress < 0.99) ? ` · 估算全天 ${_gjdFmt(ctx.poolEstYi, 1)} 亿` : ''}</div>`
    + `</div>`
    + `<div class="gjd-kpi-box">`
    + `<div class="gjd-kpi-lbl">${esc(ctx.dirLabel)}</div>`
    + `<div class="gjd-kpi-val mono ${dirCls}">${_gjdSigned(ctx.dirVal, 2)} <small>亿</small></div>`
    + `<div class="gjd-kpi-meta">${ctx.isHist ? '一级市场份额变动 × 当日收盘估算' : '公式：(外盘 − 内盘) ÷ (外盘 + 内盘) × 成交额'}</div>`
    + `<div class="gjd-kpi-foot">${ctx.staleDay ? '<span class="warn">⚠ 当日份额源未日更，暂不作零申赎解读</span>' : '方向参考口径，不跨口径比大小'}</div>`
    + `</div>`
    + `<div class="gjd-kpi-box">`
    + `<div class="gjd-kpi-lbl">近20份额日持续性 (T+1)</div>`
    + `<div class="gjd-kpi-val mono ${ctx.persistOn ? 'up' : ''}">${ctx.persistNPos != null ? `${ctx.persistNPos} / 20 日` : '—'}</div>`
    + `<div class="gjd-kpi-meta">累计 <b class="${ctx.persistS20 > 0 ? 'up' : (ctx.persistS20 < 0 ? 'down' : '')}">${_gjdSigned(ctx.persistS20, 1)} 亿份</b>${ctx.persistPr != null ? ` · 近1年 <b>${(ctx.persistPr * 100).toFixed(0)}%</b> 分位` : ''}</div>`
    + `<div class="gjd-kpi-foot">截至 ${esc(ctx.persistAsof || '—')} · 亮灯门槛 ≥14日且前20%</div>`
    + `</div>`
    + `</div>`
    + `<div class="gjd-qual-bar">`
    + `<span class="gjd-q-lbl">数据校验</span>`
    + `<span class="gjd-q-pill ${covOk ? 'ok' : 'warn'}">${covOk ? '✓' : '⚠'} 覆盖 ${q.observed_sessions || 0}/${q.expected_sessions || 0} 日</span>`
    + `<span class="gjd-q-pill ${missOk ? 'ok' : 'warn'}">${missOk ? '✓' : '⚠'} 缺失 ${q.missing_cells || 0} · 顺延 ${q.filled_cells || 0}</span>`
    + `<span class="gjd-q-pill ${staleOk ? 'ok' : 'warn'}">${staleOk ? '✓' : '⚠'} 未日更 ${q.stale_day_count || 0} 天（沪${q.max_flat_sh_pct || 0}% / 深${q.max_flat_sz_pct || 0}% &lt; 70%）</span>`
    + `<span class="gjd-q-pill ${resOk ? 'ok' : 'warn'}">${resOk ? '✓' : '⚠'} 恒等式残差 ${_gjdFmt(q.residual_yi, 2)} 亿份</span>`
    + `</div>`
    + `</div>`;
}

/* ---------- 渲染 2：核心亮点双图（GJD 每日份额变化估算 & GJD 加仓指数估算 vs 沪深300） ---------- */
function _gjdRangeBtnsHtml() {
  return `<div class="gjd-range-seg">`
    + `<button type="button" class="gjd-rbtn ${GJD_STATE.range === '3m' ? 'active' : ''}" onclick="setGjdRange('3m')">近3月</button>`
    + `<button type="button" class="gjd-rbtn ${GJD_STATE.range === '6m' ? 'active' : ''}" onclick="setGjdRange('6m')">近6月</button>`
    + `<button type="button" class="gjd-rbtn ${GJD_STATE.range === '1y' ? 'active' : ''}" onclick="setGjdRange('1y')">近1年</button>`
    + `</div>`;
}

function _renderGjdShareAndIndexCharts(ctx) {
  const host = $('gjdChartsGrid');
  if (!host) return;
  const sl = _gjdSliceRange(ctx);
  const n = sl.dates.length;
  if (n < 3) {
    host.innerHTML = '<div class="card"><div class="empty">GJD 份额历史数据不足，请先运行同步导出。</div></div>';
    return;
  }

  const endShort = _gjdShortDate(sl.endDate, false);

  /* ========== 图 1：GJD 每日份额变化估算（左轴日柱 + 右轴起点0累计蓝线） ========== */
  const W1 = 620, H1 = 248, padL1 = 48, padR1 = 54, padT1 = 22, padB1 = 28;
  const plotW1 = W1 - padL1 - padR1;
  const plotH1 = H1 - padT1 - padB1;
  const xAt1 = i => padL1 + (n > 1 ? (i / (n - 1)) * plotW1 : plotW1 / 2);

  // 左轴（每日净申赎柱，亿份）：上下对称取整
  const rawBarMax = Math.max(10, ...sl.barDaily.map(v => Math.abs(v || 0)));
  const barLim = Math.ceil(rawBarMax * 1.12);
  const yBar = v => padT1 + ((barLim - v) / (2 * barLim)) * plotH1;
  const yZeroBar = yBar(0);

  // 右轴（区间累计净申赎蓝线，亿份，含 0）
  const cumVals = sl.cumNet.filter(v => v != null);
  let cumHi = Math.max(0, ...cumVals);
  let cumLo = Math.min(0, ...cumVals);
  const cumSpan = Math.max(20, cumHi - cumLo);
  cumHi = cumHi + cumSpan * 0.12;
  cumLo = cumLo - cumSpan * 0.10;
  const yCum = v => padT1 + ((cumHi - v) / Math.max(1e-6, cumHi - cumLo)) * plotH1;
  const yCumZero = yCum(0);

  const barW = Math.max(1.2, Math.min(7.5, (plotW1 / n) * 0.62));
  const barsSvg = sl.barDaily.map((v, i) => {
    if (i === 0 || !v) return '';
    const x = xAt1(i) - barW / 2;
    const y0 = yZeroBar;
    const y1 = yBar(v);
    const y = Math.min(y0, y1);
    const h = Math.max(0.8, Math.abs(y1 - y0));
    const fill = v >= 0 ? 'var(--up)' : 'var(--down)';
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" fill="${fill}" opacity="0.86" rx="0.5" />`;
  }).join('');

  const cumPts = [];
  sl.cumNet.forEach((v, i) => {
    if (v != null) cumPts.push({ i, v, x: xAt1(i), y: yCum(v) });
  });
  const cumPath = cumPts.map((p, k) => `${k === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const cumEnd = cumPts[cumPts.length - 1];
  const cumEndLbl = Math.round(cumEnd ? cumEnd.v : 0).toLocaleString('zh-CN');
  const cumMinRaw = Math.min(...cumVals);
  const cumMaxRaw = Math.max(...cumVals);
  const rightExtremeVal = Math.abs(cumMinRaw) >= Math.abs(cumMaxRaw) ? cumMinRaw : cumMaxRaw;
  const rightExtremeY = yCum(rightExtremeVal);

  const leftTicks1 = [barLim, Math.round(barLim / 2), 0, -Math.round(barLim / 2), -barLim];
  const gridSvg1 = leftTicks1.map(tv => {
    const yy = yBar(tv);
    return `<line x1="${padL1}" y1="${yy.toFixed(1)}" x2="${W1 - padR1}" y2="${yy.toFixed(1)}" stroke="var(--border)" stroke-width="${tv === 0 ? '1.1' : '0.8'}" />`
      + `<text x="${padL1 - 6}" y="${(yy + 3.2).toFixed(1)}" text-anchor="end" font-size="9.5" font-family="var(--mono)" fill="var(--sub)">${tv}</text>`;
  }).join('');

  const xTickIdxs1 = Array.from(new Set([0, Math.floor((n - 1) * 0.25), Math.floor((n - 1) * 0.5), Math.floor((n - 1) * 0.75), n - 1]));
  const xTicksSvg1 = xTickIdxs1.map((idx, k) => {
    const lbl = k === 0 ? _gjdShortDate(sl.dates[idx], true) : _gjdShortDate(sl.dates[idx], false);
    const anc = k === 0 ? 'start' : (k === xTickIdxs1.length - 1 ? 'end' : 'middle');
    return `<text x="${xAt1(idx).toFixed(1)}" y="${H1 - 8}" text-anchor="${anc}" font-size="9.5" font-family="var(--mono)" fill="${k === 0 ? 'var(--brand)' : 'var(--sub)'}" font-weight="${k === 0 ? '700' : '400'}">${esc(lbl)}</text>`;
  }).join('');

  const svg1 = `<div class="svg-tip-host" id="gjdShareSvgHost"><svg viewBox="0 0 ${W1} ${H1}" class="gjd-chart-svg" aria-label="GJD 每日份额变化估算">`
    + gridSvg1
    + `<line x1="${padL1}" y1="${yCumZero.toFixed(1)}" x2="${W1 - padR1}" y2="${yCumZero.toFixed(1)}" stroke="var(--brand)" stroke-opacity="0.35" stroke-width="1.1" stroke-dasharray="4,4" />`
    + barsSvg
    + `<path d="${cumPath}" fill="none" stroke="var(--brand)" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round" />`
    + `<circle cx="${xAt1(0).toFixed(1)}" cy="${yCumZero.toFixed(1)}" r="3.1" fill="var(--brand)" />`
    + `<text x="${(xAt1(0) + 5).toFixed(1)}" y="${Math.max(padT1 + 9, yCumZero - 6).toFixed(1)}" font-size="9.6" font-weight="700" fill="var(--brand)">起点 0</text>`
    + (cumEnd ? `<circle cx="${cumEnd.x.toFixed(1)}" cy="${cumEnd.y.toFixed(1)}" r="3.6" fill="var(--brand)" stroke="var(--surface)" stroke-width="1.5" />`
      + `<text x="${(cumEnd.x - 7).toFixed(1)}" y="${(Math.abs(cumEnd.y - yCumZero) < 22 && cumEnd.y >= yCumZero ? cumEnd.y + 15 : Math.max(padT1 + 11, cumEnd.y - 8)).toFixed(1)}" text-anchor="end" font-size="10.2" font-weight="800" font-family="var(--mono)" fill="var(--brand)">${cumEnd.v > 0 ? '+' : ''}${cumEndLbl}</text>` : '')
    + `<text x="${W1 - padR1 + 6}" y="${(yCumZero + 3.2).toFixed(1)}" text-anchor="start" font-size="9.4" font-family="var(--mono)" fill="var(--brand)">0</text>`
    + (Math.abs(rightExtremeY - yCumZero) > 16
      ? `<text x="${W1 - padR1 + 6}" y="${(rightExtremeY + 3.2).toFixed(1)}" text-anchor="start" font-size="9.4" font-family="var(--mono)" fill="var(--brand)">${Math.round(rightExtremeVal).toLocaleString('zh-CN')}</text>`
      : '')
    + xTicksSvg1
    + `<g class="xh-layer" style="display:none;pointer-events:none;"></g>`
    + `<rect class="xh-overlay" x="${padL1}" y="${padT1}" width="${plotW1}" height="${plotH1}" fill="transparent" style="cursor:crosshair;" />`
    + `</svg><div class="svg-float-tip hidden"></div></div>`;

  /* ========== 图 2：GJD 加仓指数估算（左轴蓝线+浅蓝面积，右轴沪深300收盘灰线） ========== */
  const W2 = 620, H2 = 248, padL2 = 44, padR2 = 52, padT2 = 24, padB2 = 28;
  const plotW2 = W2 - padL2 - padR2;
  const plotH2 = H2 - padT2 - padB2;
  const xAt2 = i => padL2 + (n > 1 ? (i / (n - 1)) * plotW2 : plotW2 / 2);

  const idxVals = sl.addIdx.filter(v => v != null);
  let idxHi = Math.max(100, ...idxVals);
  let idxLo = Math.min(100, ...idxVals);
  const idxSpan = Math.max(8, idxHi - idxLo);
  idxHi = Math.ceil(idxHi + idxSpan * 0.08);
  idxLo = Math.max(0, Math.floor(idxLo - idxSpan * 0.06));
  const yIdx = v => padT2 + ((idxHi - v) / Math.max(1e-6, idxHi - idxLo)) * plotH2;
  const yBase100 = yIdx(100);

  const hsVals = sl.hs300.filter(v => v != null);
  const hsHas = hsVals.length >= 2;
  let hsHi = hsHas ? Math.max(...hsVals) : 5000;
  let hsLo = hsHas ? Math.min(...hsVals) : 3500;
  const hsSpan = Math.max(100, hsHi - hsLo);
  hsHi = Math.round(hsHi + hsSpan * 0.08);
  hsLo = Math.round(hsLo - hsSpan * 0.08);
  const yHs = v => padT2 + ((hsHi - v) / Math.max(1e-6, hsHi - hsLo)) * plotH2;

  const idxPts = [];
  sl.addIdx.forEach((v, i) => {
    if (v != null) idxPts.push({ i, v, x: xAt2(i), y: yIdx(v) });
  });
  const idxPath = idxPts.map((p, k) => `${k === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const idxArea = idxPts.length >= 2
    ? `${idxPath} L${idxPts[idxPts.length - 1].x.toFixed(1)},${(padT2 + plotH2).toFixed(1)} L${idxPts[0].x.toFixed(1)},${(padT2 + plotH2).toFixed(1)} Z`
    : '';
  const idxEnd = idxPts[idxPts.length - 1];

  // 沪深300 按份额日期对齐，缺失点留空断点不插值
  let hsPath = '';
  let hsLastPt = null;
  let hsFirstVal = null, hsLastVal = null;
  let segOpen = false;
  sl.hs300.forEach((v, i) => {
    if (v == null) { segOpen = false; return; }
    if (hsFirstVal == null) hsFirstVal = v;
    hsLastVal = v;
    const x = xAt2(i), y = yHs(v);
    hsPath += `${segOpen ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)} `;
    segOpen = true;
    hsLastPt = { x, y, v };
  });

  const leftTicks2 = [idxHi, Math.round(idxLo + (idxHi - idxLo) * 0.66), Math.round(idxLo + (idxHi - idxLo) * 0.33), idxLo];
  const gridSvg2 = leftTicks2.map(tv => {
    const yy = yIdx(tv);
    return `<line x1="${padL2}" y1="${yy.toFixed(1)}" x2="${W2 - padR2}" y2="${yy.toFixed(1)}" stroke="var(--border)" stroke-width="0.8" />`
      + `<text x="${padL2 - 6}" y="${(yy + 3.2).toFixed(1)}" text-anchor="end" font-size="9.5" font-family="var(--mono)" fill="var(--sub)">${tv}</text>`;
  }).join('');

  const rightTicks2 = hsHas ? [hsHi, Math.round((hsHi + hsLo) / 2), hsLo] : [];
  const rightTicksSvg2 = rightTicks2.map(tv => {
    const yy = yHs(tv);
    return `<text x="${W2 - padR2 + 6}" y="${(yy + 3.2).toFixed(1)}" text-anchor="start" font-size="9.3" font-family="var(--mono)" fill="var(--sub)">${tv.toLocaleString('zh-CN')}</text>`;
  }).join('');

  const xTickIdxs2 = Array.from(new Set([0, Math.floor((n - 1) * 0.5), n - 1]));
  const xTicksSvg2 = xTickIdxs2.map((idx, k) => {
    const lbl = _gjdShortDate(sl.dates[idx], false);
    const anc = k === 0 ? 'start' : (k === xTickIdxs2.length - 1 ? 'end' : 'middle');
    return `<text x="${xAt2(idx).toFixed(1)}" y="${H2 - 8}" text-anchor="${anc}" font-size="9.5" font-family="var(--mono)" fill="var(--sub)">${esc(lbl)}</text>`;
  }).join('');

  const gradId = 'gjdIdxFillGrad';
  const svg2 = `<div class="svg-tip-host" id="gjdIdxSvgHost"><svg viewBox="0 0 ${W2} ${H2}" class="gjd-chart-svg" aria-label="GJD 加仓指数估算">`
    + `<defs><linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--brand)" stop-opacity="0.16"/><stop offset="100%" stop-color="var(--brand)" stop-opacity="0.01"/></linearGradient></defs>`
    + gridSvg2
    + `<line x1="${padL2}" y1="${yBase100.toFixed(1)}" x2="${W2 - padR2}" y2="${yBase100.toFixed(1)}" stroke="var(--muted)" stroke-opacity="0.45" stroke-width="1.1" stroke-dasharray="4,4" />`
    + `<text x="${W2 - padR2 - 2}" y="${Math.max(12, yBase100 - 5).toFixed(1)}" text-anchor="end" font-size="9.2" fill="var(--sub)">基期 100</text>`
    + (hsHas ? `<text x="${W2 - padR2 + 6}" y="13" text-anchor="start" font-size="9.2" fill="var(--sub)">沪深300</text>` : '')
    + rightTicksSvg2
    + (idxArea ? `<path d="${idxArea}" fill="url(#${gradId})" />` : '')
    + (hsPath ? `<path d="${hsPath}" fill="none" stroke="var(--sub)" stroke-opacity="0.88" stroke-width="1.65" stroke-linejoin="round" />` : '')
    + (hsLastPt ? `<circle cx="${hsLastPt.x.toFixed(1)}" cy="${hsLastPt.y.toFixed(1)}" r="2.6" fill="var(--sub)" />` : '')
    + `<path d="${idxPath}" fill="none" stroke="var(--brand)" stroke-width="2.15" stroke-linejoin="round" stroke-linecap="round" />`
    + (idxEnd ? `<circle cx="${idxEnd.x.toFixed(1)}" cy="${idxEnd.y.toFixed(1)}" r="3.6" fill="var(--brand)" stroke="var(--surface)" stroke-width="1.5" />`
      + `<text x="${(idxEnd.x - 7).toFixed(1)}" y="${Math.max(padT2 + 11, idxEnd.y - 8).toFixed(1)}" text-anchor="end" font-size="10.4" font-weight="800" font-family="var(--mono)" fill="var(--brand)">${idxEnd.v.toFixed(1)}</text>` : '')
    + xTicksSvg2
    + `<g class="xh-layer" style="display:none;pointer-events:none;"></g>`
    + `<rect class="xh-overlay" x="${padL2}" y="${padT2}" width="${plotW2}" height="${plotH2}" fill="transparent" style="cursor:crosshair;" />`
    + `</svg><div class="svg-float-tip hidden"></div></div>`;

  const chgPct = sl.baseShare > 0 ? ((sl.endShare - sl.baseShare) / sl.baseShare * 100) : 0;
  const hsChgPct = (hsFirstVal && hsLastVal) ? ((hsLastVal - hsFirstVal) / hsFirstVal * 100) : null;
  const posWord = sl.endAddIdx >= 100 ? '净加仓' : '净减仓';

  host.innerHTML = `<div class="gjd-dual-grid">`
    // Card 1: 每日份额变化估算
    + `<div class="card gjd-chart-card">`
    + `<div class="gjd-cc-hd">`
    + `<div class="gjd-cc-title">GJD 每日份额变化估算 <button type="button" class="gjd-algo-btn" onclick="toggleGjdAlgo('share')">算法说明 <span>?</span></button></div>`
    + `<span class="gjd-cc-asof">份额截至 ${esc(endShort)} (T+1)</span>`
    + `</div>`
    + _gjdRangeBtnsHtml()
    + `<div id="gjdAlgo_share" class="gjd-algo-box ${GJD_STATE.algoOpen.share ? '' : 'hidden'}">`
    + `<b>口径与对账：</b>核心池 ${ctx.D.pool_size || 20} 只宽基每日流通份额变动 <code>ΔS(t) = Σ[S(i,t) − S(i,t−1)]</code>（单位亿份）。区间柱从基准日下一交易日起算，保证 <code>Σ柱 = 区间末总份额 − 基准日总份额</code>（残差恒为 0）。蓝线以基准日 0 为起点逐日累加，切区间或回看日同步重算。份额无法区分买家身份，仅作近似估算。`
    + `</div>`
    + svg1
    + `<div class="gjd-legend-row">`
    + `<span><i class="gjd-lg-bi"></i> 每日净申赎（左轴 · 亿份，红=净申购 / 绿=净赎回）</span>`
    + `<span><i class="gjd-lg-line is-brand"></i> 区间累计净申赎（右轴 · 亿份 · 从基准日 0 起）</span>`
    + `</div>`
    + `<div class="gjd-chart-note">基准日 <b>${esc(sl.baseDate)}</b> 合计 <b>${_gjdFmt(sl.baseShare, 1)}</b> → <b>${esc(sl.endDate)}</b> 合计 <b>${_gjdFmt(sl.endShare, 1)} 亿份</b>；`
    + `区间累计净申赎 <b class="${sl.cumTotal >= 0 ? 'up' : 'down'}">${_gjdSigned(sl.cumTotal, 1)} 亿份</b>（= 区间末 − 基准）。正=净申购，负=净赎回；共 ${sl.nTradingDays} 个交易日。`
    + `蓝线以基准日 ${esc(sl.baseDate)} 的 0 为起点逐日累加（右轴读数）；份额按日频披露、T+1 才可得，刷新盘中行情不会改动份额面板。</div>`
    + `</div>`
    // Card 2: 加仓指数估算
    + `<div class="card gjd-chart-card">`
    + `<div class="gjd-cc-hd">`
    + `<div class="gjd-cc-title">GJD 加仓指数估算 <button type="button" class="gjd-algo-btn" onclick="toggleGjdAlgo('idx')">算法说明 <span>?</span></button></div>`
    + `<span class="gjd-cc-asof">份额截至 ${esc(endShort)} (T+1)</span>`
    + `</div>`
    + _gjdRangeBtnsHtml()
    + `<div id="gjdAlgo_idx" class="gjd-algo-box ${GJD_STATE.algoOpen.idx ? '' : 'hidden'}">`
    + `<b>口径与双轴提醒：</b><code>加仓指数 = 100 × 当日核心池总份额 ÷ 所选区间首日总份额</code>，高于 100 为净加仓、低于 100 为净减仓，不受基金净值涨跌影响。右轴为沪深300（000300.SH）未复权收盘点位；<b>双轴独立定标，只看拐点先后与同/反向关系，两条线交叉位置没有含义</b>。`
    + `</div>`
    + svg2
    + `<div class="gjd-legend-row">`
    + `<span><i class="gjd-lg-line is-brand"></i> 加仓指数（左轴 · 区间首日 = 100）</span>`
    + `<span><i class="gjd-lg-line is-gray"></i> 沪深300 收盘（右轴 · 点位，未复权）</span>`
    + `</div>`
    + `<div class="gjd-chart-note">基准日 <b>${esc(sl.baseDate)}</b> 合计 <b>${_gjdFmt(sl.baseShare, 1)} 亿份 = 100</b>；最新 <b>${esc(sl.endDate)}</b> 为 <b>${sl.endAddIdx.toFixed(1)}</b>（${posWord}）。`
    + `校验：(最新总份额 − 基准) ÷ 基准 = <b>${_gjdSigned(chgPct, 2)}%</b>，与左图累计净申赎同源。`
    + (hsHas && hsChgPct != null
      ? `右轴灰线为沪深300收盘点位，同期由 <b>${_gjdFmt(hsFirstVal, 1)}</b> 点到 <b>${_gjdFmt(hsLastVal, 1)}</b> 点（<b class="${hsChgPct >= 0 ? 'up' : 'down'}">${_gjdSigned(hsChgPct, 2)}%</b>）；两条线各用各自纵轴，交叉位置没有含义。`
      : '份额按日频披露、T+1 才可得。')
    + `</div>`
    + `</div>`
    + `</div>`;

  // 挂载交互十字准线（复用站点全局 attachSvgCrosshair）
  if (typeof attachSvgCrosshair === 'function') {
    const h1 = $('gjdShareSvgHost');
    if (h1) {
      attachSvgCrosshair(h1, {
        W: W1, H: H1, padL: padL1, padR: padR1, topY: padT1, botY: padT1 + plotH1, count: n, xAt: xAt1, bandW: 6,
        markers: i => {
          const out = [];
          if (sl.cumNet[i] != null) out.push({ y: yCum(sl.cumNet[i]), color: 'var(--brand)' });
          if (i > 0) out.push({ y: yBar(sl.barDaily[i]), color: sl.barDaily[i] >= 0 ? 'var(--up)' : 'var(--down)' });
          return out;
        },
        renderTip: i => {
          const d = sl.dates[i];
          const b = sl.barDaily[i];
          const c = sl.cumNet[i];
          const tot = sl.totalShares[i];
          const st = sl.stale[i] ? ' · ⚠未日更' : '';
          return `<div class="tip-hd"><b>${esc(d)} ${_gjdWeekday(d)}</b><span>${i === 0 ? '区间基准日' : 'T+1 份额'}${st}</span></div>`
            + `<div class="tip-row"><span>当日净申赎</span><b class="${b > 0 ? 'up' : (b < 0 ? 'down' : '')}">${i === 0 ? '基准日' : _gjdSigned(b, 2) + ' 亿份'}</b></div>`
            + `<div class="tip-row"><span>区间累计净申赎</span><b class="brand">${_gjdSigned(c, 2)} 亿份</b></div>`
            + `<div class="tip-row"><span>核心池总份额</span><b>${_gjdFmt(tot, 1)} 亿份</b></div>`;
        },
      });
    }
    const h2 = $('gjdIdxSvgHost');
    if (h2) {
      attachSvgCrosshair(h2, {
        W: W2, H: H2, padL: padL2, padR: padR2, topY: padT2, botY: padT2 + plotH2, count: n, xAt: xAt2, bandW: 6,
        markers: i => {
          const out = [];
          if (sl.addIdx[i] != null) out.push({ y: yIdx(sl.addIdx[i]), color: 'var(--brand)' });
          if (sl.hs300[i] != null) out.push({ y: yHs(sl.hs300[i]), color: 'var(--sub)' });
          return out;
        },
        renderTip: i => {
          const d = sl.dates[i];
          const ix = sl.addIdx[i];
          const hs = sl.hs300[i];
          const hsR = (hs != null && hsFirstVal) ? ((hs - hsFirstVal) / hsFirstVal * 100) : null;
          return `<div class="tip-hd"><b>${esc(d)} ${_gjdWeekday(d)}</b><span>加仓指数 vs 沪深300</span></div>`
            + `<div class="tip-row"><span>GJD 加仓指数</span><b class="brand">${ix != null ? ix.toFixed(1) : '—'} (${_gjdSigned((ix || 100) - 100, 1)}%)</b></div>`
            + `<div class="tip-row"><span>核心池总份额</span><b>${_gjdFmt(sl.totalShares[i], 1)} 亿份</b></div>`
            + `<div class="tip-row"><span>沪深300 收盘</span><b>${hs != null ? _gjdFmt(hs, 1) : '—'}${hsR != null ? ` (${_gjdSigned(hsR, 2)}%)` : ''}</b></div>`;
        },
      });
    }
  }
}

/* ---------- 渲染 3：日内累计成交额（今日 vs 20日同时点均值） + 近20日成交额柱图 ---------- */
function _renderGjdIntradayAnd20d(ctx) {
  const host = $('gjdIntradayGrid');
  if (!host) return;
  const D = ctx.D;
  const ser = D.series || {};
  const intr = D.intraday || {};
  const dates = D.dates || [];

  // 左图：核心池近 20 日成交额柱图（截至 viewIdx）
  const start20 = Math.max(0, ctx.viewIdx - 19);
  const d20 = dates.slice(start20, ctx.viewIdx + 1);
  const a20 = (ser.pool_amt_yi || []).slice(start20, ctx.viewIdx + 1).map((x, k) => {
    if (!ctx.isHist && k === (ctx.viewIdx - start20) && ctx.poolActualYi != null) return ctx.poolActualYi;
    return x != null ? Number(x) : 0;
  });

  const W = 560, H = 192, padL = 44, padR = 16, padT = 18, padB = 26;
  const pW = W - padL - padR, pH = H - padT - padB;
  const maxA = Math.max(50, ...a20, ctx.avg20Yi || 0) * 1.15;
  const yA = v => padT + ((maxA - v) / maxA) * pH;
  const bw = Math.max(6, (pW / Math.max(1, a20.length)) * 0.64);
  const stepX = pW / Math.max(1, a20.length);

  const bars20 = a20.map((v, i) => {
    const cx = padL + stepX * (i + 0.5);
    const isLast = i === a20.length - 1;
    const h = Math.max(1, (v / maxA) * pH);
    const fill = isLast ? 'var(--up)' : 'var(--brand)';
    return `<rect x="${(cx - bw / 2).toFixed(1)}" y="${(padT + pH - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" fill="${fill}" opacity="${isLast ? '0.92' : '0.45'}" rx="2"><title>${d20[i]} 核心池成交 ${v.toFixed(1)}亿</title></rect>`;
  }).join('');

  const avgLineY = ctx.avg20Yi ? yA(ctx.avg20Yi) : null;
  const xLbls20 = [0, Math.floor((d20.length - 1) / 2), d20.length - 1].map((idx, k) => {
    const cx = padL + stepX * (idx + 0.5);
    return `<text x="${cx.toFixed(1)}" y="${H - 7}" text-anchor="${k === 0 ? 'start' : (k === 2 ? 'end' : 'middle')}" font-size="9.2" font-family="var(--mono)" fill="var(--sub)">${_gjdShortDate(d20[idx], false)}</text>`;
  }).join('');

  const svg20 = `<svg viewBox="0 0 ${W} ${H}" class="gjd-chart-svg" aria-label="核心池近20日成交额">`
    + [maxA, maxA / 2, 0].map(tv => {
      const yy = yA(tv);
      return `<line x1="${padL}" y1="${yy.toFixed(1)}" x2="${W - padR}" y2="${yy.toFixed(1)}" stroke="var(--border)" stroke-width="0.8" />`
        + `<text x="${padL - 5}" y="${(yy + 3.2).toFixed(1)}" text-anchor="end" font-size="9.2" font-family="var(--mono)" fill="var(--sub)">${Math.round(tv)}</text>`;
    }).join('')
    + bars20
    + (avgLineY != null
      ? `<line x1="${padL}" y1="${avgLineY.toFixed(1)}" x2="${W - padR}" y2="${avgLineY.toFixed(1)}" stroke="var(--warn)" stroke-width="1.2" stroke-dasharray="4,3" />`
        + `<text x="${W - padR - 2}" y="${(avgLineY - 4).toFixed(1)}" text-anchor="end" font-size="9.0" font-weight="700" font-family="var(--mono)" fill="var(--warn)">20日均 ${_gjdFmt(ctx.avg20Yi, 0)}亿</text>`
      : '')
    + xLbls20
    + `</svg>`;

  // 右图：日内累计成交额（当日累计 vs 20日同时点均值累计）
  const slots = intr.slots || [];
  const histMap = intr.hist_5m_cum || {};
  const todayCurve = ctx.isHist ? (histMap[ctx.viewDate] || []) : (intr.today_cum_yi || []);
  const avgCurve = (intr.avg20_shape || []).map(p => Math.round((ctx.avg20Yi || intr.avg20_total_yi || 0) * p * 100) / 100);
  const hasCurve = slots.length === 48 && todayCurve.length >= 2 && avgCurve.length === 48;

  let svgIntr = `<div class="empty" style="padding:32px 10px;">该历史日期超出近 20 日 5 分钟 K 线覆盖范围，暂无日内累计曲线</div>`;
  if (hasCurve) {
    // 盘中仅绘制到行情时点，收盘画满 48 根
    let cutLen = todayCurve.length;
    if (!ctx.isHist && ctx.hhmm < '15:00') {
      const idxCut = slots.findIndex(t => t > ctx.hhmm);
      if (idxCut > 0) cutLen = Math.min(cutLen, idxCut);
    }
    const maxI = Math.max(20, ...avgCurve, ...todayCurve.slice(0, cutLen)) * 1.12;
    const xI = i => padL + (i / 47) * pW;
    const yI = v => padT + ((maxI - v) / maxI) * pH;
    const avgPath = avgCurve.map((v, i) => `${i === 0 ? 'M' : 'L'}${xI(i).toFixed(1)},${yI(v).toFixed(1)}`).join(' ');
    const curSlice = todayCurve.slice(0, cutLen);
    const curPath = curSlice.map((v, i) => `${i === 0 ? 'M' : 'L'}${xI(i).toFixed(1)},${yI(v).toFixed(1)}`).join(' ');
    const curArea = `${curPath} L${xI(curSlice.length - 1).toFixed(1)},${(padT + pH).toFixed(1)} L${xI(0).toFixed(1)},${(padT + pH).toFixed(1)} Z`;
    const curLast = curSlice[curSlice.length - 1];
    const noonX = xI(23.5);
    svgIntr = `<svg viewBox="0 0 ${W} ${H}" class="gjd-chart-svg" aria-label="日内累计成交额对比">`
      + [maxI, maxI / 2, 0].map(tv => {
        const yy = yI(tv);
        return `<line x1="${padL}" y1="${yy.toFixed(1)}" x2="${W - padR}" y2="${yy.toFixed(1)}" stroke="var(--border)" stroke-width="0.8" />`
          + `<text x="${padL - 5}" y="${(yy + 3.2).toFixed(1)}" text-anchor="end" font-size="9.2" font-family="var(--mono)" fill="var(--sub)">${Math.round(tv)}</text>`;
      }).join('')
      + `<line x1="${noonX.toFixed(1)}" y1="${padT}" x2="${noonX.toFixed(1)}" y2="${padT + pH}" stroke="var(--border)" stroke-dasharray="3,3" />`
      + `<path d="${avgPath}" fill="none" stroke="var(--brand)" stroke-width="1.5" stroke-dasharray="4,3" opacity="0.85" />`
      + `<path d="${curArea}" fill="var(--up)" opacity="0.09" />`
      + `<path d="${curPath}" fill="none" stroke="var(--up)" stroke-width="2.1" stroke-linejoin="round" />`
      + `<circle cx="${xI(curSlice.length - 1).toFixed(1)}" cy="${yI(curLast).toFixed(1)}" r="3.4" fill="var(--up)" stroke="var(--surface)" stroke-width="1.4" />`
      + `<text x="${(xI(curSlice.length - 1) - 6).toFixed(1)}" y="${Math.max(padT + 11, yI(curLast) - 7).toFixed(1)}" text-anchor="end" font-size="9.8" font-weight="800" font-family="var(--mono)" fill="var(--up)">${_gjdFmt(curLast, 1)}亿</text>`
      + `<text x="${W - padR - 2}" y="${(yI(avgCurve[47]) - 5).toFixed(1)}" text-anchor="end" font-size="9.0" font-family="var(--mono)" fill="var(--brand)">20日均 ${_gjdFmt(avgCurve[47], 1)}亿</text>`
      + [[0, '09:35', 'start'], [11, '10:30', 'middle'], [23, '11:30', 'middle'], [35, '14:00', 'middle'], [47, '15:00', 'end']].map(([idx, t, a]) =>
        `<text x="${xI(idx).toFixed(1)}" y="${H - 7}" text-anchor="${a}" font-size="9.2" font-family="var(--mono)" fill="var(--sub)">${t}</text>`
      ).join('')
      + `</svg>`;
  }

  host.innerHTML = `<div class="gjd-dual-grid">`
    + `<div class="card gjd-chart-card">`
    + `<div class="gjd-cc-hd"><div class="gjd-cc-title">核心池近 20 日成交额（亿元）</div><span class="gjd-cc-asof">红柱 = ${esc(ctx.viewDate)}</span></div>`
    + svg20
    + `</div>`
    + `<div class="card gjd-chart-card">`
    + `<div class="gjd-cc-hd"><div class="gjd-cc-title">日内累计成交额：当日 vs 20日同时点均值</div><span class="gjd-cc-asof">5分钟形态 · ${intr.curve_days || 0}日样本</span></div>`
    + svgIntr
    + `<div class="gjd-legend-row" style="margin-top:4px;">`
    + `<span><i class="gjd-lg-line is-up"></i> ${ctx.isHist ? esc(ctx.viewDate) : '今日'}累计（亿元）</span>`
    + `<span><i class="gjd-lg-line is-brand is-dash"></i> 20日均值累计（按历史同时点进度）</span>`
    + `</div>`
    + `</div>`
    + `</div>`;
}

/* ---------- 渲染 4：核心 20 只宽基 ETF 明细表（支持历史回看 + 表头排序 + 点击看K线） ---------- */
function renderGjdTable() {
  const host = $('gjdTableHost');
  if (!host || !GJD_STATE.data) return;
  const ctx = _gjdBuildActiveContext();
  const D = ctx.D;
  const hist = D.etf_hist || {};
  const lq = (!ctx.isHist && GJD_STATE.liveQuotes) ? GJD_STATE.liveQuotes : null;

  const rows = (D.etfs || []).map(e => {
    const h = hist[e.code] || {};
    if (ctx.isHist) {
      const i = ctx.viewIdx;
      const cl = h.c ? h.c[i] : null;
      const pct = h.p ? h.p[i] : null;
      const amt = h.a ? h.a[i] : null;
      const sh = h.s ? h.s[i] : null;
      const shPrev = (h.s && i > 0) ? h.s[i - 1] : null;
      const dSh = (sh != null && shPrev != null) ? Math.round((sh - shPrev) * 100) / 100 : null;
      const estNet = (!ctx.staleDay && dSh != null && cl != null) ? Math.round(dSh * cl * 100) / 100 : null;
      const priorA = (h.a || []).slice(Math.max(0, i - 20), i).filter(x => x != null);
      const avg20 = priorA.length ? priorA.reduce((a, b) => a + b, 0) / priorA.length : null;
      const hist250 = (h.a || []).slice(Math.max(0, i - 250), i);
      return {
        ...e,
        close: cl,
        pct,
        amt_yi: amt,
        mult_same_time: (amt != null && avg20 && avg20 > 0) ? Math.round((amt / avg20) * 100) / 100 : null,
        pct250: _gjdPctRank(amt, hist250),
        active_net_yi: estNet,
        share_yi: sh,
        delta_share_yi: dSh,
        aum_yi: (sh != null && cl != null) ? Math.round(sh * cl * 10) / 10 : null,
        spark20: (h.a || []).slice(Math.max(0, i - 19), i + 1).map(x => Number(x || 0)),
      };
    }
    if (lq && lq[e.code]) {
      const q = lq[e.code];
      const mult = (q.amt_yi != null && e.avg20_yi && e.avg20_yi > 0 && ctx.progress > 0)
        ? Math.round((q.amt_yi / (e.avg20_yi * ctx.progress)) * 100) / 100
        : e.mult_same_time;
      return {
        ...e,
        close: q.close,
        pct: q.pct,
        amt_yi: q.amt_yi,
        active_net_yi: q.active_net_yi,
        mult_same_time: mult,
        aum_yi: (e.share_yi != null && q.close != null) ? Math.round(e.share_yi * q.close * 10) / 10 : e.aum_yi,
      };
    }
    return e;
  });

  const k = GJD_STATE.sortKey;
  const dir = GJD_STATE.sortDir;
  rows.sort((a, b) => {
    const va = a[k] == null ? -1e18 : Number(a[k]);
    const vb = b[k] == null ? -1e18 : Number(b[k]);
    return (va - vb) * dir;
  });

  const th = (key, label) => {
    const act = GJD_STATE.sortKey === key;
    const arr = act ? (dir < 0 ? ' ↓' : ' ↑') : '';
    return `<th class="gjd-th-sort ${act ? 'active' : ''}" onclick="sortGjdTable('${key}')">${label}${arr}</th>`;
  };

  const miniSpark = vals => {
    if (!Array.isArray(vals) || vals.length < 2) return '—';
    const mx = Math.max(0.1, ...vals);
    const w = 54, h = 18;
    const bw = Math.max(1.5, (w / vals.length) - 0.8);
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="vertical-align:middle;">`
      + vals.map((v, i) => {
        const bh = Math.max(1, (v / mx) * (h - 2));
        const isEnd = i === vals.length - 1;
        return `<rect x="${(i * (w / vals.length)).toFixed(1)}" y="${(h - bh).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" fill="${isEnd ? 'var(--up)' : 'var(--brand)'}" opacity="${isEnd ? '0.9' : '0.45'}" />`;
      }).join('')
      + `</svg>`;
  };

  const metaEl = $('gjdTableMeta');
  if (metaEl) {
    metaEl.textContent = `${rows.length} 只核心池 · 点表头排序 · 份额截至 ${ctx.shareAsOfDate} (T+1)`;
  }

  host.innerHTML = `<div class="clean-tbl-wrap"><table class="clean-list-tbl gjd-tbl"><thead><tr>`
    + `<th>#</th><th>ETF / 代码</th><th>跟踪指数</th>`
    + th('aum_yi', '规模(亿)')
    + th('amt_yi', '成交额(亿)')
    + th('mult_same_time', '同时点倍数')
    + th('pct250', '1年分位')
    + th('active_net_yi', ctx.isHist ? '申赎估算(亿)' : '主动净买(亿)')
    + th('pct', '涨跌')
    + th('share_yi', '份额(亿份)')
    + th('delta_share_yi', '日变动')
    + `<th>近20日量</th>`
    + th('hj25_ratio_pct', '汇金25年报')
    + `</tr></thead><tbody>`
    + rows.map((r, idx) => {
      const hotRow = (r.pct250 != null && r.pct250 >= 0.90) || (r.mult_same_time != null && r.mult_same_time >= 2.2);
      const hjTxt = r.hj25_share_yi != null ? `${r.hj25_share_yi.toFixed(0)}亿份 (${r.hj25_ratio_pct}%)` : '—';
      return `<tr class="${hotRow ? 'row-danger' : ''}" onclick="openChartDrawer('${_jsArg(r.code)}','${_jsArg(r.name)}','',null)">`
        + `<td class="mono sub">${idx + 1}</td>`
        + `<td><b class="tbl-nm">${esc(r.name)}</b> <span class="mono sub">${esc(r.code)}</span></td>`
        + `<td><span class="badge b-brand" style="margin-left:0;">${esc(r.group)}</span></td>`
        + `<td class="mono">${_gjdFmt(r.aum_yi, 0)}</td>`
        + `<td class="mono"><b>${_gjdFmt(r.amt_yi, 2)}</b></td>`
        + `<td class="mono ${r.mult_same_time >= 1.8 ? 'up' : 'sub'}">${r.mult_same_time != null ? r.mult_same_time.toFixed(2) + 'x' : '—'}</td>`
        + `<td class="mono ${r.pct250 >= 0.9 ? 'up' : 'sub'}">${r.pct250 != null ? (r.pct250 * 100).toFixed(0) + '%' : '—'}</td>`
        + `<td class="mono ${r.active_net_yi > 0 ? 'up' : (r.active_net_yi < 0 ? 'down' : 'sub')}"><b>${_gjdSigned(r.active_net_yi, 2)}</b></td>`
        + `<td class="mono ${pCls(r.pct)}"><b>${fPct(r.pct)}</b></td>`
        + `<td class="mono">${_gjdFmt(r.share_yi, 1)}</td>`
        + `<td class="mono ${r.delta_share_yi > 0 ? 'up' : (r.delta_share_yi < 0 ? 'down' : 'sub')}">${_gjdSigned(r.delta_share_yi, 2)}</td>`
        + `<td>${miniSpark(r.spark20)}</td>`
        + `<td class="mono sub" style="font-size:0.75rem;">${hjTxt}</td>`
        + `</tr>`;
    }).join('')
    + `</tbody></table></div>`;
}

/* ---------- 渲染 5：折叠式「汇金事件时间轴」+「2025 年报官方持仓基准表」 ---------- */
function _renderGjdExtras(ctx) {
  const host = $('gjdExtrasBox');
  if (!host) return;
  const D = ctx.D;
  const evs = D.policy_events || [];
  const bms = D.official_benchmark_2025 || [];

  const evHtml = evs.map(ev => {
    const px = ev.px || {};
    const pxLine = px.sh != null
      ? `<div class="gjd-ev-px mono">上证 <b class="${pCls(px.sh)}">${fPct(px.sh)}</b> (${px.shc || '—'}) · 沪深300 <b class="${pCls(px.hs)}">${fPct(px.hs)}</b> · 510300 <b>${px.amt || '—'}亿</b></div>`
      : '';
    return `<div class="gjd-ev-item">`
      + `<div class="gjd-ev-top"><span class="mono gjd-ev-date">${esc(ev.date)}</span><span class="badge b-brand" style="margin-left:0;">${esc(ev.basis)}</span></div>`
      + `<div class="gjd-ev-title">${esc(ev.title)}</div>`
      + `<div class="gjd-ev-desc">${esc(ev.desc)}</div>`
      + pxLine
      + `</div>`;
  }).join('');

  const bmHtml = `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr>`
    + `<th>机构主体（2025 年报口径 · 绝版公开基准）</th><th>持有 ETF 数</th><th>持仓份额(亿份)</th><th>持仓市值(亿元)</th><th>平均持仓占比</th>`
    + `</tr></thead><tbody>`
    + bms.map(b => `<tr><td><b>${esc(b.inst)}</b></td><td class="mono">${b.etf_count}</td><td class="mono">${_gjdFmt(b.share_yi, 0)}</td><td class="mono"><b>${_gjdFmt(b.mv_yi, 0)}</b></td><td class="mono sub">${b.avg_ratio_pct != null ? b.avg_ratio_pct.toFixed(1) + '%' : '—'}</td></tr>`).join('')
    + `<tr style="font-weight:800;"><td>合计（逾 1.54 万亿）</td><td class="mono">—</td><td class="mono">—</td><td class="mono">15,440</td><td class="mono sub">—</td></tr>`
    + `</tbody></table></div>`
    + `<div class="sub" style="font-size:0.78125rem;margin-top:8px;">口径提醒：证监会 2026-03-13 新准则自 2026-05-01 起取消上市基金列示前十名持有人强制条款，2025 年报（截至 2025-12-31）为最后一期完整公开实名基准；本页 20 只名单仅作历史上汇金重点配置宽基标签，不代表实时持仓。</div>`;

  host.innerHTML = `<details class="clean-fold" data-fold-id="gjd-events">`
    + `<summary><span>📅 查看汇金历次出手与政策事件轴（${evs.length} 个公开核验节点）</span><span class="card-meta">附对应交易日原始收盘读数</span></summary>`
    + `<div class="clean-fold-body"><div class="gjd-ev-strip">${evHtml}</div></div>`
    + `</details>`
    + `<details class="clean-fold" data-fold-id="gjd-benchmark">`
    + `<summary><span>🏛️ 查看 GJD 官方持仓基准（2025 年报绝版实名口径 · 合计 1.54 万亿）</span><span class="card-meta">中央汇金 / 诚通 / 国新</span></summary>`
    + `<div class="clean-fold-body">${bmHtml}</div>`
    + `</details>`;
}

async function renderGjdTracker() {
  const heroHost = $('gjdHeroBox');
  if (!heroHost) return;
  const data = await ensureGjdTrackerData();
  if (!data || !data.ok) {
    heroHost.innerHTML = `<div class="card"><div class="empty">${GJD_STATE.failed ? '暂未加载到 GJD 追踪数据包（请先运行 python -m market_radar.gjd_tracker 导出）' : '正在加载 GJD 1年期份额与加仓指数数据…'}</div></div>`;
    return;
  }
  const ctx = _gjdBuildActiveContext();
  _renderGjdHero(ctx);
  _renderGjdShareAndIndexCharts(ctx);
  _renderGjdIntradayAnd20d(ctx);
  renderGjdTable();
  _renderGjdExtras(ctx);
}
