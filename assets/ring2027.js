/* ================= 杨玉 2027 十环攻守合龙作战台 (assets/ring2027.js) ================= */
/* 纯前端响应式渲染：0-4级大盘仪表盘 × 重远BIAS60 × 60日时间轴 × 15.76万四层进度条 × 老党L1铁三角 × 交互式SOP × L2赛马 × L3五维候选池 */

const RING2027_UI = {
  previewKey: 'active',
  showFullMatrix: false,
  l2Filter: 'all',
  l3Filter: 'all'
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

  el.innerHTML = `<div class="r27-ov-banner" style="border-left:4px solid ${rc.main};" onclick="switchTab('ring2027')">`
    + `<div class="r27-ov-left">`
    + `<span class="r27-lvl-chip" style="background:${rc.bg};color:${rc.main};">🎯 2027十环 · ${esc(th.regime_tag || '【0级】')}${esc(th.regime_name || '')}</span>`
    + `${buyBadge}`
    + `<span class="r27-ov-kv">宽基MA20 <b>${th.bull_count ?? 0}/${th.valid_indices ?? 6}</b></span>`
    + `<span class="r27-ov-kv">BIAS60 300 <b class="mono">${Number(th.hs300_bias60_pct || 0) >= 0 ? '+' : ''}${Number(th.hs300_bias60_pct || 0).toFixed(1)}%</b> / 创 <b class="mono">${Number(th.cyb_bias60_pct || 0) >= 0 ? '+' : ''}${Number(th.cyb_bias60_pct || 0).toFixed(1)}%</b></span>`
    + `<span class="r27-ov-kv">配比：L1 <b>${_r27Wan(ap.l1_rmb)}</b> · 现金 <b>≥${_r27Wan(ap.standby_cash_min_rmb)}</b> · L2 <b>≤${_r27Wan(ap.l2_cap_rmb)}</b>(${l2s.above_ma20_count || 0}只多) · L3 <b>≤${_r27Wan(ap.l3_cap_rmb)}</b>(${l3s.five_dim_broad_count || 0}只入池)</span>`
    + `</div>`
    + `<button class="r27-jump-btn" type="button" onclick="event.stopPropagation();switchTab('ring2027')">进入十环作战台 ›</button>`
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
    const bh = Math.max(2.5, (capPct / 70) * botH);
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
    + `<text x="${padL}" y="${botT - 5}" font-size="9.8" font-weight="700" fill="var(--sub)">下栏：每日进攻总敞口硬顶 L2+L3 (0% ~ 65%)</text>`
    + `<line x1="${padL}" y1="${botT + botH}" x2="${W - padR}" y2="${botT + botH}" stroke="var(--border)" stroke-width="1" />`
    + capBars
    + xTicks
    + `</svg>`;
}

