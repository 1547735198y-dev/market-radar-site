/* ================= 五大 Token 专项静态底库懒加载、端到端解密与深度挂载 (assets/vaults.js) ================= */

const VAULT_CACHE = {
  twinAtlas: null,
  cpaEvidence: null,
  corpusSentiment: null,
  forensics: null,
  redteam200: null,
  masterCorpus: null,
  inflight: {},
  ovSentExpanded: false,
  forensicsTab: 'cf',       // cf | fp | lt33
  forensicsScope: 'ALL_487',
  rtFilter: 'all',          // all | holding | Pass | Watch | Veto
  rtKw: '',
  corpusOpen: false,
  corpusSub: 'bloggers',    // bloggers | themes
  ceOpen: false,
  ceCat: 'all',
  ceMaster: 'all',
  ceZoomCard: null,
  lowExtOnly: false
};

function _isHttpOrigin() {
  return (location.protocol === 'http:' || location.protocol === 'https:') && location.hostname && location.hostname !== 't3-page.localhost';
}

async function _decryptCompanionVault(doc) {
  if (!doc || !doc.encrypted || !doc.crypto) return doc;
  let pwd = (STATE.briefPass || '').trim();
  let savedBaseKey = null;
  if (!pwd && typeof _idbGet === 'function') {
    const rec = await _idbGet('pbkdf2_base_key');
    if (rec && rec.key && (!rec.expiresAt || Date.now() < rec.expiresAt)) {
      savedBaseKey = rec.key;
    } else if (typeof safeGet === 'function' && typeof PASS_KEY !== 'undefined') {
      pwd = (safeGet(PASS_KEY) || '').trim();
    }
  }
  if (!pwd && !savedBaseKey) return null;
  return await decryptBriefPayload(doc.crypto, pwd, savedBaseKey);
}

async function _fetchVaultJson(key, relPath, encryptedPrivate) {
  if (VAULT_CACHE[key]) return VAULT_CACHE[key];
  if (!_isHttpOrigin()) return null;
  if (VAULT_CACHE.inflight[key]) return VAULT_CACHE.inflight[key];
  const p = (async () => {
    try {
      const res = await fetch(relPath + '?v=34', { cache: 'no-cache' });
      if (!res || !res.ok) return null;
      const raw = await res.json();
      if (encryptedPrivate && raw && raw.encrypted) {
        const plain = await _decryptCompanionVault(raw);
        if (!plain) return null;
        VAULT_CACHE[key] = plain;
        return plain;
      }
      VAULT_CACHE[key] = raw;
      return raw;
    } catch (_) {
      return null;
    } finally {
      delete VAULT_CACHE.inflight[key];
    }
  })();
  VAULT_CACHE.inflight[key] = p;
  return p;
}

async function ensureTwinAtlas() {
  return await _fetchVaultJson('twinAtlas', './data/static_twin_atlas.json', false);
}
async function ensureCpaEvidence() {
  return await _fetchVaultJson('cpaEvidence', './data/static_fundamental_evidence.json', false);
}
async function ensureCorpusSentiment() {
  return await _fetchVaultJson('corpusSentiment', './data/static_corpus_sentiment.json', false);
}
async function ensureForensicsVault() {
  if (typeof isPrivateLocked === 'function' && isPrivateLocked()) return null;
  return await _fetchVaultJson('forensics', './data/vault_forensics.json', true);
}
async function ensureRedteam200Vault() {
  if (typeof isPrivateLocked === 'function' && isPrivateLocked()) return null;
  const v = await _fetchVaultJson('redteam200', './data/vault_redteam200.json', true);
  if (v && Array.isArray(v.items) && v.items.length) {
    const mp = { ...(STATE.redteamMap || {}) };
    const n2c = { ...(STATE.nameToCode || {}) };
    v.items.forEach(it => {
      if (it && it.code6) {
        mp[it.code6] = it;
        if (it.name) n2c[String(it.name).replace(/\s+/g, '')] = it.code6;
      }
    });
    STATE.redteamMap = mp;
    STATE.nameToCode = n2c;
  }
  return v;
}

async function ensureMasterCorpusVault() {
  if (window.__MASTER_CORPUS__) return window.__MASTER_CORPUS__;
  if (typeof isPrivateLocked === 'function' && isPrivateLocked()) return null;
  return await _fetchVaultJson('masterCorpus', './data/vault_master_corpus.json', true);
}

function clearPrivateVaultCaches() {
  VAULT_CACHE.forensics = null;
  VAULT_CACHE.redteam200 = null;
  VAULT_CACHE.masterCorpus = null;
}

/* ================= 1. Tab 1：十年语料情绪温度计 & 弱势股/FTD 精简条 ================= */
function renderOverviewSentimentBar() {
  const el = $('ovSentimentBar');
  if (!el) return;
  const d = STATE.data || {};
  const sv = d.static_vaults || {};
  const sn = sv.sentiment_now || {};
  const man = sv.manifest || {};
  const tm = d.tao_mid_monitor || {};
  const tk = tm.turkey_diffusion || {};
  if (!sn.pub_date && !man.twin_atlas_ready && !man.corpus_ready) {
    el.classList.add('hidden');
    return;
  }
  el.classList.remove('hidden');

  const zoneCls = sn.zone === 'FREEZE' ? 'b-green' : (sn.zone === 'BOILING' ? 'b-red-solid' : (sn.zone === 'WARM' ? 'b-warn' : 'b-brand'));
  const compTxt = sn.composite != null ? (Number(sn.composite) >= 0 ? '+' : '') + Number(sn.composite).toFixed(2) : '—';
  const ma10Txt = sn.ma10 != null ? (Number(sn.ma10) >= 0 ? '+' : '') + Number(sn.ma10).toFixed(2) : '—';
  const cpaTag = man.cpa_count
    ? `<span class="badge ${man.cpa_complete ? 'b-green' : 'b-brand'}" style="margin:0;">🧾 CPA穿透 ${man.cpa_count}/${man.cpa_target || 1050}${man.cpa_complete ? '✓' : '…'}</span>`
    : '';
  const twinTag = man.twin_cases
    ? `<span class="badge b-purple" style="margin:0;">🧬 十年孪生库 ${man.twin_cases}例</span>`
    : '';
  const rtTag = man.redteam200_count
    ? `<span class="badge b-warn" style="margin:0;">🛡️ 红队 ${man.redteam200_count}股</span>`
    : '';

  let expandHtml = '';
  if (VAULT_CACHE.ovSentExpanded) {
    const cs = VAULT_CACHE.corpusSentiment;
    if (!cs) {
      expandHtml = `<div class="empty" style="padding:14px;">正在按需加载十年情绪曲线与题材生命周期…</div>`;
    } else {
      const r90 = (cs.sentiment_thermometer && cs.sentiment_thermometer.recent_90d) || [];
      const w10 = (cs.sentiment_thermometer && cs.sentiment_thermometer.weekly_10y) || [];
      const pts = r90.length >= 15 ? r90 : w10.slice(-90);
      expandHtml = _renderSentimentSparkSVG(pts)
        + `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-top:6px;font-size:0.78125rem;" class="sub">`
        + `<span>冰点买区(≤-1.25)：历史多周期显著正超额 · 沸点戒区(≥+1.25)或≥3博主扎堆看多：T+60胜率降至39.6%</span>`
        + `<button class="mini-action-btn" onclick="openChartEyeModal()">🖼️ 查看228张超清图表眼</button>`
        + `</div>`;
    }
  }

  el.innerHTML = `<div class="card vault-strip-card">`
    + `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">`
    + `<div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">`
    + `<b style="font-size:0.84375rem;">🌡️ 十年大师语料情绪温度计</b>`
    + `<span class="badge ${zoneCls}" style="margin:0;">${esc(sn.zone_label || '中性')}</span>`
    + `<span class="mono" style="font-size:0.8125rem;">综合 <b>${compTxt}</b> · 10日均 <b>${ma10Txt}</b></span>`
    + `<span class="sub" style="font-size:0.78125rem;">(冰点≤-1.25 / 沸点≥+1.25 · ${esc(sn.pub_date || '')})</span>`
    + `</div>`
    + `<div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">`
    + cpaTag + twinTag + rtTag
    + `<button class="mini-action-btn" onclick="toggleOverviewSentimentChart()">${VAULT_CACHE.ovSentExpanded ? '收起90日曲线 ▴' : '展开90日曲线 ▾'}</button>`
    + `</div>`
    + `</div>`
    + (sn.quote ? `<div class="sub" style="font-size:0.78125rem;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">💬 语料摘录：${esc(sn.quote)}</div>` : '')
    + (tk && tk.warning ? `<div class="sub" style="font-size:0.78125rem;margin-top:3px;color:var(--warn);">⚠️ 弱势股投机扩散预警（十年41次实证：43.9%触发20日>5%回调）</div>` : '')
    + expandHtml
    + `</div>`;
}

