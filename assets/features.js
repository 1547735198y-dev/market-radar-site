/* ================= P1/P2 实战功能模块：分时/K线SVG抽屉、自选盯盘池、盘中预警条、多维排序 (assets/features.js) ================= */

/* ================= 1. P1 盘中止损 / 低吸 / 突破预警横幅 ================= */
function toggleAlertSound() {
  STATE.alertSound = !STATE.alertSound;
  safeSet(ALERT_SOUND_KEY, STATE.alertSound ? '1' : '0');
  if (STATE.alertSound) {
    playAlertBeep();
    toast('🔔 已开启盘中预警提示音（触发新警报时响铃）');
  } else {
    toast('🔕 已关闭预警提示音');
  }
  renderLiveAlertBar();
}

function dismissAlertKey(key) {
  STATE.dismissedAlertKeys[key] = true;
  STATE.activeAlerts = (STATE.activeAlerts || []).filter(a => a.key !== key);
  renderLiveAlertBar();
}

function renderLiveAlertBar() {
  const wrap = $('liveAlertBar');
  if (!wrap) return;
  const list = STATE.activeAlerts || [];
  if (!list.length) {
    wrap.innerHTML = '';
    wrap.classList.add('hidden');
    return;
  }
  wrap.classList.remove('hidden');
  const rowsHtml = list.slice(0, 5).map(a => {
    const cls = a.kind === 'gold' ? 'is-gold' : (a.kind === 'buy' ? 'is-buy' : 'is-stop');
    return `<div class="live-alert-item ${cls}" onclick="${a.action}">`
      + `<div style="min-width:0;"><b>${esc(a.title)}</b> <span class="sub mono" style="font-size:11.2px;">${esc(a.detail)}</span></div>`
      + `<div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">`
      + `<span style="font-size:11px;color:var(--brand);font-weight:700;">看图 ›</span>`
      + `<button class="alert-ctrl-btn" title="本次忽略此条" onclick="event.stopPropagation();dismissAlertKey('${_jsArg(a.key)}')">✕</button>`
      + `</div></div>`;
  }).join('');

  wrap.innerHTML = `<div class="live-alert-inner">`
    + `<div class="live-alert-hd">`
    + `<span>⚡ 盘中纪律哨兵 · ${list.length} 项实时触发</span>`
    + `<div style="display:flex;align-items:center;gap:5px;">`
    + `<button class="alert-ctrl-btn ${STATE.alertSound ? 'on' : ''}" onclick="toggleAlertSound()">${STATE.alertSound ? '🔔 提示音开' : '🔕 提示音关'}</button>`
    + `</div></div>`
    + `<div class="live-alert-list">${rowsHtml}</div>`
    + `</div>`;
}

/* ================= 2. P1 原生 SVG 分时图 + 60日K线抽屉 ================= */
function switchChartScale(mode) {
  STATE.chart.scaleMode = mode === 'sym' ? 'sym' : 'auto';
  safeSet(CHART_SCALE_KEY, STATE.chart.scaleMode);
  renderChartDrawer();
}

function switchChartKMode(mode) {
  STATE.chart.kMode = mode === 'std' ? 'std' : 'elder';
  if (typeof CHART_KMODE_KEY !== 'undefined') safeSet(CHART_KMODE_KEY, STATE.chart.kMode);
  renderChartDrawer();
}

function switchChartKSub(sub) {
  STATE.chart.kSub = (sub === 'macd' || sub === 'fi13') ? sub : 'vol';
  renderChartDrawer();
}

