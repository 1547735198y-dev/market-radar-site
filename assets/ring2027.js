/* ================= 杨玉 2027 十环双层纯进攻作战台 v4.0 (assets/ring2027.js) ================= */
/* 纯前端响应式渲染：0-4级大盘仪表盘 × 重远BIAS60 × 60日时间轴 × v4.0双层纯进攻+511360泊车 × 50万+L1预备库 × 交互式SOP × 主力ETF赛马 × 游骑兵五维候选池 */

const RING2027_UI = {
  previewKey: 'active',
  showFullMatrix: false,
  l2Filter: 'all',
  l3Filter: 'all',
  auditShowAllRules: false,
  auditShowHoldings: false,
  auditSimOpen: false,
  auditUseLiveRecalc: false,
  auditCustomReport: null,
  auditBaselineScore: null,
  auditSimLabel: ''
};

const RING2027_REGIME_COLORS = {
  0: { main: '#3b82f6', bg: 'rgba(59,130,246,0.13)', label: '冰点空头' },
  1: { main: '#f59e0b', bg: 'rgba(245,158,11,0.14)', label: '弱势防守' },
  2: { main: '#0d9488', bg: 'rgba(13,148,136,0.14)', label: '震荡平衡' },
  3: { main: '#e11d48', bg: 'rgba(225,29,72,0.14)', label: '主升进攻' },
  4: { main: '#8b5cf6', bg: 'rgba(139,92,246,0.15)', label: '狂热警戒' }
};

const RING2027_L1_CODE_SET = new Set([
  '512890','510880','515080','515180','515450','159545','563020',
  '513630','518880','511010','511090','511260','511360','511880','511990','511660'
]);
const RING2027_CASH_EQ_SET = new Set(['511360','511880','511990','511660','511700','511900']);
const RING2027_BOND_RESERVE_SET = new Set(['511260','511010','511090']);
const RING2027_BROAD_ETF_SECTORS = new Set(['宽基指数', '海外宽基/美股', '红利/低波压舱']);
const RING2027_L1_REBOOT_THRESHOLD = 500000;

function _r27Money(v) {
  const n = Number(v || 0);
  return n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function _r27Wan(v) {
  const n = Number(v || 0);
  return (n / 10000).toFixed(2) + '万';
}

function _r27SopStorageKey(d8) {
  return 'radar_ring2027_sop_' + String(d8 || 'latest');
}

function _r27LoadSopMap(d8) {
  try {
    const raw = safeGet(_r27SopStorageKey(d8));
    return raw ? (JSON.parse(raw) || {}) : {};
  } catch (_) {
    return {};
  }
}

function toggleRing2027SopItem(itemId, checked) {
  const s27 = STATE.data && STATE.data.system_2027;
  if (!s27) return;
  const d8 = s27.trade_date || STATE.data.view_date || 'latest';
  const mp = _r27LoadSopMap(d8);
  mp[itemId] = !!checked;
  safeSet(_r27SopStorageKey(d8), JSON.stringify(mp));
  renderRing2027Sop(s27);
}

function resetRing2027SopToday() {
  const s27 = STATE.data && STATE.data.system_2027;
  if (!s27) return;
  const d8 = s27.trade_date || STATE.data.view_date || 'latest';
  safeRemove(_r27SopStorageKey(d8));
  renderRing2027Sop(s27);
  toast('🔄 已重置本交易日 SOP 打卡状态');
}

function setRing2027PreviewKey(key) {
  RING2027_UI.previewKey = key || 'active';
  const s27 = STATE.data && STATE.data.system_2027;
  if (s27) renderRing2027Allocation(s27);
}

function toggleRing2027Matrix() {
  RING2027_UI.showFullMatrix = !RING2027_UI.showFullMatrix;
  const s27 = STATE.data && STATE.data.system_2027;
  if (s27) renderRing2027Allocation(s27);
}

function setRing2027L2Filter(f) {
  RING2027_UI.l2Filter = f || 'all';
  const s27 = STATE.data && STATE.data.system_2027;
  if (s27) renderRing2027L2(s27);
}

function setRing2027L3Filter(f) {
  RING2027_UI.l3Filter = f || 'all';
  const s27 = STATE.data && STATE.data.system_2027;
  if (s27) renderRing2027L3(s27);
}

/* 1. 指挥总览页顶部「2027 十环作战台」快捷状态条 */
function renderOverviewRing2027Banner() {
  const el = $('ovRing2027Banner');
  if (!el) return;
  const s27 = STATE.data && STATE.data.system_2027;
  if (!s27 || !s27.ok) {
    el.classList.add('hidden');
    return;
  }
  el.classList.remove('hidden');
  const th = s27.thermometer || {};
  const ap = s27.allocation_plan || {};
  const l2s = (s27.l2_etf_horse_race && s27.l2_etf_horse_race.summary) || {};
  const l3s = (s27.l3_candidates && s27.l3_candidates.summary) || {};
  const lvl = Number(th.regime_level || 0);
  const rc = RING2027_REGIME_COLORS[lvl] || RING2027_REGIME_COLORS[0];
  const buyBadge = ap.allow_new_buy
    ? '<span class="pill down">✅ 允许按预案试仓</span>'
    : '<span class="pill up">🔒 锁死新开买单</span>';
  let auditChip = '';
  if (!(typeof isPrivateLocked === 'function' && isPrivateLocked())) {
    const ca = STATE.briefs && STATE.briefs.constitution_audit;
    if (ca && typeof ca.score === 'number') {
      const aCls = (ca.score < 60 || ca.lockout_triggered) ? 'up' : (ca.score < 85 ? '' : 'down');
      auditChip = `<span class="pill ${aCls}">⚖️ 宪法体检 <b>${ca.score}分·${esc(ca.grade || '')}级</b></span>`;
    }
  }

  const l1Active = !!ap.l1_active;
  const l1w = l1Active ? Math.round(Number(ap.l1_ratio || 0.35) * 100) : 0;
  const chw = Math.round(Number(ap.standby_cash_min_ratio ?? (l1Active ? 0.55 : 1.0)) * 100);
  const l2w = Math.round(Number(ap.l2_cap_ratio || 0) * 100);
  const l3w = Math.max(0, 100 - l1w - chw - l2w);
  const miniStack = `<span style="display:inline-flex;width:88px;height:8px;border-radius:99px;overflow:hidden;vertical-align:middle;border:1px solid var(--border);">`
    + (l1w > 0 ? `<i style="width:${l1w}%;background:#0284c7;"></i>` : '')
    + `<i style="width:${chw}%;background:#059669;"></i>`
    + `<i style="width:${l2w}%;background:#4f46e5;"></i>`
    + `<i style="width:${l3w}%;background:#ea580c;"></i>`
    + `</span>`;
  const allocSummary = l1Active
    ? `L1 <b>${_r27Wan(ap.l1_rmb)}</b> · 现金 <b>≥${_r27Wan(ap.standby_cash_min_rmb)}</b> · 进攻 <b>≤${_r27Wan((ap.l2_cap_rmb || 0) + (ap.l3_cap_rmb || 0))}</b>`
    : `511360泊车 <b>≥${_r27Wan(ap.standby_cash_min_rmb)}</b> · 主力ETF <b>≤${_r27Wan(ap.l2_cap_rmb)}</b> · 游骑兵 <b>≤${_r27Wan(ap.l3_cap_rmb)}</b>`;

  el.innerHTML = `<div class="r27-ov-banner" style="border-left:4px solid ${rc.main};padding:8px 13px;" onclick="switchTab('ring2027')">`
    + `<div class="r27-ov-left">`
    + `<span class="r27-lvl-chip" style="background:${rc.bg};color:${rc.main};">🎯 2027十环 v4.0 · ${esc(th.regime_tag || '【0级】')}${esc(th.regime_name || '')}</span>`
    + `${buyBadge}${auditChip}`
    + `<span class="r27-ov-kv" style="display:inline-flex;align-items:center;gap:6px;">${miniStack} <span>${allocSummary}</span></span>`
    + `</div>`
    + `<button class="r27-jump-btn" type="button" onclick="event.stopPropagation();switchTab('ring2027')">十环作战台 ›</button>`
    + `</div>`;
}

/* 2. 半圆五档 (0-4级) SVG 仪表盘生成 */
function _renderRegimeGaugeSVG(level, bullCount, validCount, allowBuy) {
  const lvl = Math.max(0, Math.min(4, Number(level || 0)));
  const cx = 130, cy = 122, r = 92;
  const segColors = ['#3b82f6', '#f59e0b', '#0d9488', '#e11d48', '#8b5cf6'];
  const segLabels = ['0级冰点', '1级防守', '2级平衡', '3级主升', '4级沸点'];

  function polar(deg, rad) {
    const a = (180 - deg) * Math.PI / 180;
    return [cx + rad * Math.cos(a), cy - rad * Math.sin(a)];
  }

  let arcs = '';
  for (let i = 0; i < 5; i++) {
    const a0 = i * 36 + 1.4;
    const a1 = (i + 1) * 36 - 1.4;
    const [x0, y0] = polar(a0, r);
    const [x1, y1] = polar(a1, r);
    const isAct = (i === lvl);
    const op = isAct ? '1' : '0.26';
    const sw = isAct ? '18' : '13';
    arcs += `<path d="M ${x0.toFixed(1)} ${y0.toFixed(1)} A ${r} ${r} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}" fill="none" stroke="${segColors[i]}" stroke-width="${sw}" stroke-linecap="round" opacity="${op}" />`;
    const [lx, ly] = polar(i * 36 + 18, r + 26);
    arcs += `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" font-size="9.5" font-weight="${isAct ? '800' : '600'}" fill="${isAct ? segColors[i] : 'var(--sub)'}">${segLabels[i]}</text>`;
  }

  const needleDeg = lvl * 36 + 18;
  const [nx, ny] = polar(needleDeg, r - 18);
  const actCol = segColors[lvl];

  return `<svg viewBox="-14 0 288 154" class="r27-gauge-svg" aria-label="2027十环0至4级大盘温度计">`
    + arcs
    + `<line x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="${actCol}" stroke-width="3.2" stroke-linecap="round" />`
    + `<circle cx="${cx}" cy="${cy}" r="6.5" fill="${actCol}" />`
    + `<circle cx="${cx}" cy="${cy}" r="2.8" fill="var(--surface)" />`
    + `<text x="${cx}" y="${cy - 24}" text-anchor="middle" font-size="22" font-weight="900" fill="${actCol}">【${lvl}级】</text>`
    + `<text x="${cx}" y="${cy + 20}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--sub)">${bullCount}/${validCount} 站上MA20 · ${allowBuy ? '允许试仓' : '禁开新仓'}</text>`
    + `</svg>`;
}

/* 3. 重远 BIAS60 极值钟摆水平尺 */
function _renderBias60PendulumRow(label, val, coldTh, boilTh) {
  const v = Number(val || 0);
  const minSpan = Math.min(-30, coldTh - 6);
  const maxSpan = Math.max(35, boilTh + 6);
  const toPos = x => Math.max(1, Math.min(99, ((x - minSpan) / (maxSpan - minSpan)) * 100));
  const curPos = toPos(v);
  const coldPos = toPos(coldTh);
  const zeroPos = toPos(0);
  const boilPos = toPos(boilTh);
  const isBoil = v >= boilTh;
  const isCold = v <= coldTh;
  const dotCol = isBoil ? '#8b5cf6' : (isCold ? '#3b82f6' : (v >= 0 ? 'var(--up)' : 'var(--down)'));
  const stTxt = isBoil ? '🟣过热沸点' : (isCold ? '❄️极寒负极值' : '常态区间');

  return `<div class="r27-bias-row">`
    + `<div class="r27-bias-hd">`
    + `<span><b>${esc(label)}</b> <span class="sub">BIAS60</span></span>`
    + `<span><b class="mono" style="color:${dotCol}">${v >= 0 ? '+' : ''}${v.toFixed(1)}%</b> <span class="r27-mini-tag">${stTxt} (极寒≤${coldTh}% / 沸点≥+${boilTh}%)</span></span>`
    + `</div>`
    + `<div class="r27-bias-track">`
    + `<div class="r27-bias-zone-cold" style="width:${coldPos.toFixed(1)}%"></div>`
    + `<div class="r27-bias-zone-boil" style="left:${boilPos.toFixed(1)}%;width:${(100 - boilPos).toFixed(1)}%"></div>`
    + `<div class="r27-bias-tick" style="left:${zeroPos.toFixed(1)}%" title="60日均线零轴"></div>`
    + `<div class="r27-bias-dot" style="left:${curPos.toFixed(1)}%;background:${dotCol};" title="${esc(label)} BIAS60: ${v.toFixed(2)}%"></div>`
    + `</div>`
    + `</div>`;
}

/* 4. Hero 区：0-4 级温度计 + 重远 BIAS60 + 六大宽基 MA20 卡片 */
function renderRing2027Hero(s27) {
  const el = $('ring2027Hero');
  if (!el) return;
  const th = s27.thermometer || {};
  const ap = s27.allocation_plan || {};
  const lvl = Number(th.regime_level || 0);
  const rc = RING2027_REGIME_COLORS[lvl] || RING2027_REGIME_COLORS[0];

  const idxCards = (th.indices || []).map(x => {
    const ab = !!x.above_ma20;
    const dist = Number(x.dist_ma20_pct || 0);
    const b60 = Number(x.bias60_pct || 0);
    return `<div class="r27-idx-card ${ab ? 'is-bull' : 'is-bear'} clickable-title" onclick="openChartDrawer('${_jsArg(x.code6)}','${_jsArg(x.name)}','${_jsArg(x.ts_code)}',null)" title="点击查看 ${esc(x.name)} 日线与52周K线">`
      + `<div class="r27-idx-top">`
      + `<span class="r27-idx-nm">${ab ? '🟢' : '⚪'} ${esc(x.name)}</span>`
      + `<span class="mono fw-700 ${pCls(x.pct_chg)}">${fPct(x.pct_chg)}</span>`
      + `</div>`
      + `<div class="r27-idx-mid">`
      + `<span class="mono">${Number(x.close || 0).toFixed(2)}</span>`
      + `<span class="sub mono">MA20 ${Number(x.ma20 || 0).toFixed(1)}</span>`
      + `</div>`
      + `<div class="r27-idx-bot">`
      + `<span class="${ab ? 'up' : 'down'} mono">距20线 ${dist >= 0 ? '+' : ''}${dist.toFixed(1)}%</span>`
      + `<span class="sub mono">B60 ${b60 >= 0 ? '+' : ''}${b60.toFixed(1)}%</span>`
      + `</div>`
      + `</div>`;
  }).join('');

  const reasonsHtml = (th.reasons || []).map(r => `<li>${esc(r)}</li>`).join('');

  el.innerHTML = `<div class="r27-hero-grid">`
    + `<div class="card r27-gauge-card" style="border-top:3.5px solid ${rc.main};margin-bottom:0;">`
    + `<div class="card-hd" style="margin-bottom:6px;flex-wrap:wrap;">`
    + `<div class="card-title">🌡️ Ring 1 · 大盘 0–4 级温度计</div>`
    + `<span class="card-meta">数据日 ${esc(s27.trade_date_fmt || fDate(s27.trade_date))}</span>`
    + `</div>`
    + _renderRegimeGaugeSVG(lvl, th.bull_count ?? 0, th.valid_indices ?? 6, ap.allow_new_buy)
    + `<div class="r27-pill-strip">`
    + `<span class="pill" style="background:${rc.bg};color:${rc.main};border-color:transparent;font-weight:800;">${esc(th.regime_tag)}${esc(th.regime_name)}</span>`
    + `<span class="pill">四派情绪 10d <b class="mono">${Number(th.sentiment_10d_ma || 0) >= 0 ? '+' : ''}${Number(th.sentiment_10d_ma || 0).toFixed(2)}</b> / 20d <b class="mono">${Number(th.sentiment_20d_ma || 0) >= 0 ? '+' : ''}${Number(th.sentiment_20d_ma || 0).toFixed(2)}</b></span>`
    + `<span class="pill">25日换筹 <b class="mono">${th.dist_days_25d ?? 0}</b> 天</span>`
    + `</div>`
    + `<div class="r27-action-callout" style="border-left-color:${rc.main};">${esc(ap.action_headline || '')}</div>`
    + `<ul class="r27-reason-list">${reasonsHtml}</ul>`
    + `</div>`
    + `<div class="card" style="margin-bottom:0;">`
    + `<div class="card-hd" style="flex-wrap:wrap;">`
    + `<div class="card-title">🧭 六大宽基日线 MA20 矩阵 × 重远 BIAS60 极值钟摆</div>`
    + `<span class="card-meta">点击任意指数卡打开原生 K 线</span>`
    + `</div>`
    + `<div class="r27-idx-grid">${idxCards}</div>`
    + `<div class="r27-bias-box">`
    + _renderBias60PendulumRow('沪深300', th.hs300_bias60_pct, -13, 18)
    + _renderBias60PendulumRow('创业板指', th.cyb_bias60_pct, -20, 27)
    + _renderBias60PendulumRow('科创50', th.kc50_bias60_pct, -20, 27)
    + `</div>`
    + `</div>`
    + `</div>`;
}

/* 5. 近 60 日大盘 0-4 档位演变 × 重远 BIAS60 时间轴 SVG */
function renderRing2027Timeline(s27) {
  const el = $('ring2027TimelineCard');
  if (!el) return;
  const pts = s27.timeline_60d || [];
  if (pts.length < 2) {
    el.innerHTML = '<div class="card-hd"><div class="card-title">📈 近 60 日大盘 0–4 档位演变时间轴</div></div><div class="empty">历史时间轴样本不足</div>';
    return;
  }

  const W = 860, H = 212, padL = 42, padR = 16;
  const plotW = W - padL - padR;
  const topT = 24, topH = 100;
  const botT = 142, botH = 48;
  const n = pts.length;
  const xAt = i => padL + (i / Math.max(1, n - 1)) * plotW;
  const stepW = plotW / n;

  const b300 = pts.map(p => Number(p.hs300_bias60_pct || 0));
  const bCyb = pts.map(p => Number(p.cyb_bias60_pct || 0));
  const maxAbs = Math.max(22, ...b300.map(Math.abs), ...bCyb.map(Math.abs));
  const minY = -maxAbs, maxY = maxAbs;
  const yBias = v => topT + (1 - (v - minY) / (maxY - minY)) * topH;

  let ribbons = '';
  let capBars = '';
  pts.forEach((p, i) => {
    const lvl = Number(p.regime_level || 0);
    const rc = RING2027_REGIME_COLORS[lvl] || RING2027_REGIME_COLORS[0];
    const rx = padL + i * stepW;
    const tip = `${p.date} | ${p.regime_tag}${p.regime_name} (${p.bull_count}/6多头, 进攻上限≤${p.attack_cap_pct}%) | HS300 BIAS60: ${p.hs300_bias60_pct}% | 创业板 BIAS60: ${p.cyb_bias60_pct}% | 10d情绪: ${p.sentiment_10d_ma}`;
    ribbons += `<rect x="${rx.toFixed(1)}" y="${topT}" width="${Math.max(1.5, stepW + 0.3).toFixed(1)}" height="${topH}" fill="${rc.main}" opacity="0.13"><title>${esc(tip)}</title></rect>`;
    ribbons += `<rect x="${rx.toFixed(1)}" y="${topT}" width="${Math.max(1.5, stepW + 0.3).toFixed(1)}" height="5" fill="${rc.main}" opacity="0.88"><title>${esc(tip)}</title></rect>`;

    const capPct = Number(p.attack_cap_pct || 0);
    const maxCapScale = (s27.allocation_plan && s27.allocation_plan.l1_active) ? 70 : 100;
    const bh = Math.max(2.5, (Math.min(maxCapScale, capPct) / maxCapScale) * botH);
    const by = botT + botH - bh;
    capBars += `<rect x="${(rx + 0.6).toFixed(1)}" y="${by.toFixed(1)}" width="${Math.max(1.5, stepW - 1.2).toFixed(1)}" height="${bh.toFixed(1)}" rx="1.5" fill="${rc.main}" opacity="0.78"><title>${esc(tip)}</title></rect>`;
  });

  const path300 = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yBias(Number(p.hs300_bias60_pct || 0)).toFixed(1)}`).join(' ');
  const pathCyb = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yBias(Number(p.cyb_bias60_pct || 0)).toFixed(1)}`).join(' ');

  const yZero = yBias(0);
  const yBoil18 = yBias(18);
  const yCold13 = yBias(-13);

  const tickIdxs = Array.from(new Set([0, Math.floor(n / 3), Math.floor(2 * n / 3), n - 1]));
  const xTicks = tickIdxs.map((i, idx) =>
    `<text x="${xAt(i).toFixed(1)}" y="${H - 5}" text-anchor="${idx === 0 ? 'start' : (idx === tickIdxs.length - 1 ? 'end' : 'middle')}" font-size="9.5" fill="var(--sub)" font-family="var(--mono)">${esc(String(pts[i].date || '').slice(5))}</text>`
  ).join('');

  const distCounts = [0, 1, 2, 3, 4].map(l => {
    const cnt = pts.filter(p => Number(p.regime_level) === l).length;
    const rc = RING2027_REGIME_COLORS[l];
    return `<span class="r27-leg-item"><i style="background:${rc.main}"></i>【${l}级】${cnt}天</span>`;
  }).join('');

  el.innerHTML = `<div class="card-hd" style="flex-wrap:wrap;gap:8px;">`
    + `<div class="card-title">📈 近 ${n} 交易日大盘 0–4 档位演变 × 重远 BIAS60 时间轴 <span class="card-meta">严格零未来函数逐日回放</span></div>`
    + `<div class="r27-leg-row">${distCounts}</div>`
    + `</div>`
    + `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" aria-label="近60日十环档位与BIAS60时间轴">`
    + `<text x="${padL}" y="14" font-size="10.2" font-weight="700" fill="var(--brand)">━ 沪深300 BIAS60 (${pts[n - 1].hs300_bias60_pct}%)</text>`
    + `<text x="${padL + 165}" y="14" font-size="10.2" font-weight="700" fill="var(--warn)">━ 创业板指 BIAS60 (${pts[n - 1].cyb_bias60_pct}%)</text>`
    + `<text x="${W - padR}" y="14" text-anchor="end" font-size="9.5" fill="var(--sub)">背景色带 = 当日唯一生效档位 (0–4级)</text>`
    + ribbons
    + `<line x1="${padL}" y1="${yZero.toFixed(1)}" x2="${W - padR}" y2="${yZero.toFixed(1)}" stroke="var(--border-strong)" stroke-width="1" />`
    + `<line x1="${padL}" y1="${yBoil18.toFixed(1)}" x2="${W - padR}" y2="${yBoil18.toFixed(1)}" stroke="#8b5cf6" stroke-width="1" stroke-dasharray="4,3" opacity="0.75" />`
    + `<line x1="${padL}" y1="${yCold13.toFixed(1)}" x2="${W - padR}" y2="${yCold13.toFixed(1)}" stroke="#3b82f6" stroke-width="1" stroke-dasharray="4,3" opacity="0.75" />`
    + `<text x="${padL - 4}" y="${(yBoil18 + 3).toFixed(1)}" text-anchor="end" font-size="8.8" fill="#8b5cf6" font-family="var(--mono)">+18%</text>`
    + `<text x="${padL - 4}" y="${(yZero + 3).toFixed(1)}" text-anchor="end" font-size="8.8" fill="var(--sub)" font-family="var(--mono)">0%</text>`
    + `<text x="${padL - 4}" y="${(yCold13 + 3).toFixed(1)}" text-anchor="end" font-size="8.8" fill="#3b82f6" font-family="var(--mono)">-13%</text>`
    + `<path d="${pathCyb}" fill="none" stroke="var(--warn)" stroke-width="1.5" opacity="0.85" />`
    + `<path d="${path300}" fill="none" stroke="var(--brand)" stroke-width="2.1" />`
    + `<text x="${padL}" y="${botT - 5}" font-size="9.8" font-weight="700" fill="var(--sub)">下栏：每日总权益进攻硬顶 (0% ~ ${(s27.allocation_plan && s27.allocation_plan.l1_active) ? '65%' : '100%'})</text>`
    + `<line x1="${padL}" y1="${botT + botH}" x2="${W - padR}" y2="${botT + botH}" stroke="var(--border)" stroke-width="1" />`
    + capBars
    + xTicks
    + `</svg>`;
}

