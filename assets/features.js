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
      + `<div style="min-width:0;"><b>${esc(a.title)}</b> <span class="sub mono" style="font-size:0.78125rem;">${esc(a.detail)}</span></div>`
      + `<div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">`
      + `<span style="font-size:0.78125rem;color:var(--brand);font-weight:700;">看图 ›</span>`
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

/* ================= 2. P1 原生 SVG 分时图 + 60日K线抽屉（V10 宽屏 + 实时十字准线查价） ================= */
let _ACTIVE_DRAWER_XH_CFG = null;

function _bindDrawerCrosshair(dr) {
  if (!dr || !_ACTIVE_DRAWER_XH_CFG || typeof attachSvgCrosshair !== 'function') return;
  const host = dr.querySelector('.svg-tip-host');
  if (host) attachSvgCrosshair(host, _ACTIVE_DRAWER_XH_CFG);
}

function _drawerHdrActionsHtml(showReaderFont) {
  const wideBtn = `<button class="mini-action-btn" type="button" onclick="if(typeof toggleDrawerWide==='function')toggleDrawerWide()" title="切换标准抽屉(760px)或超宽工作台(980px)">${STATE.drawerWide ? '⇥ 适中' : '⇔ 宽屏'}</button>`;
  const fontHtml = (showReaderFont && typeof buildInlineReaderFontCtrlHtml === 'function')
    ? buildInlineReaderFontCtrlHtml()
    : '';
  return `<div style="display:flex;align-items:center;gap:6px;flex-shrink:0;flex-wrap:wrap;">${fontHtml}${wideBtn}<button class="rt-close" onclick="closeChartDrawer()" title="关闭 (Esc)">✕</button></div>`;
}

function switchChartScale(mode) {
  STATE.chart.scaleMode = mode === 'sym' ? 'sym' : 'auto';
  safeSet(CHART_SCALE_KEY, STATE.chart.scaleMode);
  renderChartDrawer();
}

function switchChartKMode(mode) {
  STATE.chart.kMode = (mode === 'std' || mode === 'stage') ? mode : 'elder';
  if (typeof CHART_KMODE_KEY !== 'undefined') safeSet(CHART_KMODE_KEY, STATE.chart.kMode);
  renderChartDrawer();
}

function switchChartKFreq(freq) {
  STATE.chart.kFreq = freq === 'week' ? 'week' : 'day';
  renderChartDrawer();
}

function switchChartKSub(sub) {
  STATE.chart.kSub = (sub === 'macd' || sub === 'fi13') ? sub : 'vol';
  renderChartDrawer();
}

function switchSectorSpan(span) {
  STATE.chart.sectorSpan = Number(span) === 120 ? 120 : 60;
  STATE.chart.kFreq = 'day';
  renderChartDrawer();
}

async function openSectorChartDrawer(industry) {
  const secRows = ((STATE.data || {}).sector_rps_radar || {}).rows || [];
  const sec = secRows.find(r => r.industry === industry) || { industry };
  STATE.chart.open = true;
  STATE.chart.replay = null;
  STATE.chart.replayReveal = null;
  STATE.chart.sector = sec;
  STATE.chart.code6 = '';
  STATE.chart.name = sec.industry || industry;
  STATE.chart.tsCode = '';
  STATE.chart.tab = 'kline';
  STATE.chart.stopPrice = null;
  STATE.chart.targetBuy = null;
  STATE.chart.pivotPrice = null;
  STATE.chart.stageMeta = null;
  STATE.chart.loading = true;
  STATE.chart.klineData = null;
  STATE.chart.klineData120 = null;
  STATE.chart.weeklyData = null;
  renderChartDrawer();

  try {
    const res = await fetchSectorChartData(industry);
    if (STATE.chart.open && STATE.chart.sector && STATE.chart.sector.industry === industry) {
      STATE.chart.klineData = res.klineData;
      STATE.chart.klineData120 = res.klineData120;
      STATE.chart.weeklyData = res.weeklyData;
      STATE.chart.loading = false;
      renderChartDrawer();
    }
  } catch (e) {
    if (STATE.chart.open && STATE.chart.sector && STATE.chart.sector.industry === industry) {
      STATE.chart.loading = false;
      renderChartDrawer();
      toast('行业K线加载失败：' + (e.message || '请稍后重试'));
    }
  }
}

function openReplayDrawer(tradeId) {
  const priv = typeof getActivePrivateBundle === 'function' ? getActivePrivateBundle() : {};
  const rba = (priv.portfolio && priv.portfolio.journal_rba) || {};
  const item = (rba.replay_trades || []).find(t => String(t.trade_id) === String(tradeId));
  if (!item || !item.bars || !item.bars.length) {
    toast('未找到该笔历史交易的 K 线回放数据');
    return;
  }
  const closeD8 = String(item.close_date || '').replace(/-/g, '');
  let closeIdx = item.bars.findIndex(b => String(b.d8 || b.date.replace(/-/g, '')) >= closeD8);
  if (closeIdx < 0) closeIdx = item.bars.length - 1;
  STATE.chart.open = true;
  STATE.chart.sector = null;
  STATE.chart.code6 = item.code6;
  STATE.chart.name = item.name;
  STATE.chart.tsCode = item.ts_code;
  STATE.chart.tab = 'kline';
  STATE.chart.replay = item;
  STATE.chart.replayReveal = Math.min(item.bars.length, closeIdx + 2);
  STATE.chart.loading = false;
  renderChartDrawer();
}

function stepReplayReveal(delta) {
  const rep = STATE.chart && STATE.chart.replay;
  if (!rep || !rep.bars) return;
  const maxN = rep.bars.length;
  if (delta === 9999) STATE.chart.replayReveal = maxN;
  else STATE.chart.replayReveal = Math.max(12, Math.min(maxN, Number(STATE.chart.replayReveal || maxN) + delta));
  renderChartDrawer();
}

function exitReplayMode() {
  STATE.chart.replay = null;
  STATE.chart.replayReveal = null;
  renderChartDrawer();
}