function renderMinuteSVG(minData, stopPrice) {
  if (!minData || !minData.pts || minData.pts.length < 2) {
    return '<div class="empty">暂无当日分时数据</div>';
  }
  const pts = minData.pts;
  const pre = Number(minData.preClose || pts[0].px || 0);
  const dec = pre < 5 ? 3 : 2;
  const W = 560, H = 266, padL = 52, padR = 50, topT = 16, topH = 162, volT = 190, volH = 54;
  const totalSlots = Math.max(242, pts.length);
  const xAt = i => padL + (i / (totalSlots - 1)) * (W - padL - padR);

  // 严格按实际分时价与已校验的 VWAP 确定价格区间，绝不让异常值或远距止损位拉伸压缩分时曲线
  let dataHi = -Infinity, dataLo = Infinity;
  let pxHi = -Infinity, pxLo = Infinity;
  pts.forEach(p => {
    if (p.px > pxHi) pxHi = p.px;
    if (p.px < pxLo) pxLo = p.px;
    if (p.px > dataHi) dataHi = p.px;
    if (p.px < dataLo) dataLo = p.px;
  });
  const vwapLoBound = pxLo * 0.94;
  const vwapHiBound = pxHi * 1.06;
  pts.forEach(p => {
    if (p.vwap != null && isFinite(p.vwap) && p.vwap >= vwapLoBound && p.vwap <= vwapHiBound) {
      if (p.vwap > dataHi) dataHi = p.vwap;
      if (p.vwap < dataLo) dataLo = p.vwap;
    }
  });

  const isLowVol = pre < 5 || Boolean(minData.isIdx);
  const minHalfDev = pre * (isLowVol ? 0.003 : 0.005);
  const upDev = Math.max(0, dataHi - pre);
  const dnDev = Math.max(0, pre - dataLo);
  const symDev = Math.max(upDev, dnDev, minHalfDev) * 1.07;
  const mode = (STATE.chart && STATE.chart.scaleMode) || 'auto';
  const isBalanced = Math.max(upDev, dnDev) <= minHalfDev
    || (Math.min(upDev, dnDev) >= Math.max(upDev, dnDev) * 0.35);

  let hi, lo;
  if (mode === 'sym' || isBalanced) {
    hi = pre + symDev;
    lo = Math.max(0.001, pre - symDev);
  } else {
    // 单边行情智能满屏：紧贴当日实盘振幅并保留昨收参考线，避免50%空白区压缩走势
    const rawHi = Math.max(dataHi, pre);
    const rawLo = Math.min(dataLo, pre);
    const span = Math.max(rawHi - rawLo, minHalfDev * 2);
    const pad = span * 0.12;
    hi = rawHi + pad;
    lo = Math.max(0.001, rawLo - pad);
  }

  const yAt = v => topT + ((hi - v) / Math.max(1e-6, hi - lo)) * topH;
  const preY = yAt(pre);
  const midVal = (hi + lo) / 2;
  const midY = yAt(midVal);

  const pxPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(p.px).toFixed(1)}`).join(' ');
  const areaPath = `${pxPath} L${xAt(pts.length - 1).toFixed(1)},${(topT + topH).toFixed(1)} L${xAt(0).toFixed(1)},${(topT + topH).toFixed(1)} Z`;

  const vwapPts = pts.map((p, i) => (
    p.vwap != null && isFinite(p.vwap) && p.vwap >= vwapLoBound && p.vwap <= vwapHiBound
      ? `${xAt(i).toFixed(1)},${yAt(p.vwap).toFixed(1)}`
      : null
  )).filter(Boolean);
  const vwapPath = vwapPts.length > 2 ? ('M' + vwapPts.join(' L')) : '';

  const maxVol = Math.max(1, ...pts.map(p => p.dVol));
  const bw = Math.max(1.2, ((W - padL - padR) / totalSlots) * 0.72);
  let volBars = '';
  pts.forEach((p, i) => {
    const prevPx = i > 0 ? pts[i - 1].px : pre;
    const col = p.px >= prevPx ? 'var(--up)' : 'var(--down)';
    const vh = Math.max(1, (p.dVol / maxVol) * volH);
    volBars += `<rect x="${(xAt(i) - bw / 2).toFixed(1)}" y="${(volT + volH - vh).toFixed(1)}" width="${bw.toFixed(1)}" height="${vh.toFixed(1)}" fill="${col}" opacity="0.72" />`;
  });

  // 止损线仅在自然落入当前分时可视区间内时绘制，不再强行撑大纵轴
  const stopLine = (stopPrice != null && stopPrice >= lo && stopPrice <= hi)
    ? `<line x1="${padL}" y1="${yAt(stopPrice).toFixed(1)}" x2="${W - padR}" y2="${yAt(stopPrice).toFixed(1)}" stroke="var(--up)" stroke-width="1.2" stroke-dasharray="4,3" />`
      + `<text x="${W - padR - 2}" y="${(yAt(stopPrice) - 3).toFixed(1)}" text-anchor="end" font-size="9.5" font-weight="700" font-family="var(--mono)" fill="var(--up)">止损 ${Number(stopPrice).toFixed(dec)}</text>`
    : '';

  const fmtSignPct = v => {
    if (!(pre > 0)) return '0.00%';
    const r = (v / pre - 1) * 100;
    return `${r > 0.0005 ? '+' : ''}${r.toFixed(2)}%`;
  };
  const valCol = v => (v > pre + 1e-6 ? 'var(--up)' : (v < pre - 1e-6 ? 'var(--down)' : 'var(--sub)'));

  const noonIdx = pts.findIndex(p => p.tm >= '13:00');
  const noonX = xAt(noonIdx > 0 && pts.length >= 200 ? (noonIdx - 0.5) : 120.5);
  const q1Y = topT + topH * 0.25;
  const q3Y = topT + topH * 0.75;
  const showMidLbl = Math.abs(midY - preY) >= 16;
  const showPreLbl = Math.abs(preY - (topT + 8)) >= 12 && Math.abs(preY - (topT + topH)) >= 12;

  const lastPt = pts[pts.length - 1];
  const lastCol = lastPt.px >= pre ? 'var(--up)' : 'var(--down)';

  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">`
    + `<rect x="${padL}" y="${topT}" width="${W - padL - padR}" height="${topH}" fill="none" stroke="var(--border)" stroke-width="1" />`
    + `<line x1="${padL}" y1="${q1Y.toFixed(1)}" x2="${W - padR}" y2="${q1Y.toFixed(1)}" stroke="var(--border)" stroke-width="0.7" stroke-dasharray="2,3" opacity="0.75" />`
    + `<line x1="${padL}" y1="${midY.toFixed(1)}" x2="${W - padR}" y2="${midY.toFixed(1)}" stroke="var(--border)" stroke-width="0.7" stroke-dasharray="2,3" opacity="0.75" />`
    + `<line x1="${padL}" y1="${q3Y.toFixed(1)}" x2="${W - padR}" y2="${q3Y.toFixed(1)}" stroke="var(--border)" stroke-width="0.7" stroke-dasharray="2,3" opacity="0.75" />`
    + `<line x1="${padL}" y1="${preY.toFixed(1)}" x2="${W - padR}" y2="${preY.toFixed(1)}" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="4,3" />`
    + `<line x1="${noonX.toFixed(1)}" y1="${topT}" x2="${noonX.toFixed(1)}" y2="${topT + topH}" stroke="var(--border)" stroke-width="1" stroke-dasharray="3,3" />`
    + `<text x="${padL - 4}" y="${topT + 9}" text-anchor="end" font-size="9.5" font-family="var(--mono)" fill="${valCol(hi)}">${hi.toFixed(dec)}</text>`
    + `<text x="${W - padR + 4}" y="${topT + 9}" text-anchor="start" font-size="9.5" font-family="var(--mono)" fill="${valCol(hi)}">${fmtSignPct(hi)}</text>`
    + (showMidLbl
      ? `<text x="${padL - 4}" y="${(midY + 3).toFixed(1)}" text-anchor="end" font-size="9.2" font-family="var(--mono)" fill="${valCol(midVal)}" opacity="0.85">${midVal.toFixed(dec)}</text>`
        + `<text x="${W - padR + 4}" y="${(midY + 3).toFixed(1)}" text-anchor="start" font-size="9.2" font-family="var(--mono)" fill="${valCol(midVal)}" opacity="0.85">${fmtSignPct(midVal)}</text>`
      : '')
    + (showPreLbl
      ? `<text x="${padL - 4}" y="${(preY + 3).toFixed(1)}" text-anchor="end" font-size="9.5" font-weight="700" font-family="var(--mono)" fill="var(--sub)">${pre.toFixed(dec)}</text>`
        + `<text x="${W - padR + 4}" y="${(preY + 3).toFixed(1)}" text-anchor="start" font-size="9.5" font-weight="700" font-family="var(--mono)" fill="var(--sub)">0.00%</text>`
      : '')
    + `<text x="${padL - 4}" y="${topT + topH}" text-anchor="end" font-size="9.5" font-family="var(--mono)" fill="${valCol(lo)}">${lo.toFixed(dec)}</text>`
    + `<text x="${W - padR + 4}" y="${topT + topH}" text-anchor="start" font-size="9.5" font-family="var(--mono)" fill="${valCol(lo)}">${fmtSignPct(lo)}</text>`
    + `<path d="${areaPath}" fill="var(--brand)" opacity="0.11" />`
    + `<path d="${pxPath}" fill="none" stroke="var(--brand)" stroke-width="1.8" stroke-linejoin="round" />`
    + (vwapPath ? `<path d="${vwapPath}" fill="none" stroke="var(--warn)" stroke-width="1.4" opacity="0.92" />` : '')
    + stopLine
    + `<circle cx="${xAt(pts.length - 1).toFixed(1)}" cy="${yAt(lastPt.px).toFixed(1)}" r="3.2" fill="${lastCol}" />`
    + `<line x1="${padL}" y1="${volT + volH}" x2="${W - padR}" y2="${volT + volH}" stroke="var(--border)" stroke-width="1" />`
    + volBars
    + `<text x="${padL}" y="${H - 5}" text-anchor="start" font-size="9.5" fill="var(--sub)" font-family="var(--mono)">09:30</text>`
    + `<text x="${noonX.toFixed(1)}" y="${H - 5}" text-anchor="middle" font-size="9.5" fill="var(--sub)" font-family="var(--mono)">11:30/13:00</text>`
    + `<text x="${W - padR}" y="${H - 5}" text-anchor="end" font-size="9.5" fill="var(--sub)" font-family="var(--mono)">15:00</text>`
    + `</svg>`;
}