/* 6. v4.0 15.76万 (¥157,576.95) 双层纯进攻 + 511360动态泊车进度条与加密解锁实盘对账 */
function _computeUnlockedLiveLayers() {
  if (typeof isPrivateLocked === 'function' && isPrivateLocked()) return null;
  const port = STATE.briefs && STATE.briefs.portfolio;
  if (!port || !Array.isArray(port.holdings) || !port.holdings.length) return null;
  const total = Number(port.total_asset || 0);
  if (total <= 0) return null;
  const l1Active = total >= RING2027_L1_REBOOT_THRESHOLD;

  let l1Mv = 0, cashEqMv = 0, l2Mv = 0, l3Mv = 0;
  port.holdings.forEach(h => {
    const c6 = String(h.code || '').padStart(6, '0');
    const mv = Number(h.market_value || 0);
    const isEtf = h.asset_type === 'etf' || /^(51|56|58|15|16)/.test(c6) || /ETF|LOF/i.test(String(h.name || ''));
    if (RING2027_CASH_EQ_SET.has(c6) || (!l1Active && RING2027_BOND_RESERVE_SET.has(c6))) {
      cashEqMv += mv;
    } else if (l1Active && RING2027_L1_CODE_SET.has(c6)) {
      l1Mv += mv;
    } else if (isEtf) {
      l2Mv += mv;
    } else {
      l3Mv += mv;
    }
  });
  const avail = Number(port.available_funds || 0);
  const cashTotal = avail + cashEqMv;
  return {
    total,
    l1Active,
    l1Mv,
    cashMv: cashTotal,
    l2Mv,
    l3Mv,
    attackMv: l2Mv + l3Mv,
    l1Pct: (l1Mv / total) * 100,
    cashPct: (cashTotal / total) * 100,
    l2Pct: (l2Mv / total) * 100,
    l3Pct: (l3Mv / total) * 100,
    attackPct: ((l2Mv + l3Mv) / total) * 100
  };
}