function _renderSentimentSparkSVG(rows) {
  if (!rows || !rows.length) return '<div class="empty">暂无情绪序列</div>';
  const W = 680, H = 112, pL = 32, pR = 12, pT = 12, pB = 20;
  const vals = rows.map(r => (r.composite_sentiment != null ? Number(r.composite_sentiment) : 0));
  const ma10 = rows.map(r => (r.composite_10d_ma != null ? Number(r.composite_10d_ma) : null));
  const yMin = -2.2, yMax = 2.2;
  const xAt = i => pL + (i / Math.max(1, rows.length - 1)) * (W - pL - pR);
  const yAt = v => pT + (1 - (Math.max(yMin, Math.min(yMax, v)) - yMin) / (yMax - yMin)) * (H - pT - pB);

  const yBoil = yAt(1.25), yZero = yAt(0), yFreeze = yAt(-1.25);
  let barHtml = '';
  const bw = Math.max(2, ((W - pL - pR) / rows.length) * 0.65);
  vals.forEach((v, i) => {
    const x = xAt(i) - bw / 2;
    const y0 = yZero, y1 = yAt(v);
    const col = v >= 1.25 ? 'var(--up)' : (v <= -1.25 ? '#10b981' : (v >= 0 ? 'rgba(225,29,72,0.42)' : 'rgba(16,185,129,0.42)'));
    barHtml += `<rect x="${x.toFixed(1)}" y="${Math.min(y0, y1).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, Math.abs(y1 - y0)).toFixed(1)}" fill="${col}"/>`;
  });
  let path = '';
  ma10.forEach((v, i) => {
    if (v == null) return;
    path += (path ? 'L' : 'M') + `${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`;
  });
  const firstD = (rows[0].pub_date || rows[0].week_end || '').slice(5);
  const midD = (rows[Math.floor(rows.length / 2)].pub_date || rows[Math.floor(rows.length / 2)].week_end || '').slice(5);
  const lastD = (rows[rows.length - 1].pub_date || rows[rows.length - 1].week_end || '').slice(5);
  return `<div style="margin-top:8px;background:var(--surface-2);border:1px solid var(--border);border-radius:10px;padding:6px 8px;">`
    + `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">`
    + `<rect x="${pL}" y="${pT}" width="${W - pL - pR}" height="${(yBoil - pT).toFixed(1)}" fill="rgba(225,29,72,0.08)"/>`
    + `<rect x="${pL}" y="${yFreeze.toFixed(1)}" width="${W - pL - pR}" height="${(H - pB - yFreeze).toFixed(1)}" fill="rgba(16,185,129,0.09)"/>`
    + `<line x1="${pL}" y1="${yBoil.toFixed(1)}" x2="${W - pR}" y2="${yBoil.toFixed(1)}" stroke="var(--up)" stroke-width="0.9" stroke-dasharray="3,3" opacity="0.7"/>`
    + `<line x1="${pL}" y1="${yZero.toFixed(1)}" x2="${W - pR}" y2="${yZero.toFixed(1)}" stroke="var(--border-strong)" stroke-width="0.8"/>`
    + `<line x1="${pL}" y1="${yFreeze.toFixed(1)}" x2="${W - pR}" y2="${yFreeze.toFixed(1)}" stroke="#10b981" stroke-width="0.9" stroke-dasharray="3,3" opacity="0.7"/>`
    + barHtml
    + (path ? `<path d="${path}" fill="none" stroke="var(--brand)" stroke-width="1.8"/>` : '')
    + `<text x="2" y="${(yBoil + 3).toFixed(1)}" font-size="8.5" fill="var(--up)" font-family="var(--mono)">+1.25</text>`
    + `<text x="6" y="${(yZero + 3).toFixed(1)}" font-size="8.5" fill="var(--sub)" font-family="var(--mono)">0.0</text>`
    + `<text x="2" y="${(yFreeze + 3).toFixed(1)}" font-size="8.5" fill="#10b981" font-family="var(--mono)">-1.25</text>`
    + `<text x="${pL}" y="${H - 4}" font-size="8.5" fill="var(--sub)" font-family="var(--mono)">${esc(firstD)}</text>`
    + `<text x="${(W / 2).toFixed(1)}" y="${H - 4}" text-anchor="middle" font-size="8.5" fill="var(--sub)" font-family="var(--mono)">${esc(midD)}</text>`
    + `<text x="${W - pR}" y="${H - 4}" text-anchor="end" font-size="8.5" fill="var(--sub)" font-family="var(--mono)">${esc(lastD)}</text>`
    + `</svg></div>`;
}

async function toggleOverviewSentimentChart() {
  VAULT_CACHE.ovSentExpanded = !VAULT_CACHE.ovSentExpanded;
  renderOverviewSentimentBar();
  if (VAULT_CACHE.ovSentExpanded && !VAULT_CACHE.corpusSentiment) {
    await ensureCorpusSentiment();
    renderOverviewSentimentBar();
  }
}

/* ================= 2. Tab 3：个人错题指纹实时预检条 + CPA/孪生微徽章 ================= */
function renderBoshiPreFlightBar(list) {
  const el = $('boshiPreFlightBar');
  if (!el) return;
  const d = STATE.data || {};
  const reg = d.regime || {};
  const rows = Array.isArray(list) ? list : [];
  const cap = Number(reg.env_pos_cap_pct ?? 40);
  const fp10Red = cap <= 20;
  const fp03Cnt = rows.filter(r => r.fp03_ext_warn).length;
  const fp05Cnt = rows.filter(r => r.fp05_chase_warn).length;
  const lowExtCnt = rows.filter(r => r.low_ext_vcp || r.blt_ideal_entry).length;
  const mismatchCnt = rows.filter(r => r.cpa_tang_mismatch).length;

  el.innerHTML = `<div class="preflight-bar">`
    + `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">`
    + `<b>🛡️ 错题指纹买前预检</b>`
    + (fp10Red
      ? `<span class="chip-pill bad">⛔ FP10大盘红灯(上限${cap}%·禁新开进攻仓)</span>`
      : `<span class="chip-pill ok">🟢 FP10大盘门禁放行(上限${cap}%)</span>`)
    + `<span class="chip-pill ok" title="专项2十年实证：低乖离真VCP单次期望+1.26%(盈亏比3.43)，远胜盲目追破(-0.81%)">✨ 低乖离/BLT优选 ${lowExtCnt}只</span>`
    + (fp03Cnt ? `<span class="chip-pill warn" title="专项1个人实盘FP03：偏离MA20>5%追涨命中23/33笔左尾大亏">⚠️ FP03高乖离(>5%) ${fp03Cnt}只</span>` : '')
    + (fp05Cnt ? `<span class="chip-pill warn">⚡ FP05日内脉冲(>5%) ${fp05Cnt}只</span>` : '')
    + (mismatchCnt ? `<span class="chip-pill bad">🚨 CPA推翻机械绿牌 ${mismatchCnt}只</span>` : '')
    + `</div>`
    + `<button class="mini-action-btn ${VAULT_CACHE.lowExtOnly ? 'active-btn' : ''}" onclick="toggleLowExtFilter()">${VAULT_CACHE.lowExtOnly ? '✓ 已隐藏FP03高乖离' : '过滤FP03高乖离'}</button>`
    + `</div>`;
}

function toggleLowExtFilter() {
  VAULT_CACHE.lowExtOnly = !VAULT_CACHE.lowExtOnly;
  if (typeof renderBoshi === 'function') renderBoshi();
}

function _cpaTwinBadgesHtml(r) {
  if (!r) return '';
  const bits = [];
  if (r.cpa_grade) {
    const g = String(r.cpa_grade).toUpperCase();
    const cls = r.cpa_tang_mismatch ? 'b-red-solid' : (g === 'A' ? 'b-green' : ((g === 'D' || g === 'F') ? 'b-red-solid' : (g === 'C' ? 'b-warn' : 'b-brand')));
    const lbl = r.cpa_tang_mismatch ? `⚠️绿牌失真·CPA ${g}(${r.cpa_score ?? ''})` : `🧾CPA ${g}${r.cpa_score != null ? '(' + r.cpa_score + ')' : ''}`;
    bits.push(`<span class="badge ${cls}" style="cursor:pointer;" title="点击直达CPA财报与筹码8维穿透" onclick="event.stopPropagation();openForensicDrawerTab('${_jsArg(r.code6)}','${_jsArg(r.name)}','cpa')">${esc(lbl)}</span>`);
  }
  if (r.twin_win_60d != null) {
    const w = Number(r.twin_win_60d);
    const cls = w >= 55 ? 'b-green' : (w < 40 ? 'b-warn' : 'b-purple');
    bits.push(`<span class="badge ${cls}" style="cursor:pointer;" title="十年65,779无偏样本相似结构60日胜率（点开看最像牛股vs失败孪生）" onclick="event.stopPropagation();openForensicDrawerTab('${_jsArg(r.code6)}','${_jsArg(r.name)}','twin')">🧬孪生胜率${w.toFixed(0)}%</span>`);
  }
  if (r.low_ext_vcp) {
    bits.push(`<span class="badge b-green" title="专项2实证最优形态：低乖离真VCP（期望+1.26% / 盈亏比3.43）">🎯低乖离VCP</span>`);
  } else if (r.fp03_ext_warn) {
    bits.push(`<span class="badge b-warn" title="命中个人错题指纹FP03（偏离MA20>+5%追涨，占23/33笔左尾大亏）">⚠️FP03高乖离</span>`);
  }
  if (r.base_late_warn) {
    bits.push(`<span class="badge b-red-solid" title="专项2实证：70%超级牛股在第5-6基底见顶，见顶后半年中位回撤-56.7%">🚩第${r.base_number}基底高危</span>`);
  }
  return bits.join('');
}

function openForensicDrawerTab(code6, name, tabKey) {
  if (typeof openChartDrawer === 'function') {
    openChartDrawer(code6, name, '', null, false, tabKey);
  }
}