function renderReplayKlineSVG(rep, revealN) {
  const allBars = rep.bars || [];
  const visCount = Math.max(10, Math.min(allBars.length, Number(revealN || allBars.length)));
  const bars = allBars.slice(0, visCount);
  const n = bars.length;
  const dec = bars[n - 1].close < 5 ? 3 : 2;
  const W = 560, H = 278, padL = 52, padR = 14, topT = 16, topH = 166, volT = 196, volH = 56;
  const plotW = W - padL - padR;
  const step = plotW / n;
  const cw = Math.max(2.4, Math.min(8.0, step * 0.66));
  const xAt = i => padL + step * (i + 0.5);

  const ma20 = bars.map((_, i) => {
    if (i < 19) return null;
    let s = 0;
    for (let j = i - 19; j <= i; j++) s += bars[j].close;
    return s / 20;
  });

  let hi = -Infinity, lo = Infinity, maxVol = 1;
  bars.forEach((b, i) => {
    if (b.high > hi) hi = b.high;
    if (b.low < lo) lo = b.low;
    if (ma20[i] != null) { hi = Math.max(hi, ma20[i]); lo = Math.min(lo, ma20[i]); }
    if (b.vol > maxVol) maxVol = b.vol;
  });
  const redWall = rep.red_wall_stop_px ? Number(rep.red_wall_stop_px) : null;
  if (redWall != null && redWall > lo * 0.8 && redWall < hi * 1.2) {
    hi = Math.max(hi, redWall); lo = Math.min(lo, redWall);
  }
  const pad = Math.max((hi - lo) * 0.1, hi * 0.015);
  hi += pad; lo = Math.max(0.001, lo - pad);
  const yAt = v => topT + ((hi - v) / Math.max(1e-6, hi - lo)) * topH;

  const dateToIdx = {};
  bars.forEach((b, i) => { dateToIdx[String(b.d8 || b.date.replace(/-/g, ''))] = i; });

  let candles = '', volBars = '', maPath = '';
  bars.forEach((b, i) => {
    const cx = xAt(i);
    const isUp = b.close >= b.open;
    const col = isUp ? 'var(--up)' : 'var(--down)';
    const bodyY = Math.min(yAt(b.open), yAt(b.close));
    const bodyH = Math.max(1.3, Math.abs(yAt(b.close) - yAt(b.open)));
    candles += `<line x1="${cx.toFixed(1)}" y1="${yAt(b.high).toFixed(1)}" x2="${cx.toFixed(1)}" y2="${yAt(b.low).toFixed(1)}" stroke="${col}" stroke-width="1.05" />`
      + `<rect x="${(cx - cw / 2).toFixed(1)}" y="${bodyY.toFixed(1)}" width="${cw.toFixed(1)}" height="${bodyH.toFixed(1)}" fill="${col}" rx="0.5"><title>${b.date} 开:${b.open} 收:${b.close} 高:${b.high} 低:${b.low}</title></rect>`;
    const vh = Math.max(1, (b.vol / maxVol) * volH);
    volBars += `<rect x="${(cx - cw / 2).toFixed(1)}" y="${(volT + volH - vh).toFixed(1)}" width="${cw.toFixed(1)}" height="${vh.toFixed(1)}" fill="${col}" opacity="0.62" />`;
    if (ma20[i] != null) maPath += `${maPath ? 'L' : 'M'}${cx.toFixed(1)},${yAt(ma20[i]).toFixed(1)} `;
  });

  let fillMarks = '';
  (rep.buy_fills || []).forEach(f => {
    const idx = dateToIdx[String(f.d8 || '').replace(/-/g, '')];
    if (idx == null) return;
    const cx = xAt(idx), cy = Math.min(topT + topH - 6, yAt(Number(f.px || bars[idx].low)) + 10);
    fillMarks += `<polygon points="${cx.toFixed(1)},${(cy - 7).toFixed(1)} ${(cx - 5).toFixed(1)},${(cy + 2).toFixed(1)} ${(cx + 5).toFixed(1)},${(cy + 2).toFixed(1)}" fill="#2563eb" stroke="#fff" stroke-width="0.9"><title>买入 B ${f.d8} ¥${f.px} × ${f.qty}股</title></polygon>`
      + `<text x="${cx.toFixed(1)}" y="${(cy + 11).toFixed(1)}" text-anchor="middle" font-size="8.8" font-weight="800" fill="#2563eb">B</text>`;
  });
  (rep.sell_fills || []).forEach(f => {
    const idx = dateToIdx[String(f.d8 || '').replace(/-/g, '')];
    if (idx == null) return;
    const cx = xAt(idx), cy = Math.max(topT + 8, yAt(Number(f.px || bars[idx].high)) - 10);
    fillMarks += `<polygon points="${cx.toFixed(1)},${(cy + 7).toFixed(1)} ${(cx - 5).toFixed(1)},${(cy - 2).toFixed(1)} ${(cx + 5).toFixed(1)},${(cy - 2).toFixed(1)}" fill="#e11d48" stroke="#fff" stroke-width="0.9"><title>卖出 S ${f.d8} ¥${f.px} × ${f.qty}股</title></polygon>`
      + `<text x="${cx.toFixed(1)}" y="${(cy - 4).toFixed(1)}" text-anchor="middle" font-size="8.8" font-weight="800" fill="#e11d48">S</text>`;
  });

  const redLine = (redWall != null && redWall >= lo && redWall <= hi)
    ? `<line x1="${padL}" y1="${yAt(redWall).toFixed(1)}" x2="${W - padR}" y2="${yAt(redWall).toFixed(1)}" stroke="var(--up)" stroke-width="1.25" stroke-dasharray="4,3" />`
      + `<text x="${W - padR - 2}" y="${(yAt(redWall) - 3).toFixed(1)}" text-anchor="end" font-size="9.2" font-weight="700" font-family="var(--mono)" fill="var(--up)">-8%红墙 ¥${redWall.toFixed(dec)}</text>`
    : '';

  const mid = (hi + lo) / 2;
  const tickIdxs = Array.from(new Set([0, Math.floor(n / 2), n - 1]));
  const xTicks = tickIdxs.map(i =>
    `<text x="${xAt(i).toFixed(1)}" y="${H - 5}" text-anchor="${i === 0 ? 'start' : (i === n - 1 ? 'end' : 'middle')}" font-size="9.5" fill="var(--sub)" font-family="var(--mono)">${bars[i].date.slice(2)}</text>`
  ).join('');

  _ACTIVE_DRAWER_XH_CFG = {
    W, H, padL, padR, topY: topT, botY: volT + volH, count: n, xAt, bandW: Math.max(4, cw + 2),
    markers: i => [{ y: yAt(bars[i].close), color: bars[i].close >= bars[i].open ? 'var(--up)' : 'var(--down)' }],
    renderTip: i => {
      const b = bars[i];
      const prevC = i > 0 ? bars[i - 1].close : b.open;
      const chg = prevC > 0 ? ((b.close / prevC - 1) * 100) : 0;
      const dKey = String(b.d8 || b.date.replace(/-/g, ''));
      const bFill = (rep.buy_fills || []).find(f => String(f.d8 || '').replace(/-/g, '') === dKey);
      const sFill = (rep.sell_fills || []).find(f => String(f.d8 || '').replace(/-/g, '') === dKey);
      return `<div class="tip-hd"><b>${esc(b.date)}</b><span>回放 #${i + 1}/${n}</span></div>`
        + `<div class="tip-row"><span>收盘 / 涨跌</span><b class="${chg >= 0 ? 'up' : 'down'}">¥${b.close.toFixed(dec)} (${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%)</b></div>`
        + `<div class="tip-row"><span>开 / 高 / 低</span><b>${b.open.toFixed(dec)} / ${b.high.toFixed(dec)} / ${b.low.toFixed(dec)}</b></div>`
        + (ma20[i] != null ? `<div class="tip-row"><span>MA20</span><b class="brand">¥${ma20[i].toFixed(dec)}</b></div>` : '')
        + (bFill ? `<div class="tip-note">▲ 实盘买入 ¥${bFill.px} × ${bFill.qty}股</div>` : '')
        + (sFill ? `<div class="tip-note">▼ 实盘卖出 ¥${sFill.px} × ${sFill.qty}股</div>` : '');
    }
  };

  return `<div class="svg-tip-host"><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">`
    + `<rect x="${padL}" y="${topT}" width="${plotW}" height="${topH}" fill="none" stroke="var(--border)" stroke-width="1" />`
    + `<text x="${padL - 4}" y="${topT + 9}" text-anchor="end" font-size="9.5" font-family="var(--mono)" fill="var(--sub)">${hi.toFixed(dec)}</text>`
    + `<text x="${padL - 4}" y="${yAt(mid).toFixed(1)}" text-anchor="end" font-size="9.5" font-family="var(--mono)" fill="var(--sub)">${mid.toFixed(dec)}</text>`
    + `<text x="${padL - 4}" y="${topT + topH}" text-anchor="end" font-size="9.5" font-family="var(--mono)" fill="var(--sub)">${lo.toFixed(dec)}</text>`
    + (maPath ? `<path d="${maPath}" fill="none" stroke="var(--brand)" stroke-width="1.3" opacity="0.85" />` : '')
    + candles
    + redLine
    + fillMarks
    + `<line x1="${padL}" y1="${volT + volH}" x2="${W - padR}" y2="${volT + volH}" stroke="var(--border)" stroke-width="1" />`
    + volBars
    + xTicks
    + `<g class="xh-layer" style="display:none;pointer-events:none;"></g>`
    + `<rect class="xh-overlay" x="${padL}" y="${topT}" width="${plotW}" height="${volT + volH - topT}" fill="transparent" style="cursor:crosshair;" />`
    + `</svg><div class="svg-float-tip hidden"></div></div>`;
}