function renderRing2027Allocation(s27) {
  const el = $('ring2027AllocCard');
  if (!el) return;
  const ap = s27.allocation_plan || {};
  const l1Active = !!ap.l1_active;
  const matrix = ap.regime_matrix || [];
  const activeRow = matrix.find(r => r.is_active) || matrix[0] || ap;
  const selRow = (RING2027_UI.previewKey === 'active')
    ? activeRow
    : (matrix.find(r => r.key === RING2027_UI.previewKey) || activeRow);
  const isPreview = selRow.key && activeRow.key && selRow.key !== activeRow.key;

  const l1Pct = Number(selRow.l1_ratio || 0) * 100;
  const cashPct = Number(selRow.standby_cash_min_ratio || 0) * 100;
  const l2Pct = Number(selRow.l2_cap_ratio || 0) * 100;
  const l3Pct = Number(selRow.l3_cap_ratio || 0) * 100;
  const l1Prog = Number(ap.l1_progress_pct ?? Math.min(100, (Number(ap.capital_anchor_rmb || 157576.95) / RING2027_L1_REBOOT_THRESHOLD) * 100));

  const previewBtns = [
    { k: 'active', lbl: `👉 明日生效 (${ap.regime_tag})` },
    { k: '0', lbl: '0级空仓' },
    { k: '0_cold', lbl: '0级极寒' },
    { k: '1', lbl: '1级防守' },
    { k: '2', lbl: '2级平衡' },
    { k: '3', lbl: '3级主升' },
    { k: '4', lbl: '4级沸点' }
  ].map(b => `<button class="sort-pill ${RING2027_UI.previewKey === b.k ? 'active' : ''}" type="button" onclick="setRing2027PreviewKey('${b.k}')">${esc(b.lbl)}</button>`).join('');

  // 若已通过 AES-256-GCM 解锁私密包，在浏览器内存中自动叠加实盘结构对账条（公网未解锁态零泄露）
  const live = _computeUnlockedLiveLayers();
  let liveReconHtml = '';
  if (live) {
    const overAttack = live.attackPct > (Number(ap.attack_cap_ratio || 0) * 100 + 3.0);
    const releaseNeed = Math.max(0, live.attackMv - live.total * Number(ap.attack_cap_ratio || 0));
    liveReconHtml = `<div class="r27-live-recon ${overAttack ? 'is-breach' : 'is-ok'}">`
      + `<div class="r27-stack-hd">`
      + `<span>🔓 <b>已解锁实盘 v4.0 结构对账</b>（实盘净值 <b class="mono">¥${_r27Money(live.total)}</b>）</span>`
      + `<span>${overAttack ? `<b class="up">🚨 总权益超配 +${(live.attackPct - Number(ap.attack_cap_ratio || 0) * 100).toFixed(1)}pct · 须净收水泊511360 ¥${_r27Money(releaseNeed)}</b>` : '<b class="down">✅ 总权益敞口处于档位硬顶以内</b>'}</span>`
      + `</div>`
      + `<div class="r27-stack-bar">`
      + (live.l1Pct > 0.1 ? `<div class="r27-seg seg-l1" style="width:${live.l1Pct.toFixed(2)}%" title="实盘L1: ¥${_r27Money(live.l1Mv)}">${live.l1Pct >= 7 ? `L1 ${live.l1Pct.toFixed(1)}%` : ''}</div>` : '')
      + `<div class="r27-seg seg-cash" style="width:${live.cashPct.toFixed(2)}%" title="实盘511360+现金: ¥${_r27Money(live.cashMv)}">${live.cashPct >= 7 ? `泊车 ${live.cashPct.toFixed(1)}%` : ''}</div>`
      + `<div class="r27-seg seg-l2" style="width:${live.l2Pct.toFixed(2)}%" title="实盘主力ETF: ¥${_r27Money(live.l2Mv)}">${live.l2Pct >= 7 ? `主力ETF ${live.l2Pct.toFixed(1)}%` : ''}</div>`
      + `<div class="r27-seg seg-l3" style="width:${live.l3Pct.toFixed(2)}%" title="实盘游骑兵个股: ¥${_r27Money(live.l3Mv)}">${live.l3Pct >= 7 ? `游骑兵 ${live.l3Pct.toFixed(1)}%` : ''}</div>`
      + `</div>`
      + `<div class="sub" style="font-size:0.78125rem;margin-top:5px;">实盘明细：511360+现金泊车 <b>¥${_r27Money(live.cashMv)}</b> (${live.cashPct.toFixed(1)}%) · 第一层主力ETF <b>¥${_r27Money(live.l2Mv)}</b> (${live.l2Pct.toFixed(1)}%) · 第二层游骑兵个股 <b>¥${_r27Money(live.l3Mv)}</b> (${live.l3Pct.toFixed(1)}%)${live.l1Mv > 0 ? ` · L1 <b>¥${_r27Money(live.l1Mv)}</b>` : ''}</div>`
      + `</div>`;
  } else {
    liveReconHtml = `<div class="r27-lock-hint">`
      + `<span>🔒 公网零泄密保护中：当前展示 v4.0 双层纯进攻标准基准锚点（¥${_r27Money(ap.capital_anchor_rmb)}）配比。</span>`
      + `<button class="mini-action-btn" type="button" onclick="switchTab('portfolio')">解锁实盘叠加对账 ›</button>`
      + `</div>`;
  }

  let matrixTblHtml = '';
  if (RING2027_UI.showFullMatrix && matrix.length) {
    const trs = matrix.map(r => `<tr class="${r.is_active ? 'r27-tr-active' : ''}">`
      + `<td><b>${esc(r.label)}</b> ${r.is_active ? '<span class="badge b-brand">明日生效</span>' : ''}</td>`
      + (l1Active ? `<td class="mono">${(r.l1_ratio * 100).toFixed(0)}% (¥${_r27Money(r.l1_rmb)})</td>` : '')
      + `<td class="mono"><b>≥${(r.standby_cash_min_ratio * 100).toFixed(0)}%</b> (¥${_r27Money(r.standby_cash_min_rmb)})</td>`
      + `<td class="mono">≤${(r.l2_cap_ratio * 100).toFixed(1).replace(/\.0$/, '')}% (¥${_r27Money(r.l2_cap_rmb)})</td>`
      + `<td class="mono">≤${(r.l3_cap_ratio * 100).toFixed(1).replace(/\.0$/, '')}% (¥${_r27Money(r.l3_cap_rmb)} / ≤${r.max_l3_positions}只)</td>`
      + `<td class="mono"><b>¥${_r27Money(r.conservation_sum_rmb)}</b></td>`
      + `<td>${r.allow_new_buy ? '<span class="badge b-green">允许</span>' : '<span class="badge b-up">禁买</span>'}</td>`
      + `</tr>`).join('');
    matrixTblHtml = `<div class="bt-tbl-wrap" style="margin-top:10px;"><table class="bt-tbl"><thead><tr><th>五档状态 (v4.0)</th>${l1Active ? '<th>L1永久压舱</th>' : ''}<th>511360动态空仓泊车</th><th>主力趋势ETF上限</th><th>个股游骑兵上限</th><th>资金闭合校验</th><th>开仓锁</th></tr></thead><tbody>${trs}</tbody></table></div>`;
  }

  const bulletsHtml = (ap.action_bullets || []).map(b => `<li>${esc(b)}</li>`).join('');

  el.innerHTML = `<div class="card-hd" style="flex-wrap:wrap;gap:8px;">`
    + `<div class="card-title">💰 Ring 0–1 · v4.0 双层纯进攻与 511360 动态泊车配比（¥${_r27Money(ap.capital_anchor_rmb)}）</div>`
    + `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">`
    + `<span class="badge b-green">资金闭合 ¥${_r27Money(selRow.conservation_sum_rmb || ap.conservation_sum_rmb)} = 100.00%</span>`
    + `<button class="mini-action-btn" type="button" onclick="toggleRing2027Matrix()">${RING2027_UI.showFullMatrix ? '收起五档总表 ▲' : '展开五档总表 ▼'}</button>`
    + `</div></div>`
    + `<div class="sort-row" style="margin-bottom:10px;"><span class="sort-lbl">档位推演：</span>${previewBtns}</div>`
    + `<div class="r27-stack-wrap">`
    + `<div class="r27-stack-hd">`
    + `<span><b>${isPreview ? '🔍 推演预览：' : '🎯 明日生效 v4.0 标准配比：'}${esc(selRow.label || (ap.regime_tag + ap.regime_name))}</b></span>`
    + `<span class="mono sub">总权益硬顶 ≤${((selRow.attack_cap_ratio || 0) * 100).toFixed(0)}% (¥${_r27Money(selRow.attack_cap_rmb)}) ｜ 单赛道 ≤30% (¥${_r27Money(selRow.single_sector_cap_rmb)})</span>`
    + `</div>`
    + `<div class="r27-stack-bar">`
    + (l1Pct > 0.1 ? `<div class="r27-seg seg-l1" style="width:${l1Pct.toFixed(2)}%">L1 ${l1Pct.toFixed(0)}% (${_r27Wan(selRow.l1_rmb)})</div>` : '')
    + `<div class="r27-seg seg-cash" style="width:${cashPct.toFixed(2)}%">${cashPct >= 10 ? `511360泊车 ≥${cashPct.toFixed(0)}% (${_r27Wan(selRow.standby_cash_min_rmb)})` : (cashPct > 0 ? `${cashPct.toFixed(0)}%` : '')}</div>`
    + `<div class="r27-seg seg-l2" style="width:${l2Pct.toFixed(2)}%">${l2Pct >= 10 ? `主力ETF ≤${l2Pct.toFixed(1).replace(/\.0$/, '')}% (${_r27Wan(selRow.l2_cap_rmb)})` : ''}</div>`
    + `<div class="r27-seg seg-l3" style="width:${l3Pct.toFixed(2)}%">${l3Pct >= 8 ? `游骑兵 ≤${l3Pct.toFixed(1).replace(/\.0$/, '')}%` : ''}</div>`
    + `</div>`
    + `</div>`
    + `<div class="r27-alloc-cards">`
    + `<div class="r27-acard ac-cash"><span class="ac-lbl">动态空仓泊车 · 511360 短融</span><b class="mono">≥¥${_r27Money(selRow.standby_cash_min_rmb)}</b><small>占比 ≥${cashPct.toFixed(0)}% · 空仓即最强L1，T+0切换</small></div>`
    + `<div class="r27-acard ac-l2"><span class="ac-lbl">第一层 · 主力趋势 ETF 轮动</span><b class="mono">≤¥${_r27Money(selRow.l2_cap_rmb)}</b><small>占比 ≤${l2Pct.toFixed(1).replace(/\.0$/, '')}% · 宽基≤25% / 行业≤20%</small></div>`
    + `<div class="r27-acard ac-l3"><span class="ac-lbl">第二层 · 个股游骑兵上限</span><b class="mono">≤¥${_r27Money(selRow.l3_cap_rmb)}</b><small>占比 ≤${l3Pct.toFixed(1).replace(/\.0$/, '')}% (≤${selRow.max_l3_positions ?? 0}只) · 单股≤¥${_r27Money(selRow.single_stock_cap_rmb)}</small></div>`
    + (l1Active
      ? `<div class="r27-acard ac-l1"><span class="ac-lbl">账户A · 50万+ L1 永久压舱</span><b class="mono">¥${_r27Money(selRow.l1_rmb)}</b><small>占比 ${l1Pct.toFixed(0)}% · 红利60%+债盾30%+金10%</small></div>`
      : `<div class="r27-acard ac-l1"><span class="ac-lbl">50万重启 L1 进度 · 无L1刹车</span><b class="mono">${l1Prog.toFixed(1)}%</b><small>去静态L1加速期 · 总撤-15%减半/-20%清仓</small></div>`)
    + `</div>`
    + liveReconHtml
    + `<ul class="r27-reason-list" style="margin-top:8px;">${bulletsHtml}</ul>`
    + matrixTblHtml;
}

/* 7. v4.0 动态空仓泊车总引擎 (511360) 与 50万+ L1 重启预备库 */
function renderRing2027L1(s27) {
  const el = $('ring2027L1Card');
  if (!el) return;
  const l1 = s27.l1_ballast_plan || {};
  const l1Active = !!l1.l1_active;
  const reb = l1.rebalance_monitor || {};
  const park = l1.parking_engine || {};
  const items = l1.l1_items || [];
  const subpools = l1.subpools || [];
  const rebootTotal = Number(l1.reboot_target_total_rmb || l1.target_total_rmb || 175000);
  const progPct = Number(l1.progress_pct || 31.5);

  const poolHtml = subpools.map(sp => `<div class="r27-pool-box">`
    + `<div style="display:flex;justify-content:space-between;align-items:center;"><b>${esc(sp.label)}</b><span class="badge b-brand">${(sp.weight_in_l1 * 100).toFixed(0)}% L1</span></div>`
    + `<div class="mono" style="font-size:1.0625rem;font-weight:800;margin:4px 0;">¥${_r27Money(sp.target_rmb)}</div>`
    + `<div class="sub" style="font-size:0.78125rem;">核心代码：${esc((sp.codes || []).join(' / '))}</div>`
    + `</div>`).join('');

  const rowsHtml = items.length
    ? `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>v4.0 角色定位</th><th>ETF名称 / 代码</th><th>实战分工说明</th><th>年费率</th><th>现价 / 当日</th><th>50万+L1权重</th><th>50万+预备配额</th><th>操作</th></tr></thead><tbody>`
      + items.map(it => `<tr onclick="openChartDrawer('${_jsArg(it.code6)}','${_jsArg(it.name)}','${_jsArg(it.ts_code)}',null)">`
        + `<td><span class="badge ${it.code6 === '511360' ? 'b-green' : 'b-brand'}" style="margin-left:0;">${esc(it.pool_label)}</span></td>`
        + `<td><b class="tbl-nm">${esc(it.name)}</b> <span class="mono sub">${esc(it.code6)}</span></td>`
        + `<td class="sub">${esc(it.role_note)}</td>`
        + `<td class="mono sub">${Number(it.fee_pct || 0).toFixed(2)}%</td>`
        + `<td class="mono"><b>¥${Number(it.close || 0).toFixed(3)}</b> <span class="${pCls(it.pct_chg)}">(${fPct(it.pct_chg)})</span></td>`
        + `<td class="mono"><b>${(it.weight_in_l1 * 100).toFixed(0)}%</b></td>`
        + `<td class="mono"><b>¥${_r27Money(it.target_rmb)}</b> <span class="sub">(${Number(it.target_shares_est || 0).toLocaleString()}份)</span></td>`
        + `<td onclick="event.stopPropagation()"><button class="chart-btn" onclick="openChartDrawer('${_jsArg(it.code6)}','${_jsArg(it.name)}','${_jsArg(it.ts_code)}',null)">📈K线</button></td>`
        + `</tr>`).join('')
      + `</tbody></table></div>`
    : '<div class="empty">暂无预备库明细</div>';

  const parkStrip = !l1Active
    ? `<div class="r27-reb-strip" style="border-left-color:var(--down);">`
      + `<span>⚡ <b>v4.0 加速期（15.76万→50万）已撤销 35% 静态 L1：</b>全部空闲/止损资金 <b>100%</b> 泊入 <b>511360 短融ETF</b>（明日泊车下限 <b class="mono">≥¥${_r27Money(park.min_rmb)}</b> / <b class="mono">≥${Math.round(Number(park.min_ratio || 0) * 100)}%</b>，年费率 0.20%，T+0 毫秒切换进攻）｜ 破 50 万重启 L1 进度 <b class="mono">${progPct.toFixed(1)}%</b></span>`
      + `</div>`
    : '';

  el.innerHTML = `<div class="card-hd" style="flex-wrap:wrap;gap:8px;">`
    + `<div class="card-title">${l1Active ? `🛡️ 老党 L1 天阶永久压舱铁三角（35% = ¥${_r27Money(rebootTotal)}）` : `🛡️ v4.0 动态空仓泊车（511360）与 50万+ L1 重启预备库（达标后 ¥${_r27Money(rebootTotal)}）`}</div>`
    + `<span class="badge ${reb.rebalance_triggered ? 'b-warn' : 'b-green'}">${esc(reb.status_label || '⚡ v4.0 动态泊车中')}</span>`
    + `</div>`
    + parkStrip
    + `<div class="r27-reb-strip">`
    + `<span>📊 <b>估值与宏观温控锚（破50万无缝接管）：</b>沪深300 PE <b class="mono">${reb.csi300_pe ?? '—'}x</b>（10年 <b class="mono">${reb.pe_quantile_10y_pct ?? '—'}%</b> 分位） · 沪-创60日差 <b class="mono">${Number(reb.sh_minus_cyb_60d_pct || 0) >= 0 ? '+' : ''}${reb.sh_minus_cyb_60d_pct ?? 0}%</b></span>`
    + `<div class="sub" style="margin-top:3px;">💡 ${esc(reb.action_hint || '')}</div>`
    + `</div>`
    + `<div class="r27-pool-grid">${poolHtml}</div>`
    + `<div class="clean-tbl-host">${rowsHtml}</div>`;
}

/* 8. 兼职博士「晚 20 分钟 + 尾盘 14:40 3 分钟」交互式打勾 SOP Checklist */
function renderRing2027Sop(s27) {
  const el = $('ring2027SopCard');
  if (!el) return;
  const sop = s27.phd_sop_checklist || {};
  const evList = sop.evening_20m || [];
  const inList = sop.intraday_3m || [];
  const d8 = s27.trade_date || (STATE.data && STATE.data.view_date) || 'latest';
  const chkMap = _r27LoadSopMap(d8);
  const allItems = [...evList, ...inList];
  const doneCnt = allItems.filter(x => chkMap[x.id]).length;

  function renderChkGroup(title, items) {
    const listHtml = items.map(it => {
      const isChecked = !!chkMap[it.id];
      return `<label class="r27-sop-item ${isChecked ? 'is-done' : ''}">`
        + `<input type="checkbox" ${isChecked ? 'checked' : ''} onchange="toggleRing2027SopItem('${_jsArg(it.id)}', this.checked)" />`
        + `<div>`
        + `<div class="r27-sop-top"><span class="r27-sop-win">${esc(it.window)}</span><b>${esc(it.title)}</b></div>`
        + `<div class="r27-sop-desc">${esc(it.detail)}</div>`
        + `</div>`
        + `</label>`;
    }).join('');
    return `<div class="r27-sop-col"><div class="r27-sop-col-title">${title}</div>${listHtml}</div>`;
  }

  el.innerHTML = `<div class="card-hd" style="flex-wrap:wrap;gap:8px;">`
    + `<div class="card-title">⏱️ Ring 8 · 兼职博士「晚 20 分钟 + 尾盘 14:40 3 分钟」零盯盘 SOP 打卡</div>`
    + `<div style="display:flex;align-items:center;gap:8px;">`
    + `<span class="badge ${doneCnt === allItems.length && allItems.length > 0 ? 'b-green' : 'b-brand'}">今日进度 ${doneCnt} / ${allItems.length}</span>`
    + `<button class="mini-action-btn" type="button" onclick="resetRing2027SopToday()">重置打卡</button>`
    + `</div></div>`
    + `<div class="r27-sop-grid">`
    + renderChkGroup('🌙 晚间 20:30–20:50 复盘三步曲（严格限时 20 分钟）', evList)
    + renderChkGroup('🔔 次日早盘 5m + 14:40 尾盘哨兵 3m（盘中零做 T）', inList)
    + `</div>`;
}