/* ================= 3. 统一 5 页签「个股全景法医抽屉」子内容渲染 ================= */
function _scaleStockForTwin(meta, specs, medians, iqrs) {
  const r = meta || {};
  const rawMap = {
    circ_mv_yi: r.circ_mv_yi,
    pe_seasonal: r.pe_seasonal != null ? r.pe_seasonal : r.pe_ttm,
    pe_4q_vs_seasonal_ratio: (r.pe_4q && r.pe_seasonal && r.pe_seasonal > 0) ? (r.pe_4q / r.pe_seasonal) : null,
    ps_ttm: r.ps_ttm,
    vol_ratio_30w_tdadj: r.bo_vol_ratio != null ? r.bo_vol_ratio : r.vol_ratio_50d,
    close_vs_ma30w_pct: r.ext_wma30_pct != null ? r.ext_wma30_pct : r.ext_ma20_pct,
    rs_120_pct: r.rps120,
    pos_52w_pct: null,
    vcp_last_depth: r.tight15_pct != null ? r.tight15_pct : r.wk_amp_pct,
    q_rev_yoy: r.q_sales_yoy,
    q_ded_np_yoy: r.sq_dedt_yoy,
    im_q: r.inc_margin_pct,
    non_recurring_ratio: null,
    contract_liab_yoy: r.contract_liab_yoy,
    code33_score: r.code33,
    fund_float_ratio: r.fund_pct,
    seo_within_180d: r.stine_supply_veto ? 1 : 0
  };
  return specs.map((sp, i) => {
    let val = rawMap[sp.name];
    if (val == null || isNaN(Number(val))) return null;
    let x = Number(val);
    if (sp.clip_lo != null) x = Math.max(Number(sp.clip_lo), x);
    if (sp.clip_hi != null) x = Math.min(Number(sp.clip_hi), x);
    if (sp.transform === 'log1p') x = Math.log1p(Math.max(0, x));
    else if (sp.transform === 'inv_pe') x = x > 0 ? (100 / x) : 0;
    const med = medians[i] || 0;
    const iqr = (iqrs[i] && Math.abs(iqrs[i]) > 1e-9) ? iqrs[i] : 1;
    return Math.max(-4, Math.min(4, (x - med) / iqr));
  });
}

function _runBrowserTwinMatch(code6, meta, atlas) {
  const m = atlas && atlas.matcher;
  const cards = (atlas && atlas.casebook_cards) || [];
  if (!m || !m.feature_specs || !cards.length) return null;
  const specs = m.feature_specs;
  const meds = (m.scaler && m.scaler.medians) || [];
  const iqrs = (m.scaler && m.scaler.iqrs) || [];
  const weights = specs.map(s => Number(s.weight || 1));
  const qv = _scaleStockForTwin(meta, specs, meds, iqrs);
  const qValid = qv.filter(x => x != null).length;
  const ind = String((meta && meta.industry) || '');

  function distFn(pv, sameSec) {
    let num = 0, den = 0, used = 0;
    for (let i = 0; i < Math.min(qv.length, pv.length, weights.length); i++) {
      if (qv[i] == null || pv[i] == null) continue;
      const d = qv[i] - pv[i];
      num += weights[i] * d * d;
      den += weights[i];
      used++;
    }
    if (used < 2 || den <= 0) return { d: 999, used };
    let dist = Math.sqrt(num / den);
    if (sameSec) dist *= 0.88;
    return { d: dist, used };
  }

  let unbiased = null;
  if (qValid >= 3 && Array.isArray(m.pool) && m.pool.length) {
    const scored = [];
    for (let i = 0; i < m.pool.length; i++) {
      const row = m.pool[i];
      const res = distFn(row.v || [], !!ind && ind === row.s);
      if (res.used >= 3) scored.push({ d: res.d, row });
    }
    scored.sort((a, b) => a.d - b.d);
    const top = scored.slice(0, 45).map(x => x.row);
    if (top.length >= 10) {
      const r60 = top.map(x => x.r60).filter(x => x != null).sort((a, b) => a - b);
      const mae = top.map(x => x.mae).filter(x => x != null).sort((a, b) => a - b);
      unbiased = {
        n: top.length,
        win60: r60.length ? +(r60.filter(x => x > 0).length / r60.length * 100).toFixed(1) : null,
        med60: r60.length ? +Number(r60[Math.floor(r60.length / 2)]).toFixed(1) : null,
        medMae: mae.length ? +Number(mae[Math.floor(mae.length / 2)]).toFixed(1) : null
      };
    }
  }

  // 匹配 480 法医案卷：最相似 2 超级牛股 + 2 失败孪生
  const winners = [], losers = [];
  cards.forEach(cd => {
    const sameSec = !!ind && ind === cd.sw_l1;
    let scoreD = 50;
    if (qValid >= 2) {
      const cv = _scaleStockForTwin({
        circ_mv_yi: cd.circ_mv_yi,
        pe_seasonal: cd.pe_seasonal,
        pe_4q: cd.pe_4q,
        bo_vol_ratio: cd.vol_ratio_30w,
        inc_margin_pct: cd.im_q,
        rps120: cd.role === 'SUPERSTOCK' ? 88 : 75
      }, specs, meds, iqrs);
      scoreD = distFn(cv, sameSec).d;
    } else if (sameSec) {
      scoreD = 1.0;
    }
    if (cd.role === 'SUPERSTOCK') winners.push({ d: scoreD, cd });
    else losers.push({ d: scoreD, cd });
  });
  winners.sort((a, b) => a.d - b.d);
  losers.sort((a, b) => a.d - b.d);
  return {
    unbiased,
    topWinners: winners.slice(0, 2).map(x => x.cd),
    topLosers: losers.slice(0, 2).map(x => x.cd)
  };
}

function renderDrawerCpaPanel(code6) {
  const cpa = VAULT_CACHE.cpaEvidence;
  if (!cpa) {
    ensureCpaEvidence().then(() => { if (STATE.chart.open && STATE.chart.tab === 'cpa') renderChartDrawer(); });
    return `<div class="empty">正在按需加载专项 3 CPA 财报与筹码穿透底库…</div>`;
  }
  const rec = cpa.by_code6 && cpa.by_code6[code6];
  const covNote = `<div class="sub" style="font-size:0.78125rem;margin-bottom:8px;">专项3 CPA三层穿透覆盖 <b>${cpa.coverage_count}/${cpa.target_count}</b> 只${cpa.complete ? '（已全量合龙✓）' : '（后台续跑合龙中，完成后热插拔扩至全千股）'}</div>`;
  if (!rec) {
    return covNote + `<div class="rt-sec"><h4>🧾 暂未收录该股 CPA 穿透档案</h4>`
      + `<div class="sub">当前标的 (${esc(code6)}) 尚未进入已落盘的 ${cpa.coverage_count} 只批次中，待专项 3 全量 1,050 股跑完后将自动热插拔覆盖。</div></div>`;
  }
  const gCls = rec.grade === 'A' ? 'b-green' : ((rec.grade === 'D' || rec.grade === 'F') ? 'b-red-solid' : (rec.grade === 'C' ? 'b-warn' : 'b-brand'));
  const kn = rec.key_nums || {};
  const dimLabels = {
    d1_inventory: 'D1 存货与周转', d2_receivables: 'D2 应收与现金流', d3_backlog: 'D3 合同负债/在单',
    d4_operating_leverage: 'D4 扣非/经营杠杆', d5_cip_depreciation: 'D5 在建/折旧拐点',
    d6_rd_and_hidden_debt: 'D6 研发与隐债', d7_insider_trading: 'D7 高管增减持/回购', d8_dilution_veto: 'D8 定增解禁否决'
  };
  const tagsHtml = (Array.isArray(rec.tags) && rec.tags.length)
    ? `<div class="chip-tag-row" style="margin-top:6px;">${rec.tags.map(t => `<span class="chip-pill">${esc(t)}</span>`).join('')}</div>`
    : '';
  const vrHtml = (Array.isArray(rec.veto_reasons) && rec.veto_reasons.length)
    ? `<div class="viol-box" style="margin:6px 0;">⛔ 核心扣分/否决线索：${esc(rec.veto_reasons.join('；'))}</div>`
    : '';
  const dimsHtml = Object.entries(rec.dims || {}).map(([dk, dv]) => {
    const sig = String(dv.signal || '').toUpperCase();
    const sCls = (sig.includes('PASS') || sig.includes('POS') || sig.includes('BULL') || sig.includes('CLEAN')) ? 'ok'
      : ((sig.includes('VETO') || sig.includes('RED') || sig.includes('FAIL') || sig.includes('RISK')) ? 'bad' : 'warn');
    return `<div class="cpa-dim-row">`
      + `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:2px;">`
      + `<b>${esc(dimLabels[dk] || dk)}</b>`
      + `<span class="chip-pill ${sCls}">${esc(sig || 'NEUTRAL')}${dv.conf ? ' · 置信' + esc(dv.conf) : ''}</span>`
      + `</div>`
      + (dv.ev ? `<div class="sub" style="font-size:0.78125rem;line-height:1.45;">${esc(dv.ev)}</div>` : '')
      + `</div>`;
  }).join('');

  return covNote
    + `<div class="rt-sec" style="border-left:3px solid ${rec.grade === 'A' ? 'var(--down)' : ((rec.grade === 'C' || rec.grade === 'D' || rec.grade === 'F') ? 'var(--up)' : 'var(--brand)')};">`
    + `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px;">`
    + `<b>🧾 CPA 终审裁决：<span class="badge ${gCls}">${esc(rec.grade)}级 · ${rec.score ?? '—'}分</span> <span class="badge b-purple">B轨 ${esc(rec.verdict)}</span></b>`
    + `<span class="sub mono" style="font-size:0.78125rem;">置信:${esc(rec.confidence)} · 财报日:${esc(rec.ann_date || '—')}</span>`
    + `</div>`
    + `<div style="font-size:0.8125rem;line-height:1.55;">${esc(rec.summary || '')}</div>`
    + tagsHtml
    + `</div>`
    + vrHtml
    + `<div class="rt-score-grid">`
    + `<div class="stat-pill"><span>季调PE / 4Q</span><b class="mono">${kn.pe_seasonal ?? '—'} / ${kn.pe_4q_dedt ?? '—'}</b></div>`
    + `<div class="stat-pill"><span>扣非单季同比</span><b class="mono ${pCls(kn.dedt_q_yoy)}">${kn.dedt_q_yoy != null ? (kn.dedt_q_yoy >= 0 ? '+' : '') + kn.dedt_q_yoy + '%' : '—'}</b></div>`
    + `<div class="stat-pill"><span>合同负债同比</span><b class="mono ${pCls(kn.cl_adv_yoy)}">${kn.cl_adv_yoy != null ? (kn.cl_adv_yoy >= 0 ? '+' : '') + kn.cl_adv_yoy + '%' : '—'}</b></div>`
    + `<div class="stat-pill"><span>非经占比/质押</span><b class="mono">${kn.non_rec_ratio_ttm ?? '—'}% / ${kn.pledge_ratio ?? '—'}%</b></div>`
    + `</div>`
    + `<div class="cpa-dims-wrap">${dimsHtml}</div>`;
}