/* 6. 15.76万 (¥157,576.95) L1 / 待命现金 / L2 / L3 进度条与加密解锁实盘对账 */
function _computeUnlockedLiveLayers() {
  if (typeof isPrivateLocked === 'function' && isPrivateLocked()) return null;
  const port = STATE.briefs && STATE.briefs.portfolio;
  if (!port || !Array.isArray(port.holdings) || !port.holdings.length) return null;
  const total = Number(port.total_asset || 0);
  if (total <= 0) return null;

  let l1Mv = 0, cashEqMv = 0, l2Mv = 0, l3Mv = 0;
  port.holdings.forEach(h => {
    const c6 = String(h.code || '').padStart(6, '0');
    const mv = Number(h.market_value || 0);
    const isEtf = h.asset_type === 'etf' || /^(51|56|58|15|16)/.test(c6) || /ETF|LOF/i.test(String(h.name || ''));
    if (RING2027_CASH_EQ_SET.has(c6)) {
      cashEqMv += mv;
    } else if (RING2027_L1_CODE_SET.has(c6)) {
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

  const previewBtns = [
    { k: 'active', lbl: `👉 明日生效 (${ap.regime_tag})` },
    { k: '0', lbl: '0级空仓' },
    { k: '0_cold', lbl: '0级极寒' },
    { k: '1', lbl: '1级防守' },
    { k: '2', lbl: '2级平衡' },
    { k: '3', lbl: '3级主升' },
    { k: '4', lbl: '4级沸点' }
  ].map(b => `<button class="sort-pill ${RING2027_UI.previewKey === b.k ? 'active' : ''}" type="button" onclick="setRing2027PreviewKey('${b.k}')">${esc(b.lbl)}</button>`).join('');

  // 若已通过 AES-256-GCM 解锁私密包，在浏览器内存中自动叠加实盘四层对账条（公网未解锁态零泄露）
  const live = _computeUnlockedLiveLayers();
  let liveReconHtml = '';
  if (live) {
    const overAttack = live.attackPct > (Number(ap.attack_cap_ratio || 0) * 100 + 3.0);
    const releaseNeed = Math.max(0, live.attackMv - live.total * Number(ap.attack_cap_ratio || 0));
    liveReconHtml = `<div class="r27-live-recon ${overAttack ? 'is-breach' : 'is-ok'}">`
      + `<div class="r27-stack-hd">`
      + `<span>🔓 <b>已解锁实盘四层结构对账</b>（实盘净值 <b class="mono">¥${_r27Money(live.total)}</b>）</span>`
      + `<span>${overAttack ? `<b class="up">🚨 进攻超配 +${(live.attackPct - Number(ap.attack_cap_ratio || 0) * 100).toFixed(1)}pct · 须净收水 ¥${_r27Money(releaseNeed)}</b>` : '<b class="down">✅ 进攻敞口处于档位硬顶以内</b>'}</span>`
      + `</div>`
      + `<div class="r27-stack-bar">`
      + `<div class="r27-seg seg-l1" style="width:${live.l1Pct.toFixed(2)}%" title="实盘L1: ¥${_r27Money(live.l1Mv)}">${live.l1Pct >= 7 ? `L1 ${live.l1Pct.toFixed(1)}%` : ''}</div>`
      + `<div class="r27-seg seg-cash" style="width:${live.cashPct.toFixed(2)}%" title="实盘现金+短融: ¥${_r27Money(live.cashMv)}">${live.cashPct >= 7 ? `现金 ${live.cashPct.toFixed(1)}%` : ''}</div>`
      + `<div class="r27-seg seg-l2" style="width:${live.l2Pct.toFixed(2)}%" title="实盘L2 ETF: ¥${_r27Money(live.l2Mv)}">${live.l2Pct >= 7 ? `L2 ${live.l2Pct.toFixed(1)}%` : ''}</div>`
      + `<div class="r27-seg seg-l3" style="width:${live.l3Pct.toFixed(2)}%" title="实盘L3 个股: ¥${_r27Money(live.l3Mv)}">${live.l3Pct >= 7 ? `L3 ${live.l3Pct.toFixed(1)}%` : ''}</div>`
      + `</div>`
      + `<div class="sub" style="font-size:0.78125rem;margin-top:5px;">实盘明细：L1压舱 <b>¥${_r27Money(live.l1Mv)}</b> (${live.l1Pct.toFixed(1)}%) · 现金+短融 <b>¥${_r27Money(live.cashMv)}</b> (${live.cashPct.toFixed(1)}%) · L2主力ETF <b>¥${_r27Money(live.l2Mv)}</b> (${live.l2Pct.toFixed(1)}%) · L3卫星个股 <b>¥${_r27Money(live.l3Mv)}</b> (${live.l3Pct.toFixed(1)}%)</div>`
      + `</div>`;
  } else {
    liveReconHtml = `<div class="r27-lock-hint">`
      + `<span>🔒 公网零泄密保护中：当前展示教材标准基准锚点（¥${_r27Money(ap.capital_anchor_rmb)}）配比。</span>`
      + `<button class="mini-action-btn" type="button" onclick="switchTab('portfolio')">解锁实盘叠加对账 ›</button>`
      + `</div>`;
  }

  let matrixTblHtml = '';
  if (RING2027_UI.showFullMatrix && matrix.length) {
    const trs = matrix.map(r => `<tr class="${r.is_active ? 'r27-tr-active' : ''}">`
      + `<td><b>${esc(r.label)}</b> ${r.is_active ? '<span class="badge b-brand">明日生效</span>' : ''}</td>`
      + `<td class="mono">${(r.l1_ratio * 100).toFixed(0)}% (¥${_r27Money(r.l1_rmb)})</td>`
      + `<td class="mono"><b>≥${(r.standby_cash_min_ratio * 100).toFixed(0)}%</b> (¥${_r27Money(r.standby_cash_min_rmb)})</td>`
      + `<td class="mono">≤${(r.l2_cap_ratio * 100).toFixed(0)}% (¥${_r27Money(r.l2_cap_rmb)})</td>`
      + `<td class="mono">≤${(r.l3_cap_ratio * 100).toFixed(0)}% (¥${_r27Money(r.l3_cap_rmb)} / ≤${r.max_l3_positions}只)</td>`
      + `<td class="mono"><b>¥${_r27Money(r.conservation_sum_rmb)}</b></td>`
      + `<td>${r.allow_new_buy ? '<span class="badge b-green">允许</span>' : '<span class="badge b-up">禁买</span>'}</td>`
      + `</tr>`).join('');
    matrixTblHtml = `<div class="bt-tbl-wrap" style="margin-top:10px;"><table class="bt-tbl"><thead><tr><th>五档状态</th><th>L1永久压舱</th><th>待命现金下限</th><th>L2主力ETF上限</th><th>L3卫星个股上限</th><th>四层闭合校验</th><th>开仓锁</th></tr></thead><tbody>${trs}</tbody></table></div>`;
  }

  const bulletsHtml = (ap.action_bullets || []).map(b => `<li>${esc(b)}</li>`).join('');

  el.innerHTML = `<div class="card-hd" style="flex-wrap:wrap;gap:8px;">`
    + `<div class="card-title">💰 Ring 0–1 · 15.76万（¥${_r27Money(ap.capital_anchor_rmb)}）四层物理隔离配比进度条</div>`
    + `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">`
    + `<span class="badge b-green">四层闭合 ¥${_r27Money(selRow.conservation_sum_rmb || ap.conservation_sum_rmb)} = 100.00%</span>`
    + `<button class="mini-action-btn" type="button" onclick="toggleRing2027Matrix()">${RING2027_UI.showFullMatrix ? '收起五档总表 ▲' : '展开五档总表 ▼'}</button>`
    + `</div></div>`
    + `<div class="sort-row" style="margin-bottom:10px;"><span class="sort-lbl">档位推演：</span>${previewBtns}</div>`
    + `<div class="r27-stack-wrap">`
    + `<div class="r27-stack-hd">`
    + `<span><b>${isPreview ? '🔍 推演预览：' : '🎯 明日生效标准配比：'}${esc(selRow.label || (ap.regime_tag + ap.regime_name))}</b></span>`
    + `<span class="mono sub">进攻总硬顶 ≤${((selRow.attack_cap_ratio || 0) * 100).toFixed(0)}% (¥${_r27Money(selRow.attack_cap_rmb)}) ｜ 单赛道 ≤30% (¥${_r27Money(selRow.single_sector_cap_rmb)})</span>`
    + `</div>`
    + `<div class="r27-stack-bar">`
    + `<div class="r27-seg seg-l1" style="width:${l1Pct.toFixed(2)}%">L1 ${l1Pct.toFixed(0)}% (${_r27Wan(selRow.l1_rmb)})</div>`
    + `<div class="r27-seg seg-cash" style="width:${cashPct.toFixed(2)}%">${cashPct >= 10 ? `待命现金 ≥${cashPct.toFixed(0)}% (${_r27Wan(selRow.standby_cash_min_rmb)})` : `${cashPct.toFixed(0)}%`}</div>`
    + `<div class="r27-seg seg-l2" style="width:${l2Pct.toFixed(2)}%">${l2Pct >= 10 ? `L2 ≤${l2Pct.toFixed(0)}% (${_r27Wan(selRow.l2_cap_rmb)})` : ''}</div>`
    + `<div class="r27-seg seg-l3" style="width:${l3Pct.toFixed(2)}%">${l3Pct >= 8 ? `L3 ≤${l3Pct.toFixed(0)}%` : ''}</div>`
    + `</div>`
    + `</div>`
    + `<div class="r27-alloc-cards">`
    + `<div class="r27-acard ac-l1"><span class="ac-lbl">账户A · L1 天阶永久压舱</span><b class="mono">¥${_r27Money(selRow.l1_rmb)}</b><small>占比 ${l1Pct.toFixed(0)}% · 红利60%+债盾30%+金10%</small></div>`
    + `<div class="r27-acard ac-cash"><span class="ac-lbl">进攻层 · 511360 待命现金下限</span><b class="mono">≥¥${_r27Money(selRow.standby_cash_min_rmb)}</b><small>占比 ≥${cashPct.toFixed(0)}% · T+0生息绝不强行抄底</small></div>`
    + `<div class="r27-acard ac-l2"><span class="ac-lbl">账户B · L2 主力趋势 ETF 上限</span><b class="mono">≤¥${_r27Money(selRow.l2_cap_rmb)}</b><small>占比 ≤${l2Pct.toFixed(0)}% · 单ETF ≤¥${_r27Money(selRow.single_etf_cap_rmb)}</small></div>`
    + `<div class="r27-acard ac-l3"><span class="ac-lbl">账户C · L3 五维卫星个股上限</span><b class="mono">≤¥${_r27Money(selRow.l3_cap_rmb)}</b><small>占比 ≤${l3Pct.toFixed(0)}% (≤${selRow.max_l3_positions ?? 0}只) · 单股 ≤¥${_r27Money(selRow.single_stock_cap_rmb)}</small></div>`
    + `</div>`
    + liveReconHtml
    + `<ul class="r27-reason-list" style="margin-top:8px;">${bulletsHtml}</ul>`
    + matrixTblHtml;
}

/* 7. 老党 L1 天阶铁三角 (¥55,152 元 6-ETF) 与季度削峰/填谷监控 */
function renderRing2027L1(s27) {
  const el = $('ring2027L1Card');
  if (!el) return;
  const l1 = s27.l1_ballast_plan || {};
  const reb = l1.rebalance_monitor || {};
  const items = l1.l1_items || [];
  const subpools = l1.subpools || [];

  const poolHtml = subpools.map(sp => `<div class="r27-pool-box">`
    + `<div style="display:flex;justify-content:space-between;align-items:center;"><b>${esc(sp.label)}</b><span class="badge b-brand">${(sp.weight_in_l1 * 100).toFixed(0)}% L1</span></div>`
    + `<div class="mono" style="font-size:1.0625rem;font-weight:800;margin:4px 0;">¥${_r27Money(sp.target_rmb)}</div>`
    + `<div class="sub" style="font-size:0.78125rem;">核心代码：${esc((sp.codes || []).join(' / '))}</div>`
    + `</div>`).join('');

  const rowsHtml = items.map(it => `<div class="r27-etf-row clickable-title" onclick="openChartDrawer('${_jsArg(it.code6)}','${_jsArg(it.name)}','${_jsArg(it.ts_code)}',null)">`
    + `<div class="r27-etf-main">`
    + `<div><b>${esc(it.name)}</b> <span class="mono sub">${esc(it.code6)}</span> <span class="r27-mini-tag">${esc(it.pool_label)}</span></div>`
    + `<div class="sub" style="font-size:0.78125rem;">${esc(it.role_note)} · 年费率 ${Number(it.fee_pct || 0).toFixed(2)}%</div>`
    + `</div>`
    + `<div class="r27-etf-nums">`
    + `<div class="mono">现价 <b>${Number(it.close || 0).toFixed(3)}</b> <span class="${pCls(it.pct_chg)}">(${fPct(it.pct_chg)})</span></div>`
    + `<div class="mono sub" style="font-size:0.78125rem;">标准配额 <b style="color:var(--text)">¥${_r27Money(it.target_rmb)}</b> (${(it.weight_in_l1 * 100).toFixed(0)}%L1 · 约${Number(it.target_shares_est || 0).toLocaleString()}份)</div>`
    + `</div>`
    + `</div>`).join('');

  el.innerHTML = `<div class="card-hd" style="flex-wrap:wrap;gap:8px;">`
    + `<div class="card-title">🛡️ 老党 L1 天阶永久压舱铁三角（35% = ¥55,152 元 · 物理隔离不设止损）</div>`
    + `<span class="badge ${reb.rebalance_triggered ? 'b-warn' : 'b-green'}">${esc(reb.status_label || '🛡️ 压舱稳态')}</span>`
    + `</div>`
    + `<div class="r27-reb-strip">`
    + `<span>📊 <b>估值与宏观锚：</b>沪深300 PE <b class="mono">${reb.csi300_pe ?? '—'}x</b>（10年 <b class="mono">${reb.pe_quantile_10y_pct ?? '—'}%</b> 分位） · 沪-创60日差 <b class="mono">${Number(reb.sh_minus_cyb_60d_pct || 0) >= 0 ? '+' : ''}${reb.sh_minus_cyb_60d_pct ?? 0}%</b> · 巡检月 <b class="mono">1/4/8/10月末</b></span>`
    + `<div class="sub" style="margin-top:3px;">💡 ${esc(reb.action_hint || '')}</div>`
    + `</div>`
    + `<div class="r27-pool-grid">${poolHtml}</div>`
    + `<div class="r27-etf-list">${rowsHtml}</div>`;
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

  const cardsHtml = rows.length ? rows.map(r => {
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
  }).join('') : '<div class="empty">当前筛选条件下无匹配白名单 ETF（弱市破 MA20 期 L2 自动空仓保护）</div>';

  el.innerHTML = `<div class="card-hd" style="flex-wrap:wrap;gap:8px;">`
    + `<div class="card-title">🏇 Ring 2 & 4 · L2 核心白名单 ETF 赛马榜（E1 站稳MA20试仓 / E2 箱体突破加仓）</div>`
    + `<span class="card-meta">本档 L2 上限 ≤¥${_r27Money(l2.l2_cap_rmb)} · 单 ETF ≤¥${_r27Money(l2.single_etf_cap_rmb)} · QDII高溢价拦截 ${sum.qdii_veto_count || 0} 只</span>`
    + `</div>`
    + `<div class="chips" style="margin-bottom:10px;">${chips}</div>`
    + `<div class="card-grid-2">${cardsHtml}</div>`;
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

  const cardsHtml = rows.length ? rows.map(r => {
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
  }).join('') : '<div class="empty">当日无满足该筛选条件的五维真领头羊候选股（A股医药个股黑名单与双负现金流伪成长已自动一票否决）</div>';

  el.innerHTML = `<div class="card-hd" style="flex-wrap:wrap;gap:8px;">`
    + `<div class="card-title">🐉 Ring 3–5 · L3 五维真领头羊硬过滤 × A/B/C/D 四大买点候选池</div>`
    + `<span class="card-meta">全池扫描 ${sum.scanned_count || 0} 只 → 五维通过 ${sum.five_dim_broad_count || 0} 只 · 本档单票上限 ≤¥${_r27Money(l3.single_stock_cap_rmb)} (≤${l3.max_l3_positions || 0}只)</span>`
    + `</div>`
    + lockNotice
    + `<div class="chips" style="margin-bottom:10px;">${chips}</div>`
    + `<div class="card-grid-2">${cardsHtml}</div>`;
}

/* 主渲染入口（由 renderAll 自动联动调用） */
function renderRing2027() {
  renderOverviewRing2027Banner();
  const root = $('tab-ring2027');
  if (!root) return;
  const s27 = STATE.data && STATE.data.system_2027;
  if (!s27 || !s27.ok) {
    const heroEl = $('ring2027Hero');
    if (heroEl) {
      heroEl.innerHTML = '<div class="card"><div class="empty">当前历史归档快照尚未生成 2027 十环合龙数据包，请切换至最新交易日或运行 export_site 刷新。</div></div>';
    }
    ['ring2027TimelineCard', 'ring2027AllocCard', 'ring2027L1Card', 'ring2027SopCard', 'ring2027L2Card', 'ring2027L3Card'].forEach(id => {
      if ($(id)) $(id).innerHTML = '';
    });
    return;
  }
  renderRing2027Hero(s27);
  renderRing2027Timeline(s27);
  renderRing2027Allocation(s27);
  renderRing2027L1(s27);
  renderRing2027Sop(s27);
  renderRing2027L2(s27);
  renderRing2027L3(s27);
}