/* 9. 当日 L2 白名单 18 只主力 ETF 赛马榜 */
function renderRing2027L2(s27) {
  const el = $('ring2027L2Card');
  if (!el) return;
  const l2 = s27.l2_etf_horse_race || {};
  const sum = l2.summary || {};
  const allRows = l2.rows || [];
  const f = RING2027_UI.l2Filter;

  const rows = allRows.filter(r => {
    if (f === 'above_ma20') return r.filter_passed && r.above_ma20;
    if (f === 'e1_e2') return r.signal === 'E1_TRIAL' || r.signal === 'E2_ADD';
    if (f === 'A股宽基' || f === '科技制造' || f === '周期金融' || f === '港股与海外QDII') return r.cluster === f;
    return true;
  });

  const chips = [
    { k: 'all', lbl: `🏆 全部白名单 (${allRows.length})` },
    { k: 'above_ma20', lbl: `🟢 站上MA20 (${sum.above_ma20_count || 0})` },
    { k: 'e1_e2', lbl: `🎯 E1/E2买点 (${(sum.e1_count || 0) + (sum.e2_count || 0)})` },
    { k: 'A股宽基', lbl: 'A股宽基' },
    { k: '科技制造', lbl: '科技制造' },
    { k: '周期金融', lbl: '周期金融' },
    { k: '港股与海外QDII', lbl: '港股/海外QDII' }
  ].map(c => `<button class="chip ${f === c.k ? 'active' : ''}" type="button" onclick="setRing2027L2Filter('${c.k}')">${esc(c.lbl)}</button>`).join('');

  const useTable = STATE.listViewMode !== 'card';
  const bodyHtml = !rows.length
    ? '<div class="empty">当前筛选条件下无匹配白名单 ETF（弱市破 MA20 期 L2 自动空仓保护）</div>'
    : (useTable
      ? `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>#</th><th>ETF名称 / 代码</th><th>集群 / 滤网信号</th><th>现价 / 当日</th><th>20日涨跌</th><th>偏离MA20</th><th>RPS50 / 趋势分</th><th>止损锚</th><th>操作</th></tr></thead><tbody>`
        + rows.map(r => {
          const isVeto = !r.filter_passed;
          const isBuy = r.signal === 'E1_TRIAL' || r.signal === 'E2_ADD';
          const sigCls = isVeto ? 'b-up' : (isBuy ? 'b-green' : (r.above_ma20 ? 'b-brand' : 'b-neu'));
          const premTxt = (r.is_qdii || Math.abs(Number(r.qdii_premium_pct || 0)) > 0.5)
            ? ` · <span class="${Number(r.qdii_premium_pct) > 3.0 ? 'up' : 'sub'}">溢${Number(r.qdii_premium_pct) >= 0 ? '+' : ''}${Number(r.qdii_premium_pct).toFixed(1)}%</span>`
            : '';
          return `<tr class="${isVeto ? 'row-danger' : (isBuy ? 'row-ok' : '')}" onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','${_jsArg(r.ts_code)}',${r.stop_price || 'null'})">`
            + `<td class="mono sub">${r.rank}</td>`
            + `<td><b class="tbl-nm">${esc(r.name)}</b> <span class="mono sub">${esc(r.code6)}</span>${premTxt}</td>`
            + `<td><span class="badge ${sigCls}" style="margin-left:0;">${esc(r.signal_label)}</span> <span class="sub">${esc(r.cluster)}</span></td>`
            + `<td class="mono"><b>¥${Number(r.close).toFixed(3)}</b> <span class="${pCls(r.pct_chg)}">(${fPct(r.pct_chg)})</span></td>`
            + `<td class="mono ${pCls(r.ret20_pct)}"><b>${fPct(r.ret20_pct)}</b></td>`
            + `<td class="mono ${pCls(r.dist_ma20_pct)}">${r.dist_ma20_pct >= 0 ? '+' : ''}${r.dist_ma20_pct}%</td>`
            + `<td class="mono"><b class="${(r.rps50 || 0) >= 85 ? 'up' : ''}">${r.rps50}</b> / ${r.trend_score}</td>`
            + `<td class="mono down">¥${Number(r.stop_price).toFixed(3)} (-${r.stop_dist_pct}%)</td>`
            + `<td onclick="event.stopPropagation()"><button class="chart-btn" onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','${_jsArg(r.ts_code)}',${r.stop_price || 'null'})">📈K线</button></td>`
            + `</tr>`;
        }).join('')
        + `</tbody></table></div>`
      : `<div class="card-grid-2">` + rows.map(r => {
          const isVeto = !r.filter_passed;
          const isBuy = r.signal === 'E1_TRIAL' || r.signal === 'E2_ADD';
          const sigCls = isVeto ? 'b-up' : (isBuy ? 'b-green' : (r.above_ma20 ? 'b-brand' : ''));
          const premBadge = (r.is_qdii || Math.abs(Number(r.qdii_premium_pct || 0)) > 0.5)
            ? `<span class="chip-pill ${Number(r.qdii_premium_pct) > 3.0 ? 'bad' : 'ok'}">溢价 ${Number(r.qdii_premium_pct) >= 0 ? '+' : ''}${Number(r.qdii_premium_pct).toFixed(2)}%</span>`
            : '';
          return `<div class="r27-cand-card ${isVeto ? 'is-veto' : (r.above_ma20 ? 'is-bull' : '')}" onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','${_jsArg(r.ts_code)}',${r.stop_price || 'null'})">`
            + `<div class="r27-cand-top">`
            + `<div><span class="sc-rank ${r.rank <= 3 && r.filter_passed ? 'top3' : ''}">${r.rank}</span><b>${esc(r.name)}</b> <span class="mono sub">${esc(r.code6)}</span> <span class="r27-mini-tag">${esc(r.cluster)}</span></div>`
            + `<span class="badge ${sigCls}" style="margin:0;">${esc(r.signal_label)}</span>`
            + `</div>`
            + `<div class="r27-cand-mid">`
            + `<span>现价 <b class="mono">${Number(r.close).toFixed(3)}</b> <b class="mono ${pCls(r.pct_chg)}">(${fPct(r.pct_chg)})</b></span>`
            + `<span class="mono">MA20 <b>${Number(r.ma20).toFixed(3)}</b> (${r.dist_ma20_pct >= 0 ? '+' : ''}${r.dist_ma20_pct}%)</span>`
            + `<span class="mono">20日 <b class="${pCls(r.ret20_pct)}">${fPct(r.ret20_pct)}</b></span>`
            + `</div>`
            + `<div class="chip-tag-row">`
            + `<span class="chip-pill">趋势分 ${r.trend_score}</span>`
            + `<span class="chip-pill">15d均额 ${r.daily_amount_15d_yi}亿</span>`
            + `<span class="chip-pill">RPS50 ${r.rps50}</span>`
            + premBadge
            + `<span class="chip-pill warn">止损锚 ${Number(r.stop_price).toFixed(3)} (-${r.stop_dist_pct}%)</span>`
            + `</div>`
            + `<div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;">`
            + `<span class="sub" style="font-size:0.78125rem;">${esc(r.filter_reason)}</span>`
            + qLinks(r.code6, '', r.name, r.stop_price)
            + `</div>`
            + `</div>`;
        }).join('') + `</div>`);

  el.innerHTML = `<div class="card-hd" style="flex-wrap:wrap;gap:8px;">`
    + `<div class="card-title">🏇 Ring 2 & 4 · 第一层主力趋势 ETF 赛马榜（宽基≤25% / 行业≤20% · E1/E2买点）</div>`
    + `<span class="card-meta">本档主力ETF上限 ≤¥${_r27Money(l2.l2_cap_rmb)} · 单行业ETF ≤¥${_r27Money(l2.single_etf_cap_rmb)} · QDII高溢价拦截 ${sum.qdii_veto_count || 0} 只</span>`
    + `</div>`
    + `<div class="chips" style="margin-bottom:10px;">${chips}</div>`
    + bodyHtml;
}

/* 10. 当日 L3 五维真领头羊 × A/B/C/D 四大买点候选池 */
function renderRing2027L3(s27) {
  const el = $('ring2027L3Card');
  if (!el) return;
  const l3 = s27.l3_candidates || {};
  const sum = l3.summary || {};
  const allRows = l3.candidate_rows || [];
  const f = RING2027_UI.l3Filter;

  const rows = allRows.filter(r => {
    if (f === 'elite') return r.five_dim_tier === 'elite';
    if (f === 'abcd') return !!r.has_strict_abcd;
    return true;
  });

  const chips = [
    { k: 'all', lbl: `🌟 五维入池全部 (${allRows.length})` },
    { k: 'elite', lbl: `🏆 精锐满额档 Tier-C (${sum.five_dim_elite_count || 0})` },
    { k: 'abcd', lbl: `⚡ 当日标准 A/B/C/D 买点 (${sum.strict_abcd_count || 0})` }
  ].map(c => `<button class="chip ${f === c.k ? 'active' : ''}" type="button" onclick="setRing2027L3Filter('${c.k}')">${esc(c.lbl)}</button>`).join('');

  const lockNotice = !l3.allow_new_buy
    ? `<div class="r27-lock-banner">🔒 当前大盘档位已物理锁死 L3 新开仓权限（上限 ¥0.00）！以下五维真龙仅纳入晚间静态跟踪观察池，严禁盘中抢跑买入。</div>`
    : '';

  const useTable = STATE.listViewMode !== 'card';
  const bodyHtml = !rows.length
    ? '<div class="empty">当日无满足该筛选条件的五维真领头羊候选股（A股医药个股黑名单与双负现金流伪成长已自动一票否决）</div>'
    : (useTable
      ? `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>#</th><th>标的 / 代码</th><th>行业 / 五维档</th><th>买点形态</th><th>现价 / 当日</th><th>RPS 50/120</th><th>单季扣非 / 净现比</th><th>初始硬止损</th><th>操作</th></tr></thead><tbody>`
        + rows.map(r => {
          const stars = '★'.repeat(Math.max(1, Number(r.five_dim_score || 4)));
          return `<tr onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','${_jsArg(r.ts_code)}',${r.stop_price || 'null'})">`
            + `<td class="mono sub">${r.rank}</td>`
            + `<td><b class="tbl-nm">${esc(r.name)}</b> <span class="mono sub">${esc(r.code6)} · ${r.mkt_cap_yi}亿</span></td>`
            + `<td><span class="sub">${esc(r.industry)}</span> <span class="badge ${r.five_dim_tier === 'elite' ? 'b-purple' : 'b-green'}">${stars}${r.five_dim_tier === 'elite' ? '精锐' : '宽档'}</span></td>`
            + `<td><span class="badge ${r.has_strict_abcd ? 'b-up' : 'b-brand'}" style="margin-left:0;">${esc(r.primary_setup)}</span></td>`
            + `<td class="mono"><b>¥${Number(r.close).toFixed(2)}</b> <span class="${pCls(r.pct_chg)}">(${fPct(r.pct_chg)})</span></td>`
            + `<td class="mono"><b class="${(r.rps50 || 0) >= 90 ? 'up' : ''}">${Math.round(r.rps50)}</b> / ${Math.round(r.rps120)}</td>`
            + `<td class="mono"><span class="up">+${r.sq_dedt_yoy}%</span> / ${r.ocf_np_ratio ?? '—'}</td>`
            + `<td class="mono down"><b>¥${Number(r.stop_price).toFixed(2)}</b> (-${r.stop_dist_pct}%)</td>`
            + `<td onclick="event.stopPropagation()"><div class="tbl-acts"><button class="chart-btn" onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','${_jsArg(r.ts_code)}',${r.stop_price || 'null'})">📈K线</button>${typeof _rtBtn === 'function' ? _rtBtn(r.code6) : ''}</div></td>`
            + `</tr>`;
        }).join('')
        + `</tbody></table></div>`
      : `<div class="card-grid-2">` + rows.map(r => {
          const stars = '★'.repeat(Math.max(1, Number(r.five_dim_score || 4)));
          return `<div class="r27-cand-card is-bull" onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','${_jsArg(r.ts_code)}',${r.stop_price || 'null'})">`
            + `<div class="r27-cand-top">`
            + `<div><span class="sc-rank ${r.rank <= 3 ? 'top3' : ''}">${r.rank}</span><b>${esc(r.name)}</b> <span class="mono sub">${esc(r.code6)}</span> <span class="r27-mini-tag">${esc(r.industry)}</span></div>`
            + `<span class="badge ${r.has_strict_abcd ? 'b-up' : 'b-brand'}" style="margin:0;">${esc(r.primary_setup)}</span>`
            + `</div>`
            + `<div class="r27-cand-mid">`
            + `<span>收盘 <b class="mono">${Number(r.close).toFixed(2)}</b> <b class="mono ${pCls(r.pct_chg)}">(${fPct(r.pct_chg)})</b></span>`
            + `<span class="mono">市值 <b>${r.mkt_cap_yi}亿</b></span>`
            + `<span class="mono">RPS <b>${Math.round(r.rps50)}/${Math.round(r.rps120)}</b></span>`
            + `</div>`
            + `<div class="chip-tag-row">`
            + `<span class="chip-pill ok">${stars} ${r.five_dim_tier === 'elite' ? '精锐档' : '宽档'}</span>`
            + `<span class="chip-pill">净现比 ${r.ocf_np_ratio ?? '—'}</span>`
            + `<span class="chip-pill">公募 ${r.fund_hold_pct}%</span>`
            + `<span class="chip-pill">单季扣非 +${r.sq_dedt_yoy}%</span>`
            + `<span class="chip-pill">15d换手 ${r.avg_turnover_15d}%</span>`
            + `<span class="chip-pill">群狼 ${r.peer_rps_count}只</span>`
            + `</div>`
            + `<div class="r27-stop-bar">`
            + `<span>🛑 <b>唯一初始硬止损锚：<span class="mono up">${Number(r.stop_price).toFixed(2)}</span></b> (-${r.stop_dist_pct}%) ｜ ${esc(r.entry_window)}</span>`
            + qLinks(r.code6, '', r.name, r.stop_price)
            + `</div>`
            + `</div>`;
        }).join('') + `</div>`);

  el.innerHTML = `<div class="card-hd" style="flex-wrap:wrap;gap:8px;">`
    + `<div class="card-title">🐉 Ring 3–5 · 第二层个股游骑兵五维真领头羊 × A/B/C/D 四大买点候选池</div>`
    + `<span class="card-meta">全池扫描 ${sum.scanned_count || 0} 只 → 五维通过 ${sum.five_dim_broad_count || 0} 只 · 本档单票上限 ≤¥${_r27Money(l3.single_stock_cap_rmb)} (≤${l3.max_l3_positions || 0}只)</span>`
    + `</div>`
    + lockNotice
    + `<div class="chips" style="margin-bottom:10px;">${chips}</div>`
    + bodyHtml;
}

/* 11. 十环宪法盘后体检器 v3.0（AES-256-GCM 自动加密上云 + 网页纯前端实时重算 & 下单前违纪预演器） */
const R27_PHARMA_RE = /医药|制药|中药|生物|医疗|疫苗|创新药|诊断|CXO|康德|新药|迈瑞|恒瑞|爱尔/i;
const R27_HERO_COOLDOWN_SET = new Set(['513120', '002460', '300442', '159971', '603259']);
const R27_BLACKLIST_SET = new Set(['002273', '605358', '513180']);
const R27_BROAD_SECTORS = new Set(['红利/低波压舱', '宽基指数', '海外宽基/美股', '债券/货币', '黄金/商品']);
const R27_SECTOR_HINTS = {
  '512890': '红利/低波压舱', '510880': '红利/低波压舱', '515080': '红利/低波压舱', '515180': '红利/低波压舱',
  '513630': '红利/低波压舱', '511260': '债券/货币', '511360': '债券/货币', '518880': '黄金/商品',
  '159915': '宽基指数', '159971': '宽基指数', '510300': '宽基指数', '510500': '宽基指数', '512050': '宽基指数', '588000': '宽基指数',
  '513100': '海外宽基/美股', '159501': '海外宽基/美股', '513500': '海外宽基/美股', '159509': '海外科技/纳指',
  '513120': '医药/创新药', '589720': '医药/创新药', '512010': '医药/创新药', '603259': '医药/创新药', '603127': '医药/创新药',
  '588170': '半导体/芯片', '588200': '半导体/芯片', '512480': '半导体/芯片', '159995': '半导体/芯片', '605358': '半导体/芯片',
  '515030': '新能源', '516160': '新能源', '159755': '新能源', '002460': '新能源',
  '300308': 'AI/算力通信', '300442': 'AI/算力通信', '515880': 'AI/算力通信', '562500': 'AI/机器人',
  '513180': '港股科技', '513330': '港股科技', '512880': '银行/金融', '512400': '有色/周期'
};

function clearRing2027AuditPrivateMemory() {
  RING2027_UI.auditUseLiveRecalc = false;
  RING2027_UI.auditCustomReport = null;
  RING2027_UI.auditBaselineScore = null;
  RING2027_UI.auditSimLabel = '';
}

function _r27RemStorageKey(d8) {
  return 'radar_r27_rem_' + String(d8 || 'latest');
}

function toggleRing2027RemItem(idx, checked) {
  const d8 = (STATE.data && STATE.data.view_date) || 'latest';
  try {
    const raw = safeGet(_r27RemStorageKey(d8));
    const mp = raw ? (JSON.parse(raw) || {}) : {};
    mp[String(idx)] = !!checked;
    safeSet(_r27RemStorageKey(d8), JSON.stringify(mp));
  } catch (_) {}
  if (STATE.data && STATE.data.system_2027) renderRing2027AuditCard(STATE.data.system_2027);
}