function renderDrawerTwinPanel(code6, smeta) {
  const atlas = VAULT_CACHE.twinAtlas;
  if (!atlas) {
    ensureTwinAtlas().then(() => { if (STATE.chart.open && STATE.chart.tab === 'twin') renderChartDrawer(); });
    return `<div class="empty">正在按需加载专项 2 十年超级牛股与失败孪生库 (480例 + 65,779无偏信号)…</div>`;
  }
  const mres = _runBrowserTwinMatch(code6, smeta, atlas);
  const tax = atlas.gemini_taxonomy || {};
  const ub = mres && mres.unbiased;

  const renderCaseCard = (cd, isWin) => `<div class="rt-sec" style="border-left:3px solid ${isWin ? '#10b981' : 'var(--up)'};">`
    + `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;">`
    + `<b>${isWin ? '🏆 超级牛股' : '💀 失败孪生'} · ${esc(cd.name)} <span class="mono sub">${esc(cd.code)}</span></b>`
    + `<span class="badge ${isWin ? 'b-green' : 'b-red-solid'}" style="margin:0;">${isWin ? '+' + Math.round(cd.max_gain_pct || 0) + '%主升' : (cd.fwd_ret_180d_pct != null ? cd.fwd_ret_180d_pct + '%(180d)' : '失败')}</span>`
    + `</div>`
    + `<div class="sub mono" style="font-size:0.75rem;margin-bottom:4px;">${esc(cd.sw_l1)} · 启动${esc(cd.launch_date)} · 市值${cd.circ_mv_yi ?? '—'}亿 · 季调PE ${cd.pe_seasonal ?? '—'}x · ${esc(cd.vcp_footprint || '—')}</div>`
    + `<div style="font-size:0.8125rem;margin-bottom:3px;"><b>类型：</b><span class="badge ${isWin ? 'b-brand' : 'b-warn'}" style="margin:0;">${esc(cd.archetype || '—')}</span> ${esc(cd.one_line || '')}</div>`
    + `<div class="sub" style="font-size:0.78125rem;line-height:1.45;"><b>📌 ${isWin ? '见顶/卖点复盘' : '致死原因'}：</b>${esc(cd.top_or_death || cd.lesson || '')}</div>`
    + `</div>`;

  const topDeaths = (tax.failed_twin_death_causes || []).slice(0, 4).map(x => `${x.name}(${x.count}例)`).join(' · ');

  return `<div class="rt-score-grid">`
    + `<div class="stat-pill"><span>相似无偏样本</span><b class="mono">${ub ? ub.n + '笔' : '行业对照'}</b></div>`
    + `<div class="stat-pill"><span>60日历史胜率</span><b class="mono ${ub && ub.win60 >= 50 ? 'up' : 'down'}">${ub && ub.win60 != null ? ub.win60 + '%' : (smeta && smeta.twin_win_60d != null ? smeta.twin_win_60d + '%' : '—')}</b></div>`
    + `<div class="stat-pill"><span>60日中位收益</span><b class="mono ${pCls(ub && ub.med60)}">${ub && ub.med60 != null ? (ub.med60 >= 0 ? '+' : '') + ub.med60 + '%' : '—'}</b></div>`
    + `<div class="stat-pill"><span>中位最大回撤</span><b class="mono down">${ub && ub.medMae != null ? ub.medMae + '%' : '—'}</b></div>`
    + `</div>`
    + `<div class="sub" style="font-size:0.78125rem;margin-bottom:8px;">⚠️ 十年规律提示：<b>70% 超级牛股在第 5–6 基底见顶</b>、见顶后半年中位腰斩 <b>-56.7%</b>；失败孪生高频死因：${esc(topDeaths)}</div>`
    + (mres ? mres.topWinners.map(cd => renderCaseCard(cd, true)).join('') + mres.topLosers.map(cd => renderCaseCard(cd, false)).join('') : '<div class="empty">特征不足，无法匹配孪生案例</div>');
}

function renderDrawerRedteamPanel(code6) {
  if (typeof isPrivateLocked === 'function' && isPrivateLocked()) {
    return `<div class="rt-sec"><h4>🔒 红队核心五问属私密端到端加密库</h4>`
      + `<div class="sub" style="margin-bottom:8px;">解锁一次个人访问口令即可查看全站 202 只活跃标的四智能体三视角红队底稿与核心五问。</div>`
      + `<button class="mini-action-btn" onclick="closeChartDrawer();switchTab('portfolio')">前往「实盘持仓」解锁 ›</button></div>`;
  }
  let rt = STATE.redteamMap && STATE.redteamMap[code6];
  if (!rt && !VAULT_CACHE.redteam200) {
    ensureRedteam200Vault().then(() => { if (STATE.chart.open && STATE.chart.tab === 'redteam') renderChartDrawer(); });
    return `<div class="empty">正在按需解密专项 5 全站 202 股红队尽调库…</div>`;
  }
  rt = STATE.redteamMap && STATE.redteamMap[code6];
  if (!rt) {
    return `<div class="rt-sec"><h4>🛡️ 该标的未入选当前 202 只活跃红队池</h4><div class="sub">覆盖范围为全部实盘持仓 + 双引擎候选 + 成交额前排 + 天阶防守池共 202 只标的。</div></div>`;
  }
  return _buildRedteamDetailBodyHtml(rt);
}

function _buildRedteamDetailBodyHtml(rt) {
  const gateCls = rt.audit_gate === 'Pass' ? 'b-green' : (rt.audit_gate === 'Veto' ? 'b-red-solid' : 'b-warn');
  const q5List = [
    ['Q1 增长真驱动', rt.q1_growth_driver],
    ['Q2 核心证伪/杀逻辑', rt.q2_kill_thesis],
    ['Q3 下一关键验证点', rt.q3_next_checkpoint],
    ['Q4 适配交易轨道', rt.q4_trade_track],
    ['Q5 强制复核触发器', rt.q5_recheck_trigger]
  ].filter(x => x[1]);

  return `<div style="display:flex;flex-wrap:wrap;gap:5px;align-items:center;margin-bottom:8px;">`
    + `<span class="badge ${gateCls}" style="margin:0;">${esc(rt.audit_badge || rt.audit_gate)}</span>`
    + (rt.track ? `<span class="badge b-brand" style="margin:0;">${esc(rt.track)}</span>` : '')
    + `<span class="badge b-purple" style="margin:0;">${esc(rt.account_pool || rt.priority || '')}</span>`
    + (rt.it_factor ? `<span class="badge b-green" style="margin:0;">IT因子:${esc(rt.it_factor)}</span>` : '')
    + `</div>`
    + `<div class="rt-score-grid">`
    + `<div class="stat-pill"><span>综合总分</span><b class="mono ${rt.total_score >= 70 ? 'up' : (rt.total_score < 50 ? 'down' : '')}">${rt.total_score} / 100</b></div>`
    + `<div class="stat-pill"><span>壁垒(35)</span><b class="mono">${rt.score_biz}</b></div>`
    + `<div class="stat-pill"><span>催化(30)</span><b class="mono">${rt.score_cat}</b></div>`
    + `<div class="stat-pill"><span>结构(35)</span><b class="mono">${rt.score_tech}</b></div>`
    + `</div>`
    + `<div class="rt-sec"><h4>📌 估值边界与铁血止损红线</h4>`
    + `<div>现价 <b class="mono">¥${rt.close ?? '—'}</b> · 市值/规模 <b>${esc(rt.mv_or_scale || '—')}</b></div>`
    + `<div>PE(10Y) <b class="mono">${esc(rt.pe_txt || '—')}</b> · PB <b class="mono">${esc(rt.pb_txt || '—')}</b> · RPS <b class="mono">${esc(rt.rps_txt || '—')}</b></div>`
    + `<div style="margin-top:4px;">🛑 <b>铁血硬止损：</b><span class="up"><b>${esc(rt.hard_stop || '—')}</b></span></div>`
    + (rt.valuation_band ? `<div>🎯 <b>估值安全垫/空间：</b>${esc(rt.valuation_band)}</div>` : '')
    + (rt.holding_action ? `<div style="margin-top:5px;padding-top:5px;border-top:1px dashed var(--border);">🔪 <b>实战操作指令：</b><b>${esc(rt.holding_action)}</b></div>` : '')
    + `</div>`
    + (q5List.length
      ? `<div class="rt-sec" style="border-left:3px solid var(--purple);"><h4>🧭 机构级核心五问（Core 5 Questions）</h4>`
        + q5List.map(([k, v]) => `<div style="margin-bottom:4px;"><b>${esc(k)}：</b>${esc(v)}</div>`).join('')
        + `</div>`
      : '')
    + (rt.audit_note ? `<div class="rt-sec"><h4>🟢 视角 A：唐朝 + CPA 财务排雷穿透</h4><div>${esc(rt.audit_note)}</div></div>` : '')
    + (rt.catalyst_note ? `<div class="rt-sec"><h4>🔵 视角 B：核心物理量与近 60 日真实催化</h4><div>${esc(rt.catalyst_note)}</div></div>` : '')
    + (rt.redteam_note ? `<div class="rt-sec" style="border-left:3px solid var(--up);"><h4>🔴 视角 C：独立红队做空与致命证伪点</h4><div>${esc(rt.redteam_note)}</div></div>` : '');
}