function renderWeeklyStageSVG(wbars, stopPrice, pivotPrice) {
  if (!wbars || wbars.length < 8) return '<div class="empty">暂无周K线数据（请稍后刷新）</div>';
  const n = wbars.length;
  const dec = wbars[n - 1].close < 5 ? 3 : 2;
  const W = 560, H = 278, padL = 52, padR = 14, topT = 16, topH = 160, volT = 192, volH = 62;
  const plotW = W - padL - padR;
  const step = plotW / n;
  const cw = Math.max(2.6, Math.min(7.5, step * 0.66));
  const xAt = i => padL + step * (i + 0.5);

  let hi = -Infinity, lo = Infinity, maxVol = 1;
  wbars.forEach(b => {
    if (b.high > hi) hi = b.high;
    if (b.low < lo) lo = b.low;
    if (b.wma10) { hi = Math.max(hi, b.wma10); lo = Math.min(lo, b.wma10); }
    if (b.wma30) { hi = Math.max(hi, b.wma30); lo = Math.min(lo, b.wma30); }
    if (b.vol > maxVol) maxVol = b.vol;
  });
  const pad = Math.max((hi - lo) * 0.08, hi * 0.015);
  hi += pad; lo = Math.max(0.001, lo - pad);
  const yAt = v => topT + ((hi - v) / Math.max(1e-6, hi - lo)) * topH;

  let candles = '', volBars = '', p10 = '', p30 = '', pvma = '';
  wbars.forEach((b, i) => {
    const cx = xAt(i);
    const isUp = b.close >= b.open;
    const isBreakWk = b.volRatio20 != null && b.volRatio20 >= 2.8 && isUp;
    const col = isUp ? 'var(--up)' : 'var(--down)';
    const bodyY = Math.min(yAt(b.open), yAt(b.close));
    const bodyH = Math.max(1.3, Math.abs(yAt(b.close) - yAt(b.open)));
    candles += `<line x1="${cx.toFixed(1)}" y1="${yAt(b.high).toFixed(1)}" x2="${cx.toFixed(1)}" y2="${yAt(b.low).toFixed(1)}" stroke="${col}" stroke-width="1.05" />`
      + `<rect x="${(cx - cw / 2).toFixed(1)}" y="${bodyY.toFixed(1)}" width="${cw.toFixed(1)}" height="${bodyH.toFixed(1)}" fill="${col}" rx="0.5"><title>${b.date} 周收:${b.close} 量比20W:${b.volRatio20 ?? '—'}x</title></rect>`;
    const vh = Math.max(1, (b.vol / maxVol) * volH);
    volBars += `<rect x="${(cx - cw / 2).toFixed(1)}" y="${(volT + volH - vh).toFixed(1)}" width="${cw.toFixed(1)}" height="${vh.toFixed(1)}" fill="${isBreakWk ? '#f59e0b' : col}" opacity="${isBreakWk ? '0.95' : '0.65'}" />`;
    if (b.wma10) p10 += `${p10 ? 'L' : 'M'}${cx.toFixed(1)},${yAt(b.wma10).toFixed(1)} `;
    if (b.wma30) p30 += `${p30 ? 'L' : 'M'}${cx.toFixed(1)},${yAt(b.wma30).toFixed(1)} `;
    if (b.wvma20) pvma += `${pvma ? 'L' : 'M'}${cx.toFixed(1)},${(volT + volH - Math.min(volH, (b.wvma20 / maxVol) * volH)).toFixed(1)} `;
  });

  const refLines = [];
  if (pivotPrice != null && pivotPrice >= lo && pivotPrice <= hi) {
    const yp = yAt(pivotPrice).toFixed(1);
    refLines.push(`<line x1="${padL}" y1="${yp}" x2="${W - padR}" y2="${yp}" stroke="var(--brand)" stroke-width="1.3" stroke-dasharray="4,2" />`
      + `<text x="${W - padR - 2}" y="${(Number(yp) - 3).toFixed(1)}" text-anchor="end" font-size="9.4" font-weight="700" font-family="var(--mono)" fill="var(--brand)">中枢 ${Number(pivotPrice).toFixed(dec)}</text>`);
  }
  if (stopPrice != null && stopPrice >= lo && stopPrice <= hi) {
    const ys = yAt(stopPrice).toFixed(1);
    refLines.push(`<line x1="${padL}" y1="${ys}" x2="${W - padR}" y2="${ys}" stroke="var(--up)" stroke-width="1.15" stroke-dasharray="4,3" />`);
  }
  const mid = (hi + lo) / 2;
  const tickIdxs = Array.from(new Set([0, Math.floor(n / 2), n - 1]));
  const xTicks = tickIdxs.map(i =>
    `<text x="${xAt(i).toFixed(1)}" y="${H - 5}" text-anchor="${i === 0 ? 'start' : (i === n - 1 ? 'end' : 'middle')}" font-size="9.5" fill="var(--sub)" font-family="var(--mono)">${wbars[i].date.slice(2)}</text>`
  ).join('');

  _ACTIVE_DRAWER_XH_CFG = {
    W, H, padL, padR, topY: topT, botY: volT + volH, count: n, xAt, bandW: Math.max(4, cw + 2),
    markers: i => [{ y: yAt(wbars[i].close), color: wbars[i].close >= wbars[i].open ? 'var(--up)' : 'var(--down)' }],
    renderTip: i => {
      const b = wbars[i];
      const prevC = i > 0 ? wbars[i - 1].close : b.open;
      const chg = prevC > 0 ? ((b.close / prevC - 1) * 100) : 0;
      return `<div class="tip-hd"><b>${esc(b.date)}</b><span>周K线</span></div>`
        + `<div class="tip-row"><span>周收 / 周涨跌</span><b class="${chg >= 0 ? 'up' : 'down'}">¥${b.close.toFixed(dec)} (${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%)</b></div>`
        + `<div class="tip-row"><span>开 / 高 / 低</span><b>${b.open.toFixed(dec)} / ${b.high.toFixed(dec)} / ${b.low.toFixed(dec)}</b></div>`
        + (b.wma10 ? `<div class="tip-row"><span>10周神奇均线</span><b class="teal">¥${b.wma10.toFixed(dec)}</b></div>` : '')
        + (b.wma30 ? `<div class="tip-row"><span>30周长底均线</span><b class="purple">¥${b.wma30.toFixed(dec)}</b></div>` : '')
        + (b.volRatio20 != null ? `<div class="tip-row"><span>20周均量比</span><b class="${b.volRatio20 >= 2.8 ? 'warn' : ''}">${b.volRatio20}x</b></div>` : '');
    }
  };

  return `<div class="svg-tip-host"><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">`
    + `<rect x="${padL}" y="${topT}" width="${plotW}" height="${topH}" fill="none" stroke="var(--border)" stroke-width="1" />`
    + `<text x="${padL - 4}" y="${topT + 9}" text-anchor="end" font-size="9.5" font-family="var(--mono)" fill="var(--sub)">${hi.toFixed(dec)}</text>`
    + `<text x="${padL - 4}" y="${yAt(mid).toFixed(1)}" text-anchor="end" font-size="9.5" font-family="var(--mono)" fill="var(--sub)">${mid.toFixed(dec)}</text>`
    + `<text x="${padL - 4}" y="${topT + topH}" text-anchor="end" font-size="9.5" font-family="var(--mono)" fill="var(--sub)">${lo.toFixed(dec)}</text>`
    + (p30 ? `<path d="${p30}" fill="none" stroke="var(--purple)" stroke-width="1.65" />` : '')
    + (p10 ? `<path d="${p10}" fill="none" stroke="#0d9488" stroke-width="1.6" />` : '')
    + candles
    + refLines.join('')
    + `<line x1="${padL}" y1="${volT + volH}" x2="${W - padR}" y2="${volT + volH}" stroke="var(--border)" stroke-width="1" />`
    + volBars
    + (pvma ? `<path d="${pvma}" fill="none" stroke="var(--brand)" stroke-width="1.15" stroke-dasharray="3,2" />` : '')
    + `<text x="${padL + 3}" y="${volT + 9}" font-size="8.6" fill="var(--sub)" font-family="var(--mono)">52周K · 青线=10周神奇均线 紫线=30周线 金柱=≥2.8x破冰周</text>`
    + xTicks
    + `<g class="xh-layer" style="display:none;pointer-events:none;"></g>`
    + `<rect class="xh-overlay" x="${padL}" y="${topT}" width="${plotW}" height="${volT + volH - topT}" fill="transparent" style="cursor:crosshair;" />`
    + `</svg><div class="svg-float-tip hidden"></div></div>`;
}