function renderKlineSVG(bars, stopPrice, buyPrice) {
  if (!bars || bars.length < 5) return '<div class="empty">暂无日K线数据</div>';
  const n = bars.length;
  const lastClose = bars[n - 1].close;
  const dec = lastClose < 5 ? 3 : 2;
  const isElder = (STATE.chart && STATE.chart.kMode) !== 'std';
  const kSub = (STATE.chart && STATE.chart.kSub) || 'vol';
  const W = 560, H = 278, padL = 52, padR = 14, topT = 16, topH = 160, volT = 192, volH = 62;
  const plotW = W - padL - padR;
  const step = plotW / n;
  const cw = Math.max(2.6, Math.min(7.5, step * 0.66));
  const xAt = i => padL + step * (i + 0.5);

  let hi = -Infinity, lo = Infinity, maxVol = 1;
  bars.forEach(b => {
    if (b.high > hi) hi = b.high;
    if (b.low < lo) lo = b.low;
    if (isElder) {
      if (b.atrUp2 && b.atrUp2 > hi) hi = b.atrUp2;
      if (b.atrLo2 && b.atrLo2 < lo) lo = b.atrLo2;
      if (b.ema26 && b.ema26 > hi) hi = b.ema26;
      if (b.ema26 && b.ema26 < lo) lo = b.ema26;
    } else {
      if (b.ma10 && b.ma10 > hi) hi = b.ma10;
      if (b.ma10 && b.ma10 < lo) lo = b.ma10;
      if (b.ma20 && b.ma20 > hi) hi = b.ma20;
      if (b.ma20 && b.ma20 < lo) lo = b.ma20;
      if (b.ma50 && b.ma50 > hi) hi = b.ma50;
      if (b.ma50 && b.ma50 < lo) lo = b.ma50;
    }
    if (b.vol > maxVol) maxVol = b.vol;
  });
  if (stopPrice != null && stopPrice > lo * 0.85 && stopPrice < hi * 1.15) {
    hi = Math.max(hi, stopPrice); lo = Math.min(lo, stopPrice);
  }
  if (buyPrice != null && buyPrice > lo * 0.85 && buyPrice < hi * 1.15) {
    hi = Math.max(hi, buyPrice); lo = Math.min(lo, buyPrice);
  }
  const pad = Math.max((hi - lo) * 0.08, hi * 0.01);
  hi += pad; lo = Math.max(0.001, lo - pad);
  const yAt = v => topT + ((hi - v) / Math.max(1e-6, hi - lo)) * topH;

  const impColor = imp => imp === 'GREEN' ? '#10b981' : (imp === 'RED' ? '#e11d48' : '#3b82f6');
  const impName = imp => imp === 'GREEN' ? '绿灯(多头惯性)' : (imp === 'RED' ? '红灯(空头禁买)' : '蓝灯(转折解禁)');

  let candles = '', volBars = '';
  bars.forEach((b, i) => {
    const cx = xAt(i);
    const isUp = b.close >= b.open;
    const col = isElder ? impColor(b.impulse) : (isUp ? 'var(--up)' : 'var(--down)');
    const yH = yAt(b.high), yL = yAt(b.low);
    const yO = yAt(b.open), yC = yAt(b.close);
    const bodyY = Math.min(yO, yC);
    const bodyH = Math.max(1.3, Math.abs(yC - yO));
    const tipExtra = isElder
      ? ` | 动力:${impName(b.impulse)}${b.ema13 ? ' | EMA13:' + b.ema13.toFixed(dec) : ''}${b.atr14 ? ' | ATR位置:' + ((b.close - b.ema26) / b.atr14).toFixed(1) + 'ATR' : ''}`
      : '';
    // 埃尔德模式下：空心蜡烛=当日收阳(收盘>=开盘)，实心蜡烛=当日收阴，既看清动力三色又保留阴阳线细节
    const rectStyle = (isElder && isUp && bodyH >= 2.2)
      ? `fill="var(--surface)" stroke="${col}" stroke-width="1.35"`
      : `fill="${col}"`;
    candles += `<line x1="${cx.toFixed(1)}" y1="${yH.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${yL.toFixed(1)}" stroke="${col}" stroke-width="1.05" />`
      + `<rect x="${(cx - cw / 2).toFixed(1)}" y="${bodyY.toFixed(1)}" width="${cw.toFixed(1)}" height="${bodyH.toFixed(1)}" ${rectStyle} rx="0.6"><title>${b.date} 开:${b.open} 收:${b.close} 高:${b.high} 低:${b.low}${tipExtra}</title></rect>`;
    if (kSub === 'vol') {
      const vCol = isUp ? 'var(--up)' : 'var(--down)';
      const vh = Math.max(1, (b.vol / maxVol) * volH);
      volBars += `<rect x="${(cx - cw / 2).toFixed(1)}" y="${(volT + volH - vh).toFixed(1)}" width="${cw.toFixed(1)}" height="${vh.toFixed(1)}" fill="${vCol}" opacity="0.68" />`;
    }
  });

  const buildPath = key => {
    let d = '';
    bars.forEach((b, i) => {
      if (b[key] != null && isFinite(b[key])) d += `${d ? 'L' : 'M'}${xAt(i).toFixed(1)},${yAt(b[key]).toFixed(1)} `;
    });
    return d;
  };

  let overlaySvg = '';
  if (isElder) {
    // 绘制 EMA13 ~ EMA26 价值区半透明色带 + ±2 ATR 波动通道轨线
    const topPts = [], botPts = [];
    bars.forEach((b, i) => {
      if (b.ema13 != null && b.ema26 != null) {
        topPts.push(`${xAt(i).toFixed(1)},${yAt(b.ema13).toFixed(1)}`);
        botPts.unshift(`${xAt(i).toFixed(1)},${yAt(b.ema26).toFixed(1)}`);
      }
    });
    const vzPoly = topPts.length > 2 ? `<polygon points="${topPts.concat(botPts).join(' ')}" fill="var(--brand)" opacity="0.11" />` : '';
    const pE13 = buildPath('ema13');
    const pE26 = buildPath('ema26');
    const pUp2 = buildPath('atrUp2');
    const pLo2 = buildPath('atrLo2');
    overlaySvg = vzPoly
      + (pUp2 ? `<path d="${pUp2}" fill="none" stroke="var(--up)" stroke-width="1.05" stroke-dasharray="3,3" opacity="0.78" />` : '')
      + (pLo2 ? `<path d="${pLo2}" fill="none" stroke="var(--teal)" stroke-width="1.05" stroke-dasharray="3,3" opacity="0.78" />` : '')
      + (pE13 ? `<path d="${pE13}" fill="none" stroke="var(--brand)" stroke-width="1.45" />` : '')
      + (pE26 ? `<path d="${pE26}" fill="none" stroke="var(--purple)" stroke-width="1.35" />` : '');
  } else {
    const p10 = buildPath('ma10');
    const p20 = buildPath('ma20');
    const p50 = buildPath('ma50');
    overlaySvg = (p10 ? `<path d="${p10}" fill="none" stroke="var(--warn)" stroke-width="1.25" />` : '')
      + (p20 ? `<path d="${p20}" fill="none" stroke="var(--brand)" stroke-width="1.4" />` : '')
      + (p50 ? `<path d="${p50}" fill="none" stroke="var(--purple)" stroke-width="1.35" />` : '');
  }

  // 副图：成交量 / MACD 柱状图 / 13日强力指数 (Force Index)
  let subPanelSvg = `<line x1="${padL}" y1="${volT + volH}" x2="${W - padR}" y2="${volT + volH}" stroke="var(--border)" stroke-width="1" />`;
  if (kSub === 'macd') {
    const mVals = bars.flatMap(b => [b.macdHist || 0, b.macdDif || 0, b.macdDea || 0]);
    const maxAbsM = Math.max(1e-4, ...mVals.map(v => Math.abs(v))) * 1.12;
    const zeroY = volT + volH / 2;
    const yM = v => zeroY - (v / maxAbsM) * (volH / 2 - 2);
    let mBars = `<line x1="${padL}" y1="${zeroY.toFixed(1)}" x2="${W - padR}" y2="${zeroY.toFixed(1)}" stroke="var(--border-strong)" stroke-width="0.9" stroke-dasharray="2,2" />`;
    let difP = '', deaP = '';
    bars.forEach((b, i) => {
      const h = Number(b.macdHist || 0);
      const prevH = i > 0 ? Number(bars[i - 1].macdHist || 0) : h;
      const col = h >= 0 ? 'var(--up)' : 'var(--down)';
      const expanding = Math.abs(h) >= Math.abs(prevH);
      const bh = Math.max(1, Math.abs(yM(h) - zeroY));
      const by = h >= 0 ? zeroY - bh : zeroY;
      mBars += `<rect x="${(xAt(i) - cw / 2).toFixed(1)}" y="${by.toFixed(1)}" width="${cw.toFixed(1)}" height="${bh.toFixed(1)}" fill="${col}" opacity="${expanding ? '0.9' : '0.46'}"><title>${b.date} MACD柱:${h.toFixed(3)}</title></rect>`;
      if (b.macdDif != null) difP += `${difP ? 'L' : 'M'}${xAt(i).toFixed(1)},${yM(b.macdDif).toFixed(1)} `;
      if (b.macdDea != null) deaP += `${deaP ? 'L' : 'M'}${xAt(i).toFixed(1)},${yM(b.macdDea).toFixed(1)} `;
    });
    subPanelSvg += mBars
      + (difP ? `<path d="${difP}" fill="none" stroke="var(--brand)" stroke-width="1.15" />` : '')
      + (deaP ? `<path d="${deaP}" fill="none" stroke="var(--warn)" stroke-width="1.1" />` : '')
      + `<text x="${padL + 3}" y="${volT + 9}" font-size="8.8" fill="var(--sub)" font-family="var(--mono)">MACD(12,26,9) 深色=发散 浅色=收敛勾头</text>`;
  } else if (kSub === 'fi13') {
    const fVals = bars.map(b => Number(b.fi13 || 0));
    const maxAbsF = Math.max(1e-4, ...fVals.map(v => Math.abs(v))) * 1.12;
    const zeroY = volT + volH / 2;
    const yF = v => zeroY - (v / maxAbsF) * (volH / 2 - 3);
    const fPath = fVals.map((v, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yF(v).toFixed(1)}`).join(' ');
    const fArea = `${fPath} L${xAt(n - 1).toFixed(1)},${zeroY.toFixed(1)} L${xAt(0).toFixed(1)},${zeroY.toFixed(1)} Z`;
    const lastFi = fVals[n - 1];
    subPanelSvg += `<line x1="${padL}" y1="${zeroY.toFixed(1)}" x2="${W - padR}" y2="${zeroY.toFixed(1)}" stroke="var(--border-strong)" stroke-width="0.9" stroke-dasharray="3,2" />`
      + `<path d="${fArea}" fill="${lastFi >= 0 ? 'var(--up)' : 'var(--down)'}" opacity="0.14" />`
      + `<path d="${fPath}" fill="none" stroke="${lastFi >= 0 ? 'var(--up)' : 'var(--teal)'}" stroke-width="1.5" stroke-linejoin="round" />`
      + `<text x="${padL + 3}" y="${volT + 9}" font-size="8.8" fill="var(--sub)" font-family="var(--mono)">13日强力指数 (零轴上=买方心脏供血，新高背离预警假突破)</text>`;
  } else {
    subPanelSvg += volBars;
  }

  const refLines = [];
  if (stopPrice != null && stopPrice >= lo && stopPrice <= hi) {
    const ys = yAt(stopPrice).toFixed(1);
    refLines.push(`<line x1="${padL}" y1="${ys}" x2="${W - padR}" y2="${ys}" stroke="var(--up)" stroke-width="1.2" stroke-dasharray="4,3" />`
      + `<text x="${W - padR - 2}" y="${(Number(ys) - 3).toFixed(1)}" text-anchor="end" font-size="9.5" font-weight="700" font-family="var(--mono)" fill="var(--up)">止损 ${Number(stopPrice).toFixed(dec)}</text>`);
  }
  if (buyPrice != null && buyPrice >= lo && buyPrice <= hi) {
    const yb = yAt(buyPrice).toFixed(1);
    refLines.push(`<line x1="${padL}" y1="${yb}" x2="${W - padR}" y2="${yb}" stroke="var(--teal)" stroke-width="1.2" stroke-dasharray="4,3" />`
      + `<text x="${W - padR - 2}" y="${(Number(yb) - 3).toFixed(1)}" text-anchor="end" font-size="9.5" font-weight="700" font-family="var(--mono)" fill="var(--teal)">目标低吸 ${Number(buyPrice).toFixed(dec)}</text>`);
  }

  const mid = (hi + lo) / 2;
  const tickIdxs = Array.from(new Set([0, Math.floor(n / 2), n - 1]));
  const xTicks = tickIdxs.map(i =>
    `<text x="${xAt(i).toFixed(1)}" y="${H - 5}" text-anchor="${i === 0 ? 'start' : (i === n - 1 ? 'end' : 'middle')}" font-size="9.5" fill="var(--sub)" font-family="var(--mono)">${bars[i].date.slice(5)}</text>`
  ).join('');

  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">`
    + `<rect x="${padL}" y="${topT}" width="${plotW}" height="${topH}" fill="none" stroke="var(--border)" stroke-width="1" />`
    + `<line x1="${padL}" y1="${yAt(mid).toFixed(1)}" x2="${W - padR}" y2="${yAt(mid).toFixed(1)}" stroke="var(--border)" stroke-width="0.8" stroke-dasharray="3,3" />`
    + `<text x="${padL - 4}" y="${topT + 9}" text-anchor="end" font-size="9.5" font-family="var(--mono)" fill="var(--sub)">${hi.toFixed(dec)}</text>`
    + `<text x="${padL - 4}" y="${yAt(mid).toFixed(1)}" text-anchor="end" font-size="9.5" font-family="var(--mono)" fill="var(--sub)">${mid.toFixed(dec)}</text>`
    + `<text x="${padL - 4}" y="${topT + topH}" text-anchor="end" font-size="9.5" font-family="var(--mono)" fill="var(--sub)">${lo.toFixed(dec)}</text>`
    + overlaySvg
    + candles
    + refLines.join('')
    + subPanelSvg
    + xTicks
    + `</svg>`;
}

function renderChartDrawer() {
  const bd = $('chartBackdrop'), dr = $('chartDrawer');
  if (!bd || !dr) return;
  const cs = STATE.chart;
  if (!cs.open) {
    bd.classList.add('hidden');
    dr.classList.add('hidden');
    return;
  }
  bd.classList.remove('hidden');
  dr.classList.remove('hidden');

  const md = cs.minData;
  const kd = cs.klineData;
  const lq = STATE.liveQuotes[cs.code6];
  const dispName = cs.name || (md && md.name) || (lq && lq.name) || cs.code6;
  const lastPx = (md && md.lastPx) || (lq && lq.price) || (kd && kd.length ? kd[kd.length - 1].close : null);
  const pct = (md && md.pct != null) ? md.pct : (lq ? lq.pct : null);
  const dec = (lastPx != null && lastPx < 5) ? 3 : 2;
  const lastBar = (kd && kd.length) ? kd[kd.length - 1] : null;
  const watched = isWatched(cs.code6);

  const lastVwap = (md && md.pts && md.pts.length)
    ? ([...md.pts].reverse().find(p => p.vwap != null && isFinite(p.vwap)) || {}).vwap
    : null;
  const scaleMode = cs.scaleMode || 'auto';
  const kMode = cs.kMode || 'elder';
  const kSub = cs.kSub || 'vol';
  const atrPosNow = (lastBar && lastBar.ema26 && lastBar.atr14 > 0)
    ? ((lastBar.close - lastBar.ema26) / lastBar.atr14).toFixed(1)
    : null;
  const legendHtml = cs.tab === 'min'
    ? `<div class="chart-legend-items">`
        + `<span><b style="color:var(--brand);">━</b> 分时价</span>`
        + (lastVwap != null ? `<span><b style="color:var(--warn);">━</b> 均价 ${Number(lastVwap).toFixed(dec)}</span>` : '')
        + `<span><b style="color:var(--muted);">┅</b> 昨收 ${md && md.preClose ? Number(md.preClose).toFixed(dec) : '—'}</span>`
      + `</div>`
      + `<div class="chart-scale-seg" title="切换分时纵轴缩放比例">`
        + `<button class="chart-scale-btn ${scaleMode === 'auto' ? 'active' : ''}" onclick="switchChartScale('auto')">智能满屏</button>`
        + `<button class="chart-scale-btn ${scaleMode === 'sym' ? 'active' : ''}" onclick="switchChartScale('sym')">昨收对称</button>`
      + `</div>`
    : (kMode === 'elder'
      ? `<div class="chart-legend-items" style="font-size:10.8px;">`
          + `<span>🚦<b style="color:#10b981;">绿多</b>/<b style="color:#3b82f6;">蓝转</b>/<b style="color:#e11d48;">红禁</b></span>`
          + `<span><b style="color:var(--brand);">━</b>EMA13~26价值区</span>`
          + `<span><b style="color:var(--up);">┅</b>±2ATR轨${atrPosNow != null ? `(${Number(atrPosNow) >= 0 ? '+' : ''}${atrPosNow})` : ''}</span>`
        + `</div>`
      : `<div class="chart-legend-items">`
          + `<span><b style="color:var(--warn);">━</b> MA10 ${lastBar && lastBar.ma10 ? lastBar.ma10.toFixed(dec) : '—'}</span>`
          + `<span><b style="color:var(--brand);">━</b> MA20 ${lastBar && lastBar.ma20 ? lastBar.ma20.toFixed(dec) : '—'}</span>`
          + `<span><b style="color:var(--purple);">━</b> MA50 ${lastBar && lastBar.ma50 ? lastBar.ma50.toFixed(dec) : '—'}</span>`
        + `</div>`)
      + `<div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">`
      + `<div class="chart-scale-seg" title="切换埃尔德动力通道视图或标准均线视图">`
        + `<button class="chart-scale-btn ${kMode === 'elder' ? 'active' : ''}" onclick="switchChartKMode('elder')">🎨埃尔德</button>`
        + `<button class="chart-scale-btn ${kMode === 'std' ? 'active' : ''}" onclick="switchChartKMode('std')">标准均线</button>`
      + `</div>`
      + `<div class="chart-scale-seg" title="切换副图指标">`
        + `<button class="chart-scale-btn ${kSub === 'vol' ? 'active' : ''}" onclick="switchChartKSub('vol')">量能</button>`
        + `<button class="chart-scale-btn ${kSub === 'macd' ? 'active' : ''}" onclick="switchChartKSub('macd')">MACD柱</button>`
        + `<button class="chart-scale-btn ${kSub === 'fi13' ? 'active' : ''}" onclick="switchChartKSub('fi13')">强力指数</button>`
      + `</div></div>`;

  const svgHtml = cs.loading
    ? '<div class="empty">正在拉取实时分时与60日K线…</div>'
    : (cs.tab === 'min' ? renderMinuteSVG(md, cs.stopPrice) : renderKlineSVG(kd, cs.stopPrice, cs.targetBuy));

  const m = (cs.code6.startsWith('6') || cs.code6.startsWith('5') || cs.code6.startsWith('90')) ? '1' : '0';
  const sc = ((cs.code6.startsWith('4') || cs.code6.startsWith('8') || cs.code6.startsWith('92')) ? 'BJ' : ((cs.code6.startsWith('6') || cs.code6.startsWith('5')) ? 'SH' : 'SZ')) + cs.code6;

  dr.innerHTML = `<div class="rt-hd">`
    + `<div style="min-width:0;">`
    + `<div style="font-size:17px;font-weight:800;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">`
    + `<span>${esc(dispName)}</span><span class="mono sub" style="font-size:13px;">${esc(cs.code6)}</span>`
    + (lastPx != null ? `<span class="mono ${pCls(pct)}" style="font-size:16px;">¥${Number(lastPx).toFixed(dec)} (${fPct(pct)})</span>` : '')
    + `</div>`
    + `<div class="sub" style="font-size:11.2px;margin-top:3px;">${md && md.date ? '行情日 ' + fDate(md.date) : '腾讯实时行情直连'}${cs.stopPrice != null ? ` · 参考止损 <b class="up">¥${Number(cs.stopPrice).toFixed(dec)}</b>` : ''}</div>`
    + `</div>`
    + `<button class="rt-close" onclick="closeChartDrawer()" title="关闭">✕</button>`
    + `</div>`
    + `<div class="chart-tabs">`
    + `<button class="chart-tab ${cs.tab === 'min' ? 'active' : ''}" onclick="switchChartTab('min')">📈 盘中分时 (VWAP)</button>`
    + `<button class="chart-tab ${cs.tab === 'kline' ? 'active' : ''}" onclick="switchChartTab('kline')">🕯️ 近60日K线 (${kMode === 'elder' ? '埃尔德动力+ATR轨' : 'MA10/20/50'})</button>`
    + `</div>`
    + `<div class="chart-legend">${legendHtml}</div>`
    + `<div class="chart-svg-box">${svgHtml}</div>`
    + `<div class="chart-kpis">`
    + `<div class="stat-pill"><span>最高 / 最低</span><b class="mono">${md && md.high ? md.high.toFixed(dec) : '—'} / ${md && md.low ? md.low.toFixed(dec) : '—'}</b></div>`
    + `<div class="stat-pill"><span>成交额</span><b class="mono">${md && md.amount_yi != null ? md.amount_yi.toFixed(2) + '亿' : '—'}</b></div>`
    + `<div class="stat-pill"><span>换手率</span><b class="mono">${md && md.turn != null ? md.turn.toFixed(2) + '%' : '—'}</b></div>`
    + `<div class="stat-pill"><span>20日均线</span><b class="mono">${lastBar && lastBar.ma20 ? lastBar.ma20.toFixed(dec) : '—'}</b></div>`
    + `</div>`
    + `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-top:6px;">`
    + `<div style="display:flex;gap:6px;flex-wrap:wrap;">`
    + `<button class="mini-action-btn" onclick="openChartDrawer('${_jsArg(cs.code6)}','${_jsArg(dispName)}','${_jsArg(cs.tsCode)}',${cs.stopPrice != null ? Number(cs.stopPrice) : 'null'},true)">⟳ 刷新图表</button>`
    + `<button class="star-btn ${watched ? 'active' : ''}" style="padding:4px 10px;" onclick="toggleWatchQuick('${_jsArg(cs.code6)}','${_jsArg(dispName)}');renderChartDrawer()">${watched ? '★ 已在观察池' : '☆ 加入观察池'}</button>`
    + `</div>`
    + `<span class="qlinks">`
    + `<a href="https://quote.eastmoney.com/unify/r/${m}.${cs.code6}" target="_blank">东财 ↗</a>`
    + `<a href="https://stockpage.10jqka.com.cn/${cs.code6}/" target="_blank">同花顺 ↗</a>`
    + `<a href="https://xueqiu.com/S/${sc}" target="_blank">雪球 ↗</a>`
    + `</span></div>`;
}

async function openChartDrawer(code6, name, tsCode, stopPrice, forceRefresh) {
  const c6 = String(code6 || '').padStart(6, '0');
  if (!/^\d{6}$/.test(c6)) return;
  const wItem = (STATE.watchlist || []).find(w => w.code6 === c6);
  const effectiveStop = (stopPrice != null && !isNaN(stopPrice))
    ? Number(stopPrice)
    : (wItem && wItem.stopPrice != null ? Number(wItem.stopPrice) : null);

  STATE.chart.open = true;
  STATE.chart.code6 = c6;
  STATE.chart.name = name || (STATE.staticStockMeta[c6] && STATE.staticStockMeta[c6].name) || (wItem && wItem.name) || '';
  STATE.chart.tsCode = tsCode || '';
  STATE.chart.stopPrice = effectiveStop;
  STATE.chart.targetBuy = wItem && wItem.buyPrice != null ? Number(wItem.buyPrice) : null;
  STATE.chart.loading = true;
  if (forceRefresh) {
    Object.keys(STATE.chart.cache).forEach(k => { if (k.endsWith(c6)) delete STATE.chart.cache[k]; });
  }
  renderChartDrawer();

  try {
    const res = await fetchStockChartData(c6, tsCode);
    if (STATE.chart.open && STATE.chart.code6 === c6) {
      STATE.chart.minData = res.minData;
      STATE.chart.klineData = res.klineData;
      STATE.chart.loading = false;
      renderChartDrawer();
    }
  } catch (e) {
    if (STATE.chart.open && STATE.chart.code6 === c6) {
      STATE.chart.loading = false;
      renderChartDrawer();
      toast('行情图拉取失败：' + (e.message || '网络波动'));
    }
  }
}

function switchChartTab(tab) {
  STATE.chart.tab = tab === 'kline' ? 'kline' : 'min';
  renderChartDrawer();
}

function closeChartDrawer() {
  STATE.chart.open = false;
  renderChartDrawer();
}

/* ================= 3. P1 盘中观察自选盯盘池 (localStorage 零后端持久化) ================= */
function initWatchlist() {
  try {
    const raw = safeGet(WATCH_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    STATE.watchlist = Array.isArray(arr) ? arr.filter(x => x && /^\d{6}$/.test(String(x.code6))) : [];
  } catch (_) {
    STATE.watchlist = [];
  }
  const savedScale = safeGet(CHART_SCALE_KEY);
  if (savedScale === 'sym' || savedScale === 'auto') {
    STATE.chart.scaleMode = savedScale;
  }
  if (typeof CHART_KMODE_KEY !== 'undefined') {
    const savedKMode = safeGet(CHART_KMODE_KEY);
    if (savedKMode === 'std' || savedKMode === 'elder') {
      STATE.chart.kMode = savedKMode;
    }
  }
}

function _saveWatchlist() {
  safeSet(WATCH_KEY, JSON.stringify(STATE.watchlist || []));
}

function isWatched(code6) {
  const c6 = String(code6 || '').padStart(6, '0');
  return (STATE.watchlist || []).some(w => w.code6 === c6);
}

function toggleWatchQuick(code6, name) {
  const c6 = String(code6 || '').padStart(6, '0');
  if (!/^\d{6}$/.test(c6)) return;
  const idx = (STATE.watchlist || []).findIndex(w => w.code6 === c6);
  if (idx >= 0) {
    const removed = STATE.watchlist.splice(idx, 1)[0];
    _saveWatchlist();
    toast(`已移出观察池：${removed.name || c6}`);
  } else {
    const meta = STATE.staticStockMeta[c6] || {};
    STATE.watchlist.unshift({
      code6: c6,
      name: name || meta.name || c6,
      buyPrice: null,
      stopPrice: null,
      note: '',
      addedAt: getCNNow().ymd
    });
    _saveWatchlist();
    toast(`⭐ 已加入观察自选池：${name || c6}（可在「实盘持仓」设目标价）`);
    refreshAllLive({ silent: true, includeNt: false, force: true });
  }
  evaluateLiveAlerts();
  if (typeof renderLiveTargets === 'function') renderLiveTargets();
}

function addWatchlistFromForm() {
  const codeEl = $('watchCodeInp');
  const nameEl = $('watchNameInp');
  const buyEl = $('watchBuyInp');
  const stopEl = $('watchStopInp');
  if (!codeEl) return;
  const rawCode = codeEl.value.trim().replace(/\D/g, '');
  if (rawCode.length !== 6) {
    toast('请输入 6 位股票或 ETF 代码（如 600428）');
    return;
  }
  const meta = STATE.staticStockMeta[rawCode] || {};
  const lq = STATE.liveQuotes[rawCode];
  const nm = (nameEl && nameEl.value.trim()) || (lq && lq.name) || meta.name || rawCode;
  const buyP = buyEl && buyEl.value.trim() ? Number(buyEl.value.trim()) : null;
  const stopP = stopEl && stopEl.value.trim() ? Number(stopEl.value.trim()) : null;

  const existing = (STATE.watchlist || []).find(w => w.code6 === rawCode);
  if (existing) {
    if (nm && nm !== rawCode) existing.name = nm;
    existing.buyPrice = (buyP != null && !isNaN(buyP) && buyP > 0) ? buyP : null;
    existing.stopPrice = (stopP != null && !isNaN(stopP) && stopP > 0) ? stopP : null;
  } else {
    STATE.watchlist.unshift({
      code6: rawCode,
      name: nm,
      buyPrice: (buyP != null && !isNaN(buyP) && buyP > 0) ? buyP : null,
      stopPrice: (stopP != null && !isNaN(stopP) && stopP > 0) ? stopP : null,
      note: '',
      addedAt: getCNNow().ymd
    });
  }
  _saveWatchlist();
  codeEl.value = '';
  if (nameEl) nameEl.value = '';
  if (buyEl) buyEl.value = '';
  if (stopEl) stopEl.value = '';
  toast(`⭐ 已保存观察标的：${nm} (${rawCode})`);
  renderWatchlistCard();
  refreshAllLive({ silent: true, includeNt: false, force: true });
}

function removeWatchItem(code6) {
  STATE.watchlist = (STATE.watchlist || []).filter(w => w.code6 !== code6);
  _saveWatchlist();
  evaluateLiveAlerts();
  renderWatchlistCard();
  if (typeof renderLiveTargets === 'function') renderLiveTargets();
}

function editWatchTargets(code6) {
  const item = (STATE.watchlist || []).find(w => w.code6 === code6);
  if (!item) return;
  if ($('watchCodeInp')) $('watchCodeInp').value = item.code6;
  if ($('watchNameInp')) $('watchNameInp').value = item.name || '';
  if ($('watchBuyInp')) $('watchBuyInp').value = item.buyPrice != null ? item.buyPrice : '';
  if ($('watchStopInp')) $('watchStopInp').value = item.stopPrice != null ? item.stopPrice : '';
  toast(`已载入 ${item.name || item.code6} 到上方输入框，修改后点「保存」即可更新`);
}

function renderWatchlistCard() {
  const el = $('watchlistCardBox');
  if (!el) return;
  const list = STATE.watchlist || [];
  const itemsHtml = list.length ? list.map(w => {
    const lq = STATE.liveQuotes[w.code6];
    const dispName = (w.name && w.name !== w.code6) ? w.name : ((lq && lq.name) || w.code6);
    if (lq && lq.name && w.name === w.code6) { w.name = lq.name; _saveWatchlist(); }
    const px = lq ? lq.price : null;
    const pct = lq ? lq.pct : null;
    const dec = (px != null && px < 5) ? 3 : 2;

    const hitStop = px != null && w.stopPrice != null && px <= Number(w.stopPrice);
    const hitBuy = !hitStop && px != null && w.buyPrice != null && px <= Number(w.buyPrice);
    const cls = hitStop ? 'hit-stop' : (hitBuy ? 'hit-buy' : '');

    let targetTxt = '';
    if (w.buyPrice != null) {
      const distBuy = px != null ? ((px / Number(w.buyPrice) - 1) * 100) : null;
      targetTxt += `低吸 <b>¥${w.buyPrice}</b>` + (distBuy != null ? ` (<b class="${pCls(distBuy)}">${distBuy >= 0 ? '+' : ''}${distBuy.toFixed(1)}%</b>)` : '');
    }
    if (w.stopPrice != null) {
      const distStop = px != null ? ((px / Number(w.stopPrice) - 1) * 100) : null;
      targetTxt += (targetTxt ? ' · ' : '') + `止损 <b>¥${w.stopPrice}</b>` + (distStop != null ? ` (<b class="${pCls(distStop)}">${distStop >= 0 ? '+' : ''}${distStop.toFixed(1)}%</b>)` : '');
    }
    const statusBadge = hitStop
      ? '<span class="badge b-red-solid">🛑破止损</span>'
      : (hitBuy ? '<span class="badge b-green">🎯到低吸区</span>' : '');

    return `<div class="watch-item ${cls}">`
      + `<div class="hold-top">`
      + `<div class="clickable-title" onclick="openChartDrawer('${_jsArg(w.code6)}','${_jsArg(dispName)}','',${w.stopPrice != null ? Number(w.stopPrice) : 'null'})">`
      + `<b>${esc(dispName)}</b> <span class="sub mono">${esc(w.code6)}</span> ${statusBadge}</div>`
      + `<div class="mono ${pCls(pct)}" style="font-weight:800;flex-shrink:0;">${px != null ? `¥${px.toFixed(dec)} (${fPct(pct)})` : '等待刷新…'}</div>`
      + `</div>`
      + `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-top:5px;font-size:11px;">`
      + `<span class="sub mono">${targetTxt || '未设目标/止损价（点“编辑”设定）'}</span>`
      + `<span style="display:inline-flex;gap:4px;flex-shrink:0;">`
      + `<button class="chart-btn" onclick="openChartDrawer('${_jsArg(w.code6)}','${_jsArg(dispName)}','',${w.stopPrice != null ? Number(w.stopPrice) : 'null'})">📈图</button>`
      + `<button class="chart-btn" onclick="editWatchTargets('${_jsArg(w.code6)}')">编辑</button>`
      + `<button class="chart-btn" onclick="removeWatchItem('${_jsArg(w.code6)}')">✕</button>`
      + `</span></div>`
      + `</div>`;
  }).join('') : `<div class="sub" style="font-size:12px;padding:4px 0;">暂无自选观察标的。在上方输入 6 位代码添加，或在任意股票/ETF 卡片右下角点击 <b>☆</b> 一键收藏，盘中每 15 秒自动比对目标低吸价与止损位。</div>`;

  el.innerHTML = `<div class="watch-card">`
    + `<div class="card-hd" style="margin-bottom:4px;flex-wrap:wrap;">`
    + `<div class="card-title">🎯 盘中观察自选盯盘池 <span class="badge b-brand">${list.length} 只</span></div>`
    + `<span class="card-meta">纯本地存储 · 到价自动顶部预警</span>`
    + `</div>`
    + `<div class="watch-form">`
    + `<input class="watch-inp" id="watchCodeInp" maxlength="6" placeholder="6位代码(如600428)" onkeydown="if(event.key==='Enter')addWatchlistFromForm()" />`
    + `<input class="watch-inp" id="watchNameInp" placeholder="名称(可留空自动补)" onkeydown="if(event.key==='Enter')addWatchlistFromForm()" />`
    + `<input class="watch-inp" id="watchBuyInp" type="number" step="0.001" placeholder="目标低吸价" onkeydown="if(event.key==='Enter')addWatchlistFromForm()" />`
    + `<input class="watch-inp" id="watchStopInp" type="number" step="0.001" placeholder="止损警报价" onkeydown="if(event.key==='Enter')addWatchlistFromForm()" />`
    + `<button class="mini-action-btn" style="height:34px;padding:0 12px;" onclick="addWatchlistFromForm()">+ 保存盯盘</button>`
    + `</div>`
    + `<div class="watch-grid">${itemsHtml}</div>`
    + `</div>`;
}

/* ================= 4. P2 多维一键排序辅助 ================= */
function setAmtSort(key) {
  STATE.amtSort = key || 'amount';
  if ($('amtSortRow')) {
    $('amtSortRow').querySelectorAll('[data-asort]').forEach(b => b.classList.toggle('active', b.dataset.asort === STATE.amtSort));
  }
  if (typeof renderAmount === 'function') renderAmount();
}

function sortAmountRows(rows) {
  const arr = (rows || []).slice();
  if (STATE.amtSort === 'pct') arr.sort((a, b) => Number(b.pct ?? -999) - Number(a.pct ?? -999));
  else if (STATE.amtSort === 'turn') arr.sort((a, b) => Number(b.turnover_rate ?? -1) - Number(a.turnover_rate ?? -1));
  else if (STATE.amtSort === 'rps') arr.sort((a, b) => Number(b.rps50 ?? -1) - Number(a.rps50 ?? -1));
  else arr.sort((a, b) => Number(b.amount_yi ?? 0) - Number(a.amount_yi ?? 0));
  return arr;
}

function setEtfSort(key) {
  STATE.etfSort = key || 'score';
  if ($('etfSortRow')) {
    $('etfSortRow').querySelectorAll('[data-esort]').forEach(b => b.classList.toggle('active', b.dataset.esort === STATE.etfSort));
  }
  if (typeof renderSectorEtfRadar === 'function') renderSectorEtfRadar();
}

function sortEtfRows(rows) {
  const arr = (rows || []).slice();
  if (STATE.etfSort === 'pct') arr.sort((a, b) => Number(b.pct ?? -999) - Number(a.pct ?? -999));
  else if (STATE.etfSort === 'ret20') arr.sort((a, b) => Number(b.ret20_pct ?? -999) - Number(a.ret20_pct ?? -999));
  else if (STATE.etfSort === 'rps50') arr.sort((a, b) => Number(b.rps50 ?? -1) - Number(a.rps50 ?? -1));
  else if (STATE.etfSort === 'net5d') arr.sort((a, b) => Number(b.net_5d ?? -9999) - Number(a.net_5d ?? -9999));
  else if (STATE.etfSort === 'ext20') arr.sort((a, b) => Math.abs(Number(a.ext_ma20_pct ?? 999)) - Math.abs(Number(b.ext_ma20_pct ?? 999)));
  else arr.sort((a, b) => Number(b.score ?? 0) - Number(a.score ?? 0));
  return arr;
}