/* ================= 4. Tab 5：6 年 487 笔实盘法医实验室（AES-GCM 解密懒加载） ================= */
function renderForensicsLabBox() {
  const el = $('forensicsLabBox');
  if (!el) return;
  if (typeof isPrivateLocked === 'function' && isPrivateLocked()) {
    el.innerHTML = '';
    el.classList.add('hidden');
    return;
  }
  el.classList.remove('hidden');
  const vf = VAULT_CACHE.forensics;
  if (!vf) {
    el.innerHTML = `<div class="card" style="margin-bottom:11px;">`
      + `<div class="card-hd" style="margin-bottom:0;">`
      + `<div class="card-title">🔬 个人 6 年 487 笔左尾法医 & T+1 反事实实验室</div>`
      + `<button class="mini-action-btn" onclick="loadAndRenderForensicsLab()">🔓 按需解密加载 (487笔 / 12情景 / 62笔回放)</button>`
      + `</div></div>`;
    return;
  }

  const tab = VAULT_CACHE.forensicsTab || 'cf';
  const scope = VAULT_CACHE.forensicsScope || 'ALL_487';
  const cf = vf.counterfactual_comparison || {};
  const scs = cf.scenarios || [];
  const fps = vf.personal_mistake_fingerprints || [];
  const lt33 = vf.left_tail_33_autopsy || [];
  const reps = vf.kline_replays || [];

  let bodyHtml = '';
  if (tab === 'cf') {
    const curves = cf.sampled_nav_curves || {};
    const rowsHtml = scs.map(sc => {
      const s = (sc.scopes && sc.scopes[scope]) || {};
      const isBest = sc.scenario_key === 'S6b_Composite_NoBlindReset' || sc.scenario_key === 'S4b_ONeil_8Week_Pure';
      const isBad = (s.delta_pnl_yuan || 0) < -5000;
      return `<tr class="${isBest ? 'cf-best-row' : (isBad ? 'cf-bad-row' : '')}">`
        + `<td><b>${esc(sc.scenario_name || sc.scenario_key)}</b></td>`
        + `<td class="mono ${pCls(s.sim_net_pnl_yuan)}"><b>${s.sim_net_pnl_yuan != null ? (s.sim_net_pnl_yuan >= 0 ? '+' : '') + Math.round(s.sim_net_pnl_yuan).toLocaleString() : '—'}</b></td>`
        + `<td class="mono ${pCls(s.delta_pnl_yuan)}">${s.delta_pnl_yuan != null ? (s.delta_pnl_yuan >= 0 ? '+' : '') + Math.round(s.delta_pnl_yuan).toLocaleString() : '—'}</td>`
        + `<td class="mono">${s.profit_factor ?? '—'}</td>`
        + `<td class="mono down">${s.max_drawdown_pct != null ? s.max_drawdown_pct + '%' : '—'}</td>`
        + `<td class="mono">${s.left_tail_le8_count ?? '—'}笔</td>`
        + `</tr>`;
    }).join('');
    bodyHtml = `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px;">`
      + `<span class="sub" style="font-size:0.78125rem;">严格考虑 A 股 T+1 锁仓、隔夜跳空、一字跌停封死与印花税/滑点</span>`
      + `<div class="brief-mode-seg">`
      + `<button class="brief-mode-btn ${scope === 'ALL_487' ? 'active' : ''}" onclick="VAULT_CACHE.forensicsScope='ALL_487';renderForensicsLabBox()">全账本 487笔</button>`
      + `<button class="brief-mode-btn ${scope === 'STOCK_290' ? 'active' : ''}" onclick="VAULT_CACHE.forensicsScope='STOCK_290';renderForensicsLabBox()">纯A股 290笔</button>`
      + `<button class="brief-mode-btn ${scope === 'ETF_188' ? 'active' : ''}" onclick="VAULT_CACHE.forensicsScope='ETF_188';renderForensicsLabBox()">纯ETF 188笔</button>`
      + `</div></div>`
      + _renderCounterfactualNavSVG(curves)
      + `<div class="md-tbl-wrap" style="margin-top:8px;"><table class="cf-tbl"><thead><tr><th>反事实纪律情景</th><th>扣费净盈亏(元)</th><th>Δ增厚(元)</th><th>盈利因子</th><th>最大回撤</th><th>≤-8%左尾</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>`;
  } else if (tab === 'fp') {
    bodyHtml = `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>指纹编号</th><th>错题规则名称</th><th>历史命中 / 左尾</th><th>历史胜率 / 净盈亏</th><th>可挽回估算</th><th>硬拦截铁律</th></tr></thead><tbody>`
      + fps.map(fp => {
        const sevCls = fp.severity === 'P0_CRITICAL' ? 'b-red-solid' : (fp.severity === 'P1_HIGH' ? 'b-warn' : 'b-brand');
        return `<tr style="cursor:default;">`
          + `<td><span class="badge ${sevCls}" style="margin-left:0;">${esc(fp.fingerprint_id)}</span></td>`
          + `<td><b class="tbl-nm">${esc(fp.rule_name)}</b></td>`
          + `<td class="mono">${fp.hist_hit_stock_count}笔 <span class="sub">(左尾${fp.hist_hit_lt33_count}/33)</span></td>`
          + `<td class="mono">${fp.hist_hit_win_rate_pct}% / <span class="${pCls(fp.hist_hit_net_pnl_yuan)}">${Math.round(fp.hist_hit_net_pnl_yuan || 0)}元</span></td>`
          + `<td class="mono up"><b>+¥${Math.round(fp.avoidable_loss_est_yuan || 0).toLocaleString()}</b></td>`
          + `<td class="wrap-cell">${esc(fp.action_directive || fp.one_line_mantra || '')}</td>`
          + `</tr>`;
      }).join('')
      + `</tbody></table></div>`;
  } else {
    // 33 左尾解剖 + 62 笔 K 线回放入口（清爽单行对比榜）
    const repById = {};
    reps.forEach(r => { if (r && r.trade_id) repById[r.trade_id] = r; });
    bodyHtml = `<div class="sub" style="font-size:0.8125rem;margin-bottom:8px;">仅 <b>33 笔</b>（11.4%）≤-8% 股票左尾亏掉 <b>-95,259 元（59.2%总亏）</b>，其中 <b>22/33 笔</b> 发生浮亏摊平！点击任意行打开 K 线 B/S 打点回放：</div>`
      + `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>#</th><th>标的 / 代码</th><th>真实亏损</th><th>持仓区间(天数)</th><th>补仓 / S6b可省</th><th>亏损根因与教训</th><th>回放</th></tr></thead><tbody>`
      + lt33.map(t => {
        const hasRep = !!repById[t.trade_id];
        return `<tr class="row-danger" ${hasRep ? `onclick="openVaultReplay('${_jsArg(t.trade_id)}')"` : 'style="cursor:default;"'}>`
          + `<td class="mono sub">#${t.rank_loss}</td>`
          + `<td><b class="tbl-nm">${esc(t.stock_name)}</b> <span class="mono sub">${esc(t.code6)}</span></td>`
          + `<td class="mono down"><b>${t.true_rate_pct}%</b> (${Math.round(t.true_profit)}元)</td>`
          + `<td class="mono sub">${esc(t.open_date)}→${esc(t.close_date)} (${t.hold_days}天)</td>`
          + `<td class="mono">补${t.n_loss_averaging_adds || 0}次 / <b class="up">+¥${Math.round(t.cf_s6_saved_yuan || 0)}</b></td>`
          + `<td class="wrap-cell"><span class="badge b-red-solid" style="margin:0 5px 0 0;">${esc(t.failure_root_cause || '—')}</span>${esc(t.lesson_one_liner || '')}</td>`
          + `<td onclick="event.stopPropagation()">${hasRep ? `<button class="chart-btn" onclick="openVaultReplay('${_jsArg(t.trade_id)}')">🔬回放</button>` : '<span class="sub">—</span>'}</td>`
          + `</tr>`;
      }).join('')
      + `</tbody></table></div>`;
  }

  el.innerHTML = `<div class="card" style="margin-bottom:11px;border-left:4px solid var(--purple);">`
    + `<div class="card-hd" style="flex-wrap:wrap;gap:6px;margin-bottom:9px;">`
    + `<div class="card-title">🔬 个人 6 年 487 笔左尾法医 & T+1 反事实实验室 <span class="badge b-green">S6b +8.45万 / MDD -25.7%</span></div>`
    + `<div class="brief-mode-seg">`
    + `<button class="brief-mode-btn ${tab === 'cf' ? 'active' : ''}" onclick="VAULT_CACHE.forensicsTab='cf';renderForensicsLabBox()">📈 12情景反事实</button>`
    + `<button class="brief-mode-btn ${tab === 'fp' ? 'active' : ''}" onclick="VAULT_CACHE.forensicsTab='fp';renderForensicsLabBox()">🧬 12条错题指纹</button>`
    + `<button class="brief-mode-btn ${tab === 'lt33' ? 'active' : ''}" onclick="VAULT_CACHE.forensicsTab='lt33';renderForensicsLabBox()">💀 33左尾&K线回放</button>`
    + `</div></div>`
    + bodyHtml
    + `</div>`;
}