function toggleRing2027AuditRules() {
  RING2027_UI.auditShowAllRules = !RING2027_UI.auditShowAllRules;
  if (STATE.data && STATE.data.system_2027) renderRing2027AuditCard(STATE.data.system_2027);
}

function toggleRing2027AuditHoldings() {
  RING2027_UI.auditShowHoldings = !RING2027_UI.auditShowHoldings;
  if (STATE.data && STATE.data.system_2027) renderRing2027AuditCard(STATE.data.system_2027);
}

function toggleRing2027AuditSimPanel() {
  RING2027_UI.auditSimOpen = !RING2027_UI.auditSimOpen;
  if (STATE.data && STATE.data.system_2027) renderRing2027AuditCard(STATE.data.system_2027);
}

function runRing2027LiveRecalc() {
  if (typeof isPrivateLocked === 'function' && isPrivateLocked()) {
    toast('🔒 请先输入口令解锁实盘持仓');
    return;
  }
  RING2027_UI.auditCustomReport = null;
  RING2027_UI.auditSimLabel = '';
  RING2027_UI.auditUseLiveRecalc = !RING2027_UI.auditUseLiveRecalc;
  if (STATE.data && STATE.data.system_2027) renderRing2027AuditCard(STATE.data.system_2027);
  toast(RING2027_UI.auditUseLiveRecalc ? '⚡ 已按最新盘中实时价重新计算十环体检分' : '↺ 已切换回系统盘后权威体检快照');
}

function resetRing2027AuditSim() {
  RING2027_UI.auditCustomReport = null;
  RING2027_UI.auditBaselineScore = null;
  RING2027_UI.auditSimLabel = '';
  RING2027_UI.auditUseLiveRecalc = false;
  if (STATE.data && STATE.data.system_2027) renderRing2027AuditCard(STATE.data.system_2027);
  toast('↺ 已恢复默认实盘体检视图');
}

function _r27LookupSecurityMeta(code6, fallbackName) {
  const c6 = String(code6 || '').replace(/\D/g, '').padStart(6, '0');
  const d = STATE.data || {};
  const s27 = d.system_2027 || {};
  let name = String(fallbackName || '').trim();
  let close = 0, ma20 = 0, qdiiPrem = null, sector = R27_SECTOR_HINTS[c6] || '';

  const l1List = (s27.l1_ballast_plan && s27.l1_ballast_plan.l1_items) || [];
  const l2List = (s27.l2_etf_horse_race && s27.l2_etf_horse_race.rows) || [];
  const l3List = (s27.l3_candidates && s27.l3_candidates.candidate_rows) || [];
  const etfRps = (d.industry_etf_rps && d.industry_etf_rps.rows) || [];
  const rotRows = (d.etf_rotation && d.etf_rotation.rows) || [];
  const topAmt = d.top_amount || [];

  for (const r of [...l2List, ...l1List]) {
    if (String(r.code6) === c6) {
      name = name || r.name || '';
      close = close || Number(r.close || 0);
      ma20 = ma20 || Number(r.ma20 || 0);
      if (r.qdii_premium_pct != null) qdiiPrem = Number(r.qdii_premium_pct);
      sector = sector || r.cluster || '';
    }
  }
  for (const r of etfRps) {
    if (String(r.code6) === c6) {
      name = name || r.name || '';
      close = close || Number(r.close || 0);
      if (!ma20 && r.close && r.ext_ma20_pct != null) {
        ma20 = Number(r.close) / (1 + Number(r.ext_ma20_pct) / 100);
      }
      sector = sector || r.theme || r.cluster || '';
    }
  }
  for (const r of rotRows) {
    if (String(r.code6) === c6) {
      name = name || r.name || '';
      close = close || Number(r.close || 0);
      ma20 = ma20 || Number(r.ma20 || 0);
      if (qdiiPrem == null && r.premium_pct != null) qdiiPrem = Number(r.premium_pct);
    }
  }
  for (const r of [...l3List, ...topAmt]) {
    if (String(r.code6) === c6) {
      name = name || r.name || '';
      close = close || Number(r.close || 0);
      ma20 = ma20 || Number(r.ma20 || 0);
      sector = sector || r.industry || '';
    }
  }
  const isEtf = /^(51|56|58|15|16)/.test(c6) || /ETF|LOF/i.test(name);
  const apNow = (s27 && s27.allocation_plan) || {};
  const l1ActiveNow = !!apNow.l1_active;
  const isCashEq = RING2027_CASH_EQ_SET.has(c6) || (!l1ActiveNow && RING2027_BOND_RESERVE_SET.has(c6));
  const layer = (l1ActiveNow && RING2027_L1_CODE_SET.has(c6)) ? 'L1' : (isEtf ? 'L2' : 'L3');
  if (!sector) {
    if (isCashEq) sector = '债券/货币';
    else if (layer === 'L1') sector = '红利/低波压舱';
    else if (R27_PHARMA_RE.test(name)) sector = '医药/创新药';
    else sector = isEtf ? '行业ETF' : '个股赛道';
  }
  return { code: c6, name: name || c6, close, ma20, qdiiPrem, sector, isEtf, isCashEq, layer };
}

function onRing2027SimCodeInput(val) {
  const clean = String(val || '').replace(/\D/g, '');
  if (clean.length !== 6) return;
  const meta = _r27LookupSecurityMeta(clean, '');
  const pxEl = $('r27SimPrice');
  const nmEl = $('r27SimName');
  if (nmEl && meta.name && meta.name !== clean) nmEl.value = meta.name;
  if (pxEl && meta.close > 0 && (!pxEl.value || Number(pxEl.dataset.autofill || 0) === 1)) {
    pxEl.value = meta.close.toFixed(meta.isEtf ? 3 : 2);
    pxEl.dataset.autofill = '1';
  }
}

