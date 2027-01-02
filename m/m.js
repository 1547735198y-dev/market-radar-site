/* ============================================================================
 * 复盘雷达 Mobile App (/m/m.js)
 * Apple HIG 4-Tab architecture · Zero external dependencies · Client-side AES-256-GCM
 * ============================================================================ */
(function () {
  'use strict';

  const THEME_KEY = 'm_theme_mode_v1';
  const FONT_KEY = 'm_brief_font_v1';
  const LEGACY_PASS_KEY = 'radar_brief_pass_v1';
  const IDB_NAME = 'radar_crypto_v2';
  const IDB_STORE = 'keys';
  const IDB_KEY_ID = 'pbkdf2_base_key';

  const TAB_TITLES = {
    overview: '今日复盘',
    portfolio: '实盘持仓',
    briefs: '每日简报',
    radar: '实时雷达',
  };

  const STATE = {
    tab: 'overview',
    theme: safeGet(THEME_KEY) || 'auto', // 'auto' | 'dark' | 'light'
    briefFont: Number(safeGet(FONT_KEY) || 16),

    // Public overview data
    latest: null,
    latestErr: '',
    overviewBoardMode: 'concepts', // 'concepts' | 'rps'
    guidanceExpanded: false,
    indexQuotes: {},

    // Encrypted private data (shared between Portfolio & Briefs)
    briefsIndex: null,
    selectedBriefDate: '',
    latestBriefsRaw: null,
    briefsRawByDate: {},
    briefsDecByDate: {},
    latestPrivate: null, // decrypted latest briefs bundle
    locked: true,
    baseKey: null, // non-extractable PBKDF2 CryptoKey in memory
    rememberKey: true,

    // Portfolio view state
    holdingSort: 'weight', // 'weight' | 'pnl' | 'stop'
    holdingQuotes: {},
    holdingQuoteTime: '',
    holdingQuoteLive: false,

    // Briefs view state
    briefSlot: 'morning', // 'morning' | 'wechat' | 'sentinel'
    briefExpandAll: false,

    // Live radar state
    radarBundle: null,
    radarLoading: false,
    radarErr: '',
    radarSub: 'dual', // 'dual' | 'early' | 'zt' | 'hot'
    radarFilter: 'all', // 'all' | 'mtp' | 'rps90' | 'zt'
    radarQuery: '',
  };

  const _derivedKeyCache = new Map();

  /* ---------- Utilities ---------- */
  function $(id) { return document.getElementById(id); }

  function safeGet(k) {
    try { return localStorage.getItem(k); } catch (_) { return null; }
  }
  function safeSet(k, v) {
    try { localStorage.setItem(k, v); } catch (_) {}
  }
  function safeDel(k) {
    try { localStorage.removeItem(k); } catch (_) {}
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtDate(d) {
    const s = String(d || '').replace(/[^0-9]/g, '');
    if (s.length === 8) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
    return String(d || '--');
  }

  function fmtShortDate(d) {
    const s = String(d || '').replace(/[^0-9]/g, '');
    if (s.length === 8) return `${s.slice(4, 6)}-${s.slice(6, 8)}`;
    return String(d || '--');
  }

  function fmtNum(v, digits = 2) {
    const n = Number(v);
    if (!Number.isFinite(n)) return '--';
    return n.toFixed(digits);
  }

  function isEtfCode(code, assetType) {
    if (String(assetType || '').toUpperCase().includes('ETF')) return true;
    const c = String(code || '').replace(/[^0-9]/g, '');
    return /^(51|56|58|15|16)/.test(c);
  }

  function fmtPrice(v, code, assetType) {
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) return '--';
    return n.toFixed(isEtfCode(code, assetType) ? 3 : 2);
  }

  function fmtSignedPct(v, digits = 2) {
    const n = Number(v);
    if (!Number.isFinite(n)) return '--';
    const sign = n > 0 ? '+' : '';
    return `${sign}${n.toFixed(digits)}%`;
  }

  function fmtSignedYuan(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return '--';
    const sign = n > 0 ? '+' : (n < 0 ? '-' : '');
    const abs = Math.abs(n);
    if (abs >= 10000) return `${sign}¥${(abs / 10000).toFixed(2)}万`;
    return `${sign}¥${abs.toFixed(0)}`;
  }

  function fmtAsset(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return '--';
    if (Math.abs(n) >= 10000) return `¥${(n / 10000).toFixed(2)}万`;
    return `¥${n.toFixed(0)}`;
  }

  function fmtYi(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return '--';
    if (Math.abs(n) >= 10000) return `${(n / 10000).toFixed(2)}万亿`;
    return `${n.toFixed(0)}亿`;
  }

  function fmtAmountRaw(v) {
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) return '--';
    if (n >= 1e8) return `${(n / 1e8).toFixed(2)}亿`;
    if (n >= 1e4) return `${(n / 1e4).toFixed(0)}万`;
    return String(Math.round(n));
  }

  function pctClass(v) {
    const n = Number(v);
    if (!Number.isFinite(n) || Math.abs(n) < 0.005) return 'val-muted';
    return n > 0 ? 'val-up' : 'val-down';
  }

  function pctArrow(v) {
    const n = Number(v);
    if (!Number.isFinite(n) || Math.abs(n) < 0.005) return '';
    return n > 0 ? '▲ ' : '▼ ';
  }

  function stockExternalUrls(code6, stdCode) {
    const c = String(code6 || '').replace(/[^0-9]/g, '');
    let mkt = 'SZ';
    if (stdCode && /^(SH|SZ|BJ)/i.test(stdCode)) {
      mkt = stdCode.slice(0, 2).toUpperCase();
    } else if (/^(5|6|9)/.test(c)) {
      mkt = c.startsWith('92') ? 'BJ' : 'SH';
    } else if (/^(4|8)/.test(c)) {
      mkt = 'BJ';
    }
    const emPrefix = mkt === 'SH' ? 'sh' : (mkt === 'BJ' ? 'bj' : 'sz');
    return {
      em: `https://quote.eastmoney.com/${emPrefix}${c}.html`,
      xq: `https://xueqiu.com/S/${mkt}${c}`,
    };
  }

  let _toastTimer = null;
  function showToast(msg, ms = 2200) {
    const el = $('toastEl');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(_toastTimer);
    _toastTimer = setTimeout(() => { el.hidden = true; }, ms);
  }

  /* ---------- Theme Management (Auto + 1-Tap Switch) ---------- */
  function isEffectiveDark() {
    if (STATE.theme === 'dark') return true;
    if (STATE.theme === 'light') return false;
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }

  function applyTheme(mode, notify = false) {
    STATE.theme = ['auto', 'dark', 'light'].includes(mode) ? mode : 'auto';
    safeSet(THEME_KEY, STATE.theme);
    const root = document.documentElement;
    if (STATE.theme === 'auto') {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', STATE.theme);
    }
    const dark = isEffectiveDark();
    const meta = $('metaThemeColor');
    if (meta) meta.setAttribute('content', dark ? '#000000' : '#f2f2f7');
    updateThemeIcon();
    if (notify) {
      const labels = { auto: '主题：跟随系统', dark: '主题：深色模式', light: '主题：浅色模式' };
      showToast(labels[STATE.theme]);
    }
  }

  function updateThemeIcon() {
    const svg = $('themeIcon');
    if (!svg) return;
    if (STATE.theme === 'dark') {
      svg.innerHTML = '<path d="M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a7 7 0 0 0 10.7 10.7Z" fill="currentColor"/>';
    } else if (STATE.theme === 'light') {
      svg.innerHTML = '<circle cx="12" cy="12" r="4.5" fill="currentColor"/><path d="M12 2.5v2.2M12 19.3v2.2M4.7 4.7l1.6 1.6M17.7 17.7l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.7 19.3l1.6-1.6M17.7 6.3l1.6-1.6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';
    } else {
      // Auto half-moon / contrast icon
      svg.innerHTML = '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17V3.5Z" fill="currentColor"/>';
    }
  }

  function cycleTheme() {
    const order = ['auto', 'dark', 'light'];
    const next = order[(order.indexOf(STATE.theme) + 1) % order.length];
    applyTheme(next, true);
  }

  /* ---------- IndexedDB & WebCrypto (100% compatible with Desktop /) ---------- */
  function idbOpen() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error('no idb'));
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) {
          req.result.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbGet(key) {
    try {
      const db = await idbOpen();
      return await new Promise((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const r = tx.objectStore(IDB_STORE).get(key);
        r.onsuccess = () => resolve(r.result || null);
        r.onerror = () => resolve(null);
      });
    } catch (_) { return null; }
  }

  async function idbPut(key, val) {
    try {
      const db = await idbOpen();
      await new Promise((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(val, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch (_) {}
  }

  async function idbClear() {
    try {
      const db = await idbOpen();
      await new Promise((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch (_) {}
  }

  function b64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function importBaseKey(password) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error('当前环境不支持 Web Crypto（需通过 HTTPS 访问）');
    }
    return window.crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      'PBKDF2',
      false,
      ['deriveKey']
    );
  }

  async function decryptCryptoObj(cryptoObj, baseKey) {
    const cacheTag = `${cryptoObj.salt}:${cryptoObj.iter || 120000}`;
    let aesKey = _derivedKeyCache.get(cacheTag);
    if (!aesKey) {
      aesKey = await window.crypto.subtle.deriveKey(
        {
          name: 'PBKDF2',
          salt: b64ToBytes(cryptoObj.salt),
          iterations: Number(cryptoObj.iter || 120000),
          hash: 'SHA-256',
        },
        baseKey,
        { name: 'AES-GCM', length: 256 },
        false,
        ['decrypt']
      );
      _derivedKeyCache.set(cacheTag, aesKey);
    }
    const plainBuf = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: b64ToBytes(cryptoObj.iv) },
      aesKey,
      b64ToBytes(cryptoObj.ct)
    );
    if (cryptoObj.encoding === 'gzip' && typeof DecompressionStream === 'function') {
      const ds = new DecompressionStream('gzip');
      const stream = new Blob([plainBuf]).stream().pipeThrough(ds);
      return new Response(stream).json();
    }
    return JSON.parse(new TextDecoder().decode(plainBuf));
  }

  async function decryptBriefDoc(rawDoc, baseKey) {
    if (!rawDoc) return null;
    if (!rawDoc.encrypted || !rawDoc.crypto) return rawDoc;
    const dec = await decryptCryptoObj(rawDoc.crypto, baseKey);
    return {
      ...rawDoc,
      encrypted: false,
      slots: dec.slots || {},
      today_slots: dec.today_slots || {},
      portfolio: dec.portfolio || {},
      redteam: dec.redteam || {},
      account_rules: dec.account_rules || {},
      constitution_audit: dec.constitution_audit || {},
    };
  }

  async function tryAutoUnlock() {
    if (!STATE.latestBriefsRaw) return false;
    if (!STATE.latestBriefsRaw.encrypted) {
      STATE.locked = false;
      STATE.latestPrivate = STATE.latestBriefsRaw;
      const d = STATE.latestBriefsRaw.date || STATE.selectedBriefDate || 'latest';
      STATE.briefsDecByDate[d] = STATE.latestPrivate;
      return true;
    }

    // 1. Try IndexedDB shared non-extractable CryptoKey (shared with desktop /)
    let savedKey = null;
    const rec = await idbGet(IDB_KEY_ID);
    if (rec && rec.key && (!rec.expiresAt || Date.now() < rec.expiresAt)) {
      savedKey = rec.key;
    }
    // 2. Legacy plaintext localStorage migration
    const legacyPwd = !savedKey ? (safeGet(LEGACY_PASS_KEY) || '').trim() : '';
    if (!savedKey && !legacyPwd) {
      STATE.locked = true;
      return false;
    }
    try {
      const bk = savedKey || await importBaseKey(legacyPwd);
      const dec = await decryptBriefDoc(STATE.latestBriefsRaw, bk);
      STATE.baseKey = bk;
      STATE.locked = false;
      STATE.latestPrivate = dec;
      const d = dec.date || STATE.selectedBriefDate || 'latest';
      STATE.briefsDecByDate[d] = dec;
      if (legacyPwd) {
        await idbPut(IDB_KEY_ID, { key: bk, expiresAt: Date.now() + 30 * 86400 * 1000 });
        safeDel(LEGACY_PASS_KEY);
      }
      return true;
    } catch (_) {
      STATE.locked = true;
      return false;
    }
  }

  async function unlockWithPassword(password, remember) {
    const pwd = String(password || '').trim();
    if (!pwd) throw new Error('请输入解锁口令');
    if (!STATE.latestBriefsRaw) await fetchBriefsLatest();
    const bk = await importBaseKey(pwd);
    _derivedKeyCache.clear();
    const dec = await decryptBriefDoc(STATE.latestBriefsRaw, bk);
    STATE.baseKey = bk;
    STATE.locked = false;
    STATE.latestPrivate = dec;
    const d = dec.date || STATE.selectedBriefDate || 'latest';
    STATE.briefsDecByDate[d] = dec;
    if (remember) {
      await idbPut(IDB_KEY_ID, { key: bk, expiresAt: Date.now() + 30 * 86400 * 1000 });
      safeDel(LEGACY_PASS_KEY);
    } else {
      await idbClear();
      safeDel(LEGACY_PASS_KEY);
    }
    updatePortfolioBadge();
    fetchHoldingQuotes().then(() => {
      if (STATE.tab === 'portfolio') renderPortfolio();
      updatePortfolioBadge();
    });
    return dec;
  }

  async function lockNow() {
    STATE.locked = true;
    STATE.baseKey = null;
    STATE.latestPrivate = null;
    STATE.briefsDecByDate = {};
    STATE.holdingQuotes = {};
    STATE.holdingQuoteLive = false;
    _derivedKeyCache.clear();
    await idbClear();
    safeDel(LEGACY_PASS_KEY);
    updatePortfolioBadge();
    renderActiveTab();
    showToast('已锁定私密实盘与简报');
  }

  /* ---------- Network Fetchers ---------- */
  async function fetchJson(url) {
    const sep = url.includes('?') ? '&' : '?';
    const res = await fetch(`${url}${sep}_t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  async function fetchLatestOverview() {
    try {
      STATE.latest = await fetchJson('../data/latest.json');
      STATE.latestErr = '';
      if (STATE.latest && STATE.latest.view_date) {
        $('headerDate').textContent = fmtShortDate(STATE.latest.view_date);
      }
      fetchIndexQuotes();
    } catch (e) {
      STATE.latestErr = e.message || '加载失败';
    }
  }

  async function fetchIndexQuotes() {
    const indices = (STATE.latest && STATE.latest.elder_market && STATE.latest.elder_market.indices) || [];
    if (!indices.length) return;
    const syms = indices.map((x) => {
      const ts = String(x.ts_code || '');
      if (ts.endsWith('.SH')) return 'sh' + ts.slice(0, 6);
      if (ts.endsWith('.SZ')) return 'sz' + ts.slice(0, 6);
      return x.code6 || '';
    }).filter(Boolean);
    if (!syms.length) return;
    try {
      const res = await fetchJson(`../api/quotes?codes=${encodeURIComponent(syms.join(','))}`);
      if (res && res.ok && res.quotes) {
        STATE.indexQuotes = res.quotes;
        if (STATE.tab === 'overview') renderOverview();
      }
    } catch (_) {
      // Gracefully keep closing snapshot
    }
  }

  async function fetchBriefsLatest() {
    const [idx, latest] = await Promise.all([
      fetchJson('../data/briefs_index.json').catch(() => null),
      fetchJson('../data/briefs_latest.json'),
    ]);
    if (idx) STATE.briefsIndex = idx;
    STATE.latestBriefsRaw = latest;
    const d = (latest && latest.date) || (idx && idx.latest) || '';
    if (!STATE.selectedBriefDate) STATE.selectedBriefDate = d;
    if (d) STATE.briefsRawByDate[d] = latest;
  }

  async function loadBriefDate(dateStr) {
    STATE.selectedBriefDate = dateStr;
    if (!dateStr) return;
    if (STATE.briefsDecByDate[dateStr]) {
      renderBriefs();
      return;
    }
    try {
      let raw = STATE.briefsRawByDate[dateStr];
      if (!raw) {
        raw = await fetchJson(`../data/briefs_${dateStr}.json`);
        STATE.briefsRawByDate[dateStr] = raw;
      }
      if (!STATE.locked && STATE.baseKey) {
        STATE.briefsDecByDate[dateStr] = await decryptBriefDoc(raw, STATE.baseKey);
      } else if (!raw.encrypted) {
        STATE.briefsDecByDate[dateStr] = raw;
      }
    } catch (e) {
      showToast(`加载 ${fmtDate(dateStr)} 简报失败`);
    }
    renderBriefs();
  }

  async function fetchHoldingQuotes(force = false) {
    if (STATE.locked || !STATE.latestPrivate) return;
    const holdings = (STATE.latestPrivate.portfolio && STATE.latestPrivate.portfolio.holdings) || [];
    const codes = holdings.map((h) => h.code).filter(Boolean);
    if (!codes.length) return;
    try {
      const url = `../api/quotes?codes=${encodeURIComponent(codes.join(','))}${force ? '&force=1' : ''}`;
      const res = await fetchJson(url);
      if (res && res.ok && res.quotes && Object.keys(res.quotes).length) {
        STATE.holdingQuotes = res.quotes;
        STATE.holdingQuoteTime = (res.updated_at || '').slice(11, 19);
        STATE.holdingQuoteLive = true;
      }
    } catch (_) {
      STATE.holdingQuoteLive = false;
    }
  }

  async function fetchRadarBundle(force = false) {
    STATE.radarLoading = true;
    STATE.radarErr = '';
    if (STATE.tab === 'radar') renderRadar();
    try {
      STATE.radarBundle = await fetchJson(`../api/bundle${force ? '?force=1' : ''}`);
      STATE.radarErr = '';
    } catch (e) {
      STATE.radarErr = e.message || '无法连接实时雷达服务';
    } finally {
      STATE.radarLoading = false;
      if (STATE.tab === 'radar') renderRadar();
    }
  }

  /* ---------- Computed Live Holding Metrics ---------- */
  function enrichHoldings() {
    const p = (STATE.latestPrivate && STATE.latestPrivate.portfolio) || {};
    const list = Array.isArray(p.holdings) ? p.holdings : [];
    let totalMv = 0;
    let totalLiveDayPnl = 0;
    let totalHoldPnl = 0;
    let breachedCount = 0;

    const enriched = list.map((h) => {
      const q = STATE.holdingQuotes[h.code] || null;
      const qty = Number(h.quantity || 0);
      const cost = Number(h.cost || 0);
      const baseClose = Number(h.close || 0);
      const price = (q && Number(q.price) > 0) ? Number(q.price) : baseClose;
      const prevClose = (q && Number(q.prev_close) > 0) ? Number(q.prev_close) : baseClose;
      const dayPct = (q && Number.isFinite(Number(q.pct))) ? Number(q.pct) : Number(h.day_profit_pct || 0);
      const mv = qty > 0 && price > 0 ? qty * price : Number(h.market_value || 0);
      const dayPnl = (q && prevClose > 0 && qty > 0)
        ? (price - prevClose) * qty
        : Number(h.day_profit || 0);
      const holdPnl = (cost > 0 && qty > 0 && price > 0)
        ? (price - cost) * qty
        : Number(h.hold_profit_yuan || 0);
      const holdRate = (cost > 0 && price > 0)
        ? ((price - cost) / cost) * 100
        : Number(h.hold_rate_pct || 0);

      const effStop = Number(h.effective_stop || h.hard_stop || 0);
      const stopDist = (effStop > 0 && price > 0)
        ? ((price - effStop) / price) * 100
        : (Number.isFinite(Number(h.stop_dist_pct)) ? Number(h.stop_dist_pct) : null);
      const stopBreached = effStop > 0 && price > 0 ? (price <= effStop) : !!h.stop_breached;
      if (stopBreached) breachedCount += 1;

      totalMv += mv;
      totalLiveDayPnl += dayPnl;
      totalHoldPnl += holdPnl;

      return {
        ...h,
        _livePrice: price,
        _dayPct: dayPct,
        _dayPnl: dayPnl,
        _mv: mv,
        _holdPnl: holdPnl,
        _holdRate: holdRate,
        _effStop: effStop,
        _stopDist: stopDist,
        _stopBreached: stopBreached,
        _hasLive: !!q,
      };
    });

    const avail = Number(p.available_funds || 0);
    const baseAsset = Number(p.total_asset || 0);
    const liveAsset = (totalMv > 0 && avail >= 0 && STATE.holdingQuoteLive)
      ? (totalMv + avail)
      : (baseAsset || totalMv);
    const posRatio = liveAsset > 0 ? (totalMv / liveAsset) * 100 : Number(p.position_ratio_pct || 0);
    const liveDayPct = liveAsset > 0 ? (totalLiveDayPnl / (liveAsset - totalLiveDayPnl || liveAsset)) * 100 : Number(p.day_profit_pct || 0);

    enriched.forEach((item) => {
      item._weight = liveAsset > 0 ? (item._mv / liveAsset) * 100 : Number(item.weight_pct || 0);
    });

    return {
      portfolio: p,
      items: enriched,
      liveAsset,
      totalMv,
      posRatio,
      totalLiveDayPnl,
      liveDayPct,
      totalHoldPnl,
      breachedCount,
    };
  }

  function updatePortfolioBadge() {
    const badge = $('portfolioBadge');
    if (!badge) return;
    if (STATE.locked || !STATE.latestPrivate) {
      badge.hidden = true;
      return;
    }
    const { breachedCount } = enrichHoldings();
    if (breachedCount > 0) {
      badge.textContent = String(breachedCount);
      badge.hidden = false;
    } else {
      badge.hidden = true;
    }
  }

  /* ---------- Render Tab 1: 今日速览 ---------- */
  function renderOverview() {
    const panel = $('panel-overview');
    if (!panel) return;
    if (!STATE.latest) {
      panel.innerHTML = `<div class="empty-state"><div class="empty-state__title">暂无复盘数据</div><div>${esc(STATE.latestErr || '请点击右上角刷新重试')}</div></div>`;
      return;
    }
    const d = STATE.latest;
    const reg = d.regime || {};
    const st = d.stats || {};
    const pz = d.prev_zt_perf || {};
    const br = d.breadth || {};
    const em = d.elder_market || {};

    const posCap = Number(reg.env_pos_cap_pct ?? 0);
    const regimeTone = posCap <= 20 ? 'val-down' : (posCap >= 60 ? 'val-up' : 'val-warn');
    const taoPillCls = reg.tao_mid_bull ? 'pill--up' : 'pill--down';
    const distCount = Number(reg.dist_days_25d ?? 0);
    const distPillCls = distCount >= 5 ? 'pill--up' : (distCount >= 3 ? 'pill--warn' : 'pill--down');
    const amtRatio = Number(reg.market_amount_ratio || 0);
    const amtLabel = reg.market_amount_yi ? `${fmtYi(reg.market_amount_yi)}${amtRatio ? ` (${amtRatio.toFixed(2)}x)` : ''}` : '--';

    const guidanceStr = String(d.guidance || '').trim();
    const needClamp = guidanceStr.length > 96;

    // Elder indices list
    const indices = Array.isArray(em.indices) ? em.indices : [];
    const indexRowsHtml = indices.map((idx) => {
      const ts = String(idx.ts_code || '');
      const sym = ts.endsWith('.SH') ? 'sh' + ts.slice(0, 6) : (ts.endsWith('.SZ') ? 'sz' + ts.slice(0, 6) : idx.code6);
      const live = STATE.indexQuotes[sym] || STATE.indexQuotes[idx.code6];
      const price = live ? live.price : idx.close;
      const pct = live ? live.pct : idx.pct_chg;
      const tideCls = idx.weekly_tide === 'bull' ? 'mini-tag--up' : 'mini-tag--down';
      const impMap = { green: ['脉冲绿', 'mini-tag--up'], blue: ['脉冲蓝', 'mini-tag--accent'], red: ['脉冲红', 'mini-tag--down'] };
      const impInfo = impMap[String(idx.daily_impulse || '').toLowerCase()] || [idx.daily_impulse || '--', ''];
      return `
        <div class="list-row">
          <div class="row-main">
            <div class="row-title">${esc(idx.name)} <span class="row-code mono">${esc(idx.code6 || '')}</span></div>
            <div class="row-sub">
              <span class="mini-tag ${tideCls}">${esc(idx.weekly_tide_label || (idx.weekly_tide === 'bull' ? '周线多头' : '周线空头'))}</span>
              <span class="mini-tag ${impInfo[1]}">${esc(impInfo[0])}</span>
              ${idx.channel_label ? `<span>${esc(idx.channel_label)}</span>` : ''}
            </div>
          </div>
          <div class="row-right tabular">
            <div class="row-price">${fmtNum(price, 2)}</div>
            <div class="row-pct ${pctClass(pct)}">${pctArrow(pct)}${fmtSignedPct(pct)}</div>
          </div>
        </div>
      `;
    }).join('');

    // Concept plates vs Sector RPS
    let boardRowsHtml = '';
    if (STATE.overviewBoardMode === 'concepts') {
      const plates = (d.concept_plates || []).slice(0, 10);
      boardRowsHtml = plates.map((pl) => `
        <div class="list-row">
          <div class="row-main">
            <div class="row-title">${esc(pl.name)} ${pl.etf_code ? `<span class="mini-tag mini-tag--accent mono">ETF ${esc(pl.etf_code)}</span>` : ''}</div>
            <div class="row-sub">
              ${pl.tag ? `<span class="mini-tag mini-tag--up">${esc(pl.tag)}</span>` : ''}
              ${pl.hot_tag ? `<span>${esc(pl.hot_tag)}</span>` : ''}
            </div>
          </div>
          <div class="row-right tabular">
            <div class="row-price ${pctClass(pl.pct)}">${pctArrow(pl.pct)}${fmtSignedPct(pl.pct)}</div>
            ${pl.etf_pct != null ? `<div class="row-pct val-muted">ETF ${fmtSignedPct(pl.etf_pct)}</div>` : ''}
          </div>
        </div>
      `).join('');
    } else {
      const rows = ((d.sector_rps_radar && d.sector_rps_radar.rows) || [])
        .slice()
        .sort((a, b) => (Number(b.score || 0) - Number(a.score || 0)))
        .slice(0, 12);
      boardRowsHtml = rows.map((r) => {
        const tags = (r.tags || []).slice(0, 2).map((t) => `<span class="mini-tag mini-tag--warn">${esc(t)}</span>`).join('');
        const leaders = (r.leaders || []).slice(0, 2).map((l) => esc(l.name)).join(' / ');
        return `
          <div class="list-row">
            <div class="row-main">
              <div class="row-title">${esc(r.industry)} ${r.etf_code ? `<span class="mini-tag mini-tag--accent mono">${esc(r.etf_code)}</span>` : ''}</div>
              <div class="row-sub">${tags}${leaders ? `<span>${leaders}</span>` : ''}</div>
            </div>
            <div class="row-right tabular">
              <div class="row-price ${pctClass(r.ret1_pct)}">${fmtSignedPct(r.ret1_pct)}</div>
              <div class="row-pct val-muted">RPS50 ${fmtNum(r.rps50, 0)} · 120 ${fmtNum(r.rps120, 0)}</div>
            </div>
          </div>
        `;
      }).join('');
    }

    panel.innerHTML = `
      <div class="card">
        <div class="hero-top">
          <div>
            <div class="hero-eyebrow">市场环境定调 · ${esc(fmtDate(d.view_date))}</div>
            <div class="hero-regime ${regimeTone}">${esc(reg.label || '观察')}</div>
          </div>
          <div class="hero-cap-box tabular">
            <div class="hero-cap-val ${regimeTone}">≤ ${esc(posCap)}%</div>
            <div class="hero-cap-lbl">建议总仓上限</div>
          </div>
        </div>
        <div class="pill-row tabular">
          <span class="pill ${taoPillCls}">陶博士：${esc(reg.tao_mid_signal || '--')}</span>
          <span class="pill ${distPillCls}">25日派发：${esc(distCount)}天</span>
          <span class="pill">两市成交：${esc(amtLabel)}</span>
          ${reg.scalpel_state ? `<span class="pill pill--accent">${esc(reg.scalpel_state)}</span>` : ''}
        </div>
        ${guidanceStr ? `
          <div class="guidance-box ${needClamp && !STATE.guidanceExpanded ? 'guidance-box--clamped' : ''}">${esc(guidanceStr)}</div>
          ${needClamp ? `<button type="button" class="link-btn" id="btnToggleGuidance">${STATE.guidanceExpanded ? '收起作战要点 ▴' : '展开完整作战要点 ▾'}</button>` : ''}
        ` : ''}
      </div>

      <div class="metric-grid tabular">
        <div class="metric-tile">
          <div class="metric-tile__label">涨停 / 封板率</div>
          <div class="metric-tile__val val-up">${esc(st.zt_count ?? '--')} <span style="font-size:0.85rem;font-weight:600;color:var(--label-2);">(${fmtNum(st.seal_rate, 0)}%)</span></div>
          <div class="metric-tile__sub">炸板 ${esc(st.zb_count ?? 0)} · 跌停 ${esc(st.dt_count ?? 0)}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-tile__label">连板 / 空间板</div>
          <div class="metric-tile__val">${esc(st.lian_count ?? '--')} <span style="font-size:0.85rem;font-weight:600;color:var(--label-2);">最高 ${esc(st.max_lbc ?? 0)}板</span></div>
          <div class="metric-tile__sub">情绪：${esc(st.mood_label || '--')}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-tile__label">昨涨停今日溢价</div>
          <div class="metric-tile__val ${pctClass(pz.avg_pct)}">${fmtSignedPct(pz.avg_pct)}</div>
          <div class="metric-tile__sub">红盘 ${fmtNum(pz.red_ratio, 0)}% · 晋级 ${fmtNum(pz.upgrade_rate, 0)}%</div>
        </div>
        <div class="metric-tile">
          <div class="metric-tile__label">市场宽度 (MA50上)</div>
          <div class="metric-tile__val">${fmtNum(br.pct_above_ma50, 1)}%</div>
          <div class="metric-tile__sub">250日新高 ${esc(br.nh_250 ?? 0)} / 新低 ${esc(br.nl_250 ?? 0)}</div>
        </div>
      </div>

      <div class="section-hd">
        <h2 class="section-hd__title">核心指数三屏脉冲</h2>
        <span class="section-hd__meta">${Object.keys(STATE.indexQuotes).length ? '已接实时价' : '收盘快照'}</span>
      </div>
      <div class="list">${indexRowsHtml || '<div class="list-row"><span class="val-muted">暂无指数数据</span></div>'}</div>

      <div class="section-hd">
        <h2 class="section-hd__title">主线板块与 RPS 前排</h2>
      </div>
      <div class="segmented" role="group" aria-label="板块视角切换">
        <button type="button" data-ov-board="concepts" aria-pressed="${STATE.overviewBoardMode === 'concepts'}">热门概念 TOP10</button>
        <button type="button" data-ov-board="rps" aria-pressed="${STATE.overviewBoardMode === 'rps'}">行业 RPS 小黄人</button>
      </div>
      <div class="list">${boardRowsHtml || '<div class="list-row"><span class="val-muted">暂无板块数据</span></div>'}</div>
    `;

    const gBtn = $('btnToggleGuidance');
    if (gBtn) {
      gBtn.addEventListener('click', () => {
        STATE.guidanceExpanded = !STATE.guidanceExpanded;
        renderOverview();
      });
    }
    panel.querySelectorAll('[data-ov-board]').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.overviewBoardMode = btn.dataset.ovBoard;
        renderOverview();
      });
    });
  }

  /* ---------- Reusable Inline Unlock Card ---------- */
  function renderLockCardHtml(scopeLabel) {
    return `
      <div class="lock-card">
        <div class="lock-icon-wrap" aria-hidden="true">
          <svg width="28" height="28" viewBox="0 0 24 24">
            <rect x="5" y="10" width="14" height="10" rx="2.5" fill="currentColor"/>
            <path d="M8 10V7.5a4 4 0 1 1 8 0V10" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
          </svg>
        </div>
        <h2>${esc(scopeLabel)}已加密</h2>
        <p>实盘持仓与每日简报均采用端到端 AES-256-GCM 加密存储，输入口令后仅在您手机本地解密，与桌面版共享免重复登录状态。</p>
        <form id="unlockForm" autocomplete="off">
          <input type="password" id="unlockPwdInput" class="field" placeholder="请输入个人解锁口令" autocomplete="current-password" />
          <div class="switch-row">
            <span>记住解锁状态（仅存不可导出密钥）</span>
            <button type="button" class="switch" id="unlockRemSwitch" role="switch" aria-checked="${STATE.rememberKey ? 'true' : 'false'}" aria-label="记住解锁状态"></button>
          </div>
          <button type="submit" class="btn btn--prominent btn--block" id="unlockSubmitBtn">解锁查看</button>
          <div class="err-text" id="unlockErrMsg" role="alert"></div>
        </form>
      </div>
    `;
  }

  function bindLockCardEvents(container) {
    const form = container.querySelector('#unlockForm');
    const sw = container.querySelector('#unlockRemSwitch');
    if (sw) {
      sw.addEventListener('click', () => {
        STATE.rememberKey = !STATE.rememberKey;
        sw.setAttribute('aria-checked', STATE.rememberKey ? 'true' : 'false');
      });
    }
    if (form) {
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const inp = container.querySelector('#unlockPwdInput');
        const btn = container.querySelector('#unlockSubmitBtn');
        const err = container.querySelector('#unlockErrMsg');
        const pwd = (inp && inp.value || '').trim();
        if (!pwd) {
          if (err) err.textContent = '请输入个人解锁口令';
          return;
        }
        if (btn) { btn.disabled = true; btn.textContent = '本地解密中…'; }
        if (err) err.textContent = '';
        try {
          await unlockWithPassword(pwd, STATE.rememberKey);
          showToast('已解锁实盘持仓与每日简报');
          renderActiveTab();
        } catch (e) {
          if (err) err.textContent = '口令不正确或浏览器不支持解密';
          if (btn) { btn.disabled = false; btn.textContent = '解锁查看'; }
        }
      });
    }
  }

  /* ---------- Render Tab 2: 实盘持仓 ---------- */
  function renderPortfolio() {
    const panel = $('panel-portfolio');
    if (!panel) return;
    if (STATE.locked || !STATE.latestPrivate) {
      panel.innerHTML = renderLockCardHtml('实盘持仓');
      bindLockCardEvents(panel);
      return;
    }

    const {
      portfolio: p,
      items,
      liveAsset,
      totalMv,
      posRatio,
      totalLiveDayPnl,
      liveDayPct,
      totalHoldPnl,
      breachedCount,
    } = enrichHoldings();

    const envCap = Number(p.env_cap_pct || (STATE.latest && STATE.latest.regime && STATE.latest.regime.env_pos_cap_pct) || 100);
    const riskPct = Number(p.total_risk_at_stop_pct || 0);
    const barW = Math.min(100, Math.max(0, posRatio));
    const barCls = posRatio > envCap + 10 ? 'pos-bar-fill--danger' : (posRatio > envCap ? 'pos-bar-fill--warn' : '');

    // Sort holdings
    const sorted = items.slice().sort((a, b) => {
      if (STATE.holdingSort === 'pnl') return b._holdRate - a._holdRate;
      if (STATE.holdingSort === 'stop') {
        const da = a._stopDist == null ? 999 : a._stopDist;
        const db = b._stopDist == null ? 999 : b._stopDist;
        return da - db;
      }
      return b._weight - a._weight;
    });

    const holdingsHtml = sorted.map((h) => {
      const stopTag = h._stopBreached
        ? `<span class="mini-tag mini-tag--up">⚠ 触及止损 ${fmtPrice(h._effStop, h.code, h.asset_type)}</span>`
        : (h._stopDist != null
          ? `<span class="mini-tag ${h._stopDist < 3 ? 'mini-tag--warn' : 'mini-tag--down'}">距止损 ${h._stopDist >= 0 ? '+' : ''}${h._stopDist.toFixed(1)}%</span>`
          : '<span class="mini-tag">未设止损</span>');

      const cpaTag = h.cpa_grade ? `<span class="mini-tag mini-tag--accent">CPA ${esc(h.cpa_grade)}</span>` : '';
      const gateTag = h.redteam_gate ? `<span class="mini-tag">${esc(h.redteam_gate)}</span>` : '';

      return `
        <button type="button" class="holding-card" data-holding-code="${esc(h.code)}">
          <div class="holding-card__top">
            <div class="row-main">
              <div class="row-title">${esc(h.name)} <span class="row-code mono">${esc(h.code)}</span></div>
              <div class="row-sub">
                <span>仓位 ${h._weight.toFixed(1)}%</span>
                ${h.industry ? `<span>· ${esc(h.industry)}</span>` : ''}
              </div>
            </div>
            <div class="row-right tabular">
              <div class="row-price">${fmtPrice(h._livePrice, h.code, h.asset_type)}</div>
              <div class="row-pct ${pctClass(h._dayPct)}">${pctArrow(h._dayPct)}${fmtSignedPct(h._dayPct)}</div>
            </div>
          </div>
          <div class="holding-card__mid tabular">
            <div>
              <div class="kv-lbl">持仓浮盈</div>
              <div class="kv-val ${pctClass(h._holdRate)}">${fmtSignedPct(h._holdRate)}</div>
            </div>
            <div>
              <div class="kv-lbl">浮盈金额</div>
              <div class="kv-val ${pctClass(h._holdPnl)}">${fmtSignedYuan(h._holdPnl)}</div>
            </div>
            <div>
              <div class="kv-lbl">当日估算</div>
              <div class="kv-val ${pctClass(h._dayPnl)}">${fmtSignedYuan(h._dayPnl)}</div>
            </div>
          </div>
          <div class="holding-card__foot">
            <div style="display:flex;flex-wrap:wrap;gap:5px;">${stopTag}${cpaTag}${gateTag}</div>
            <span class="row-code">详情 ›</span>
          </div>
        </button>
      `;
    }).join('');

    const ca = STATE.latestPrivate.constitution_audit || {};
    const caHtml = ca.grade ? `
      <div class="section-hd"><h2 class="section-hd__title">账户宪法体检</h2></div>
      <div class="card">
        <div class="row-title" style="justify-content:space-between;">
          <span>评级：${esc(ca.grade)}（${esc(ca.score ?? '--')}分）</span>
          <span class="pill ${ca.lockout_triggered ? 'pill--up' : 'pill--down'}">${ca.lockout_triggered ? '⚠ 触发纪律熔断' : '纪律正常'}</span>
        </div>
        ${ca.grade_desc ? `<div style="margin-top:8px;font-size:var(--text-footnote);color:var(--label-2);line-height:1.5;">${esc(ca.grade_desc)}</div>` : ''}
      </div>
    ` : '';

    panel.innerHTML = `
      <div class="card tabular">
        <div class="hero-top">
          <div>
            <div class="hero-eyebrow">总资产估算 ${STATE.holdingQuoteLive ? `· 实时 ${esc(STATE.holdingQuoteTime)}` : `· ${esc(fmtDate(p.trade_date))}`}</div>
            <div class="hero-regime">${fmtAsset(liveAsset)}</div>
          </div>
          <div class="hero-cap-box">
            <div class="hero-cap-val ${pctClass(totalLiveDayPnl)}">${fmtSignedYuan(totalLiveDayPnl)}</div>
            <div class="hero-cap-lbl ${pctClass(liveDayPct)}">当日 ${fmtSignedPct(liveDayPct)}</div>
          </div>
        </div>
        <div class="pos-bar-track" aria-label="当前仓位比例">
          <div class="pos-bar-fill ${barCls}" style="width:${barW.toFixed(1)}%"></div>
        </div>
        <div class="row-sub" style="justify-content:space-between;margin-bottom:10px;">
          <span>当前仓位 <strong>${posRatio.toFixed(1)}%</strong>（市值 ${fmtAsset(totalMv)}）</span>
          <span>环境上限 ≤ ${envCap}%</span>
        </div>
        <div class="pill-row" style="margin-bottom:0;">
          <span class="pill ${totalHoldPnl >= 0 ? 'pill--up' : 'pill--down'}">累计浮盈 ${fmtSignedYuan(totalHoldPnl)}</span>
          <span class="pill ${riskPct > 3 ? 'pill--warn' : ''}">止损风险 ${riskPct.toFixed(2)}%</span>
          ${breachedCount > 0 ? `<span class="pill pill--up">⚠ ${breachedCount} 只触及止损</span>` : '<span class="pill pill--down">止损线安全</span>'}
        </div>
      </div>

      <div class="section-hd">
        <h2 class="section-hd__title">持仓明细（${items.length} 只 · 点击看止损与红队）</h2>
      </div>
      <div class="segmented" role="group" aria-label="持仓排序方式">
        <button type="button" data-hsort="weight" aria-pressed="${STATE.holdingSort === 'weight'}">按仓位</button>
        <button type="button" data-hsort="stop" aria-pressed="${STATE.holdingSort === 'stop'}">按距止损</button>
        <button type="button" data-hsort="pnl" aria-pressed="${STATE.holdingSort === 'pnl'}">按收益率</button>
      </div>

      ${holdingsHtml || '<div class="empty-state"><div class="empty-state__title">当前空仓</div><div>暂无实盘持仓记录</div></div>'}
      ${caHtml}
    `;

    panel.querySelectorAll('[data-hsort]').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.holdingSort = btn.dataset.hsort;
        renderPortfolio();
      });
    });

    panel.querySelectorAll('[data-holding-code]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = sorted.find((x) => x.code === btn.dataset.holdingCode);
        if (item) openHoldingSheet(item);
      });
    });
  }

  function openHoldingSheet(h) {
    const urls = stockExternalUrls(h.code, h.ts_code);
    const body = `
      <div class="sheet-grid tabular">
        <div class="sheet-kv"><div class="sheet-kv__k">最新价 / 成本价</div><div class="sheet-kv__v">${fmtPrice(h._livePrice, h.code, h.asset_type)} / ${fmtPrice(h.cost, h.code, h.asset_type)}</div></div>
        <div class="sheet-kv"><div class="sheet-kv__k">持仓市值 / 股数</div><div class="sheet-kv__v">${fmtAsset(h._mv)} · ${esc(h.quantity || '--')}</div></div>
        <div class="sheet-kv"><div class="sheet-kv__k">有效止损 / 硬止损</div><div class="sheet-kv__v ${h._stopBreached ? 'val-up' : ''}">${fmtPrice(h._effStop, h.code, h.asset_type)} / ${fmtPrice(h.hard_stop, h.code, h.asset_type)}</div></div>
        <div class="sheet-kv"><div class="sheet-kv__k">MA20 / 距MA20</div><div class="sheet-kv__v">${fmtPrice(h.ma20, h.code, h.asset_type)} (${fmtSignedPct(h.dist_ma20_pct, 1)})</div></div>
        <div class="sheet-kv"><div class="sheet-kv__k">RPS50 / RPS120</div><div class="sheet-kv__v">${fmtNum(h.rps50, 1)} / ${fmtNum(h.rps120, 1)}</div></div>
        <div class="sheet-kv"><div class="sheet-kv__k">持股天数 / R倍数</div><div class="sheet-kv__v">${esc(h.hold_days ?? '--')} 天 · ${h.r_multiple != null ? fmtNum(h.r_multiple, 2) + 'R' : '--'}</div></div>
      </div>
      ${h.trend_stage_label || h.cpa_verdict || h.redteam_action || h.note ? `
        <div class="guidance-box" style="margin-bottom:12px;">
          ${h.trend_stage_label ? `<div><strong>趋势阶段：</strong>${esc(h.trend_stage_label)}</div>` : ''}
          ${h.cpa_verdict ? `<div><strong>CPA 诊断：</strong>${esc(h.cpa_verdict)}</div>` : ''}
          ${h.redteam_action ? `<div><strong>红队动作：</strong>${esc(h.redteam_action)}</div>` : ''}
          ${h.note ? `<div><strong>备注：</strong>${esc(h.note)}</div>` : ''}
        </div>
      ` : ''}
      <div class="sheet-actions">
        <a class="btn btn--prominent" href="${esc(urls.em)}" target="_blank" rel="noopener">东方财富行情</a>
        <a class="btn btn--tinted" href="${esc(urls.xq)}" target="_blank" rel="noopener">雪球讨论</a>
      </div>
    `;
    openSheet(`${h.name} (${h.code})`, `${h.industry || h.asset_type || ''} · 仓位 ${h._weight.toFixed(1)}%`, body);
  }

  /* ---------- Lightweight Mobile Markdown Renderer ---------- */
  function inlineMd(text) {
    let s = esc(text);
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener" style="color:var(--accent-text);">$1</a>');
    return s;
  }

  function renderMdBlock(md) {
    const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }

      // Horizontal rule
      if (/^[-*_]{3,}\s*$/.test(line.trim())) {
        out.push('<hr/>');
        i++; continue;
      }

      // Headings
      const hm = line.match(/^(#{1,4})\s+(.+)$/);
      if (hm) {
        const lvl = Math.min(4, hm[1].length);
        out.push(`<h${lvl}>${inlineMd(hm[2].trim())}</h${lvl}>`);
        i++; continue;
      }

      // Blockquote
      if (line.trim().startsWith('>')) {
        const qLines = [];
        while (i < lines.length && lines[i].trim().startsWith('>')) {
          qLines.push(lines[i].replace(/^\s*>\s?/, ''));
          i++;
        }
        out.push(`<blockquote>${qLines.map(inlineMd).join('<br/>')}</blockquote>`);
        continue;
      }

      // Markdown Table
      if (line.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
        const parseRow = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
        const headers = parseRow(line);
        i += 2;
        const bodyRows = [];
        while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
          bodyRows.push(parseRow(lines[i]));
          i++;
        }
        out.push(
          `<div class="md-table-wrap"><table class="md-table"><thead><tr>${headers.map((h) => `<th>${inlineMd(h)}</th>`).join('')}</tr></thead><tbody>${bodyRows.map((row) => `<tr>${headers.map((_, ci) => `<td>${inlineMd(row[ci] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
        );
        continue;
      }

      // Unordered list
      if (/^\s*[-*•]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
          items.push(`<li>${inlineMd(lines[i].replace(/^\s*[-*•]\s+/, ''))}</li>`);
          i++;
        }
        out.push(`<ul>${items.join('')}</ul>`);
        continue;
      }

      // Ordered list
      if (/^\s*\d+\.\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          items.push(`<li>${inlineMd(lines[i].replace(/^\s*\d+\.\s+/, ''))}</li>`);
          i++;
        }
        out.push(`<ol>${items.join('')}</ol>`);
        continue;
      }

      // Paragraph
      const pLines = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(#{1,4}\s|[-*_]{3,}\s*$|>\s?|\s*[-*•]\s+|\s*\d+\.\s+)/.test(lines[i]) &&
        !(lines[i].includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|/.test(lines[i + 1]))
      ) {
        pLines.push(lines[i].trim());
        i++;
      }
      if (pLines.length) out.push(`<p>${pLines.map(inlineMd).join('<br/>')}</p>`);
    }
    return out.join('');
  }

  function splitBriefSections(md) {
    const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
    const preamble = [];
    const sections = [];
    let cur = null;
    for (const line of lines) {
      const m = line.match(/^##\s+(.+)$/);
      if (m) {
        if (cur) sections.push(cur);
        cur = { title: m[1].trim(), lines: [] };
      } else if (cur) {
        cur.lines.push(line);
      } else {
        preamble.push(line);
      }
    }
    if (cur) sections.push(cur);
    return {
      preamble: preamble.join('\n').trim(),
      sections: sections.map((s) => ({ title: s.title, body: s.lines.join('\n').trim() })),
    };
  }

  /* ---------- Render Tab 3: 每日简报 ---------- */
  function renderBriefs() {
    const panel = $('panel-briefs');
    if (!panel) return;
    if (STATE.locked || !STATE.latestPrivate) {
      panel.innerHTML = renderLockCardHtml('每日简报');
      bindLockCardEvents(panel);
      return;
    }

    const dates = (STATE.briefsIndex && STATE.briefsIndex.dates) || [STATE.selectedBriefDate].filter(Boolean);
    const activeDate = STATE.selectedBriefDate || dates[0] || '';
    const doc = STATE.briefsDecByDate[activeDate] || STATE.latestPrivate;
    const slots = (doc && doc.slots) || {};

    const slotDefs = [
      { key: 'morning', label: '早报' },
      { key: 'wechat', label: '公众号' },
      { key: 'sentinel', label: '尾盘哨兵' },
    ];
    if (!slots[STATE.briefSlot]) {
      const first = slotDefs.find((s) => slots[s.key]);
      if (first && !slots[STATE.briefSlot] && STATE.briefsDecByDate[activeDate]) {
        // Keep user's explicit choice unless none selected yet; do not jump unexpectedly
      }
    }
    const curSlot = slots[STATE.briefSlot] || null;
    const fontStyle = `--brief-font-size:${STATE.briefFont}px;`;

    let bodyHtml = '';
    if (!curSlot || !curSlot.markdown) {
      const hints = {
        morning: '早盘综合简报通常在每个交易日开盘前生成。',
        wechat: '公众号精选汇总通常在午间或晚间生成。',
        sentinel: '尾盘纪律哨兵通常在交易日 14:30 后生成。',
      };
      bodyHtml = `
        <div class="empty-state">
          <div class="empty-state__title">${esc(fmtDate(activeDate))} 暂无「${esc(slotDefs.find((x) => x.key === STATE.briefSlot)?.label || '')}」</div>
          <div>${esc(hints[STATE.briefSlot] || '该时段尚未生成简报，可切换其他日期或栏目查看。')}</div>
        </div>
      `;
    } else {
      const split = splitBriefSections(curSlot.markdown);
      const headerMeta = `
        <div class="card" style="padding:14px 16px;">
          <div class="row-title" style="white-space:normal;font-size:var(--text-headline);">${esc(curSlot.title || '每日简报')}</div>
          <div class="row-sub" style="margin-top:6px;">
            <span>更新：${esc(curSlot.updated_at || fmtDate(curSlot.date || activeDate))}</span>
            ${curSlot.char_count ? `<span>· ${esc(curSlot.char_count)} 字</span>` : ''}
          </div>
          ${split.sections.length > 1 ? `
            <div style="margin-top:10px;">
              <button type="button" class="btn btn--subtle" id="btnToggleBriefExpand" style="min-height:38px;padding:0 14px;font-size:var(--text-footnote);">
                ${STATE.briefExpandAll ? '折叠章节目录' : `展开全部 ${split.sections.length} 个章节`}
              </button>
            </div>
          ` : ''}
        </div>
      `;

      if (split.sections.length <= 1) {
        bodyHtml = headerMeta + `<article class="article-card" style="${fontStyle}">${renderMdBlock(curSlot.markdown)}</article>`;
      } else {
        const preHtml = split.preamble
          ? `<article class="article-card" style="${fontStyle}">${renderMdBlock(split.preamble)}</article>`
          : '';
        const secsHtml = split.sections.map((sec, idx) => {
          const openByDefault = STATE.briefExpandAll || idx === 0 || /作战|行动|结论|核心|持仓/.test(sec.title);
          return `
            <details class="md-acc" ${openByDefault ? 'open' : ''}>
              <summary>${esc(sec.title)}</summary>
              <div class="md-acc__body" style="${fontStyle}">${renderMdBlock(sec.body)}</div>
            </details>
          `;
        }).join('');
        bodyHtml = headerMeta + preHtml + secsHtml;
      }
    }

    panel.innerHTML = `
      <div class="brief-toolbar">
        <select class="date-select tabular" id="briefDateSelect" aria-label="选择简报日期">
          ${dates.map((dt) => `<option value="${esc(dt)}" ${dt === activeDate ? 'selected' : ''}>${esc(fmtDate(dt))}</option>`).join('')}
        </select>
        <div class="font-ctrl" role="group" aria-label="正文字号调节">
          <button type="button" data-bfont="15" aria-pressed="${STATE.briefFont === 15}" aria-label="小号字体">A-</button>
          <button type="button" data-bfont="16" aria-pressed="${STATE.briefFont === 16}" aria-label="标准字体">A</button>
          <button type="button" data-bfont="18" aria-pressed="${STATE.briefFont === 18}" aria-label="大号字体">A+</button>
        </div>
      </div>

      <div class="segmented" role="group" aria-label="简报栏目">
        ${slotDefs.map((s) => {
          const ready = !!(slots[s.key] && slots[s.key].markdown);
          return `<button type="button" data-bslot="${s.key}" aria-pressed="${STATE.briefSlot === s.key}">${esc(s.label)}${ready ? '' : ' · 无'}</button>`;
        }).join('')}
      </div>

      ${bodyHtml}
    `;

    const sel = $('briefDateSelect');
    if (sel) {
      sel.addEventListener('change', () => loadBriefDate(sel.value));
    }
    panel.querySelectorAll('[data-bfont]').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.briefFont = Number(btn.dataset.bfont || 16);
        safeSet(FONT_KEY, String(STATE.briefFont));
        renderBriefs();
      });
    });
    panel.querySelectorAll('[data-bslot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.briefSlot = btn.dataset.bslot;
        renderBriefs();
      });
    });
    const expBtn = $('btnToggleBriefExpand');
    if (expBtn) {
      expBtn.addEventListener('click', () => {
        STATE.briefExpandAll = !STATE.briefExpandAll;
        renderBriefs();
      });
    }
  }

  /* ---------- Render Tab 4: 实时雷达 ---------- */
  function renderRadar() {
    const panel = $('panel-radar');
    if (!panel) return;

    if (STATE.radarLoading && !STATE.radarBundle) {
      panel.innerHTML = `<div class="skeleton-stack"><div class="skeleton-tile"></div><div class="skeleton-card"></div><div class="skeleton-card"></div></div>`;
      return;
    }

    if (STATE.radarErr && !STATE.radarBundle) {
      panel.innerHTML = `
        <div class="empty-state">
          <div class="empty-state__title">实时雷达连接失败</div>
          <div style="margin-bottom:14px;">${esc(STATE.radarErr)}</div>
          <button type="button" class="btn btn--prominent" id="btnRadarRetry">重新连接</button>
        </div>
      `;
      const rb = $('btnRadarRetry');
      if (rb) rb.addEventListener('click', () => fetchRadarBundle(true));
      return;
    }

    const b = STATE.radarBundle || {};
    const lu = b.limitup || {};
    const hr = b.hotrank || {};
    const rd = b.radar || {};
    const st = lu.stats || rd.mood || {};
    const q = STATE.radarQuery.trim().toLowerCase();

    const filterItem = (item) => {
      if (STATE.radarFilter === 'mtp' && !item.mtp) return false;
      if (STATE.radarFilter === 'rps90' && !(Number(item.rps50 || 0) >= 90 || Number(item.rps120 || 0) >= 90)) return false;
      if (STATE.radarFilter === 'zt' && !(item.in_zt || Number(item.lbc || 0) >= 1)) return false;
      if (q) {
        const hay = [item.code6, item.name, item.industry, item.sector, item.reason, ...(item.concepts || [])].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    };

    let rows = [];
    if (STATE.radarSub === 'dual') rows = (rd.dual_resonance || []).filter(filterItem);
    else if (STATE.radarSub === 'early') rows = (rd.early_radar || []).filter(filterItem);
    else if (STATE.radarSub === 'zt') rows = (lu.rows || []).filter(filterItem);
    else rows = (hr.comp_top || []).slice(0, 60).filter(filterItem);

    const rowsHtml = rows.slice(0, 60).map((item, idx) => {
      const code = item.code6 || '';
      const pct = item.pct;
      const tags = [];
      if (STATE.radarSub === 'zt' && item.lbc) tags.push(`<span class="mini-tag mini-tag--up">${esc(item.lbc)}连板</span>`);
      if (STATE.radarSub === 'early' && item.rank_jump) tags.push(`<span class="mini-tag mini-tag--up">飙升+${esc(item.rank_jump)}</span>`);
      if (item.mtp) tags.push('<span class="mini-tag mini-tag--warn">MTP</span>');
      if (Number(item.rps50 || 0) >= 90) tags.push(`<span class="mini-tag mini-tag--accent">R50 ${fmtNum(item.rps50, 0)}</span>`);
      if (item.hot_rank && STATE.radarSub !== 'hot') tags.push(`<span class="mini-tag">人气#${esc(item.hot_rank)}</span>`);
      if (STATE.radarSub === 'hot' && item.comp_rank) tags.push(`<span class="mini-tag mini-tag--accent">综合#${esc(item.comp_rank)}</span>`);

      const subDesc = item.reason || item.sector || item.industry || (item.concepts || []).slice(0, 2).join(' / ') || '';
      return `
        <button type="button" class="list-row" data-radar-idx="${idx}">
          <div class="row-main">
            <div class="row-title">${esc(item.name)} <span class="row-code mono">${esc(code)}</span></div>
            <div class="row-sub">${tags.join('')}${subDesc ? `<span>${esc(subDesc)}</span>` : ''}</div>
          </div>
          <div class="row-right tabular">
            <div class="row-price">${item.price ? fmtPrice(item.price, code) : '--'}</div>
            <div class="row-pct ${pctClass(pct)}">${pctArrow(pct)}${fmtSignedPct(pct)}</div>
          </div>
        </button>
      `;
    }).join('');

    panel.innerHTML = `
      <div class="card" style="padding:13px 15px;">
        <div class="row-title" style="justify-content:space-between;margin-bottom:8px;">
          <span style="font-size:var(--text-footnote);color:var(--label-2);">零跨域香港直连 · ${esc((rd.updated_at || lu.updated_at || '').slice(11, 19) || '--')}</span>
          <button type="button" class="btn btn--tinted" id="btnForceRadar" style="min-height:36px;padding:0 12px;font-size:var(--text-caption);">
            ${STATE.radarLoading ? '刷新中…' : '强制抓最新'}
          </button>
        </div>
        <div class="pill-row tabular" style="margin-bottom:0;">
          <span class="pill pill--up">涨停 ${esc(st.zt_count ?? '--')}</span>
          <span class="pill">封板 ${fmtNum(st.seal_rate, 0)}%</span>
          <span class="pill pill--warn">MTP涨停 ${esc(st.mtp_zt_count ?? 0)}</span>
          <span class="pill pill--accent">双共振 ${esc((rd.dual_resonance || []).length)}</span>
        </div>
      </div>

      <div class="segmented" role="group" aria-label="实时雷达榜单">
        <button type="button" data-rsub="dual" aria-pressed="${STATE.radarSub === 'dual'}">双共振</button>
        <button type="button" data-rsub="early" aria-pressed="${STATE.radarSub === 'early'}">早鸟</button>
        <button type="button" data-rsub="zt" aria-pressed="${STATE.radarSub === 'zt'}">涨停</button>
        <button type="button" data-rsub="hot" aria-pressed="${STATE.radarSub === 'hot'}">人气榜</button>
      </div>

      <div class="search-wrap">
        <svg class="search-ico" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/>
          <path d="M20 20l-3.8-3.8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        </svg>
        <input type="search" class="search-input" id="radarSearchInput" value="${esc(STATE.radarQuery)}" placeholder="搜代码 / 名称 / 概念题材…" aria-label="搜索股票或概念" />
        ${STATE.radarQuery ? '<button type="button" class="search-clear" id="radarSearchClear" aria-label="清除搜索">✕</button>' : ''}
      </div>

      <div class="chip-bar" role="group" aria-label="筛选条件">
        <button type="button" class="chip" data-rflt="all" aria-pressed="${STATE.radarFilter === 'all'}">全部 (${rows.length})</button>
        <button type="button" class="chip" data-rflt="mtp" aria-pressed="${STATE.radarFilter === 'mtp'}">仅 MTP 趋势</button>
        <button type="button" class="chip" data-rflt="rps90" aria-pressed="${STATE.radarFilter === 'rps90'}">RPS ≥ 90</button>
        <button type="button" class="chip" data-rflt="zt" aria-pressed="${STATE.radarFilter === 'zt'}">仅涨停</button>
      </div>

      <div class="list">${rowsHtml || '<div class="empty-state" style="margin:0;">没有匹配条件的标的</div>'}</div>
    `;

    const forceBtn = $('btnForceRadar');
    if (forceBtn) forceBtn.addEventListener('click', () => fetchRadarBundle(true));

    panel.querySelectorAll('[data-rsub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.radarSub = btn.dataset.rsub;
        renderRadar();
      });
    });
    panel.querySelectorAll('[data-rflt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        STATE.radarFilter = btn.dataset.rflt;
        renderRadar();
      });
    });

    const inp = $('radarSearchInput');
    if (inp) {
      inp.addEventListener('input', () => {
        STATE.radarQuery = inp.value;
        renderRadar();
        const nextInp = $('radarSearchInput');
        if (nextInp) {
          nextInp.focus();
          nextInp.setSelectionRange(nextInp.value.length, nextInp.value.length);
        }
      });
    }
    const clr = $('radarSearchClear');
    if (clr) {
      clr.addEventListener('click', () => {
        STATE.radarQuery = '';
        renderRadar();
      });
    }

    panel.querySelectorAll('[data-radar-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = rows[Number(btn.dataset.radarIdx)];
        if (item) openRadarStockSheet(item);
      });
    });
  }

  function openRadarStockSheet(item) {
    const code = item.code6 || '';
    const urls = stockExternalUrls(code, item.std_code);
    const concepts = (item.concepts || []).map((c) => `<span class="pill">${esc(c)}</span>`).join('');
    const boshi = (item.boshi_signals || []).map((s) => `<span class="pill pill--accent">${esc(s)}</span>`).join('');
    const body = `
      <div class="sheet-grid tabular">
        <div class="sheet-kv"><div class="sheet-kv__k">最新价 / 涨跌幅</div><div class="sheet-kv__v ${pctClass(item.pct)}">${fmtPrice(item.price, code)} (${fmtSignedPct(item.pct)})</div></div>
        <div class="sheet-kv"><div class="sheet-kv__k">RPS50 / RPS120</div><div class="sheet-kv__v">${fmtNum(item.rps50, 1)} / ${fmtNum(item.rps120, 1)}</div></div>
        ${item.fbt ? `<div class="sheet-kv"><div class="sheet-kv__k">首封 / 封单额</div><div class="sheet-kv__v">${esc(item.fbt)} · ${fmtAmountRaw(item.fund)}</div></div>` : ''}
        ${item.hot_rank || item.comp_rank ? `<div class="sheet-kv"><div class="sheet-kv__k">人气排名 / 登榜</div><div class="sheet-kv__v">#${esc(item.comp_rank || item.hot_rank)} (${esc(item.appear || 1)}榜)</div></div>` : ''}
        ${item.amount ? `<div class="sheet-kv"><div class="sheet-kv__k">成交额 / 换手</div><div class="sheet-kv__v">${fmtAmountRaw(item.amount)}${item.turnover ? ` · ${fmtNum(item.turnover, 1)}%` : ''}</div></div>` : ''}
        ${item.ext_ma20_pct != null ? `<div class="sheet-kv"><div class="sheet-kv__k">MA20 乖离率</div><div class="sheet-kv__v">${fmtSignedPct(item.ext_ma20_pct, 1)}</div></div>` : ''}
      </div>
      ${item.reason ? `<div class="guidance-box" style="margin-bottom:10px;"><strong>涨停原因：</strong>${esc(item.reason)}</div>` : ''}
      ${boshi ? `<div class="pill-row">${boshi}</div>` : ''}
      ${concepts ? `<div class="pill-row">${concepts}</div>` : ''}
      <div class="sheet-actions">
        <a class="btn btn--prominent" href="${esc(urls.em)}" target="_blank" rel="noopener">东方财富行情</a>
        <a class="btn btn--tinted" href="${esc(urls.xq)}" target="_blank" rel="noopener">雪球讨论</a>
      </div>
    `;
    openSheet(`${item.name} (${code})`, `${item.sector || item.industry || ''}${item.zt_stat ? ' · ' + item.zt_stat : ''}`, body);
  }

  /* ---------- Bottom Sheet & More Menu ---------- */
  function openSheet(title, subtitle, bodyHtml) {
    $('sheetTitle').textContent = title || '详情';
    $('sheetSubtitle').textContent = subtitle || '';
    $('sheetBody').innerHTML = bodyHtml || '';
    const bd = $('sheetBackdrop');
    const md = $('sheetModal');
    bd.hidden = false;
    md.hidden = false;
    requestAnimationFrame(() => {
      bd.classList.add('open');
      md.classList.add('open');
    });
  }

  function closeSheet() {
    const bd = $('sheetBackdrop');
    const md = $('sheetModal');
    bd.classList.remove('open');
    md.classList.remove('open');
    setTimeout(() => {
      bd.hidden = true;
      md.hidden = true;
    }, 280);
  }

  function openMoreMenu() {
    const body = `
      <div class="section-hd" style="padding-top:0;"><h3 class="section-hd__title">外观主题</h3></div>
      <div class="segmented" role="group" aria-label="选择主题">
        <button type="button" data-mtheme="auto" aria-pressed="${STATE.theme === 'auto'}">跟随系统</button>
        <button type="button" data-mtheme="dark" aria-pressed="${STATE.theme === 'dark'}">深色</button>
        <button type="button" data-mtheme="light" aria-pressed="${STATE.theme === 'light'}">浅色</button>
      </div>

      <div class="section-hd"><h3 class="section-hd__title">快捷入口</h3></div>
      <div class="list" style="background:var(--bg-subcard);">
        <a class="list-row" href="../" style="text-decoration:none;">
          <span>桌面完整版看板（/）</span>
          <span class="val-muted">›</span>
        </a>
        <a class="list-row" href="../radar/" style="text-decoration:none;">
          <span>独立实时看盘雷达（/radar/）</span>
          <span class="val-muted">›</span>
        </a>
        <a class="list-row" href="../monitor/" style="text-decoration:none;">
          <span>香港服务器流量监控台（/monitor/）</span>
          <span class="val-muted">›</span>
        </a>
      </div>

      ${!STATE.locked ? `
        <button type="button" class="btn btn--subtle btn--block" id="btnMenuLock" style="color:var(--up-text);">立即锁定实盘与简报并清除本地密钥</button>
      ` : ''}
    `;
    openSheet('更多入口与偏好', '复盘雷达移动端 · Apple HIG', body);

    const sheetBody = $('sheetBody');
    sheetBody.querySelectorAll('[data-mtheme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyTheme(btn.dataset.mtheme, true);
        sheetBody.querySelectorAll('[data-mtheme]').forEach((b) => {
          b.setAttribute('aria-pressed', b.dataset.mtheme === STATE.theme ? 'true' : 'false');
        });
      });
    });
    const lockBtn = sheetBody.querySelector('#btnMenuLock');
    if (lockBtn) {
      lockBtn.addEventListener('click', async () => {
        closeSheet();
        await lockNow();
      });
    }
  }

  /* ---------- Navigation & Refresh ---------- */
  function renderActiveTab() {
    if (STATE.tab === 'overview') renderOverview();
    else if (STATE.tab === 'portfolio') renderPortfolio();
    else if (STATE.tab === 'briefs') renderBriefs();
    else if (STATE.tab === 'radar') renderRadar();
  }

  function switchTab(tabName) {
    if (!TAB_TITLES[tabName]) return;
    STATE.tab = tabName;
    $('headerTitle').textContent = TAB_TITLES[tabName];
    document.querySelectorAll('.tab-panel').forEach((p) => {
      p.classList.toggle('active', p.dataset.tab === tabName);
    });
    document.querySelectorAll('[data-tab-btn]').forEach((b) => {
      if (b.dataset.tabBtn === tabName) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    window.scrollTo({ top: 0, behavior: 'instant' });

    if (tabName === 'radar' && !STATE.radarBundle && !STATE.radarLoading) {
      fetchRadarBundle(false);
    } else if (tabName === 'portfolio' && !STATE.locked && !STATE.holdingQuoteLive) {
      fetchHoldingQuotes(false).then(() => {
        if (STATE.tab === 'portfolio') renderPortfolio();
        updatePortfolioBadge();
      });
    }
    renderActiveTab();
  }

  async function refreshCurrentTab() {
    const btn = $('btnRefresh');
    if (btn) btn.classList.add('spinning');
    try {
      if (STATE.tab === 'overview') {
        await fetchLatestOverview();
        renderOverview();
      } else if (STATE.tab === 'portfolio') {
        await fetchBriefsLatest();
        if (!STATE.locked && STATE.baseKey) {
          STATE.latestPrivate = await decryptBriefDoc(STATE.latestBriefsRaw, STATE.baseKey);
          await fetchHoldingQuotes(true);
          updatePortfolioBadge();
        }
        renderPortfolio();
      } else if (STATE.tab === 'briefs') {
        await fetchBriefsLatest();
        if (!STATE.locked && STATE.baseKey && STATE.selectedBriefDate) {
          delete STATE.briefsRawByDate[STATE.selectedBriefDate];
          delete STATE.briefsDecByDate[STATE.selectedBriefDate];
          await loadBriefDate(STATE.selectedBriefDate);
        } else {
          renderBriefs();
        }
      } else if (STATE.tab === 'radar') {
        await fetchRadarBundle(true);
      }
      showToast('已更新最新数据');
    } catch (_) {
      showToast('刷新遇到网络波动，请稍后重试');
    } finally {
      if (btn) btn.classList.remove('spinning');
    }
  }

  /* ---------- Bootstrap ---------- */
  async function init() {
    applyTheme(STATE.theme, false);
    if (window.matchMedia) {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
        if (STATE.theme === 'auto') applyTheme('auto', false);
      });
    }

    document.querySelectorAll('[data-tab-btn]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tabBtn));
    });
    $('btnTheme').addEventListener('click', cycleTheme);
    $('btnRefresh').addEventListener('click', refreshCurrentTab);
    $('btnMenu').addEventListener('click', openMoreMenu);
    $('sheetBackdrop').addEventListener('click', closeSheet);
    $('sheetCloseBtn').addEventListener('click', closeSheet);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$('sheetModal').hidden) closeSheet();
    });

    // Register /m/ Service Worker
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
    }

    // Parallel boot: public overview + encrypted briefs metadata/auto-unlock
    await Promise.all([
      fetchLatestOverview(),
      fetchBriefsLatest().then(() => tryAutoUnlock()).catch(() => false),
    ]);
    updatePortfolioBadge();
    renderOverview();

    // Background fetch live quotes for unlocked holdings
    if (!STATE.locked) {
      fetchHoldingQuotes(false).then(() => {
        updatePortfolioBadge();
        if (STATE.tab === 'portfolio') renderPortfolio();
      });
    }
  }

  init();
})();