function _renderCounterfactualNavSVG(curves) {
  const dates = curves && curves.trade_date;
  const base = curves && curves.actual_tzzb_nav;
  const s6 = curves && curves.nav_S6_AssetSplit_Composite;
  const s4 = curves && curves.nav_S4b_ONeil_8Week_Pure;
  const s2 = curves && curves.nav_S2_Staggered_4_8;
  if (!Array.isArray(dates) || dates.length < 5 || !Array.isArray(base)) return '';
  const series = [
    { key: 'base', arr: base, col: '#94a3b8', lbl: '原实盘基准', w: 1.5, dash: '3,2' },
    { key: 's2', arr: s2 || [], col: '#f59e0b', lbl: '交错止损-4%/-8%', w: 1.5, dash: '' },
    { key: 's4', arr: s4 || [], col: '#3b82f6', lbl: '欧奈尔8周锁仓', w: 1.7, dash: '' },
    { key: 's6', arr: s6 || [], col: '#e11d48', lbl: 'S6分资产合体', w: 2.2, dash: '' }
  ].filter(s => s.arr.length === dates.length);
  let yMin = Infinity, yMax = -Infinity;
  series.forEach(s => s.arr.forEach(v => { if (v != null && isFinite(v)) { yMin = Math.min(yMin, v); yMax = Math.max(yMax, v); } }));
  if (!isFinite(yMin) || yMax <= yMin) return '';
  const pad = (yMax - yMin) * 0.08;
  yMin -= pad; yMax += pad;
  const W = 680, H = 148, pL = 38, pR = 14, pT = 14, pB = 22;
  const xAt = i => pL + (i / Math.max(1, dates.length - 1)) * (W - pL - pR);
  const yAt = v => pT + (1 - (v - yMin) / (yMax - yMin)) * (H - pT - pB);
  const paths = series.map(s => {
    let d = '';
    s.arr.forEach((v, i) => { if (v != null) d += (d ? 'L' : 'M') + `${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`; });
    return `<path d="${d}" fill="none" stroke="${s.col}" stroke-width="${s.w}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''}/>`;
  }).join('');
  const y1 = yAt(1.0);
  const leg = series.map(s => `<span><b style="color:${s.col};">━</b> ${esc(s.lbl)} (${Number(s.arr[s.arr.length - 1]).toFixed(2)})</span>`).join('');
  return `<div style="background:var(--surface-2);border:1px solid var(--border);border-radius:10px;padding:7px 9px;">`
    + `<div style="display:flex;flex-wrap:wrap;gap:10px;font-size:0.78125rem;margin-bottom:4px;">${leg}</div>`
    + `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">`
    + (y1 >= pT && y1 <= H - pB ? `<line x1="${pL}" y1="${y1.toFixed(1)}" x2="${W - pR}" y2="${y1.toFixed(1)}" stroke="var(--border-strong)" stroke-width="0.9" stroke-dasharray="3,3"/>` : '')
    + paths
    + `<text x="2" y="${pT + 8}" font-size="8.6" fill="var(--sub)" font-family="var(--mono)">${yMax.toFixed(2)}</text>`
    + `<text x="2" y="${H - pB}" font-size="8.6" fill="var(--sub)" font-family="var(--mono)">${yMin.toFixed(2)}</text>`
    + `<text x="${pL}" y="${H - 5}" font-size="8.6" fill="var(--sub)" font-family="var(--mono)">${esc(dates[0])}</text>`
    + `<text x="${W - pR}" y="${H - 5}" text-anchor="end" font-size="8.6" fill="var(--sub)" font-family="var(--mono)">${esc(dates[dates.length - 1])}</text>`
    + `</svg></div>`;
}

async function loadAndRenderForensicsLab() {
  const vf = await ensureForensicsVault();
  if (!vf) {
    toast('未检测到已解密的 487 笔法医库（请确认已完成解锁或通过本地HTTP/公网访问）');
    return;
  }
  renderForensicsLabBox();
}

function openVaultReplay(tradeId) {
  const vf = VAULT_CACHE.forensics;
  const rep = vf && Array.isArray(vf.kline_replays) ? vf.kline_replays.find(x => x.trade_id === tradeId) : null;
  if (!rep) { toast('未找到该笔交易K线回放数据'); return; }
  const ltInfo = (vf && Array.isArray(vf.left_tail_33_autopsy)) ? vf.left_tail_33_autopsy.find(x => x.trade_id === tradeId) : null;
  // 将专项1格式 100% 适配至 features.js 的 renderReplayKlineSVG（含 date/d8/open/high/low/close/vol 及 buy_fills/sell_fills）
  const bars = (rep.bars || []).map(b => {
    const d8 = String(b.d || b.date || '').replace(/-/g, '');
    const dFmt = d8.length === 8 ? `${d8.slice(0, 4)}-${d8.slice(4, 6)}-${d8.slice(6, 8)}` : d8;
    const cl = Number(b.c ?? b.close ?? 0);
    return {
      d8,
      date: dFmt,
      open: Number(b.o ?? b.open ?? cl),
      high: Number(b.h ?? b.high ?? cl),
      low: Number(b.l ?? b.low ?? cl),
      close: cl,
      vol: Number(b.v ?? b.vol ?? 0)
    };
  }).filter(b => b.close > 0);
  const buyFills = [], sellFills = [];
  (rep.markers || []).forEach(m => {
    const d8 = String(m.d || m.date || '').replace(/-/g, '');
    const pt = { d8, px: Number(m.p ?? m.price ?? m.px ?? 0), qty: Math.round(Number(m.qty || 0)) };
    if (String(m.side || m.type || '').toUpperCase().startsWith('B')) buyFills.push(pt);
    else sellFills.push(pt);
  });
  STATE.chart.open = true;
  STATE.chart.replay = {
    trade_id: rep.trade_id,
    code6: rep.code6,
    name: rep.stock_name || rep.name,
    open_date: rep.open_d8,
    close_date: rep.close_d8,
    hold_days: (ltInfo && ltInfo.hold_days) || rep.hold_days || bars.length,
    ret_pct: rep.true_rate_pct,
    profit_yuan: Math.round(rep.true_profit || 0),
    first_buy_px: rep.first_buy_eq_price,
    red_wall_stop_px: rep.stop_8pct_line,
    entry_regime: (ltInfo && ltInfo.entry_boshi_6idx_label) || rep.entry_archetype || '—',
    entry_rps120: ltInfo ? ltInfo.entry_rps120 : null,
    mfe_pct: ltInfo ? ltInfo.mfe_sellable_high_pct : null,
    mae_pct: ltInfo ? ltInfo.mae_low_pct : null,
    post_20d_max_pct: ltInfo ? ltInfo.post_60d_close_pct : null,
    forensic_note: `【${rep.failure_root_cause || '复盘'}】首失效日:${rep.first_falsify_date || '—'} · ${rep.lesson_one_liner || ''}`,
    bars,
    buy_fills: buyFills,
    sell_fills: sellFills
  };
  STATE.chart.replayReveal = bars.length;
  renderChartDrawer();
}

