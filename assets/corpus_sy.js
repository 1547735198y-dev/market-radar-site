/* ================= V10 进阶增强模块：真·股东回报排雷舱 (B1) + 8,291条全流派大师语料全文检索舱 (B3) ================= */

const MC_STATE = {
  workspace: 'daily',     // 'daily' | 'corpus'
  q: '',
  school: 'all',
  type: 'all',
  regime: 'all',
  sort: 'rel',            // 'rel' | 'date' | 'e20_desc' | 'e20_asc'
  limit: 30,
  syTab: 's5',            // 's5' | 'cannibal' | 'trap_div' | 'trap_esop'
  activeHits: [],
  drawerIdx: -1,
  chipsCollapsed: false
};

/* ---------- 1. B1: 天阶 Top16 真·净股东回报透视徽章 & 四榜排雷工作台 ---------- */

function formatTop16TrueSyBadge(r) {
  if (!r || r.true_sy_pct == null) return '';
  const tsy = Number(r.true_sy_pct);
  const dil = Number(r.dilution_pct || 0);
  const org3 = Number(r.delta_org_3y_pct || 0);
  if (r.is_cannibal) {
    return `<span class="badge b-purple" title="${esc(r.xray_verdict || '已验证交易所缩股注销')}">🦁真注销食人鱼 · 净回报 ${tsy.toFixed(2)}%</span>`;
  }
  if (r.is_dilution_trap || dil >= 2.0 || org3 >= 10.0) {
    return `<span class="badge b-warn" title="3年内生扩股 +${org3.toFixed(1)}%，股权稀释折算扣减 -${dil.toFixed(2)}%">⚠️扩股稀释 · 真净回报 ${tsy.toFixed(2)}%</span>`;
  }
  if (r.buyback_tag === 'ESOP_PSEUDO_BUYBACK') {
    return `<span class="badge b-neu" title="名义回购未缩股或用于激励，回购计0权重">🎭伪回购归零 · 净回报 ${tsy.toFixed(2)}%</span>`;
  }
  return `<span class="badge b-brand" title="零稀释纯正现金回报">💎真净回报 ${tsy.toFixed(2)}%</span>`;
}

function setTrueSyTab(tab) {
  MC_STATE.syTab = tab;
  if (STATE.data && STATE.data.tianjie_defensive) {
    renderTrueShareholderYieldCard(STATE.data.tianjie_defensive);
  }
}