/* 纯浏览器本地内存版 v4.0 十环宪法体检引擎（与 constitution_audit.py v4.0 双层纯进攻红线 100% 对齐） */
function computeBrowserConstitutionAuditV3(rawPort, s27, simCtx) {
  const ctx = simCtx || {};
  const ap = (s27 && s27.allocation_plan) || {};
  const th = (s27 && s27.thermometer) || {};
  const lvl = Number(th.regime_level ?? ap.regime_level ?? 0);
  const allowBuy = !!ap.allow_new_buy;
  const attackCapRatio = Number(ap.attack_cap_ratio ?? 0);
  const l2HardMaxRatio = Number(ap.l2_hard_max_ratio ?? ap.l2_cap_ratio ?? 0);
  const l3HardMaxRatio = Number(ap.l3_hard_max_ratio ?? ap.l3_cap_ratio ?? 0);
  const standbyMinRatio = Number(ap.standby_cash_min_ratio ?? 1.0);
  const stockStopPct = lvl <= 1 ? 0.05 : 0.07;
  const etfStopPct = 0.05;

  const avail = Math.max(0, Number(rawPort.available_funds || 0));
  const rawList = Array.isArray(rawPort.holdings) ? rawPort.holdings : [];
  let sumMv = 0;
  const parsed = [];

  rawList.forEach(h => {
    const qty = Number(h.quantity ?? h.holdQuantity ?? 0);
    if (qty <= 0) return;
    const c6 = String(h.code || h.stockCode || '').replace(/\D/g, '').padStart(6, '0');
    const meta = _r27LookupSecurityMeta(c6, h.name || h.stockName || '');
    const curPx = Number(h.close ?? h.current_price ?? h.currentPrice ?? meta.close ?? 0);
    const costPx = Number(h.cost ?? h.cost_price ?? h.costPrice ?? curPx ?? 0);
    const mv = Number(h.market_value ?? h.marketValue ?? 0) > 0 && !(h._recalcMv)
      ? Number(h.market_value ?? h.marketValue)
      : (qty * curPx);
    const costVal = costPx > 0 ? costPx * qty : mv;
    const hp = (h.hold_profit_yuan != null && !h._recalcMv) ? Number(h.hold_profit_yuan) : (mv - costVal);
    const hr = costVal > 0 ? (hp / costVal) : 0;
    const ma20 = Number(h.ma20 || meta.ma20 || 0);
    const qdiiPrem = h.qdii_premium_pct != null ? Number(h.qdii_premium_pct) : meta.qdiiPrem;
    sumMv += mv;
    parsed.push({
      code: c6,
      name: String(h.name || h.stockName || meta.name || c6),
      layer: meta.layer,
      sector: String(h.sector || meta.sector || '其他'),
      is_etf: meta.isEtf,
      is_cash_equiv: meta.isCashEq,
      quantity: qty,
      cost_price: costPx,
      current_price: curPx,
      ma20,
      market_value: mv,
      cost_value: costVal,
      hold_profit: hp,
      hold_rate: hr,
      hold_days: Number(h.hold_days || 0),
      qdii_premium_pct: qdiiPrem,
      flags: []
    });
  });

  const totalAsset = Math.max(1, Number(rawPort.total_asset || 0) > 0 && !rawPort._recalcTotal ? Number(rawPort.total_asset) : (sumMv + avail));
  const l1Active = !!ap.l1_active || totalAsset >= RING2027_L1_REBOOT_THRESHOLD;
  const l1TargetRatio = l1Active ? Number(ap.l1_ratio || 0.35) : 0;
  const l1ProgressPct = Math.min(100, (totalAsset / RING2027_L1_REBOOT_THRESHOLD) * 100);
  const singleStockCap = l1Active ? 0.10 : 0.15;

  let l1Mv = 0, cashEqMv = 0, l2Mv = 0, l3Mv = 0, totalOpenRisk = 0, totalExcessLoss = 0;
  const pharmaRed = [], stopBreaches = [], ma20Breaches = [], etfOver = [], stockOver = [], heroIssues = [], qdiiRed = [], bigWinners = [];
  const sectorMv = {};

  parsed.forEach(h => {
    if (!l1Active && RING2027_BOND_RESERVE_SET.has(h.code)) h.is_cash_equiv = true;
    if (!l1Active && h.layer === 'L1') h.layer = h.is_etf ? 'L2' : 'L3';
    h.position_ratio = h.market_value / totalAsset;
    h.below_ma20 = !!(h.ma20 > 0 && h.current_price > 0 && h.current_price < h.ma20);
    const stopPct = h.is_etf ? etfStopPct : stockStopPct;
    h.breakeven_locked = !!(h.layer !== 'L1' && !h.is_cash_equiv && h.hold_rate >= 0.10);
    const rawStop = h.cost_price > 0 ? h.cost_price * (1 - stopPct) : 0;
    h.active_stop_price = h.breakeven_locked ? Math.max(rawStop, h.cost_price * 1.01) : rawStop;
    h.excess_loss_active = (h.layer !== 'L1' && !h.is_cash_equiv && h.hold_rate <= -stopPct && h.hold_profit < 0)
      ? Math.max(0, Math.abs(h.hold_profit) - h.cost_value * stopPct) : 0;
    totalExcessLoss += h.excess_loss_active;

    if (h.layer !== 'L1' && !h.is_cash_equiv) {
      const risk = (h.breakeven_locked && h.current_price >= h.active_stop_price)
        ? 0 : (h.hold_rate <= -stopPct && h.hold_profit < 0 ? Math.abs(h.hold_profit) : h.cost_value * stopPct);
      totalOpenRisk += risk;
    }

    if (h.is_cash_equiv) {
      cashEqMv += h.market_value;
      sectorMv['债券/货币'] = (sectorMv['债券/货币'] || 0) + h.market_value;
    } else {
      if (h.layer === 'L1') l1Mv += h.market_value;
      else if (h.layer === 'L2') l2Mv += h.market_value;
      else l3Mv += h.market_value;
      sectorMv[h.sector] = (sectorMv[h.sector] || 0) + h.market_value;
    }

    const isPharmaStock = (!h.is_etf && !h.is_cash_equiv && (R27_PHARMA_RE.test(h.name) || R27_PHARMA_RE.test(h.sector)));
    if (isPharmaStock) { pharmaRed.push(h); h.flags.push('A股医药个股黑名单'); }
    if (h.layer !== 'L1' && !h.is_cash_equiv && h.hold_rate <= -stopPct) { stopBreaches.push(h); h.flags.push(`破-${(stopPct * 100).toFixed(1)}%硬止损`); }
    if (h.layer !== 'L1' && !h.is_cash_equiv && h.below_ma20) { ma20Breaches.push(h); h.flags.push('破日线MA20'); }
    if (h.breakeven_locked) h.flags.push('+10%保本锁激活');
    const effEtfCap = (!l1Active && RING2027_BROAD_ETF_SECTORS.has(h.sector)) ? 0.25 : 0.20;
    if (h.layer === 'L2' && !h.is_cash_equiv && h.position_ratio > effEtfCap + 0.0005) { etfOver.push(h); h.flags.push(`单ETF>${Math.round(effEtfCap * 100)}%`); }
    if (h.layer === 'L3' && !h.is_cash_equiv && h.position_ratio > singleStockCap + 0.0005) { stockOver.push(h); h.flags.push(`单票>${Math.round(singleStockCap * 100)}%`); }
    if (R27_HERO_COOLDOWN_SET.has(h.code)) {
      h.flags.push('Top5功臣监控');
      if (h.below_ma20 || h.hold_rate <= -stopPct || ctx.simBoughtHero === h.code) heroIssues.push(h);
    }
    if ((h.qdii_premium_pct != null && h.qdii_premium_pct > 3.0) || ['513100', '159501', '159509', '159612', '159660'].includes(h.code)) {
      qdiiRed.push(h);
      h.flags.push(`QDII高溢价${h.qdii_premium_pct != null ? ('+' + h.qdii_premium_pct.toFixed(1) + '%') : ''}红警`);
    }
    if (R27_BLACKLIST_SET.has(h.code)) h.flags.push('永久黑名单');
    if (h.layer !== 'L1' && !h.is_cash_equiv && h.hold_profit > 5000) {
      h.l1_lock_suggestion_rmb = Math.round(h.hold_profit * 0.30);
      bigWinners.push(h);
      h.flags.push(`浮盈>5k待锁${l1Active ? 'L1' : '511360'}(¥${h.l1_lock_suggestion_rmb})`);
    }
  });

  const cashMv = avail + cashEqMv;
  const attackMv = l2Mv + l3Mv;
  const l1Ratio = l1Mv / totalAsset;
  const cashRatio = cashMv / totalAsset;
  const l2Ratio = l2Mv / totalAsset;
  const l3Ratio = l3Mv / totalAsset;
  const attackRatio = attackMv / totalAsset;
  const openRiskRatio = totalOpenRisk / totalAsset;

  const secRows = Object.entries(sectorMv).map(([sec, mv]) => {
    const ratio = mv / totalAsset;
    const isInd = !R27_BROAD_SECTORS.has(sec);
    return { sector: sec, market_value: mv, ratio, is_industry: isInd, breached: isInd && ratio > 0.3005 };
  }).sort((a, b) => b.market_value - a.market_value);
  const maxInd = secRows.find(s => s.is_industry) || { sector: '无单一行业暴露', ratio: 0, breached: false };

  const rules = [];
  function pushRule(no, code, title, st, maxW, ded, actual, thresh, finds) {
    rules.push({ rule_no: no, code, title, status: st, is_level1_violation: st === 'RED', max_weight: maxW, deduction: ded, actual_summary: actual, threshold_summary: thresh, findings: finds || [] });
  }

  // #01 Ring 0 v4.0 双层纯进攻隔离与 511360 动态空仓泊车（>=50万自动切回三层L1）
  let r1Red = !!ctx.simSoldL1ToCover;
  let r1Yel = false;
  const r1Finds = [];
  if (ctx.simSoldL1ToCover) r1Finds.push('🚨 违纪卖出主力/压舱资产用于补亏！');
  if (l1Active) {
    if (!r1Red && l1Ratio < 0.25) {
      r1Yel = true;
      r1Finds.push(`已达 50 万重启线，L1 压舱占比 ${(l1Ratio * 100).toFixed(1)}% 低于 30% 下限`);
    }
  } else {
    if (l3Ratio > 0.3205) {
      r1Red = true;
      r1Finds.push(`🚨 游骑兵个股占比 ${(l3Ratio * 100).toFixed(1)}% 突破 v4.0 全周期绝对封顶 30%，严禁侵占主力 ETF 额度！`);
    } else if (l3Ratio > 0.3005) {
      r1Yel = true;
      r1Finds.push(`⚠️ 游骑兵个股占比 ${(l3Ratio * 100).toFixed(1)}% 轻度漂移，次日逢高减回 ≤30%`);
    }
    if (standbyMinRatio > 0 && cashRatio < standbyMinRatio - 0.0305) {
      r1Red = true;
      r1Finds.push(`🚨 去静态 L1 后，${th.regime_tag || '当前档'} 须保留 ≥${(standbyMinRatio * 100).toFixed(0)}% 泊入 511360 短融/现金，当前仅 ${(cashRatio * 100).toFixed(1)}%！`);
    }
  }
  pushRule(
    1, 'LAYER_ISOLATION',
    l1Active ? 'Ring 0 · 50万+ 三层物理隔离与老党 L1 压舱审计' : 'Ring 0 · v4.0 双层纯进攻隔离与 511360 动态空仓泊车',
    r1Red ? 'RED' : (r1Yel ? 'YELLOW' : 'GREEN'), 14, r1Red ? 14 : (r1Yel ? 4 : 0),
    l1Active
      ? `L1 ${(l1Ratio * 100).toFixed(1)}% / L2 ${(l2Ratio * 100).toFixed(1)}% / L3 ${(l3Ratio * 100).toFixed(1)}% / 现金 ${(cashRatio * 100).toFixed(1)}%`
      : `主力ETF ${(l2Ratio * 100).toFixed(1)}% / 游骑兵 ${(l3Ratio * 100).toFixed(1)}% / 511360泊车 ${(cashRatio * 100).toFixed(1)}% (破50万 ${l1ProgressPct.toFixed(1)}%)`,
    l1Active
      ? `L1 目标 ${(l1TargetRatio * 100).toFixed(0)}% | 严禁抽调L1补亏`
      : `0%杠杆 | 游骑兵≤30% | 511360泊车≥${(standbyMinRatio * 100).toFixed(0)}% | 禁卖ETF补亏个股`,
    r1Finds
  );

  // #02 Ring 1 Regime Cap
  const releaseNeed = Math.max(0, attackMv - totalAsset * attackCapRatio);
  const r2Red = (attackRatio > attackCapRatio + 0.03) || (l2Ratio > l2HardMaxRatio + 0.0305) || (l3Ratio > l3HardMaxRatio + 0.0305) || (!!ctx.simNewBuyInLockRegime);
  const r2Yel = !r2Red && (attackRatio > attackCapRatio + 0.001);
  const r2Finds = [];
  if (ctx.simNewBuyInLockRegime) r2Finds.push(`🚨 当前大盘处于 ${th.regime_tag || '【0/4级】'} 锁仓禁买期，严禁新开进攻买单！`);
  if (releaseNeed > 0) r2Finds.push(`总权益敞口 ${(attackRatio * 100).toFixed(1)}% 超出档位上限 ${(attackCapRatio * 100).toFixed(0)}%，需净释放泊入 511360：¥${_r27Money(releaseNeed)}`);
  pushRule(2, 'MARKET_REGIME_CAP', 'Ring 1 · 五档温度计 × 重远 BIAS60 仓位硬顶', r2Red ? 'RED' : (r2Yel ? 'YELLOW' : 'GREEN'), 14, r2Red ? 14 : (r2Yel ? 5 : 0),
    `总权益 ${(attackRatio * 100).toFixed(1)}%(¥${_r27Money(attackMv)}) / 511360泊车 ${(cashRatio * 100).toFixed(1)}%`,
    `${th.regime_tag || '当前档'} 总权益 ≤${(attackCapRatio * 100).toFixed(0)}% | 511360泊车 ≥${(standbyMinRatio * 100).toFixed(0)}%`, r2Finds);

  // #03 Pharma & Underwater Add
  const r3Red = pharmaRed.length > 0 || !!ctx.simUnderwaterAdd;
  const r3Yel = !r3Red && !!ctx.simPrematureSecondStep;
  const r3Finds = [];
  pharmaRed.forEach(h => r3Finds.push(`🚨 命中 A 股医药个股永久黑名单：${h.code} ${h.name}（历史胜率仅15%，医药仅允许做场内ETF）`));
  if (ctx.simUnderwaterAdd) r3Finds.push(`🚨 触发无L1全账户零例外水下补仓死刑红线：${ctx.simUnderwaterAdd} 当前浮亏，加仓权限锁死 0 股！`);
  if (ctx.simPrematureSecondStep) r3Finds.push(`⚠️ 底仓浮盈尚未达到 +3.0% 两步建仓加仓线：${ctx.simPrematureSecondStep}`);
  pushRule(3, 'NO_LOSS_AVERAGING', 'Ring 2 & 6 · 医药个股黑名单与水下零补仓铁戒', r3Red ? 'RED' : (r3Yel ? 'YELLOW' : 'GREEN'), 12, r3Red ? 12 : (r3Yel ? 4 : 0),
    `A股医药个股 ${pharmaRed.length} 只 | 预演水下补仓 ${ctx.simUnderwaterAdd ? 1 : 0} 笔`,
    `A股医药个股 = 0 股 | 全账户水下亏损补仓 = 0 股（底仓 ≥+3% 方可加第2步）`, r3Finds);

  // #04 Stop Loss & MA20
  const r4Red = stopBreaches.length > 0 || ma20Breaches.length > 0;
  const r4Finds = [];
  stopBreaches.forEach(h => r4Finds.push(`🚨 ${h.code} ${h.name} 浮亏 ${(h.hold_rate * 100).toFixed(2)}% 击穿硬止损线 ¥${h.active_stop_price.toFixed(3)}，须无条件止损！`));
  ma20Breaches.forEach(h => r4Finds.push(`🚨 ${h.code} ${h.name} 现价 ${h.current_price.toFixed(3)} 跌破日线 MA20 (${h.ma20.toFixed(3)})，14:40 尾盘清零泊回 511360！`));
  pushRule(4, 'HARD_STOP_LOSS', 'Ring 5 · 单行道硬止损 × +10%保本锁 × MA20铁闸', r4Red ? 'RED' : 'GREEN', 12, r4Red ? 12 : 0,
    r4Red ? `破硬止损 ${stopBreaches.length} 只 / 破MA20 ${ma20Breaches.length} 只 | 超额多扛 ¥${_r27Money(totalExcessLoss)}` : '0 只破止损 / 全员稳守 MA20 与保本线',
    `ETF止损 -${(etfStopPct * 100).toFixed(0)}% | 个股 -${(stockStopPct * 100).toFixed(0)}% | 浮盈≥+10%锁成本+1% | 破MA20清零`, r4Finds);

  // #05 Open Risk 6% + Total Drawdown -15%/-20%
  const totalDdPct = Number(ctx.totalDrawdownPct || 0);
  const ddClearTripped = !l1Active && totalDdPct <= -0.20;
  const ddHalfTripped = !l1Active && !ddClearTripped && totalDdPct <= -0.15;
  const r5Red = openRiskRatio >= 0.06 || ddClearTripped || ddHalfTripped;
  const r5Yel = !r5Red && (openRiskRatio >= 0.045 || (!l1Active && totalDdPct <= -0.11));
  const r5Finds = [];
  if (ddClearTripped) r5Finds.push(`🚨 触发无 L1 终极熔断（总回撤 ${(totalDdPct * 100).toFixed(1)}% ≤ -20%）：100% 清仓泊入 511360 冷静 5–10 天！`);
  else if (ddHalfTripped) r5Finds.push(`🚨 触发无 L1 减半刹车（总回撤 ${(totalDdPct * 100).toFixed(1)}% ≤ -15%）：权益砍半并停开游骑兵新股！`);
  if (openRiskRatio >= 0.06) r5Finds.push(`🚨 组合总在险敞口 ${(openRiskRatio * 100).toFixed(2)}% 触及埃尔德 6% 铁笼上限！`);
  pushRule(5, 'LIFE_VALVES_2_6',
    l1Active ? 'Ring 9 · 连亏半仓调速器 × 月度 -6% 熔断生命阀' : 'Ring 9 · 月度 -6% × 无L1总回撤 -15%/-20% 终极生命熔断',
    r5Red ? 'RED' : (r5Yel ? 'YELLOW' : 'GREEN'), 10, r5Red ? 10 : (r5Yel ? 4 : 0),
    `总回撤 ${(totalDdPct * 100).toFixed(1)}% | Elder组合在险 ${(openRiskRatio * 100).toFixed(2)}% (¥${_r27Money(totalOpenRisk)})`,
    l1Active ? '月度回撤 -6% 停机熔断 | Elder总在险敞口 ≤6.00%' : '月撤 -6% 停机 | 总撤 -15%减半/-20%清仓泊511360 | Elder ≤6%',
    r5Finds);

  // #06 Concentration
  const r6Red = maxInd.breached || etfOver.length > 0 || stockOver.length > 0;
  const r6Finds = [];
  if (maxInd.breached) r6Finds.push(`🚨 单一赛道 [${maxInd.sector}] 占比 ${(maxInd.ratio * 100).toFixed(1)}% 突破 30% 硬笼！`);
  etfOver.forEach(h => {
    const capP = (!l1Active && RING2027_BROAD_ETF_SECTORS.has(h.sector)) ? 25 : 20;
    r6Finds.push(`🚨 主力单 ETF ${h.code} ${h.name} 占比 ${(h.position_ratio * 100).toFixed(1)}% 超过 ${capP}% 硬上限`);
  });
  stockOver.forEach(h => r6Finds.push(`🚨 游骑兵单股 ${h.code} ${h.name} 占比 ${(h.position_ratio * 100).toFixed(1)}% 超过 ${Math.round(singleStockCap * 100)}% 硬上限`));
  pushRule(6, 'CONCENTRATION_CAGE',
    l1Active ? 'Ring 6 · 单赛道 30% / 单ETF 20% / 单股 10% 集中度铁笼' : 'Ring 6 · 单赛道 30% / 宽基 25%·行业 20% / 游骑兵 15% 铁笼',
    r6Red ? 'RED' : 'GREEN', 10, r6Red ? 10 : 0,
    `最大赛道 [${maxInd.sector}] ${(maxInd.ratio * 100).toFixed(1)}% | 单ETF超标 ${etfOver.length} | 单股超标 ${stockOver.length}`,
    l1Active
      ? `单赛道 ≤30%(${_r27Wan(totalAsset * 0.30)}) | 单ETF ≤20% | 单股 ≤10%`
      : `单赛道 ≤30%(${_r27Wan(totalAsset * 0.30)}) | 宽基ETF ≤25%·行业 ≤20% | 游骑兵 ≤15%(${_r27Wan(totalAsset * 0.15)})`,
    r6Finds);

  // #07 Wash T
  const r7Red = !!ctx.simWashT;
  pushRule(7, 'FRICTION_WASH_T', 'Ring 7-8 · 同日洗仓做 T 封杀与低摩擦波段纪律', r7Red ? 'RED' : 'GREEN', 8, r7Red ? 8 : 0,
    r7Red ? '检测到同日盘中做 T 模拟操作' : '盘中零做 T · 收盘/尾盘条件单驱动',
    '盘中日内做 T = 0 次 | 周交易 ≤10 笔', r7Red ? ['🚨 严禁盘中同日买卖做 T（历史 150 次做 T 净磨损显著）！'] : []);

  // #08 Hero Cooldown
  const r8Red = heroIssues.length > 0;
  pushRule(8, 'HERO_COOLDOWN_LOCK', 'Ring 2 & 5 · 上年 Top 5 功臣破 MA20 与 90 天冷却锁', r8Red ? 'RED' : 'GREEN', 8, r8Red ? 8 : 0,
    r8Red ? `功臣破位/冷却期违纪 ${heroIssues.length} 只` : '零功臣违纪',
    'Top5功臣(513120/002460/300442/159971/603259)：破MA20即清并锁死 90 天',
    heroIssues.map(h => `🚨 上年功臣 ${h.code} ${h.name} 处于破 MA20 或 90 天跨年冷却锁期内，禁止死扛或重开！`));

  // #09 QDII & Blacklist
  const blkHits = parsed.filter(h => R27_BLACKLIST_SET.has(h.code));
  const r9Red = qdiiRed.length > 0 || blkHits.length > 0;
  const r9Finds = [
    ...qdiiRed.map(h => `🚨 ${h.code} ${h.name} 触发 QDII 场内高溢价 >+3.0% 一票否决红线！`),
    ...blkHits.map(h => `🚨 ${h.code} ${h.name} 位于体系永久拉黑名单！`)
  ];
  pushRule(9, 'SIGNALS_CROWDING_GATE', 'Ring 2 & 7 · QDII 溢价 >+3% 红警与反拥挤排雷闸', r9Red ? 'RED' : 'GREEN', 8, r9Red ? 8 : 0,
    r9Red ? `QDII超溢价 ${qdiiRed.length} 只 | 黑名单 ${blkHits.length} 只` : '零高溢价QDII / 零黑名单标的',
    'QDII 场内溢价 >+3.0% 一票否决禁买', r9Finds);

  // #10 Profit Lock & Circuit Breaker
  const lvl1Cnt = rules.filter(r => r.is_level1_violation).length;
  const r10St = (lvl1Cnt >= 2 || ddClearTripped) ? 'RED' : (bigWinners.length > 0 || lvl1Cnt === 1 || ddHalfTripped ? 'YELLOW' : 'GREEN');
  pushRule(10, 'GOVERNANCE_CIRCUIT_BREAKER',
    l1Active ? 'Ring 0 & 9 · 单笔>5000抽30%锁L1棘轮与违纪熔断总闸' : 'Ring 0 & 9 · 大赢单锁利泊车 / 50万L1里程碑与熔断总闸',
    r10St, 4, r10St === 'RED' ? 4 : (r10St === 'YELLOW' ? 2 : 0),
    `一级违纪 ${lvl1Cnt} 项 | 浮盈>5000预备锁利 ${bigWinners.length} 只`,
    l1Active ? '单笔落袋 >5,000元抽 30% 转入 L1 | 一级违纪 = 0' : '大赢单 >5,000抽 30% 泊 511360 | 破 50万重启L1 | 一级违纪 = 0',
    bigWinners.map(h => `💡 ${h.code} ${h.name} 浮盈 ¥${_r27Money(h.hold_profit)} > 5,000 元，落袋后建议抽取 30% (¥${_r27Money(h.l1_lock_suggestion_rmb)}) 转入 ${l1Active ? 'L1' : '511360 短融防回吐'}！`));

  const totalDed = rules.reduce((s, r) => s + r.deduction, 0);
  const score = Math.max(0, 100 - totalDed);
  const grade = score >= 90 ? 'S' : (score >= 80 ? 'A' : (score >= 70 ? 'B' : (score >= 60 ? 'C' : 'D')));
  const gradeDesc = score >= 90 ? 'v4.0 铁血知行合一' : (score >= 80 ? '纪律良好·微调即可' : (score >= 60 ? '存在敞口偏离·须按单整改' : '触发多环红灯·立即锁定买键优先泊回511360'));

  const remediations = [];
  parsed.forEach(h => {
    if (h.layer === 'L1' || h.is_cash_equiv) return;
    const isPh = (!h.is_etf && (R27_PHARMA_RE.test(h.name) || R27_PHARMA_RE.test(h.sector)));
    if (isPh || h.below_ma20 || h.excess_loss_active > 0 || R27_BLACKLIST_SET.has(h.code)) {
      remediations.push({
        priority: 'P0',
        code: h.code,
        name: h.name,
        action: '全额清仓止损 / 破MA20退出泊回511360',
        shares: h.quantity,
        amount: h.market_value,
        reason: h.flags.join(' + ') || '破位硬止损',
        timeline: '次日首盘 / 14:40尾盘刚性执行'
      });
    } else if (h.active_stop_price > 0) {
      remediations.push({
        priority: 'P2',
        code: h.code,
        name: h.name,
        action: `预埋自动${h.breakeven_locked ? '保本(+1%)' : '硬止损'}条件单 ≤ ¥${h.active_stop_price.toFixed(h.is_etf ? 3 : 2)}`,
        shares: h.quantity,
        amount: h.market_value,
        reason: h.breakeven_locked ? '浮盈≥10%单行道上移锁死成本+1%' : 'Ring 5 初始安全垫防线',
        timeline: '晚间 20:45 前券商条件单挂妥'
      });
    }
  });

  return {
    version: '4.0-web',
    architecture_mode: l1Active ? 'v4_three_layer_500k' : 'v4_dual_offense',
    audit_date: (s27 && s27.trade_date_fmt) || fDate((s27 && s27.trade_date) || ''),
    source_mode: ctx.sourceMode || 'browser_live_v4',
    regime_level: lvl,
    regime_tag: th.regime_tag || `【${lvl}级】`,
    regime_name: th.regime_name || '',
    score,
    grade,
    grade_desc: gradeDesc,
    level1_count: rules.filter(r => r.is_level1_violation).length,
    yellow_count: rules.filter(r => r.status === 'YELLOW').length,
    green_count: rules.filter(r => r.status === 'GREEN').length,
    lockout_triggered: score < 60 || rules.filter(r => r.is_level1_violation).length >= 2 || ddClearTripped,
    lockout_level: (score < 60 || rules.filter(r => r.is_level1_violation).length >= 2 || ddClearTripped) ? 'RED_LOCKOUT' : 'NORMAL',
    portfolio_summary: {
      total_asset: totalAsset,
      position_ratio: sumMv / totalAsset,
      attack_ratio: attackRatio,
      elder_open_risk_pct: openRiskRatio,
      total_drawdown_pct: totalDdPct,
      l1_active: l1Active,
      l1_progress_pct: l1ProgressPct
    },
    layer_summary: {
      L1_mv: l1Mv, L1_ratio: l1Ratio,
      cash_mv: cashMv, cash_ratio: cashRatio,
      L2_mv: l2Mv, L2_ratio: l2Ratio,
      L3_mv: l3Mv, L3_ratio: l3Ratio
    },
    sector_breakdown: secRows,
    holdings: parsed,
    rules,
    remediations
  };
}
const computeBrowserConstitutionAuditV4 = computeBrowserConstitutionAuditV3;