/* ================= 5. Tab 5：202 股可搜索红队速查库 ================= */
function renderRedteam200QuickBar() {
  const el = $('redteamQuickBar');
  if (!el) return;
  if (typeof isPrivateLocked === 'function' && isPrivateLocked()) {
    el.innerHTML = '';
    el.classList.add('hidden');
    return;
  }
  const v200 = VAULT_CACHE.redteam200;
  const priv = typeof getActivePrivateBundle === 'function' ? getActivePrivateBundle() : {};
  const baseItems = (v200 && Array.isArray(v200.items) && v200.items.length)
    ? v200.items
    : ((priv.redteam && priv.redteam.items) || []);
  if (!baseItems.length) {
    el.innerHTML = '';
    el.classList.add('hidden');
    return;
  }
  el.classList.remove('hidden');
  const loadedFull = !!(v200 && v200.items && v200.items.length >= 100);
  const totalHint = (priv.redteam && priv.redteam.total_vault_count) || baseItems.length;

  const flt = VAULT_CACHE.rtFilter || 'all';
  const kw = (VAULT_CACHE.rtKw || '').toLowerCase();
  let rows = baseItems.slice();
  if (flt === 'holding') rows = rows.filter(x => x.is_holding || String(x.source_group || '').includes('实盘'));
  else if (flt !== 'all') rows = rows.filter(x => x.audit_gate === flt);
  if (kw) rows = rows.filter(x => String(x.code6).includes(kw) || String(x.name || '').toLowerCase().includes(kw) || String(x.industry || '').toLowerCase().includes(kw) || String(x.track || '').toLowerCase().includes(kw));

  const cntPass = baseItems.filter(x => x.audit_gate === 'Pass').length;
  const cntWatch = baseItems.filter(x => x.audit_gate === 'Watch').length;
  const cntVeto = baseItems.filter(x => x.audit_gate === 'Veto').length;
  const showRows = rows.slice(0, kw || flt !== 'all' ? 60 : 32);

  const tblHtml = showRows.length
    ? `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>#</th><th>标的 / 代码</th><th>行业 / 分组</th><th>审计闸门</th><th>红队综合分</th><th>壁垒 / 催化</th><th>操作</th></tr></thead><tbody>`
      + showRows.map((it, idx) => {
        const gCls = it.audit_gate === 'Veto' ? 'b-red-solid' : (it.audit_gate === 'Pass' ? 'b-green' : 'b-warn');
        const isHold = it.is_holding || String(it.source_group || '').includes('实盘');
        return `<tr class="${it.audit_gate === 'Veto' ? 'row-danger' : (it.audit_gate === 'Pass' ? 'row-ok' : '')}" onclick="openRedteamDrawer('${esc(it.code6)}')">`
          + `<td class="mono sub">${idx + 1}</td>`
          + `<td><b class="tbl-nm">${esc(it.name)}</b> <span class="mono sub">${esc(it.code6)}</span>${isHold ? ' <span class="badge b-brand">⭐实盘</span>' : ''}</td>`
          + `<td class="sub">${esc(it.industry || it.track || it.source_group || '—')}</td>`
          + `<td><span class="badge ${gCls}" style="margin-left:0;">${esc(it.audit_gate || '—')}</span></td>`
          + `<td class="mono"><b class="${it.total_score >= 70 ? 'up' : (it.total_score < 50 ? 'down' : '')}">${it.total_score}</b> / 100</td>`
          + `<td class="mono sub">${it.score_biz ?? '—'} / ${it.score_cat ?? '—'}</td>`
          + `<td onclick="event.stopPropagation()"><div class="tbl-acts"><button class="chart-btn" onclick="openRedteamDrawer('${esc(it.code6)}')">🛡️尽调</button><button class="chart-btn" onclick="openChartDrawer('${_jsArg(it.code6)}','${_jsArg(it.name || '')}','',null)">📈K线</button></div></td>`
          + `</tr>`;
      }).join('')
      + `</tbody></table></div>`
    : '<div class="empty">无匹配红队尽调标的</div>';

  el.innerHTML = `<div class="card" style="margin-bottom:10px;">`
    + `<div class="card-hd" style="margin-bottom:7px;flex-wrap:wrap;gap:6px;">`
    + `<div class="card-title">🛡️ 全站 ${loadedFull ? baseItems.length : totalHint} 股四智能体红队尽调对比榜（含核心五问）</div>`
    + `<div style="display:flex;align-items:center;gap:6px;">`
    + (!loadedFull ? `<button class="mini-action-btn" onclick="loadFullRedteam200()">🔓 解密展开全部 ${totalHint} 股</button>` : `<span class="card-meta">🔒 AES-GCM 已解密 · 202/202</span>`)
    + `</div></div>`
    + `<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:8px;">`
    + `<div class="brief-mode-seg">`
    + `<button class="brief-mode-btn ${flt === 'all' ? 'active' : ''}" onclick="VAULT_CACHE.rtFilter='all';renderRedteam200QuickBar()">全部(${baseItems.length})</button>`
    + `<button class="brief-mode-btn ${flt === 'holding' ? 'active' : ''}" onclick="VAULT_CACHE.rtFilter='holding';renderRedteam200QuickBar()">⭐实盘</button>`
    + `<button class="brief-mode-btn ${flt === 'Pass' ? 'active' : ''}" onclick="VAULT_CACHE.rtFilter='Pass';renderRedteam200QuickBar()">🟢Pass(${cntPass})</button>`
    + `<button class="brief-mode-btn ${flt === 'Watch' ? 'active' : ''}" onclick="VAULT_CACHE.rtFilter='Watch';renderRedteam200QuickBar()">🟡Watch(${cntWatch})</button>`
    + `<button class="brief-mode-btn ${flt === 'Veto' ? 'active' : ''}" onclick="VAULT_CACHE.rtFilter='Veto';renderRedteam200QuickBar()">⛔Veto(${cntVeto})</button>`
    + `</div>`
    + `<input type="text" class="search-inp" style="max-width:220px;padding:4px 9px;font-size:0.8125rem;" placeholder="搜代码/名称/行业…" value="${esc(VAULT_CACHE.rtKw)}" oninput="VAULT_CACHE.rtKw=this.value.trim();renderRedteam200QuickBar()"/>`
    + `</div>`
    + tblHtml
    + (rows.length > showRows.length ? `<div class="sub" style="font-size:0.78125rem;margin-top:6px;">当前展示前 ${showRows.length} 只 / 匹配 ${rows.length} 只（输入代码或名称精准检索）</div>` : '')
    + `</div>`;
}

async function loadFullRedteam200() {
  const v = await ensureRedteam200Vault();
  if (!v) { toast('未能加载完整 202 股红队伴随包'); return; }
  renderRedteam200QuickBar();
  if (typeof renderBoshi === 'function') renderBoshi();
  toast(`🛡️ 已解密合龙全部 ${v.items.length} 只红队尽调档案`);
}

/* ================= 6. Tab 6：7 大公众号实证权重校准 + 沸点红灯 + 78 张大师图表眼 ================= */
function renderCorpusCalibBox() {
  const el = $('corpusCalibBox');
  if (!el) return;
  const d = STATE.data || {};
  const sv = d.static_vaults || {};
  const bws = sv.blogger_weights || [];
  const rules = sv.consensus_rules_brief || {};
  const sn = sv.sentiment_now || {};
  if (!bws.length) {
    el.classList.add('hidden');
    return;
  }
  el.classList.remove('hidden');

  const compactPills = bws.map(b =>
    `<span class="pill ${b.weight_pct >= 18 ? 'brand' : ''}" title="${esc(b.role)} · 样本${b.n} · 行业T+20超额${b.sw_t20 != null ? (b.sw_t20 >= 0 ? '+' : '') + b.sw_t20 + '%' : '—'}">${esc(b.blogger)} <b>${b.weight_pct}%</b></span>`
  ).join('');

  let detailHtml = '';
  if (VAULT_CACHE.corpusOpen) {
    const cs = VAULT_CACHE.corpusSentiment;
    if (VAULT_CACHE.corpusSub === 'themes') {
      if (!cs) {
        detailHtml = `<div class="empty" style="padding:14px;">正在按需加载 2017–2026 四十七轮主线题材周期…</div>`;
      } else {
        const th = cs.theme_lifecycles_10y || {};
        const arch = th.archetype_summary || {};
        const archCards = Object.entries(arch).map(([k, v]) =>
          `<div class="stat-pill"><span>${esc(k)} (${v.count}轮)</span><b class="mono">高潮 ${v.median_weeks_to_climax}周 · 涨+${v.median_sw_ret_to_climax_pct}%</b></div>`
        ).join('');
        const recentThemes = (th.themes || []).slice(-12).reverse().map(t =>
          `<div class="cpa-dim-row">`
          + `<div style="display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;">`
          + `<b>${esc(t.theme_name)}</b><span class="badge b-brand" style="margin:0;">${esc(t.archetype)} · ${t.weeks_to_climax ?? '—'}周</span></div>`
          + `<div class="sub" style="font-size:0.78125rem;margin-top:2px;">龙头：${esc((t.leaders || []).join('、'))} · 高潮信号：${esc(String(t.climax_cues || '').slice(0, 110))}</div>`
          + `</div>`
        ).join('');
        detailHtml = `<div class="stat-strip" style="margin-top:8px;">${archCards}</div>`
          + `<div class="cpa-dims-wrap" style="margin-top:7px;">${recentThemes}</div>`;
      }
    } else {
      detailHtml = `<div class="md-tbl-wrap" style="margin-top:8px;"><table class="cf-tbl"><thead><tr><th>公众号</th><th>实证权重</th><th>核心角色定位</th><th>最佳周期</th><th>行业T+20超额</th><th>大盘多空差</th></tr></thead><tbody>`
        + bws.map(b =>
          `<tr><td><b>${esc(b.blogger)}</b> <span class="sub mono">(${b.n})</span></td>`
          + `<td class="mono"><b>${b.weight_pct}%</b></td>`
          + `<td>${esc(b.role)}</td>`
          + `<td class="mono">${esc(b.best_horizon)}</td>`
          + `<td class="mono ${pCls(b.sw_t20)}">${b.sw_t20 != null ? (b.sw_t20 >= 0 ? '+' : '') + b.sw_t20 + '%' : '—'}</td>`
          + `<td class="mono ${pCls(b.mkt_t20)}">${b.mkt_t20 != null ? (b.mkt_t20 >= 0 ? '+' : '') + b.mkt_t20 + '%' : '—'}</td></tr>`
        ).join('')
        + `</tbody></table></div>`
        + `<div class="rt-sec" style="margin-top:8px;margin-bottom:0;font-size:0.78125rem;">`
        + `<div>🔥 <b>跨博主共识沸点红灯：</b>同周 ≥3 位博主齐唱多同一申万行业 → T+60 超额 <b>${rules.crowded_3plus_t60_ex ?? -0.49}%</b>（胜率仅 <b>${rules.crowded_3plus_t60_wr ?? 39.6}%</b>），严禁追高接棒！</div>`
        + `<div style="margin-top:3px;">🧊 <b>冰点逆向锚：</b>周度 ≥2 位一致看空且 0 看多 → 中证1000 T+60 均涨 <b class="up">+${rules.freeze_2bear_t60_zz1000 ?? 6.53}%</b>；产业催化赔率：<b>早期利多传闻(+1.40%) &gt; 已有证据 &gt; 广而告之业绩兑现(-0.33%)</b>。</div>`
        + `</div>`;
    }
  }

  el.innerHTML = `<div class="corpus-slim-bar">`
    + `<div class="corpus-slim-hd">`
    + `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">`
    + `<span style="font-weight:700;font-size:0.84375rem;">🧭 公众号十年实证权重 & 题材周期底库</span>`
    + `<span class="sub" style="font-size:0.8125rem;">≥3博主齐唱多行业 T+60 胜率仅 39.6%（防沸点接盘）</span>`
    + `</div>`
    + `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">`
    + `<button class="mini-action-btn" onclick="toggleCorpusCalib('bloggers')">${VAULT_CACHE.corpusOpen && VAULT_CACHE.corpusSub === 'bloggers' ? '收起权重 ▴' : '7大博主权重 ▾'}</button>`
    + `<button class="mini-action-btn" onclick="toggleCorpusCalib('themes')">${VAULT_CACHE.corpusOpen && VAULT_CACHE.corpusSub === 'themes' ? '收起周期 ▴' : '47轮题材周期 ▾'}</button>`
    + `<button class="mini-action-btn" onclick="openChartEyeModal()">🖼️ 228张超清K线</button>`
    + `</div></div>`
    + (VAULT_CACHE.corpusOpen ? `<div class="pill-row" style="margin-top:10px;margin-bottom:4px;">${compactPills}</div>` + detailHtml : '')
    + `</div>`;
}