function renderMinuteSVG(minData, stopPrice) {
  if (!minData || !minData.pts || minData.pts.length < 2) {
    return `<div class="empty" style="padding:36px 14px;">`
      + `<div style="margin-bottom:8px;">暂未获取到当日分时曲线（可能受网络代理波动或瞬时限流影响）</div>`
      + `<button class="mini-action-btn" type="button" style="font-weight:700;color:var(--brand);border-color:var(--brand);" onclick="retryActiveChartDrawer()">⟳ 立即切换多源通道重试拉取</button>`
      + `</div>`;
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

  _ACTIVE_DRAWER_XH_CFG = {
    W, H, padL, padR, topY: topT, botY: volT + volH, count: pts.length, xAt, bandW: Math.max(2.5, bw + 1.5),
    markers: i => {
      const p = pts[i];
      const out = [{ y: yAt(p.px), color: 'var(--brand)' }];
      if (p.vwap != null && isFinite(p.vwap) && p.vwap >= vwapLoBound && p.vwap <= vwapHiBound) {
        out.push({ y: yAt(p.vwap), color: 'var(--warn)' });
      }
      return out;
    },
    renderTip: i => {
      const p = pts[i];
      const chg = pre > 0 ? ((p.px / pre - 1) * 100) : 0;
      const amtTxt = p.dAmt > 0 ? (p.dAmt >= 1e8 ? (p.dAmt / 1e8).toFixed(2) + '亿' : Math.round(p.dAmt / 1e4) + '万') : '';
      return `<div class="tip-hd"><b>${esc(p.tm)}</b><span>当日分时</span></div>`
        + `<div class="tip-row"><span>分时价 / 涨跌</span><b class="${chg >= 0 ? 'up' : 'down'}">${p.px.toFixed(dec)} (${fmtSignPct(p.px)})</b></div>`
        + (p.vwap != null && isFinite(p.vwap) ? `<div class="tip-row"><span>分时均价</span><b class="warn">${p.vwap.toFixed(dec)}</b></div>` : '')
        + `<div class="tip-row"><span>昨收基准</span><b>${pre.toFixed(dec)}</b></div>`
        + (amtTxt ? `<div class="tip-row"><span>该分钟成交</span><b class="brand">${amtTxt}</b></div>` : '');
    }
  };

  return `<div class="svg-tip-host"><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">`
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
    + `<g class="xh-layer" style="display:none;pointer-events:none;"></g>`
    + `<rect class="xh-overlay" x="${padL}" y="${topT}" width="${W - padL - padR}" height="${volT + volH - topT}" fill="transparent" style="cursor:crosshair;" />`
    + `</svg><div class="svg-float-tip hidden"></div></div>`;
}

function renderKlineSVG(bars, stopPrice, buyPrice, pivotPrice) {
  if (!bars || bars.length < 5) return '<div class="empty">暂无日K线数据</div>';
  const n = bars.length;
  const lastClose = bars[n - 1].close;
  const dec = lastClose < 5 ? 3 : 2;
  const kMode = (STATE.chart && STATE.chart.kMode) || 'elder';
  const isElder = kMode === 'elder';
  const isStage = kMode === 'stage';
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
    } else if (isStage) {
      if (b.ma50 && b.ma50 > hi) hi = b.ma50;
      if (b.ma50 && b.ma50 < lo) lo = b.ma50;
      if (b.ma150 && b.ma150 > hi && b.ma150 < b.close * 1.45) hi = b.ma150;
      if (b.ma150 && b.ma150 < lo && b.ma150 > b.close * 0.65) lo = b.ma150;
      if (b.ma200 && b.ma200 > hi && b.ma200 < b.close * 1.45) hi = b.ma200;
      if (b.ma200 && b.ma200 < lo && b.ma200 > b.close * 0.65) lo = b.ma200;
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
  if (pivotPrice != null && pivotPrice > lo * 0.85 && pivotPrice < hi * 1.15) {
    hi = Math.max(hi, pivotPrice); lo = Math.min(lo, pivotPrice);
  }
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
  } else if (isStage) {
    const p20 = buildPath('ma20');
    const p50 = buildPath('ma50');
    const p150 = buildPath('ma150');
    const p200 = buildPath('ma200');
    overlaySvg = (p200 ? `<path d="${p200}" fill="none" stroke="#64748b" stroke-width="1.5" />` : '')
      + (p150 ? `<path d="${p150}" fill="none" stroke="var(--warn)" stroke-width="1.2" stroke-dasharray="3,2" />` : '')
      + (p50 ? `<path d="${p50}" fill="none" stroke="var(--purple)" stroke-width="1.45" />` : '')
      + (p20 ? `<path d="${p20}" fill="none" stroke="var(--brand)" stroke-width="1.2" opacity="0.85" />` : '');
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
  if (pivotPrice != null && pivotPrice >= lo && pivotPrice <= hi) {
    const yp = yAt(pivotPrice).toFixed(1);
    refLines.push(`<line x1="${padL}" y1="${yp}" x2="${W - padR}" y2="${yp}" stroke="var(--brand)" stroke-width="1.35" stroke-dasharray="5,2" />`
      + `<text x="${padL + 3}" y="${(Number(yp) - 3).toFixed(1)}" text-anchor="start" font-size="9.4" font-weight="800" font-family="var(--mono)" fill="var(--brand)">最小阻力中枢 ¥${Number(pivotPrice).toFixed(dec)}</text>`);
  }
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

  _ACTIVE_DRAWER_XH_CFG = {
    W, H, padL, padR, topY: topT, botY: volT + volH, count: n, xAt, bandW: Math.max(4, cw + 2),
    markers: i => [{ y: yAt(bars[i].close), color: isElder ? impColor(bars[i].impulse) : (bars[i].close >= bars[i].open ? 'var(--up)' : 'var(--down)') }],
    renderTip: i => {
      const b = bars[i];
      const prevC = i > 0 ? bars[i - 1].close : b.open;
      const chg = prevC > 0 ? ((b.close / prevC - 1) * 100) : 0;
      const impTag = isElder ? (b.impulse === 'GREEN' ? '🟢绿多' : (b.impulse === 'RED' ? '🔴红禁' : '🔵蓝转')) : '日K线';
      const atrTxt = (isElder && b.ema26 && b.atr14 > 0) ? `${((b.close - b.ema26) / b.atr14 >= 0 ? '+' : '')}${((b.close - b.ema26) / b.atr14).toFixed(1)} ATR` : '';
      return `<div class="tip-hd"><b>${esc(b.date)}</b><span>${impTag}</span></div>`
        + `<div class="tip-row"><span>收盘 / 涨跌</span><b class="${chg >= 0 ? 'up' : 'down'}">${b.close.toFixed(dec)} (${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%)</b></div>`
        + `<div class="tip-row"><span>开 / 高 / 低</span><b>${b.open.toFixed(dec)} / ${b.high.toFixed(dec)} / ${b.low.toFixed(dec)}</b></div>`
        + (isElder
          ? (b.ema13 != null && b.ema26 != null ? `<div class="tip-row"><span>EMA13 / 26</span><b class="brand">${b.ema13.toFixed(dec)} / ${b.ema26.toFixed(dec)}</b></div>` : '')
            + (atrTxt ? `<div class="tip-row"><span>通道位置</span><b class="purple">${atrTxt}</b></div>` : '')
          : (b.ma20 != null ? `<div class="tip-row"><span>MA10 / 20 / 50</span><b class="brand">${b.ma10 ? b.ma10.toFixed(dec) : '—'} / ${b.ma20.toFixed(dec)} / ${b.ma50 ? b.ma50.toFixed(dec) : '—'}</b></div>` : ''));
    }
  };

  return `<div class="svg-tip-host"><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">`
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
    + `<g class="xh-layer" style="display:none;pointer-events:none;"></g>`
    + `<rect class="xh-overlay" x="${padL}" y="${topT}" width="${plotW}" height="${volT + volH - topT}" fill="transparent" style="cursor:crosshair;" />`
    + `</svg><div class="svg-float-tip hidden"></div></div>`;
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
  dr.classList.toggle('is-wide', !!STATE.drawerWide);
  _ACTIVE_DRAWER_XH_CFG = null;

  if (cs.replay) {
    const rep = cs.replay;
    const totalB = (rep.bars || []).length;
    const revN = Math.min(totalB, Number(cs.replayReveal || totalB));
    dr.innerHTML = `<div class="rt-hd">`
      + `<div style="min-width:0;">`
      + `<div style="font-size:1.0625rem;font-weight:800;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">`
      + `<span>🔬 ${esc(rep.name)}</span><span class="mono sub" style="font-size:0.875rem;">${esc(rep.code6)}</span>`
      + `<span class="badge ${rep.ret_pct <= -8 ? 'b-red-solid' : (rep.ret_pct > 0 ? 'b-green' : 'b-warn')}">${rep.ret_pct > 0 ? '+' : ''}${rep.ret_pct}% (${rep.profit_yuan >= 0 ? '+' : ''}${rep.profit_yuan}元)</span>`
      + `</div>`
      + `<div class="sub" style="font-size:0.78125rem;margin-top:3px;">${esc(rep.open_date)} → ${esc(rep.close_date)} (${rep.hold_days}天) · 买时环境:${esc(rep.entry_regime || '—')} · RPS120:${rep.entry_rps120 ?? '—'}</div>`
      + `</div>`
      + _drawerHdrActionsHtml(false)
      + `</div>`
      + `<div class="replay-ctrl-bar">`
      + `<span>👁️ 盲测揭示 <b class="mono">${revN}/${totalB}</b> 根K线（蓝▲买B · 红▼卖S · 虚线-8%红墙）</span>`
      + `<div style="display:flex;gap:4px;flex-wrap:wrap;">`
      + `<button class="chart-btn" onclick="stepReplayReveal(-1)">◀ -1</button>`
      + `<button class="chart-btn" onclick="stepReplayReveal(1)">▶ +1</button>`
      + `<button class="chart-btn" onclick="stepReplayReveal(5)">⏩ +5</button>`
      + `<button class="chart-btn" onclick="stepReplayReveal(9999)">全部揭示</button>`
      + `<button class="chart-btn" onclick="exitReplayMode()">看实时图</button>`
      + `</div></div>`
      + `<div class="chart-svg-box">${renderReplayKlineSVG(rep, revN)}</div>`
      + (rep.forensic_note ? `<div class="rt-sec" style="margin:6px 0;border-left:3px solid var(--up);font-size:0.875rem;">🔬 <b>法医归因：</b>${esc(rep.forensic_note)}</div>` : '')
      + `<div class="chart-kpis">`
      + `<div class="stat-pill"><span>最大有利 MFE</span><b class="mono up">${rep.mfe_pct != null ? '+' + rep.mfe_pct + '%' : '—'}</b></div>`
      + `<div class="stat-pill"><span>最大不利 MAE</span><b class="mono down">${rep.mae_pct != null ? rep.mae_pct + '%' : '—'}</b></div>`
      + `<div class="stat-pill"><span>卖后20日最高</span><b class="mono ${pCls(rep.post_20d_max_pct)}">${rep.post_20d_max_pct != null ? fPct(rep.post_20d_max_pct) : '—'}</b></div>`
      + `<div class="stat-pill"><span>首次买入 / -8%墙</span><b class="mono">¥${rep.first_buy_px ?? '—'} / ¥${rep.red_wall_stop_px ?? '—'}</b></div>`
      + `</div>`;
    _bindDrawerCrosshair(dr);
    return;
  }

  if (cs.sector) {
    const sec = cs.sector;
    const kMode = cs.kMode || 'elder';
    const kFreq = cs.kFreq || 'day';
    const kSub = cs.kSub || 'vol';
    const secSpan = cs.sectorSpan === 120 ? 120 : 60;
    const kd = secSpan === 120 ? (cs.klineData120 || cs.klineData) : cs.klineData;
    const wd = cs.weeklyData;
    const lastBar = (kd && kd.length) ? kd[kd.length - 1] : null;
    const atrPosNow = (lastBar && lastBar.ema26 && lastBar.atr14 > 0)
      ? ((lastBar.close - lastBar.ema26) / lastBar.atr14).toFixed(1)
      : null;
    const tagsHtml = (sec.tags || []).slice(0, 4).map(t => typeof _tagBadge === 'function' ? _tagBadge(t) : `<span class="badge">${esc(t)}</span>`).join('');
    const legendLeft = kFreq === 'week'
      ? `<span><b style="color:#0d9488;">━</b> 10周均线</span><span><b style="color:var(--purple);">━</b> 30周长底线</span><span><b style="color:#f59e0b;">▮</b> ≥2.8x放量周</span>`
      : (kMode === 'elder'
        ? `<span>🚦<b style="color:#10b981;">绿多</b>/<b style="color:#3b82f6;">蓝转</b>/<b style="color:#e11d48;">红禁</b></span>`
          + `<span><b style="color:var(--brand);">━</b>EMA13~26价值区</span>`
          + `<span><b style="color:var(--up);">┅</b>±2ATR轨${atrPosNow != null ? `(${Number(atrPosNow) >= 0 ? '+' : ''}${atrPosNow})` : ''}</span>`
        : (kMode === 'stage'
          ? `<span><b style="color:var(--purple);">━</b>MA50</span><span><b style="color:var(--warn);">┅</b>MA150</span><span><b style="color:#64748b;">━</b>MA200</span>`
          : `<span><b style="color:var(--warn);">━</b> MA10 ${lastBar && lastBar.ma10 ? lastBar.ma10.toFixed(1) : '—'}</span>`
            + `<span><b style="color:var(--brand);">━</b> MA20 ${lastBar && lastBar.ma20 ? lastBar.ma20.toFixed(1) : '—'}</span>`
            + `<span><b style="color:var(--purple);">━</b> MA50 ${lastBar && lastBar.ma50 ? lastBar.ma50.toFixed(1) : '—'}</span>`));

    const svgHtml = cs.loading
      ? '<div class="empty">正在加载行业等权指数 K 线数据…</div>'
      : (kFreq === 'week'
        ? renderWeeklyStageSVG(wd, null, null)
        : renderKlineSVG(kd, null, null, null));

    const leadersBar = (sec.leaders || []).length
      ? `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:8px;">`
        + `<span class="sub" style="font-size:0.78125rem;">👑 领头羊K线：</span>`
        + sec.leaders.map(l =>
          `<button class="leader-chip" onclick="openChartDrawer('${_jsArg(l.code6)}','${_jsArg(l.name)}','',null,false,'kline')"><b>${esc(l.name)}</b> <span class="sub mono">${l.rps50}/${l.rps120}</span></button>`
        ).join('')
        + `</div>`
      : '';

    const etfJump = sec.etf_code
      ? `<button class="mini-action-btn" onclick="openChartDrawer('${_jsArg(sec.etf_code)}','${_jsArg(sec.etf_name)}','',null,false,'kline')">🔗 看关联ETF：${esc(sec.etf_name)} (${esc(sec.etf_code)}) 实时K线 ›</button>`
      : '';

    dr.innerHTML = `<div class="rt-hd">`
      + `<div style="min-width:0;">`
      + `<div style="font-size:1.0625rem;font-weight:800;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">`
      + `<span>📊 ${esc(sec.industry)}</span>`
      + `<span class="badge" style="background:var(--surface-2);color:var(--sub);margin:0;">等权行业指数 · ${sec.stock_count ?? '—'}只</span>`
      + (lastBar ? `<span class="mono ${pCls(sec.ret1_pct)}" style="font-size:0.96875rem;">${lastBar.close.toFixed(2)} (${fPct(sec.ret1_pct)})</span>` : '')
      + `</div>`
      + `<div class="sub" style="font-size:0.78125rem;margin-top:3px;">RPS 20/50/120/250：<b class="mono">${sec.rps20 ?? '—'} / ${sec.rps50 ?? '—'} / ${sec.rps120 ?? '—'} / ${sec.rps250 ?? '—'}</b> · 5日 <b class="${pCls(sec.ret5_pct)}">${fPct(sec.ret5_pct)}</b> · 20日 <b class="${pCls(sec.ret20_pct)}">${fPct(sec.ret20_pct)}</b></div>`
      + (tagsHtml ? `<div style="margin-top:4px;display:flex;flex-wrap:wrap;gap:4px;">${tagsHtml}</div>` : '')
      + `</div>`
      + _drawerHdrActionsHtml(false)
      + `</div>`
      + `<div class="chart-legend">`
      + `<div class="chart-legend-items" style="font-size:0.78125rem;">${legendLeft}</div>`
      + `<div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">`
      + `<div class="chart-scale-seg" title="切换周期：60日 / 120日 / 52周K">`
      + `<button class="chart-scale-btn ${kFreq === 'day' && secSpan === 60 ? 'active' : ''}" onclick="switchSectorSpan(60)">60日</button>`
      + `<button class="chart-scale-btn ${kFreq === 'day' && secSpan === 120 ? 'active' : ''}" onclick="switchSectorSpan(120)">120日</button>`
      + `<button class="chart-scale-btn ${kFreq === 'week' ? 'active' : ''}" onclick="switchChartKFreq('week')">周线52W</button>`
      + `</div>`
      + (kFreq === 'day'
        ? `<div class="chart-scale-seg" title="切换主图叠加">`
          + `<button class="chart-scale-btn ${kMode === 'elder' ? 'active' : ''}" onclick="switchChartKMode('elder')">🎨埃尔德</button>`
          + `<button class="chart-scale-btn ${kMode === 'stage' ? 'active' : ''}" onclick="switchChartKMode('stage')">🧙阶段</button>`
          + `<button class="chart-scale-btn ${kMode === 'std' ? 'active' : ''}" onclick="switchChartKMode('std')">均线</button>`
          + `</div>`
          + `<div class="chart-scale-seg" title="切换副图指标">`
          + `<button class="chart-scale-btn ${kSub === 'vol' ? 'active' : ''}" onclick="switchChartKSub('vol')">成交额</button>`
          + `<button class="chart-scale-btn ${kSub === 'macd' ? 'active' : ''}" onclick="switchChartKSub('macd')">MACD柱</button>`
          + `<button class="chart-scale-btn ${kSub === 'fi13' ? 'active' : ''}" onclick="switchChartKSub('fi13')">强力指数</button>`
          + `</div>`
        : '')
      + `</div></div>`
      + `<div class="chart-svg-box">${svgHtml}</div>`
      + `<div class="chart-kpis">`
      + `<div class="stat-pill"><span>最新点位 (基准1000)</span><b class="mono">${lastBar ? lastBar.close.toFixed(2) : '—'}</b></div>`
      + `<div class="stat-pill"><span>行业当日成交额</span><b class="mono">${lastBar ? lastBar.vol.toFixed(1) + '亿' : '—'}</b></div>`
      + `<div class="stat-pill"><span>距250日高点</span><b class="mono ${pCls(sec.dd250_pct)}">${sec.dd250_pct != null ? sec.dd250_pct + '%' : '—'}</b></div>`
      + `<div class="stat-pill"><span>20日均线</span><b class="mono">${lastBar && lastBar.ma20 ? lastBar.ma20.toFixed(2) : '—'}</b></div>`
      + `</div>`
      + leadersBar
      + (etfJump ? `<div style="margin-top:8px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">${etfJump}<span class="sub" style="font-size:0.78125rem;">基期 1000 · 剔除 ST 等权合成 · 截止 ${lastBar ? lastBar.date : '—'}</span></div>` : `<div class="sub" style="margin-top:8px;font-size:0.78125rem;">基期 1000 · 剔除 ST 等权合成 · 截止 ${lastBar ? lastBar.date : '—'}</div>`);
    _bindDrawerCrosshair(dr);
    return;
  }

  const md = cs.minData;
  const kd = cs.klineData;
  const wd = cs.weeklyData;
  const lq = STATE.liveQuotes[cs.code6];
  const dispName = cs.name || (md && md.name) || (lq && lq.name) || cs.code6;
  const lastBar = (kd && kd.length) ? kd[kd.length - 1] : null;
  const prevBar = (kd && kd.length >= 2) ? kd[kd.length - 2] : null;
  const lastPx = (md && md.lastPx) || (lq && lq.price) || (lastBar ? lastBar.close : null);
  const effPreClose = (md && md.preClose > 0) ? md.preClose : ((lq && lq.preClose > 0) ? lq.preClose : (prevBar ? prevBar.close : null));
  const pct = (md && md.pct != null) ? md.pct : (lq && lq.pct != null ? lq.pct : (lastPx != null && effPreClose > 0 ? ((lastPx / effPreClose - 1) * 100) : null));
  const dec = (lastPx != null && lastPx < 5) ? 3 : 2;
  const effHigh = (md && md.high > 0) ? md.high : ((lq && lq.high > 0) ? lq.high : (lastBar ? lastBar.high : null));
  const effLow = (md && md.low > 0) ? md.low : ((lq && lq.low > 0) ? lq.low : (lastBar ? lastBar.low : null));
  const effAmtYi = (md && md.amount_yi != null && md.amount_yi > 0) ? md.amount_yi : ((lq && lq.amount_yi != null && lq.amount_yi > 0) ? lq.amount_yi : null);
  const effTurn = (md && md.turn != null) ? md.turn : ((lq && lq.turnover_rate != null) ? lq.turnover_rate : null);
  const effDate = (md && md.date) || (lq && lq.tradeDate) || (lastBar && lastBar.date ? String(lastBar.date).replace(/-/g, '') : '');
  const effSource = (md && md.source) || '腾讯多源直连';
  const watched = isWatched(cs.code6);

  const lastVwap = (md && md.pts && md.pts.length)
    ? ([...md.pts].reverse().find(p => p.vwap != null && isFinite(p.vwap)) || {}).vwap
    : null;
  const scaleMode = cs.scaleMode || 'auto';
  const kMode = cs.kMode || 'elder';
  const kFreq = cs.kFreq || 'day';
  const kSub = cs.kSub || 'vol';
  const smeta = cs.stageMeta || STATE.staticStockMeta[cs.code6] || {};
  const effPivot = cs.pivotPrice != null ? cs.pivotPrice : (smeta.pivot_price != null ? Number(smeta.pivot_price) : null);
  const atrPosNow = (lastBar && lastBar.ema26 && lastBar.atr14 > 0)
    ? ((lastBar.close - lastBar.ema26) / lastBar.atr14).toFixed(1)
    : null;
  const legendHtml = cs.tab === 'min'
    ? `<div class="chart-legend-items">`
        + `<span><b style="color:var(--brand);">━</b> 分时价</span>`
        + (lastVwap != null ? `<span><b style="color:var(--warn);">━</b> 均价 ${Number(lastVwap).toFixed(dec)}</span>` : '')
        + `<span><b style="color:var(--muted);">┅</b> 昨收 ${effPreClose ? Number(effPreClose).toFixed(dec) : '—'}</span>`
      + `</div>`
      + `<div class="chart-scale-seg" title="切换分时纵轴缩放比例">`
        + `<button class="chart-scale-btn ${scaleMode === 'auto' ? 'active' : ''}" onclick="switchChartScale('auto')">智能满屏</button>`
        + `<button class="chart-scale-btn ${scaleMode === 'sym' ? 'active' : ''}" onclick="switchChartScale('sym')">昨收对称</button>`
      + `</div>`
    : (kMode === 'elder'
      ? `<div class="chart-legend-items" style="font-size:0.78125rem;">`
          + `<span>🚦<b style="color:#10b981;">绿多</b>/<b style="color:#3b82f6;">蓝转</b>/<b style="color:#e11d48;">红禁</b></span>`
          + `<span><b style="color:var(--brand);">━</b>EMA13~26价值区</span>`
          + `<span><b style="color:var(--up);">┅</b>±2ATR轨${atrPosNow != null ? `(${Number(atrPosNow) >= 0 ? '+' : ''}${atrPosNow})` : ''}</span>`
        + `</div>`
      : (kMode === 'stage'
        ? `<div class="chart-legend-items" style="font-size:0.78125rem;">`
            + (kFreq === 'week'
              ? `<span><b style="color:#0d9488;">━</b> 10周神奇线</span><span><b style="color:var(--purple);">━</b> 30周长底线</span><span><b style="color:#f59e0b;">▮</b> ≥2.8x破冰周</span>`
              : `<span><b style="color:var(--purple);">━</b>MA50</span><span><b style="color:var(--warn);">┅</b>MA150</span><span><b style="color:#64748b;">━</b>MA200</span>` + (effPivot ? `<span><b style="color:var(--brand);">┅</b>中枢¥${effPivot}</span>` : ''))
          + `</div>`
        : `<div class="chart-legend-items">`
            + `<span><b style="color:var(--warn);">━</b> MA10 ${lastBar && lastBar.ma10 ? lastBar.ma10.toFixed(dec) : '—'}</span>`
            + `<span><b style="color:var(--brand);">━</b> MA20 ${lastBar && lastBar.ma20 ? lastBar.ma20.toFixed(dec) : '—'}</span>`
            + `<span><b style="color:var(--purple);">━</b> MA50 ${lastBar && lastBar.ma50 ? lastBar.ma50.toFixed(dec) : '—'}</span>`
          + `</div>`))
      + `<div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">`
      + `<div class="chart-scale-seg" title="切换埃尔德动力通道 / 魔法师阶段&中枢 / 标准均线">`
        + `<button class="chart-scale-btn ${kMode === 'elder' ? 'active' : ''}" onclick="switchChartKMode('elder')">🎨埃尔德</button>`
        + `<button class="chart-scale-btn ${kMode === 'stage' ? 'active' : ''}" onclick="switchChartKMode('stage')">🧙阶段&中枢</button>`
        + `<button class="chart-scale-btn ${kMode === 'std' ? 'active' : ''}" onclick="switchChartKMode('std')">均线</button>`
      + `</div>`
      + (kMode === 'stage'
        ? `<div class="chart-scale-seg" title="切换日线(MA50/150/200+中枢)或52周K(斯泰恩10周/30周神奇均线)">`
            + `<button class="chart-scale-btn ${kFreq === 'day' ? 'active' : ''}" onclick="switchChartKFreq('day')">日线</button>`
            + `<button class="chart-scale-btn ${kFreq === 'week' ? 'active' : ''}" onclick="switchChartKFreq('week')">周线52W</button>`
          + `</div>`
        : `<div class="chart-scale-seg" title="切换副图指标">`
            + `<button class="chart-scale-btn ${kSub === 'vol' ? 'active' : ''}" onclick="switchChartKSub('vol')">量能</button>`
            + `<button class="chart-scale-btn ${kSub === 'macd' ? 'active' : ''}" onclick="switchChartKSub('macd')">MACD柱</button>`
            + `<button class="chart-scale-btn ${kSub === 'fi13' ? 'active' : ''}" onclick="switchChartKSub('fi13')">强力指数</button>`
          + `</div>`)
      + `</div>`;

  const stageBanner = (cs.tab === 'kline' && kMode === 'stage' && (smeta.trend_stage_label || smeta.vcp_tag || smeta.stine_setup))
    ? `<div style="font-size:0.78125rem;padding:4px 8px;margin-bottom:5px;border-radius:7px;background:var(--surface-2);border:1px solid var(--border);display:flex;flex-wrap:wrap;gap:6px;align-items:center;">`
      + (smeta.trend_stage_label ? `<b>${esc(smeta.trend_stage_label)}</b>` : '')
      + (smeta.vcp_tag ? `<span class="badge b-brand" style="margin:0;">📐${esc(smeta.vcp_tag)}</span>` : '')
      + (smeta.stine_setup ? `<span class="badge b-green" style="margin:0;">${esc(smeta.stine_setup)}</span>` : '')
      + (smeta.reset_signal ? `<span class="badge b-purple" style="margin:0;">${esc(smeta.reset_signal)}</span>` : '')
      + (smeta.rs_nh_before_price ? `<span class="badge b-up" style="margin:0;">⚡RS先创新高</span>` : '')
      + `</div>`
    : '';

  const svgHtml = cs.loading
    ? '<div class="empty">正在拉取实时分时、60日与52周K线…</div>'
    : (cs.tab === 'min'
      ? renderMinuteSVG(md, cs.stopPrice)
      : (kMode === 'stage' && kFreq === 'week'
        ? renderWeeklyStageSVG(wd, cs.stopPrice, effPivot)
        : renderKlineSVG(kd, cs.stopPrice, cs.targetBuy, effPivot)));

  const m = (cs.code6.startsWith('6') || cs.code6.startsWith('5') || cs.code6.startsWith('90')) ? '1' : '0';
  const sc = ((cs.code6.startsWith('4') || cs.code6.startsWith('8') || cs.code6.startsWith('92')) ? 'BJ' : ((cs.code6.startsWith('6') || cs.code6.startsWith('5')) ? 'SH' : 'SZ')) + cs.code6;

  const isForensicTab = (cs.tab === 'cpa' || cs.tab === 'twin' || cs.tab === 'redteam');
  let mainPanelHtml = '';
  if (cs.tab === 'cpa') {
    mainPanelHtml = `<div class="reader-scope drawer-reader-body">${typeof renderDrawerCpaPanel === 'function' ? renderDrawerCpaPanel(cs.code6) : '<div class="empty">CPA 模块未加载</div>'}</div>`;
  } else if (cs.tab === 'twin') {
    mainPanelHtml = `<div class="reader-scope drawer-reader-body">${typeof renderDrawerTwinPanel === 'function' ? renderDrawerTwinPanel(cs.code6, smeta) : '<div class="empty">历史孪生模块未加载</div>'}</div>`;
  } else if (cs.tab === 'redteam') {
    mainPanelHtml = `<div class="reader-scope drawer-reader-body">${typeof renderDrawerRedteamPanel === 'function' ? renderDrawerRedteamPanel(cs.code6) : '<div class="empty">红队模块未加载</div>'}</div>`;
  } else {
    mainPanelHtml = `<div class="chart-legend">${legendHtml}</div>`
      + stageBanner
      + `<div class="chart-svg-box">${svgHtml}</div>`
      + `<div class="chart-kpis">`
      + `<div class="stat-pill"><span>最高 / 最低</span><b class="mono">${effHigh ? Number(effHigh).toFixed(dec) : '—'} / ${effLow ? Number(effLow).toFixed(dec) : '—'}</b></div>`
      + `<div class="stat-pill"><span>成交额</span><b class="mono">${effAmtYi != null ? Number(effAmtYi).toFixed(2) + '亿' : '—'}</b></div>`
      + `<div class="stat-pill"><span>换手率</span><b class="mono">${effTurn != null ? Number(effTurn).toFixed(2) + '%' : '—'}</b></div>`
      + `<div class="stat-pill"><span>20日均线</span><b class="mono">${lastBar && lastBar.ma20 ? lastBar.ma20.toFixed(dec) : '—'}</b></div>`
      + `</div>`;
  }

  dr.innerHTML = `<div class="rt-hd">`
    + `<div style="min-width:0;">`
    + `<div style="font-size:1.0625rem;font-weight:800;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">`
    + `<span>${esc(dispName)}</span><span class="mono sub" style="font-size:0.875rem;">${esc(cs.code6)}</span>`
    + (lastPx != null ? `<span class="mono ${pCls(pct)}" style="font-size:1.0625rem;">¥${Number(lastPx).toFixed(dec)} (${fPct(pct)})</span>` : '')
    + `</div>`
    + `<div class="sub" style="font-size:0.78125rem;margin-top:3px;">${effDate ? '行情日 ' + fDate(effDate) + ' · ' + esc(effSource) : esc(effSource)}${cs.stopPrice != null ? ` · 参考止损 <b class="up">¥${Number(cs.stopPrice).toFixed(dec)}</b>` : ''} · 移动鼠标查看十字准线</div>`
    + `</div>`
    + _drawerHdrActionsHtml(isForensicTab)
    + `</div>`
    + `<div class="chart-tabs">`
    + `<button class="chart-tab ${cs.tab === 'min' ? 'active' : ''}" onclick="switchChartTab('min')">📈 分时</button>`
    + `<button class="chart-tab ${cs.tab === 'kline' ? 'active' : ''}" onclick="switchChartTab('kline')">🕯️ K线</button>`
    + `<button class="chart-tab ${cs.tab === 'cpa' ? 'active' : ''}" onclick="switchChartTab('cpa')">🧾 CPA穿透</button>`
    + `<button class="chart-tab ${cs.tab === 'twin' ? 'active' : ''}" onclick="switchChartTab('twin')">🧬 历史孪生</button>`
    + `<button class="chart-tab ${cs.tab === 'redteam' ? 'active' : ''}" onclick="switchChartTab('redteam')">🛡️ 红队五问</button>`
    + `</div>`
    + mainPanelHtml
    + `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-top:8px;">`
    + `<div style="display:flex;gap:6px;flex-wrap:wrap;">`
    + (!isForensicTab ? `<button class="mini-action-btn" onclick="openChartDrawer('${_jsArg(cs.code6)}','${_jsArg(dispName)}','${_jsArg(cs.tsCode)}',${cs.stopPrice != null ? Number(cs.stopPrice) : 'null'},true)">⟳ 刷新图表</button>` : '')
    + `<button class="star-btn ${watched ? 'active' : ''}" style="padding:4px 10px;" onclick="toggleWatchQuick('${_jsArg(cs.code6)}','${_jsArg(dispName)}');renderChartDrawer()">${watched ? '★ 已在观察池' : '☆ 加入观察池'}</button>`
    + `</div>`
    + `<span class="qlinks">`
    + `<a href="https://quote.eastmoney.com/unify/r/${m}.${cs.code6}" target="_blank">东财 ↗</a>`
    + `<a href="https://stockpage.10jqka.com.cn/${cs.code6}/" target="_blank">同花顺 ↗</a>`
    + `<a href="https://xueqiu.com/S/${sc}" target="_blank">雪球 ↗</a>`
    + `</span></div>`;
  if (!isForensicTab) _bindDrawerCrosshair(dr);
}

async function openChartDrawer(code6, name, tsCode, stopPrice, forceRefresh, initialTab) {
  const c6 = String(code6 || '').padStart(6, '0');
  if (!/^\d{6}$/.test(c6)) return;
  const wItem = (STATE.watchlist || []).find(w => w.code6 === c6);
  const effectiveStop = (stopPrice != null && !isNaN(stopPrice))
    ? Number(stopPrice)
    : (wItem && wItem.stopPrice != null ? Number(wItem.stopPrice) : null);

  STATE.chart.open = true;
  STATE.chart.sector = null;
  STATE.chart.replay = null;
  STATE.chart.replayReveal = null;
  STATE.chart.code6 = c6;
  STATE.chart.name = name || (STATE.staticStockMeta[c6] && STATE.staticStockMeta[c6].name) || (wItem && wItem.name) || '';
  STATE.chart.tsCode = tsCode || '';
  STATE.chart.stopPrice = effectiveStop;
  STATE.chart.targetBuy = wItem && wItem.buyPrice != null ? Number(wItem.buyPrice) : null;
  STATE.chart.pivotPrice = wItem && wItem.pivotPrice != null ? Number(wItem.pivotPrice) : null;
  STATE.chart.stageMeta = STATE.staticStockMeta[c6] || null;
  if (initialTab && ['min', 'kline', 'cpa', 'twin', 'redteam'].includes(initialTab)) {
    STATE.chart.tab = initialTab;
  } else if (!['min', 'kline', 'cpa', 'twin', 'redteam'].includes(STATE.chart.tab)) {
    STATE.chart.tab = 'min';
  }
  STATE.chart.loading = true;
  if (forceRefresh) {
    Object.keys(STATE.chart.cache).forEach(k => { if (k.endsWith(c6)) delete STATE.chart.cache[k]; });
  }
  renderChartDrawer();

  try {
    const res = await fetchStockChartData(c6, tsCode);
    if (STATE.chart.open && STATE.chart.code6 === c6 && !STATE.chart.replay) {
      STATE.chart.minData = res.minData;
      STATE.chart.klineData = res.klineData;
      STATE.chart.weeklyData = res.weeklyData || null;
      STATE.chart.loading = false;
      renderChartDrawer();
    }
  } catch (e) {
    if (STATE.chart.open && STATE.chart.code6 === c6) {
      STATE.chart.loading = false;
      renderChartDrawer();
      if (STATE.chart.tab === 'min' || STATE.chart.tab === 'kline') {
        toast('行情图拉取失败：' + (e.message || '网络波动'));
      }
    }
  }
}

function retryActiveChartDrawer() {
  const cs = STATE.chart;
  if (!cs || !cs.open || !cs.code6) return;
  openChartDrawer(cs.code6, cs.name, cs.tsCode, cs.stopPrice, true, cs.tab);
}

function switchChartTab(tab) {
  const valid = ['min', 'kline', 'cpa', 'twin', 'redteam'];
  STATE.chart.tab = valid.includes(tab) ? tab : 'min';
  if (STATE.chart.tab === 'min' && STATE.chart.open && STATE.chart.code6 && !STATE.chart.sector && !STATE.chart.replay && !STATE.chart.loading) {
    const md = STATE.chart.minData;
    if (!md || !md.pts || md.pts.length < 2) {
      retryActiveChartDrawer();
      return;
    }
  }
  renderChartDrawer();
}

function closeChartDrawer() {
  STATE.chart.open = false;
  STATE.chart.sector = null;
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
    if (savedKMode === 'std' || savedKMode === 'elder' || savedKMode === 'stage') {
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
  const pivEl = $('watchPivotInp');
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
  const pivP = pivEl && pivEl.value.trim() ? Number(pivEl.value.trim()) : null;
  const stopP = stopEl && stopEl.value.trim() ? Number(stopEl.value.trim()) : null;

  const existing = (STATE.watchlist || []).find(w => w.code6 === rawCode);
  if (existing) {
    if (nm && nm !== rawCode) existing.name = nm;
    existing.buyPrice = (buyP != null && !isNaN(buyP) && buyP > 0) ? buyP : null;
    existing.pivotPrice = (pivP != null && !isNaN(pivP) && pivP > 0) ? pivP : null;
    existing.stopPrice = (stopP != null && !isNaN(stopP) && stopP > 0) ? stopP : null;
  } else {
    STATE.watchlist.unshift({
      code6: rawCode,
      name: nm,
      buyPrice: (buyP != null && !isNaN(buyP) && buyP > 0) ? buyP : null,
      pivotPrice: (pivP != null && !isNaN(pivP) && pivP > 0) ? pivP : null,
      stopPrice: (stopP != null && !isNaN(stopP) && stopP > 0) ? stopP : null,
      note: '',
      addedAt: getCNNow().ymd
    });
  }
  _saveWatchlist();
  codeEl.value = '';
  if (nameEl) nameEl.value = '';
  if (buyEl) buyEl.value = '';
  if (pivEl) pivEl.value = '';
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
  STATE.watchFormOpen = true;
  renderWatchlistCard();
  if ($('watchCodeInp')) $('watchCodeInp').value = item.code6;
  if ($('watchNameInp')) $('watchNameInp').value = item.name || '';
  if ($('watchBuyInp')) $('watchBuyInp').value = item.buyPrice != null ? item.buyPrice : '';
  if ($('watchPivotInp')) $('watchPivotInp').value = item.pivotPrice != null ? item.pivotPrice : '';
  if ($('watchStopInp')) $('watchStopInp').value = item.stopPrice != null ? item.stopPrice : '';
  toast(`已载入 ${item.name || item.code6} 到上方输入框，修改后点「保存」即可更新`);
}

function toggleWatchFormOpen() {
  STATE.watchFormOpen = !STATE.watchFormOpen;
  renderWatchlistCard();
}

function renderWatchlistCard() {
  const el = $('watchlistCardBox');
  if (!el) return;
  const list = STATE.watchlist || [];
  const showForm = !!STATE.watchFormOpen;
  const itemsHtml = list.length
    ? `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>标的 / 代码</th><th>预警状态</th><th>实时价 / 涨跌</th><th>目标低吸价</th><th>突破中轴价</th><th>止损警报价</th><th>操作</th></tr></thead><tbody>`
      + list.map(w => {
        const lq = STATE.liveQuotes[w.code6];
        const dispName = (w.name && w.name !== w.code6) ? w.name : ((lq && lq.name) || w.code6);
        if (lq && lq.name && w.name === w.code6) { w.name = lq.name; _saveWatchlist(); }
        const px = lq ? lq.price : null;
        const pct = lq ? lq.pct : null;
        const dec = (px != null && px < 5) ? 3 : 2;

        const hitStop = px != null && w.stopPrice != null && px <= Number(w.stopPrice);
        const hitPivot = !hitStop && px != null && w.pivotPrice != null && px >= Number(w.pivotPrice) && px <= Number(w.pivotPrice) * 1.045;
        const hitBuy = !hitStop && !hitPivot && px != null && w.buyPrice != null && px <= Number(w.buyPrice);
        const rowCls = hitStop ? 'row-danger' : ((hitPivot || hitBuy) ? 'row-ok' : '');

        const fmtDist = ref => {
          if (ref == null) return '<span class="sub">—</span>';
          const dist = px != null ? ((px / Number(ref) - 1) * 100) : null;
          return `<span class="mono"><b>¥${ref}</b>${dist != null ? ` <span class="${pCls(dist)}">(${dist >= 0 ? '+' : ''}${dist.toFixed(1)}%)</span>` : ''}</span>`;
        };
        const statusBadge = hitStop
          ? '<span class="badge b-red-solid" style="margin-left:0;">🛑破止损</span>'
          : (hitPivot ? '<span class="badge b-purple" style="margin-left:0;">🚀突破中轴</span>'
            : (hitBuy ? '<span class="badge b-green" style="margin-left:0;">🎯到低吸区</span>' : '<span class="sub">盯盘中</span>'));

        return `<tr class="${rowCls}" onclick="openChartDrawer('${_jsArg(w.code6)}','${_jsArg(dispName)}','',${w.stopPrice != null ? Number(w.stopPrice) : 'null'})">`
          + `<td><b class="tbl-nm">${esc(dispName)}</b> <span class="sub mono">${esc(w.code6)}</span></td>`
          + `<td>${statusBadge}</td>`
          + `<td class="mono ${pCls(pct)}"><b>${px != null ? `¥${px.toFixed(dec)} (${fPct(pct)})` : '等待刷新…'}</b></td>`
          + `<td>${fmtDist(w.buyPrice)}</td>`
          + `<td>${fmtDist(w.pivotPrice)}</td>`
          + `<td>${fmtDist(w.stopPrice)}</td>`
          + `<td onclick="event.stopPropagation()"><div class="tbl-acts">`
          + `<button class="chart-btn" onclick="openChartDrawer('${_jsArg(w.code6)}','${_jsArg(dispName)}','',${w.stopPrice != null ? Number(w.stopPrice) : 'null'})">📈K线</button>`
          + `<button class="chart-btn" onclick="editWatchTargets('${_jsArg(w.code6)}')">编辑</button>`
          + `<button class="chart-btn" onclick="removeWatchItem('${_jsArg(w.code6)}')">✕</button>`
          + `</div></td>`
          + `</tr>`;
      }).join('')
      + `</tbody></table></div>`
    : '';

  const formHtml = showForm
    ? `<div class="watch-form">`
      + `<input class="watch-inp" id="watchCodeInp" maxlength="6" placeholder="6位代码(如600428)" onkeydown="if(event.key==='Enter')addWatchlistFromForm()" />`
      + `<input class="watch-inp" id="watchNameInp" placeholder="名称(可留空自动补)" onkeydown="if(event.key==='Enter')addWatchlistFromForm()" />`
      + `<input class="watch-inp" id="watchBuyInp" type="number" step="0.001" placeholder="目标低吸价" onkeydown="if(event.key==='Enter')addWatchlistFromForm()" />`
      + `<input class="watch-inp" id="watchPivotInp" type="number" step="0.001" placeholder="突破中轴价(欧奈尔)" onkeydown="if(event.key==='Enter')addWatchlistFromForm()" />`
      + `<input class="watch-inp" id="watchStopInp" type="number" step="0.001" placeholder="止损警报价" onkeydown="if(event.key==='Enter')addWatchlistFromForm()" />`
      + `<button class="mini-action-btn" style="min-height:2.15rem;padding:0 12px;" onclick="addWatchlistFromForm()">+ 保存盯盘</button>`
      + `</div>`
    : '';

  el.innerHTML = `<div class="watch-card" style="padding:${!list.length && !showForm ? '10px 14px' : '13px 15px'};">`
    + `<div class="card-hd" style="margin-bottom:${list.length || showForm ? '6px' : '0'};flex-wrap:wrap;">`
    + `<div class="card-title">🎯 盘中观察自选盯盘池 <span class="badge b-brand">${list.length} 只</span>${!list.length && !showForm ? '<span class="sub" style="font-size:0.78125rem;font-weight:500;">可点卡片 ☆ 收藏或手动设到价预警</span>' : ''}</div>`
    + `<div style="display:flex;align-items:center;gap:6px;">`
    + `<button class="mini-action-btn" type="button" onclick="toggleWatchFormOpen()">${showForm ? '收起录入 ▴' : '+ 添加盯盘标的'}</button>`
    + `</div>`
    + `</div>`
    + formHtml
    + (list.length ? `<div class="clean-tbl-host">${itemsHtml}</div>` : '')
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