function renderTrueShareholderYieldCard(tj) {
  const host = $('defTrueSyCard');
  if (!host) return;
  const sy = tj && tj.true_sy;
  if (!sy || !sy.ok) {
    host.classList.add('hidden');
    return;
  }
  host.classList.remove('hidden');

  const st = sy.stats || {};
  const al = sy.alpha || {};
  const tab = MC_STATE.syTab || 's5';
  const kw = (STATE.defKw || '').toLowerCase();

  const tabDefs = [
    { key: 's5', lbl: `🏆 S5真回报增强Top16` },
    { key: 'cannibal', lbl: `🦁 真注销食人鱼Top25` },
    { key: 'trap_div', lbl: `🚨 边分红边抽血黑榜(15)` },
    { key: 'trap_esop', lbl: `🎭 高管红包伪回购黑榜(15)` }
  ];

  let srcRows = [];
  if (tab === 's5') srcRows = sy.s5_top16 || [];
  else if (tab === 'cannibal') srcRows = sy.cannibals_top25 || [];
  else if (tab === 'trap_div') srcRows = sy.dilution_traps_top15 || [];
  else srcRows = sy.esop_traps_top15 || [];

  if (kw) {
    srcRows = srcRows.filter(r =>
      String(r.code6 || '').includes(kw)
      || String(r.name || '').toLowerCase().includes(kw)
      || String(r.industry || '').toLowerCase().includes(kw)
    );
  }

  const isTrapTab = (tab === 'trap_div' || tab === 'trap_esop');

  const tblHtml = srcRows.length
    ? `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr>`
      + `<th>#</th><th>名称 / 代码</th><th>行业</th>`
      + `<th>${tab === 'trap_esop' ? '名义回购(水分)' : '表面股息'}</th>`
      + `<th>真注销回购</th>`
      + `<th>${tab === 'trap_esop' ? '3Y激励/扩股' : '股权稀释扣减'}</th>`
      + `<th>真·净股东回报</th>`
      + `<th>PE / 排雷状态</th><th>看图</th>`
      + `</tr></thead><tbody>`
      + srcRows.map((r, idx) => {
        const tsy = Number(r.true_sy_pct ?? 0);
        const divP = Number(r.div_pct ?? 0);
        const hBb = Number(r.headline_bb_pct ?? 0);
        const cBb = Number(r.cancel_bb_pct ?? 0);
        const dil = Number(r.dilution_pct ?? 0);
        const org1 = Number(r.org_1y_pct ?? 0);
        const org3 = Number(r.org_3y_pct ?? 0);
        const audCls = r.audit_status === 'GREEN' ? 'b-green' : (r.audit_status === 'RED' ? 'b-up' : 'b-warn');
        const tagBadge = r.is_cannibal
          ? `<span class="badge b-purple" style="margin:0;">🦁缩股${org1 < 0 ? org1.toFixed(1) : org3.toFixed(1)}%</span>`
          : (tab === 'trap_div'
            ? `<span class="badge b-up" style="margin:0;">🚨扩股+${org3.toFixed(1)}%</span>`
            : (tab === 'trap_esop'
              ? `<span class="badge b-warn" style="margin:0;">🎭伪回购归0</span>`
              : `<span class="badge ${audCls}" style="margin:0;">${esc(r.audit_status || 'GREEN')}</span>`));

        const col4 = tab === 'trap_esop'
          ? `<span class="mono warn"><b>${hBb.toFixed(2)}%</b></span>`
          : `<span class="mono">${divP.toFixed(2)}%</span>`;
        const col6 = tab === 'trap_esop'
          ? `<span class="mono down">${r.esop_3y_pct ? '激励' + Number(r.esop_3y_pct).toFixed(1) + '%' : ('1Y ' + (org1 >= 0 ? '+' : '') + org1.toFixed(1) + '%')}</span>`
          : `<span class="mono ${dil > 0.2 ? 'down' : 'sub'}">${dil > 0 ? '-' + dil.toFixed(2) + '%' : '0.00%'}</span>`;

        return `<tr onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','${_jsArg(r.ts_code || '')}',null)" style="cursor:pointer;">`
          + `<td class="mono sub">${r.rank || (idx + 1)}</td>`
          + `<td><b class="tbl-nm">${esc(r.name)}</b> <span class="mono sub">${esc(r.code6)}</span>${r.weight_pct ? ` <span class="badge b-brand" style="margin:0;">${r.weight_pct}%</span>` : ''}</td>`
          + `<td class="sub">${esc(r.industry || '—')}</td>`
          + `<td>${col4}</td>`
          + `<td class="mono ${cBb > 0 ? 'up' : 'sub'}">${cBb > 0 ? '+' + cBb.toFixed(2) + '%' : '0.00%'}</td>`
          + `<td>${col6}</td>`
          + `<td class="mono ${tsy >= 4.0 ? 'up' : (tsy < 1.5 ? 'down' : '')}"><b>${tsy >= 0 ? '+' : ''}${tsy.toFixed(2)}%</b></td>`
          + `<td><span class="mono sub">${r.pe_ttm != null && r.pe_ttm > 0 ? r.pe_ttm + 'x ' : ''}</span>${tagBadge}</td>`
          + `<td onclick="event.stopPropagation()"><button class="chart-btn" type="button" onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','${_jsArg(r.ts_code || '')}',null)">📈K线</button></td>`
          + `</tr>`;
      }).join('')
      + `</tbody></table></div>`
    : `<div class="empty">无匹配标的</div>`;

  const btRows = (sy.backtest_10y_sy || []).map(s =>
    `<tr class="${s.is_bench ? 'bench-row' : ''}">`
    + `<td><b>${esc(s.label)}</b></td>`
    + `<td class="mono ${pCls(s.total_ret_pct)}"><b>${fPct(s.total_ret_pct)}</b></td>`
    + `<td class="mono ${pCls(s.cagr_pct)}">${fPct(s.cagr_pct)}</td>`
    + `<td class="mono down">${Number(s.max_dd_pct || 0).toFixed(2)}%</td>`
    + `<td class="mono">${s.sharpe != null ? Number(s.sharpe).toFixed(3) : '—'}</td>`
    + `<td class="mono">${esc(s.pos_years || '—')}</td>`
    + `</tr>`
  ).join('');

  const s5Row = (sy.backtest_10y_sy || []).find(s => s.key === 'S5_TianjieTrueSY') || {};
  const s5RetTxt = s5Row.total_ret_pct != null ? fPct(s5Row.total_ret_pct) : '+159.68%';
  const s5CagrTxt = s5Row.cagr_pct != null ? Number(s5Row.cagr_pct).toFixed(2) + '%' : '10.06%';

  host.innerHTML = `<div class="card-hd" style="flex-wrap:wrap;gap:8px;margin-bottom:8px;">`
    + `<div>`
    + `<div class="card-title">💎 真·股东回报排雷引擎（纯注销回购 + 现金分红 − 增发/转债/激励稀释）</div>`
    + `<div class="sub" style="font-size:0.8125rem;margin-top:2px;">借鉴年华数据并升级三源法医验真：剥离高管低价限制性股票退回噪声、月度累计快照差分防重算、除权还原真实缩股食人鱼</div>`
    + `</div>`
    + `<span class="badge b-purple" style="margin:0;">十年 PIT 实证 S5 ${s5RetTxt} (CAGR ${s5CagrTxt}) · 剪刀差 +${al.s5_vs_trap_ret_pct ?? 108.04}pct</span>`
    + `</div>`
    + `<div class="stat-strip" style="margin-bottom:10px;">`
    + `<div><span>全A穿透</span><b class="mono">${st.total_evaluated ?? 5574}股</b></div>`
    + `<div><span>🦁 绿灯真注销食人鱼</span><b class="mono up">${st.green_cannibals ?? 199}只</b> <span class="sub">(全A ${st.verified_cannibals ?? 769})</span></div>`
    + `<div><span>🚨 高息抽血红灯</span><b class="mono down">${st.dilution_traps ?? 57}只</b></div>`
    + `<div><span>🎭 高管红包伪回购</span><b class="mono down">${st.esop_traps ?? 478}只</b> <span class="sub">(权重归0)</span></div>`
    + `</div>`
    + `<div class="chips" style="margin-bottom:8px;">`
    + tabDefs.map(t => `<button class="chip ${tab === t.key ? 'active' : ''}" type="button" onclick="setTrueSyTab('${t.key}')">${t.lbl}</button>`).join('')
    + `</div>`
    + (isTrapTab
      ? `<div class="sub" style="font-size:0.8125rem;margin-bottom:8px;padding:7px 10px;border-radius:8px;background:var(--bg-soft,rgba(239,68,68,0.07));">`
        + (tab === 'trap_div'
          ? `🛑 <b>边分红边圈钱陷阱</b>：表面股息率 ≥3%，但近1~3年定增/配股/转债转股大幅摊薄分母，真实净股东回报已被抽血吞噬（如现有 Top16 中的 <b>600026 中远海能</b> 3Y扩股+14.68%，真净回报仅 1.40%）。`
          : `🛑 <b>高管红包伪回购陷阱</b>：表面公告大额回购，实则总股本零缩减或全部半价/白送给管理层做股权激励/员工持股，系统自动将其回购回报折算为 <b>0.00%</b>。`)
        + `</div>`
      : '')
    + tblHtml
    + (btRows
      ? `<details class="clean-fold" data-fold-id="def-truesy-bt10y" style="margin-top:10px;">`
        + `<summary><span>📊 查看「真·股东回报 S5 vs 原版天阶 S2 vs 抽血伪回购组合」十年无未来函数 PIT 赛马实证</span><span class="card-meta">S5 较 S2 净增厚 +${al.s5_vs_s2_ret_pct ?? 15.38}pct</span></summary>`
        + `<div class="clean-fold-body"><div class="bt-tbl-wrap"><table class="bt-tbl"><thead><tr><th>2017.01–2026.12 十年 T+1 实证策略</th><th>十年总收益</th><th>年化 CAGR</th><th>最大回撤</th><th>夏普比率</th><th>正收益年</th></tr></thead><tbody>${btRows}</tbody></table></div></div>`
        + `</details>`
      : '');
}