async function toggleCorpusCalib(sub) {
  if (VAULT_CACHE.corpusOpen && VAULT_CACHE.corpusSub === sub) {
    VAULT_CACHE.corpusOpen = false;
  } else {
    VAULT_CACHE.corpusOpen = true;
    VAULT_CACHE.corpusSub = sub;
  }
  renderCorpusCalibBox();
  if (VAULT_CACHE.corpusOpen && sub === 'themes' && !VAULT_CACHE.corpusSentiment) {
    await ensureCorpusSentiment();
    renderCorpusCalibBox();
  }
}

/* ================= 7. 大师图表眼 (78 张标注 K 线图鉴模态抽屉) ================= */
async function openChartEyeModal() {
  VAULT_CACHE.ceOpen = true;
  VAULT_CACHE.ceZoomCard = null;
  renderChartEyeModal();
  if (!VAULT_CACHE.corpusSentiment) {
    await ensureCorpusSentiment();
    renderChartEyeModal();
  }
}

async function openChartEyeCardDirect(cardId) {
  VAULT_CACHE.ceOpen = true;
  renderChartEyeModal();
  if (!VAULT_CACHE.corpusSentiment) {
    await ensureCorpusSentiment();
  }
  const cs = VAULT_CACHE.corpusSentiment;
  const hit = cs && cs.chart_eye_gallery && Array.isArray(cs.chart_eye_gallery.cards)
    ? cs.chart_eye_gallery.cards.find(x => x.card_id === cardId)
    : null;
  VAULT_CACHE.ceZoomCard = hit || null;
  renderChartEyeModal();
}

function closeChartEyeModal() {
  VAULT_CACHE.ceOpen = false;
  VAULT_CACHE.ceZoomCard = null;
  renderChartEyeModal();
}

function renderChartEyeModal() {
  const bd = $('ceBackdrop'), dr = $('ceDrawer');
  if (!bd || !dr) return;
  if (!VAULT_CACHE.ceOpen) {
    bd.classList.add('hidden');
    dr.classList.add('hidden');
    return;
  }
  bd.classList.remove('hidden');
  dr.classList.remove('hidden');

  const cs = VAULT_CACHE.corpusSentiment;
  const ce = cs && cs.chart_eye_gallery;
  if (!ce || !Array.isArray(ce.cards)) {
    dr.innerHTML = `<div class="rt-hd"><div class="card-title">🖼️ 大师图表眼（78张经典标注K线图鉴）</div><button class="rt-close" onclick="closeChartEyeModal()">✕</button></div><div class="empty">正在按需加载图鉴元数据…</div>`;
    return;
  }

  if (VAULT_CACHE.ceZoomCard) {
    const z = VAULT_CACHE.ceZoomCard;
    const fCtrl = typeof buildInlineReaderFontCtrlHtml === 'function' ? buildInlineReaderFontCtrlHtml() : '';
    dr.innerHTML = `<div class="rt-hd">`
      + `<div><div style="font-size:1.0625rem;font-weight:800;">${esc(z.case_name)}</div>`
      + `<div class="sub" style="font-size:0.8125rem;margin-top:2px;">${esc(z.master)} · 《${esc(z.book)}》 · ${esc(z.category)} · ${esc(z.timeframe || '')}</div></div>`
      + `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">${fCtrl}<button class="mini-action-btn" onclick="VAULT_CACHE.ceZoomCard=null;renderChartEyeModal()">◀ 返回列表</button><button class="rt-close" onclick="closeChartEyeModal()">✕</button></div>`
      + `</div>`
      + (z.web_img ? `<div style="background:#0b1220;border-radius:12px;padding:8px;margin-bottom:12px;text-align:center;"><img src="${esc(z.web_img)}" alt="${esc(z.case_name)}" style="max-width:100%;height:auto;border-radius:8px;"/></div>` : '')
      + `<div class="drawer-reader-body">`
      + `<div class="rt-sec"><h4>📐 形态拆解与量价特征</h4><div>${esc(z.price_volume || z.subtype || '—')}</div></div>`
      + (z.a_share_adaptation ? `<div class="rt-sec" style="border-left:3px solid var(--brand);"><h4>🇨🇳 A股 T+1 实盘适配细则</h4><div>${esc(z.a_share_adaptation)}</div></div>` : '')
      + (Array.isArray(z.annotations) && z.annotations.length ? `<div class="rt-sec"><h4>📝 原图标注摘录</h4><div>${z.annotations.map(a => `• ${esc(a)}`).join('<br/>')}</div></div>` : '')
      + `</div>`;
    return;
  }

  const cats = Object.keys(ce.by_category || {});
  const masters = Object.keys(ce.by_master || {});
  let cards = ce.cards.slice();
  if (VAULT_CACHE.ceCat !== 'all') cards = cards.filter(c => c.category === VAULT_CACHE.ceCat);
  if (VAULT_CACHE.ceMaster !== 'all') cards = cards.filter(c => c.master === VAULT_CACHE.ceMaster);

  const catChips = [`<button class="chip ${VAULT_CACHE.ceCat === 'all' ? 'active' : ''}" onclick="VAULT_CACHE.ceCat='all';renderChartEyeModal()">全部(${ce.cards.length})</button>`]
    .concat(cats.map(c => `<button class="chip ${VAULT_CACHE.ceCat === c ? 'active' : ''}" onclick="VAULT_CACHE.ceCat='${_jsArg(c)}';renderChartEyeModal()">${esc(c)}(${ce.by_category[c]})</button>`)).join('');
  const mChips = [`<button class="brief-mode-btn ${VAULT_CACHE.ceMaster === 'all' ? 'active' : ''}" onclick="VAULT_CACHE.ceMaster='all';renderChartEyeModal()">全大师</button>`]
    .concat(masters.map(m => `<button class="brief-mode-btn ${VAULT_CACHE.ceMaster === m ? 'active' : ''}" onclick="VAULT_CACHE.ceMaster='${_jsArg(m)}';renderChartEyeModal()">${esc(m.split('(')[0])}</button>`)).join('');

  const gridHtml = cards.map(c =>
    `<div class="ce-card" onclick="openChartEyeZoom('${_jsArg(c.card_id)}')">`
    + (c.web_img ? `<img loading="lazy" src="${esc(c.web_img)}" alt="${esc(c.case_name)}" class="ce-thumb"/>` : '')
    + `<div style="padding:7px 8px;">`
    + `<div style="font-size:0.8125rem;font-weight:700;line-height:1.35;">${esc(c.case_name)}</div>`
    + `<div class="sub" style="font-size:0.75rem;margin-top:2px;">${esc(c.master.split('(')[0])} · ${esc(c.category)}</div>`
    + `</div></div>`
  ).join('');

  dr.innerHTML = `<div class="rt-hd">`
    + `<div><div style="font-size:1.0625rem;font-weight:800;">🖼️ 大师图表眼（${ce.cards.length}张视觉验证经典K线图鉴）</div>`
    + `<div class="sub" style="font-size:0.78125rem;margin-top:2px;">覆盖欧奈尔 / 米勒维尼 / 斯泰恩 / 莫拉雷斯 / 埃尔德 / 博士之路 · 懒加载 WebP</div></div>`
    + `<button class="rt-close" onclick="closeChartEyeModal()">✕</button>`
    + `</div>`
    + `<div class="brief-mode-seg" style="margin-bottom:7px;flex-wrap:wrap;">${mChips}</div>`
    + `<div class="chips" style="margin-bottom:9px;">${catChips}</div>`
    + `<div class="ce-grid">${gridHtml || '<div class="empty">当前筛选无匹配图卡</div>'}</div>`;
}

function openChartEyeZoom(cardId) {
  const cs = VAULT_CACHE.corpusSentiment;
  const card = cs && cs.chart_eye_gallery && cs.chart_eye_gallery.cards.find(x => x.card_id === cardId);
  if (card) {
    VAULT_CACHE.ceZoomCard = card;
    renderChartEyeModal();
  }
}

/* ================= 解锁后静默预热私密伴随包 ================= */
async function onPrivateVaultUnlocked() {
  if (VAULT_CACHE.redteam200) return;
  try {
    await ensureRedteam200Vault();
    renderRedteam200QuickBar();
    renderForensicsLabBox();
    if (typeof renderBoshi === 'function') renderBoshi();
  } catch (_) {}
}