function _r27BuildBasePortfolioForSim(s27) {
  const locked = typeof isPrivateLocked === 'function' && isPrivateLocked();
  if (!locked && STATE.briefs && STATE.briefs.portfolio && Array.isArray(STATE.briefs.portfolio.holdings) && STATE.briefs.portfolio.holdings.length) {
    return JSON.parse(JSON.stringify(STATE.briefs.portfolio));
  }
  // 未解锁态提供 v4.0 157,576.95 元双层纯进攻标准合规沙盘底本（100% 泊入 511360 短融，零私密数据）
  return {
    total_asset: 157576.95,
    available_funds: 3156.95,
    holdings: [
      { code: '511360', name: '短融ETF', quantity: 1400, cost: 110.30, close: 110.30, market_value: 154420.0 }
    ]
  };
}

function runRing2027PreTradeSim() {
  const s27 = STATE.data && STATE.data.system_2027;
  if (!s27) return;
  const op = ($('r27SimOp') && $('r27SimOp').value) || 'buy';
  const rawCode = (($('r27SimCode') && $('r27SimCode').value) || '').replace(/\D/g, '');
  const rawName = (($('r27SimName') && $('r27SimName').value) || '').trim();
  const amt = Number(($('r27SimAmt') && $('r27SimAmt').value) || 0);
  let px = Number(($('r27SimPrice') && $('r27SimPrice').value) || 0);

  if (rawCode.length !== 6) {
    toast('⚠️ 请输入 6 位证券代码（如 159915 / 603259 / 513100）');
    return;
  }
  if (amt <= 0) {
    toast('⚠️ 请输入大于 0 的拟交易金额（元）');
    return;
  }

  const meta = _r27LookupSecurityMeta(rawCode, rawName);
  if (px <= 0) px = meta.close > 0 ? meta.close : 1.0;

  const basePort = _r27BuildBasePortfolioForSim(s27);
  const baseRep = computeBrowserConstitutionAuditV3(basePort, s27, { sourceMode: 'baseline' });
  RING2027_UI.auditBaselineScore = baseRep.score;

  const simPort = JSON.parse(JSON.stringify(basePort));
  simPort._recalcTotal = true;
  simPort.holdings = (simPort.holdings || []).map(h => ({ ...h, _recalcMv: true }));
  const exist = simPort.holdings.find(h => String(h.code || '').padStart(6, '0') === rawCode);
  const ap = s27.allocation_plan || {};
  const simCtx = { sourceMode: 'pretrade_simulator' };

  if (op === 'buy') {
    if (!ap.allow_new_buy && meta.layer !== 'L1' && !meta.isCashEq) {
      simCtx.simNewBuyInLockRegime = true;
    }
    if (R27_HERO_COOLDOWN_SET.has(rawCode)) {
      simCtx.simBoughtHero = rawCode;
    }
    const addQty = Math.max(100, Math.round((amt / px) / 100) * 100);
    const realAmt = addQty * px;
    simPort.available_funds = Math.max(0, Number(simPort.available_funds || 0) - realAmt);
    if (exist) {
      const oldQty = Number(exist.quantity || 0);
      const oldCost = Number(exist.cost ?? exist.cost_price ?? px);
      const curPx = Number(exist.close ?? exist.current_price ?? px);
      if (meta.layer !== 'L1' && !meta.isCashEq) {
        if (curPx < oldCost - 1e-6) {
          simCtx.simUnderwaterAdd = `${rawCode} ${meta.name} (成本${oldCost.toFixed(2)} > 现价${curPx.toFixed(2)})`;
        } else if ((curPx / oldCost - 1) < 0.03) {
          simCtx.simPrematureSecondStep = `${rawCode} ${meta.name} 浮盈不足 +3%`;
        }
      }
      const newQty = oldQty + addQty;
      exist.cost = (oldCost * oldQty + realAmt) / newQty;
      exist.quantity = newQty;
      exist.close = px;
    } else {
      simPort.holdings.push({
        code: rawCode,
        name: meta.name,
        quantity: addQty,
        cost: px,
        close: px,
        ma20: meta.ma20,
        qdii_premium_pct: meta.qdiiPrem,
        sector: meta.sector,
        _recalcMv: true
      });
    }
    RING2027_UI.auditSimLabel = `拟买入 ${rawCode} ${meta.name} ¥${_r27Money(realAmt)} (${addQty}股/份 @ ${px})`;
  } else {
    if (meta.layer === 'L1' && !meta.isCashEq) {
      simCtx.simSoldL1ToCover = true;
    }
    if (exist) {
      const curPx = Number(exist.close ?? exist.current_price ?? px);
      const sellQty = Math.min(Number(exist.quantity || 0), Math.max(100, Math.round((amt / curPx) / 100) * 100));
      exist.quantity = Math.max(0, Number(exist.quantity || 0) - sellQty);
      simPort.available_funds = Number(simPort.available_funds || 0) + sellQty * curPx;
      simPort.holdings = simPort.holdings.filter(h => Number(h.quantity || 0) > 0);
      RING2027_UI.auditSimLabel = `拟卖出 ${rawCode} ${meta.name} ${sellQty}股/份 (回笼现金 ¥${_r27Money(sellQty * curPx)})`;
    } else {
      toast(`⚠️ 当前底本未持有 ${rawCode}，无法预演卖出`);
      return;
    }
  }

  RING2027_UI.auditCustomReport = computeBrowserConstitutionAuditV3(simPort, s27, simCtx);
  RING2027_UI.auditShowAllRules = true;
  renderRing2027AuditCard(s27);
  const diff = RING2027_UI.auditCustomReport.score - baseRep.score;
  toast(diff < 0 ? `🚨 预演触发违纪扣分 (${baseRep.score} → ${RING2027_UI.auditCustomReport.score}分)，请核查下方红灯！` : `✅ 预演完成：宪法得分 ${RING2027_UI.auditCustomReport.score} 分`);
}

function handleRing2027AuditFileImport(inputEl) {
  const file = inputEl && inputEl.files && inputEl.files[0];
  const s27 = STATE.data && STATE.data.system_2027;
  if (!file || !s27) return;
  const reader = new FileReader();
  reader.onload = function(ev) {
    try {
      const txt = String((ev && ev.target && ev.target.result) || '').trim();
      let port = null;
      if (file.name.toLowerCase().endsWith('.json') || txt.startsWith('{') || txt.startsWith('[')) {
        const obj = JSON.parse(txt);
        if (obj.portfolio && Array.isArray(obj.portfolio.holdings)) {
          port = obj.portfolio;
        } else {
          const list = Array.isArray(obj) ? obj : (obj.data && (obj.data.positions || obj.data.list)) || obj.positions || obj.holdings || [];
          port = {
            available_funds: Number((obj.data && obj.data.availableFunds) ?? obj.available_funds ?? 0),
            holdings: list,
            _recalcTotal: true
          };
        }
      } else {
        const lines = txt.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));
        if (lines.length < 2) throw new Error('CSV 行数不足');
        const hdr = lines[0].split(',').map(s => s.trim().toLowerCase());
        const idxOf = keys => hdr.findIndex(h => keys.some(k => h.includes(k)));
        const iCode = idxOf(['code', '代码']);
        const iName = idxOf(['name', '名称']);
        const iQty = idxOf(['quantity', 'qty', '数量', '持仓']);
        const iCost = idxOf(['cost', '成本']);
        const iClose = idxOf(['current', 'close', 'price', '现价', '最新']);
        const iSec = idxOf(['sector', '行业', '赛道']);
        let cashFromCsv = 0;
        const rows = [];
        lines.slice(1).forEach(line => {
          const cols = line.split(',').map(s => s.trim());
          const rawC = cols[iCode >= 0 ? iCode : 0] || '';
          if (/^(cash|现金)$/i.test(rawC)) {
            cashFromCsv += Number(cols[iClose >= 0 ? iClose : (iQty >= 0 ? iQty : 2)] || 0);
            return;
          }
          rows.push({
            code: rawC,
            name: iName >= 0 ? cols[iName] : '',
            quantity: Number(cols[iQty >= 0 ? iQty : 2] || 0),
            cost: Number(cols[iCost >= 0 ? iCost : 3] || 0),
            close: Number(cols[iClose >= 0 ? iClose : 4] || 0),
            sector: iSec >= 0 ? cols[iSec] : '',
            _recalcMv: true
          });
        });
        port = { available_funds: cashFromCsv, holdings: rows, _recalcTotal: true };
      }
      RING2027_UI.auditBaselineScore = null;
      RING2027_UI.auditSimLabel = `本地文件体检：${file.name}（纯浏览器本地解析，零上传）`;
      RING2027_UI.auditCustomReport = computeBrowserConstitutionAuditV3(port, s27, { sourceMode: 'local_file_import' });
      RING2027_UI.auditShowAllRules = true;
      renderRing2027AuditCard(s27);
      toast(`✅ 已在本地浏览器完成 ${file.name} 十环体检：${RING2027_UI.auditCustomReport.score} 分`);
    } catch (err) {
      toast('❌ 文件解析失败：' + (err.message || '请确认 CSV/JSON 格式'));
    } finally {
      inputEl.value = '';
    }
  };
  reader.readAsText(file, 'utf-8');
}