/* ---------- 2. B3: 8,291 条全流派大师与七大公众号全文检索舱（带 T+20 事后收益验证） ---------- */

function switchBriefWorkspace(ws, prefillQuery) {
  MC_STATE.workspace = (ws === 'corpus') ? 'corpus' : 'daily';
  if (prefillQuery != null) {
    MC_STATE.q = String(prefillQuery).trim();
    MC_STATE.limit = 30;
  }
  const seg = $('briefWorkspaceSeg');
  if (seg) {
    seg.querySelectorAll('[data-bws]').forEach(b => b.classList.toggle('active', b.dataset.bws === MC_STATE.workspace));
  }
  const tb = $('readerToolbar'), rs = $('readerStage'), cc = $('corpusCalibBox'), mc = $('masterCorpusStage');
  if (MC_STATE.workspace === 'corpus') {
    if (tb) tb.classList.add('hidden');
    if (rs) rs.classList.add('hidden');
    if (cc) cc.classList.add('hidden');
    if (mc) mc.classList.remove('hidden');
    renderMasterCorpusStage();
  } else {
    if (mc) mc.classList.add('hidden');
    if (tb) tb.classList.remove('hidden');
    if (rs) rs.classList.remove('hidden');
    if (typeof renderBriefs === 'function') renderBriefs();
  }
}

function jumpToMasterCorpusSearch(q) {
  if (typeof closeGlobalSearch === 'function') closeGlobalSearch();
  if (typeof switchTab === 'function') switchTab('briefs');
  switchBriefWorkspace('corpus', q || '');
  setTimeout(() => {
    const inp = $('mcSearchInput');
    if (inp) {
      inp.value = MC_STATE.q;
      inp.focus();
    }
  }, 40);
}

function _parseCorpusBooleanQuery(raw) {
  const s = String(raw || '').trim();
  if (!s) return { groups: [], excludes: [], terms: [] };
  const excludes = [];
  const phrases = [];
  let rest = s.replace(/-"([^"]+)"/g, (_, p) => {
    if (p.trim()) excludes.push(p.trim().toLowerCase());
    return ' ';
  });
  rest = rest.replace(/"([^"]+)"/g, (_, p) => {
    const ph = p.trim().toLowerCase();
    if (ph) {
      const tok = `__PH_${phrases.length}__`;
      phrases.push(ph);
      return ` ${tok} `;
    }
    return ' ';
  });

  // 按空格切分 AND 组，但先合并 `A | B` 或 `A OR B` 为同一个 OR 子组
  const rawTokens = rest.split(/\s+/).filter(Boolean);
  const mergedTokens = [];
  for (let i = 0; i < rawTokens.length; i++) {
    const t = rawTokens[i];
    if ((t === '|' || t.toUpperCase() === 'OR') && mergedTokens.length && i + 1 < rawTokens.length) {
      mergedTokens[mergedTokens.length - 1] += '|' + rawTokens[i + 1];
      i++;
    } else {
      mergedTokens.push(t);
    }
  }

  const groups = [];
  const highlightTerms = [];
  mergedTokens.forEach(tok => {
    if (tok.startsWith('-') && tok.length > 1) {
      excludes.push(tok.slice(1).toLowerCase());
      return;
    }
    const alts = tok.split('|').map(x => {
      const m = x.match(/^__PH_(\d+)__$/);
      return m ? phrases[Number(m[1])] : x.trim().toLowerCase();
    }).filter(Boolean);
    if (alts.length) {
      groups.push(alts);
      alts.forEach(a => {
        if (a.length >= 1 && !highlightTerms.includes(a)) highlightTerms.push(a);
      });
    }
  });
  return { groups, excludes, terms: highlightTerms.slice(0, 8) };
}

function _highlightCorpusHtml(rawText, terms) {
  let safe = esc(String(rawText || ''));
  if (!terms || !terms.length) return safe;
  const sorted = terms.slice().filter(t => t.length >= 1).sort((a, b) => b.length - a.length);
  if (!sorted.length) return safe;
  const escapedParts = sorted.map(t => esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  try {
    const re = new RegExp(`(${escapedParts.join('|')})`, 'gi');
    return safe.replace(re, '<mark style="background:rgba(245,158,11,0.28);color:inherit;padding:0 2px;border-radius:3px;font-weight:600;">$1</mark>');
  } catch (_) {
    return safe;
  }
}

function _extractHitSnippet(body, terms, maxLen) {
  const txt = String(body || '').replace(/\s+/g, ' ').trim();
  const cap = maxLen || 190;
  if (!txt) return '';
  if (!terms || !terms.length || txt.length <= cap) {
    return txt.length > cap ? txt.slice(0, cap) + '…' : txt;
  }
  const low = txt.toLowerCase();
  let bestPos = -1;
  for (const t of terms) {
    const p = low.indexOf(t);
    if (p >= 0 && (bestPos < 0 || p < bestPos)) bestPos = p;
  }
  if (bestPos < 0) return txt.slice(0, cap) + '…';
  const start = Math.max(0, bestPos - 48);
  const slice = txt.slice(start, start + cap);
  return (start > 0 ? '…' : '') + slice + (start + cap < txt.length ? '…' : '');
}

async function renderMasterCorpusStage() {
  const host = $('masterCorpusStage');
  if (!host) return;

  const b = STATE.briefs || {};
  const isLocked = !!(b.encrypted && STATE.briefLocked);
  if (isLocked) {
    host.innerHTML = _buildLockCardHtml(
      'corpus',
      '全流派大师与公众号语料检索舱已启用 AES-256-GCM 保护',
      '内含陶博士、博士之路（含50篇付费原典）、爱在冰川、三岁小怪兽、老党、重远、飞书五师、西方五宗师及228幅超清图谱共 <b>8,508 条</b> 实战语料与 T+20 事后收益实证。<br/>输入一次个人口令即可在浏览器本地毫秒级解密秒搜。'
    );
    return;
  }

  let corpus = (typeof VAULT_CACHE !== 'undefined' && VAULT_CACHE.masterCorpus) || window.__MASTER_CORPUS__ || null;
  if (!corpus) {
    host.innerHTML = `<div class="card"><div class="empty" style="padding:36px 14px;">📚 正在按需加载并解密 8,508 条全流派大师与公众号语料索引…</div></div>`;
    if (typeof ensureMasterCorpusVault === 'function') {
      corpus = await ensureMasterCorpusVault();
    }
    if (!corpus) {
      host.innerHTML = `<div class="card"><div class="empty" style="padding:28px 14px;">未能加载语料索引包（若为离线打开，请直接使用 Obsidian 抽屉 2 中的独立检索舱 HTML）。</div></div>`;
      return;
    }
  }

  if (!$('mcSearchInput')) {
    _mountMasterCorpusShell(host, corpus);
  }
  _updateMasterCorpusResults(corpus);
}

function _mountMasterCorpusShell(host, corpus) {
  const meta = corpus.meta || {};
  const chips = (meta.quick_chips || []).slice(0, 24);
  const types = meta.types || [];
  const curPx = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--reader-font-size'), 10) || 17;

  host.innerHTML = `<div class="card" style="margin-bottom:12px;">`
    + `<div class="card-hd" style="flex-wrap:wrap;gap:8px;margin-bottom:10px;">`
    + `<div>`
    + `<div class="card-title">📚 2027 全流派实战大师 & 七大公众号全文检索舱 <span class="badge b-purple" id="mcHitCountBadge">${(meta.total_records || 8291).toLocaleString()} 条</span></div>`
    + `<div class="sub" style="font-size:0.8125rem;margin-top:2px;">支持空格多词交集(AND)、<code>|</code> 并集(OR)、<code>-排除词</code>、<code>"精确短语"</code> 与 6 位证券代码，自带文章发布后 <b>T+20 真实市场/行业收益</b> 验证</div>`
    + `</div>`
    + `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">`
    + `<div class="font-ctrl reader-font-ctrl" role="group" aria-label="调节语料阅读字号">`
    + `<button class="font-btn" type="button" onclick="stepReaderFont(-1);if($('mcFontVal'))$('mcFontVal').textContent=($('rFontResetBtn')?$('rFontResetBtn').textContent:'17px');">A-</button>`
    + `<button class="font-val" id="mcFontVal" type="button" onclick="resetReaderFont();this.textContent='17px';">${curPx}px</button>`
    + `<button class="font-btn" type="button" onclick="stepReaderFont(1);if($('mcFontVal'))$('mcFontVal').textContent=($('rFontResetBtn')?$('rFontResetBtn').textContent:'17px');">A+</button>`
    + `</div>`
    + `</div>`
    + `</div>`
    + `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">`
    + `<input type="text" class="search-box" id="mcSearchInput" style="margin:0;flex:1;min-width:240px;font-size:0.95rem;" placeholder="输入多关键词交集检索，如：口袋支点 换手率 | 有色 股息 | 破MA20 -追高…" value="${esc(MC_STATE.q)}" />`
    + `<select class="date-sel" id="mcTypeSel" style="display:inline-block;">`
    + `<option value="all">全部形态 (${meta.total_records || 8291})</option>`
    + types.map(t => `<option value="${esc(t.key)}" ${MC_STATE.type === t.key ? 'selected' : ''}>${esc(t.label)} (${t.count})</option>`).join('')
    + `</select>`
    + `<select class="date-sel" id="mcRegimeSel" style="display:inline-block;">`
    + `<option value="all">全部牛熊相位</option>`
    + `<option value="freeze">❄️ 极寒冰点期 (抄底反指)</option>`
    + `<option value="boil">🔥 沸点狂热期 (见顶预警)</option>`
    + `<option value="bull">🚀 看多/主升态</option>`
    + `<option value="bear">🛡️ 看空/防守态</option>`
    + `</select>`
    + `<select class="date-sel" id="mcSortSel" style="display:inline-block;">`
    + `<option value="rel">🎯 相关度优先</option>`
    + `<option value="date">🕒 时间最新</option>`
    + `<option value="e20_desc">📈 事后T+20超额最高</option>`
    + `<option value="e20_asc">📉 事后T+20回撤最大</option>`
    + `</select>`
    + `<button class="mini-action-btn" type="button" onclick="resetMasterCorpusFilters()">重置</button>`
    + `</div>`
    + `<div class="chips" id="mcSchoolPills" style="margin-bottom:8px;"></div>`
    + `<details class="clean-fold" open style="margin-top:4px;">`
    + `<summary style="padding:6px 10px;font-size:0.8125rem;"><span>⚡ 24 个高频实战战术一键速查胶囊</span><span class="card-meta">点击即搜</span></summary>`
    + `<div class="chips" id="mcQuickChips" style="padding:8px 10px 6px;flex-wrap:wrap;">`
    + chips.map(c => `<button class="chip" type="button" data-mcq="${esc(c.q)}" onclick="applyMasterCorpusChip(this.dataset.mcq)">${esc(c.label)}</button>`).join('')
    + `</div>`
    + `</details>`
    + `<div id="mcEmpiricalBar" style="margin-top:10px;"></div>`
    + `</div>`
    + `<div id="mcResultList" class="reader-scope" style="display:flex;flex-direction:column;gap:10px;"></div>`
    + `<div id="mcLoadMoreBox" style="text-align:center;margin:14px 0;"></div>`;

  let timer = 0;
  $('mcSearchInput').addEventListener('input', e => {
    clearTimeout(timer);
    const val = e.target.value;
    timer = setTimeout(() => {
      MC_STATE.q = val.trim();
      MC_STATE.limit = 30;
      _updateMasterCorpusResults(corpus);
    }, 90);
  });
  $('mcTypeSel').addEventListener('change', e => {
    MC_STATE.type = e.target.value;
    MC_STATE.limit = 30;
    _updateMasterCorpusResults(corpus);
  });
  $('mcRegimeSel').addEventListener('change', e => {
    MC_STATE.regime = e.target.value;
    MC_STATE.limit = 30;
    _updateMasterCorpusResults(corpus);
  });
  $('mcSortSel').addEventListener('change', e => {
    MC_STATE.sort = e.target.value;
    MC_STATE.limit = 30;
    _updateMasterCorpusResults(corpus);
  });
}

function applyMasterCorpusChip(q) {
  MC_STATE.q = String(q || '').trim();
  MC_STATE.limit = 30;
  if ($('mcSearchInput')) $('mcSearchInput').value = MC_STATE.q;
  const corpus = (typeof VAULT_CACHE !== 'undefined' && VAULT_CACHE.masterCorpus) || window.__MASTER_CORPUS__;
  if (corpus) _updateMasterCorpusResults(corpus);
}

function setMasterCorpusSchool(sc) {
  MC_STATE.school = sc;
  MC_STATE.limit = 30;
  const corpus = (typeof VAULT_CACHE !== 'undefined' && VAULT_CACHE.masterCorpus) || window.__MASTER_CORPUS__;
  if (corpus) _updateMasterCorpusResults(corpus);
}

function resetMasterCorpusFilters() {
  MC_STATE.q = '';
  MC_STATE.school = 'all';
  MC_STATE.type = 'all';
  MC_STATE.regime = 'all';
  MC_STATE.sort = 'rel';
  MC_STATE.limit = 30;
  if ($('mcSearchInput')) $('mcSearchInput').value = '';
  if ($('mcTypeSel')) $('mcTypeSel').value = 'all';
  if ($('mcRegimeSel')) $('mcRegimeSel').value = 'all';
  if ($('mcSortSel')) $('mcSortSel').value = 'rel';
  const corpus = (typeof VAULT_CACHE !== 'undefined' && VAULT_CACHE.masterCorpus) || window.__MASTER_CORPUS__;
  if (corpus) _updateMasterCorpusResults(corpus);
}

function _updateMasterCorpusResults(corpus) {
  const recs = corpus.records || [];
  const parsed = _parseCorpusBooleanQuery(MC_STATE.q);
  const schoolCounts = {};
  let totalPreSchool = 0;
  const scored = [];

  for (let i = 0; i < recs.length; i++) {
    const r = recs[i];
    if (MC_STATE.type !== 'all' && r.tp !== MC_STATE.type) continue;
    if (MC_STATE.regime !== 'all') {
      const rg = String(r.rg || '');
      const ss = Number(r.ss);
      if (MC_STATE.regime === 'freeze' && !(rg === 'freeze' || (!isNaN(ss) && ss <= -0.75))) continue;
      if (MC_STATE.regime === 'boil' && !(rg === 'boil' || (!isNaN(ss) && ss >= 0.65))) continue;
      if (MC_STATE.regime === 'bull' && rg !== 'bull' && rg !== 'boil') continue;
      if (MC_STATE.regime === 'bear' && rg !== 'bear' && rg !== 'freeze') continue;
    }

    if (! r._searchBlob) {
      r._searchBlob = [r.ti, r.qt, r.bd, r.sc, r.au, r.dt, (r.tg || []).join(' '), (r.cd || []).join(' '), (r.m && r.m.sw) || ''].join('\n').toLowerCase();
    }
    const blob = r._searchBlob;

    if (parsed.excludes.length) {
      let excluded = false;
      for (let e = 0; e < parsed.excludes.length; e++) {
        if (blob.includes(parsed.excludes[e])) { excluded = true; break; }
      }
      if (excluded) continue;
    }

    let score = 0;
    if (parsed.groups.length) {
      let allMatched = true;
      const tiLow = String(r.ti || '').toLowerCase();
      const qtLow = String(r.qt || '').toLowerCase();
      const tgLow = (r.tg || []).join(' ').toLowerCase();
      for (let g = 0; g < parsed.groups.length; g++) {
        const alts = parsed.groups[g];
        let grpScore = 0;
        for (let a = 0; a < alts.length; a++) {
          const term = alts[a];
          if (!blob.includes(term)) continue;
          let s = 2;
          if (tiLow.includes(term)) s += 10;
          if (tgLow.includes(term)) s += 7;
          if (qtLow.includes(term)) s += 5;
          if (r.cd && r.cd.includes(term)) s += 14;
          if (s > grpScore) grpScore = s;
        }
        if (grpScore === 0) { allMatched = false; break; }
        score += grpScore;
      }
      if (!allMatched) continue;
    } else {
      score = r.dt ? 1 : 0;
    }

    totalPreSchool++;
    const scName = r.sc || '其他';
    schoolCounts[scName] = (schoolCounts[scName] || 0) + 1;

    if (MC_STATE.school !== 'all' && scName !== MC_STATE.school) continue;
    scored.push({ r, score });
  }

  // 流派胶囊栏实时计数更新
  const spEl = $('mcSchoolPills');
  if (spEl) {
    const schools = ((corpus.meta && corpus.meta.schools) || []).map(x => x.name);
    const pills = [
      `<button class="chip ${MC_STATE.school === 'all' ? 'active' : ''}" type="button" onclick="setMasterCorpusSchool('all')">全部 (${totalPreSchool})</button>`
    ];
    schools.forEach(nm => {
      const cnt = schoolCounts[nm] || 0;
      if (cnt > 0 || MC_STATE.school === nm) {
        pills.push(`<button class="chip ${MC_STATE.school === nm ? 'active' : ''}" type="button" onclick="setMasterCorpusSchool('${_jsArg(nm)}')">${esc(nm)} (${cnt})</button>`);
      }
    });
    spEl.innerHTML = pills.join('');
  }

  // 排序
  const sortMode = MC_STATE.sort;
  scored.sort((a, b) => {
    if (sortMode === 'date') return String(b.r.dt || '').localeCompare(String(a.r.dt || ''));
    if (sortMode === 'e20_desc') {
      const av = (a.r.m && (a.r.m.e20 ?? a.r.m.h20)) ?? -999;
      const bv = (b.r.m && (b.r.m.e20 ?? b.r.m.h20)) ?? -999;
      return bv - av;
    }
    if (sortMode === 'e20_asc') {
      const av = (a.r.m && (a.r.m.e20 ?? a.r.m.h20)) ?? 999;
      const bv = (b.r.m && (b.r.m.e20 ?? b.r.m.h20)) ?? 999;
      return av - bv;
    }
    if (b.score !== a.score) return b.score - a.score;
    return String(b.r.dt || '').localeCompare(String(a.r.dt || ''));
  });

  MC_STATE.activeHits = scored.map(x => x.r);
  if ($('mcHitCountBadge')) {
    $('mcHitCountBadge').textContent = `命中 ${MC_STATE.activeHits.length.toLocaleString()} / ${(recs.length).toLocaleString()} 条`;
  }

  // 实时计算当前命中集合的事后 T+20 市场/行业实证胜率！
  const empEl = $('mcEmpiricalBar');
  if (empEl) {
    let h20Sum = 0, h20Win = 0, h20N = 0;
    let e20Sum = 0, e20Win = 0, e20N = 0;
    MC_STATE.activeHits.forEach(r => {
      const m = r.m;
      if (!m) return;
      if (m.h20 != null) { h20N++; h20Sum += Number(m.h20); if (Number(m.h20) > 0) h20Win++; }
      if (m.e20 != null) { e20N++; e20Sum += Number(m.e20); if (Number(m.e20) > 0) e20Win++; }
    });
    if (h20N >= 3 || e20N >= 3) {
      const h20Avg = h20N ? (h20Sum / h20N) : null;
      const e20Avg = e20N ? (e20Sum / e20N) : null;
      empEl.innerHTML = `<div class="stat-strip" style="margin:0;">`
        + `<div><span>📊 当前命中观点事后 T+20 实证</span><b class="mono">${Math.max(h20N, e20N)} 篇带后验样本</b></div>`
        + (h20Avg != null ? `<div><span>T+20 沪深300均值</span><b class="mono ${pCls(h20Avg)}">${fPct(h20Avg)}</b> <span class="sub">(上涨率 ${(h20Win / h20N * 100).toFixed(0)}%)</span></div>` : '')
        + (e20Avg != null ? `<div><span>T+20 申万行业超额</span><b class="mono ${pCls(e20Avg)}">${fPct(e20Avg)}</b> <span class="sub">(跑赢率 ${(e20Win / e20N * 100).toFixed(0)}%)</span></div>` : '')
        + `</div>`;
    } else {
      empEl.innerHTML = '';
    }
  }

  _renderMasterCorpusSlice(parsed.terms);
}

function loadMoreMasterCorpus() {
  MC_STATE.limit += 30;
  const parsed = _parseCorpusBooleanQuery(MC_STATE.q);
  _renderMasterCorpusSlice(parsed.terms);
}

function _renderMasterCorpusSlice(terms) {
  const listEl = $('mcResultList'), moreEl = $('mcLoadMoreBox');
  if (!listEl) return;
  const hits = MC_STATE.activeHits || [];
  if (!hits.length) {
    listEl.innerHTML = `<div class="card"><div class="empty" style="padding:32px 12px;">未命中匹配的大师语料，请尝试减少交集关键词或切换「全部」流派。</div></div>`;
    if (moreEl) moreEl.innerHTML = '';
    return;
  }

  const slice = hits.slice(0, MC_STATE.limit);
  const tpMap = { article: '公众号原文', paid_article: '💎付费专享原典', book: '原典拆书', sector: '赛道词典', catalyst: '催化事件', chart: '🖼️大师批注K线', chart_theme: '题材周期/标定' };

  listEl.innerHTML = slice.map((r, idx) => {
    const m = r.m || {};
    const t20Badges = [];
    if (m.h20 != null) {
      t20Badges.push(`<span class="badge ${Number(m.h20) >= 0 ? 'b-up' : 'b-green'}" style="margin:0;">事后T+20 沪深300 ${fPct(m.h20)}</span>`);
    }
    if (m.e20 != null) {
      t20Badges.push(`<span class="badge ${Number(m.e20) >= 0 ? 'b-purple' : 'b-neu'}" style="margin:0;">${esc(m.sw ? m.sw + '超额 ' : '行业超额 ')}${fPct(m.e20)}</span>`);
    }
    const snip = _extractHitSnippet(r.bd || '', terms, 210);
    const codeBtns = (r.cd || []).slice(0, 4).map(c6 =>
      `<button class="chart-btn" type="button" onclick="event.stopPropagation();openChartDrawer('${_jsArg(c6)}','${_jsArg(c6)}','',null)">📈${esc(c6)}</button>`
    ).join(' ');

    return `<div class="card" style="margin:0;cursor:pointer;transition:border-color .15s;" onclick="openMasterCorpusDrawer(${idx})">`
      + `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;margin-bottom:6px;">`
      + `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">`
      + `<span class="badge b-brand" style="margin:0;">${esc(r.sc || '大师')}</span>`
      + `<span class="badge b-neu" style="margin:0;">${esc(tpMap[r.tp] || r.tp)}</span>`
      + (r.dt ? `<span class="mono sub" style="font-size:0.8125rem;">${esc(r.dt)}</span>` : '')
      + `<b style="font-size:1.02em;">${_highlightCorpusHtml(r.ti || '无标题', terms)}</b>`
      + `</div>`
      + `<div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">${t20Badges.join('')}</div>`
      + `</div>`
      + (r.qt ? `<div style="padding:7px 11px;margin:6px 0;border-left:3px solid var(--brand);background:var(--bg-soft,rgba(37,99,235,0.05));border-radius:0 6px 6px 0;font-size:0.94em;line-height:1.65;">💡 ${_highlightCorpusHtml(r.qt, terms)}</div>` : '')
      + (snip ? `<div class="sub" style="font-size:0.92em;line-height:1.7;">${_highlightCorpusHtml(snip, terms)}</div>` : '')
      + `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px;">`
      + `<div style="display:flex;gap:5px;flex-wrap:wrap;">${(r.tg || []).slice(0, 5).map(t => `<span class="cmdk-tag">${_highlightCorpusHtml(t, terms)}</span>`).join('')}</div>`
      + `<div style="display:flex;align-items:center;gap:6px;">${codeBtns}<span class="sub" style="font-size:0.78rem;color:var(--brand);">全文精读 ›</span></div>`
      + `</div>`
      + `</div>`;
  }).join('');

  if (moreEl) {
    moreEl.innerHTML = hits.length > MC_STATE.limit
      ? `<button class="mini-action-btn" type="button" style="padding:8px 20px;font-size:0.9rem;" onclick="loadMoreMasterCorpus()">加载更多（已显示 ${slice.length} / ${hits.length} 条）</button>`
      : '';
  }
}

function openMasterCorpusDrawer(idx) {
  const hits = MC_STATE.activeHits || [];
  if (idx < 0 || idx >= hits.length) return;
  MC_STATE.drawerIdx = idx;
  const r = hits[idx];
  const bd = $('mcBackdrop'), dr = $('mcDrawer');
  if (!bd || !dr) return;
  bd.classList.remove('hidden');
  dr.classList.remove('hidden');

  const terms = _parseCorpusBooleanQuery(MC_STATE.q).terms;
  const m = r.m || {};
  const metricsRow = [];
  if (m.h5 != null) metricsRow.push(`T+5 沪深300: <b class="mono ${pCls(m.h5)}">${fPct(m.h5)}</b>`);
  if (m.h20 != null) metricsRow.push(`T+20 沪深300: <b class="mono ${pCls(m.h20)}">${fPct(m.h20)}</b>`);
  if (m.z20 != null) metricsRow.push(`T+20 中证1000: <b class="mono ${pCls(m.z20)}">${fPct(m.z20)}</b>`);
  if (m.e20 != null) metricsRow.push(`T+20 ${esc(m.sw || '行业')}超额: <b class="mono ${pCls(m.e20)}">${fPct(m.e20)}</b>`);
  if (m.h60 != null || m.e60 != null) metricsRow.push(`T+60: <b class="mono">${fPct(m.e60 ?? m.h60)}</b>`);

  const paras = String(r.bd || '').split(/\n+/).filter(Boolean).map(p => {
    const cleanP = p.replace(/\*\*(.+?)\*\*/g, '$1');
    return `<p style="margin:0 0 12px;line-height:1.82;">${_highlightCorpusHtml(cleanP, terms)}</p>`;
  }).join('');
  const charCount = String(r.bd || '').replace(/\s+/g, '').length;

  dr.innerHTML = `<div class="rt-hd" style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:14px 18px;border-bottom:1px solid var(--line);">`
    + `<div>`
    + `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;">`
    + `<span class="badge b-brand" style="margin:0;">${esc(r.sc || '')}</span>`
    + (r.au ? `<span class="sub" style="font-size:0.8125rem;">${esc(r.au)}</span>` : '')
    + (r.dt ? `<span class="mono sub" style="font-size:0.8125rem;">· ${esc(r.dt)}</span>` : '')
    + (charCount ? `<span class="mono sub" style="font-size:0.78rem;">· 全文 ${charCount} 字</span>` : '')
    + `</div>`
    + `<div style="font-weight:700;font-size:1.08rem;">${_highlightCorpusHtml(r.ti || '', terms)}</div>`
    + `</div>`
    + `<div style="display:flex;align-items:center;gap:6px;">`
    + `<button class="mini-action-btn" type="button" ${idx <= 0 ? 'disabled' : ''} onclick="openMasterCorpusDrawer(${idx - 1})">‹ 上一条</button>`
    + `<button class="mini-action-btn" type="button" ${idx >= hits.length - 1 ? 'disabled' : ''} onclick="openMasterCorpusDrawer(${idx + 1})">下一条 ›</button>`
    + `<button class="mini-action-btn" type="button" onclick="copyMasterCorpusCitation()">📋 复制金句</button>`
    + `<button class="rt-close" type="button" onclick="closeMasterCorpusDrawer()">✕</button>`
    + `</div>`
    + `</div>`
    + `<div style="padding:16px 20px 36px;overflow-y:auto;max-height:calc(100vh - 78px);font-size:var(--reader-font-size,17px);">`
    + (r.bc ? `<div class="sub" style="font-size:0.8125rem;margin-bottom:10px;">📂 来源章节：${esc(r.bc)}</div>` : '')
    + (metricsRow.length ? `<div style="padding:9px 12px;margin-bottom:12px;border-radius:8px;background:var(--bg-soft,rgba(16,185,129,0.08));font-size:0.875rem;display:flex;gap:14px;flex-wrap:wrap;">📊 事后市场真实验证 ｜ ${metricsRow.join(' · ')}</div>` : '')
    + (r.qt ? `<div style="padding:10px 14px;margin-bottom:14px;border-left:4px solid var(--brand);background:var(--bg-soft,rgba(37,99,235,0.06));border-radius:0 8px 8px 0;font-weight:600;line-height:1.7;">💡 ${_highlightCorpusHtml(r.qt, terms)}</div>` : '')
    + (r.tp === 'chart' ? `<div style="margin-bottom:14px;"><button class="mini-action-btn" type="button" style="font-weight:700;color:var(--brand);border-color:var(--brand);" onclick="closeMasterCorpusDrawer();if(typeof openChartEyeCardDirect==='function')openChartEyeCardDirect('${_jsArg(r.card_id || String(r.id || '').replace(/^chart_/, ''))}')">🔍 打开 228 图鉴超清无级缩放看图台</button>` + (r.web_img ? `<div style="margin-top:8px;border:1px solid var(--border);border-radius:10px;padding:6px;background:var(--surface-2);text-align:center;"><img src="${esc(r.web_img)}" alt="${esc(r.ti || '')}" style="max-width:100%;height:auto;border-radius:6px;cursor:zoom-in;" onclick="closeMasterCorpusDrawer();if(typeof openChartEyeCardDirect==='function')openChartEyeCardDirect('${_jsArg(r.card_id || String(r.id || '').replace(/^chart_/, ''))}')"/></div>` : '') + `</div>` : '')
    + (r.cd && r.cd.length ? `<div style="margin-bottom:12px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;"><span class="sub" style="font-size:0.8125rem;">关联标的：</span>${r.cd.map(c6 => `<button class="chart-btn" type="button" onclick="closeMasterCorpusDrawer();openChartDrawer('${_jsArg(c6)}','${_jsArg(c6)}','',null)">📈 ${esc(c6)} 看K线</button>`).join('')}</div>` : '')
    + `<div>${paras || '<div class="sub">（无额外扩展正文）</div>'}</div>`
    + `</div>`;
}

function closeMasterCorpusDrawer() {
  MC_STATE.drawerIdx = -1;
  if ($('mcBackdrop')) $('mcBackdrop').classList.add('hidden');
  if ($('mcDrawer')) $('mcDrawer').classList.add('hidden');
}

function copyMasterCorpusCitation() {
  const r = (MC_STATE.activeHits || [])[MC_STATE.drawerIdx];
  if (!r) return;
  const cite = `> 【${r.sc}${r.dt ? ' · ' + r.dt : ''}】《${r.ti}》\n> 核心观点：${r.qt || ''}\n${(r.bd || '').slice(0, 600)}`;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(cite).then(() => { if (typeof toast === 'function') toast('✅ 已复制大师语料 Markdown 引用'); }).catch(() => {});
  }
}