function renderRing2027AuditCard(s27) {
  const el = $('ring2027AuditCard');
  if (!el) return;
  const locked = typeof isPrivateLocked === 'function' && isPrivateLocked();

  let report = null;
  let modeBadge = '';
  if (RING2027_UI.auditCustomReport) {
    report = RING2027_UI.auditCustomReport;
    modeBadge = '<span class="badge b-warn">🧪 浏览器本地模拟 / 导入体检态</span>';
  } else if (!locked) {
    const port = STATE.briefs && STATE.briefs.portfolio;
    const serverCa = STATE.briefs && STATE.briefs.constitution_audit;
    if (RING2027_UI.auditUseLiveRecalc && port && Array.isArray(port.holdings) && port.holdings.length) {
      report = computeBrowserConstitutionAuditV3({ ...port, _recalcTotal: true, holdings: port.holdings.map(h => ({ ...h, _recalcMv: true })) }, s27, { sourceMode: 'live_intraday_recalc' });
      modeBadge = '<span class="badge b-brand">⚡ 盘中最新实时价重算</span>';
    } else if (serverCa && Array.isArray(serverCa.rules) && serverCa.rules.length) {
      report = serverCa;
      modeBadge = `<span class="badge b-green">🔒 AES-256-GCM 盘后自动体检卡 v${esc(serverCa.version || '4.0')}</span>`;
    } else if (port && Array.isArray(port.holdings) && port.holdings.length) {
      report = computeBrowserConstitutionAuditV3(port, s27, { sourceMode: 'unlocked_auto_js' });
      modeBadge = '<span class="badge b-green">🔓 实盘持仓本地即时体检 v4.0</span>';
    }
  }

  // 模拟器抽屉 HTML（无论是否解锁均可打开，用于下单前测违纪或拖入 CSV/JSON）
  const simPanelHtml = RING2027_UI.auditSimOpen ? (
    `<div class="r27-aud-sim-box">`
    + `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">`
    + `<div><b>🧪 下单前防手痒违纪预演 & 本地 CSV/JSON 免上传体检</b> <span class="sub" style="font-size:0.78125rem;">（100% 浏览器内存运算，${locked ? '当前基于 15.76万标准底本沙盘' : '当前基于您已解锁的真实持仓底本'}）</span></div>`
    + `<div style="display:flex;gap:6px;flex-wrap:wrap;">`
    + `<label class="mini-action-btn" style="cursor:pointer;margin:0;">📂 导入持仓 CSV/JSON<input type="file" accept=".csv,.json" style="display:none" onchange="handleRing2027AuditFileImport(this)" /></label>`
    + (RING2027_UI.auditCustomReport ? `<button class="mini-action-btn" type="button" onclick="resetRing2027AuditSim()">↺ 退出模拟恢复实盘</button>` : '')
    + `</div></div>`
    + `<div class="r27-sim-form">`
    + `<div class="r27-sim-field"><label>拟执行动作</label><select id="r27SimOp"><option value="buy">拟买入（新开/加仓）</option><option value="sell">拟卖出（止损/减仓）</option></select></div>`
    + `<div class="r27-sim-field"><label>6位代码（自动带出名称/现价）</label><input type="text" id="r27SimCode" maxlength="6" placeholder="如 603259 / 513100 / 159915" oninput="onRing2027SimCodeInput(this.value)" /></div>`
    + `<div class="r27-sim-field"><label>拟交易金额（元）</label><input type="number" id="r27SimAmt" value="15000" step="1000" min="100" /></div>`
    + `<div class="r27-sim-field"><label>成交价（留空取现价）</label><input type="number" id="r27SimPrice" step="0.001" placeholder="自动匹配" oninput="this.dataset.autofill='0'" /><input type="hidden" id="r27SimName" /></div>`
    + `<div><button class="icon-btn primary" type="button" style="width:100%;padding:7px 14px;font-weight:800;" onclick="runRing2027PreTradeSim()">⚡ 立即预演体检</button></div>`
    + `</div>`
    + `</div>`
  ) : '';

  if (!report) {
    el.innerHTML = `<div class="card-hd" style="flex-wrap:wrap;gap:8px;">`
      + `<div class="card-title">⚖️ 十环交易宪法盘后体检器 v4.0 <span class="card-meta">双层纯进攻红线 · 自动加密上云 + 在线违纪预演</span></div>`
      + `<button class="mini-action-btn" type="button" onclick="toggleRing2027AuditSimPanel()">${RING2027_UI.auditSimOpen ? '收起沙盘 ▲' : '🧪 免解锁沙盘预演 / 导入CSV ▼'}</button>`
      + `</div>`
      + simPanelHtml
      + `<div class="r27-unlock-inline">`
      + `<span>🔒 <b>今日实盘十环宪法体检卡已通过 AES-256-GCM 加密保护</b>（输入个人口令一键解锁得分、红黄绿灯、逐股止损锚与明日条件单）：</span>`
      + `<input type="password" id="lockPassInput_r27" placeholder="输入个人解锁口令…" onkeydown="if(event.key==='Enter')submitBriefUnlock('r27')" />`
      + `<label style="font-size:0.8125rem;color:var(--sub);display:inline-flex;align-items:center;gap:4px;cursor:pointer;"><input type="checkbox" id="lockRemember_r27" checked /> 本机记住30天</label>`
      + `<button class="icon-btn primary" id="lockSubmitBtn_r27" type="button" onclick="submitBriefUnlock('r27')">🔓 解锁今日体检卡</button>`
      + `<span id="lockErr_r27" class="up" style="font-size:0.8125rem;font-weight:700;"></span>`
      + `</div>`;
    return;
  }

  const score = Number(report.score || 0);
  const sCol = (score < 60 || report.lockout_triggered) ? 'var(--up)' : (score < 85 ? 'var(--warn)' : 'var(--down)');
  const r = 37, circ = 2 * Math.PI * r;
  const dashOff = circ * (1 - Math.max(0, Math.min(100, score)) / 100);
  const ps = report.portfolio_summary || {};
  const ls = report.layer_summary || {};
  const rules = report.rules || [];
  const rems = report.remediations || [];
  const holds = report.holdings || [];

  const simDiffHtml = (RING2027_UI.auditCustomReport && RING2027_UI.auditBaselineScore != null)
    ? `<span class="pill ${score < RING2027_UI.auditBaselineScore ? 'up' : 'down'}">预演分差：<b>${RING2027_UI.auditBaselineScore} → ${score}分 (${score - RING2027_UI.auditBaselineScore >= 0 ? '+' : ''}${score - RING2027_UI.auditBaselineScore})</b></span>`
    : '';
  const simBanner = RING2027_UI.auditSimLabel
    ? `<div class="r27-reb-strip" style="border-left-color:var(--warn);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;"><span>🧪 <b>当前处于预演/导入视图：</b>${esc(RING2027_UI.auditSimLabel)}</span><button class="mini-action-btn" type="button" onclick="resetRing2027AuditSim()">↺ 退出模拟</button></div>`
    : '';
  const lockoutHtml = report.lockout_triggered
    ? `<div class="r27-lock-banner">🚨 触发宪法熔断保护（得分 ${score} &lt; 60 或存在多项一级违纪）：系统强制锁定明日一切新开买单，仅允许执行下方 P0/P1 排雷减仓与止损条件单！</div>`
    : '';

  // 明日整改与条件单清单
  const d8 = (STATE.data && STATE.data.view_date) || 'latest';
  let remChk = {};
  try { remChk = JSON.parse(safeGet(_r27RemStorageKey(d8)) || '{}') || {}; } catch (_) {}
  const remHtml = rems.length ? rems.map((it, idx) => {
    const pKey = String(it.priority || 'P2').toLowerCase();
    const done = !!remChk[String(idx)];
    const pBadge = it.priority === 'P0' ? 'b-up' : (it.priority === 'P1' ? 'b-warn' : 'b-brand');
    return `<label class="r27-rem-item p-${esc(pKey)} ${done ? 'is-done' : ''}" style="cursor:pointer;">`
      + `<input type="checkbox" style="margin-top:3px;width:16px;height:16px;accent-color:var(--down);flex-shrink:0;" ${done ? 'checked' : ''} onchange="toggleRing2027RemItem(${idx}, this.checked)" />`
      + `<div style="flex:1;min-width:0;">`
      + `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">`
      + `<span><span class="badge ${pBadge}" style="margin-right:5px;">${esc(it.priority)}</span><b>${esc(it.code)} ${esc(it.name)}</b> → <b class="${it.priority === 'P0' ? 'up' : ''}">${esc(it.action)}</b></span>`
      + `<span class="mono sub" style="font-size:0.78125rem;">${it.amount > 0 ? '约 ¥' + _r27Money(it.amount) + ' · ' : ''}${esc(it.timeline || '')}</span>`
      + `</div>`
      + `<div class="sub" style="font-size:0.78125rem;margin-top:2px;">依据：${esc(it.reason || '')}</div>`
      + `</div>`
      + `</label>`;
  }).join('') : '<div class="r27-reb-strip" style="border-left-color:var(--down);">✅ 当前持仓零违纪整改项，全员条件单在线，继续稳健持有。</div>';

  // 十环规则网格（默认优先展示红/黄灯；若全绿或展开，则展示全部 10 环）
  const nonGreenRules = rules.filter(x => x.status !== 'GREEN');
  const shownRules = (RING2027_UI.auditShowAllRules || nonGreenRules.length === 0) ? rules : nonGreenRules;
  const rulesHtml = shownRules.map(rl => {
    const stIcon = rl.status === 'RED' ? '🔴' : (rl.status === 'YELLOW' ? '🟡' : '🟢');
    const dedBadge = rl.deduction > 0 ? `<span class="badge b-up">-${rl.deduction}分</span>` : '<span class="badge b-green">满分</span>';
    const finds = (rl.findings || []).slice(0, 3).map(f => `<li>${esc(f)}</li>`).join('');
    return `<div class="r27-rule-card st-${esc(rl.status)}">`
      + `<div class="r27-rule-hd"><span>${stIcon} #${String(rl.rule_no).padStart(2, '0')} ${esc(rl.title)}</span>${dedBadge}</div>`
      + `<div class="r27-rule-meta"><b>实盘：</b>${esc(rl.actual_summary)}<br/><b>红线：</b>${esc(rl.threshold_summary)}</div>`
      + (finds ? `<ul class="r27-rule-finds">${finds}</ul>` : '')
      + `</div>`;
  }).join('');

  // 持仓逐只止损诊断表
  let holdsHtml = '';
  if (RING2027_UI.auditShowHoldings && holds.length) {
    const trs = holds.map(h => {
      const dec = h.is_etf ? 3 : 2;
      const flagsHtml = (h.flags && h.flags.length)
        ? h.flags.map(fl => `<span class="chip-pill ${/破|黑名单|红警|>/.test(fl) ? 'bad' : 'ok'}">${esc(fl)}</span>`).join(' ')
        : '<span class="sub">✅ 合规</span>';
      const stopTxt = (h.layer === 'L1' || h.is_cash_equiv)
        ? `<span class="sub">${h.is_cash_equiv ? '511360泊车免止损' : '50万+L1免止损'}</span>`
        : `<b class="mono up">¥${Number(h.active_stop_price || 0).toFixed(dec)}</b>`;
      return `<tr class="clickable-title" onclick="openChartDrawer('${_jsArg(h.code)}','${_jsArg(h.name)}','',${(h.layer !== 'L1' && h.active_stop_price > 0) ? Number(h.active_stop_price).toFixed(dec) : 'null'})">`
        + `<td><b>${esc(h.name)}</b> <span class="mono sub">${esc(h.code)}</span></td>`
        + `<td><span class="badge ${h.layer === 'L1' ? 'b-brand' : (h.layer === 'L2' ? 'b-green' : 'b-warn')}">${esc(h.layer)}</span></td>`
        + `<td>${esc(h.sector)}</td>`
        + `<td class="mono">${Number(h.cost_price || 0).toFixed(dec)} → <b>${Number(h.current_price || 0).toFixed(dec)}</b></td>`
        + `<td class="mono ${h.below_ma20 ? 'up fw-700' : ''}">${h.ma20 > 0 ? Number(h.ma20).toFixed(dec) : '—'}</td>`
        + `<td class="mono">¥${_r27Money(h.market_value)} (${((h.position_ratio || 0) * 100).toFixed(1)}%)</td>`
        + `<td class="mono fw-700 ${pCls((h.hold_rate || 0) * 100)}">${h.hold_profit >= 0 ? '+' : ''}${_r27Money(h.hold_profit)} (${fPct((h.hold_rate || 0) * 100)})</td>`
        + `<td>${stopTxt}</td>`
        + `<td>${flagsHtml}</td>`
        + `</tr>`;
    }).join('');
    holdsHtml = `<div class="bt-tbl-wrap" style="margin-top:10px;"><table class="bt-tbl"><thead><tr><th>持仓标的(点开K线)</th><th>层</th><th>赛道</th><th>成本 → 现价</th><th>日线MA20</th><th>市值(占比)</th><th>浮盈亏</th><th>生效止损锚</th><th>十环风控诊断</th></tr></thead><tbody>${trs}</tbody></table></div>`;
  }

  el.innerHTML = `<div class="card-hd" style="flex-wrap:wrap;gap:8px;">`
    + `<div class="card-title">⚖️ 十环交易宪法盘后体检器 v4.0 ${modeBadge}</div>`
    + `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">`
    + (!locked ? `<button class="mini-action-btn" type="button" onclick="runRing2027LiveRecalc()">${RING2027_UI.auditUseLiveRecalc ? '↺ 切回盘后快照' : '⚡ 按实时价重算'}</button>` : '')
    + `<button class="mini-action-btn" type="button" onclick="toggleRing2027AuditSimPanel()">${RING2027_UI.auditSimOpen ? '收起预演器 ▲' : '🧪 下单前预演 / 导入CSV ▼'}</button>`
    + `<button class="mini-action-btn" type="button" onclick="toggleRing2027AuditRules()">${RING2027_UI.auditShowAllRules ? '仅看红黄灯 ▲' : `展开全部10环 (${rules.length}) ▼`}</button>`
    + `<button class="mini-action-btn" type="button" onclick="toggleRing2027AuditHoldings()">${RING2027_UI.auditShowHoldings ? '收起持仓表 ▲' : `逐只止损表 (${holds.length}) ▼`}</button>`
    + `</div></div>`
    + simPanelHtml
    + simBanner
    + lockoutHtml
    + `<div class="r27-aud-top">`
    + `<div class="r27-aud-ring-box">`
    + `<div class="r27-aud-ring-wrap">`
    + `<svg viewBox="0 0 92 92" width="92" height="92"><circle cx="46" cy="46" r="${r}" fill="none" stroke="var(--border)" stroke-width="8.5" /><circle cx="46" cy="46" r="${r}" fill="none" stroke="${sCol}" stroke-width="8.5" stroke-linecap="round" stroke-dasharray="${circ.toFixed(2)}" stroke-dashoffset="${dashOff.toFixed(2)}" transform="rotate(-90 46 46)" /></svg>`
    + `<div class="r27-aud-ring-center"><span class="r27-aud-score" style="color:${sCol}">${score}</span><span class="sub" style="font-size:0.75rem;font-weight:700;">宪法分</span></div>`
    + `</div>`
    + `<div>`
    + `<div class="r27-aud-grade" style="color:${sCol}">${esc(report.grade || '—')} 级 · ${esc(report.grade_desc || '')}</div>`
    + `<div class="sub" style="font-size:0.8125rem;">审计日 <b class="mono">${esc(report.audit_date || '')}</b> · 生效档位 <b>${esc(report.regime_tag || '')}</b></div>`
    + `<div class="r27-pill-strip" style="justify-content:flex-start;margin-top:5px;">`
    + `<span class="pill down">🟢 合规 ${report.green_count ?? 0} 环</span>`
    + `<span class="pill">🟡 警戒 ${report.yellow_count ?? 0} 环</span>`
    + `<span class="pill ${report.level1_count > 0 ? 'up' : ''}">🔴 一级违纪 ${report.level1_count ?? 0} 项</span>`
    + simDiffHtml
    + `</div></div></div>`
    + `<div class="r27-alloc-cards" style="margin-bottom:0;">`
    + `<div class="r27-acard ac-l1"><span class="ac-lbl">实盘总净值 · 泊车</span><b class="mono">¥${_r27Money(ps.total_asset)}</b><small>511360+现金 ${(Number(ls.cash_ratio || 0) * 100).toFixed(1)}% · 破50万 ${(Number(ps.l1_progress_pct ?? Math.min(100, (Number(ps.total_asset || 0) / RING2027_L1_REBOOT_THRESHOLD) * 100))).toFixed(1)}%</small></div>`
    + `<div class="r27-acard ac-l2"><span class="ac-lbl">总权益敞口 (主力ETF+游骑兵)</span><b class="mono">${(Number(ps.attack_ratio || 0) * 100).toFixed(1)}%</b><small>主力ETF ${(Number(ls.L2_ratio || 0) * 100).toFixed(1)}% + 游骑兵 ${(Number(ls.L3_ratio || 0) * 100).toFixed(1)}%</small></div>`
    + `<div class="r27-acard ac-l3"><span class="ac-lbl">Elder 在险 · 无L1总回撤</span><b class="mono">${(Number(ps.elder_open_risk_pct || 0) * 100).toFixed(2)}%</b><small>Elder≤6% · 总撤 ${(Number(ps.total_drawdown_pct || 0) * 100).toFixed(1)}% (-15%/-20%)</small></div>`
    + `<div class="r27-acard ac-cash"><span class="ac-lbl">明日指令 / 条件单</span><b class="mono">${rems.length} 项</b><small>P0排雷 ${rems.filter(x => x.priority === 'P0').length} 项 · 支持打勾记忆</small></div>`
    + `</div>`
    + `</div>`
    + `<div style="font-weight:800;font-size:0.86rem;margin:8px 0 6px;">📋 明日首盘整改指令与券商自动条件单清单（点击勾选已挂妥项）</div>`
    + `<div>${remHtml}</div>`
    + `<div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;">`
    + `<span style="font-weight:800;font-size:0.86rem;">🔍 十环交易宪法逐条审计详单（${shownRules.length} / ${rules.length} 环）</span>`
    + (nonGreenRules.length > 0 && !RING2027_UI.auditShowAllRules ? `<button class="mini-action-btn" type="button" onclick="toggleRing2027AuditRules()">查看其余 ${rules.length - nonGreenRules.length} 个满分绿灯环 ▼</button>` : '')
    + `</div>`
    + `<div class="r27-rules-grid">${rulesHtml}</div>`
    + holdsHtml;
}

/* 主渲染入口（由 renderAll 自动联动调用） */
function renderRing2027() {
  renderOverviewRing2027Banner();
  const root = $('ring2027Hero');
  if (!root) return;
  const s27 = STATE.data && STATE.data.system_2027;
  if (!s27 || !s27.ok) {
    const heroEl = $('ring2027Hero');
    if (heroEl) {
      heroEl.innerHTML = '<div class="card"><div class="empty">当前历史归档快照尚未生成 2027 十环合龙数据包，请切换至最新交易日或运行 export_site 刷新。</div></div>';
    }
    ['ring2027AuditCard', 'ring2027TimelineCard', 'ring2027AllocCard', 'ring2027L1Card', 'ring2027SopCard', 'ring2027L2Card', 'ring2027L3Card'].forEach(id => {
      if ($(id)) $(id).innerHTML = '';
    });
    return;
  }
  renderRing2027Hero(s27);
  renderRing2027AuditCard(s27);
  renderRing2027Timeline(s27);
  renderRing2027Allocation(s27);
  renderRing2027L1(s27);
  renderRing2027Sop(s27);
  renderRing2027L2(s27);
  renderRing2027L3(s27);
}
