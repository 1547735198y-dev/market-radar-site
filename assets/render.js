/* ================= 加密解锁、全站渲染与交互初始化 (assets/render.js) ================= */
/* ================= 方案 A：原生 Web Crypto API (PBKDF2-SHA256 + AES-256-GCM) + 内存/IndexedDB 密钥缓存 ================= */
const _DERIVED_KEY_MEM = new Map();
const _IDB_NAME = 'radar_crypto_v2';
const _IDB_STORE = 'keys';

function _idbOpen() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject(new Error('no idb'));
    const req = indexedDB.open(_IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(_IDB_STORE)) {
        req.result.createObjectStore(_IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function _idbGet(key) {
  try {
    const db = await _idbOpen();
    return await new Promise((resolve) => {
      const tx = db.transaction(_IDB_STORE, 'readonly');
      const r = tx.objectStore(_IDB_STORE).get(key);
      r.onsuccess = () => resolve(r.result || null);
      r.onerror = () => resolve(null);
    });
  } catch (_) { return null; }
}

async function _idbPut(key, val) {
  try {
    const db = await _idbOpen();
    await new Promise((resolve) => {
      const tx = db.transaction(_IDB_STORE, 'readwrite');
      tx.objectStore(_IDB_STORE).put(val, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch (_) {}
}

async function _idbClear() {
  try {
    const db = await _idbOpen();
    await new Promise((resolve) => {
      const tx = db.transaction(_IDB_STORE, 'readwrite');
      tx.objectStore(_IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch (_) {}
}

function b64ToBytes(b64) {
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr;
}

async function _deriveAesKey(cryptoObj, password, baseKeyOverride) {
  const cacheTag = `${cryptoObj.salt}:${cryptoObj.iter || 120000}:${password ? 'p' : 'bk'}`;
  if (_DERIVED_KEY_MEM.has(cacheTag)) return _DERIVED_KEY_MEM.get(cacheTag);
  const baseKey = baseKeyOverride || await window.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const aesKey = await window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: b64ToBytes(cryptoObj.salt),
      iterations: Number(cryptoObj.iter || 120000),
      hash: 'SHA-256'
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );
  _DERIVED_KEY_MEM.set(cacheTag, aesKey);
  return aesKey;
}

async function decryptBriefPayload(cryptoObj, password, baseKeyOverride) {
  if (!window.crypto || !window.crypto.subtle) {
    throw new Error('当前环境不支持 Web Crypto（请通过 HTTPS 或 localhost 访问）');
  }
  const aesKey = await _deriveAesKey(cryptoObj, password, baseKeyOverride);
  const plainBuf = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: b64ToBytes(cryptoObj.iv) },
    aesKey,
    b64ToBytes(cryptoObj.ct)
  );
  if (cryptoObj.encoding === 'gzip' && typeof DecompressionStream === 'function') {
    const ds = new DecompressionStream('gzip');
    const stream = new Blob([plainBuf]).stream().pipeThrough(ds);
    return await new Response(stream).json();
  }
  return JSON.parse(new TextDecoder().decode(plainBuf));
}

function _cacheLatestPrivate(briefsObj) {
  if (!briefsObj || STATE.briefLocked) return;
  const hasPort = !!(briefsObj.portfolio && briefsObj.portfolio.holdings && briefsObj.portfolio.holdings.length);
  const hasRt = !!(briefsObj.redteam && briefsObj.redteam.items && briefsObj.redteam.items.length);
  const hasAr = !!(briefsObj.account_rules && briefsObj.account_rules.iron_rules && briefsObj.account_rules.iron_rules.length);
  const hasCa = !!(briefsObj.constitution_audit && briefsObj.constitution_audit.rules && briefsObj.constitution_audit.rules.length);
  const mSlot = (briefsObj.slots && briefsObj.slots.morning) || null;
  const prevM = STATE.latestPrivate && STATE.latestPrivate.morningSlot;
  const pickMorning = (mSlot && (!prevM || String(mSlot.date || '') >= String(prevM.date || ''))) ? mSlot : prevM;
  if (hasPort || hasRt || hasAr || hasCa || pickMorning) {
    STATE.latestPrivate = {
      portfolio: hasPort ? briefsObj.portfolio : (STATE.latestPrivate && STATE.latestPrivate.portfolio) || {},
      redteam: hasRt ? briefsObj.redteam : (STATE.latestPrivate && STATE.latestPrivate.redteam) || {},
      account_rules: hasAr ? briefsObj.account_rules : (STATE.latestPrivate && STATE.latestPrivate.account_rules) || {},
      constitution_audit: hasCa ? briefsObj.constitution_audit : (STATE.latestPrivate && STATE.latestPrivate.constitution_audit) || {},
      morningSlot: pickMorning || null
    };
  }
}

function _applyLatestPrivateFallback(briefsObj) {
  if (!briefsObj || STATE.briefLocked || !STATE.latestPrivate) return briefsObj;
  const out = { ...briefsObj };
  if (!(out.portfolio && out.portfolio.holdings && out.portfolio.holdings.length) && STATE.latestPrivate.portfolio && STATE.latestPrivate.portfolio.holdings) {
    out.portfolio = STATE.latestPrivate.portfolio;
  }
  if (!(out.redteam && out.redteam.items && out.redteam.items.length) && STATE.latestPrivate.redteam && STATE.latestPrivate.redteam.items) {
    out.redteam = STATE.latestPrivate.redteam;
  }
  if (!(out.account_rules && out.account_rules.iron_rules && out.account_rules.iron_rules.length) && STATE.latestPrivate.account_rules && STATE.latestPrivate.account_rules.iron_rules) {
    out.account_rules = STATE.latestPrivate.account_rules;
  }
  if (!(out.constitution_audit && out.constitution_audit.rules && out.constitution_audit.rules.length) && STATE.latestPrivate.constitution_audit && STATE.latestPrivate.constitution_audit.rules) {
    out.constitution_audit = STATE.latestPrivate.constitution_audit;
  }
  return out;
}

function _rebuildRedteamMap(briefsObj) {
  const mp = {};
  const n2c = { ...(STATE.nameToCode || {}) };
  const items = (briefsObj && briefsObj.redteam && briefsObj.redteam.items) || [];
  items.forEach(it => {
    if (it && it.code6) {
      mp[it.code6] = it;
      if (it.name) n2c[String(it.name).replace(/\s+/g, '')] = it.code6;
    }
  });
  const holdings = (briefsObj && briefsObj.portfolio && briefsObj.portfolio.holdings) || [];
  holdings.forEach(h => {
    if (h && h.code && h.name) n2c[String(h.name).replace(/\s+/g, '')] = String(h.code).padStart(6, '0');
  });
  STATE.redteamMap = mp;
  STATE.nameToCode = n2c;
}

async function tryUnlockBriefs(rawBriefs, explicitPassword, rememberChoice) {
  if (!rawBriefs || !rawBriefs.encrypted || !rawBriefs.crypto) {
    STATE.briefLocked = false;
    _cacheLatestPrivate(rawBriefs);
    const merged = _applyLatestPrivateFallback(rawBriefs);
    _rebuildRedteamMap(merged);
    return merged;
  }
  let pwd = (explicitPassword != null ? explicitPassword : (STATE.briefPass || '')).trim();
  let savedBaseKey = null;
  if (!pwd) {
    const idbRec = await _idbGet('pbkdf2_base_key');
    if (idbRec && idbRec.key && (!idbRec.expiresAt || Date.now() < idbRec.expiresAt)) {
      savedBaseKey = idbRec.key;
    } else {
      // 兼容旧版记住口令迁移：若发现旧 localStorage 明文口令，稍后解锁成功后自动迁移至不可导出 IndexedDB CryptoKey 并清除明文
      pwd = (safeGet(PASS_KEY) || '').trim();
    }
  }
  if (!pwd && !savedBaseKey) {
    STATE.briefLocked = true;
    STATE.redteamMap = {};
    return { ...rawBriefs, slots: {}, today_slots: {}, portfolio: {}, redteam: {}, account_rules: {}, constitution_audit: {} };
  }
  try {
    let baseKeyForSave = savedBaseKey;
    if (pwd && !baseKeyForSave && window.crypto && window.crypto.subtle) {
      baseKeyForSave = await window.crypto.subtle.importKey(
        'raw', new TextEncoder().encode(pwd), 'PBKDF2', false, ['deriveKey']
      );
    }
    const dec = await decryptBriefPayload(rawBriefs.crypto, pwd, baseKeyForSave);
    if (pwd) STATE.briefPass = pwd;
    STATE.briefLocked = false;
    if (rememberChoice === true || (!explicitPassword && safeGet(PASS_KEY))) {
      // 优先以不可导出 CryptoKey 存入 IndexedDB（30天自动过期），并主动清除旧版 localStorage 明文口令
      if (baseKeyForSave && window.indexedDB) {
        await _idbPut('pbkdf2_base_key', { key: baseKeyForSave, expiresAt: Date.now() + 30 * 86400000 });
        safeRemove(PASS_KEY);
      } else if (pwd) {
        safeSet(PASS_KEY, pwd);
      }
    } else if (rememberChoice === false) {
      safeRemove(PASS_KEY);
      await _idbClear();
    }
    const unlocked = {
      ...rawBriefs,
      slots: dec.slots || {},
      today_slots: dec.today_slots || {},
      portfolio: dec.portfolio || {},
      redteam: dec.redteam || {},
      account_rules: dec.account_rules || {},
      constitution_audit: dec.constitution_audit || {},
      _decrypted: true
    };
    _cacheLatestPrivate(unlocked);
    const merged = _applyLatestPrivateFallback(unlocked);
    _rebuildRedteamMap(merged);
    return merged;
  } catch (e) {
    STATE.briefLocked = true;
    STATE.redteamMap = {};
    if (explicitPassword != null) throw e;
    safeRemove(PASS_KEY);
    await _idbClear();
    _DERIVED_KEY_MEM.clear();
    STATE.briefPass = '';
    return { ...rawBriefs, slots: {}, today_slots: {}, portfolio: {}, redteam: {}, account_rules: {}, constitution_audit: {} };
  }
}

async function submitBriefUnlock(scope) {
  const sfx = scope ? ('_' + scope) : '';
  const inp = $('lockPassInput' + sfx) || $('lockPassInput');
  const errEl = $('lockErr' + sfx) || $('lockErr');
  const btn = $('lockSubmitBtn' + sfx) || $('lockSubmitBtn');
  const rem = $('lockRemember' + sfx) || $('lockRemember');
  if (!inp || (!STATE.briefs && !STATE.latestBriefsRaw)) return;
  const pwd = inp.value.trim();
  if (!pwd) {
    if (errEl) errEl.textContent = '请输入个人解锁口令';
    return;
  }
  if (btn) { btn.disabled = true; btn.textContent = '解密中…'; }
  if (errEl) errEl.textContent = '';
  try {
    const remember = !!(rem && rem.checked);
    if (STATE.latestBriefsRaw) {
      await tryUnlockBriefs(STATE.latestBriefsRaw, pwd, remember);
    }
    if (STATE.briefs) {
      STATE.briefs = await tryUnlockBriefs(STATE.briefs, pwd, remember);
    }
    renderAll();
    toast('🔓 实盘驾驶舱、202股红队抽屉与每日简报已解锁');
    if (typeof onPrivateVaultUnlocked === 'function') onPrivateVaultUnlocked();
    refreshAllLive({ silent: true, includeNt: false });
  } catch (e) {
    if (errEl) errEl.textContent = '口令不正确或环境不支持解密：' + (e.message || 'AES-GCM 校验失败');
    if (btn) { btn.disabled = false; btn.textContent = '🔓 解锁阅读'; }
  }
}

async function lockBriefsNow() {
  STATE.briefPass = '';
  STATE.redteamMap = {};
  STATE.latestPrivate = null;
  if (typeof clearPrivateVaultCaches === 'function') clearPrivateVaultCaches();
  if (typeof clearRing2027AuditPrivateMemory === 'function') clearRing2027AuditPrivateMemory();
  _DERIVED_KEY_MEM.clear();
  safeRemove(PASS_KEY);
  await _idbClear();
  closeRedteamDrawer();
  if ((STATE.briefs && STATE.briefs.encrypted) || (STATE.latestBriefsRaw && STATE.latestBriefsRaw.encrypted)) {
    STATE.briefLocked = true;
    if (STATE.briefs) {
      STATE.briefs = { ...STATE.briefs, slots: {}, today_slots: {}, portfolio: {}, redteam: {}, account_rules: {}, constitution_audit: {}, _decrypted: false };
    }
    renderAll();
    toast('🔒 已锁定私密数据并清除本地加密密钥');
  }
}

/* ================= 主题、局部阅读区字号调节、折叠状态保持、五大工作区导航与全局秒搜 ================= */
function initTheme() {
  let prefersDark = false;
  try { prefersDark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches); } catch (_) {}
  const th = safeGet(THEME_KEY) || (prefersDark ? 'dark' : 'light');
  document.documentElement.setAttribute('data-theme', th);
  if ($('themeBtn')) $('themeBtn').textContent = th === 'dark' ? '☀️' : '🌙';
}

const READER_PX_MIN = 14;
const READER_PX_MAX = 24;
const READER_PX_DEFAULT = 17;

function applyReaderFont(px, silent) {
  const num = parseInt(px, 10);
  const clamped = Math.max(READER_PX_MIN, Math.min(READER_PX_MAX, isNaN(num) ? READER_PX_DEFAULT : num));
  STATE.readerPx = clamped;
  document.documentElement.style.fontSize = '16px';
  document.documentElement.style.setProperty('--reader-font-size', clamped + 'px');
  if (typeof READER_PX_KEY !== 'undefined') safeSet(READER_PX_KEY, String(clamped));
  const isDefault = clamped === READER_PX_DEFAULT;
  const valBtn = $('rFontResetBtn');
  if (valBtn) {
    valBtn.textContent = clamped + 'px';
    valBtn.classList.toggle('is-scaled', !isDefault);
    valBtn.title = isDefault
      ? `当前为默认阅读字号 (${READER_PX_DEFAULT}px)，点 A- / A+ 单独调节简报与尽调字号`
      : `当前阅读字号 ${clamped}px（仅作用于阅读区），点击恢复默认 ${READER_PX_DEFAULT}px`;
  }
  if ($('rFontDecBtn')) $('rFontDecBtn').disabled = clamped <= READER_PX_MIN;
  if ($('rFontIncBtn')) $('rFontIncBtn').disabled = clamped >= READER_PX_MAX;
  document.querySelectorAll('.js-inline-rfont-val').forEach(b => {
    b.textContent = clamped + 'px';
    b.classList.toggle('is-scaled', !isDefault);
  });
  document.querySelectorAll('.js-inline-rfont-dec').forEach(b => { b.disabled = clamped <= READER_PX_MIN; });
  document.querySelectorAll('.js-inline-rfont-inc').forEach(b => { b.disabled = clamped >= READER_PX_MAX; });
  if (!silent) toast(`📖 阅读区字号已调至 ${clamped}px${isDefault ? '（默认）' : ''} · 导航与框架保持不变`);
}

function stepReaderFont(delta) {
  applyReaderFont((STATE.readerPx || READER_PX_DEFAULT) + Number(delta || 0), false);
}

function resetReaderFont() {
  if ((STATE.readerPx || READER_PX_DEFAULT) === READER_PX_DEFAULT) {
    toast(`📖 当前阅读区已是默认 ${READER_PX_DEFAULT}px，可点 A- / A+ 在 14px–24px 间调节`);
    return;
  }
  applyReaderFont(READER_PX_DEFAULT, false);
}

function buildInlineReaderFontCtrlHtml() {
  const cur = STATE.readerPx || READER_PX_DEFAULT;
  return `<div class="font-ctrl reader-font-ctrl" role="group" aria-label="调节阅读正文字号">`
    + `<button class="font-btn js-inline-rfont-dec" type="button" onclick="stepReaderFont(-1)" ${cur <= READER_PX_MIN ? 'disabled' : ''} title="调小阅读字号">A-</button>`
    + `<button class="font-val js-inline-rfont-val ${cur !== READER_PX_DEFAULT ? 'is-scaled' : ''}" type="button" onclick="resetReaderFont()" title="仅调节简报与尽调阅读字号，点击恢复 ${READER_PX_DEFAULT}px">${cur}px</button>`
    + `<button class="font-btn js-inline-rfont-inc" type="button" onclick="stepReaderFont(1)" ${cur >= READER_PX_MAX ? 'disabled' : ''} title="调大阅读字号">A+</button>`
    + `</div>`;
}

function applyReaderWidth(isWide, silent) {
  STATE.readerWide = !!isWide;
  if (typeof READER_WIDE_KEY !== 'undefined') safeSet(READER_WIDE_KEY, STATE.readerWide ? '1' : '0');
  if ($('readerStage')) $('readerStage').classList.toggle('is-wide', STATE.readerWide);
  if ($('readerWidthBtn')) {
    $('readerWidthBtn').textContent = STATE.readerWide ? '⇥ 适中' : '⇔ 宽屏';
    $('readerWidthBtn').classList.toggle('active-btn', STATE.readerWide);
  }
  if (!silent) toast(STATE.readerWide ? '⇔ 已切换为宽屏阅读版心' : '⇥ 已切换为舒适居中阅读版心 (920px)');
}

function toggleReaderWidth() {
  applyReaderWidth(!STATE.readerWide, false);
}

function toggleDrawerWide() {
  STATE.drawerWide = !STATE.drawerWide;
  if (typeof DRAWER_WIDE_KEY !== 'undefined') safeSet(DRAWER_WIDE_KEY, STATE.drawerWide ? '1' : '0');
  ['chartDrawer', 'rtDrawer', 'ceDrawer'].forEach(id => {
    if ($(id)) $(id).classList.toggle('is-wide', STATE.drawerWide);
  });
  if (STATE.chart && STATE.chart.open && typeof renderChartDrawer === 'function') {
    renderChartDrawer();
  }
  document.querySelectorAll('.js-rt-wide-btn').forEach(b => {
    b.textContent = STATE.drawerWide ? '⇥ 适中' : '⇔ 宽屏';
  });
}

function setListViewMode(mode, silent) {
  STATE.listViewMode = mode === 'card' ? 'card' : 'table';
  if (typeof LIST_VIEW_KEY !== 'undefined') safeSet(LIST_VIEW_KEY, STATE.listViewMode);
  ['listViewSeg', 'amtViewSeg'].forEach(id => {
    const el = $(id);
    if (el) el.querySelectorAll('[data-vmode]').forEach(b => b.classList.toggle('active', b.dataset.vmode === STATE.listViewMode));
  });
  if (STATE.data && !silent) {
    renderSectorEtfRadar();
    renderBoshi();
    renderAmount();
    renderZsetf();
    renderSupplyCycle();
    renderEtfRotation();
    renderSmartMoney();
    if (typeof renderRing2027 === 'function') renderRing2027();
  }
}

function setPortHoldView(mode) {
  STATE.portHoldView = mode === 'card' ? 'card' : 'table';
  if (typeof PORT_HOLD_VIEW_KEY !== 'undefined') safeSet(PORT_HOLD_VIEW_KEY, STATE.portHoldView);
  renderPortfolioCockpit();
}

function foldAttr(foldId, defaultOpen) {
  const mp = STATE.openFolds || {};
  const isOpen = Object.prototype.hasOwnProperty.call(mp, foldId) ? !!mp[foldId] : !!defaultOpen;
  return `data-fold-id="${esc(foldId)}"${isOpen ? ' open' : ''}`;
}

function initFoldPersistence() {
  try {
    document.addEventListener('toggle', e => {
      const t = e && e.target;
      if (t && t.dataset && t.dataset.foldId) {
        if (!STATE.openFolds) STATE.openFolds = {};
        STATE.openFolds[t.dataset.foldId] = !!t.open;
      }
    }, true);
  } catch (_) {}
}

function initReaderPrefs() {
  if (typeof FONT_SCALE_KEY !== 'undefined') safeRemove(FONT_SCALE_KEY);
  const rawPx = parseInt(typeof READER_PX_KEY !== 'undefined' ? safeGet(READER_PX_KEY) : '', 10);
  applyReaderFont((!isNaN(rawPx) && rawPx >= READER_PX_MIN && rawPx <= READER_PX_MAX) ? rawPx : READER_PX_DEFAULT, true);
  applyReaderWidth((typeof READER_WIDE_KEY !== 'undefined' && safeGet(READER_WIDE_KEY) === '1'), true);
  STATE.drawerWide = (typeof DRAWER_WIDE_KEY !== 'undefined' && safeGet(DRAWER_WIDE_KEY) === '1');
  ['chartDrawer', 'rtDrawer', 'ceDrawer'].forEach(id => {
    if ($(id)) $(id).classList.toggle('is-wide', STATE.drawerWide);
  });
  const savedBm = typeof BRIEF_MODE_KEY !== 'undefined' ? safeGet(BRIEF_MODE_KEY) : '';
  STATE.briefReadMode = ['summary', 'structured', 'full'].includes(savedBm) ? savedBm : 'summary';
  STATE.briefCompact = STATE.briefReadMode !== 'full';
  const savedChk = safeGet('radar_brief_checks_v1');
  if (savedChk) {
    try { STATE.briefCheckMap = JSON.parse(savedChk) || {}; } catch (_) { STATE.briefCheckMap = {}; }
  }
  const savedLv = typeof LIST_VIEW_KEY !== 'undefined' ? safeGet(LIST_VIEW_KEY) : 'table';
  setListViewMode(savedLv === 'card' ? 'card' : 'table', true);
  const savedPhv = typeof PORT_HOLD_VIEW_KEY !== 'undefined' ? safeGet(PORT_HOLD_VIEW_KEY) : 'table';
  STATE.portHoldView = savedPhv === 'card' ? 'card' : 'table';
}

function _flushDirtyTab(tab) {
  if (!STATE.dirtyTabs || !STATE.dirtyTabs[tab]) return;
  delete STATE.dirtyTabs[tab];
  if (!STATE.data) return;
  if (tab === 'overview') {
    renderOverview();
  } else if (tab === 'portfolio') {
    renderPortfolioTab();
    if (typeof renderRing2027 === 'function') renderRing2027();
  } else if (tab === 'picks') {
    renderSectorEtfRadar();
    renderBoshi();
    if (typeof renderRing2027 === 'function') renderRing2027();
  } else if (tab === 'amount') {
    renderAmount();
    renderNationalTeam();
    renderZsetf();
    renderSmartMoney();
    renderSupplyCycle();
    renderEtfRotation();
    if (typeof renderRing2027 === 'function') renderRing2027();
  } else if (tab === 'briefs') {
    renderBriefs();
  }
}

function switchPortSub(sub) {
  const valid = ['holdings', 'ring2027', 'watch', 'forensics'];
  STATE.portSub = valid.includes(sub) ? sub : 'holdings';
  valid.forEach(k => {
    const el = $('port-panel-' + k);
    if (el) el.classList.toggle('hidden', k !== STATE.portSub);
  });
  if ($('portSubTabs')) {
    $('portSubTabs').querySelectorAll('[data-psub]').forEach(b => b.classList.toggle('active', b.dataset.psub === STATE.portSub));
  }
  if (STATE.portSub === 'ring2027' && typeof renderRing2027 === 'function') {
    renderRing2027();
  } else if (STATE.portSub === 'forensics' && !isPrivateLocked() && typeof renderForensicsLabBox === 'function') {
    renderForensicsLabBox();
    renderRedteamQuickBar();
  }
}

function switchPicksSub(sub) {
  const valid = ['etf', 'attack', 'defense'];
  STATE.picksSub = valid.includes(sub) ? sub : 'etf';
  if (STATE.picksSub === 'attack' || STATE.picksSub === 'defense') {
    STATE.stockSub = STATE.picksSub;
  }
  valid.forEach(k => {
    const el = $('picks-panel-' + k);
    if (el) el.classList.toggle('hidden', k !== STATE.picksSub);
  });
  if ($('picksSubTabs')) {
    $('picksSubTabs').querySelectorAll('[data-ksub]').forEach(b => b.classList.toggle('active', b.dataset.ksub === STATE.picksSub));
  }
  if (STATE.picksSub === 'defense' && typeof renderRing2027 === 'function') {
    renderRing2027();
  }
}

function switchAttackPool(pool) {
  STATE.attackPool = pool === 'l3' ? 'l3' : 'dual';
  if ($('stock-panel-attack')) $('stock-panel-attack').classList.toggle('hidden', STATE.attackPool !== 'dual');
  if ($('attack-sub-l3')) $('attack-sub-l3').classList.toggle('hidden', STATE.attackPool !== 'l3');
  if ($('attackPoolSeg')) {
    $('attackPoolSeg').querySelectorAll('[data-apool]').forEach(b => b.classList.toggle('active', b.dataset.apool === STATE.attackPool));
  }
  if (STATE.attackPool === 'l3' && typeof renderRing2027 === 'function') renderRing2027();
}

function switchTab(rawTab) {
  if (rawTab === 'ring2027') {
    switchTab('portfolio');
    switchPortSub('ring2027');
    return;
  }
  if (rawTab === 'sector_etf') {
    switchTab('picks');
    switchPicksSub('etf');
    return;
  }
  if (rawTab === 'boshi') {
    switchTab('picks');
    switchPicksSub(STATE.stockSub === 'defense' ? 'defense' : 'attack');
    return;
  }
  const validTabs = ['overview', 'portfolio', 'picks', 'amount', 'briefs'];
  const tab = validTabs.includes(rawTab) ? rawTab : 'overview';
  STATE.tab = tab;
  validTabs.forEach(t => {
    const el = $('tab-' + t);
    if (el) el.classList.toggle('hidden', t !== tab);
  });
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  _flushDirtyTab(tab);
  try { window.scrollTo(0, 0); } catch (_) {}
}

function switchEtfRadarSub(sub) {
  const valid = ['etf', 'sector', 'l2', 'earnings'];
  STATE.etfRadarSub = valid.includes(sub) ? sub : 'etf';
  valid.forEach(k => {
    const el = $('etf-panel-' + k);
    if (el) el.classList.toggle('hidden', k !== STATE.etfRadarSub);
  });
  if ($('etfRadarSubTabs')) {
    $('etfRadarSubTabs').querySelectorAll('[data-esub]').forEach(b => b.classList.toggle('active', b.dataset.esub === STATE.etfRadarSub));
  }
  if (STATE.etfRadarSub === 'l2' && typeof renderRing2027 === 'function') renderRing2027();
}

function openEtfRadar(sub, filter, kw) {
  switchTab('picks');
  switchPicksSub('etf');
  switchEtfRadarSub(sub || 'etf');
  if (sub === 'l2') return;
  if (sub === 'earnings') {
    if (filter != null) {
      STATE.earnQuad = filter;
      if ($('earnQuadChips')) $('earnQuadChips').querySelectorAll('[data-eq]').forEach(b => b.classList.toggle('active', b.dataset.eq === filter));
    }
    if (kw != null) {
      STATE.earnKw = kw;
      if ($('earnSearch')) $('earnSearch').value = kw;
    }
    renderIndustryEarnings();
    return;
  }
  if (sub === 'sector') {
    if (filter != null) {
      STATE.secFilter = filter;
      if ($('secRpsChips')) $('secRpsChips').querySelectorAll('[data-sf]').forEach(b => b.classList.toggle('active', b.dataset.sf === filter));
    }
    if (kw != null) {
      STATE.secKw = kw;
      if ($('secRpsSearch')) $('secRpsSearch').value = kw;
    }
  } else {
    if (filter != null) {
      STATE.etfFilter = filter;
      if ($('etfRpsChips')) $('etfRpsChips').querySelectorAll('[data-ef]').forEach(b => b.classList.toggle('active', b.dataset.ef === filter));
    }
    if (kw != null) {
      STATE.etfKw = kw;
      if ($('etfRpsSearch')) $('etfRpsSearch').value = kw;
    }
  }
  renderSectorEtfRadar();
}

function openBriefSlot(slot) {
  STATE.briefSlot = slot || 'all';
  if ($('briefChips')) {
    $('briefChips').querySelectorAll('[data-bslot]').forEach(x => x.classList.toggle('active', x.dataset.bslot === STATE.briefSlot));
  }
  renderBriefs();
  switchTab('briefs');
}

function switchFundSub(sub) {
  const valid = ['nt', 'zsetf', 'topamt', 'smart', 'supply', 'rot', 'r27time'];
  STATE.fundSub = valid.includes(sub) ? sub : 'nt';
  const topGroup = (STATE.fundSub === 'nt' || STATE.fundSub === 'zsetf')
    ? 'nt'
    : ((STATE.fundSub === 'supply' || STATE.fundSub === 'rot' || STATE.fundSub === 'r27time') ? 'supply' : STATE.fundSub);

  if ($('fund-group-nt')) $('fund-group-nt').classList.toggle('hidden', topGroup !== 'nt');
  if ($('fund-panel-topamt')) $('fund-panel-topamt').classList.toggle('hidden', topGroup !== 'topamt');
  if ($('fund-panel-smart')) $('fund-panel-smart').classList.toggle('hidden', topGroup !== 'smart');
  if ($('fund-group-supply')) $('fund-group-supply').classList.toggle('hidden', topGroup !== 'supply');

  ['nt', 'zsetf', 'supply', 'rot', 'r27time'].forEach(k => {
    const el = $('fund-panel-' + k);
    if (el) el.classList.toggle('hidden', k !== STATE.fundSub);
  });
  if ($('fundSubTabs')) {
    $('fundSubTabs').querySelectorAll('[data-fsub]').forEach(b => b.classList.toggle('active', b.dataset.fsub === topGroup));
  }
  if ($('ntGroupSeg')) {
    $('ntGroupSeg').querySelectorAll('[data-ntsub]').forEach(b => b.classList.toggle('active', b.dataset.ntsub === STATE.fundSub));
  }
  if ($('supplyGroupSeg')) {
    $('supplyGroupSeg').querySelectorAll('[data-supsub]').forEach(b => b.classList.toggle('active', b.dataset.supsub === STATE.fundSub));
  }
  if ($('amtViewSeg')) {
    $('amtViewSeg').classList.toggle('hidden', !['topamt', 'zsetf', 'supply', 'rot'].includes(STATE.fundSub));
  }
  if (STATE.fundSub === 'r27time' && typeof renderRing2027 === 'function') {
    renderRing2027();
  }
  if (STATE.fundSub === 'nt') {
    renderNationalTeam();
    const nt = STATE.data && STATE.data.national_team;
    const needFresh = !STATE.isArchiveView && (
      !nt || !Array.isArray(nt.agg_pct) || !nt.agg_pct.length || (Date.now() - (STATE.lastNtLiveTs || 0) > 30000)
    );
    if (needFresh && typeof refreshNationalTeamMinute === 'function') {
      refreshNationalTeamMinute(true).then(ok => { if (ok) renderNationalTeam(); });
    }
  }
}

function openFundSub(sub) {
  switchTab('amount');
  switchFundSub(sub);
}

function switchStockSub(sub) {
  const target = sub === 'defense' ? 'defense' : 'attack';
  STATE.stockSub = target;
  switchPicksSub(target);
  if (target === 'attack') switchAttackPool('dual');
}

function openStockSub(sub) {
  switchTab('picks');
  switchStockSub(sub || 'attack');
}

/* ================= 全局秒搜指挥面板 (Ctrl+K / /) ================= */
let _CMDK_RESULTS = [];

function _buildGlobalSearchIndex() {
  const map = new Map();
  const addItem = (key, obj) => {
    if (!key) return;
    const prev = map.get(key);
    if (!prev || obj.prio > prev.prio) map.set(key, obj);
    else if (prev && obj.badge && !prev.badges.includes(obj.badge)) prev.badges.push(obj.badge);
  };
  const d = STATE.data || {};
  const unlocked = typeof isPrivateLocked === 'function' ? !isPrivateLocked() : false;
  const priv = typeof getActivePrivateBundle === 'function' ? getActivePrivateBundle() : {};

  if (unlocked && priv.portfolio && Array.isArray(priv.portfolio.holdings)) {
    priv.portfolio.holdings.forEach(h => {
      if (!h || !h.code) return;
      const c6 = String(h.code).padStart(6, '0');
      const lq = STATE.liveQuotes && STATE.liveQuotes[c6];
      addItem('S:' + c6, {
        kind: 'sec', code6: c6, name: h.name || c6, tsCode: h.ts_code || '',
        sub: `持仓 ${(h.weight_pct ?? 0)}% · 盈亏 ${fPct(h.hold_rate_pct)}`,
        px: lq ? lq.price : h.close, pct: lq ? lq.pct : h.day_profit_pct,
        stop: h.effective_stop ?? h.hard_stop ?? null,
        badge: '💼 实盘持仓', badges: ['💼 实盘持仓'], prio: 100
      });
    });
  }

  (STATE.watchlist || []).forEach(w => {
    if (!w || !w.code6) return;
    const lq = STATE.liveQuotes && STATE.liveQuotes[w.code6];
    addItem('S:' + w.code6, {
      kind: 'sec', code6: w.code6, name: w.name || w.code6, tsCode: '',
      sub: w.note || '自选盯盘标的',
      px: lq ? lq.price : null, pct: lq ? lq.pct : null,
      stop: w.stopPrice ?? null,
      badge: '👀 自选盯盘', badges: ['👀 自选盯盘'], prio: 95
    });
  });

  ((d.industry_etf_rps && d.industry_etf_rps.rows) || []).forEach(r => {
    if (!r || !r.code6) return;
    addItem('S:' + r.code6, {
      kind: 'sec', code6: r.code6, name: r.name || r.code6, tsCode: r.ts_code || '',
      sub: `${r.group || '行业ETF'} · RPS50:${Math.round(r.rps50 || 0)} · 20日 ${fPct(r.ret20_pct)}`,
      px: r.close, pct: r.pct, stop: null,
      badge: r.three_red ? '🟡 ETF小黄人' : '📈 52行业ETF', badges: [r.three_red ? '🟡 ETF小黄人' : '📈 52行业ETF'], prio: 88
    });
  });

  const dual = d.dual_engine || {};
  Object.values(dual.buckets || {}).forEach(arr => {
    (arr || []).forEach(r => {
      if (!r || !r.code6) return;
      addItem('S:' + r.code6, {
        kind: 'sec', code6: r.code6, name: r.name || r.code6, tsCode: r.ts_code || '',
        sub: `${r.industry || 'A股'} · ${r.signal_label || r.engine || 'A轨选股'} · RPS50:${Math.round(r.rps50 || 0)}`,
        px: r.close, pct: r.pct_chg, stop: r.ref_stop ?? null,
        badge: '🚀 进攻A轨', badges: ['🚀 进攻A轨'], prio: 84
      });
    });
  });
  (((dual.stine_superstocks && dual.stine_superstocks.rows) || [])).forEach(r => {
    if (!r || !r.code6) return;
    addItem('S:' + r.code6, {
      kind: 'sec', code6: r.code6, name: r.name || r.code6, tsCode: r.ts_code || '',
      sub: `${r.industry || 'A股'} · 斯泰恩B轨潜伏`,
      px: r.close, pct: r.pct_chg, stop: r.ref_stop ?? null,
      badge: '💎 斯泰恩B轨', badges: ['💎 斯泰恩B轨'], prio: 83
    });
  });

  ((d.tianjie_defensive && d.tianjie_defensive.top16) || []).forEach(r => {
    if (!r || !r.code6) return;
    addItem('S:' + r.code6, {
      kind: 'sec', code6: r.code6, name: r.name || r.code6, tsCode: r.ts_code || '',
      sub: `${r.industry || '高股息'} · 预期股息 ${r.exp_div_pct}% · PE ${r.pe_ttm}x`,
      px: null, pct: null, stop: null,
      badge: '🛡️ 天阶Top16', badges: ['🛡️ 天阶Top16'], prio: 80
    });
  });

  if (unlocked && STATE.redteamMap) {
    Object.values(STATE.redteamMap).forEach(rt => {
      if (!rt || !rt.code6) return;
      addItem('S:' + rt.code6, {
        kind: 'sec', code6: rt.code6, name: rt.name || rt.code6, tsCode: rt.ts_code || '',
        sub: `${rt.industry || '红队尽调'} · 红队评分 ${rt.total_score}分 (${rt.audit_gate || 'Audit'})`,
        px: null, pct: null, stop: null, hasRt: true,
        badge: `🛡️ 红队${rt.total_score}分`, badges: [`🛡️ 红队${rt.total_score}分`], prio: 76
      });
    });
  }

  (d.top_amount || []).forEach(r => {
    if (!r || !r.code6) return;
    addItem('S:' + r.code6, {
      kind: 'sec', code6: r.code6, name: r.name || r.code6, tsCode: r.std_code || '',
      sub: `${r.industry || 'A股'} · 成交额 #${r.rank} (${Number(r.amount_yi || 0).toFixed(1)}亿)`,
      px: r.close, pct: r.pct, stop: null,
      badge: '💰 成交额榜', badges: ['💰 成交额榜'], prio: 72
    });
  });

  ((d.sector_rps_radar && d.sector_rps_radar.rows) || []).forEach(s => {
    if (!s || !s.industry) return;
    addItem('IND:' + s.industry, {
      kind: 'sector', code6: '', name: s.industry, industry: s.industry,
      sub: `105细分板块 (${s.stock_count}只) · RPS50:${Math.round(s.rps50 || 0)} / 120:${Math.round(s.rps120 || 0)}${s.etf_name ? ' · 关联 ' + s.etf_name : ''}`,
      px: null, pct: s.ret1_pct,
      badge: s.three_red ? '🟡 板块小黄人' : '🧭 细分板块', badges: [s.three_red ? '🟡 板块小黄人' : '🧭 细分板块'], prio: 74
    });
  });

  return Array.from(map.values()).sort((a, b) => b.prio - a.prio);
}

function openGlobalSearch(prefill) {
  STATE.cmdkOpen = true;
  STATE.cmdkKw = prefill != null ? String(prefill) : '';
  STATE.cmdkIdx = 0;
  const bd = $('cmdkBackdrop'), md = $('cmdkModal');
  if (!bd || !md) return;
  bd.classList.remove('hidden');
  md.classList.remove('hidden');
  md.innerHTML = `<div class="cmdk-hd">`
    + `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>`
    + `<input type="text" class="cmdk-inp" id="cmdkInput" placeholder="输入股票 / ETF 代码、名称或细分行业（如 603259、药明、机器人、半导体）…" value="${esc(STATE.cmdkKw)}" oninput="onCmdkInput(this.value)" onkeydown="onCmdkKey(event)" autocomplete="off" />`
    + `<button class="rt-close" type="button" onclick="closeGlobalSearch()" title="关闭 (Esc)">✕</button>`
    + `</div>`
    + `<div class="cmdk-list" id="cmdkList"></div>`
    + `<div class="cmdk-ft"><span>↑↓ 移动选择 · Enter 直开全景K线与尽调抽屉 · Esc 关闭</span><span>覆盖实盘 / 52ETF / 双轨选股 / 105行业 / 202红队</span></div>`;
  renderGlobalSearchList();
  setTimeout(() => { try { if ($('cmdkInput')) $('cmdkInput').focus(); } catch (_) {} }, 15);
}

function closeGlobalSearch() {
  STATE.cmdkOpen = false;
  if ($('cmdkBackdrop')) $('cmdkBackdrop').classList.add('hidden');
  if ($('cmdkModal')) $('cmdkModal').classList.add('hidden');
}

function onCmdkInput(val) {
  STATE.cmdkKw = String(val || '').trim();
  STATE.cmdkIdx = 0;
  renderGlobalSearchList();
}

function onCmdkKey(ev) {
  if (!ev) return;
  if (ev.key === 'ArrowDown') {
    ev.preventDefault();
    if (_CMDK_RESULTS.length) {
      STATE.cmdkIdx = (STATE.cmdkIdx + 1) % _CMDK_RESULTS.length;
      renderGlobalSearchList();
    }
  } else if (ev.key === 'ArrowUp') {
    ev.preventDefault();
    if (_CMDK_RESULTS.length) {
      STATE.cmdkIdx = (STATE.cmdkIdx - 1 + _CMDK_RESULTS.length) % _CMDK_RESULTS.length;
      renderGlobalSearchList();
    }
  } else if (ev.key === 'Enter') {
    ev.preventDefault();
    execCmdkEntry(STATE.cmdkIdx);
  } else if (ev.key === 'Escape') {
    ev.preventDefault();
    closeGlobalSearch();
  }
}

function execCmdkEntry(idx, mode) {
  const it = _CMDK_RESULTS[idx];
  if (!it) return;
  closeGlobalSearch();
  if (it.kind === 'sector') {
    if (typeof openSectorChartDrawer === 'function') openSectorChartDrawer(it.industry);
    return;
  }
  if (mode === 'rt' && STATE.redteamMap && STATE.redteamMap[it.code6]) {
    openRedteamDrawer(it.code6);
    return;
  }
  if (mode === 'cpa') {
    openChartDrawer(it.code6, it.name, it.tsCode || '', it.stop, false, 'cpa');
    return;
  }
  openChartDrawer(it.code6, it.name, it.tsCode || '', it.stop);
}

function renderGlobalSearchList() {
  const listEl = $('cmdkList');
  if (!listEl) return;
  const all = _buildGlobalSearchIndex();
  const kw = (STATE.cmdkKw || '').toLowerCase();
  let hits = all;
  if (kw) {
    hits = all.filter(it =>
      String(it.code6 || '').includes(kw)
      || String(it.name || '').toLowerCase().includes(kw)
      || String(it.sub || '').toLowerCase().includes(kw)
      || (it.badges || []).some(b => String(b).toLowerCase().includes(kw))
    ).sort((a, b) => {
      const aExact = (a.code6 === kw || String(a.name).toLowerCase() === kw) ? 100 : (String(a.code6).startsWith(kw) || String(a.name).toLowerCase().startsWith(kw) ? 40 : 0);
      const bExact = (b.code6 === kw || String(b.name).toLowerCase() === kw) ? 100 : (String(b.code6).startsWith(kw) || String(b.name).toLowerCase().startsWith(kw) ? 40 : 0);
      return (bExact + b.prio) - (aExact + a.prio);
    });
  }
  _CMDK_RESULTS = hits.slice(0, 18);
  if (STATE.cmdkIdx >= _CMDK_RESULTS.length) STATE.cmdkIdx = 0;

  if (!_CMDK_RESULTS.length) {
    if (/^\d{6}$/.test(kw)) {
      _CMDK_RESULTS = [{
        kind: 'sec', code6: kw, name: `直接调取 ${kw}`, tsCode: '',
        sub: '全市场任意 6 位证券代码 · 回车直连拉取实时分时与 K 线图',
        px: null, pct: null, stop: null, badges: ['⚡ 全A直连查询'], prio: 50
      }];
    } else {
      const mcJumpEmpty = (STATE.cmdkKw && typeof jumpToMasterCorpusSearch === 'function')
        ? `<div style="margin-top:10px;"><button class="mini-action-btn" type="button" style="padding:7px 14px;" onclick="jumpToMasterCorpusSearch('${_jsArg(STATE.cmdkKw)}')">📚 去 8,291 条大师与公众号语料库全文检索「${esc(STATE.cmdkKw)}」›</button></div>`
        : '';
      listEl.innerHTML = `<div class="empty" style="padding:24px 12px;">未找到匹配的标的或板块，可直接输入任意 6 位股票/ETF代码回车看图${mcJumpEmpty}</div>`;
      return;
    }
  }

  const mcJumpBar = (STATE.cmdkKw && typeof jumpToMasterCorpusSearch === 'function')
    ? `<div class="cmdk-row" onclick="jumpToMasterCorpusSearch('${_jsArg(STATE.cmdkKw)}')" style="border-top:1px dashed var(--line);background:var(--bg-soft,rgba(37,99,235,0.05));">`
      + `<div class="cmdk-row-main"><div class="cmdk-row-title"><b>📚 在 8,291 条全流派大师与公众号语料中全文检索「${esc(STATE.cmdkKw)}」</b><span class="cmdk-tag">含T+20事后验证</span></div>`
      + `<div class="cmdk-row-sub">覆盖陶博士 / 博士之路 / 爱在冰川 / 小怪兽 / 老党 / 重远 / 飞书五师 / 西方五宗师 / 八大赛道</div></div>`
      + `<div class="cmdk-row-act"><span class="cmdk-enter">搜语料 ›</span></div></div>`
    : '';

  listEl.innerHTML = _CMDK_RESULTS.map((it, i) => {
    const hasRt = !!(it.code6 && STATE.redteamMap && STATE.redteamMap[it.code6]);
    const badgesHtml = (it.badges || []).slice(0, 2).map(b => `<span class="cmdk-tag">${esc(b)}</span>`).join('');
    const pxHtml = it.pct != null
      ? `<span class="mono ${pCls(it.pct)}" style="font-weight:700;">${it.px != null ? '¥' + it.px + ' ' : ''}${fPct(it.pct)}</span>`
      : '';
    return `<div class="cmdk-row ${i === STATE.cmdkIdx ? 'is-active' : ''}" onmouseenter="STATE.cmdkIdx=${i};document.querySelectorAll('.cmdk-row').forEach((r,ri)=>r.classList.toggle('is-active',ri===${i}))" onclick="execCmdkEntry(${i})">`
      + `<div class="cmdk-row-main">`
      + `<div class="cmdk-row-title"><b>${esc(it.name)}</b>${it.code6 ? `<span class="mono sub">${esc(it.code6)}</span>` : ''}${badgesHtml}</div>`
      + `<div class="cmdk-row-sub">${esc(it.sub || '')}</div>`
      + `</div>`
      + `<div class="cmdk-row-act">`
      + pxHtml
      + (it.code6 ? `<button class="chart-btn" type="button" onclick="event.stopPropagation();execCmdkEntry(${i},'cpa')">CPA</button>` : '')
      + (hasRt ? `<button class="rt-btn" type="button" onclick="event.stopPropagation();execCmdkEntry(${i},'rt')">红队›</button>` : '')
      + `<span class="cmdk-enter">看图 ↵</span>`
      + `</div>`
      + `</div>`;
  }).join('') + mcJumpBar;
}

function _loadScriptAsync(src) {
  return new Promise(resolve => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

/* ================= 异步无阻塞数据加载（HTTPS 优先并发 JSON 省半数流量；file:// 与 standalone 自动兼容） ================= */
async function loadInitial() {
  const isHttp = (location.protocol === 'http:' || location.protocol === 'https:') && location.hostname && location.hostname !== 't3-page.localhost';

  // 1. 若为 standalone.html（数据已内联），零网络直接渲染
  if (window.__RADAR_DATA__) {
    STATE.data = window.__RADAR_DATA__;
    buildStaticStockMeta(STATE.data);
  }
  if (window.__RADAR_INDEX__) STATE.index = window.__RADAR_INDEX__;
  if (window.__RADAR_BRIEFS__) {
    STATE.latestBriefsRaw = window.__RADAR_BRIEFS__;
    STATE.briefs = await tryUnlockBriefs(window.__RADAR_BRIEFS__);
  }
  if (window.__RADAR_BRIEFS_INDEX__) STATE.briefsIndex = window.__RADAR_BRIEFS_INDEX__;

  if (STATE.data || STATE.briefs) {
    populateDateSelect();
    renderAll();
  }

  // 2. 公网 HTTP/HTTPS/PWA：直接异步并发拉取 JSON（消除 260KB 同步 script 阻塞与双份流量浪费）
  if (isHttp) {
    try {
      const ts = Date.now();
      const [r1, r2, r3, r4] = await Promise.all([
        fetch('./data/latest.json?t=' + ts).catch(() => null),
        fetch('./data/index.json?t=' + ts).catch(() => null),
        fetch('./data/briefs_latest.json?t=' + ts).catch(() => null),
        fetch('./data/briefs_index.json?t=' + ts).catch(() => null)
      ]);
      let updated = false;
      if (r1 && r1.ok) { STATE.data = await r1.json(); buildStaticStockMeta(STATE.data); updated = true; }
      if (r2 && r2.ok) { STATE.index = await r2.json(); updated = true; }
      if (r3 && r3.ok) {
        const bRaw = await r3.json();
        STATE.latestBriefsRaw = bRaw;
        STATE.briefs = await tryUnlockBriefs(bRaw);
        updated = true;
      }
      if (r4 && r4.ok) { STATE.briefsIndex = await r4.json(); updated = true; }
      if (updated) {
        populateDateSelect();
        renderAll();
      }
    } catch (_) {}
  }

  // 3. 本地双击 file:// 打开兜底：动态加载 latest.js 与 briefs_latest.js 避免 CORS
  if (!STATE.data && !STATE.briefs) {
    await Promise.all([
      _loadScriptAsync('./data/latest.js'),
      _loadScriptAsync('./data/briefs_latest.js')
    ]);
    if (window.__RADAR_DATA__) { STATE.data = window.__RADAR_DATA__; buildStaticStockMeta(STATE.data); }
    if (window.__RADAR_INDEX__) STATE.index = window.__RADAR_INDEX__;
    if (window.__RADAR_BRIEFS__) {
      STATE.latestBriefsRaw = window.__RADAR_BRIEFS__;
      STATE.briefs = await tryUnlockBriefs(window.__RADAR_BRIEFS__);
    }
    if (window.__RADAR_BRIEFS_INDEX__) STATE.briefsIndex = window.__RADAR_BRIEFS_INDEX__;
    if (STATE.data || STATE.briefs) {
      populateDateSelect();
      renderAll();
    }
  }

  if (!STATE.data && !STATE.briefs) {
    $('hdrSub').textContent = '未找到数据包，请先运行 python -m market_radar.export_site';
    return;
  }
  try {
    if (location.hash === '#briefs') switchTab('briefs');
    else if (location.hash === '#portfolio') switchTab('portfolio');
    else if (location.hash === '#defense') openStockSub('defense');
  } catch (_) {}

  // 启动全局盘中自动实时更新引擎（默认开启，打开页面即拉取最新实时行情）
  initAutoLivePref();
  startLiveScheduler();
}

function populateDateSelect() {
  const sel = $('dateSel');
  if (!sel) return;
  const isHttp = (location.protocol === 'http:' || location.protocol === 'https:') && location.hostname && location.hostname !== 't3-page.localhost';
  const set = new Set([
    ...((STATE.index && STATE.index.dates) || []),
    ...((STATE.briefsIndex && STATE.briefsIndex.dates) || []),
    STATE.data ? STATE.data.view_date : ''
  ].filter(Boolean));
  const dates = Array.from(set).sort().reverse();
  STATE.latestViewDate = dates[0] || (STATE.data && STATE.data.view_date) || '';
  if (dates.length > 1 && isHttp) {
    sel.innerHTML = dates.map(d => `<option value="${d}">${fDate(d)}</option>`).join('');
    sel.value = STATE.latestViewDate || (STATE.data && STATE.data.view_date) || dates[0];
    sel.classList.remove('hidden');
  } else {
    sel.classList.add('hidden');
  }
}

async function loadArchiveDate(d8) {
  try {
    const ts = Date.now();
    const isLatest = !STATE.latestViewDate || d8 === STATE.latestViewDate;
    const [rData, rBrief] = await Promise.all([
      fetch(`./data/${d8}.json?t=${ts}`).catch(() => null),
      fetch(`./data/briefs_${d8}.json?t=${ts}`).catch(() => null)
    ]);
    let loadedAny = false;
    if (rData && rData.ok) {
      STATE.data = await rData.json();
      buildStaticStockMeta(STATE.data);
      STATE.liveMode = false;
      STATE.amtIsLive = false;
      loadedAny = true;
    } else if (isLatest) {
      const rLat = await fetch(`./data/latest.json?t=${ts}`).catch(() => null);
      if (rLat && rLat.ok) {
        STATE.data = await rLat.json();
        buildStaticStockMeta(STATE.data);
        loadedAny = true;
      }
    }
    if (rBrief && rBrief.ok) {
      STATE.briefs = await tryUnlockBriefs(await rBrief.json());
      loadedAny = true;
    } else if (loadedAny) {
      STATE.briefs = _applyLatestPrivateFallback({
        date: d8,
        encrypted: !!(STATE.latestBriefsRaw && STATE.latestBriefsRaw.encrypted),
        schedule: (STATE.briefs && STATE.briefs.schedule) || DEFAULT_SCHEDULE,
        slots: {}
      });
    }
    if (!loadedAny) throw new Error('该日暂无归档数据');
    STATE.isArchiveView = !isLatest;
    renderAll();
    updateLiveStatusUI();
    if (isLatest && STATE.autoLive) {
      toast('已切回最新日期，正在同步实时行情…');
      refreshAllLive({ silent: true, includeNt: true });
    } else {
      toast('已切换至 ' + fDate(d8) + ' 归档视图（实盘持仓栏保持最新）');
    }
  } catch (e) {
    toast('切换失败：' + e.message);
  }
}


/* ================= 渲染总览（SVG 六大指数图 + KPI + 热门概念） ================= */
function _shortIdxName(rawName, forSvgAxis) {
  const s = String(rawName || '').trim();
  if (forSvgAxis) {
    if (s.includes('上证')) return '上证';
    if (s.includes('深证综') || s.includes('深综')) return '深综';
    if (s.includes('沪深300')) return '300';
    if (s.includes('A500')) return 'A500';
    if (s.includes('中证500')) return '500';
    if (s.includes('中证1000')) return '1000';
    if (s.includes('创业板')) return '创业';
    if (s.includes('科创50')) return '科创';
  }
  if (s.includes('深证综')) return '深证综指';
  if (s.includes('中证A500')) return 'A500';
  if (s.includes('创业板')) return '创业板';
  return s.replace('指数', '');
}

function renderIndexSVG(indices) {
  if (!indices || !indices.length) return '<div class="empty">暂无指数数据</div>';
  const is8 = indices.length >= 8;
  const W = is8 ? 392 : 360, H = 146, padL = 10, padR = 10, padT = 24, padB = 25;
  const maxAbs = Math.max(1.2, ...indices.map(x => Math.abs(Number(x.pct_chg || 0))));
  const plotH = H - padT - padB;
  const zeroY = padT + plotH / 2;
  const slotW = (W - padL - padR) / indices.length;
  const barW = Math.min(is8 ? 22 : 28, slotW * 0.54);

  let bars = `<line x1="${padL}" y1="${zeroY}" x2="${W - padR}" y2="${zeroY}" stroke="var(--border)" stroke-width="1.2" stroke-dasharray="3,3" />`;
  indices.forEach((x, i) => {
    const pct = Number(x.pct_chg || 0);
    const h = Math.max(3, (Math.abs(pct) / maxAbs) * (plotH / 2 - 4));
    const cx = padL + slotW * (i + 0.5);
    const bx = cx - barW / 2;
    const by = pct >= 0 ? zeroY - h : zeroY;
    const col = pct >= 0 ? 'var(--up)' : 'var(--down)';
    const lblY = pct >= 0 ? by - 5 : by + h + 11;
    const shortNm = _shortIdxName(x.name, true);
    bars += `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="3.5" fill="${col}" opacity="0.9" />`
      + `<text x="${cx.toFixed(1)}" y="${lblY.toFixed(1)}" text-anchor="middle" font-size="${is8 ? '9.4' : '10.5'}" font-weight="700" font-family="var(--mono)" fill="${col}">${pct > 0 ? '+' : ''}${pct.toFixed(2)}%</text>`
      + `<text x="${cx.toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="${is8 ? '9.8' : '10.5'}" fill="var(--sub)">${esc(shortNm)}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:480px;height:auto;display:block;margin:0 auto;" aria-label="核心宽基指数涨跌幅">${bars}</svg>`;
}

function renderTaoMidHero() {
  const el = $('taoMidHero');
  if (!el) return;
  const d = STATE.data || {};
  const reg = d.regime || {};
  const tm = d.tao_mid_monitor;
  if (!tm || !tm.ok) {
    el.innerHTML = '';
    return;
  }
  const isBull = !!tm.triggered;
  const kl = Math.round(Number(tm.key_level || 2100));
  const capPct = reg.env_pos_cap_pct != null ? Math.round(reg.env_pos_cap_pct) : 40;
  const distTxt = tm.dist_pt <= 0
    ? `<span style="color:#fda4af;">站上 +${Math.abs(tm.dist_pt).toFixed(1)}</span>`
    : `<span style="color:#fcd34d;">差 +${Number(tm.dist_pct || 0).toFixed(2)}%</span>`;

  const scaleMin = Number(tm.scale_min || 1920), scaleMax = Number(tm.scale_max || 2160);
  const pctAt = v => Math.max(0, Math.min(100, ((Number(v) - scaleMin) / Math.max(1, scaleMax - scaleMin)) * 100)).toFixed(1);
  const closePos = pctAt(tm.close);
  const keyPos = pctAt(kl);

  const nt = d.national_team || {};
  const zs = (d.zsetf && d.zsetf.summary) || {};
  const distDays = tm.dist_days_25d != null ? Number(tm.dist_days_25d) : (reg.dist_days_25d != null ? Number(reg.dist_days_25d) : null);
  const distHs300 = tm.dist_days_hs300 != null ? Number(tm.dist_days_hs300) : (reg.dist_days_hs300 != null ? Number(reg.dist_days_hs300) : null);
  const distChipCls = distDays >= 5 ? 'is-danger' : (distDays >= 3 ? 'is-warn' : '');
  const canary = tm.canary || reg.canary || {};
  const canaryCls = canary.warning ? 'is-danger' : '';
  const em = d.elder_market || {};
  const sentinels = Array.isArray(em.silent_sentinels) ? em.silent_sentinels : [];
  const sentinelChips = sentinels.map(s => {
    const isBullS = /BULL|CLEARED|底背离|新多头/.test(String(s.kind || '') + String(s.label || ''));
    const sCls = isBullS ? '' : 'is-danger';
    return `<span class="cmd-chip ${sCls}" title="${esc(s.detail || '埃尔德静默拐点哨兵（仅触发时显示）')}" onclick="openChartDrawer('${s.ts_code === '000300.SH' ? '000300' : '399106'}','${_jsArg(s.index)}','${_jsArg(s.ts_code)}',null)">${esc(s.label)}</span>`;
  }).join('');
  const smMg = (d.smart_money && d.smart_money.margin && d.smart_money.margin.ok) ? d.smart_money.margin : null;
  const mgChipCls = smMg ? (smMg.quantile_250d_pct >= 85 ? 'is-danger' : (smMg.quantile_250d_pct >= 70 ? 'is-warn' : '')) : '';
  const mgChipHtml = smMg
    ? `<span class="cmd-chip ${mgChipCls}" onclick="openFundSub('smart')" title="沪深融资买入占A股成交比 ${smMg.ratio_pct}%（近1年250日分位 ${smMg.quantile_250d_pct}% / 近3年 ${smMg.quantile_750d_pct}%分位）">杠杆占比 ${smMg.ratio_pct}% (1Y:${Math.round(smMg.quantile_250d_pct)}%)</span>`
    : '';
  const ftd = tm.ftd_tracker || {};
  const ftdCls = ftd.summary_state === 'FTD_FAILED' ? 'is-danger' : (ftd.summary_state === 'FTD_CANDIDATE' || ftd.summary_state === 'CORRECTION' ? 'is-warn' : '');
  const ftdDetail = Array.isArray(ftd.indices)
    ? ftd.indices.map(x => `${x.name}:${x.state_label}`).join(' | ') + (ftd.summary_hint ? ' —— ' + ftd.summary_hint : '')
    : (ftd.summary_hint || '欧奈尔四指数跟进日(FTD)影子状态机');
  const ftdChipHtml = ftd.ok
    ? `<span class="cmd-chip ${ftdCls}" title="${esc(ftdDetail)}" onclick="openChartDrawer('399106','深证综指','399106.SZ',null)">${esc(ftd.summary_label)}</span>`
    : '';
  const turk = tm.turkey_diffusion || {};
  const turkChipHtml = turk.ok
    ? `<span class="cmd-chip ${turk.warning ? 'is-danger' : ''}" title="弱势股投机扩散(冻结昨日分组)：低RPS小盘中位 ${turk.low_rps_small_med_pct}% vs 高RPS主线龙头 ${turk.high_rps_leader_med_pct}%（仅在上涨后段+金丝雀破位+扩散三重共振时红警）">${esc(turk.label)}</span>`
    : '';
  const primaryChipList = [
    `<span class="cmd-chip" onclick="openStockSub('attack')">陶氏周RSI：${esc(reg.tao_mid_signal || '观察')} (${reg.tao_w_rsi1 != null ? Number(reg.tao_w_rsi1).toFixed(1) : '—'})</span>`,
    ftdChipHtml,
    distDays != null ? `<span class="cmd-chip ${distChipCls}" title="欧奈尔25日派发日计数器（永久5%洗清状态机；深证综指 ${distDays} 个 / 沪深300 ${distHs300 ?? '—'} 个；≥5个联动压降仓位上限）">派发日(25d)：${distDays}/5</span>` : '',
    canary.leader_count ? `<span class="cmd-chip ${canaryCls}" onclick="openStockSub('attack')" title="冻结昨日(${canary.frozen_ref_date || ''})全市场 ${canary.leader_count} 只 RPS120≥90 领头羊池中当日放量破位 ${canary.crack_count || 0} 只 (${canary.crack_pct || 0}%)">${esc(canary.label || ((canary.warning ? '🚨 金丝雀背离' : '🐤 金丝雀正常') + ` (${canary.crack_pct ?? 0}%)`))}</span>` : ''
  ].filter(Boolean);

  const extraChipList = [
    sentinelChips,
    turkChipHtml,
    mgChipHtml,
    nt.ok ? `<span class="cmd-chip" onclick="openFundSub('nt')">宽基脉冲 ${Number(nt.pulse_amt_yi || 0).toFixed(0)}亿</span>` : '',
    zs.broad_1d_yi != null ? `<span class="cmd-chip" onclick="openFundSub('zsetf')">宽基1日 ${Number(zs.broad_1d_yi) >= 0 ? '+' : ''}${Number(zs.broad_1d_yi).toFixed(1)}亿</span>` : '',
    `<span class="cmd-chip" onclick="openStockSub('attack')">柳叶刀：${esc(reg.scalpel_state || '—')}</span>`
  ].filter(Boolean);

  const checksHtml = (tm.checks || []).map(c => {
    const shortLbl = String(c.label || '')
      .replace('站上', '')
      .replace('周线RSI(6)翻多≥50', '周RSI≥50')
      .replace(/^\d+\s*\/\s*50日线$/, '颈线/MA50');
    const shortTgt = String(c.target || '')
      .replace(/\s*·\s*约/, '/')
      .replace(/\s*\/\s*/g, '/')
      .replace('点', '');
    return `<div class="cmd-chk ${c.passed ? 'pass' : ''} ${c.is_key ? 'is-key' : ''}">`
      + `<span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${c.passed ? '✓' : '·'} ${esc(shortLbl)}</span>`
      + `<span class="mono" style="opacity:0.85;white-space:nowrap;flex-shrink:0;">${esc(shortTgt)}</span>`
      + `</div>`;
  }).join('');

  const noteText = d.guidance || tm.action_hint || '';
  const moreFoldHtml = (extraChipList.length || noteText)
    ? `<details class="cmd-more-fold" ${STATE.ovHeroExpanded ? 'open' : ''} ontoggle="STATE.ovHeroExpanded=this.open">`
      + `<summary>📋 查看完整大盘信号与操作指引 ▾</summary>`
      + (extraChipList.length ? `<div class="cmd-chips" style="margin-top:8px;">${extraChipList.join('')}</div>` : '')
      + (noteText ? `<div class="cmd-note" style="margin-top:8px;">${esc(noteText)}</div>` : '')
      + `</details>`
    : '';

  el.innerHTML = `<div class="cmd-hero ${isBull ? 'is-bull' : ''}">`
    + `<div class="cmd-top">`
    + `<div style="min-width:0;flex:1;">`
    + `<div class="cmd-eyebrow"><span class="pulse-dot"></span>今日大盘指挥中枢 · 达标 ${tm.passed_count ?? 0}/${tm.total_checks ?? 4}</div>`
    + `<div class="cmd-regime-row">`
    + `<span class="cmd-regime-big">${esc(reg.label || '观察')}</span>`
    + `<span class="cmd-cap-pill">进攻总仓上限 ≤ ${capPct}%</span>`
    + `</div></div>`
    + `<div class="cmd-score-box clickable-title" title="点击查看深证综指分时与60日K线" onclick="openChartDrawer('399106','深证综指','399106.SZ',null)">`
    + `<div class="cmd-score-col"><span>深证综指 399106</span><b style="color:${Number(tm.pct_chg || 0) >= 0 ? '#fda4af' : '#6ee7b7'};">${Number(tm.close).toFixed(2)}</b><span class="mono" style="color:${Number(tm.pct_chg || 0) >= 0 ? '#fda4af' : '#6ee7b7'};font-weight:700;">${fPct(tm.pct_chg)}</span></div>`
    + `<div class="cmd-score-div"></div>`
    + `<div class="cmd-score-col" style="text-align:right;"><span>动态中期颈线</span><b>${kl}</b><span class="mono" style="font-weight:700;">${distTxt}</span></div>`
    + `</div></div>`
    + `<div>`
    + `<div class="cmd-track">`
    + `<div class="cmd-fill" style="width:${closePos}%"></div>`
    + `<div class="mid-pin key-pin" style="left:${keyPos}%;background:#fb7185;" title="动态颈线 ${kl}"></div>`
    + `<div class="mid-dot-now" style="left:${closePos}%;border-color:#0b1220;" title="当前 ${tm.close}"></div>`
    + `</div>`
    + `<div class="mid-gauge-lbls" style="color:#94a3b8;margin-top:6px;">`
    + `<span>MA20 ${tm.ma20 ?? '—'}</span><span>10周线 ${tm.w_ma10 ?? '—'}</span><span style="color:#fda4af;font-weight:700;">★ ${kl} / MA50(${tm.ma50 ?? '—'})</span><span>周RSI50 ~${tm.rsi_flip_pt ?? '—'}</span>`
    + `</div></div>`
    + `<div class="cmd-checks">${checksHtml}</div>`
    + `<div class="cmd-chips">${primaryChipList.join('')}</div>`
    + moreFoldHtml
    + `</div>`;
}

function renderOverviewRightDeck() {
  const el = $('overviewRightDeck');
  if (!el) return;
  const tj = STATE.data && STATE.data.tianjie_defensive;
  const s4 = (tj && tj.s4_allocation) || {};
  const ps = (tj && tj.portfolio_stats) || {};
  const eq = Number(s4.target_equity_pct || 45), bd = Number(s4.target_bond_pct || 55);

  const defBoxHtml = (tj && tj.ok)
    ? `<div class="deck-box def-box">`
      + `<div class="card-hd" style="margin-bottom:6px;">`
      + `<div><div class="eyebrow">DEFENSIVE CORE · S4 股债水位</div><div class="card-title" style="margin-top:2px;">防守底仓 · 权益 ${eq}% / 债券 ${bd}%</div></div>`
      + `<button class="deck-cta teal" onclick="openStockSub('defense')">Top 16 底仓 ›</button>`
      + `</div>`
      + `<div class="s4-alloc-bar" style="margin:6px 0;"><div class="s4-eq" style="width:${eq}%"></div><div class="s4-bd" style="width:${bd}%"></div></div>`
      + `<div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;font-size:0.8125rem;color:var(--sub);">`
      + `<span>沪深300 PE <b class="mono" style="color:var(--text);">${s4.csi300_pe ?? '—'}x</b> (${s4.pe_quantile_10y_pct ?? '—'}%分位)</span>`
      + `<span>Top16 预期息 <b class="mono up">${ps.weighted_exp_div_pct ?? '—'}%</b> · PE ${ps.weighted_pe ?? '—'}x</span>`
      + `</div>`
      + `<div class="sub" style="font-size:0.78125rem;margin-top:6px;">${s4.in_peak_cooldown ? '冻结保护期 · ' : ''}${esc(s4.unlock_hint || '')}</div>`
      + `</div>`
    : '';

  const b = STATE.briefs || {};
  const priv = getActivePrivateBundle();
  const isLocked = isPrivateLocked();
  const p = priv.portfolio;
  const rtCnt = (priv.redteam && (priv.redteam.count || (priv.redteam.items && priv.redteam.items.length))) || 20;
  let portBoxHtml = '';
  if (!isLocked && p && p.holdings && p.holdings.length) {
    let liveMvSum = 0, liveDayPnl = 0, hasLive = false, breachedN = 0;
    const avail = Number(p.available_funds || 0);
    p.holdings.forEach(h => {
      const lq = STATE.liveQuotes && STATE.liveQuotes[h.code];
      const px = lq ? lq.price : Number(h.close || 0);
      const qty = Number(h.quantity || 0);
      const effStop = h.effective_stop != null ? Number(h.effective_stop) : (h.hard_stop != null ? Number(h.hard_stop) : null);
      if ((effStop != null && px > 0) ? (px <= effStop) : !!h.stop_breached) breachedN++;
      if (lq && qty > 0) {
        liveMvSum += px * qty;
        if (lq.preClose > 0) liveDayPnl += (px - lq.preClose) * qty;
        hasLive = true;
      } else {
        liveMvSum += Number(h.market_value || (px * qty) || 0);
      }
    });
    const totA = hasLive ? (avail + liveMvSum) : Number(p.total_asset || 0);
    const pos = (hasLive && totA > 0) ? (liveMvSum / totA * 100) : Number(p.position_ratio_pct || 0);
    const eff = p.effective_position_pct != null ? Number(p.effective_position_pct) : pos;
    const cap = Number(p.env_cap_pct || 40);
    const isDanger = pos > cap + 5 || breachedN > 0;
    const dayPnlSpan = hasLive
      ? ` · 当日估算 <b class="mono ${pCls(liveDayPnl)}">${liveDayPnl >= 0 ? '+' : ''}${Math.round(liveDayPnl)}元</b>`
      : '';
    portBoxHtml = `<div class="deck-box ${isDanger ? 'port-alert-box' : ''}">`
      + `<div class="card-hd" style="margin-bottom:6px;">`
      + `<div><div class="eyebrow">LIVE PORTFOLIO · 实盘五维风控</div><div class="card-title" style="margin-top:2px;">名义 ${pos.toFixed(1)}% · 有效仓 <span class="${eff < 50 ? 'warn' : 'brand'}" style="color:${eff < 50 ? 'var(--warn)' : 'var(--brand)'};">${eff.toFixed(1)}%</span></div></div>`
      + `<button class="deck-cta ${isDanger ? 'danger' : ''}" onclick="switchTab('portfolio')">实盘持仓 ›</button>`
      + `</div>`
      + `<div class="port-bar-track" style="margin:6px 0 8px;">`
      + `<div class="port-bar-fill ${pos > cap ? 'over' : ''}" style="width:${Math.min(100, Math.max(2, pos))}%"></div>`
      + `<div class="port-bar-eff" style="width:${Math.min(100, Math.max(1, eff))}%"></div>`
      + `<div class="port-cap-mark" style="left:${Math.min(98, Math.max(2, cap))}%"></div>`
      + `</div>`
      + `<div style="font-size:0.8125rem;line-height:1.45;">`
      + (breachedN > 0 ? `<b class="up">${breachedN} 只持仓已破生效止损</b>` : `止损风控正常`)
      + `${dayPnlSpan} · 在险 <b class="mono">¥${Math.round(p.total_risk_at_stop_yuan || 0)}</b> · <b>${rtCnt}只</b>红队底稿`
      + `</div></div>`;
  } else {
    portBoxHtml = `<div class="deck-box">`
      + `<div class="card-hd" style="margin-bottom:6px;">`
      + `<div><div class="eyebrow">ENCRYPTED COCKPIT · AES-256-GCM</div><div class="card-title" style="margin-top:2px;">实盘五维驾驶舱 & 20股红队底稿</div></div>`
      + `<button class="deck-cta" onclick="switchTab('portfolio')">解锁查看 ›</button>`
      + `</div>`
      + `<div class="sub" style="font-size:0.8125rem;line-height:1.5;">包含个人持仓有效纯度、SafeZone 动态止损、6年账本五条铁血军规及 20 股多智能体红队多空对撞抽屉（端到端本地解密）。</div>`
      + `</div>`;
  }

  el.innerHTML = defBoxHtml + portBoxHtml;
}

/* ================= V2 五路实证徽章与红队抽屉工具 ================= */
function _tangBadge(r) {
  const st = r && r.tang_status;
  if (!st || st === 'UNKNOWN') return '';
  const flg = (r.tang_flags && r.tang_flags.length) ? `(${r.tang_flags[0]})` : '';
  if (st === 'GREEN') return `<span class="badge b-green" title="唐朝财报排雷绿灯净白${r.tang_score ? ' · 安全分' + r.tang_score : ''}">🟢唐朝净白</span>`;
  if (st === 'YELLOW') return `<span class="badge b-warn" title="唐朝排雷黄牌监控：${esc((r.tang_flags || []).join(' / '))}">🟡黄灯${esc(flg)}</span>`;
  if (st === 'RED') return `<span class="badge b-red-solid" title="唐朝排雷红牌一票否决：${esc((r.tang_flags || []).join(' / '))}">🔴唐朝红牌${esc(flg)}</span>`;
  return '';
}

function _f5dBadge(r) {
  if (!r || !r.f5d_tier) return '';
  if (r.f5d_tier === 'tier_c') return `<span class="badge b-purple" title="通过陶博士全样本2024-2026纯样本外夏普1.26精锐五维过滤">🏆精锐5维</span>`;
  if (r.f5d_tier === 'tier_b') return `<span class="badge b-green" title="通过标准五维真领头羊硬过滤(剔除92.9%假突破)">✅标准5维</span>`;
  if (r.f5d_tier === 'veto') return `<span class="badge b-up" title="触发五维硬排雷红线">⛔五维拦截</span>`;
  return '';
}

const IRON_PROFILES = {
  relaxed: { key: 'relaxed', label: '放宽标准 2.5%/25%', riskPct: 0.025, capPct: 0.25 },
  active: { key: 'active', label: '主线积极 3.0%/30%', riskPct: 0.030, capPct: 0.30 },
  conservative: { key: 'conservative', label: '保守 1.8%/18%', riskPct: 0.018, capPct: 0.18 }
};

function _getIronProfile() {
  const saved = STATE.ironProfile || (typeof localStorage !== 'undefined' && localStorage.getItem('radar_iron_profile_v1')) || 'relaxed';
  return IRON_PROFILES[saved] || IRON_PROFILES.relaxed;
}

function setIronProfile(key) {
  if (!IRON_PROFILES[key]) return;
  STATE.ironProfile = key;
  try { localStorage.setItem('radar_iron_profile_v1', key); } catch (_) {}
  renderBoshi();
}

function _calcIronSharesLive(px, refStop, stopDistPct, code6) {
  const price = Number(px || 0);
  const prof = _getIronProfile();
  const priv = typeof getActivePrivateBundle === 'function' ? getActivePrivateBundle() : {};
  const unlocked = typeof isPrivateLocked === 'function' ? !isPrivateLocked() : false;
  const realEq = unlocked && priv.portfolio && Number(priv.portfolio.total_asset) > 10000 ? Number(priv.portfolio.total_asset) : null;
  const eq = realEq || 150000;
  if (!(price > 0)) return { shares: 0, weightPct: 0, riskYuan: 0, stressYuan: 0, rejectReason: '无有效现价', isReal: !!realEq, equity: eq, prof };
  // P0 修复：使用真实结构止损距离，严禁截断到 8.5% 低估风险，且不足 1 手时返回 0 股（绝不强行超风险买 1 手！）
  let realSd = (refStop != null && Number(refStop) > 0 && price > Number(refStop))
    ? ((price - Number(refStop)) / price)
    : (Number(stopDistPct || 6.5) / 100);
  realSd = Math.max(0.025, realSd);
  const c6s = String(code6 || '');
  const is20cm = c6s.startsWith('30') || c6s.startsWith('68') || c6s.startsWith('8') || c6s.startsWith('92');
  const stressSd = realSd + (is20cm ? 0.025 : 0.015);
  if (realSd > 0.105) {
    return { shares: 0, weightPct: 0, riskYuan: 0, stressYuan: 0, rejectReason: `止损过宽(${(realSd * 100).toFixed(1)}%>10.5%)`, isReal: !!realEq, equity: eq, prof };
  }
  const maxByRisk = (eq * prof.riskPct) / realSd;
  const maxVal = Math.min(maxByRisk, eq * prof.capPct);
  const lots = Math.floor(maxVal / (price * 100));
  if (lots < 1) {
    return { shares: 0, weightPct: 0, riskYuan: 0, stressYuan: 0, rejectReason: '1手超风险预算', isReal: !!realEq, equity: eq, prof };
  }
  const shares = lots * 100;
  const posVal = shares * price;
  return {
    shares,
    weightPct: +(posVal / eq * 100).toFixed(1),
    riskYuan: Math.round(posVal * realSd),
    stressYuan: Math.round(posVal * stressSd),
    rejectReason: '',
    isReal: !!realEq,
    equity: eq,
    prof
  };
}

function setDualTrack(track) {
  STATE.dualTrack = (track === 'track_a' || track === 'track_b' || track === 'dual_ab') ? track : 'all';
  STATE.dualShowAll = false;
  if ($('dualTrackSeg')) {
    $('dualTrackSeg').querySelectorAll('[data-dtrack]').forEach(b => b.classList.toggle('active', b.dataset.dtrack === STATE.dualTrack));
  }
  renderBoshi();
}

function _apgarBadge(r) {
  if (!r || r.apgar_score == null) return '';
  const s = Number(r.apgar_score);
  const pts = Array.isArray(r.apgar_parts) ? r.apgar_parts : [];
  const tip = pts.length === 5
    ? `埃尔德10分制阿氏评分：大盘${pts[0]}+板块${pts[1]}+排雷${pts[2]}+结构${pts[3]}+盈亏比${pts[4]} = ${s}/10（≥7分放行）`
    : `埃尔德阿氏评分 ${s}/10（≥7分放行）`;
  const cls = s >= 8 ? 'hi' : (s >= 7 ? 'ok' : 'low');
  return `<span class="apgar-badge ${cls}" title="${esc(tip)}">🩺${s}/10</span>`;
}

function _vcpVduBadges(r) {
  if (!r) return '';
  let out = '';
  if (r.vcp_tag) out += `<span class="badge b-brand" title="米勒维尼 VCP 波动逐级收缩基底">📐${esc(r.vcp_tag)}</span>`;
  if (r.vdu_dryup) out += `<span class="badge b-teal" style="background:var(--teal-bg);color:var(--teal);" title="莫拉雷斯巫毒日 VDU：买点前成交量萎缩至50日均量 -45% 以下(供给枯竭)">🔇VDU${r.vdu_shrink_pct != null ? r.vdu_shrink_pct + '%' : '地量'}</span>`;
  return out;
}

function _impulseDot(e) {
  if (!e || !e.impulse) return '';
  const imp = String(e.impulse).toUpperCase();
  const cls = imp === 'GREEN' ? 'imp-green' : (imp === 'RED' ? 'imp-red' : 'imp-blue');
  const tip = imp === 'GREEN'
    ? '埃尔德动力系统【绿灯】：EMA13与MACD柱双升，多头主升持有'
    : (imp === 'RED'
      ? '埃尔德动力系统【红灯】：EMA13与MACD柱双降，惯性下跌严禁接刀'
      : `埃尔德动力系统【蓝灯】：下跌动能衰竭解禁${e.triple_screen_buy ? ' · 命中三重滤网价值区最佳低吸点！' : ''}`);
  return `<span class="imp-dot ${cls}" title="${esc(tip)}"></span>`;
}

function _f5dStrip(r) {
  if (!r || (r.pe_ttm == null && r.pe_seasonal == null && r.ocf_np == null && r.fund_pct == null)) return '';
  const tierTxt = r.f5d_tier === 'tier_c' ? '精锐C' : (r.f5d_tier === 'tier_b' ? '标准B' : (r.f5d_tier === 'veto' ? '拦截' : '观察'));
  const tierCls = r.f5d_tier === 'tier_c' || r.f5d_tier === 'tier_b' ? 'ok' : (r.f5d_tier === 'veto' ? 'bad' : '');
  const c33Txt = r.code33_true ? '🏆真33' : (r.code33_3q_improve ? '📈连3季' : (r.code33 != null ? `${r.code33}/3` : '—'));
  const c33Cls = (r.code33_true || r.code33_3q_improve || r.code33 >= 2) ? 'ok' : '';
  const ocfCls = r.ocf_np != null ? (r.ocf_np >= 1.0 ? 'ok' : (r.ocf_np < 0.2 ? 'bad' : '')) : '';
  // 修复欧奈尔高PE偏见：单季扣非高增(>=50%)时不再对 PE>85 无差别标红！并展示季调 PE / ROE
  const hiGrowthExempt = r.sq_dedt_yoy != null && Number(r.sq_dedt_yoy) >= 50;
  const peCls = r.pe_ttm != null
    ? ((r.pe_ttm >= 20 && r.pe_ttm <= 65) ? 'ok' : ((r.pe_ttm <= 0 || (r.pe_ttm > 85 && !hiGrowthExempt)) ? 'bad' : ''))
    : (r.pe_seasonal != null && r.pe_seasonal <= 15 && !r.seasonal_trap ? 'ok' : 'warn');
  const peVal = r.pe_ttm != null
    ? Number(r.pe_ttm).toFixed(1)
    : (r.pe_seasonal != null ? `季${Number(r.pe_seasonal).toFixed(0)}x` : '亏/空');
  const fCls = r.fund_crowded ? 'bad' : (r.fund_pct != null && r.fund_pct >= 3 && r.fund_pct <= 10 ? 'ok' : (r.fund_pct === 0 ? 'warn' : ''));
  const dfTxt = r.delta_fund_cnt != null && r.delta_fund_cnt !== 0 ? `(${r.delta_fund_cnt > 0 ? '+' : ''}${r.delta_fund_cnt})` : '';
  const roeCell = r.roe_ttm != null
    ? `<div class="f5d-cell ${r.roe_ttm >= 17 ? 'ok' : ''}"><span>ROE</span><b>${Number(r.roe_ttm).toFixed(1)}%</b></div>`
    : `<div class="f5d-cell ${ocfCls}"><span>净现比</span><b>${r.ocf_np != null ? Number(r.ocf_np).toFixed(2) : '—'}</b></div>`;
  return `<div class="f5d-table">`
    + `<div class="f5d-cell ${tierCls}"><span>五维评级</span><b>${tierTxt}</b></div>`
    + `<div class="f5d-cell ${c33Cls}"><span>${r.code33_true ? '真Code33' : '盈利加速'}</span><b>${c33Txt}</b></div>`
    + roeCell
    + `<div class="f5d-cell ${peCls}"><span>${r.pe_ttm != null ? 'PE(TTM)' : '季调PE'}</span><b>${peVal}</b></div>`
    + `<div class="f5d-cell ${fCls}"><span>${r.fund_crowded ? '抱团警戒' : '公募' + dfTxt}</span><b>${r.fund_pct != null ? Number(r.fund_pct).toFixed(1) + '%' : '—'}</b></div>`
    + `</div>`;
}

function _chipAndExtraTags(r) {
  if (!r) return '';
  const pills = [];
  if (r.trend_stage_label) {
    const sCls = r.trend_stage === 'S2A' ? 'ok' : ((r.trend_stage === 'S4' || r.trend_stage === 'S2C' || r.trend_stage === 'S3') ? 'bad' : '');
    pills.push(`<span class="chip-pill ${sCls}">${esc(r.trend_stage_label)}</span>`);
  }
  if (r.reset_signal) pills.push(`<span class="chip-pill ok">${esc(r.reset_signal)}</span>`);
  if (r.rs_nh_before_price) pills.push(`<span class="chip-pill ok">⚡RS线先创新高</span>`);
  if (r.is_sub_year_ipo) pills.push(`<span class="chip-pill warn">🆕次新N池</span>`);
  if (r.inv_ar_double_warn) pills.push(`<span class="chip-pill bad">🚨存货&应收双超营收</span>`);
  if (r.seasonal_trap) pills.push(`<span class="chip-pill warn" title="直接单季×4看PE偏低，但按历史5年同季占比校正后回到高位">⚠️季节假低PE</span>`);
  (r.chip_tags || []).forEach(t => {
    const cls = t.includes('⛔') ? 'bad' : (t.includes('⚠️') ? 'warn' : 'ok');
    pills.push(`<span class="chip-pill ${cls}">${esc(t)}</span>`);
  });
  return pills.length ? `<div class="chip-tag-row">${pills.join('')}</div>` : '';
}

function _rtBtn(code6) {
  const rt = STATE.redteamMap && STATE.redteamMap[code6];
  if (!rt) return '';
  return `<button class="rt-btn" onclick="event.stopPropagation();openRedteamDrawer('${esc(code6)}')">🛡️红队${rt.total_score}分›</button>`;
}

async function openRedteamDrawer(code6) {
  const bd = $('rtBackdrop'), dr = $('rtDrawer');
  if (!bd || !dr) return;
  if (isPrivateLocked()) {
    toast('请先在「实盘持仓」页解锁口令后查看私密红队底稿');
    return;
  }
  let rt = STATE.redteamMap && STATE.redteamMap[code6];
  if (!rt && typeof ensureRedteam200Vault === 'function') {
    await ensureRedteam200Vault();
    rt = STATE.redteamMap && STATE.redteamMap[code6];
  }
  if (!rt) {
    toast('该标的未在 202 只活跃红队尽调池中');
    return;
  }
  const bodyInner = (typeof _buildRedteamDetailBodyHtml === 'function')
    ? _buildRedteamDetailBodyHtml(rt)
    : `<div class="rt-sec">${esc(rt.holding_action || '')}</div>`;
  dr.classList.toggle('is-wide', !!STATE.drawerWide);
  dr.innerHTML = `<div class="rt-hd">`
    + `<div><div style="font-size:1.0625rem;font-weight:800;">${esc(rt.name)} <span class="mono sub" style="font-size:0.875rem;">${esc(rt.ts_code)}</span></div></div>`
    + `<div style="display:flex;align-items:center;gap:6px;flex-shrink:0;flex-wrap:wrap;">`
    + buildInlineReaderFontCtrlHtml()
    + `<button class="mini-action-btn js-rt-wide-btn" type="button" onclick="toggleDrawerWide()" title="切换抽屉宽度">${STATE.drawerWide ? '⇥ 适中' : '⇔ 宽屏'}</button>`
    + `<button class="rt-close" onclick="closeRedteamDrawer()" title="关闭 (Esc)">✕</button>`
    + `</div>`
    + `</div>`
    + `<div class="drawer-reader-body">${bodyInner}</div>`
    + `<div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;flex-wrap:wrap;gap:6px;">`
    + `<span class="sub" style="font-size:0.78125rem;">🔒 AES-256-GCM 端到端加密 · 202股四智能体红队库</span>`
    + `<button class="mini-action-btn" onclick="closeRedteamDrawer();openChartDrawer('${_jsArg(rt.code6)}','${_jsArg(rt.name)}','${_jsArg(rt.ts_code)}',null,false,'cpa')">🧾 看CPA穿透 ›</button>`
    + `${qLinks(rt.code6, '', rt.name)}`
    + `</div>`;
  bd.classList.remove('hidden');
  dr.classList.remove('hidden');
}

function closeRedteamDrawer() {
  if ($('rtBackdrop')) $('rtBackdrop').classList.add('hidden');
  if ($('rtDrawer')) $('rtDrawer').classList.add('hidden');
}

function renderBreadthCard() {
  const el = $('breadthCard');
  if (!el) return;
  const br = STATE.data && STATE.data.breadth;
  if (!br || br.pct_above_ma50 == null) {
    el.innerHTML = '<div class="empty">暂无广度数据</div>';
    return;
  }
  const pct50 = Math.max(0, Math.min(100, Number(br.pct_above_ma50 || 0)));
  const nhnl = Number(br.nh_nl_250 || 0);
  const w5 = Number(br.nh_nl_250_w5 || 0);
  const nhnl50 = Number(br.nh_nl_50 || 0);
  const badgeHtml = br.nh_nl_bear_div
    ? `<span class="badge b-red-solid">顶背离警钟</span>`
    : (pct50 <= 28 ? `<span class="badge b-green">近25%冰点底</span>` : (pct50 >= 75 ? `<span class="badge b-up">过热贪婪区</span>` : `<span class="badge b-brand">${esc(br.breadth_state || '中性')}</span>`));

  // 180度半圆弧形 SVG 广度仪表盘（圆心 110,104，半径 80；用弧边外发光指示点+短外刻度，中心文字100%无遮挡！）
  const rad = Math.PI * (1 - pct50 / 100);
  const dx = (110 + 80 * Math.cos(rad)).toFixed(1);
  const dy = (104 - 80 * Math.sin(rad)).toFixed(1);
  const tx1 = (110 + 66 * Math.cos(rad)).toFixed(1);
  const ty1 = (104 - 66 * Math.sin(rad)).toFixed(1);
  const tx2 = (110 + 73 * Math.cos(rad)).toFixed(1);
  const ty2 = (104 - 73 * Math.sin(rad)).toFixed(1);
  const arcCol = pct50 <= 25 ? 'var(--down)' : (pct50 >= 75 ? 'var(--up)' : 'var(--brand)');
  const largeArc = pct50 > 50 ? 1 : 0;
  const activeArc = pct50 > 0.5
    ? `<path d="M 30 104 A 80 80 0 ${largeArc} 1 ${dx} ${dy}" fill="none" stroke="${arcCol}" stroke-width="11" stroke-linecap="round" opacity="0.88"/>`
    : '';

  const gaugeSvg = `<svg viewBox="0 0 220 124" style="width:100%;max-width:242px;height:auto;display:block;margin:2px auto;">`
    + `<path d="M 30 104 A 80 80 0 0 1 53.4 47.4" fill="none" stroke="var(--down)" stroke-width="11" stroke-linecap="round" opacity="0.22"/>`
    + `<path d="M 56 45 A 80 80 0 0 1 164 45" fill="none" stroke="var(--brand)" stroke-width="11" opacity="0.16"/>`
    + `<path d="M 166.6 47.4 A 80 80 0 0 1 190 104" fill="none" stroke="var(--up)" stroke-width="11" stroke-linecap="round" opacity="0.22"/>`
    + activeArc
    + `<line x1="${tx1}" y1="${ty1}" x2="${tx2}" y2="${ty2}" stroke="${arcCol}" stroke-width="2.5" stroke-linecap="round"/>`
    + `<circle cx="${dx}" cy="${dy}" r="6.5" fill="var(--surface)" stroke="${arcCol}" stroke-width="3.5"/>`
    + `<text x="110" y="83" text-anchor="middle" font-size="25" font-weight="800" font-family="var(--mono)" fill="var(--text)">${pct50.toFixed(1)}%</text>`
    + `<text x="110" y="100" text-anchor="middle" font-size="10.2" font-weight="600" fill="var(--sub)">MA50 上方个股占比</text>`
    + `<text x="24" y="119" text-anchor="middle" font-size="9.5" fill="var(--down)" font-family="var(--mono)">0%</text>`
    + `<text x="46" y="39" text-anchor="end" font-size="9.5" fill="var(--down)" font-family="var(--mono)">25%</text>`
    + `<text x="174" y="39" text-anchor="start" font-size="9.5" fill="var(--up)" font-family="var(--mono)">75%</text>`
    + `<text x="196" y="119" text-anchor="middle" font-size="9.5" fill="var(--up)" font-family="var(--mono)">100%</text>`
    + `</svg>`;

  const lb = STATE.liveBreadth;
  let adHtml = '';
  if (lb && lb.total > 0 && !STATE.isArchiveView) {
    const upW = Math.max(1, (lb.up / lb.total * 100)).toFixed(1);
    const flW = Math.max(0.5, (lb.flat / lb.total * 100)).toFixed(1);
    const dnW = Math.max(1, (lb.down / lb.total * 100)).toFixed(1);
    const ztPart = (lb.zt != null || lb.dt != null)
      ? `<span>涨停 <b class="up">${lb.zt ?? '—'}</b> · 炸 ${lb.zb ?? '—'} · 跌停 <b class="down">${lb.dt ?? '—'}</b></span>`
      : `<span>沪深共 ${lb.total} 股</span>`;
    adHtml = `<div class="ad-bar-wrap">`
      + `<div class="ad-hd"><span class="sub">⚡盘中涨跌家数分布 (${esc(lb.updatedAt)})</span><b class="mono ${lb.redRatePct >= 50 ? 'up' : 'down'}">红盘率 ${lb.redRatePct}%</b></div>`
      + `<div class="ad-track"><div class="ad-up" style="width:${upW}%"></div><div class="ad-flat" style="width:${flW}%"></div><div class="ad-down" style="width:${dnW}%"></div></div>`
      + `<div class="ad-nums"><span><b class="up">涨 ${lb.up}</b> · 平 ${lb.flat} · <b class="down">跌 ${lb.down}</b></span>${ztPart}</div>`
      + `</div>`;
  }

  const helixStage = br.helix_stage || '常态运行';
  const helixStrong = !!(br.nh_nl_double_helix || br.nh_nl_weekly_bull_div || br.nh_nl_bull_div);
  const helixHtml = `<div class="helix-strip" title="埃尔德《卖出的艺术》2008大底绝杀：检测周线 NH-NL 底背离 + 日线 NH-NL 二次上穿零轴双螺旋买点">`
    + `<span class="sub">🧬 埃尔德大底雷达</span>`
    + `<b style="color:${br.nh_nl_double_helix ? '#059669' : (helixStrong ? 'var(--brand)' : 'var(--sub)')};">${esc(helixStage)}${br.nh_nl_weekly_bull_div && !helixStage.includes('背离') ? ' · 周底背离' : ''}</b>`
    + `</div>`;

  const b90 = STATE.data && STATE.data.elder_market && STATE.data.elder_market.breadth_90d;
  let troopHtml = '';
  if (b90 && b90.ok && b90.troop_label) {
    const tCol = b90.troop_state === 'GENERALS_ISOLATED' ? 'var(--up)'
      : (b90.troop_state === 'SOLDIERS_LEAD' || b90.troop_state === 'BULL_RESONANCE' ? '#059669' : 'var(--text)');
    troopHtml = `<div class="helix-strip" style="cursor:pointer;margin-top:5px;" onclick="setOvCycleView('elder90');try{$('cycle30Card').scrollIntoView({behavior:'smooth',block:'nearest'})}catch(_){}" title="军官(沪深300近20日 ${fPct(b90.hs300_ret20_pct)}) vs 士兵(全A等权近20日 ${fPct(b90.eqw_ret20_pct)} · 差值 ${b90.spread_20d_pct >= 0 ? '+' : ''}${b90.spread_20d_pct}%) · 点击查看下方90日曲线">`
      + `<span class="sub">🎖️ 军官 vs 士兵(20d)</span>`
      + `<b style="color:${tCol};">${esc(b90.troop_label.replace(/^[^\s]+\s*/, ''))} (${b90.spread_20d_pct >= 0 ? '+' : ''}${b90.spread_20d_pct}%)</b>`
      + `</div>`;
  }

  const eb10s = STATE.data && STATE.data.market_cycle && STATE.data.market_cycle.elder_breadth_10y && STATE.data.market_cycle.elder_breadth_10y.summary;
  const p50Pct10Tag = (eb10s && eb10s.p50_pct_10y != null) ? ` · 10年${Math.round(eb10s.p50_pct_10y)}%分位` : '';

  el.innerHTML = `<div class="card-hd" style="margin-bottom:4px;">`
    + `<div class="card-title">埃尔德全市场广度 ${badgeHtml}</div>`
    + `<span class="card-meta" title="样本口径：上市满365自然日非ST活跃A股（与陶博士RPS池一致）">${br.eligible_stocks || '—'} 股${p50Pct10Tag}</span>`
    + `</div>`
    + `<div class="gauge-wrap">${gaugeSvg}`
    + `<div class="gauge-kv">`
    + `<div class="stat-pill"><span>250日 NH-NL (日/5日)</span><b class="mono ${pCls(nhnl)}">${nhnl >= 0 ? '+' : ''}${nhnl} / ${w5 >= 0 ? '+' : ''}${w5}</b></div>`
    + `<div class="stat-pill"><span>新高/新低 · 50日差</span><b class="mono">${br.nh_250 ?? 0}/${br.nl_250 ?? 0} · ${nhnl50 >= 0 ? '+' : ''}${nhnl50}</b></div>`
    + `</div>${helixHtml}${troopHtml}${adHtml}</div>`;
}


function renderDiffusionQuick() {
  const card = $('diffusionQuickCard'), grid = $('diffusionQuickGrid');
  if (!card || !grid) return;
  const list = (STATE.data && STATE.data.dual_engine && STATE.data.dual_engine.sector_diffusion_top) || [];
  if (!list.length) { card.classList.add('hidden'); return; }
  card.classList.remove('hidden');
  grid.className = 'clean-tbl-host';
  grid.innerHTML = `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>#</th><th>扩散行业 / 状态</th><th>5日梯度斜率</th><th>5日触发家数</th><th>领头羊 → 容量中军</th><th>关联ETF</th></tr></thead><tbody>`
    + list.slice(0, 6).map((it, idx) => {
      const ldCode = String(it.first_leader_code || '').split('.')[0];
      const zjCode = String(it.zhongjun_code || '').split('.')[0];
      const ldHtml = (/^\d{6}$/.test(ldCode) && it.first_leader_name)
        ? `<b class="clickable-title" onclick="event.stopPropagation();openChartDrawer('${_jsArg(ldCode)}','${_jsArg(it.first_leader_name)}','${_jsArg(it.first_leader_code)}',null)">${esc(it.first_leader_name)}</b>`
        : `<b>${esc(it.first_leader_name || '—')}</b>`;
      const zjHtml = (/^\d{6}$/.test(zjCode) && it.zhongjun_name)
        ? `<b class="clickable-title" onclick="event.stopPropagation();openChartDrawer('${_jsArg(zjCode)}','${_jsArg(it.zhongjun_name)}','${_jsArg(it.zhongjun_code)}',null)">${esc(it.zhongjun_name)}</b>`
        : `<b>${esc(it.zhongjun_name || '—')}</b>`;
      return `<tr onclick="openSectorChartDrawer('${_jsArg(it.industry)}')">`
        + `<td class="mono sub">${idx + 1}</td>`
        + `<td><b class="tbl-nm">${esc(it.industry)}</b> ${it.ind_three_red ? '<span class="badge b-up">三线红</span>' : `<span class="sub mono">R50:${Math.round(it.ind_rps50 || 0)}</span>`}</td>`
        + `<td class="mono up"><b>${Number(it.slope_5d) >= 0 ? '+' : ''}${Number(it.slope_5d || 0).toFixed(2)}/日</b></td>`
        + `<td class="mono">${it.unique_5d ?? 0}只</td>`
        + `<td>${ldHtml} <span class="sub">→</span> ${zjHtml} <span class="mono sub">(${it.zhongjun_amt_yi ?? '—'}亿)</span></td>`
        + `<td onclick="event.stopPropagation()">${it.etf_code ? `<button class="chart-btn" onclick="openEtfRadar('etf','all','${esc(it.etf_code)}')">${esc(it.etf_name)} ›</button>` : '<span class="sub">—</span>'}</td>`
        + `</tr>`;
    }).join('')
    + `</tbody></table></div>`;
}

function setOvMacroTab(tab) {
  if (tab === 'liquidity') {
    if ($('ovLiquidityCard')) $('ovLiquidityCard').scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  const valid = ['mainline', 'breadth', 'cycle', 'charteye'];
  STATE.ovMacroTab = valid.includes(tab) ? tab : 'mainline';
  const mp = {
    mainline: 'ovMacroPanelMainline',
    breadth: 'ovMacroPanelBreadth',
    cycle: 'ovMacroPanelCycle',
    charteye: 'ovMacroPanelCharteye'
  };
  Object.entries(mp).forEach(([k, id]) => {
    const el = $(id);
    if (el) el.classList.toggle('hidden', k !== STATE.ovMacroTab);
  });
  if ($('ovMacroStageSeg')) {
    $('ovMacroStageSeg').querySelectorAll('[data-omtab]').forEach(b => {
      b.classList.toggle('active', b.dataset.omtab === STATE.ovMacroTab);
    });
  }
  // 切换面板后刷新当前激活图表以确保 SVG 十字准线尺寸准确
  if (STATE.ovMacroTab === 'mainline') renderDiffusionQuick();
  else if (STATE.ovMacroTab === 'breadth') { renderCycle30(); renderConceptPlates(); }
  else if (STATE.ovMacroTab === 'cycle') renderOverviewMarketCycle();
  else if (STATE.ovMacroTab === 'charteye') renderOverviewChartEyeStrip();
}

function renderOverviewFocusDeck() {
  const el = $('ovFocusDeck');
  if (!el) return;
  const d = STATE.data || {};
  const reg = d.regime || {};
  const br = d.breadth || {};
  const s27 = d.system_2027 || {};
  const th27 = s27.thermometer || {};
  const capPct = reg.env_pos_cap_pct != null ? Math.round(Number(reg.env_pos_cap_pct)) : 40;
  const bullN = reg.bull_count ?? th27.bull_count ?? 0;
  const validN = reg.valid_indices ?? th27.valid_indices ?? 6;

  // Card 1: 大盘温度半圆 SVG 仪表
  const capRatio = Math.max(0.05, Math.min(1, capPct / 100));
  const ang1 = Math.PI * (1 - capRatio);
  const gx1 = (24 + 17 * Math.cos(ang1)).toFixed(1);
  const gy1 = (34 - 17 * Math.sin(ang1)).toFixed(1);
  const col1 = capPct <= 20 ? '#3b82f6' : (capPct >= 65 ? 'var(--up)' : 'var(--warn)');
  const svg1 = `<svg width="46" height="42" viewBox="0 0 48 42">`
    + `<path d="M 7 34 A 17 17 0 0 1 41 34" fill="none" stroke="var(--border-strong)" stroke-width="5" stroke-linecap="round"/>`
    + `<path d="M 7 34 A 17 17 0 0 1 ${gx1} ${gy1}" fill="none" stroke="${col1}" stroke-width="5" stroke-linecap="round"/>`
    + `<circle cx="${gx1}" cy="${gy1}" r="3.2" fill="var(--surface)" stroke="${col1}" stroke-width="2.2"/>`
    + `<text x="24" y="33" text-anchor="middle" font-size="9.5" font-weight="800" font-family="var(--mono)" fill="${col1}">${capPct}%</text>`
    + `</svg>`;

  // Card 2: 广度与情绪温度计 SVG
  const pct50 = Math.max(0, Math.min(100, Number(br.pct_above_ma50 ?? 40)));
  const sn = (d.static_vaults && d.static_vaults.sentiment_now) || {};
  const col2 = pct50 <= 28 ? 'var(--down)' : (pct50 >= 75 ? 'var(--up)' : 'var(--brand)');
  const dotX = (7 + (pct50 / 100) * 34).toFixed(1);
  const svg2 = `<svg width="46" height="42" viewBox="0 0 48 42">`
    + `<defs><linearGradient id="fcGrad2" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#10b981"/><stop offset="50%" stop-color="#3b82f6"/><stop offset="100%" stop-color="#e11d48"/></linearGradient></defs>`
    + `<rect x="7" y="15" width="34" height="7" rx="3.5" fill="url(#fcGrad2)" opacity="0.85"/>`
    + `<circle cx="${dotX}" cy="18.5" r="5" fill="var(--surface)" stroke="${col2}" stroke-width="2.6"/>`
    + `<text x="24" y="34" text-anchor="middle" font-size="9.2" font-weight="800" font-family="var(--mono)" fill="var(--text)">${pct50.toFixed(0)}%站50线</text>`
    + `</svg>`;

  // Card 3: 最强主线与双引擎买点横向条 SVG
  const dualCnt = (d.dual_engine && d.dual_engine.counts) || {};
  const actTotal = dualCnt.actionable_total ?? (d.boshi_candidates || []).length;
  const resCnt = dualCnt.dual_resonance ?? 0;
  const sec3r = ((d.sector_rps_radar && d.sector_rps_radar.summary) || {}).three_red ?? 0;
  const topEtf = ((d.industry_etf_rps && d.industry_etf_rps.rows) || [])[0];
  const barA = Math.min(34, Math.max(6, Math.round(Math.min(1, actTotal / 25) * 34)));
  const barB = Math.min(34, Math.max(6, Math.round(Math.min(1, sec3r / 15) * 34)));
  const svg3 = `<svg width="46" height="42" viewBox="0 0 48 42">`
    + `<rect x="7" y="10" width="34" height="6" rx="3" fill="var(--border)"/>`
    + `<rect x="7" y="10" width="${barA}" height="6" rx="3" fill="var(--up)"/>`
    + `<rect x="7" y="20" width="34" height="6" rx="3" fill="var(--border)"/>`
    + `<rect x="7" y="20" width="${barB}" height="6" rx="3" fill="var(--purple)"/>`
    + `<text x="24" y="36" text-anchor="middle" font-size="8.8" font-weight="800" font-family="var(--mono)" fill="var(--sub)">买点×小黄人</text>`
    + `</svg>`;

  // Card 4: 实盘持仓环形图 (已解锁) 或 S4 股债底仓环形图 (未解锁)
  const locked = typeof isPrivateLocked === 'function' ? isPrivateLocked() : true;
  const priv = typeof getActivePrivateBundle === 'function' ? getActivePrivateBundle() : {};
  const p = priv.portfolio;
  let card4Val = '', card4Sub = '', svg4 = '';
  const circ = 2 * Math.PI * 14;
  if (!locked && p && p.holdings && p.holdings.length) {
    const pos = Math.max(0, Math.min(100, Number(p.position_ratio_pct || 0)));
    const eff = Math.max(0, Math.min(100, Number(p.effective_position_pct ?? pos)));
    let breachedN = 0;
    p.holdings.forEach(h => {
      const lq = STATE.liveQuotes && STATE.liveQuotes[h.code];
      const px = lq ? lq.price : Number(h.close || 0);
      const st = h.effective_stop != null ? Number(h.effective_stop) : (h.hard_stop != null ? Number(h.hard_stop) : null);
      if ((st != null && px > 0) ? (px <= st) : !!h.stop_breached) breachedN++;
    });
    const posLen = (pos / 100 * circ).toFixed(1);
    const effLen = (eff / 100 * circ).toFixed(1);
    const ringCol = breachedN > 0 || pos > capPct + 5 ? 'var(--up)' : '#10b981';
    svg4 = `<svg width="46" height="46" viewBox="0 0 44 44">`
      + `<circle cx="22" cy="22" r="14" fill="none" stroke="var(--border)" stroke-width="5"/>`
      + `<circle cx="22" cy="22" r="14" fill="none" stroke="${ringCol}" stroke-width="5" opacity="0.32" stroke-dasharray="${posLen} ${circ.toFixed(1)}" transform="rotate(-90 22 22)"/>`
      + `<circle cx="22" cy="22" r="14" fill="none" stroke="#10b981" stroke-width="5" stroke-linecap="round" stroke-dasharray="${effLen} ${circ.toFixed(1)}" transform="rotate(-90 22 22)"/>`
      + `<text x="22" y="25" text-anchor="middle" font-size="8.8" font-weight="800" font-family="var(--mono)" fill="var(--text)">${Math.round(pos)}%</text>`
      + `</svg>`;
    card4Val = breachedN > 0 ? `<span class="up">${breachedN}只破止损</span>` : `有效仓 ${eff.toFixed(0)}%`;
    card4Sub = `总仓 ${pos.toFixed(0)}% · 上限 ${capPct}%`;
  } else {
    const tj = d.tianjie_defensive || {};
    const eq = Number((tj.s4_allocation && tj.s4_allocation.target_equity_pct) || 45);
    const eqLen = (eq / 100 * circ).toFixed(1);
    svg4 = `<svg width="46" height="46" viewBox="0 0 44 44">`
      + `<circle cx="22" cy="22" r="14" fill="none" stroke="#10b981" stroke-width="5"/>`
      + `<circle cx="22" cy="22" r="14" fill="none" stroke="var(--brand)" stroke-width="5" stroke-dasharray="${eqLen} ${circ.toFixed(1)}" transform="rotate(-90 22 22)"/>`
      + `<text x="22" y="25" text-anchor="middle" font-size="8.6" font-weight="800" font-family="var(--mono)" fill="var(--text)">${eq}:${100 - eq}</text>`
      + `</svg>`;
    card4Val = `股${eq}% / 债${100 - eq}%`;
    card4Sub = `🔒 点此解锁实盘驾驶舱`;
  }

  el.innerHTML = [
    {
      ico: svg1,
      eyebrow: '① 大盘门禁',
      val: esc(reg.label || '观察中'),
      sub: `${bullN}/${validN} 宽基多头 · 进攻上限 ≤${capPct}%`,
      act: "switchTab('ring2027')"
    },
    {
      ico: svg2,
      eyebrow: '② 情绪与广度',
      val: esc(sn.zone_label || br.breadth_state || '中性水位'),
      sub: `MA50上方 ${pct50.toFixed(1)}% · NH-NL ${(br.nh_nl_250 ?? 0) >= 0 ? '+' : ''}${br.nh_nl_250 ?? 0}`,
      act: "setOvMacroTab('breadth');try{$('ovMacroStageSeg').scrollIntoView({behavior:'smooth',block:'start'})}catch(_){}"
    },
    {
      ico: svg3,
      eyebrow: '③ 主线与选股',
      val: `<span class="${actTotal > 0 ? 'up' : ''}">${actTotal}只买点</span> · 小黄人${sec3r}`,
      sub: topEtf ? `领跑ETF：${esc(topEtf.name)} (${fPct(topEtf.ret20_pct)})` : `双引擎共振 ${resCnt} 只`,
      act: "openStockSub('attack')"
    },
    {
      ico: svg4,
      eyebrow: locked ? '④ 防守与实盘' : '④ 实盘风控',
      val: card4Val,
      sub: card4Sub,
      act: "switchTab('portfolio')"
    }
  ].map(c =>
    `<div class="focus-card" onclick="${c.act}">`
    + `<div class="fc-visual">${c.ico}</div>`
    + `<div class="fc-body">`
    + `<div class="fc-eyebrow"><span>${c.eyebrow}</span><span class="fc-arrow">›</span></div>`
    + `<div class="fc-val">${c.val}</div>`
    + `<div class="fc-sub">${c.sub}</div>`
    + `</div></div>`
  ).join('');
}

function renderOverviewChartEyeStrip() {
  const el = $('ovChartEyeStrip');
  if (!el) return;
  const d = STATE.data || {};
  const reg = d.regime || {};
  const capPct = reg.env_pos_cap_pct != null ? Number(reg.env_pos_cap_pct) : 40;
  const isDef = capPct <= 30 || !(d.tao_mid_monitor && d.tao_mid_monitor.triggered);

  const cards = isDef
    ? [
        { id: 'CE_075_boshi', tag: '失败突破排雷', title: '科创50周线破位与失败突破', sub: '博士之路 · 弱市反抽勿追高', img: './assets/chart_eye/CE_075_boshi.webp?hd=228' },
        { id: 'CE_070_boshi', tag: '买前红灯拦截', title: '自检流程结构未过关案例', sub: '博士之路 · 均线压制期禁出手', img: './assets/chart_eye/CE_070_boshi.webp?hd=228' },
        { id: 'CE_073_boshi', tag: '三重滤网防守', title: '科创50周线背离与三重滤网', sub: '博士之路 · 周空头期耐心收水', img: './assets/chart_eye/CE_073_boshi.webp?hd=228' },
        { id: 'CE_001_stine', tag: '底部反转确认', title: '大底形成与10周均线右侧信号', sub: '杰西·斯泰恩 · 等站稳均线再动', img: './assets/chart_eye/CE_001_stine.webp?hd=228' }
      ]
    : [
        { id: 'CE_074_boshi', tag: '主线均线回踩', title: 'CPO概念主线回踩与中期启动', sub: '博士之路 · 领涨板块缩量买点', img: './assets/chart_eye/CE_074_boshi.webp?hd=228' },
        { id: 'CE_072_boshi', tag: 'VCP波动收缩', title: '有序收敛整理与放量起势脱离', sub: '博士之路 · 低乖离最优形态', img: './assets/chart_eye/CE_072_boshi.webp?hd=228' },
        { id: 'CE_071_boshi', tag: '标准杯柄突破', title: '杯柄基底与右沿最小阻力突破', sub: '博士之路 · 右侧标准建仓点', img: './assets/chart_eye/CE_071_boshi.webp?hd=228' },
        { id: 'CE_015_morales', tag: '口袋支点起势', title: '底部口袋支点放量突破案例', sub: '吉尔·莫拉雷斯 · 10日内试仓锚', img: './assets/chart_eye/CE_015_morales.webp?hd=228' }
      ];

  el.innerHTML = `<div class="card-hd" style="margin-bottom:10px;flex-wrap:wrap;">`
    + `<div class="card-title">🖼️ 今日行情对照 · 大师经典标注 K 线图谱 <span class="badge ${isDef ? 'b-warn' : 'b-up'}">${isDef ? '当前匹配：弱市排雷与底部确认' : '当前匹配：主升回踩与VCP突破'}</span></div>`
    + `<span class="card-meta" style="cursor:pointer;color:var(--brand);font-weight:700;" onclick="if(typeof openChartEyeModal==='function')openChartEyeModal()">浏览全部 228 张超清图鉴（含博士之路75幅付费原图） ›</span>`
    + `</div>`
    + `<div class="ce-strip-grid">`
    + cards.map(c =>
      `<div class="ce-mini-card" onclick="if(typeof openChartEyeCardDirect==='function')openChartEyeCardDirect('${c.id}')">`
      + `<div class="ce-mini-img-wrap">`
      + `<img loading="lazy" src="${c.img}" alt="${esc(c.title)}" />`
      + `<span class="ce-mini-badge">${esc(c.tag)}</span>`
      + `<span class="ce-mini-zoom">🔍 放大图解</span>`
      + `</div>`
      + `<div class="ce-mini-info">`
      + `<div class="ce-mini-title">${esc(c.title)}</div>`
      + `<div class="ce-mini-sub">${esc(c.sub)}</div>`
      + `</div></div>`
    ).join('')
    + `</div>`;
}

function renderOverview() {
  const d = STATE.data, reg = d.regime || {}, th = d.thermometer || {};
  const secRadar = d.sector_rps_radar || {};
  const secSum = secRadar.summary || {};
  const etfRps = d.industry_etf_rps || {};
  const etfSum = etfRps.summary || {};
  const dual = d.dual_engine || {};
  const dualCnt = dual.counts || {};

  const hdrLiveTag = STATE.liveUpdatedAt && !STATE.isArchiveView
    ? ` · ⚡实时 ${STATE.liveUpdatedAt}`
    : (STATE.isArchiveView ? ' · 历史归档' : '');
  $('hdrSub').textContent = `${fDate(STATE.liveTradeDate && !STATE.isArchiveView ? STATE.liveTradeDate : (d.trend_date || d.view_date))} · 双账户投研指挥台${hdrLiveTag}`;

  renderOverviewFocusDeck();
  renderTaoMidHero();
  renderOverviewRightDeck();
  renderLiquidityPulse();
  renderBreadthCard();
  renderDiffusionQuick();
  renderOverviewChartEyeStrip();

  const sec3r = secSum.three_red ?? 0;
  const sec1r = (secSum.first_one_red ?? 0) + (secSum.first_early20 ?? 0);
  const etf3r = etfSum.three_red_count ?? 0;
  const etfDip = etfSum.dip_buy_count ?? 0;
  const actTotal = dualCnt.actionable_total ?? (d.boshi_candidates || []).length;
  const resCnt = dualCnt.dual_resonance ?? 0;

  if ($('kpiGrid')) {
    const liveAmtVal = STATE.marketLiveAmtYi != null && !STATE.isArchiveView
      ? Math.round(STATE.marketLiveAmtYi)
      : (reg.market_amount_yi != null ? Math.round(reg.market_amount_yi) : '—');
    const liveAmtSub = (STATE.marketEstAmtYi != null && !STATE.isArchiveView)
      ? `⚡预估全天 ${Math.round(STATE.marketEstAmtYi)}亿 · 量比 ${STATE.marketLiveRatio ?? reg.market_amount_ratio ?? '—'}x`
      : `量比 ${STATE.marketLiveRatio ?? reg.market_amount_ratio ?? '—'}x · 双强${th.mtp_rps_count ?? '—'}只`;
    $('kpiGrid').innerHTML = [
      { l: '双引擎买点', v: `<span class="${actTotal > 0 ? 'up' : ''}">${actTotal}</span><span class="sub" style="font-size:0.78125rem;"> 共振${resCnt}</span>`, s: `下10线${dualCnt.tao_ma10_dip ?? 0} · 火车轨${dualCnt.tao_train30 ?? 0}`, go: "openStockSub('attack')" },
      { l: '行业小黄人', v: `<span class="up">${sec3r}</span><span class="sub" style="font-size:0.78125rem;"> 首红${sec1r}</span>`, s: `52ETF: 小黄人${etf3r} · 回踩${etfDip}`, go: "switchTab('sector_etf')" },
      { l: STATE.marketLiveAmtYi != null && !STATE.isArchiveView ? '两市实时成交' : '两市成交量能', v: `${liveAmtVal}<span style="font-size:0.78125rem;">亿</span>`, s: liveAmtSub, go: "switchTab('amount')" },
      { l: '天阶防守池', v: `<span style="color:var(--teal);">16</span><span class="sub" style="font-size:0.78125rem;"> 净白股</span>`, s: `十年+221% · 预期息5.8%`, go: "openStockSub('defense')" }
    ].map(k => `<div class="mkpi" onclick="${k.go}"><div class="mkpi-l"><span>${k.l}</span><span>›</span></div><div class="mkpi-v">${k.v}</div><div class="mkpi-s">${k.s}</div></div>`).join('');
  }

  // 强势行业小黄人 & 行业ETF实战速览（统一清爽全宽单栏对比榜）
  const etfTop = (etfRps.rows || []).filter(e => e.three_red || e.first_one_red || e.first_early20 || e.dip_buy).slice(0, 5);
  const etfFallback = etfTop.length ? etfTop : (etfRps.rows || []).slice(0, 5);
  const secTop = (secRadar.rows || []).filter(s => s.three_red || s.first_one_red || s.first_early20 || s.one_red_90).slice(0, 5);
  const secFallback = secTop.length ? secTop : (secRadar.rows || []).slice(0, 5);

  const etfQuickTbl = etfFallback.length
    ? `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>#</th><th>行业ETF / 代码</th><th>信号</th><th>当日</th><th>20日涨跌</th><th>RPS50</th><th>操作</th></tr></thead><tbody>`
      + etfFallback.map((e, idx) => {
        const tag0 = (e.tags && e.tags[0]) ? _tagBadge(e.tags[0]) : `<span class="sub">${esc(e.group || 'ETF')}</span>`;
        return `<tr onclick="openChartDrawer('${_jsArg(e.code6)}','${_jsArg(e.name)}','${_jsArg(e.ts_code || '')}',null)">`
          + `<td class="mono sub">${idx + 1}</td>`
          + `<td>${_impulseDot(e)}<b class="tbl-nm">${esc(e.name)}</b> <span class="mono sub">${e.code6}</span></td>`
          + `<td>${tag0}</td>`
          + `<td class="mono ${pCls(e.pct)}"><b>${e.pct != null ? fPct(e.pct) : '—'}</b></td>`
          + `<td class="mono ${pCls(e.ret20_pct)}"><b>${fPct(e.ret20_pct)}</b></td>`
          + `<td class="mono"><b class="${(e.rps50 || 0) >= 85 ? 'up' : ''}">${Math.round(e.rps50 || 0)}</b></td>`
          + `<td onclick="event.stopPropagation()"><button class="chart-btn" onclick="openEtfRadar('etf','all','${esc(e.code6)}')">定位 ›</button></td>`
          + `</tr>`;
      }).join('') + `</tbody></table></div>`
    : '<div class="sub">暂无行业ETF数据</div>';

  const secQuickTbl = secFallback.length
    ? `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>#</th><th>细分行业</th><th>主信号</th><th>20日涨跌</th><th>RPS 50/120</th><th>关联ETF</th><th>操作</th></tr></thead><tbody>`
      + secFallback.map((s, idx) => {
        const tag0 = (s.tags && s.tags[0]) ? _tagBadge(s.tags[0]) : '<span class="sub">观察</span>';
        return `<tr onclick="openSectorChartDrawer('${_jsArg(s.industry)}')">`
          + `<td class="mono sub">${idx + 1}</td>`
          + `<td><b class="tbl-nm">${esc(s.industry)}</b></td>`
          + `<td>${tag0}</td>`
          + `<td class="mono ${pCls(s.ret20_pct)}"><b>${fPct(s.ret20_pct)}</b></td>`
          + `<td class="mono"><b class="${(s.rps50 || 0) >= 90 ? 'up' : ''}">${Math.round(s.rps50 || 0)}</b> / ${Math.round(s.rps120 || 0)}</td>`
          + `<td class="sub">${s.etf_name ? esc(s.etf_name) : '—'}</td>`
          + `<td onclick="event.stopPropagation()"><button class="chart-btn" onclick="openEtfRadar('sector','all','${esc(s.industry)}')">定位 ›</button></td>`
          + `</tr>`;
      }).join('') + `</tbody></table></div>`
    : '<div class="sub">暂无行业RPS数据</div>';

  if ($('etfQuickCols')) {
    $('etfQuickCols').innerHTML =
      `<div><div class="eyebrow" style="margin-bottom:6px;">52大行业 ETF 领涨对比榜（20日涨幅）</div>${etfQuickTbl}</div>`
      + `<div><div class="eyebrow" style="margin-bottom:6px;">陶博士行业板块小黄人 / 一线红对比榜</div>${secQuickTbl}</div>`;
  }

  const em = d.elder_market || {};
  const emIdx = (em.ok && Array.isArray(em.indices) && em.indices.length) ? em.indices : null;
  if (emIdx) {
    const esm = em.summary || {};
    if ($('idxCardTitle')) $('idxCardTitle').textContent = '八大宽基 · 埃尔德三重滤网';
    const formNote = em.has_forming_week ? ' · 周内形成中' : '';
    $('idxMeta').textContent = `周涨潮 ${esm.tide_bull_count ?? 0}/${emIdx.length} · 🟢${esm.impulse_green ?? 0} 🔵${esm.impulse_blue ?? 0} 🔴${esm.impulse_red ?? 0}`;
    $('idxMeta').title = `周潮汐按最近已完整收盘周(${fDate(em.weekly_confirmed_date)})确认防未来函数${formNote}；独立于原6指数(${reg.bull_count ?? '—'}/${reg.valid_indices ?? 6})仓位上限模型`;
    $('idxChart').innerHTML = renderIndexSVG(emIdx);
    const pillsEl = $('idxPills');
    pillsEl.className = 'clean-tbl-host';
    pillsEl.style.marginTop = '10px';
    pillsEl.innerHTML = `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>宽基指数</th><th>现价 / 当日涨跌</th><th>周线潮汐</th><th>日线动力 & 通道位置</th><th>操作</th></tr></thead><tbody>`
      + emIdx.map(x => {
        const c6 = x.code6 || String(x.ts_code || '').split('.')[0];
        const shortNm = _shortIdxName(x.name, false);
        const tideCls = x.weekly_tide === 'BULL' ? 'b-up' : (x.weekly_tide === 'BEAR' ? 'b-neu' : 'b-warn');
        const formDot = (x.has_forming_week && x.weekly_forming_impulse && x.weekly_forming_impulse !== x.weekly_impulse)
          ? ` ⇢${x.weekly_forming_impulse === 'GREEN' ? '🟢' : (x.weekly_forming_impulse === 'RED' ? '🔴' : '🔵')}`
          : '';
        const subRight = x.red_cleared_today
          ? '<b style="color:#059669;">双红解除</b>'
          : (x.fi13_state && x.fi13_state !== 'NEUTRAL' && x.fi13_state !== 'BULL_SYNC' && x.fi13_state !== 'BEAR_SYNC'
            ? `<span>${esc(String(x.fi13_label || '').replace(/^[^\s]+\s*/, ''))}</span>`
            : `<span class="mono">${x.atr_pos >= 0 ? '+' : ''}${Number(x.atr_pos || 0).toFixed(1)}ATR</span>`);
        return `<tr onclick="openChartDrawer('${_jsArg(c6)}','${_jsArg(x.name || '')}','${_jsArg(x.ts_code || '')}',null)">`
          + `<td>${_impulseDot({ impulse: x.daily_impulse, triple_screen_buy: x.in_value_zone && x.weekly_tide !== 'BEAR' })}<b class="tbl-nm">${esc(shortNm)}</b> <span class="mono sub">${esc(c6)}</span></td>`
          + `<td class="mono">${x.close != null ? `<b>${x.close}</b> · ` : ''}<b class="${pCls(x.pct_chg)}">${fPct(x.pct_chg)}</b></td>`
          + `<td><span class="badge ${tideCls}" style="margin-left:0;">周:${esc(x.weekly_tide_label || '—')}${formDot}</span></td>`
          + `<td>${subRight} <span class="sub">· ${esc(x.action_tag || x.channel_label || '')}</span></td>`
          + `<td onclick="event.stopPropagation()"><button class="chart-btn" onclick="openChartDrawer('${_jsArg(c6)}','${_jsArg(x.name || '')}','${_jsArg(x.ts_code || '')}',null)">📈K线</button></td>`
          + `</tr>`;
      }).join('')
      + `</tbody></table></div>`;
  } else {
    if ($('idxCardTitle')) $('idxCardTitle').textContent = '六大指数 · 涨跌快览';
    $('idxMeta').textContent = `${reg.bull_count ?? '—'}/${reg.valid_indices ?? 6} 多头`;
    $('idxChart').innerHTML = renderIndexSVG(reg.indices || []);
    $('idxPills').className = 'clean-tbl-host';
    $('idxPills').style.marginTop = '10px';
    $('idxPills').innerHTML = `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>指数名称</th><th>最新点位</th><th>当日涨跌</th><th>均线状态</th><th>操作</th></tr></thead><tbody>`
      + (reg.indices || []).map(x => {
        const sc = x.state === '右侧多头' ? 'b-up' : (x.state === '左侧空头' ? 'b-neu' : 'b-brand');
        const c6 = String(x.ts_code || '').split('.')[0];
        return `<tr onclick="openChartDrawer('${_jsArg(c6)}','${_jsArg(x.name || '')}','${_jsArg(x.ts_code || '')}',null)">`
          + `<td><b class="tbl-nm">${esc(x.name || '')}</b> <span class="mono sub">${esc(c6)}</span></td>`
          + `<td class="mono"><b>${x.close ?? '—'}</b></td>`
          + `<td class="mono ${pCls(x.pct_chg)}"><b>${fPct(x.pct_chg)}</b></td>`
          + `<td><span class="badge ${sc}" style="margin-left:0;">${esc(x.state || '—')}</span></td>`
          + `<td onclick="event.stopPropagation()"><button class="chart-btn" onclick="openChartDrawer('${_jsArg(c6)}','${_jsArg(x.name || '')}','${_jsArg(x.ts_code || '')}',null)">📈K线</button></td>`
          + `</tr>`;
      }).join('')
      + `</tbody></table></div>`;
  }

  renderCycle30();
  renderConceptPlates();
  renderOverviewMarketCycle();
}

/* ================= 总览摘要卡：一级半供给抽血 × 全A与31行业盈利周期 ================= */
function renderOverviewMarketCycle() {
  const row = $('marketCycleOverviewRow');
  const supEl = $('ovSupplyBody');
  const earnEl = $('ovEarningsBody');
  const mc = STATE.data && STATE.data.market_cycle;
  if (!row || !supEl || !earnEl) return;
  if (!mc || (!mc.equity_supply && !mc.industry_earnings)) {
    row.classList.add('hidden');
    return;
  }
  row.classList.remove('hidden');

  const es = mc.equity_supply || {};
  const th = es.thermometer || {};
  const cm = es.current_month || {};
  const un = es.unlocks || {};
  if (es.ok && th.label) {
    const has10y = th.total_pct_10y != null;
    const pctMain = Math.max(0, Math.min(100, Number(has10y ? th.total_pct_10y : (th.total_pct_5y || 0))));
    const pctLbl = has10y ? '10年' : '5年';
    const pct5Sub = has10y && th.total_pct_5y != null ? ` / 5年 ${Math.round(th.total_pct_5y)}%` : '';
    const bCls = th.level === 'low' ? 'b-green' : (th.level === 'high' ? 'b-up' : 'b-warn');
    const dotCol = th.level === 'low' ? 'var(--down)' : (th.level === 'high' ? 'var(--up)' : 'var(--warn)');
    const etfVs = th.broad_etf_20d_net_yi != null
      ? ` · 同期20日宽基ETF净申购 <b class="mono ${pCls(th.broad_etf_20d_net_yi)}">${th.broad_etf_20d_net_yi >= 0 ? '+' : ''}${th.broad_etf_20d_net_yi}亿</b>`
      : '';
    supEl.innerHTML = `<div class="cycle-gauge-row">`
      + `<span class="badge ${bCls}" style="margin:0;">${esc(th.label)}</span>`
      + `<span class="sub mono" style="font-size:0.78125rem;">近3月月均 <b style="color:var(--text);">${th.total_roll3m_avg_yi ?? '—'}亿</b> · ${pctLbl} <b>${pctMain.toFixed(0)}%</b> 分位${pct5Sub}</span>`
      + `</div>`
      + `<div class="cycle-bar-track"><div class="cycle-bar-fill" style="width:${pctMain}%"></div><div class="cycle-bar-dot" style="left:${pctMain}%;border-color:${dotCol};"></div></div>`
      + `<div class="cycle-kv4">`
      + `<div class="cycle-cell"><span>本月IPO (${cm.ipo_count ?? 0}家)</span><b>${Number(cm.ipo_funds_yi || 0).toFixed(1)}亿</b><small>${pctLbl}${Math.round(has10y ? (th.ipo_pct_10y || 0) : (th.ipo_pct_5y || 0))}%分位</small></div>`
      + `<div class="cycle-cell"><span>本月现金定增</span><b>${Number(cm.seo_cash_yi || 0).toFixed(1)}亿</b><small>${pctLbl}${Math.round(has10y ? (th.seo_cash_pct_10y || 0) : (th.seo_cash_pct_5y || 0))}%分位</small></div>`
      + `<div class="cycle-cell"><span>本月股东净减持</span><b class="${pCls(cm.net_reduce_yi)}">${Number(cm.net_reduce_yi || 0) >= 0 ? '+' : ''}${Number(cm.net_reduce_yi || 0).toFixed(1)}亿</b><small>${pctLbl}${Math.round(has10y ? (th.net_reduce_pct_10y || 0) : (th.net_reduce_pct_5y || 0))}%分位</small></div>`
      + `<div class="cycle-cell"><span>未来30天解禁</span><b class="up">${un.next_30d_yi ?? '—'}亿</b><small>90天 ${un.next_90d_yi ?? '—'}亿</small></div>`
      + `</div>`
      + `<div class="sub" style="font-size:0.78125rem;margin-top:8px;line-height:1.45;">${esc(th.hint || '')}${etfVs}</div>`;
  } else {
    supEl.innerHTML = '<div class="empty">暂无供给周期数据</div>';
  }

  const ie = mc.industry_earnings || {};
  const sm = ie.summary || {};
  if (ie.ok && sm.latest_label) {
    const toneCls = sm.cycle_tone === 'up' ? 'b-up' : (sm.cycle_tone === 'brand' ? 'b-brand' : (sm.cycle_tone === 'warn' ? 'b-warn' : 'b-green'));
    const topPills = (sm.top_growth_names || []).map(x =>
      `<span class="earn-top-pill" onclick="openEtfRadar('earnings','all','${_jsArg(x.industry)}')"><b>${esc(x.industry)}</b> <span class="mono ${pCls(x.np_yoy)}">${fPct(x.np_yoy)}</span></span>`
    ).join('');
    const accPills = (sm.top_accel_names || []).slice(0, 3).map(x =>
      `<span class="earn-top-pill" onclick="openEtfRadar('earnings','all','${_jsArg(x.industry)}')">⚡${esc(x.industry)} <span class="mono ${pCls(x.accel_pp)}">${x.accel_pp >= 0 ? '+' : ''}${x.accel_pp}pp</span></span>`
    ).join('');
    earnEl.innerHTML = `<div class="cycle-gauge-row">`
      + `<span><span class="badge ${toneCls}" style="margin:0;">${esc(sm.cycle_stage || '—')}</span> <span class="badge" style="background:var(--surface-2);color:var(--sub);">${esc(sm.latest_label)} 财报期</span></span>`
      + `<span class="sub mono" style="font-size:0.78125rem;">🔥双击 <b>${sm.davis_count ?? 0}</b> · 🌱拐点 <b>${sm.inflection_count ?? 0}</b></span>`
      + `</div>`
      + `<div class="cycle-kv4" style="margin-top:6px;">`
      + `<div class="cycle-cell"><span>非金融归母YoY</span><b class="${pCls(sm.ex_fin_oil_np_yoy)}">${fPct(sm.ex_fin_oil_np_yoy)}</b><small>全A ${fPct(sm.all_a_np_yoy)}</small></div>`
      + `<div class="cycle-cell"><span>单季净利 & 加速</span><b class="${pCls(sm.ex_fin_oil_sq_np_yoy)}">${fPct(sm.ex_fin_oil_sq_np_yoy)}</b><small>环比 ${sm.ex_fin_oil_accel_pp != null ? (sm.ex_fin_oil_accel_pp >= 0 ? '+' : '') + sm.ex_fin_oil_accel_pp + 'pp' : '—'}</small></div>`
      + `<div class="cycle-cell"><span>非金融ROE(TTM)</span><b>${sm.ex_fin_oil_roe_ttm != null ? sm.ex_fin_oil_roe_ttm + '%' : '—'}</b><small>毛利 ${sm.ex_fin_oil_gm_chg_pp != null ? (sm.ex_fin_oil_gm_chg_pp >= 0 ? '+' : '') + sm.ex_fin_oil_gm_chg_pp + 'pp' : '—'}</small></div>`
      + `<div class="cycle-cell"><span>正增长行业</span><b class="up">${sm.pos_growth_industries ?? 0}/${sm.industry_count ?? 31}</b><small>营收 ${fPct(sm.ex_fin_oil_rev_yoy)}</small></div>`
      + `</div>`
      + `<div class="earn-top-pills"><span class="sub" style="font-size:0.78125rem;align-self:center;">增速领跑:</span>${topPills}</div>`
      + (accPills ? `<div class="earn-top-pills" style="margin-top:5px;"><span class="sub" style="font-size:0.78125rem;align-self:center;">单季加速:</span>${accPills}</div>` : '');
  } else {
    earnEl.innerHTML = '<div class="empty">暂无行业盈利周期数据</div>';
  }
  renderLiquidityPulse();
}

/* ================= 首页醒目全市场成交额与融资量能卡（支持 分时 / 近1月 / 近1年 / 近5年 / 近10年 无缝切换） ================= */
function setLiqWin(win) {
  STATE.liqWin = ['intraday', '1m', '1y', '5y', '10y'].includes(win) ? win : 'intraday';
  renderLiquidityPulse();
  if (STATE.liqWin === 'intraday' && !STATE.isArchiveView) {
    const iv = STATE.data && STATE.data.market_cycle && STATE.data.market_cycle.liquidity_pulse && STATE.data.market_cycle.liquidity_pulse.intraday_vs_yday;
    const stale = !iv || !iv.ok || (Date.now() - (STATE.lastIntradayVolTs || 0) > 45000);
    if (stale && typeof refreshMarketIntradayTurnover === 'function') {
      refreshMarketIntradayTurnover(true);
    }
  }
}

function setLiqVolMode(mode) {
  STATE.liqVolMode = mode === 'vol' ? 'vol' : 'amt';
  renderLiquidityPulse();
}

function _fmtWanYi(yi) {
  if (yi == null || isNaN(yi)) return '—';
  const n = Number(yi);
  return Math.abs(n) >= 10000 ? (n / 10000).toFixed(2) + '万亿' : n.toFixed(0) + '亿';
}

/* ================= 通用 SVG 交互十字准线与悬停浮窗引擎（支持鼠标悬停 + 手机触控拖动） ================= */
function attachSvgCrosshair(hostEl, cfg) {
  if (!hostEl || !cfg || !cfg.count) return;
  const svg = hostEl.querySelector('svg');
  const layer = hostEl.querySelector('.xh-layer');
  const overlay = hostEl.querySelector('.xh-overlay');
  const tipEl = hostEl.querySelector('.svg-float-tip');
  if (!svg || !layer || !overlay || !tipEl) return;

  const xs = [];
  for (let i = 0; i < cfg.count; i++) xs.push(Number(cfg.xAt(i)));
  const bandW = cfg.bandW || Math.max(3, Math.min(18, (cfg.W - cfg.padL - cfg.padR) / Math.max(1, cfg.count) * 0.72));

  let activeIdx = -1;
  const showAtClient = (clientX, clientY) => {
    const svgRect = svg.getBoundingClientRect();
    const hostRect = hostEl.getBoundingClientRect();
    if (!(svgRect.width > 0) || !(svgRect.height > 0)) return;
    const svgX = ((clientX - svgRect.left) / svgRect.width) * cfg.W;

    let bestI = 0;
    let bestD = Infinity;
    for (let i = 0; i < xs.length; i++) {
      const d = Math.abs(xs[i] - svgX);
      if (d < bestD) { bestD = d; bestI = i; }
    }

    const cx = xs[bestI];
    if (bestI !== activeIdx) {
      activeIdx = bestI;
      const dots = (cfg.markers ? cfg.markers(bestI) : [])
        .filter(m => m && m.y != null && isFinite(m.y))
        .map(m =>
          `<circle cx="${cx.toFixed(1)}" cy="${Number(m.y).toFixed(1)}" r="4.3" fill="${m.color || 'var(--brand)'}" stroke="var(--surface)" stroke-width="2" />`
        ).join('');
      layer.innerHTML =
        `<rect x="${(cx - bandW / 2).toFixed(1)}" y="${cfg.topY}" width="${bandW.toFixed(1)}" height="${cfg.botY - cfg.topY}" fill="var(--brand)" opacity="0.08" />`
        + `<line x1="${cx.toFixed(1)}" y1="${cfg.topY}" x2="${cx.toFixed(1)}" y2="${cfg.botY}" stroke="var(--sub)" stroke-width="1.15" stroke-dasharray="3,3" opacity="0.85" />`
        + dots;
      layer.style.display = '';
      tipEl.innerHTML = cfg.renderTip(bestI);
      tipEl.classList.remove('hidden');
    }

    const cxPx = (cx / cfg.W) * svgRect.width + (svgRect.left - hostRect.left);
    const tipW = tipEl.offsetWidth || 196;
    const tipH = tipEl.offsetHeight || 110;
    const placeLeft = cxPx > hostRect.width * 0.56;
    let leftPx = placeLeft ? (cxPx - tipW - 14) : (cxPx + 14);
    leftPx = Math.max(6, Math.min(Math.max(6, hostRect.width - tipW - 6), leftPx));
    let topPx = (clientY - hostRect.top) - tipH * 0.42;
    topPx = Math.max(6, Math.min(Math.max(6, hostRect.height - tipH - 6), topPx));
    tipEl.style.left = leftPx.toFixed(0) + 'px';
    tipEl.style.top = topPx.toFixed(0) + 'px';
  };

  const hide = () => {
    activeIdx = -1;
    layer.style.display = 'none';
    tipEl.classList.add('hidden');
  };

  overlay.addEventListener('mousemove', e => showAtClient(e.clientX, e.clientY));
  overlay.addEventListener('mouseenter', e => showAtClient(e.clientX, e.clientY));
  overlay.addEventListener('mouseleave', hide);
  overlay.addEventListener('touchstart', e => {
    if (e.touches && e.touches[0]) showAtClient(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: true });
  overlay.addEventListener('touchmove', e => {
    if (e.touches && e.touches[0]) showAtClient(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: true });
  overlay.addEventListener('touchend', () => { setTimeout(hide, 1200); }, { passive: true });
}

function _buildVolRegimeStripHtml(lp, win) {
  const sm = (lp && lp.summary) || {};
  const iv = lp && lp.intraday_vs_yday;
  const pct1y = sm.amt_pct_1y != null ? Math.max(0, Math.min(100, Number(sm.amt_pct_1y))) : null;
  const ratioMa = sm.amt_ratio_ma20 != null ? Number(sm.amt_ratio_ma20) : null;

  let zoneTxt = '量能水位待同步', zoneCls = 'is-norm', activeZone = 2, pinCol = 'var(--sub)';
  if (pct1y != null) {
    if (pct1y <= 15) { zoneTxt = '🧊 历史地量区'; zoneCls = 'is-cold'; activeZone = 0; pinCol = 'var(--brand)'; }
    else if (pct1y <= 35) { zoneTxt = '🌤️ 偏低缩量区'; zoneCls = 'is-low'; activeZone = 1; pinCol = 'var(--teal)'; }
    else if (pct1y <= 70) { zoneTxt = '⚖️ 常态温和区'; zoneCls = 'is-norm'; activeZone = 2; pinCol = '#64748b'; }
    else if (pct1y <= 90) { zoneTxt = '🔥 活跃放量区'; zoneCls = 'is-hot'; activeZone = 3; pinCol = 'var(--warn)'; }
    else { zoneTxt = '🚨 天量过热区'; zoneCls = 'is-extreme'; activeZone = 4; pinCol = 'var(--up)'; }
  }

  const zones = [
    { lbl: '地量', w: 15, cls: 'z-cold' },
    { lbl: '缩量', w: 20, cls: 'z-low' },
    { lbl: '常态', w: 35, cls: 'z-norm' },
    { lbl: '放量', w: 20, cls: 'z-hot' },
    { lbl: '天量', w: 10, cls: 'z-extreme' }
  ];
  const pinLeft = pct1y != null ? Math.max(2, Math.min(98, pct1y)) : 50;

  let rightPill = '';
  if (win === 'intraday') {
    const rzTxt = sm.rzye_yi != null ? `融资 ${_fmtWanYi(sm.rzye_yi)} · 1年${Math.round(sm.rzye_pct_1y || 0)}%分位` : '查看历史量能曲线';
    rightPill = `<button class="ov-zone-jump" type="button" onclick="setLiqWin('1y')" title="切换到近1年融资余额×全A成交量历史曲线">`
      + `<span>${rzTxt}</span><b style="color:var(--brand);">近1年 ›</b></button>`;
  } else if (iv && iv.ok) {
    const dYi = Number(iv.est_diff_yi || 0);
    const dPct = Number(iv.est_diff_pct || 0);
    const cls = dYi > 0.05 ? 'up' : (dYi < -0.05 ? 'down' : 'sub');
    rightPill = `<button class="ov-zone-jump" type="button" onclick="setLiqWin('intraday')" title="切换到今日与昨日逐分钟成交额分时对比">`
      + `<span>⚡ 今日分时 <b class="mono">${Math.round(iv.today_amt_yi || 0)}亿</b></span>`
      + `<b class="mono ${cls}">较昨 ${dYi >= 0 ? '+' : ''}${Math.round(dYi)}亿 (${dPct >= 0 ? '+' : ''}${dPct.toFixed(2)}%) ›</b></button>`;
  }

  return `<div class="ov-vol-zone-strip">`
    + `<div class="ov-zone-left">`
    + `<span class="ov-vol-regime-badge ${zoneCls}" id="ovVolRegimeBadge">${zoneTxt}</span>`
    + `<div class="ov-zone-nums">`
    + `<span>全A <b class="mono">${_fmtWanYi(sm.amt_yi)}</b></span>`
    + (pct1y != null ? `<span class="mono">近1年 <b>${Math.round(pct1y)}%</b> 分位</span>` : '')
    + (ratioMa != null ? `<span class="mono sub">MA20比 ${ratioMa.toFixed(2)}x · 年均 ${_fmtWanYi(sm.amt_avg_1y_yi)}</span>` : '')
    + `</div></div>`
    + `<div class="ov-zone-meter" title="当前全A成交额在近1年历史中的位置（0%=最低地量，100%=最高天量）">`
    + `<div class="ov-zone-track">`
    + zones.map(z => `<span class="ov-zone-seg ${z.cls}" style="width:${z.w}%;"></span>`).join('')
    + (pct1y != null ? `<i class="ov-zone-pin" style="left:${pinLeft.toFixed(1)}%;border-color:${pinCol};"></i>` : '')
    + `</div>`
    + `<div class="ov-zone-labels">`
    + zones.map((z, idx) => `<span class="${idx === activeZone && pct1y != null ? 'is-act ' + z.cls : ''}" style="width:${z.w}%;">${z.lbl}</span>`).join('')
    + `</div></div>`
    + rightPill
    + `</div>`;
}

function _buildLiquidityToolbarHtml(win, hasIntraday, hasLong, isVol, isOverview) {
  const titleHtml = win === 'intraday'
    ? `<div class="card-title">🔥 市场成交额 · 今昨分时对比 <span class="card-meta">移动光标查看逐分钟明细</span></div>`
    : `<div class="card-title">📈 融资余额 × 全市场成交量/成交额曲线 <span class="card-meta">移动光标查看${(win === '5y' || win === '10y') ? '每周' : '每日'}明细</span></div>`;

  const winBtns = (hasIntraday ? `<button class="brief-mode-btn ${win === 'intraday' ? 'active' : ''}" onclick="setLiqWin('intraday')">分时</button>` : '')
    + `<button class="brief-mode-btn ${win === '1m' ? 'active' : ''}" onclick="setLiqWin('1m')">近1月</button>`
    + `<button class="brief-mode-btn ${win === '1y' ? 'active' : ''}" onclick="setLiqWin('1y')">近1年</button>`
    + (hasLong ? `<button class="brief-mode-btn ${win === '5y' ? 'active' : ''}" onclick="setLiqWin('5y')">近5年</button>` : '')
    + (hasLong ? `<button class="brief-mode-btn ${win === '10y' ? 'active' : ''}" onclick="setLiqWin('10y')">近10年</button>` : '');

  const rightCtrl = win === 'intraday'
    ? `<button class="mini-action-btn" ${isOverview ? 'id="ovIntradayRefreshBtn"' : ''} type="button" onclick="refreshMarketIntradayTurnover(false)" title="盘中直连腾讯财经刷新今昨全市场逐分钟成交额">⟳ 刷新分时</button>`
    : `<div class="brief-mode-seg">`
      + `<button class="brief-mode-btn ${!isVol ? 'active' : ''}" onclick="setLiqVolMode('amt')">成交额(亿)</button>`
      + `<button class="brief-mode-btn ${isVol ? 'active' : ''}" onclick="setLiqVolMode('vol')">成交量(亿股)</button>`
      + `</div>`;

  return `<div class="card-hd" style="flex-wrap:wrap;gap:8px;margin-bottom:8px;">`
    + titleHtml
    + `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">`
    + `<div class="brief-mode-seg">${winBtns}</div>`
    + rightCtrl
    + `</div></div>`;
}

function _buildIntradayTurnoverBundle(lp, opts) {
  const isOverview = !!(opts && opts.isOverview);
  const hasLong = Array.isArray(lp.weekly_series) && lp.weekly_series.length >= 30;
  const iv = lp && lp.intraday_vs_yday;
  const headerHtml = _buildLiquidityToolbarHtml('intraday', true, hasLong, false, isOverview)
    + (isOverview ? _buildVolRegimeStripHtml(lp, 'intraday') : '');

  if (!iv || !iv.ok || !Array.isArray(iv.today_cum) || iv.today_cum.length < 2 || !Array.isArray(iv.yday_cum)) {
    return {
      html: headerHtml + `<div class="empty" style="padding:36px 12px;">暂无今昨逐分钟成交额快照，点击右上角「⟳ 刷新分时」直连获取</div>`,
      xhCfg: null
    };
  }

  const times = iv.times || [];
  const todayCum = iv.today_cum || [];
  const ydayCum = iv.yday_cum || [];
  const diffCum = iv.diff_cum || [];
  const nTotal = Math.max(2, ydayCum.length);
  const nCur = Math.min(todayCum.length, nTotal);
  const todayAmt = Number(iv.today_amt_yi || todayCum[nCur - 1] || 0);
  const estFull = Number(iv.est_full_yi || todayAmt);
  const ydayAmt = Number(iv.yday_amt_yi || ydayCum[nTotal - 1] || 0);
  const estDiff = Number(iv.est_diff_yi != null ? iv.est_diff_yi : (estFull - ydayAmt));
  const estPct = Number(iv.est_diff_pct != null ? iv.est_diff_pct : (ydayAmt > 0 ? estDiff / ydayAmt * 100 : 0));
  const curDiff = Number(diffCum[nCur - 1] != null ? diffCum[nCur - 1] : (todayAmt - (ydayCum[nCur - 1] || 0)));
  const diffCls = estDiff > 0.05 ? 'up' : (estDiff < -0.05 ? 'down' : 'sub');
  const fmtYiInt = v => `${Math.round(Number(v || 0))}亿`;
  const fmtSignedYi = v => `${Number(v || 0) >= 0 ? '+' : ''}${Math.round(Number(v || 0))}亿`;

  // 全宽双栏 SVG（与近1年历史曲线统一 680 宽画布，切换零跳动）
  const W = 680, H = 276, padL = 54, padR = 16;
  const topT = 14, topH = 136;
  const botT = 186, botH = 66;
  const plotW = W - padL - padR;
  const xAt = i => padL + (nTotal > 1 ? (i / (nTotal - 1)) * plotW : 0);

  const rawMaxY = Math.max(1000, todayAmt, ydayAmt, estFull);
  const stepUnit = rawMaxY <= 12000 ? 3000 : (rawMaxY <= 16000 ? 3500 : (rawMaxY <= 24000 ? 5000 : (rawMaxY <= 36000 ? 8000 : 10000)));
  const yMax = Math.ceil((rawMaxY * 1.08) / stepUnit) * stepUnit;
  const yTop = v => topT + ((yMax - Math.max(0, v)) / Math.max(1, yMax)) * topH;

  const yTicks = [yMax, Math.round(yMax * 0.75), Math.round(yMax * 0.5), Math.round(yMax * 0.25), 0];
  const topGrid = yTicks.map(tv => {
    const yy = yTop(tv);
    return `<line x1="${padL}" y1="${yy.toFixed(1)}" x2="${W - padR}" y2="${yy.toFixed(1)}" stroke="var(--border)" stroke-width="${tv === 0 ? '1' : '0.75'}" />`
      + `<text x="${padL - 6}" y="${(yy + 3.2).toFixed(1)}" text-anchor="end" font-size="9.4" font-family="var(--mono)" fill="var(--sub)">${tv === 0 ? '0' : tv + '亿'}</text>`;
  }).join('');

  const ydayPath = ydayCum.map((v, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yTop(v).toFixed(1)}`).join(' ');
  const todayPath = todayCum.slice(0, nCur).map((v, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yTop(v).toFixed(1)}`).join(' ');
  const todayArea = `${todayPath} L${xAt(nCur - 1).toFixed(1)},${(topT + topH).toFixed(1)} L${xAt(0).toFixed(1)},${(topT + topH).toFixed(1)} Z`;
  const estY = yTop(estFull);
  const noonX = xAt(120.5);

  const dSlice = diffCum.slice(0, nCur);
  let dMax = Math.max(10, ...dSlice, 0);
  let dMin = Math.min(-10, ...dSlice, 0);
  const allPos = dSlice.every(v => v >= -0.5);
  const allNeg = dSlice.every(v => v <= 0.5);
  if (allPos) { dMin = 0; dMax = Math.max(20, ...dSlice) * 1.12; }
  else if (allNeg) { dMax = 0; dMin = Math.min(-20, ...dSlice) * 1.12; }
  else {
    const absM = Math.max(Math.abs(dMax), Math.abs(dMin)) * 1.12;
    dMax = absM; dMin = -absM;
  }
  const yDiff = v => botT + ((dMax - v) / Math.max(1e-6, dMax - dMin)) * botH;
  const yDiffZero = yDiff(0);
  const bw = Math.max(1.4, (plotW / nTotal) * 0.92);
  const diffBars = dSlice.map((v, i) => {
    const x = xAt(i) - bw / 2;
    const y1 = yDiff(v);
    const y = Math.min(yDiffZero, y1);
    const h = Math.max(0.8, Math.abs(y1 - yDiffZero));
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" fill="${v >= 0 ? 'var(--up)' : 'var(--down)'}" opacity="0.86" />`;
  }).join('');

  const xTimeTicks = [
    { idx: 0, lbl: '09:30', a: 'start' },
    { idx: 60, lbl: '10:30', a: 'middle' },
    { idx: 120.5, lbl: '11:30/13:00', a: 'middle' },
    { idx: 180, lbl: '14:00', a: 'middle' },
    { idx: nTotal - 1, lbl: '15:00', a: 'end' }
  ].map(tk => `<text x="${xAt(tk.idx).toFixed(1)}" y="${topT + topH + 13}" text-anchor="${tk.a}" font-size="9.4" font-family="var(--mono)" fill="var(--sub)">${tk.lbl}</text>`).join('');

  const gradId = isOverview ? 'ovIntraTodayGrad' : 'supIntraTodayGrad';
  const svg = `<div class="svg-tip-host"><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" aria-label="今日与昨日市场成交额逐分钟对比">`
    + `<defs><linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--brand)" stop-opacity="0.22"/><stop offset="100%" stop-color="var(--brand)" stop-opacity="0.01"/></linearGradient></defs>`
    + topGrid
    + `<line x1="${noonX.toFixed(1)}" y1="${topT}" x2="${noonX.toFixed(1)}" y2="${topT + topH}" stroke="var(--border)" stroke-dasharray="3,3" />`
    + `<line x1="${padL}" y1="${estY.toFixed(1)}" x2="${W - padR}" y2="${estY.toFixed(1)}" stroke="#ec4899" stroke-width="1.25" stroke-dasharray="4,3" opacity="0.9" />`
    + `<path d="${todayArea}" fill="url(#${gradId})" />`
    + `<path d="${ydayPath}" fill="none" stroke="#f59e0b" stroke-width="1.7" stroke-linejoin="round" opacity="0.92" />`
    + `<path d="${todayPath}" fill="none" stroke="var(--brand)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" />`
    + `<circle cx="${xAt(nCur - 1).toFixed(1)}" cy="${yTop(todayAmt).toFixed(1)}" r="3.6" fill="var(--brand)" stroke="var(--surface)" stroke-width="1.5" />`
    + xTimeTicks
    + `<text x="${padL}" y="${botT - 7}" font-size="9.8" font-weight="700" fill="var(--text)">▪ 较昨日累计增减 <tspan fill="${curDiff >= 0 ? 'var(--up)' : 'var(--down)'}" font-family="var(--mono)">${fmtSignedYi(curDiff)}</tspan></text>`
    + `<text x="${W - padR}" y="${botT - 7}" text-anchor="end" font-size="9.3" font-family="var(--mono)" fill="var(--sub)">${esc(iv.scope || '沪深北全A')} · ${fDate(iv.today_date).slice(5)} vs ${fDate(iv.yday_date).slice(5)} (${iv.is_full ? '已收盘' : '盘中 ' + esc(iv.last_time || '')})</text>`
    + `<line x1="${padL}" y1="${yDiffZero.toFixed(1)}" x2="${W - padR}" y2="${yDiffZero.toFixed(1)}" stroke="var(--border-strong)" stroke-width="0.9" />`
    + `<text x="${padL - 6}" y="${(botT + 9).toFixed(1)}" text-anchor="end" font-size="9.0" font-family="var(--mono)" fill="${dMax > 0 ? 'var(--up)' : 'var(--sub)'}">${dMax > 0 ? '+' + Math.round(dMax) : '0'}</text>`
    + `<text x="${padL - 6}" y="${(botT + botH).toFixed(1)}" text-anchor="end" font-size="9.0" font-family="var(--mono)" fill="${dMin < 0 ? 'var(--down)' : 'var(--sub)'}">${dMin < 0 ? Math.round(dMin) : '0'}</text>`
    + diffBars
    + `<line x1="${noonX.toFixed(1)}" y1="${botT}" x2="${noonX.toFixed(1)}" y2="${botT + botH}" stroke="var(--border)" stroke-dasharray="3,3" />`
    + `<text x="${padL}" y="${H - 5}" font-size="9.6" font-weight="700" fill="var(--sub)">━ 预测全天成交额变化 <tspan fill="${estDiff >= 0 ? 'var(--up)' : 'var(--down)'}" font-family="var(--mono)">${fmtSignedYi(estDiff)} (${estPct >= 0 ? '+' : ''}${estPct.toFixed(2)}%)</tspan></text>`
    + `<text x="${W - padR}" y="${H - 5}" text-anchor="end" font-size="9.2" font-family="var(--mono)" fill="var(--sub)">昨日同时点 ${Math.round(iv.yday_same_yi || ydayAmt)}亿</text>`
    + `<g class="xh-layer" style="display:none;pointer-events:none;"></g>`
    + `<rect class="xh-overlay" x="${padL}" y="${topT}" width="${plotW}" height="${botT + botH - topT}" fill="transparent" style="cursor:crosshair;" />`
    + `</svg><div class="svg-float-tip hidden"></div></div>`;

  const html = headerHtml
    + `<div class="ov-intra-kpis">`
    + `<div class="ov-ik-cell"><span>总成交额</span><b class="mono">${fmtYiInt(todayAmt)}</b></div>`
    + `<div class="ov-ik-cell"><span>预测全天成交额</span><b class="mono" style="color:#ec4899;">${fmtYiInt(estFull)}</b></div>`
    + `<div class="ov-ik-cell"><span>昨日总成交额</span><b class="mono">${fmtYiInt(ydayAmt)}</b></div>`
    + `<div class="ov-ik-cell"><span>预测全天增减</span><b class="mono ${diffCls}">${fmtSignedYi(estDiff)}</b><small class="mono ${diffCls}">${estPct >= 0 ? '+' : ''}${estPct.toFixed(2)}%</small></div>`
    + `</div>`
    + `<div class="ov-intra-legend">`
    + `<span><i class="gjd-lg-line is-brand"></i>总成交额</span>`
    + `<span><i class="gjd-lg-line" style="background:#f59e0b;"></i>昨日总成交额</span>`
    + `<span><i class="gjd-lg-line" style="background:repeating-linear-gradient(90deg,#ec4899 0 4px,transparent 4px 7px);"></i>预测全天成交额</span>`
    + `<span class="ov-intra-tag ${diffCls}" style="margin-left:auto;">${estDiff >= 0 ? '📈 放量' : '📉 缩量'} ${estPct >= 0 ? '+' : ''}${estPct.toFixed(2)}%</span>`
    + `</div>`
    + svg;

  const xhCfg = {
    W, H, padL, padR, topY: topT, botY: botT + botH, count: nCur, xAt, bandW: 4,
    markers: i => [
      { y: yTop(todayCum[i]), color: 'var(--brand)' },
      { y: yTop(ydayCum[i]), color: '#f59e0b' },
      { y: yDiff(dSlice[i]), color: dSlice[i] >= 0 ? 'var(--up)' : 'var(--down)' }
    ],
    renderTip: i => {
      const tm = times[i] || '';
      const tV = todayCum[i], yV = ydayCum[i], dV = dSlice[i];
      const dP = yV > 0 ? (dV / yV * 100) : 0;
      const prog = Math.max(0.025, Math.min(1, yV / Math.max(1, ydayAmt)));
      const estAt = i >= 239 ? tV : (tV / prog);
      return `<div class="tip-hd"><b>${fDate(iv.today_date)} ${esc(tm)}</b><span>${iv.scope || '全A'}</span></div>`
        + `<div class="tip-row"><span>今日累计成交</span><b class="brand">${tV.toFixed(1)} 亿</b></div>`
        + `<div class="tip-row"><span>昨日同时点累计</span><b style="color:#f59e0b;">${yV.toFixed(1)} 亿</b></div>`
        + `<div class="tip-row"><span>较昨累计增减</span><b class="${dV >= 0 ? 'up' : 'down'}">${dV >= 0 ? '+' : ''}${dV.toFixed(1)} 亿 (${dP >= 0 ? '+' : ''}${dP.toFixed(2)}%)</b></div>`
        + `<div class="tip-row"><span>该时点预测全天</span><b style="color:#ec4899;">${estAt.toFixed(0)} 亿</b></div>`;
    }
  };
  return { html, xhCfg };
}

function _buildLiquidityPulseBundle(lp, opts) {
  const isOverview = !!(opts && opts.isOverview);
  const sm = lp.summary || {};
  const dailyAll = lp.series || [];
  const weeklyAll = Array.isArray(lp.weekly_series) ? lp.weekly_series : [];
  const hasLong = weeklyAll.length >= 30;
  const iv = lp.intraday_vs_yday;
  const hasIntraday = !!(iv && iv.ok && Array.isArray(iv.today_cum) && iv.today_cum.length >= 2 && Array.isArray(iv.yday_cum));

  let win = ['intraday', '1m', '1y', '5y', '10y'].includes(STATE.liqWin) ? STATE.liqWin : (hasIntraday ? 'intraday' : '1y');
  if (win === 'intraday' && !hasIntraday) win = '1y';
  if ((win === '5y' || win === '10y') && !hasLong) win = '1y';

  if (win === 'intraday') {
    return _buildIntradayTurnoverBundle(lp, { isOverview });
  }

  const isWeekly = (win === '5y' || win === '10y');
  const vMode = STATE.liqVolMode === 'vol' ? 'vol' : 'amt';
  const isVol = vMode === 'vol';

  const allPts = isWeekly ? weeklyAll : dailyAll;
  const pts = win === '1m'
    ? allPts.slice(-Math.min(allPts.length, 22))
    : (win === '1y'
      ? allPts
      : (win === '5y' ? allPts.slice(-Math.min(allPts.length, 260)) : allPts.slice(-Math.min(allPts.length, 525))));
  const n = pts.length;
  if (n < 3) return { html: '<div class="empty">暂无足够的融资余额与成交量序列</div>', xhCfg: null };

  const W = 680, H = 266, padL = 52, padR = 16;
  const topT = 26, topH = 92;
  const botT = 146, botH = 92;
  const plotW = W - padL - padR;
  const step = plotW / n;
  const xAt = i => padL + step * (i + 0.5);

  // 上栏：融资余额曲线（亿元）
  const rzPts = [];
  pts.forEach((p, i) => {
    if (p.rzye != null && isFinite(p.rzye)) rzPts.push({ i, v: Number(p.rzye), p });
  });
  let rzSvg = '';
  let rzWinChg = null;
  let yRz = () => null;
  if (rzPts.length >= 2) {
    const rzVals = rzPts.map(x => x.v);
    const rzHi = Math.max(...rzVals), rzLo = Math.min(...rzVals);
    const rzAvg = rzVals.reduce((a, b) => a + b, 0) / rzVals.length;
    const rzPad = Math.max(80, (rzHi - rzLo) * 0.14);
    const yMax = rzHi + rzPad, yMin = Math.max(0, rzLo - rzPad);
    yRz = v => topT + ((yMax - v) / Math.max(1, yMax - yMin)) * topH;

    const pathD = rzPts.map((x, idx) => `${idx === 0 ? 'M' : 'L'}${xAt(x.i).toFixed(1)},${yRz(x.v).toFixed(1)}`).join(' ');
    const areaD = `${pathD} L${xAt(rzPts[rzPts.length - 1].i).toFixed(1)},${(topT + topH).toFixed(1)} L${xAt(rzPts[0].i).toFixed(1)},${(topT + topH).toFixed(1)} Z`;
    const avgY = yRz(rzAvg);
    const lastR = rzPts[rzPts.length - 1];
    rzWinChg = lastR.v - rzPts[0].v;

    rzSvg = `<line x1="${padL}" y1="${topT + topH}" x2="${W - padR}" y2="${topT + topH}" stroke="var(--border)" stroke-width="1" />`
      + `<line x1="${padL}" y1="${avgY.toFixed(1)}" x2="${W - padR}" y2="${avgY.toFixed(1)}" stroke="var(--purple)" stroke-width="0.9" stroke-dasharray="3,3" opacity="0.55" />`
      + `<text x="${padL - 5}" y="${topT + 8}" text-anchor="end" font-size="9.2" fill="var(--sub)" font-family="var(--mono)">${_fmtWanYi(yMax)}</text>`
      + `<text x="${padL - 5}" y="${(avgY + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="var(--purple)" font-family="var(--mono)">均${_fmtWanYi(rzAvg)}</text>`
      + `<text x="${padL - 5}" y="${topT + topH}" text-anchor="end" font-size="9.2" fill="var(--sub)" font-family="var(--mono)">${_fmtWanYi(yMin)}</text>`
      + `<path d="${areaD}" fill="var(--purple)" opacity="0.13" />`
      + `<path d="${pathD}" fill="none" stroke="var(--purple)" stroke-width="${n > 300 ? '1.75' : '2.1'}" stroke-linejoin="round" />`
      + `<circle cx="${xAt(lastR.i).toFixed(1)}" cy="${yRz(lastR.v).toFixed(1)}" r="3.6" fill="var(--purple)" />`
      + `<text x="${W - padR}" y="${topT + 10}" text-anchor="end" font-size="9.5" font-weight="700" font-family="var(--mono)" fill="var(--purple)">最新 ${_fmtWanYi(lastR.v)} (${rzWinChg >= 0 ? '+' : ''}${rzWinChg.toFixed(0)}亿)</text>`;
  } else {
    rzSvg = `<text x="${W / 2}" y="${topT + topH / 2}" text-anchor="middle" font-size="11" fill="var(--sub)">暂无融资余额数据</text>`;
  }

  // 下栏：全市场成交额(亿元) 或 成交量(亿股) 柱状 + 短/长均线（日频 MA5/MA20；周频 MA4/MA12）
  const vKey = isVol ? 'vol' : 'amt';
  const maS = isWeekly ? 4 : 5;
  const maL = isWeekly ? 12 : 20;
  const maSLbl = isWeekly ? '4周均' : '5日均线';
  const maLLbl = isWeekly ? '12周均' : '20日均线';
  const allVals = allPts.map(p => (p[vKey] != null ? Number(p[vKey]) : null));
  const offset = allPts.length - pts.length;
  const maAt = (globalIdx, w) => {
    let s = 0, c = 0;
    for (let k = Math.max(0, globalIdx - w + 1); k <= globalIdx; k++) {
      if (allVals[k] != null) { s += allVals[k]; c++; }
    }
    return c > 0 ? s / c : null;
  };

  const winVals = pts.map(p => (p[vKey] != null ? Number(p[vKey]) : 0));
  const vMax = Math.max(10, ...winVals) * 1.12;
  const yVol = v => botT + botH - (Math.max(0, v) / vMax) * botH;
  const bw = Math.max(0.95, Math.min(18, step * (n <= 30 ? 0.62 : (n > 300 ? 0.84 : 0.78))));

  let volBars = '', ma5Path = '', ma20Path = '';
  const ma5Arr = [], ma20Arr = [];
  pts.forEach((p, i) => {
    const gIdx = offset + i;
    const v = p[vKey] != null ? Number(p[vKey]) : null;
    const m5 = maAt(gIdx, maS);
    const m20 = maAt(gIdx, maL);
    ma5Arr.push(m5);
    ma20Arr.push(m20);
    const cx = xAt(i);
    if (v != null) {
      const y1 = yVol(v);
      const h = Math.max(1.2, botT + botH - y1);
      const isHot = m20 != null && v >= m20;
      const col = isHot ? 'var(--up)' : 'var(--brand)';
      volBars += `<rect x="${(cx - bw / 2).toFixed(1)}" y="${y1.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="${n <= 30 ? 2 : 0.4}" fill="${col}" opacity="${isHot ? 0.72 : 0.48}" />`;
    }
    if (m5 != null) ma5Path += `${ma5Path ? 'L' : 'M'}${cx.toFixed(1)},${yVol(m5).toFixed(1)} `;
    if (m20 != null) ma20Path += `${ma20Path ? 'L' : 'M'}${cx.toFixed(1)},${yVol(m20).toFixed(1)} `;
  });

  // X 轴刻度：5年/10年按自然年首周标注年份，1月/1年均匀6刻度
  let xTicks = '';
  if (isWeekly) {
    const yrSeen = new Set();
    const yrIdxs = [];
    pts.forEach((p, i) => {
      const yr = String(p.d || '').slice(0, 4);
      if (yr && !yrSeen.has(yr)) {
        yrSeen.add(yr);
        yrIdxs.push({ i, lbl: yr });
      }
    });
    const minGap = win === '10y' ? 28 : 24;
    let lastDrawn = -999;
    yrIdxs.forEach((tk, idx) => {
      if (tk.i - lastDrawn >= minGap || idx === 0) {
        xTicks += `<text x="${xAt(tk.i).toFixed(1)}" y="${H - 6}" text-anchor="${idx === 0 ? 'start' : 'middle'}" font-size="9.5" fill="var(--sub)" font-family="var(--mono)">${tk.lbl}</text>`;
        lastDrawn = tk.i;
      }
    });
    if (n - 1 - lastDrawn > 16) {
      const ld = pts[n - 1].d || '';
      xTicks += `<text x="${xAt(n - 1).toFixed(1)}" y="${H - 6}" text-anchor="end" font-size="9.5" font-weight="700" fill="var(--text)" font-family="var(--mono)">${ld.slice(2, 4)}-${ld.slice(4, 6)}</text>`;
    }
  } else {
    const tickCount = Math.min(6, n);
    const tickSet = new Set();
    for (let t = 0; t < tickCount; t++) {
      tickSet.add(Math.round((t / Math.max(1, tickCount - 1)) * (n - 1)));
    }
    xTicks = Array.from(tickSet).sort((a, b) => a - b).map((i, idx, arr) => {
      const dStr = pts[i].d || '';
      const lbl = win === '1m' ? `${dStr.slice(4, 6)}-${dStr.slice(6, 8)}` : `${dStr.slice(2, 4)}-${dStr.slice(4, 6)}`;
      const anchor = idx === 0 ? 'start' : (idx === arr.length - 1 ? 'end' : 'middle');
      return `<text x="${xAt(i).toFixed(1)}" y="${H - 6}" text-anchor="${anchor}" font-size="9.5" fill="${idx === arr.length - 1 ? 'var(--text)' : 'var(--sub)'}" font-weight="${idx === arr.length - 1 ? '700' : '400'}" font-family="var(--mono)">${lbl}</text>`;
    }).join('');
  }

  const latestVal = pts[n - 1] && pts[n - 1][vKey] != null ? Number(pts[n - 1][vKey]) : null;
  const yLatest = latestVal != null ? yVol(latestVal) : null;
  const latestRefSvg = (yLatest != null && !isVol)
    ? `<line x1="${padL}" y1="${yLatest.toFixed(1)}" x2="${W - padR}" y2="${yLatest.toFixed(1)}" stroke="var(--brand)" stroke-width="1" stroke-dasharray="2.5,3" opacity="0.65" />`
      + (yLatest > botT + 15 && yLatest < botT + botH - 11
        ? `<text x="${padL - 5}" y="${(yLatest + 3).toFixed(1)}" text-anchor="end" font-size="8.8" font-weight="700" fill="var(--brand)" font-family="var(--mono)">今${_fmtWanYi(latestVal)}</text>`
        : '')
    : '';

  const freqLbl = isWeekly ? `${n}周 · 周频` : `${n}交易日`;
  const svg = `<div class="svg-tip-host">`
    + `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" aria-label="融资余额与市场成交量曲线">`
    + `<text x="${padL}" y="14" font-size="10.2" font-weight="700" fill="var(--purple)">● 上栏：沪深北融资余额曲线（亿元）</text>`
    + `<text x="${W - padR}" y="14" text-anchor="end" font-size="9.8" fill="var(--sub)">${fDate(pts[0].d)} ~ ${fDate(pts[n - 1].d)} (${freqLbl})</text>`
    + rzSvg
    + `<text x="${padL}" y="${botT - 9}" font-size="10.2" font-weight="700" fill="var(--text)">■ 下栏：全A${isWeekly ? '周日均' : ''}${isVol ? '成交量(亿股)' : '成交额(亿元)'} <tspan fill="var(--up)" font-weight="600">(红=超${maLLbl})</tspan></text>`
    + `<text x="${W - padR}" y="${botT - 9}" text-anchor="end" font-size="9.6" fill="var(--warn)">━ ${maSLbl}  <tspan fill="var(--teal)">┅ ${maLLbl}</tspan></text>`
    + `<line x1="${padL}" y1="${botT + botH}" x2="${W - padR}" y2="${botT + botH}" stroke="var(--border)" stroke-width="1" />`
    + `<text x="${padL - 5}" y="${botT + 8}" text-anchor="end" font-size="9.2" fill="var(--sub)" font-family="var(--mono)">${isVol ? vMax.toFixed(0) : _fmtWanYi(vMax)}</text>`
    + `<text x="${padL - 5}" y="${botT + botH}" text-anchor="end" font-size="9.2" fill="var(--sub)" font-family="var(--mono)">0</text>`
    + volBars
    + latestRefSvg
    + (ma20Path ? `<path d="${ma20Path}" fill="none" stroke="var(--teal)" stroke-width="1.35" stroke-dasharray="4,3" />` : '')
    + (ma5Path ? `<path d="${ma5Path}" fill="none" stroke="var(--warn)" stroke-width="${n > 300 ? '1.45' : '1.85'}" stroke-linejoin="round" />` : '')
    + xTicks
    + `<g class="xh-layer" style="display:none;pointer-events:none;"></g>`
    + `<rect class="xh-overlay" x="${padL}" y="${topT}" width="${plotW}" height="${botT + botH - topT}" fill="transparent" style="cursor:crosshair;" />`
    + `</svg><div class="svg-float-tip hidden"></div></div>`;

  const chgWin = win === '1m' ? sm.rzye_chg1m_yi : (win === '1y' ? sm.rzye_chg1y_yi : (win === '5y' ? sm.rzye_chg5y_yi : sm.rzye_chg10y_yi));
  const chgWinLbl = win === '1m' ? '1月变' : (win === '1y' ? '1年变' : (win === '5y' ? '5年变' : '10年变'));
  const rzPctWin = win === '5y' ? sm.rzye_pct_5y : (win === '10y' ? sm.rzye_pct_10y : sm.rzye_pct_1y);
  const rzPctLbl = win === '5y' ? '5年' : (win === '10y' ? '10年' : '1年');
  const amtWinAvg = win === '1m' ? sm.amt_avg_1m_yi : (win === '1y' ? sm.amt_avg_1y_yi : (win === '5y' ? sm.amt_avg_5y_yi : sm.amt_avg_10y_yi));
  const volWinAvg = win === '1m' ? sm.vol_avg_1m_yigu : (win === '1y' ? sm.vol_avg_1y_yigu : (win === '5y' ? sm.vol_avg_5y_yigu : sm.vol_avg_10y_yigu));
  const amtPctWin = win === '5y' ? sm.amt_pct_5y : (win === '10y' ? sm.amt_pct_10y : sm.amt_pct_1y);

  const html = _buildLiquidityToolbarHtml(win, hasIntraday, hasLong, isVol, isOverview)
    + (isOverview ? _buildVolRegimeStripHtml(lp, win) : '')
    + svg
    + `<div class="cycle-kv4" style="margin-top:8px;">`
    + `<div class="cycle-cell"><span>最新融资余额 (${fDate(sm.margin_date).slice(5)})</span><b style="color:var(--purple);">${_fmtWanYi(sm.rzye_yi)}</b><small>${chgWinLbl} ${chgWin != null ? (chgWin >= 0 ? '+' : '') + chgWin + '亿' : '—'} · ${rzPctLbl}${Math.round(rzPctWin || 0)}%分位</small></div>`
    + `<div class="cycle-cell"><span>融资买入 / 占成交比</span><b>${sm.rz_buy_ratio_pct != null ? sm.rz_buy_ratio_pct + '%' : '—'}</b><small>买入 ${sm.rzmre_yi ?? '—'}亿 · 10年${Math.round(sm.rzye_pct_10y || 0)}%分位</small></div>`
    + `<div class="cycle-cell"><span>最新全A成交额</span><b class="${(sm.amt_ratio_ma20 || 1) >= 1 ? 'up' : ''}">${_fmtWanYi(sm.amt_yi)}</b><small>${rzPctLbl}均 ${_fmtWanYi(amtWinAvg)}${amtPctWin != null ? ' · ' + Math.round(amtPctWin) + '%分位' : ''}</small></div>`
    + `<div class="cycle-cell"><span>最新全A成交量</span><b class="${(sm.vol_ratio_ma20 || 1) >= 1 ? 'up' : ''}">${sm.vol_yigu != null ? Number(sm.vol_yigu).toFixed(0) + '亿股' : '—'}</b><small>MA20比 ${sm.vol_ratio_ma20 ?? '—'}x · 窗口均 ${volWinAvg != null ? Number(volWinAvg).toFixed(0) + '亿股' : '—'}</small></div>`
    + `</div>`;

  const xhCfg = {
    W, H, padL, padR, topY: topT, botY: botT + botH, count: n, xAt, bandW: Math.max(3, bw + 2),
    markers: i => {
      const p = pts[i], out = [];
      if (p.rzye != null && isFinite(p.rzye)) out.push({ y: yRz(Number(p.rzye)), color: 'var(--purple)' });
      if (p[vKey] != null && isFinite(p[vKey])) out.push({ y: yVol(Number(p[vKey])), color: 'var(--warn)' });
      return out;
    },
    renderTip: i => {
      const p = pts[i];
      const gIdx = offset + i;
      const prevP = gIdx > 0 ? allPts[gIdx - 1] : null;
      const rzChg = (p.rzye != null && prevP && prevP.rzye != null) ? (Number(p.rzye) - Number(prevP.rzye)) : null;
      const buyRatio = (p.rzmre != null && p.amt && Number(p.amt) > 0) ? (Number(p.rzmre) / Number(p.amt) * 100) : null;
      const m5 = ma5Arr[i], m20 = ma20Arr[i];
      const tagRight = isWeekly ? (p.sh != null ? `周频 · 上证 ${p.sh}` : '周频') : (p.sh != null ? `上证 ${p.sh}` : '');
      return `<div class="tip-hd"><b>${isWeekly ? '截至 ' : ''}${fDate(p.d)}</b>${tagRight ? `<span>${tagRight}</span>` : ''}</div>`
        + `<div class="tip-row"><span>${isWeekly ? '周末融资余额' : '融资余额'}</span><b class="purple">${p.rzye != null ? _fmtWanYi(p.rzye) + ' (' + Number(p.rzye).toFixed(0) + '亿)' : '—'}</b></div>`
        + (rzChg != null ? `<div class="tip-row"><span>融资${isWeekly ? '周' : '日'}变动</span><b class="${rzChg >= 0 ? 'up' : 'down'}">${rzChg >= 0 ? '+' : ''}${rzChg.toFixed(1)}亿</b></div>` : '')
        + (p.rzmre != null ? `<div class="tip-row"><span>${isWeekly ? '周均' : ''}融资买入</span><b>${Number(p.rzmre).toFixed(0)}亿${buyRatio != null ? ' (' + buyRatio.toFixed(2) + '%)' : ''}</b></div>` : '')
        + `<div class="tip-row"><span>${isWeekly ? '周日均' : '全A'}成交额</span><b class="${!isVol ? 'warn' : ''}">${p.amt != null ? _fmtWanYi(p.amt) + ' (' + Number(p.amt).toFixed(0) + '亿)' : '—'}</b></div>`
        + `<div class="tip-row"><span>${isWeekly ? '周日均' : '全A'}成交量</span><b class="${isVol ? 'warn' : ''}">${p.vol != null ? Number(p.vol).toFixed(1) + '亿股' : '—'}</b></div>`
        + (m5 != null && m20 != null ? `<div class="tip-row"><span>${maSLbl} / ${maLLbl}</span><b class="teal">${isVol ? m5.toFixed(0) + '/' + m20.toFixed(0) + '亿股' : _fmtWanYi(m5) + '/' + _fmtWanYi(m20)}</b></div>` : '');
    }
  };

  return { html, xhCfg };
}

function renderMarketIntradayTurnover() {
  renderLiquidityPulse();
}

function renderLiquidityPulse() {
  const mc = STATE.data && STATE.data.market_cycle;
  const lp = mc && mc.liquidity_pulse;
  ['ovLiquidityCard', 'supplyLiquidityCard'].forEach(id => {
    const el = $(id);
    if (!el) return;
    if (!lp || !lp.ok || !(lp.series || []).length) {
      if (id === 'supplyLiquidityCard') el.classList.add('hidden');
      el.innerHTML = id === 'ovLiquidityCard' ? '<div class="empty">暂无融资余额与历史成交量数据</div>' : '';
      return;
    }
    el.classList.remove('hidden');
    const built = _buildLiquidityPulseBundle(lp, { isOverview: id === 'ovLiquidityCard' });
    el.innerHTML = built.html;
    const host = el.querySelector('.svg-tip-host');
    if (host && built.xhCfg) attachSvgCrosshair(host, built.xhCfg);
  });
}

/* ================= Tab 4 子页：🩸 一级半市场供给与抽血周期 ================= */
function renderSupplyCycle() {
  const mc = STATE.data && STATE.data.market_cycle;
  const es = mc && mc.equity_supply;
  const thermBox = $('supplyThermBox');
  if (!es || !es.ok) {
    if (thermBox) thermBox.innerHTML = '<b>🩸 市场股权供给与抽血周期</b>暂无数据，请先运行数据导出。';
    if ($('supplyTrendChart')) $('supplyTrendChart').innerHTML = '<div class="empty">暂无月度供给序列</div>';
    return;
  }
  const th = es.thermometer || {};
  const cm = es.current_month || {};
  const ytd = es.ytd || {};
  const un = es.unlocks || {};

  const has10y = th.total_pct_10y != null;
  const pctMain = Math.max(0, Math.min(100, Number(has10y ? th.total_pct_10y : (th.total_pct_5y || 0))));
  const pctTag = has10y ? `近10年 ${pctMain.toFixed(0)}% 分位（近5年 ${Math.round(th.total_pct_5y || 0)}% 分位）` : `近5年 ${pctMain.toFixed(0)}% 分位`;
  const pctShort = has10y ? '10年' : '5年';

  if (thermBox) {
    thermBox.className = 'guidance ' + (th.level === 'high' ? 'hot' : (th.level === 'low' ? 'cold' : 'warm'));
    const etfComp = th.broad_etf_20d_net_yi != null
      ? `<span class="pill ${th.broad_etf_20d_net_yi >= 0 ? 'up' : 'down'}">近20日宽基ETF净申购 ${th.broad_etf_20d_net_yi >= 0 ? '+' : ''}${th.broad_etf_20d_net_yi}亿</span>`
      : '';
    thermBox.innerHTML = `<b>${esc(th.label || '供给温度计')} · ${pctTag}（口径：IPO + 现金定增 + 重要股东净减持）</b>`
      + `<div>${esc(th.hint || '')}</div>`
      + `<div class="pill-row" style="margin:6px 0 0;">`
      + `<span class="pill">近3月月均总供给 <b>${th.total_roll3m_avg_yi ?? '—'}亿</b></span>`
      + `<span class="pill">本月迄今(${esc(cm.label || '')}) <b>${cm.total_supply_yi ?? '—'}亿</b></span>`
      + `<span class="pill warn">未来30天解禁 <b>${un.next_30d_yi ?? '—'}亿</b></span>`
      + etfComp
      + `</div>`;
  }

  if ($('supplyKpis')) {
    $('supplyKpis').innerHTML = [
      { cls: th.level === 'high' ? 'k-up' : (th.level === 'low' ? 'k-down' : 'k-warn'), lbl: '🧱 近3月月均总供给', val: `${th.total_roll3m_avg_yi ?? '—'}<span style="font-size:0.8125rem;">亿</span>`, sub: `${pctShort} ${pctMain.toFixed(0)}%分位 · 本月 ${cm.total_supply_yi ?? '—'}亿` },
      { cls: 'k-brand', lbl: `🚀 ${ytd.year || ''}年 IPO 募资`, val: `${ytd.ipo_funds_yi ?? '—'}<span style="font-size:0.8125rem;">亿</span>`, sub: `${ytd.ipo_count ?? 0}家 · 3M月均${th.ipo_roll3m_avg_yi ?? '—'}亿(${pctShort}${Math.round(has10y ? (th.ipo_pct_10y || 0) : (th.ipo_pct_5y || 0))}%)` },
      { cls: 'k-purple', lbl: `💼 ${ytd.year || ''}年 现金定增`, val: `${ytd.seo_cash_yi ?? '—'}<span style="font-size:0.8125rem;">亿</span>`, sub: `${ytd.seo_cash_count ?? 0}笔 · 另资产重组 ${ytd.seo_asset_yi ?? 0}亿` },
      { cls: 'k-up', lbl: `📉 ${ytd.year || ''}年 股东净减持`, val: `<span class="${pCls(ytd.net_reduce_yi)}">${Number(ytd.net_reduce_yi || 0) >= 0 ? '+' : ''}${ytd.net_reduce_yi ?? '—'}</span><span style="font-size:0.8125rem;">亿</span>`, sub: `减${ytd.reduce_yi ?? 0} / 增${ytd.increase_yi ?? 0} · 30天解禁${un.next_30d_yi ?? 0}亿` }
    ].map(k => `<div class="kpi ${k.cls}" style="cursor:default;"><div class="kpi-lbl">${k.lbl}</div><div class="kpi-val" style="font-size:1.125rem;">${k.val}</div><div class="kpi-sub">${k.sub}</div></div>`).join('');
  }
  renderLiquidityPulse();

  // 月度趋势 SVG 图（支持近1年/3年/5年/10年 + 堆叠/单项切换）
  const allM = es.monthly || [];
  const winN = Number(STATE.supplyWin || 60);
  const pts = allM.slice(-Math.min(allM.length, winN));
  const met = STATE.supplyMetric || 'total';
  const medSpanLbl = allM.length > 66 ? '10年' : '5年';
  if ($('supplyChartMeta')) {
    $('supplyChartMeta').textContent = pts.length ? `${pts[0].label} ~ ${pts[pts.length - 1].label} (${pts.length}个月)` : '';
  }

  const chartEl = $('supplyTrendChart');
  if (chartEl && pts.length >= 2) {
    const W = 680, H = 232, padL = 44, padR = 14, padT = 26, padB = 26;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const n = pts.length;
    const step = plotW / n;
    const bw = Math.max(2.6, Math.min(22, step * (n > 80 ? 0.76 : 0.68)));
    const xAt = i => padL + step * (i + 0.5);

    const getVal = p => met === 'ipo' ? Number(p.ipo_funds_yi || 0)
      : (met === 'seo_cash' ? Number(p.seo_cash_yi || 0)
      : (met === 'net_reduce' ? Number(p.net_reduce_yi || 0) : Number(p.total_supply_yi || 0)));

    const vals = pts.map(getVal);
    // 全样本（10年/5年）中位数参考线
    const allVals = allM.map(getVal).slice().sort((a, b) => a - b);
    const med5y = allVals.length ? allVals[Math.floor(allVals.length / 2)] : 0;

    let maxV = Math.max(100, med5y * 1.2);
    let minV = 0;
    pts.forEach((p, i) => {
      if (met === 'total') {
        const posTop = Math.max(0, Number(p.ipo_funds_yi || 0)) + Math.max(0, Number(p.seo_cash_yi || 0)) + Math.max(0, Number(p.net_reduce_yi || 0));
        const negBot = Math.min(0, Number(p.net_reduce_yi || 0));
        if (posTop > maxV) maxV = posTop;
        if (negBot < minV) minV = negBot;
      } else {
        if (vals[i] > maxV) maxV = vals[i];
        if (vals[i] < minV) minV = vals[i];
      }
    });
    maxV *= 1.1;
    if (minV < 0) minV *= 1.15;
    const span = Math.max(1, maxV - minV);
    const yAt = v => padT + ((maxV - v) / span) * plotH;
    const zeroY = yAt(0);
    const medY = yAt(med5y);

    // 3 个月滚动均线
    const ma3Pts = vals.map((_, i) => {
      const sl = vals.slice(Math.max(0, i - 2), i + 1);
      const avg = sl.reduce((a, b) => a + b, 0) / sl.length;
      return `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(avg).toFixed(1)}`;
    }).join(' ');

    let barsSvg = '';
    pts.forEach((p, i) => {
      const cx = xAt(i), bx = cx - bw / 2;
      if (met === 'total') {
        const ipo = Math.max(0, Number(p.ipo_funds_yi || 0));
        const seo = Math.max(0, Number(p.seo_cash_yi || 0));
        const red = Number(p.net_reduce_yi || 0);
        const tip = `${p.label} | 总净供给 ${p.total_supply_yi}亿 | IPO ${p.ipo_funds_yi}亿(${p.ipo_count}家) | 现金定增 ${p.seo_cash_yi}亿 | 净减持 ${p.net_reduce_yi}亿`;
        let curTop = 0;
        if (ipo > 0) {
          const y1 = yAt(curTop + ipo), y0 = yAt(curTop);
          barsSvg += `<rect x="${bx.toFixed(1)}" y="${y1.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, y0 - y1).toFixed(1)}" fill="var(--brand)" opacity="0.88"><title>${tip}</title></rect>`;
          curTop += ipo;
        }
        if (seo > 0) {
          const y1 = yAt(curTop + seo), y0 = yAt(curTop);
          barsSvg += `<rect x="${bx.toFixed(1)}" y="${y1.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, y0 - y1).toFixed(1)}" fill="var(--purple)" opacity="0.84"><title>${tip}</title></rect>`;
          curTop += seo;
        }
        if (red > 0) {
          const y1 = yAt(curTop + red), y0 = yAt(curTop);
          barsSvg += `<rect x="${bx.toFixed(1)}" y="${y1.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, y0 - y1).toFixed(1)}" fill="var(--up)" opacity="0.82"><title>${tip}</title></rect>`;
        } else if (red < 0) {
          const y1 = yAt(red);
          barsSvg += `<rect x="${bx.toFixed(1)}" y="${zeroY.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, y1 - zeroY).toFixed(1)}" fill="var(--down)" opacity="0.85"><title>${tip}</title></rect>`;
        }
      } else {
        const v = vals[i];
        const col = met === 'ipo' ? 'var(--brand)' : (met === 'seo_cash' ? 'var(--purple)' : (v >= 0 ? 'var(--up)' : 'var(--down)'));
        const y1 = yAt(Math.max(0, v)), y2 = yAt(Math.min(0, v));
        const tip = `${p.label} | ${met === 'ipo' ? 'IPO ' + p.ipo_funds_yi + '亿(' + p.ipo_count + '家)' : (met === 'seo_cash' ? '现金定增 ' + p.seo_cash_yi + '亿(' + p.seo_cash_count + '笔)' : '股东净减持 ' + p.net_reduce_yi + '亿(减' + p.reduce_yi + '/增' + p.increase_yi + ')')}`;
        barsSvg += `<rect x="${bx.toFixed(1)}" y="${y1.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1.2, y2 - y1).toFixed(1)}" rx="1.8" fill="${col}" opacity="0.84"><title>${tip}</title></rect>`;
      }
    });

    let xTicks = '';
    if (n > 66) {
      let lastX = -99;
      pts.forEach((p, i) => {
        if (String(p.ym || '').endsWith('01') || i === 0) {
          if (i - lastX >= 9 || i === 0) {
            xTicks += `<text x="${xAt(i).toFixed(1)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : 'middle'}" font-size="9.5" fill="var(--sub)" font-family="var(--mono)">${String(p.label || '').slice(0, 4)}</text>`;
            lastX = i;
          }
        }
      });
      if (n - 1 - lastX >= 7) {
        xTicks += `<text x="${xAt(n - 1).toFixed(1)}" y="${H - 6}" text-anchor="end" font-size="9.5" font-weight="700" fill="var(--text)" font-family="var(--mono)">${pts[n - 1].label.slice(2)}</text>`;
      }
    } else {
      const tickStep = Math.max(1, Math.ceil(n / 7));
      for (let i = 0; i < n; i += tickStep) {
        xTicks += `<text x="${xAt(i).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="9.5" fill="var(--sub)" font-family="var(--mono)">${pts[i].label.slice(2)}</text>`;
      }
      if ((n - 1) % tickStep !== 0 && n > 2) {
        xTicks += `<text x="${xAt(n - 1).toFixed(1)}" y="${H - 6}" text-anchor="end" font-size="9.5" font-weight="700" fill="var(--text)" font-family="var(--mono)">${pts[n - 1].label.slice(2)}</text>`;
      }
    }

    const legendHtml = met === 'total'
      ? `<div class="supply-legend"><span><b style="color:var(--brand);">■</b> IPO首发</span><span><b style="color:var(--purple);">■</b> 现金定增</span><span><b style="color:var(--up);">■</b> 股东净减持(负值绿色=净增持)</span><span><b style="color:var(--warn);">━</b> 3月滚动均线</span><span><b style="color:var(--sub);">┅</b> ${medSpanLbl}中位数(${med5y.toFixed(0)}亿)</span></div>`
      : `<div class="supply-legend"><span><b style="color:var(--warn);">━</b> 3月滚动均线</span><span><b style="color:var(--sub);">┅</b> ${medSpanLbl}月度中位数 ${med5y.toFixed(0)} 亿元</span></div>`;

    chartEl.innerHTML = legendHtml
      + `<div class="svg-tip-host"><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" aria-label="A股月度股权供给周期">`
      + `<line x1="${padL}" y1="${padT}" x2="${W - padR}" y2="${padT}" stroke="var(--border)" stroke-width="0.7" stroke-dasharray="2,3" />`
      + `<line x1="${padL}" y1="${zeroY.toFixed(1)}" x2="${W - padR}" y2="${zeroY.toFixed(1)}" stroke="var(--border-strong)" stroke-width="1" />`
      + `<line x1="${padL}" y1="${medY.toFixed(1)}" x2="${W - padR}" y2="${medY.toFixed(1)}" stroke="var(--sub)" stroke-width="1" stroke-dasharray="4,3" opacity="0.75" />`
      + `<text x="${padL - 4}" y="${padT + 8}" text-anchor="end" font-size="9.5" fill="var(--sub)" font-family="var(--mono)">${Math.round(maxV)}亿</text>`
      + `<text x="${padL - 4}" y="${(zeroY + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="var(--sub)" font-family="var(--mono)">0</text>`
      + (minV < -5 ? `<text x="${padL - 4}" y="${padT + plotH}" text-anchor="end" font-size="9.5" fill="var(--down)" font-family="var(--mono)">${Math.round(minV)}亿</text>` : '')
      + `<text x="${W - padR - 2}" y="${(medY - 3).toFixed(1)}" text-anchor="end" font-size="9.2" fill="var(--sub)" font-family="var(--mono)">${medSpanLbl}中位 ${med5y.toFixed(0)}亿</text>`
      + barsSvg
      + `<path d="${ma3Pts}" fill="none" stroke="var(--warn)" stroke-width="2" stroke-linejoin="round" />`
      + xTicks
      + `<g class="xh-layer" style="display:none;pointer-events:none;"></g>`
      + `<rect class="xh-overlay" x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="transparent" style="cursor:crosshair;" />`
      + `</svg><div class="svg-float-tip hidden"></div></div>`;

    const supHost = chartEl.querySelector('.svg-tip-host');
    if (supHost) {
      attachSvgCrosshair(supHost, {
        W, H, padL, padR, topY: padT, botY: padT + plotH, count: n, xAt, bandW: Math.max(6, bw + 3),
        markers: i => [{ y: yAt(vals[i]), color: 'var(--warn)' }],
        renderTip: i => {
          const p = pts[i];
          const sl = vals.slice(Math.max(0, i - 2), i + 1);
          const ma3v = sl.reduce((a, b) => a + b, 0) / sl.length;
          return `<div class="tip-hd"><b>${esc(p.label)}</b><span>月度供给</span></div>`
            + `<div class="tip-row"><span>总净供给</span><b class="warn">${p.total_supply_yi}亿</b></div>`
            + `<div class="tip-row"><span>IPO首发</span><b class="brand">${p.ipo_funds_yi}亿 (${p.ipo_count}家)</b></div>`
            + `<div class="tip-row"><span>现金定增</span><b class="purple">${p.seo_cash_yi}亿 (${p.seo_cash_count}笔)</b></div>`
            + (p.seo_asset_yi > 0 ? `<div class="tip-row"><span>资产重组(不计抽血)</span><b>${p.seo_asset_yi}亿</b></div>` : '')
            + `<div class="tip-row"><span>股东净减持</span><b class="${Number(p.net_reduce_yi) >= 0 ? 'up' : 'down'}">${Number(p.net_reduce_yi) >= 0 ? '+' : ''}${p.net_reduce_yi}亿</b></div>`
            + `<div class="tip-row"><span>3月滚动均值</span><b>${ma3v.toFixed(1)}亿</b></div>`;
        }
      });
    }

    const avgWin = vals.reduce((a, b) => a + b, 0) / vals.length;
    const peakV = Math.max(...vals);
    const peakP = pts[vals.indexOf(peakV)];
    const minVal = Math.min(...vals);
    const minP = pts[vals.indexOf(minVal)];
    if ($('supplyChartStats')) {
      $('supplyChartStats').innerHTML =
        `<div class="stat-pill"><span>窗口月均</span><b class="mono">${avgWin.toFixed(1)} 亿</b></div>`
        + `<div class="stat-pill"><span>窗口峰值 (${peakP.label})</span><b class="mono up">${peakV.toFixed(1)} 亿</b></div>`
        + `<div class="stat-pill"><span>窗口低谷 (${minP.label})</span><b class="mono down">${minVal.toFixed(1)} 亿</b></div>`;
    }
  }

  // 近 5 年年度供给总账表
  if ($('supplyAnnualWrap')) {
    const ann = es.annual || [];
    const rowsHtml = ann.map(a =>
      `<tr><td><b>${esc(a.year)}年</b></td>`
      + `<td class="mono">${a.ipo_funds_yi}亿 <span class="sub">(${a.ipo_count}家)</span></td>`
      + `<td class="mono">${a.seo_cash_yi}亿 <span class="sub">(+${a.seo_asset_yi}重组)</span></td>`
      + `<td class="mono ${pCls(a.net_reduce_yi)}">${a.net_reduce_yi >= 0 ? '+' : ''}${a.net_reduce_yi}亿</td>`
      + `<td class="mono"><b>${a.total_supply_yi}亿</b></td></tr>`
    ).join('');
    $('supplyAnnualWrap').innerHTML = `<table class="bt-tbl"><thead><tr><th>年份</th><th>IPO募资(家数)</th><th>现金定增(+资产重组)</th><th>股东净减持</th><th>年度总净供给</th></tr></thead><tbody>${rowsHtml}</tbody></table>`;
  }

  // 近期明细切换（支持清爽单行对比榜 & 单列详单卡）
  const det = STATE.supplyDetail || 'ipo';
  const detEl = $('supplyDetailList');
  if (!detEl) return;
  const useTable = STATE.listViewMode !== 'card';
  detEl.className = useTable ? 'clean-tbl-host' : 'card-grid-2';
  if (det === 'ipo') {
    const list = es.recent_ipos || [];
    if ($('supplyDetailMeta')) $('supplyDetailMeta').textContent = `最新 ${list.length} 只申购/上市新股`;
    detEl.innerHTML = !list.length ? '<div class="empty">暂无近期IPO记录</div>' : (useTable
      ? `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>#</th><th>新股名称 / 代码</th><th>板块 / 行业</th><th>申购 / 上市日</th><th>发行价(PE)</th><th>首发募资</th><th>操作</th></tr></thead><tbody>`
        + list.map((x, i) => `<tr onclick="openChartDrawer('${_jsArg(x.code6)}','${_jsArg(x.name)}','${_jsArg(x.ts_code)}',null)">`
          + `<td class="mono sub">${i + 1}</td>`
          + `<td><b class="tbl-nm">${esc(x.name)}</b> <span class="mono sub">${x.code6}</span></td>`
          + `<td><span class="badge b-brand" style="margin-left:0;">${esc(x.board)}</span> <span class="sub">${esc(x.industry || '')}</span></td>`
          + `<td class="mono sub">${fDate(x.ipo_date)}${x.issue_date ? ' / ' + fDate(x.issue_date) : ''}</td>`
          + `<td class="mono">¥${x.price ?? '—'}${x.pe ? ` (${x.pe}x)` : ''}</td>`
          + `<td class="mono"><b>${x.funds_yi}亿</b></td>`
          + `<td onclick="event.stopPropagation()"><button class="chart-btn" onclick="openChartDrawer('${_jsArg(x.code6)}','${_jsArg(x.name)}','${_jsArg(x.ts_code)}',null)">📈K线</button></td>`
          + `</tr>`).join('') + `</tbody></table></div>`
      : list.map((x, i) =>
          `<div class="scard"><div class="scard-body">`
          + `<div class="sc-row1"><div class="sc-left"><span class="sc-rank ${i < 3 ? 'top3' : ''}">${i + 1}</span>`
          + `<span class="sc-name clickable-title" onclick="openChartDrawer('${_jsArg(x.code6)}','${_jsArg(x.name)}','${_jsArg(x.ts_code)}',null)">${esc(x.name)}</span><span class="sc-code">${x.code6}</span>`
          + `<span class="badge b-brand">${esc(x.board)}</span>${x.industry ? `<span class="badge" style="background:var(--surface-2);color:var(--sub);">${esc(x.industry)}</span>` : ''}`
          + `<div class="sub" style="font-size:0.78125rem;margin-top:3px;">申购 ${fDate(x.ipo_date)}${x.issue_date ? ' · 上市 ' + fDate(x.issue_date) : ''} · 发行价 ¥${x.price ?? '—'}${x.pe ? ' · PE ' + x.pe + 'x' : ''}</div></div>`
          + `<div class="sc-right"><div class="sc-amt">${x.funds_yi}亿</div><div class="sub" style="font-size:0.78125rem;">首发募资</div></div></div>`
          + `<div class="sc-row2"><span class="sub">Tushare 首发数据</span>${qLinks(x.code6, '', x.name)}</div>`
          + `</div></div>`
        ).join(''));
  } else if (det === 'seo') {
    const list = es.recent_seos || [];
    if ($('supplyDetailMeta')) $('supplyDetailMeta').textContent = `最新 ${list.length} 笔定增实施`;
    detEl.innerHTML = !list.length ? '<div class="empty">暂无近期定增实施记录</div>' : (useTable
      ? `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>#</th><th>公司名称 / 代码</th><th>定增类型 / 行业</th><th>发行 / 上市日</th><th>增发价</th><th>实际募资</th><th>操作</th></tr></thead><tbody>`
        + list.map((x, i) => `<tr onclick="openChartDrawer('${_jsArg(x.code6)}','${_jsArg(x.name)}','${_jsArg(x.ts_code)}',null)">`
          + `<td class="mono sub">${i + 1}</td>`
          + `<td><b class="tbl-nm">${esc(x.name)}</b> <span class="mono sub">${x.code6}</span></td>`
          + `<td><span class="badge ${x.is_asset_deal ? 'b-warn' : 'b-purple'}" style="margin-left:0;">${esc(x.kind)}</span> <span class="sub">${esc(x.industry || '')}</span></td>`
          + `<td class="mono sub">${fDate(x.issue_date)}${x.listing_date ? ' / ' + fDate(x.listing_date) : ''}</td>`
          + `<td class="mono">¥${x.price ?? '—'}</td>`
          + `<td class="mono"><b>${x.funds_yi}亿</b></td>`
          + `<td onclick="event.stopPropagation()"><button class="chart-btn" onclick="openChartDrawer('${_jsArg(x.code6)}','${_jsArg(x.name)}','${_jsArg(x.ts_code)}',null)">📈K线</button></td>`
          + `</tr>`).join('') + `</tbody></table></div>`
      : list.map((x, i) =>
          `<div class="scard"><div class="scard-body">`
          + `<div class="sc-row1"><div class="sc-left"><span class="sc-rank ${i < 3 ? 'top3' : ''}">${i + 1}</span>`
          + `<span class="sc-name clickable-title" onclick="openChartDrawer('${_jsArg(x.code6)}','${_jsArg(x.name)}','${_jsArg(x.ts_code)}',null)">${esc(x.name)}</span><span class="sc-code">${x.code6}</span>`
          + `<span class="badge ${x.is_asset_deal ? 'b-warn' : 'b-purple'}">${esc(x.kind)}</span>${x.industry ? `<span class="badge" style="background:var(--surface-2);color:var(--sub);">${esc(x.industry)}</span>` : ''}`
          + `<div class="sub" style="font-size:0.78125rem;margin-top:3px;">发行 ${fDate(x.issue_date)}${x.listing_date ? ' · 上市 ' + fDate(x.listing_date) : ''} · 增发价 ¥${x.price ?? '—'} · ${esc(x.issue_way || '')}</div></div>`
          + `<div class="sc-right"><div class="sc-amt">${x.funds_yi}亿</div><div class="sub" style="font-size:0.78125rem;">实际募资</div></div></div>`
          + `<div class="sc-row2"><span class="sub">${x.is_asset_deal ? '非现金换股/购买资产（不计入抽血）' : '现金认购（计入股权供给）'}</span>${qLinks(x.code6, '', x.name)}</div>`
          + `</div></div>`
        ).join(''));
  } else if (det === 'reduce' || det === 'increase') {
    const isInc = det === 'increase';
    const list = isInc ? (es.recent_increases || []) : (es.recent_reduces || []);
    if ($('supplyDetailMeta')) $('supplyDetailMeta').textContent = `近30日重要股东${isInc ? '增持' : '减持'}金额 Top ${list.length}`;
    detEl.innerHTML = !list.length ? `<div class="empty">近30日暂无大额${isInc ? '增持' : '减持'}记录</div>` : (useTable
      ? `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>#</th><th>公司名称 / 代码</th><th>所属行业</th><th>股东摘要</th><th>最新公告日</th><th>${isInc ? '增持金额' : '减持金额'} (占股本)</th><th>操作</th></tr></thead><tbody>`
        + list.map((x, i) => `<tr onclick="openChartDrawer('${_jsArg(x.code6)}','${_jsArg(x.name)}','${_jsArg(x.ts_code)}',null)">`
          + `<td class="mono sub">${i + 1}</td>`
          + `<td><b class="tbl-nm">${esc(x.name)}</b> <span class="mono sub">${x.code6}</span></td>`
          + `<td class="sub">${esc(x.industry || '—')}</td>`
          + `<td class="wrap-cell sub">${esc(x.holder_brief || '重要股东')}</td>`
          + `<td class="mono sub">${fDate(x.latest_date)}</td>`
          + `<td class="mono ${isInc ? 'down' : 'up'}"><b>${x.amount_yi}亿</b> (${x.ratio_pct}%)</td>`
          + `<td onclick="event.stopPropagation()"><button class="chart-btn" onclick="openChartDrawer('${_jsArg(x.code6)}','${_jsArg(x.name)}','${_jsArg(x.ts_code)}',null)">📈K线</button></td>`
          + `</tr>`).join('') + `</tbody></table></div>`
      : list.map((x, i) =>
          `<div class="scard"><div class="scard-body">`
          + `<div class="sc-row1"><div class="sc-left"><span class="sc-rank ${i < 3 ? 'top3' : ''}">${i + 1}</span>`
          + `<span class="sc-name clickable-title" onclick="openChartDrawer('${_jsArg(x.code6)}','${_jsArg(x.name)}','${_jsArg(x.ts_code)}',null)">${esc(x.name)}</span><span class="sc-code">${x.code6}</span>`
          + `${x.industry ? `<span class="badge" style="background:var(--surface-2);color:var(--sub);">${esc(x.industry)}</span>` : ''}`
          + `<div class="sub" style="font-size:0.78125rem;margin-top:3px;">${esc(x.holder_brief || '重要股东')} · 公告 ${fDate(x.latest_date)}</div></div>`
          + `<div class="sc-right"><div class="sc-amt ${isInc ? 'down' : 'up'}">${x.amount_yi}亿</div><div class="sub mono" style="font-size:0.78125rem;">约占 ${x.ratio_pct}%</div></div></div>`
          + `<div class="sc-row2"><span class="sub">仅计有价市场交易 · 已去重并剔除无偿划转/可交债过户</span>${qLinks(x.code6, '', x.name)}</div>`
          + `</div></div>`
        ).join(''));
  } else if (det === 'unlock') {
    const list = un.top_30d || [];
    if ($('supplyDetailMeta')) $('supplyDetailMeta').textContent = `未来30天合计解禁 ${un.next_30d_yi ?? 0}亿 (${un.next_30d_stock_count ?? 0}股)`;
    detEl.innerHTML = !list.length ? '<div class="empty">未来30天暂无大额限售解禁</div>' : (useTable
      ? `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>#</th><th>公司名称 / 代码</th><th>解禁类型 / 行业</th><th>解禁日期</th><th>占总股本比例</th><th>估算解禁市值</th><th>操作</th></tr></thead><tbody>`
        + list.map((x, i) => `<tr onclick="openChartDrawer('${_jsArg(x.code6)}','${_jsArg(x.name)}','${_jsArg(x.ts_code)}',null)">`
          + `<td class="mono sub">${i + 1}</td>`
          + `<td><b class="tbl-nm">${esc(x.name)}</b> <span class="mono sub">${x.code6}</span></td>`
          + `<td><span class="badge b-warn" style="margin-left:0;">${esc(x.share_type || '限售解禁')}</span> <span class="sub">${esc(x.industry || '')}</span></td>`
          + `<td class="mono"><b>${fDate(x.float_date)}</b></td>`
          + `<td class="mono">${x.float_ratio_pct}%</td>`
          + `<td class="mono up"><b>${x.est_mv_yi}亿</b></td>`
          + `<td onclick="event.stopPropagation()"><button class="chart-btn" onclick="openChartDrawer('${_jsArg(x.code6)}','${_jsArg(x.name)}','${_jsArg(x.ts_code)}',null)">📈K线</button></td>`
          + `</tr>`).join('') + `</tbody></table></div>`
      : list.map((x, i) =>
          `<div class="scard"><div class="scard-body">`
          + `<div class="sc-row1"><div class="sc-left"><span class="sc-rank ${i < 3 ? 'top3' : ''}">${i + 1}</span>`
          + `<span class="sc-name clickable-title" onclick="openChartDrawer('${_jsArg(x.code6)}','${_jsArg(x.name)}','${_jsArg(x.ts_code)}',null)">${esc(x.name)}</span><span class="sc-code">${x.code6}</span>`
          + `<span class="badge b-warn">${esc(x.share_type || '限售解禁')}</span>${x.industry ? `<span class="badge" style="background:var(--surface-2);color:var(--sub);">${esc(x.industry)}</span>` : ''}`
          + `<div class="sub" style="font-size:0.78125rem;margin-top:3px;">解禁日 <b>${fDate(x.float_date)}</b> · 占总股本约 <b class="mono">${x.float_ratio_pct}%</b></div></div>`
          + `<div class="sc-right"><div class="sc-amt up">${x.est_mv_yi}亿</div><div class="sub" style="font-size:0.78125rem;">估算市值</div></div></div>`
          + `<div class="sc-row2"><span class="sub">提示：解禁不等于立即减持，警惕高比例首解</span>${qLinks(x.code6, '', x.name)}</div>`
          + `</div></div>`
        ).join(''));
  }
}

/* ================= Tab 2 子页 3：📊 全A及申万31个一级行业盈利周期 ================= */
function setEarnSort(s) {
  STATE.earnSort = s || 'score';
  if ($('earnSortRow')) {
    $('earnSortRow').querySelectorAll('[data-esort2]').forEach(b => b.classList.toggle('active', b.dataset.esort2 === STATE.earnSort));
  }
  renderIndustryEarnings();
}

function renderIndustryEarnings() {
  const mc = STATE.data && STATE.data.market_cycle;
  const ie = mc && mc.industry_earnings;
  if (!ie || !ie.ok) {
    if ($('earnList')) $('earnList').innerHTML = '<div class="empty">暂无行业盈利周期数据</div>';
    return;
  }
  const sm = ie.summary || {};
  const qs = ie.macro_quarters || [];
  const rowsAll = ie.industries || [];

  if ($('earnKpis')) {
    $('earnKpis').innerHTML = [
      { cls: (sm.ex_fin_oil_np_yoy || 0) >= 0 ? 'k-up' : 'k-down', lbl: `📊 ${sm.latest_label} 非金融归母YoY`, val: `<span class="${pCls(sm.ex_fin_oil_np_yoy)}">${fPct(sm.ex_fin_oil_np_yoy)}</span>`, sub: `全A ${fPct(sm.all_a_np_yoy)} · ${esc(sm.cycle_stage || '')}` },
      { cls: (sm.ex_fin_oil_accel_pp || 0) >= 0 ? 'k-up' : 'k-brand', lbl: '⚡ 单季净利 & 加速', val: `<span class="${pCls(sm.ex_fin_oil_sq_np_yoy)}">${fPct(sm.ex_fin_oil_sq_np_yoy)}</span>`, sub: `较上季 ${sm.ex_fin_oil_accel_pp != null ? (sm.ex_fin_oil_accel_pp >= 0 ? '+' : '') + sm.ex_fin_oil_accel_pp + 'pp' : '—'} · 营收 ${fPct(sm.ex_fin_oil_rev_yoy)}` },
      { cls: 'k-purple', lbl: '💎 非金融 ROE(TTM)', val: `${sm.ex_fin_oil_roe_ttm ?? '—'}<span style="font-size:0.8125rem;">%</span>`, sub: `全A ${sm.all_a_roe_ttm ?? '—'}% · 毛利 ${sm.ex_fin_oil_gm_chg_pp != null ? (sm.ex_fin_oil_gm_chg_pp >= 0 ? '+' : '') + sm.ex_fin_oil_gm_chg_pp + 'pp' : '—'}` },
      { cls: 'k-warn', lbl: '🔥 戴维斯双击 / 拐点', val: `<span class="up">${sm.davis_count ?? 0}</span><span class="sub" style="font-size:0.8125rem;"> / ${sm.inflection_count ?? 0}</span>`, sub: `正增长 ${sm.pos_growth_industries ?? 0}/${sm.industry_count ?? 31} 行业 · 估值驱动 ${sm.valuation_count ?? 0}` }
    ].map(k => `<div class="kpi ${k.cls}" style="cursor:default;"><div class="kpi-lbl">${k.lbl}</div><div class="kpi-val" style="font-size:1.125rem;">${k.val}</div><div class="kpi-sub">${k.sub}</div></div>`).join('');
  }

  // 全A宏观盈利周期 SVG 图（支持 近3年12季 / 近5年20季 / 近10年40季 切换）
  const winQ = Number(STATE.earnWin || 20);
  const allQs = qs;
  const viewQs = allQs.slice(-Math.min(allQs.length, winQ));
  const scope = STATE.earnScope || 'ex_fin_oil';
  const mode = STATE.earnMode || 'np_roe';
  if ($('earnMacroMeta') && viewQs.length) {
    $('earnMacroMeta').textContent = `${viewQs[0].label} ~ ${viewQs[viewQs.length - 1].label} (${viewQs.length}季 · 移动光标查每季明细)`;
  }
  const mChart = $('earnMacroChart');
  if (mChart && viewQs.length >= 3) {
    const W = 680, H = 224, padL = 44, padR = 44, padT = 26, padB = 26;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const n = viewQs.length;
    const step = plotW / n;
    const bw = Math.max(5.5, Math.min(26, step * (n > 24 ? 0.68 : 0.56)));
    const xAt = i => padL + step * (i + 0.5);

    const barKey = mode === 'sq_rev' ? 'sq_np_yoy' : 'np_yoy';
    const lineKey = mode === 'sq_rev' ? 'rev_yoy' : 'roe_ttm';
    const barLbl = mode === 'sq_rev' ? '单季归母净利YoY(左轴柱)' : '累计归母净利YoY(左轴柱)';
    const lineLbl = mode === 'sq_rev' ? '累计营收YoY(右轴折线)' : '汇总ROE(TTM)(右轴折线)';

    const bVals = viewQs.map(q => Number((q[scope] || {})[barKey] || 0));
    const lVals = viewQs.map(q => {
      const v = (q[scope] || {})[lineKey];
      return v == null ? null : Number(v);
    });

    const bMax = Math.max(10, ...bVals) * 1.18;
    const bMin = Math.min(-10, ...bVals) * 1.18;
    const yBar = v => padT + ((bMax - v) / Math.max(1, bMax - bMin)) * plotH;
    const zeroY = yBar(0);

    const validL = lVals.filter(v => v != null);
    const lMaxRaw = validL.length ? Math.max(...validL) : 12;
    const lMinRaw = validL.length ? Math.min(...validL) : 4;
    const lPad = Math.max(1.2, (lMaxRaw - lMinRaw) * 0.22);
    const lMax = lMaxRaw + lPad, lMin = lMinRaw - lPad;
    const yLine = v => padT + ((lMax - v) / Math.max(0.5, lMax - lMin)) * plotH;

    let bars = '', dots = '', linePath = '', xTicks = '';
    const dotR = n > 24 ? 2.1 : 3.2;
    viewQs.forEach((q, i) => {
      const bv = bVals[i], lv = lVals[i];
      const cx = xAt(i), bx = cx - bw / 2;
      const y1 = yBar(Math.max(0, bv)), y2 = yBar(Math.min(0, bv));
      const col = bv >= 0 ? 'var(--up)' : 'var(--down)';
      const scObj = q[scope] || {};
      const tip = `${q.label} | 归母YoY ${fPct(scObj.np_yoy)} | 单季YoY ${fPct(scObj.sq_np_yoy)} | 营收YoY ${fPct(scObj.rev_yoy)} | ROE ${scObj.roe_ttm ?? '—'}%`;
      bars += `<rect x="${bx.toFixed(1)}" y="${y1.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1.5, y2 - y1).toFixed(1)}" rx="${n > 24 ? 1.4 : 2.5}" fill="${col}" opacity="0.72"><title>${tip}</title></rect>`;
      const valY = bv >= 0 ? (y1 - 4) : (y2 + 10);
      if (i === n - 1 || (n <= 14 && i % 2 === 1)) {
        bars += `<text x="${cx.toFixed(1)}" y="${valY.toFixed(1)}" text-anchor="${i === n - 1 ? 'end' : 'middle'}" font-size="9.2" font-weight="700" font-family="var(--mono)" fill="${col}">${bv >= 0 ? '+' : ''}${bv.toFixed(1)}%</text>`;
      }
      if (lv != null) {
        const ly = yLine(lv);
        linePath += `${linePath ? 'L' : 'M'}${cx.toFixed(1)},${ly.toFixed(1)} `;
        dots += `<circle cx="${cx.toFixed(1)}" cy="${ly.toFixed(1)}" r="${dotR}" fill="var(--brand)" stroke="var(--surface)" stroke-width="${n > 24 ? 1.0 : 1.4}"><title>${tip}</title></circle>`;
      }
      if (n <= 14) {
        xTicks += `<text x="${cx.toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="9.5" fill="${i === n - 1 ? 'var(--text)' : 'var(--sub)'}" font-weight="${i === n - 1 ? '700' : '400'}" font-family="var(--mono)">${q.label.slice(2)}</text>`;
      } else if (n <= 24) {
        if (i % 2 === 0 || i === n - 1) {
          xTicks += `<text x="${cx.toFixed(1)}" y="${H - 6}" text-anchor="${i === n - 1 ? 'end' : 'middle'}" font-size="9.3" fill="${i === n - 1 ? 'var(--text)' : 'var(--sub)'}" font-weight="${i === n - 1 ? '700' : '400'}" font-family="var(--mono)">${q.label.slice(2)}</text>`;
        }
      } else {
        if (String(q.label || '').endsWith('Q1') || i === 0) {
          xTicks += `<text x="${cx.toFixed(1)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : 'middle'}" font-size="9.4" fill="var(--sub)" font-family="var(--mono)">${q.label.slice(0, 4)}</text>`;
        } else if (i === n - 1) {
          xTicks += `<text x="${cx.toFixed(1)}" y="${H - 6}" text-anchor="end" font-size="9.4" font-weight="700" fill="var(--text)" font-family="var(--mono)">${q.label.slice(2)}</text>`;
        }
      }
    });

    mChart.innerHTML = `<div class="svg-tip-host"><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" aria-label="全A盈利周期">`
      + `<text x="${padL}" y="13" font-size="10.2" font-weight="700" fill="var(--up)">■ ${barLbl}</text>`
      + `<text x="${W - padR}" y="13" text-anchor="end" font-size="10.2" font-weight="700" fill="var(--brand)">● ${lineLbl}</text>`
      + `<line x1="${padL}" y1="${zeroY.toFixed(1)}" x2="${W - padR}" y2="${zeroY.toFixed(1)}" stroke="var(--border-strong)" stroke-width="1" stroke-dasharray="3,3" />`
      + `<text x="${padL - 4}" y="${padT + 8}" text-anchor="end" font-size="9.2" fill="var(--sub)" font-family="var(--mono)">${bMax.toFixed(0)}%</text>`
      + `<text x="${padL - 4}" y="${(zeroY + 3).toFixed(1)}" text-anchor="end" font-size="9.2" fill="var(--sub)" font-family="var(--mono)">0%</text>`
      + `<text x="${padL - 4}" y="${padT + plotH}" text-anchor="end" font-size="9.2" fill="var(--sub)" font-family="var(--mono)">${bMin.toFixed(0)}%</text>`
      + `<text x="${W - padR + 4}" y="${padT + 8}" text-anchor="start" font-size="9.2" fill="var(--brand)" font-family="var(--mono)">${lMax.toFixed(1)}%</text>`
      + `<text x="${W - padR + 4}" y="${padT + plotH}" text-anchor="start" font-size="9.2" fill="var(--brand)" font-family="var(--mono)">${lMin.toFixed(1)}%</text>`
      + bars
      + (linePath ? `<path d="${linePath}" fill="none" stroke="var(--brand)" stroke-width="${n > 24 ? '1.8' : '2.2'}" stroke-linejoin="round" />` : '')
      + dots
      + xTicks
      + `<g class="xh-layer" style="display:none;pointer-events:none;"></g>`
      + `<rect class="xh-overlay" x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="transparent" style="cursor:crosshair;" />`
      + `</svg><div class="svg-float-tip hidden"></div></div>`;

    const earnHost = mChart.querySelector('.svg-tip-host');
    if (earnHost) {
      attachSvgCrosshair(earnHost, {
        W, H, padL, padR, topY: padT, botY: padT + plotH, count: n, xAt, bandW: Math.max(8, bw + 4),
        markers: i => {
          const out = [{ y: yBar(bVals[i]), color: bVals[i] >= 0 ? 'var(--up)' : 'var(--down)' }];
          if (lVals[i] != null) out.push({ y: yLine(lVals[i]), color: 'var(--brand)' });
          return out;
        },
        renderTip: i => {
          const q = viewQs[i], sc = q[scope] || {};
          return `<div class="tip-hd"><b>${esc(q.label)}</b><span>${scope === 'all_a' ? '全A整体' : '非金融石化'}</span></div>`
            + `<div class="tip-row"><span>累计归母YoY</span><b class="${pCls(sc.np_yoy)}">${fPct(sc.np_yoy)}</b></div>`
            + `<div class="tip-row"><span>单季归母YoY</span><b class="${pCls(sc.sq_np_yoy)}">${fPct(sc.sq_np_yoy)}</b></div>`
            + `<div class="tip-row"><span>累计营收YoY</span><b class="${pCls(sc.rev_yoy)}">${fPct(sc.rev_yoy)}</b></div>`
            + `<div class="tip-row"><span>扣非净利YoY</span><b class="${pCls(sc.dedt_yoy)}">${fPct(sc.dedt_yoy)}</b></div>`
            + `<div class="tip-row"><span>汇总ROE(TTM)</span><b class="brand">${sc.roe_ttm != null ? sc.roe_ttm + '%' : '—'}</b></div>`;
        }
      });
    }

    const lastObj = viewQs[n - 1][scope] || {};
    if ($('earnMacroStats')) {
      $('earnMacroStats').innerHTML =
        `<div class="stat-pill"><span>${viewQs[n - 1].label} 样本股</span><b class="mono">${lastObj.stock_count ?? '—'} 家</b></div>`
        + `<div class="stat-pill"><span>累计营收 / 扣非YoY</span><b class="mono">${fPct(lastObj.rev_yoy)} / ${fPct(lastObj.dedt_yoy)}</b></div>`
        + `<div class="stat-pill"><span>盈利增长家数占比</span><b class="mono">${lastObj.profit_growth_ratio_pct != null ? lastObj.profit_growth_ratio_pct + '%' : '—'}</b></div>`;
    }
  }

  // 31 行业筛选、排序与搜索
  let rows = rowsAll.slice();
  if (STATE.earnQuad !== 'all') rows = rows.filter(r => r.quad === STATE.earnQuad);
  const ekw = (STATE.earnKw || '').toLowerCase();
  if (ekw) {
    rows = rows.filter(r =>
      String(r.industry || '').toLowerCase().includes(ekw)
      || String(r.etf_name || '').toLowerCase().includes(ekw)
      || String(r.etf_code || '').includes(ekw)
      || String(r.quad_label || '').toLowerCase().includes(ekw)
    );
  }
  const sortBy = STATE.earnSort || 'score';
  if (sortBy === 'np_yoy') rows.sort((a, b) => Number(b.np_yoy ?? -999) - Number(a.np_yoy ?? -999));
  else if (sortBy === 'accel') rows.sort((a, b) => Number(b.accel_pp ?? -999) - Number(a.accel_pp ?? -999));
  else if (sortBy === 'roe') rows.sort((a, b) => Number(b.roe_ttm ?? -999) - Number(a.roe_ttm ?? -999));
  else if (sortBy === 'rps50') rows.sort((a, b) => Number(b.rps50 ?? -1) - Number(a.rps50 ?? -1));

  const listEl = $('earnList');
  if (!listEl) return;
  if (STATE.listViewMode !== 'card') {
    listEl.className = 'clean-tbl-host';
    listEl.innerHTML = rows.length
      ? `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>#</th><th>申万一级行业</th><th>景气象限</th><th>归母净利YoY</th><th>单季YoY(加速Δ)</th><th>ROE(TTM)</th><th>行业RPS 50/120</th><th>关联ETF</th><th>操作</th></tr></thead><tbody>`
        + rows.map((r, idx) => {
          const bCls = r.quad === 'davis' ? 'b-up' : (r.quad === 'inflection' ? 'b-green' : (r.quad === 'valuation' ? 'b-warn' : (r.quad === 'quality' ? 'b-purple' : 'b-brand')));
          const npDisp = r.np_note ? `${r.np_note}` : fPct(r.np_yoy);
          const accDisp = r.accel_pp != null ? `${r.accel_pp >= 0 ? '+' : ''}${r.accel_pp}pp` : '—';
          return `<tr onclick="${r.etf_code ? `openChartDrawer('${_jsArg(r.etf_code)}','${_jsArg(r.etf_name)}','',null)` : `openSectorChartDrawer('${_jsArg(r.industry)}')`}">`
            + `<td class="mono sub">${idx + 1}</td>`
            + `<td><b class="tbl-nm">${esc(r.industry)}</b> <span class="sub">(${r.stock_count}家)</span></td>`
            + `<td><span class="badge ${bCls}" style="margin-left:0;">${esc(r.quad_label)}</span></td>`
            + `<td class="mono ${pCls(r.np_yoy)}"><b>${esc(npDisp)}</b></td>`
            + `<td class="mono">${fPct(r.sq_np_yoy)} <span class="${pCls(r.accel_pp)}">(${accDisp})</span></td>`
            + `<td class="mono">${r.roe_ttm != null ? r.roe_ttm + '%' : '—'}</td>`
            + `<td class="mono"><b class="${(r.rps50 || 0) >= 80 ? 'up' : ''}">${r.rps50 != null ? Math.round(r.rps50) : '—'}</b> / ${r.rps120 != null ? Math.round(r.rps120) : '—'}</td>`
            + `<td>${r.etf_code ? `<span>${esc(r.etf_name)} <span class="mono sub">${r.etf_code}</span></span>` : '<span class="sub">—</span>'}</td>`
            + `<td onclick="event.stopPropagation()">${r.etf_code ? `<button class="chart-btn" onclick="openEtfRadar('etf','all','${esc(r.etf_code)}')">看ETF ›</button>` : `<button class="chart-btn" onclick="openSectorChartDrawer('${_jsArg(r.industry)}')">📈K线</button>`}</td>`
            + `</tr>`;
        }).join('')
        + `</tbody></table></div>`
      : '<div class="empty">当前筛选条件下无匹配行业</div>';
    return;
  }
  listEl.className = 'card-grid-2';
  listEl.innerHTML = rows.map((r, idx) => {
    const qCls = r.quad === 'davis' ? 'davis-card' : (r.quad === 'inflection' ? 'inflection-card' : (r.quad === 'valuation' ? 'valpush-card' : ''));
    const bCls = r.quad === 'davis' ? 'b-up' : (r.quad === 'inflection' ? 'b-green' : (r.quad === 'valuation' ? 'b-warn' : (r.quad === 'quality' ? 'b-purple' : 'b-brand')));
    const npDisp = r.np_note ? `${r.np_note}` : fPct(r.np_yoy);
    const accDisp = r.accel_pp != null ? `${r.accel_pp >= 0 ? '+' : ''}${r.accel_pp}pp` : '—';
    const gmDisp = r.gm_chg_pp != null ? `${r.gm_pct}% (${r.gm_chg_pp >= 0 ? '+' : ''}${r.gm_chg_pp}pp)` : (r.profit_growth_ratio_pct != null ? `增长占比 ${r.profit_growth_ratio_pct}%` : '—');
    const q4Html = (r.spark_4q || []).map(q =>
      `<div class="earn-q4-cell"><span>${esc(q.q.slice(2))}</span><b class="${pCls(q.np_yoy)}">${q.np_yoy != null ? (q.np_yoy > 0 ? '+' : '') + Number(q.np_yoy).toFixed(0) + '%' : '—'}</b></div>`
    ).join('');
    const etfBridge = r.etf_code
      ? `<div class="etf-bridge">`
        + `<span>🔗 <b>${esc(r.etf_name)}</b> <span class="mono">${r.etf_code}</span>`
        + (r.etf_pct != null ? ` · <b class="${pCls(r.etf_pct)}">${fPct(r.etf_pct)}</b>` : '')
        + (r.etf_net_5d != null ? ` · 5日<b class="${pCls(r.etf_net_5d)}">${Number(r.etf_net_5d) >= 0 ? '+' : ''}${Number(r.etf_net_5d).toFixed(1)}亿</b>` : '')
        + `</span>`
        + `<button class="etf-jump-btn" onclick="openEtfRadar('etf','all','${esc(r.etf_code)}')">看ETF ›</button>`
        + `</div>`
      : '';
    return `<div class="scard ${qCls}"><div class="scard-body">`
      + `<div class="sc-row1">`
      + `<div class="sc-left">`
      + `<span class="sc-rank ${idx < 3 ? 'top3' : ''}">${idx + 1}</span>`
      + `<span class="sc-name">${esc(r.industry)}</span>`
      + `<span class="sc-code">${r.stock_count}家</span>`
      + `<span class="badge ${bCls}">${esc(r.quad_label)}</span>`
      + `<div class="sub" style="font-size:0.78125rem;margin-top:3px;">行业 RPS50 <b class="mono ${(r.rps50 || 0) >= 80 ? 'up' : ''}">${r.rps50 != null ? Math.round(r.rps50) : '—'}</b> / RPS120 <b class="mono">${r.rps120 != null ? Math.round(r.rps120) : '—'}</b> · 20日 <b class="mono ${pCls(r.ret20_pct)}">${fPct(r.ret20_pct)}</b></div>`
      + `</div>`
      + `<div class="sc-right">`
      + `<div class="sc-amt ${pCls(r.np_yoy)}">${npDisp}</div>`
      + `<div class="sub mono" style="font-size:0.78125rem;">单季 ${fPct(r.sq_np_yoy)} · Δ<b class="${pCls(r.accel_pp)}">${accDisp}</b></div>`
      + `</div></div>`
      + `<div class="zt-kv" style="margin:6px 0 4px;">`
      + `<div><span>营收 / 扣非YoY</span><b class="mono">${fPct(r.rev_yoy)} / ${fPct(r.dedt_yoy)}</b></div>`
      + `<div><span>ROE(TTM)</span><b class="mono">${r.roe_ttm != null ? r.roe_ttm + '%' : '—'}</b></div>`
      + `<div><span>${r.gm_chg_pp != null ? '毛利率(同比)' : '盈利改善面'}</span><b class="mono">${gmDisp}</b></div>`
      + `</div>`
      + (q4Html ? `<div class="earn-q4">${q4Html}</div>` : '')
      + etfBridge
      + `</div></div>`;
  }).join('') || '<div class="empty">当前筛选条件下无匹配行业</div>';
}

function setConceptMode(mode) {
  STATE.conceptMode = mode === 'static' ? 'static' : 'live';
  renderConceptPlates();
}

function renderConceptPlates() {
  const grid = $('plateGrid');
  if (!grid) return;
  const d = STATE.data || {};
  const hasLive = !STATE.isArchiveView && Array.isArray(STATE.liveConcepts) && STATE.liveConcepts.length > 0;
  const useLive = hasLive && STATE.conceptMode === 'live';
  const modeCtrl = $('plateModeCtrl');
  if (modeCtrl) {
    modeCtrl.innerHTML = hasLive
      ? `<span class="brief-mode-seg"><button class="brief-mode-btn ${useLive ? 'active' : ''}" onclick="setConceptMode('live')">⚡盘中领涨</button><button class="brief-mode-btn ${!useLive ? 'active' : ''}" onclick="setConceptMode('static')">🧭静态主线</button></span>`
      : '高 RPS 行业集群优先';
  }
  if (useLive) {
    const liveRows = STATE.liveConcepts.slice(0, 10);
    grid.innerHTML = liveRows.length
      ? `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>#</th><th>热点主线板块</th><th>当日涨跌</th><th>领涨龙头 / 关联ETF</th><th>操作</th></tr></thead><tbody>`
        + liveRows.map(p => {
          const leadCode = p.lead_code || p.etf_code || '';
          const leadName = p.lead_name || (p.etf_code ? (p.name + 'ETF') : '');
          const subCell = p.lead_name
            ? `<b>${esc(p.lead_name)}</b> <span class="mono ${pCls(p.lead_pct)}">${fPct(p.lead_pct)}</span>`
            : (p.etf_code ? `ETF <b class="mono">${esc(p.etf_code)}</b> <span class="mono ${pCls(p.etf_pct)}">${fPct(p.etf_pct)}</span>` : `<span class="sub">${p.count || '—'}只成分股</span>`);
          return `<tr ${leadCode ? `onclick="openChartDrawer('${_jsArg(leadCode)}','${_jsArg(leadName)}','',null)"` : 'style="cursor:default;"'}>`
            + `<td class="mono sub">#${p.rank}</td>`
            + `<td><b class="tbl-nm">${esc(p.name)}</b></td>`
            + `<td class="mono ${pCls(p.pct)}"><b>${fPct(p.pct)}</b></td>`
            + `<td>${subCell}</td>`
            + `<td onclick="event.stopPropagation()">${leadCode ? `<button class="chart-btn" onclick="openChartDrawer('${_jsArg(leadCode)}','${_jsArg(leadName)}','',null)">📈K线</button>` : '<span class="sub">—</span>'}</td>`
            + `</tr>`;
        }).join('')
        + `</tbody></table></div>`
      : '<div class="empty">暂无盘中领涨概念数据</div>';
    return;
  }
  const stRows = (d.concept_plates || []).slice(0, 10);
  grid.innerHTML = stRows.length
    ? `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>#</th><th>主线集群</th><th>涨跌幅</th><th>关联ETF / 信号</th><th>操作</th></tr></thead><tbody>`
      + stRows.map(p => `<tr ${p.etf_code ? `onclick="openChartDrawer('${_jsArg(p.etf_code)}','${_jsArg(p.name + 'ETF')}','',null)"` : 'style="cursor:default;"'}>`
        + `<td class="mono sub">#${p.rank}</td>`
        + `<td><b class="tbl-nm">${esc(p.name)}</b></td>`
        + `<td class="mono ${pCls(p.pct)}"><b>${fPct(p.pct)}</b></td>`
        + `<td>${p.etf_code ? `ETF <b class="mono">${esc(p.etf_code)}</b> <span class="mono ${pCls(p.etf_pct)}">${fPct(p.etf_pct)}</span>` : `<span class="sub">${esc(p.hot_tag || '概念主线')}</span>`}</td>`
        + `<td onclick="event.stopPropagation()">${p.etf_code ? `<button class="chart-btn" onclick="openChartDrawer('${_jsArg(p.etf_code)}','${_jsArg(p.name + 'ETF')}','',null)">📈K线</button>` : '<span class="sub">—</span>'}</td>`
        + `</tr>`).join('')
      + `</tbody></table></div>`
    : '<div class="empty">暂无概念主线数据</div>';
}

/* ================= 渲染成交额 Top 10/30（支持盘中实时排行 + 离线五维/唐朝因子融合） ================= */
function renderAmount() {
  const all = STATE.data.top_amount || [];
  const t30 = STATE.data.top30_trend || [];
  const sess = getMarketSessionCN();
  const amtBadge = STATE.amtIsLive
    ? `<span class="live-badge ${sess === 'trading' ? 'is-up' : 'is-brand'}">⚡ ${sess === 'trading' ? '盘中实时' : '最新行情'} ${esc(STATE.amtLiveAt || STATE.liveUpdatedAt)}${STATE.amtLiveDate ? ' · ' + fDate(STATE.amtLiveDate).slice(5) : ''}</span>`
    : `<span class="card-meta">${fDate(STATE.data.amt_date)} 静态快照</span>`;

  $('top30TrendBox').innerHTML = `<div class="card-hd" style="margin-bottom:6px;flex-wrap:wrap;">`
    + `<div class="card-title">⚡ 成交额 Top 30 · 机构趋势强股 ${amtBadge}</div>`
    + `<button class="mini-action-btn" onclick="refreshAllLive({force:true,includeNt:false,silent:false})">⟳ 刷新实时成交额</button>`
    + `</div>`
    + (t30.length
      ? `<div style="display:flex;flex-wrap:wrap;gap:6px;">` + t30.slice(0, 10).map(r =>
          `<span class="pill ${Number(r.pct || 0) >= 0 ? 'up' : 'down'}" style="cursor:pointer;" title="点击查看分时与60日K线" onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','',null)">#${r.rank} ${esc(r.name)} ${Number(r.amount_yi || 0).toFixed(0)}亿 (${fPct(r.pct)})</span>`
        ).join('') + `</div>`
      : `<div class="sub" style="font-size:0.8125rem;">当前成交额 Top 30 中暂无同时满足 MTP/RPS 双强标的</div>`);

  let rows = STATE.amtFilter === 'top10' ? all.slice(0, 10) : all.slice();
  if (STATE.amtFilter === 'up') rows = all.filter(r => (r.pct || 0) > 0);
  if (STATE.amtFilter === 'trend') rows = all.filter(r => r.mtp || ((r.rps50 || 0) >= 85 && (r.rps120 || 0) >= 85));
  const kw = STATE.amtKw.toLowerCase();
  if (kw) rows = all.filter(r => r.code6.includes(kw) || r.name.toLowerCase().includes(kw) || (r.industry || '').toLowerCase().includes(kw));
  rows = typeof sortAmountRows === 'function' ? sortAmountRows(rows) : rows;

  const maxAmt = Math.max(1, ...rows.map(r => Number(r.amount_yi || 0)));
  const amtEl = $('amtList');
  if (!amtEl) return;

  if (STATE.listViewMode === 'table') {
    amtEl.className = 'clean-tbl-host';
    amtEl.innerHTML = rows.length
      ? `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>#</th><th>名称 / 代码</th><th>行业</th><th>现价</th><th>涨跌幅</th><th>成交额</th><th>换手率</th><th>RPS50/120</th><th>操作</th></tr></thead><tbody>`
        + rows.map(r => {
          const sigTxt = r.in_zt ? (r.zt_stat || '涨停') : ((r.boshi_signals && r.boshi_signals[0]) || (r.mtp ? 'MTP' : ''));
          return `<tr onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','',null)">`
            + `<td class="mono sub">${r.rank}</td>`
            + `<td><b class="tbl-nm">${esc(r.name)}</b> <span class="mono sub">${r.code6}</span>${sigTxt ? `<span class="badge b-up">${esc(sigTxt)}</span>` : ''}</td>`
            + `<td class="sub">${esc(r.industry || 'A股')}</td>`
            + `<td class="mono"><b>¥${r.close != null ? Number(r.close).toFixed(2) : '—'}</b></td>`
            + `<td class="mono ${pCls(r.pct)}"><b>${fPct(r.pct)}</b></td>`
            + `<td class="mono"><b>${Number(r.amount_yi || 0).toFixed(1)}亿</b></td>`
            + `<td class="mono sub">${r.turnover_rate != null ? Number(r.turnover_rate).toFixed(1) + '%' : '—'}</td>`
            + `<td class="mono">${r.rps50 != null ? Math.round(r.rps50) : '—'} / ${r.rps120 != null ? Math.round(r.rps120) : '—'}</td>`
            + `<td onclick="event.stopPropagation()"><div class="tbl-acts"><button class="chart-btn" onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','',null)">📈K线</button>${_rtBtn(r.code6)}</div></td>`
            + `</tr>`;
        }).join('')
        + `</tbody></table></div>`
      : '<div class="empty">无符合条件的成交额标的</div>';
    return;
  }

  amtEl.className = 'card-grid-2';
  amtEl.innerHTML = rows.map(r => {
    const barW = Math.max(6, Math.round((Number(r.amount_yi || 0) / maxAmt) * 100));
    const isUp = Number(r.pct || 0) >= 0;
    const ztB = r.in_zt ? `<span class="badge b-up">${esc(r.zt_stat || '涨停')}</span>` : '';
    const sigB = (r.boshi_signals && r.boshi_signals.length) ? `<span class="badge b-warn">${esc(r.boshi_signals[0])}</span>` : (r.mtp ? `<span class="badge b-brand">MTP</span>` : '');
    const tangB = _tangBadge(r);
    const rtB = _rtBtn(r.code6);
    const rpsTxt = (r.rps50 != null || r.rps120 != null)
      ? `RPS <b>${r.rps50 != null ? Math.round(r.rps50) : '-'} / ${r.rps120 != null ? Math.round(r.rps120) : '-'}</b>`
      : (r.pe_ttm != null ? `PE <b>${Number(r.pe_ttm).toFixed(1)}x</b>` : '盘中实时榜');
    const turnStr = r.turnover_rate != null ? `${Number(r.turnover_rate).toFixed(1)}%` : '—';
    return `<div class="scard scard-clean">`
      + `<div class="scard-bar ${isUp ? 'up-b' : 'dn-b'}" style="width:${barW}%"></div>`
      + `<div class="scard-body">`
      + `<div class="sc-row1">`
      + `<div class="sc-left"><span class="sc-rank ${r.rank <= 3 ? 'top3' : ''}">${r.rank}</span><span class="sc-name clickable-title" onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','',null)">${esc(r.name)}</span><span class="sc-code">${r.code6}</span>${ztB}${sigB}${tangB}<div class="sub" style="font-size:0.84375rem;margin-top:4px;">${esc(r.industry || 'A股')} · 现价 <b class="mono ${pCls(r.pct)}">¥${r.close != null ? Number(r.close).toFixed(2) : '—'}</b></div></div>`
      + `<div class="sc-right"><div class="sc-amt">${Number(r.amount_yi || 0).toFixed(1)}亿</div><div class="sc-pct ${pCls(r.pct)}">${fPct(r.pct)}</div></div>`
      + `</div>`
      + `<div class="zt-kv" style="margin:8px 0 6px;">`
      + `<div><span>动量强度</span><b class="mono">${rpsTxt}</b></div>`
      + `<div><span>当日换手率</span><b class="mono">${turnStr}</b></div>`
      + `<div><span>偏离 MA20</span><b class="mono ${pCls(r.ext_ma20_pct)}">${r.ext_ma20_pct != null ? (r.ext_ma20_pct > 0 ? '+' : '') + r.ext_ma20_pct + '%' : '—'}</b></div>`
      + `</div>`
      + `<div class="sc-row2"><span>${r.f5d_tier === 'tier_c' ? '🏆 精锐五维达标' : (r.f5d_tier === 'tier_b' ? '✅ 标准五维达标' : '点击标题查看分时/K线与CPA穿透')}</span><span style="display:inline-flex;align-items:center;gap:5px;">${rtB}${qLinks(r.code6, r.std_code, r.name)}</span></div>`
      + `</div></div>`;
  }).join('') || '<div class="empty">无符合条件的成交额标的</div>';
}

/* ================= 渲染近 90 日/1年/5年/10年埃尔德广度&腾落 / 近 30 日宽度×宽基申购双视图卡 ================= */
function setOvCycleView(view) {
  STATE.ovCycleView = view === 'cycle30' ? 'cycle30' : 'elder90';
  if (STATE.ovMacroTab !== 'breadth') setOvMacroTab('breadth');
  else renderCycle30();
}

function setElderWin(win) {
  STATE.elderWin = ['90d', '1y', '5y', '10y'].includes(win) ? win : '90d';
  STATE.ovCycleView = 'elder90';
  renderCycle30();
}

function _renderElderBreadthLongInner(eb10, win) {
  const allW = eb10.weekly || [];
  const sliceN = win === '1y' ? 52 : (win === '5y' ? 260 : 525);
  const rawPts = allW.slice(-Math.min(allW.length, sliceN));
  const n = rawPts.length;
  if (n < 6) return;

  // 动态按所选窗口起点归一：士兵(全A等权)=100、军官(沪深300)=100、累计腾落=0
  const eqw0 = Number(rawPts[0].eqw || 100);
  const hs0 = Number((rawPts.find(x => x.hs != null && x.hs > 0) || {}).hs || 1);
  const ad0 = Number(rawPts[0].ad || 0);
  const pts = rawPts.map(p => ({
    ...p,
    eqw_n: +(Number(p.eqw || eqw0) / Math.max(1e-6, eqw0) * 100).toFixed(1),
    hs_n: p.hs != null ? +(Number(p.hs) / hs0 * 100).toFixed(1) : 100,
    ad_n: Number(p.ad || ad0) - ad0
  }));

  const last = pts[n - 1];
  const winLbl = win === '1y' ? '近 1 年' : (win === '5y' ? '近 5 年' : '近 10 年');
  const titleEl = $('cycle30Title');
  if (titleEl) titleEl.textContent = `🧬 ${winLbl}埃尔德广度 × 军官士兵腾落`;
  $('cycle30Meta').textContent = `${fDate(pts[0].d)} ~ ${fDate(last.d)} (${n}周 · 周频 · 移动光标查每周)`;

  const W = 660, H = 250, padL = 42, padR = 44, topT = 22, topH = 92, botT = 136, botH = 88;
  const plotW = W - padL - padR;
  const xAt = i => padL + (n > 1 ? (i / (n - 1)) * plotW : 0);

  const normVals = pts.flatMap(p => [p.eqw_n, p.hs_n]);
  const nMin = Math.min(...normVals) * 0.96;
  const nMax = Math.max(...normVals) * 1.04;
  const yNorm = v => topT + topH - ((v - nMin) / Math.max(1e-6, nMax - nMin)) * (topH - 6);

  const adVals = pts.map(p => p.ad_n);
  const adMin = Math.min(0, ...adVals), adMax = Math.max(100, ...adVals);
  const adSpan = Math.max(100, adMax - adMin);
  const yAd = v => topT + topH - ((v - adMin) / adSpan) * (topH - 6);

  const eqwPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yNorm(p.eqw_n).toFixed(1)}`).join(' ');
  const hsPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yNorm(p.hs_n).toFixed(1)}`).join(' ');
  const adPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAd(p.ad_n).toFixed(1)}`).join(' ');

  const yP50 = v => botT + botH - (Math.max(0, Math.min(100, v)) / 100) * botH;
  const y25 = yP50(25), y75 = yP50(75), y50 = yP50(50);

  const nhnlAbsSorted = pts.map(p => Math.abs(Number(p.n250 || 0))).sort((a, b) => a - b);
  const p92Nh = nhnlAbsSorted.length ? nhnlAbsSorted[Math.min(nhnlAbsSorted.length - 1, Math.floor(nhnlAbsSorted.length * 0.92))] : 150;
  const maxAbsNh = Math.max(150, Math.min(Math.max(...nhnlAbsSorted, 150), p92Nh * 1.35));
  const nhZeroY = botT + botH / 2;
  const barW = Math.max(1.0, Math.min(6, plotW / n * 0.72));

  let nhBars = '';
  pts.forEach((p, i) => {
    const v = Number(p.n250 || 0);
    const clampedAbs = Math.min(maxAbsNh, Math.abs(v));
    const bh = Math.max(1.0, (clampedAbs / maxAbsNh) * (botH / 2 - 3));
    const bx = xAt(i) - barW / 2;
    const by = v >= 0 ? nhZeroY - bh : nhZeroY;
    const col = v >= 0 ? 'var(--up)' : 'var(--down)';
    nhBars += `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" fill="${col}" opacity="0.48" />`;
  });

  const p50Path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yP50(Number(p.p50 || 50)).toFixed(1)}`).join(' ');

  let xTicks = '';
  if (win === '1y') {
    const tickIdxs = Array.from(new Set([0, Math.floor(n / 4), Math.floor(n / 2), Math.floor(3 * n / 4), n - 1]));
    xTicks = tickIdxs.map((i, idx) =>
      `<text x="${xAt(i).toFixed(1)}" y="${H - 5}" text-anchor="${idx === 0 ? 'start' : (idx === tickIdxs.length - 1 ? 'end' : 'middle')}" font-size="9.5" fill="var(--sub)" font-family="var(--mono)">${String(pts[i].d || '').slice(2, 4)}-${String(pts[i].d || '').slice(4, 6)}</text>`
    ).join('');
  } else {
    const yrSeen = new Set();
    let lastDrawn = -999;
    const minGap = win === '10y' ? 30 : 24;
    pts.forEach((p, i) => {
      const yr = String(p.d || '').slice(0, 4);
      if (yr && !yrSeen.has(yr)) {
        yrSeen.add(yr);
        if (i - lastDrawn >= minGap || i === 0) {
          xTicks += `<text x="${xAt(i).toFixed(1)}" y="${H - 5}" text-anchor="${i === 0 ? 'start' : 'middle'}" font-size="9.5" fill="var(--sub)" font-family="var(--mono)">${yr}</text>`;
          lastDrawn = i;
        }
      }
    });
    if (n - 1 - lastDrawn > 16) {
      xTicks += `<text x="${xAt(n - 1).toFixed(1)}" y="${H - 5}" text-anchor="end" font-size="9.5" font-weight="700" fill="var(--text)" font-family="var(--mono)">${String(last.d || '').slice(2, 4)}-${String(last.d || '').slice(4, 6)}</text>`;
    }
  }

  $('cycle30Chart').innerHTML = `<div class="svg-tip-host"><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" aria-label="${winLbl}埃尔德广度与腾落线">`
    + `<text x="${padL}" y="13" font-size="10.2" font-weight="700" fill="var(--brand)">━ 全A等权·士兵(${last.eqw_n})</text>`
    + `<text x="${padL + 148}" y="13" font-size="10.2" font-weight="700" fill="var(--warn)">┅ 沪深300·军官(${last.hs_n})</text>`
    + `<text x="${W - padR}" y="13" text-anchor="end" font-size="9.8" font-weight="600" fill="var(--teal)">━ 累计腾落线(右轴)</text>`
    + `<line x1="${padL}" y1="${topT + topH}" x2="${W - padR}" y2="${topT + topH}" stroke="var(--border)" stroke-width="1" />`
    + `<text x="${padL - 4}" y="${topT + 8}" text-anchor="end" font-size="9.2" fill="var(--sub)" font-family="var(--mono)">${nMax.toFixed(0)}</text>`
    + `<text x="${padL - 4}" y="${topT + topH}" text-anchor="end" font-size="9.2" fill="var(--sub)" font-family="var(--mono)">${nMin.toFixed(0)}</text>`
    + `<text x="${W - padR + 4}" y="${topT + 8}" text-anchor="start" font-size="9.2" fill="var(--teal)" font-family="var(--mono)">${(adMax / 1000).toFixed(0)}k</text>`
    + `<text x="${W - padR + 4}" y="${topT + topH}" text-anchor="start" font-size="9.2" fill="var(--teal)" font-family="var(--mono)">${(adMin / 1000).toFixed(0)}k</text>`
    + `<path d="${adPath}" fill="none" stroke="var(--teal)" stroke-width="1.15" opacity="0.52" />`
    + `<path d="${hsPath}" fill="none" stroke="var(--warn)" stroke-width="1.5" stroke-dasharray="4,3" />`
    + `<path d="${eqwPath}" fill="none" stroke="var(--brand)" stroke-width="${n > 300 ? '1.7' : '2.0'}" stroke-linejoin="round" />`
    + `<text x="${padL}" y="${botT - 6}" font-size="10" font-weight="700" fill="var(--purple)">━ MA50上方占比(${last.p50}% · 25%恐慌/75%贪婪)</text>`
    + `<text x="${W - padR}" y="${botT - 6}" text-anchor="end" font-size="9.8" fill="var(--sub)">■ 250日NH-NL柱(${last.n250 >= 0 ? '+' : ''}${last.n250})</text>`
    + `<line x1="${padL}" y1="${y75.toFixed(1)}" x2="${W - padR}" y2="${y75.toFixed(1)}" stroke="var(--up)" stroke-width="0.9" stroke-dasharray="3,3" opacity="0.65" />`
    + `<line x1="${padL}" y1="${y50.toFixed(1)}" x2="${W - padR}" y2="${y50.toFixed(1)}" stroke="var(--border)" stroke-width="0.8" stroke-dasharray="2,3" />`
    + `<line x1="${padL}" y1="${y25.toFixed(1)}" x2="${W - padR}" y2="${y25.toFixed(1)}" stroke="var(--down)" stroke-width="0.9" stroke-dasharray="3,3" opacity="0.7" />`
    + `<line x1="${padL}" y1="${botT + botH}" x2="${W - padR}" y2="${botT + botH}" stroke="var(--border)" stroke-width="1" />`
    + `<text x="${padL - 4}" y="${(y75 + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="var(--up)" font-family="var(--mono)">75%</text>`
    + `<text x="${padL - 4}" y="${(y25 + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="var(--down)" font-family="var(--mono)">25%</text>`
    + `<text x="${W - padR + 4}" y="${botT + 8}" text-anchor="start" font-size="9" fill="var(--up)" font-family="var(--mono)">+${Math.round(maxAbsNh)}</text>`
    + `<text x="${W - padR + 4}" y="${botT + botH}" text-anchor="start" font-size="9" fill="var(--down)" font-family="var(--mono)">-${Math.round(maxAbsNh)}</text>`
    + nhBars
    + `<path d="${p50Path}" fill="none" stroke="var(--purple)" stroke-width="${n > 300 ? '1.5' : '1.85'}" stroke-linejoin="round" />`
    + xTicks
    + `<g class="xh-layer" style="display:none;pointer-events:none;"></g>`
    + `<rect class="xh-overlay" x="${padL}" y="${topT}" width="${plotW}" height="${botT + botH - topT}" fill="transparent" style="cursor:crosshair;" />`
    + `</svg><div class="svg-float-tip hidden"></div></div>`;

  const host = $('cycle30Chart').querySelector('.svg-tip-host');
  if (host) {
    attachSvgCrosshair(host, {
      W, H, padL, padR, topY: topT, botY: botT + botH, count: n, xAt, bandW: Math.max(3, barW + 2),
      markers: i => {
        const p = pts[i];
        return [
          { y: yNorm(p.eqw_n), color: 'var(--brand)' },
          { y: yNorm(p.hs_n), color: 'var(--warn)' },
          { y: yP50(Number(p.p50 || 50)), color: 'var(--purple)' }
        ];
      },
      renderTip: i => {
        const p = pts[i];
        const v = Number(p.n250 || 0);
        const eqRet = p.eqw_n - 100;
        const hsRet = p.hs_n - 100;
        const diff = eqRet - hsRet;
        return `<div class="tip-hd"><b>截至 ${fDate(p.d)}</b><span>${winLbl}·周频</span></div>`
          + `<div class="tip-row"><span>全A等权·士兵</span><b class="brand">${p.eqw_n} (${eqRet >= 0 ? '+' : ''}${eqRet.toFixed(1)}%)</b></div>`
          + `<div class="tip-row"><span>沪深300·军官</span><b class="warn">${p.hs_n} (${hsRet >= 0 ? '+' : ''}${hsRet.toFixed(1)}%)</b></div>`
          + `<div class="tip-row"><span>士兵-军官超额</span><b class="${diff >= 0 ? 'up' : 'down'}">${diff >= 0 ? '+' : ''}${diff.toFixed(1)}pp</b></div>`
          + `<div class="tip-row"><span>窗口累计腾落</span><b class="teal">${p.ad_n >= 0 ? '+' : ''}${p.ad_n}</b></div>`
          + `<div class="tip-row"><span>MA50上方占比</span><b class="purple">${p.p50}%</b></div>`
          + `<div class="tip-row"><span>250日 NH-NL</span><b class="${v >= 0 ? 'up' : 'down'}">${v >= 0 ? '+' : ''}${v} (${p.nh}/${p.nl})</b></div>`
          + (p.sh != null ? `<div class="tip-row"><span>上证指数</span><b>${p.sh}</b></div>` : '');
      }
    });
  }

  const esm = eb10.summary || {};
  const eqTotRet = last.eqw_n - 100;
  const hsTotRet = last.hs_n - 100;
  const peakNh = Math.max(...pts.map(p => Number(p.n250 || 0)));
  const minNh = Math.min(...pts.map(p => Number(p.n250 || 0)));
  $('cycle30Stats').innerHTML =
    `<div class="stat-pill"><span>MA50上方占比 (${esm.latest_p50 ?? last.p50}%)</span><b class="mono" style="font-size:0.78125rem;">10年${Math.round(esm.p50_pct_10y || 0)}%分位 · 5年${Math.round(esm.p50_pct_5y || 0)}%分位</b></div>`
    + `<div class="stat-pill"><span>${winLbl}士兵 / 军官区间涨跌</span><b class="mono ${pCls(eqTotRet - hsTotRet)}">${eqTotRet >= 0 ? '+' : ''}${eqTotRet.toFixed(1)}% / ${hsTotRet >= 0 ? '+' : ''}${hsTotRet.toFixed(1)}%</b></div>`
    + `<div class="stat-pill"><span>窗口 250日 NH-NL 极值</span><b class="mono">+${peakNh} / ${minNh}</b></div>`;
}

function _renderElderBreadth90Inner(b90) {
  const pts = b90.points || [];
  const n = pts.length;
  const last = pts[n - 1];
  const titleEl = $('cycle30Title');
  if (titleEl) titleEl.textContent = '🧬 近 90 日埃尔德广度 × 军官士兵腾落';
  $('cycle30Meta').textContent = `${fDate(pts[0].d).slice(5)} ~ ${fDate(last.d).slice(5)} (${n}日 · 预热${b90.warmup_trading_days || 360}+日)`;

  const W = 660, H = 250, padL = 42, padR = 44, topT = 22, topH = 92, botT = 136, botH = 88;
  const plotW = W - padL - padR;
  const xAt = i => padL + (n > 1 ? (i / (n - 1)) * plotW : 0);

  // 上栏：全A等权复利指数(士兵, 左轴=100基点) vs 沪深300(军官, 左轴=100基点) + 累计腾落线 A/D Line (右轴)
  const normVals = pts.flatMap(p => [Number(p.eqw || 100), Number(p.hs_n || 100)]);
  const nMin = Math.min(...normVals) * 0.992;
  const nMax = Math.max(...normVals) * 1.008;
  const yNorm = v => topT + topH - ((v - nMin) / Math.max(1e-6, nMax - nMin)) * (topH - 6);

  const adVals = pts.map(p => Number(p.ad || 0));
  const adMin = Math.min(0, ...adVals), adMax = Math.max(100, ...adVals);
  const adSpan = Math.max(100, adMax - adMin);
  const yAd = v => topT + topH - ((v - adMin) / adSpan) * (topH - 6);

  const eqwPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yNorm(Number(p.eqw || 100)).toFixed(1)}`).join(' ');
  const hsPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yNorm(Number(p.hs_n || 100)).toFixed(1)}`).join(' ');
  const adPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAd(Number(p.ad || 0)).toFixed(1)}`).join(' ');

  // 下栏：MA50上方占比 (0~100%, 左轴, 带25%/75%埃尔德极值线) + 250日NH-NL双向柱(右轴)
  const yP50 = v => botT + botH - (Math.max(0, Math.min(100, v)) / 100) * botH;
  const y25 = yP50(25), y75 = yP50(75), y50 = yP50(50);

  const nhnlAbsSorted = pts.map(p => Math.abs(Number(p.n250 || 0))).sort((a, b) => a - b);
  const p92Nh = nhnlAbsSorted.length ? nhnlAbsSorted[Math.min(nhnlAbsSorted.length - 1, Math.floor(nhnlAbsSorted.length * 0.92))] : 120;
  const maxAbsNh = Math.max(120, Math.min(Math.max(...nhnlAbsSorted, 120), p92Nh * 1.35));
  const nhZeroY = botT + botH / 2;
  const barW = Math.max(2.4, Math.min(7, plotW / n * 0.68));
  let nhBars = '';
  pts.forEach((p, i) => {
    const v = Number(p.n250 || 0);
    const clampedAbs = Math.min(maxAbsNh, Math.abs(v));
    const bh = Math.max(1.2, (clampedAbs / maxAbsNh) * (botH / 2 - 3));
    const bx = xAt(i) - barW / 2;
    const by = v >= 0 ? nhZeroY - bh : nhZeroY;
    const col = v >= 0 ? 'var(--up)' : 'var(--down)';
    const tip = `${fDate(p.d)} | MA50占比 ${p.p50}% | 250日NH-NL ${v >= 0 ? '+' : ''}${v} (新高${p.nh}/新低${p.nl}) | 全A等权 ${p.eqw} vs 沪深300归一化 ${p.hs_n} | 累计腾落 ${p.ad >= 0 ? '+' : ''}${p.ad}${p.ev ? ' | ★' + p.ev : ''}`;
    nhBars += `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" fill="${col}" opacity="0.52"><title>${tip}</title></rect>`;
  });

  const p50Path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yP50(Number(p.p50 || 50)).toFixed(1)}`).join(' ');

  // 仅在阶段跃迁日绘制关键标记圆点（绝不连续刷屏）
  const evList = (b90.events || []).slice(-6);
  let evSvg = '';
  evList.forEach(ev => {
    const k = Number(ev.idx);
    if (k >= 0 && k < n) {
      const cx = xAt(k), cy = yP50(Number(pts[k].p50 || 50));
      const isBear = /顶背离|折返/.test(ev.tag);
      const col = isBear ? 'var(--up)' : '#10b981';
      evSvg += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4.2" fill="${col}" stroke="var(--surface)" stroke-width="1.5"><title>${fDate(ev.date)} ★ ${esc(ev.tag)}</title></circle>`;
    }
  });

  const tickIdxs = Array.from(new Set([0, Math.floor(n / 3), Math.floor(2 * n / 3), n - 1]));
  const xTicks = tickIdxs.map((i, idx) =>
    `<text x="${xAt(i).toFixed(1)}" y="${H - 5}" text-anchor="${idx === 0 ? 'start' : (idx === tickIdxs.length - 1 ? 'end' : 'middle')}" font-size="9.5" fill="var(--sub)" font-family="var(--mono)">${fDate(pts[i].d).slice(5)}</text>`
  ).join('');

  $('cycle30Chart').innerHTML = `<div class="svg-tip-host"><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" aria-label="近90日埃尔德广度与腾落线">`
    + `<text x="${padL}" y="13" font-size="10.2" font-weight="700" fill="var(--brand)">━ 全A等权·士兵(${last.eqw})</text>`
    + `<text x="${padL + 148}" y="13" font-size="10.2" font-weight="700" fill="var(--warn)">┅ 沪深300·军官(${last.hs_n})</text>`
    + `<text x="${W - padR}" y="13" text-anchor="end" font-size="9.8" font-weight="600" fill="var(--teal)">━ 累计腾落线(右轴)</text>`
    + `<line x1="${padL}" y1="${topT + topH}" x2="${W - padR}" y2="${topT + topH}" stroke="var(--border)" stroke-width="1" />`
    + `<text x="${padL - 4}" y="${topT + 8}" text-anchor="end" font-size="9.2" fill="var(--sub)" font-family="var(--mono)">${nMax.toFixed(0)}</text>`
    + `<text x="${padL - 4}" y="${topT + topH}" text-anchor="end" font-size="9.2" fill="var(--sub)" font-family="var(--mono)">${nMin.toFixed(0)}</text>`
    + `<text x="${W - padR + 4}" y="${topT + 8}" text-anchor="start" font-size="9.2" fill="var(--teal)" font-family="var(--mono)">${(adMax / 1000).toFixed(1)}k</text>`
    + `<text x="${W - padR + 4}" y="${topT + topH}" text-anchor="start" font-size="9.2" fill="var(--teal)" font-family="var(--mono)">${(adMin / 1000).toFixed(1)}k</text>`
    + `<path d="${adPath}" fill="none" stroke="var(--teal)" stroke-width="1.25" opacity="0.55" />`
    + `<path d="${hsPath}" fill="none" stroke="var(--warn)" stroke-width="1.65" stroke-dasharray="4,3" />`
    + `<path d="${eqwPath}" fill="none" stroke="var(--brand)" stroke-width="2.15" stroke-linejoin="round" />`
    + `<text x="${padL}" y="${botT - 6}" font-size="10" font-weight="700" fill="var(--purple)">━ MA50上方占比(${last.p50}% · 25%恐慌/75%贪婪)</text>`
    + `<text x="${W - padR}" y="${botT - 6}" text-anchor="end" font-size="9.8" fill="var(--sub)">■ 250日NH-NL柱(${last.n250 >= 0 ? '+' : ''}${last.n250})</text>`
    + `<line x1="${padL}" y1="${y75.toFixed(1)}" x2="${W - padR}" y2="${y75.toFixed(1)}" stroke="var(--up)" stroke-width="0.9" stroke-dasharray="3,3" opacity="0.65" />`
    + `<line x1="${padL}" y1="${y50.toFixed(1)}" x2="${W - padR}" y2="${y50.toFixed(1)}" stroke="var(--border)" stroke-width="0.8" stroke-dasharray="2,3" />`
    + `<line x1="${padL}" y1="${y25.toFixed(1)}" x2="${W - padR}" y2="${y25.toFixed(1)}" stroke="var(--down)" stroke-width="0.9" stroke-dasharray="3,3" opacity="0.7" />`
    + `<line x1="${padL}" y1="${botT + botH}" x2="${W - padR}" y2="${botT + botH}" stroke="var(--border)" stroke-width="1" />`
    + `<text x="${padL - 4}" y="${(y75 + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="var(--up)" font-family="var(--mono)">75%</text>`
    + `<text x="${padL - 4}" y="${(y25 + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="var(--down)" font-family="var(--mono)">25%</text>`
    + `<text x="${W - padR + 4}" y="${botT + 8}" text-anchor="start" font-size="9" fill="var(--up)" font-family="var(--mono)">+${Math.round(maxAbsNh)}</text>`
    + `<text x="${W - padR + 4}" y="${botT + botH}" text-anchor="start" font-size="9" fill="var(--down)" font-family="var(--mono)">-${Math.round(maxAbsNh)}</text>`
    + nhBars
    + `<path d="${p50Path}" fill="none" stroke="var(--purple)" stroke-width="2.0" stroke-linejoin="round" />`
    + evSvg
    + xTicks
    + `<g class="xh-layer" style="display:none;pointer-events:none;"></g>`
    + `<rect class="xh-overlay" x="${padL}" y="${topT}" width="${plotW}" height="${botT + botH - topT}" fill="transparent" style="cursor:crosshair;" />`
    + `</svg><div class="svg-float-tip hidden"></div></div>`;

  const e90Host = $('cycle30Chart').querySelector('.svg-tip-host');
  if (e90Host) {
    attachSvgCrosshair(e90Host, {
      W, H, padL, padR, topY: topT, botY: botT + botH, count: n, xAt, bandW: Math.max(4, barW + 2),
      markers: i => {
        const p = pts[i];
        return [
          { y: yNorm(Number(p.eqw || 100)), color: 'var(--brand)' },
          { y: yNorm(Number(p.hs_n || 100)), color: 'var(--warn)' },
          { y: yP50(Number(p.p50 || 50)), color: 'var(--purple)' }
        ];
      },
      renderTip: i => {
        const p = pts[i];
        const v = Number(p.n250 || 0);
        const diff = (Number(p.eqw || 100) - Number(p.hs_n || 100));
        return `<div class="tip-hd"><b>${fDate(p.d)}</b><span>90日广度</span></div>`
          + `<div class="tip-row"><span>全A等权·士兵</span><b class="brand">${p.eqw}</b></div>`
          + `<div class="tip-row"><span>沪深300·军官</span><b class="warn">${p.hs_n}</b></div>`
          + `<div class="tip-row"><span>士兵-军官差值</span><b class="${diff >= 0 ? 'up' : 'down'}">${diff >= 0 ? '+' : ''}${diff.toFixed(1)}</b></div>`
          + `<div class="tip-row"><span>累计腾落线</span><b class="teal">${Number(p.ad || 0) >= 0 ? '+' : ''}${p.ad}</b></div>`
          + `<div class="tip-row"><span>MA50上方占比</span><b class="purple">${p.p50}%</b></div>`
          + `<div class="tip-row"><span>250日 NH-NL</span><b class="${v >= 0 ? 'up' : 'down'}">${v >= 0 ? '+' : ''}${v} (${p.nh}/${p.nl})</b></div>`
          + (p.ev ? `<div class="tip-note">★ ${esc(p.ev)}</div>` : '');
      }
    });
  }

  const lastEv = evList.length ? `${fDate(evList[evList.length - 1].date).slice(5)} ${evList[evList.length - 1].tag}` : '常态无极值跃迁';
  $('cycle30Stats').innerHTML =
    `<div class="stat-pill"><span>军官 vs 士兵 (近20日)</span><b class="mono" style="font-size:0.8125rem;">${esc(b90.troop_label || '—')}</b></div>`
    + `<div class="stat-pill"><span>等权20d / 沪深300 20d</span><b class="mono ${pCls(b90.spread_20d_pct)}">${fPct(b90.eqw_ret20_pct)} / ${fPct(b90.hs300_ret20_pct)}</b></div>`
    + `<div class="stat-pill" title="${esc(b90.sample_scope || '')}"><span>最近广度跃迁打点</span><b class="mono" style="font-size:0.78125rem;">${esc(lastEv)}</b></div>`;
}

function renderCycle30() {
  const card = $('cycle30Card');
  if (!card) return;
  const cy = STATE.data && STATE.data.cycle_30d;
  const b90 = STATE.data && STATE.data.elder_market && STATE.data.elder_market.breadth_90d;
  const eb10 = STATE.data && STATE.data.market_cycle && STATE.data.market_cycle.elder_breadth_10y;
  const hasElder90 = !!(b90 && b90.ok && Array.isArray(b90.points) && b90.points.length >= 10);
  const hasElder10y = !!(eb10 && eb10.ok && Array.isArray(eb10.weekly) && eb10.weekly.length >= 30);
  const hasCycle30 = !!(cy && cy.ok && Array.isArray(cy.points) && cy.points.length >= 5);

  if (!hasElder90 && !hasElder10y && !hasCycle30) {
    card.classList.add('hidden');
    return;
  }
  card.classList.remove('hidden');

  let activeView = STATE.ovCycleView || 'elder90';
  if (activeView === 'elder90' && !hasElder90 && !hasElder10y) activeView = 'cycle30';
  if (activeView === 'cycle30' && !hasCycle30) activeView = 'elder90';

  const segEl = $('ovCycleViewSeg');
  if (segEl) {
    segEl.classList.toggle('hidden', !((hasElder90 || hasElder10y) && hasCycle30));
    segEl.querySelectorAll('[data-ovcy]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.ovcy === activeView);
    });
  }

  let eWin = ['90d', '1y', '5y', '10y'].includes(STATE.elderWin) ? STATE.elderWin : '90d';
  if (eWin !== '90d' && !hasElder10y) eWin = '90d';
  if (eWin === '90d' && !hasElder90 && hasElder10y) eWin = '1y';
  const eWinSeg = $('elderWinSeg');
  if (eWinSeg) {
    eWinSeg.classList.toggle('hidden', !(activeView === 'elder90' && hasElder10y));
    eWinSeg.querySelectorAll('[data-ewin]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.ewin === eWin);
    });
  }

  if (activeView === 'elder90') {
    if (eWin !== '90d' && hasElder10y) {
      _renderElderBreadthLongInner(eb10, eWin);
    } else {
      _renderElderBreadth90Inner(b90);
    }
    return;
  }

  if ($('cycle30Title')) $('cycle30Title').textContent = '近 30 交易日宽度 × 宽基 ETF 申购周期';
  const pts = cy.points;
  const n = pts.length;
  const last = pts[n - 1];
  const sumBroad = pts.reduce((a, p) => a + Number(p.broad_net_yi || 0), 0);
  $('cycle30Meta').textContent = `${fDate(pts[0].date).slice(5)} ~ ${fDate(last.date).slice(5)} (${n}日)`;

  const W = 640, H = 224, padL = 38, padR = 38, topT = 22, topH = 92, botT = 132, botH = 66;
  const xAt = i => padL + (n > 1 ? (i / (n - 1)) * (W - padL - padR) : 0);

  const rpsVals = pts.map(p => Number(p.mtp_rps_count || 0));
  const maxRps = Math.max(20, ...rpsVals);
  const shVals = pts.map(p => Number(p.sh_close || 0)).filter(v => v > 0);
  const minSh = shVals.length ? Math.min(...shVals) * 0.994 : 0;
  const maxSh = shVals.length ? Math.max(...shVals) * 1.006 : 1;

  const yRps = v => topT + topH - (v / maxRps) * (topH - 8);
  const ySh = v => topT + topH - ((v - minSh) / Math.max(1e-6, maxSh - minSh)) * (topH - 8);

  const rpsPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yRps(Number(p.mtp_rps_count || 0)).toFixed(1)}`).join(' ');
  const rpsArea = rpsPath + ` L${xAt(n - 1).toFixed(1)},${(topT + topH).toFixed(1)} L${xAt(0).toFixed(1)},${(topT + topH).toFixed(1)} Z`;
  const shPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${ySh(Number(p.sh_close || minSh)).toFixed(1)}`).join(' ');

  // 下半层：每日宽基 ETF 净申购双向柱
  const flows = pts.map(p => Number(p.broad_net_yi || 0));
  const maxAbsFlow = Math.max(15, ...flows.map(v => Math.abs(v)));
  const zeroY = botT + botH / 2;
  const barW = Math.max(5, Math.min(13, (W - padL - padR) / n * 0.62));
  let bars = `<line x1="${padL}" y1="${zeroY.toFixed(1)}" x2="${W - padR}" y2="${zeroY.toFixed(1)}" stroke="var(--border)" stroke-width="1" stroke-dasharray="3,3" />`;
  let peakIdx = 0;
  flows.forEach((v, i) => {
    if (Math.abs(v) > Math.abs(flows[peakIdx])) peakIdx = i;
    const h = Math.max(1.5, (Math.abs(v) / maxAbsFlow) * (botH / 2 - 4));
    const bx = xAt(i) - barW / 2;
    const by = v >= 0 ? zeroY - h : zeroY;
    const col = v >= 0 ? 'var(--up)' : 'var(--down)';
    bars += `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${col}" opacity="0.86"><title>${fDate(pts[i].date)} 宽基净申购 ${v >= 0 ? '+' : ''}${v}亿 | 双强 ${pts[i].mtp_rps_count}只 | 上证 ${pts[i].sh_close}</title></rect>`;
  });
  const pkVal = flows[peakIdx];
  const pkX = Math.min(W - padR - 26, Math.max(padL + 26, xAt(peakIdx)));
  const pkBarH = Math.max(1.5, (Math.abs(pkVal) / maxAbsFlow) * (botH / 2 - 4));
  const pkY = pkVal >= 0 ? (zeroY - pkBarH - 5) : (zeroY + pkBarH + 11);
  bars += `<text x="${pkX.toFixed(1)}" y="${pkY.toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" font-family="var(--mono)" fill="${pkVal >= 0 ? 'var(--up)' : 'var(--down)'}">${pkVal >= 0 ? '+' : ''}${pkVal.toFixed(0)}亿</text>`;

  // X 轴日期刻度（首 / 1/3 / 2/3 / 尾）
  const tickIdxs = Array.from(new Set([0, Math.floor(n / 3), Math.floor(2 * n / 3), n - 1]));
  const xTicks = tickIdxs.map(i =>
    `<text x="${xAt(i).toFixed(1)}" y="${H - 5}" text-anchor="middle" font-size="10" fill="var(--sub)" font-family="var(--mono)">${fDate(pts[i].date).slice(5)}</text>`
  ).join('');

  const svg = `<div class="svg-tip-host"><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" aria-label="近30日宽度与宽基申购">`
    + `<text x="${padL}" y="13" font-size="10.5" font-weight="700" fill="var(--brand)">● MTP+RPS双强(左轴)</text>`
    + `<text x="${padL + 128}" y="13" font-size="10.5" font-weight="700" fill="var(--warn)">┅ 上证指数(右轴)</text>`
    + `<text x="${W - padR}" y="13" text-anchor="end" font-size="10" fill="var(--sub)">下栏：宽基ETF每日净申购(亿)</text>`
    + `<line x1="${padL}" y1="${topT + topH}" x2="${W - padR}" y2="${topT + topH}" stroke="var(--border)" stroke-width="1" />`
    + `<text x="${padL - 4}" y="${topT + 8}" text-anchor="end" font-size="9.5" fill="var(--brand)" font-family="var(--mono)">${maxRps}</text>`
    + `<text x="${padL - 4}" y="${topT + topH}" text-anchor="end" font-size="9.5" fill="var(--sub)" font-family="var(--mono)">0</text>`
    + `<text x="${W - padR + 4}" y="${topT + 8}" text-anchor="start" font-size="9.5" fill="var(--warn)" font-family="var(--mono)">${Math.round(maxSh)}</text>`
    + `<text x="${W - padR + 4}" y="${topT + topH}" text-anchor="start" font-size="9.5" fill="var(--sub)" font-family="var(--mono)">${Math.round(minSh)}</text>`
    + `<path d="${rpsArea}" fill="var(--brand)" opacity="0.13" />`
    + `<path d="${rpsPath}" fill="none" stroke="var(--brand)" stroke-width="2.2" stroke-linejoin="round" />`
    + `<path d="${shPath}" fill="none" stroke="var(--warn)" stroke-width="1.6" stroke-dasharray="4,3" stroke-linejoin="round" />`
    + `<circle cx="${xAt(n - 1).toFixed(1)}" cy="${yRps(last.mtp_rps_count).toFixed(1)}" r="3.5" fill="var(--brand)" />`
    + bars
    + xTicks
    + `<g class="xh-layer" style="display:none;pointer-events:none;"></g>`
    + `<rect class="xh-overlay" x="${padL}" y="${topT}" width="${W - padL - padR}" height="${botT + botH - topT}" fill="transparent" style="cursor:crosshair;" />`
    + `</svg><div class="svg-float-tip hidden"></div></div>`;

  $('cycle30Chart').innerHTML = svg;
  const c30Host = $('cycle30Chart').querySelector('.svg-tip-host');
  if (c30Host) {
    attachSvgCrosshair(c30Host, {
      W, H, padL, padR, topY: topT, botY: botT + botH, count: n, xAt, bandW: Math.max(8, barW + 3),
      markers: i => {
        const p = pts[i];
        return [
          { y: yRps(Number(p.mtp_rps_count || 0)), color: 'var(--brand)' },
          { y: ySh(Number(p.sh_close || minSh)), color: 'var(--warn)' }
        ];
      },
      renderTip: i => {
        const p = pts[i];
        const fl = Number(p.broad_net_yi || 0);
        const amtRow = p.market_amount_yi != null ? `<div class="tip-row"><span>两市成交额</span><b>${Math.round(p.market_amount_yi)}亿</b></div>` : '';
        return `<div class="tip-hd"><b>${fDate(p.date)}</b><span>30日宽度</span></div>`
          + `<div class="tip-row"><span>MTP+RPS双强</span><b class="brand">${p.mtp_rps_count ?? '—'} 只</b></div>`
          + `<div class="tip-row"><span>上证指数</span><b class="warn">${p.sh_close != null ? Number(p.sh_close).toFixed(2) : '—'}</b></div>`
          + `<div class="tip-row"><span>宽基ETF净申购</span><b class="${fl >= 0 ? 'up' : 'down'}">${fl >= 0 ? '+' : ''}${fl.toFixed(1)} 亿</b></div>`
          + amtRow;
      }
    });
  }
  $('cycle30Stats').innerHTML =
    `<div class="stat-pill"><span>最新双强宽度</span><b class="mono">${last.mtp_rps_count} 只</b></div>`
    + `<div class="stat-pill"><span>近${n}日宽基净申购</span><b class="mono ${sumBroad >= 0 ? 'up' : 'down'}">${sumBroad >= 0 ? '+' : ''}${sumBroad.toFixed(0)} 亿</b></div>`
    + `<div class="stat-pill"><span>当日宽基申购</span><b class="mono ${last.broad_net_yi >= 0 ? 'up' : 'down'}">${last.broad_net_yi >= 0 ? '+' : ''}${Number(last.broad_net_yi || 0).toFixed(1)} 亿</b></div>`;
}

/* ================= 渲染国家队 / 神秘资金宽基 ETF 当日双层分时曲线雷达 ================= */
function _ntTimeToSlot(hhmm) {
  const m = String(hhmm || '').match(/^(\d{2}):(\d{2})$/);
  if (!m) return -1;
  const tot = Number(m[1]) * 60 + Number(m[2]);
  if (tot >= 570 && tot <= 690) return tot - 570;             // 09:30..11:30 -> 0..120
  if (tot >= 780 && tot <= 900) return 121 + (tot - 780);     // 13:00..15:00 -> 121..241
  return -1;
}

function setNtAxisMode(mode) {
  STATE.ntAxisMode = mode === 'zoom' ? 'zoom' : 'full';
  renderNationalTeam();
}

function renderNationalTeam() {
  if (typeof renderGjdTracker === 'function') renderGjdTracker();
  const nt = STATE.data && STATE.data.national_team;
  if (!nt || !nt.ok) {
    if ($('ntPulseChart')) $('ntPulseChart').innerHTML = '<div class="empty">暂无宽基 ETF 当日分时数据，可点击右上角「盘中直连分时」刷新</div>';
    if ($('ntWaves')) $('ntWaves').innerHTML = '';
    if ($('ntEtfGrid')) $('ntEtfGrid').innerHTML = '';
    return;
  }

  // 严格过滤并对齐当天 09:30~15:00 有效分时点（绝不混入跨日或盘后无效点）
  const rawTimes = nt.times || [];
  const rawAmts = nt.agg_amt_yi || [];
  const rawFlags = nt.spike_flags || [];
  const rawPcts = Array.isArray(nt.agg_pct) && nt.agg_pct.length === rawTimes.length ? nt.agg_pct : null;
  const rawTops = Array.isArray(nt.top_by_min) && nt.top_by_min.length === rawTimes.length ? nt.top_by_min : null;

  const pts = [];
  let cumRun = 0;
  for (let i = 0; i < rawTimes.length; i++) {
    const tm = String(rawTimes[i] || '').slice(0, 5);
    const slot = _ntTimeToSlot(tm);
    if (slot < 0) continue;
    const amt = Math.max(0, Number(rawAmts[i] || 0));
    cumRun += amt;
    pts.push({
      tm,
      slot,
      amt,
      cum: cumRun,
      pct: rawPcts ? Number(rawPcts[i] || 0) : null,
      spike: !!rawFlags[i],
      topTxt: rawTops ? (rawTops[i] || '') : ''
    });
  }

  const n = pts.length;
  const lastPt = n ? pts[n - 1] : null;
  const hasPct = !!(rawPcts && n >= 2);
  const isFullDayDone = !!(lastPt && (lastPt.slot >= 236 || lastPt.tm >= '14:57'));

  if ($('ntAxisSeg')) {
    $('ntAxisSeg').classList.toggle('hidden', isFullDayDone || n < 3);
    $('ntAxisSeg').querySelectorAll('[data-ntax]').forEach(b => {
      b.classList.toggle('active', b.dataset.ntax === (STATE.ntAxisMode || 'zoom'));
    });
  }

  const sigCls = nt.signal_level === 'strong' ? 'up' : (nt.signal_level === 'moderate' ? 'warn' : 'brand');
  const timeSpanBadge = lastPt
    ? `<span class="pill">${isFullDayDone ? '已收盘 09:30–15:00' : `⚡ 盘中实况 09:30–${esc(lastPt.tm)}`}</span>`
    : '';
  const pctBadge = (hasPct && lastPt && lastPt.pct != null)
    ? `<span class="pill ${pCls(lastPt.pct)}">全宽基(24只)合成 <b>${fPct(lastPt.pct)}</b></span>`
    : '';
  $('ntStatusPills').innerHTML =
    `<span class="pill ${sigCls}">${esc(nt.signal_label || '—')}</span>`
    + `<span class="pill">当日：<b>${fDate(nt.trade_date)}</b></span>`
    + timeSpanBadge
    + pctBadge
    + `<span class="pill">护盘波次：<b>${nt.wave_count || 0} 轮</b></span>`;

  if ($('ntCurveSubMeta')) {
    $('ntCurveSubMeta').textContent = lastPt
      ? `仅展示 ${fDate(nt.trade_date)} 当天曲线 · 移动光标看每分钟明细`
      : '移动光标查看每分钟明细';
  }

  const chartHost = $('ntPulseChart');
  if (chartHost && n >= 2) {
    const useZoom = !isFullDayDone && STATE.ntAxisMode === 'zoom';
    const W = 660, H = 256, padL = 48, padR = 46;
    const topT = 24, topH = 112;
    const botT = 158, botH = 70;
    const plotW = W - padL - padR;

    const xAt = i => useZoom
      ? (padL + (n > 1 ? (i / (n - 1)) * plotW : plotW / 2))
      : (padL + (pts[i].slot / 241) * plotW);

    // 识别盘中最后一分钟是否刚开始采集（避免刚跳分钟5秒时量能曲线出现假断崖）
    const lastForming = !isFullDayDone && n >= 3 && pts[n - 1].amt < pts[n - 2].amt * 0.42;
    const solidAmtEnd = lastForming ? (n - 2) : (n - 1);

    // ---- 上栏：当天 10 大宽基合成涨跌幅分时曲线（若离线静态旧快照无 pct 则平滑退化为当日累计成交曲线） ----
    let topSvg = '';
    let yTopAt = () => topT + topH / 2;
    if (hasPct) {
      const pctVals = pts.map(p => Number(p.pct || 0));
      const maxDev = Math.max(0.25, ...pctVals.map(v => Math.abs(v))) * 1.18;
      const pHi = maxDev, pLo = -maxDev;
      yTopAt = v => topT + ((pHi - v) / (pHi - pLo)) * topH;
      const zeroY = yTopAt(0);

      const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yTopAt(p.pct).toFixed(1)}`).join(' ');
      const areaPath = `${linePath} L${xAt(n - 1).toFixed(1)},${zeroY.toFixed(1)} L${xAt(0).toFixed(1)},${zeroY.toFixed(1)} Z`;
      const lastCol = lastPt.pct >= 0 ? 'var(--up)' : 'var(--down)';

      const spikeDots = pts.map((p, i) => p.spike
        ? `<circle cx="${xAt(i).toFixed(1)}" cy="${yTopAt(p.pct).toFixed(1)}" r="3.8" fill="var(--up)" stroke="#fff" stroke-width="1.3"><title>${p.tm} 国家队放量脉冲 ${p.amt.toFixed(2)}亿 (${fPct(p.pct)})</title></circle>`
        : ''
      ).join('');

      const lx = xAt(n - 1), ly = yTopAt(lastPt.pct);
      const lblOnLeft = lx > W - padR - 92;
      const liveCallout = `<circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="3.6" fill="${lastCol}" stroke="var(--surface)" stroke-width="1.6" />`
        + `<text x="${(lblOnLeft ? lx - 7 : lx + 7).toFixed(1)}" y="${(ly + 3.5).toFixed(1)}" text-anchor="${lblOnLeft ? 'end' : 'start'}" font-size="9.6" font-weight="800" font-family="var(--mono)" fill="${lastCol}">${lastPt.tm} ${fPct(lastPt.pct)}</text>`;

      topSvg = `<text x="${padL}" y="14" font-size="10.2" font-weight="700" fill="${lastCol}">━ 全宽基总盘(24只)当日合成走势 (${fPct(lastPt.pct)})</text>`
        + `<text x="${W - padR}" y="14" text-anchor="end" font-size="9.6" fill="var(--sub)">● 红点=异常放量护盘脉冲时刻</text>`
        + `<rect x="${padL}" y="${topT}" width="${plotW}" height="${topH}" fill="none" stroke="var(--border)" stroke-width="1" />`
        + `<line x1="${padL}" y1="${(topT + topH * 0.25).toFixed(1)}" x2="${W - padR}" y2="${(topT + topH * 0.25).toFixed(1)}" stroke="var(--border)" stroke-width="0.7" stroke-dasharray="2,3" />`
        + `<line x1="${padL}" y1="${zeroY.toFixed(1)}" x2="${W - padR}" y2="${zeroY.toFixed(1)}" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="4,3" />`
        + `<line x1="${padL}" y1="${(topT + topH * 0.75).toFixed(1)}" x2="${W - padR}" y2="${(topT + topH * 0.75).toFixed(1)}" stroke="var(--border)" stroke-width="0.7" stroke-dasharray="2,3" />`
        + `<text x="${padL - 5}" y="${topT + 9}" text-anchor="end" font-size="9.4" font-family="var(--mono)" fill="var(--up)">+${pHi.toFixed(2)}%</text>`
        + `<text x="${padL - 5}" y="${(zeroY + 3).toFixed(1)}" text-anchor="end" font-size="9.4" font-weight="700" font-family="var(--mono)" fill="var(--sub)">0.00%</text>`
        + `<text x="${padL - 5}" y="${topT + topH}" text-anchor="end" font-size="9.4" font-family="var(--mono)" fill="var(--down)">${pLo.toFixed(2)}%</text>`
        + `<text x="${W - padR + 5}" y="${(zeroY + 3).toFixed(1)}" text-anchor="start" font-size="9.2" font-family="var(--mono)" fill="var(--sub)">昨收</text>`
        + `<path d="${areaPath}" fill="${lastCol}" opacity="0.10" />`
        + `<path d="${linePath}" fill="none" stroke="${lastCol}" stroke-width="2.05" stroke-linejoin="round" stroke-linecap="round" />`
        + spikeDots
        + liveCallout;
    } else {
      const maxCum = Math.max(1, lastPt.cum) * 1.08;
      yTopAt = v => topT + ((maxCum - v) / maxCum) * topH;
      const cumPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yTopAt(p.cum).toFixed(1)}`).join(' ');
      const cumArea = `${cumPath} L${xAt(n - 1).toFixed(1)},${(topT + topH).toFixed(1)} L${xAt(0).toFixed(1)},${(topT + topH).toFixed(1)} Z`;
      topSvg = `<text x="${padL}" y="14" font-size="10.2" font-weight="700" fill="var(--brand)">━ 全宽基总盘(24只)当日累计成交额曲线 (${lastPt.cum.toFixed(1)}亿)</text>`
        + `<rect x="${padL}" y="${topT}" width="${plotW}" height="${topH}" fill="none" stroke="var(--border)" stroke-width="1" />`
        + `<text x="${padL - 5}" y="${topT + 9}" text-anchor="end" font-size="9.4" font-family="var(--mono)" fill="var(--brand)">${maxCum.toFixed(0)}亿</text>`
        + `<text x="${padL - 5}" y="${topT + topH}" text-anchor="end" font-size="9.4" font-family="var(--mono)" fill="var(--sub)">0</text>`
        + `<path d="${cumArea}" fill="var(--brand)" opacity="0.11" />`
        + `<path d="${cumPath}" fill="none" stroke="var(--brand)" stroke-width="2.0" stroke-linejoin="round" />`
        + `<circle cx="${xAt(n - 1).toFixed(1)}" cy="${yTopAt(lastPt.cum).toFixed(1)}" r="3.4" fill="var(--brand)" />`;
    }

    // ---- 下栏：当天每分钟成交额连续曲线 + 5分钟均量线 + 异常脉冲高亮针 ----
    const thresh = Math.max(Number(nt.baseline_med_yi || 0.2) * 3.2, 2.5);
    let peakI = 0;
    for (let i = 0; i <= solidAmtEnd; i++) {
      if (i >= 3 && (peakI < 3 || pts[i].amt > pts[peakI].amt)) peakI = i;
      else if (solidAmtEnd < 3 && pts[i].amt > pts[peakI].amt) peakI = i;
    }
    const maxRawAmt = Math.max(0.5, ...pts.slice(0, solidAmtEnd + 1).map(p => p.amt));
    const showThreshLine = thresh <= maxRawAmt * 1.25;
    const yMaxAmt = Math.max(maxRawAmt, showThreshLine ? thresh : 0) * 1.14;
    const yAmtAt = v => botT + botH - (Math.min(yMaxAmt, Math.max(0, v)) / Math.max(0.01, yMaxAmt)) * botH;

    const solidPts = pts.slice(0, solidAmtEnd + 1);
    const amtCurvePath = solidPts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAmtAt(p.amt).toFixed(1)}`).join(' ');
    const amtAreaPath = solidPts.length >= 2
      ? `${amtCurvePath} L${xAt(solidAmtEnd).toFixed(1)},${(botT + botH).toFixed(1)} L${xAt(0).toFixed(1)},${(botT + botH).toFixed(1)} Z`
      : '';
    const formingSeg = lastForming
      ? `<line x1="${xAt(solidAmtEnd).toFixed(1)}" y1="${yAmtAt(pts[solidAmtEnd].amt).toFixed(1)}" x2="${xAt(n - 1).toFixed(1)}" y2="${yAmtAt(pts[n - 1].amt).toFixed(1)}" stroke="var(--brand)" stroke-width="1.3" stroke-dasharray="3,2" opacity="0.7" />`
      : '';

    const ma5Path = solidPts.map((_, i) => {
      const sl = solidPts.slice(Math.max(0, i - 4), i + 1);
      const avg = sl.reduce((a, x) => a + x.amt, 0) / sl.length;
      return `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAmtAt(avg).toFixed(1)}`;
    }).join(' ');

    const spikeNeedles = solidPts.map((p, i) => p.spike
      ? `<line x1="${xAt(i).toFixed(1)}" y1="${(botT + botH).toFixed(1)}" x2="${xAt(i).toFixed(1)}" y2="${yAmtAt(p.amt).toFixed(1)}" stroke="var(--up)" stroke-width="2.2" opacity="0.9" />`
        + `<circle cx="${xAt(i).toFixed(1)}" cy="${yAmtAt(p.amt).toFixed(1)}" r="2.8" fill="var(--up)" />`
      : ''
    ).join('');

    const thSvg = showThreshLine
      ? `<line x1="${padL}" y1="${yAmtAt(thresh).toFixed(1)}" x2="${W - padR}" y2="${yAmtAt(thresh).toFixed(1)}" stroke="var(--warn)" stroke-width="1" stroke-dasharray="4,3" opacity="0.88" />`
        + `<text x="${W - padR + 4}" y="${(yAmtAt(thresh) + 3).toFixed(1)}" text-anchor="start" font-size="8.8" font-weight="700" font-family="var(--mono)" fill="var(--warn)">阈值${thresh.toFixed(1)}</text>`
      : '';

    // 午休分隔虚线、未开盘留白区提示与 X 轴真实时间刻度（绝不把 09:44 错标成 15:00）
    let noonLineSvg = '';
    let futureMaskSvg = '';
    let xTicksSvg = '';
    if (!useZoom) {
      const noonX = padL + (120.5 / 241) * plotW;
      noonLineSvg = `<line x1="${noonX.toFixed(1)}" y1="${topT}" x2="${noonX.toFixed(1)}" y2="${topT + topH}" stroke="var(--border)" stroke-width="1" stroke-dasharray="3,3" />`
        + `<line x1="${noonX.toFixed(1)}" y1="${botT}" x2="${noonX.toFixed(1)}" y2="${botT + botH}" stroke="var(--border)" stroke-width="1" stroke-dasharray="3,3" />`;
      if (!isFullDayDone && n >= 2) {
        const curX = xAt(n - 1);
        const remW = (W - padR) - curX;
        if (remW > 70) {
          futureMaskSvg = `<rect x="${curX.toFixed(1)}" y="${topT}" width="${remW.toFixed(1)}" height="${topH}" fill="var(--muted)" opacity="0.035" pointer-events="none" />`
            + `<rect x="${curX.toFixed(1)}" y="${botT}" width="${remW.toFixed(1)}" height="${botH}" fill="var(--muted)" opacity="0.035" pointer-events="none" />`
            + `<line x1="${curX.toFixed(1)}" y1="${topT}" x2="${curX.toFixed(1)}" y2="${topT + topH}" stroke="var(--brand)" stroke-width="0.9" stroke-dasharray="2,3" opacity="0.45" />`
            + `<text x="${(curX + remW / 2).toFixed(1)}" y="${(topT + topH - 8).toFixed(1)}" text-anchor="middle" font-size="9.0" fill="var(--muted)" opacity="0.78">待交易时段 (${esc(lastPt.tm)} → 15:00)</text>`;
        }
      }
      const stdTicks = [
        { s: 0, t: '09:30', a: 'start' },
        { s: 60, t: '10:30', a: 'middle' },
        { s: 120.5, t: '11:30/13:00', a: 'middle' },
        { s: 181, t: '14:00', a: 'middle' },
        { s: 241, t: '15:00', a: 'end' }
      ];
      xTicksSvg = stdTicks.map(tk =>
        `<text x="${(padL + (tk.s / 241) * plotW).toFixed(1)}" y="${H - 6}" text-anchor="${tk.a}" font-size="9.5" fill="var(--sub)" font-family="var(--mono)">${tk.t}</text>`
      ).join('');
    } else {
      const noonIdx = pts.findIndex(p => p.slot >= 121);
      if (noonIdx > 0) {
        const nx = (xAt(noonIdx - 1) + xAt(noonIdx)) / 2;
        noonLineSvg = `<line x1="${nx.toFixed(1)}" y1="${topT}" x2="${nx.toFixed(1)}" y2="${topT + topH}" stroke="var(--border)" stroke-width="1" stroke-dasharray="3,3" />`
          + `<line x1="${nx.toFixed(1)}" y1="${botT}" x2="${nx.toFixed(1)}" y2="${botT + botH}" stroke="var(--border)" stroke-width="1" stroke-dasharray="3,3" />`;
      }
      const idxs = Array.from(new Set([0, Math.floor((n - 1) * 0.25), Math.floor((n - 1) * 0.5), Math.floor((n - 1) * 0.75), n - 1]));
      xTicksSvg = idxs.map((idx, k) =>
        `<text x="${xAt(idx).toFixed(1)}" y="${H - 6}" text-anchor="${k === 0 ? 'start' : (k === idxs.length - 1 ? 'end' : 'middle')}" font-size="9.5" font-weight="${k === idxs.length - 1 ? '700' : '400'}" fill="${k === idxs.length - 1 ? 'var(--brand)' : 'var(--sub)'}" font-family="var(--mono)">${esc(pts[idx].tm)}</text>`
      ).join('');
    }

    const pkPt = pts[peakI];
    const subHdrRight = showThreshLine
      ? `盘中峰值 ${pkPt.tm} (${pkPt.amt.toFixed(2)}亿/分)`
      : `峰值 ${pkPt.tm} (${pkPt.amt.toFixed(2)}亿/分) · 脉冲阈值 ≥${thresh.toFixed(1)}亿/分`;

    chartHost.innerHTML = `<div class="svg-tip-host"><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" aria-label="24只全宽基总盘ETF当日分时曲线">`
      + topSvg
      + `<text x="${padL}" y="${botT - 6}" font-size="9.8" font-weight="700" fill="var(--brand)">━ 每分钟合计成交额曲线(亿/分)</text>`
      + `<text x="${padL + 158}" y="${botT - 6}" font-size="9.5" font-weight="700" fill="var(--warn)">━ 5分钟均量</text>`
      + `<text x="${W - padR}" y="${botT - 6}" text-anchor="end" font-size="9.3" fill="var(--sub)" font-family="var(--mono)">${esc(subHdrRight)}</text>`
      + `<rect x="${padL}" y="${botT}" width="${plotW}" height="${botH}" fill="none" stroke="var(--border)" stroke-width="1" />`
      + `<text x="${padL - 5}" y="${botT + 9}" text-anchor="end" font-size="9.2" font-family="var(--mono)" fill="var(--sub)">${yMaxAmt.toFixed(1)}亿</text>`
      + `<text x="${padL - 5}" y="${botT + botH}" text-anchor="end" font-size="9.2" font-family="var(--mono)" fill="var(--sub)">0</text>`
      + (amtAreaPath ? `<path d="${amtAreaPath}" fill="var(--brand)" opacity="0.14" />` : '')
      + (amtCurvePath ? `<path d="${amtCurvePath}" fill="none" stroke="var(--brand)" stroke-width="1.75" stroke-linejoin="round" />` : '')
      + formingSeg
      + (ma5Path ? `<path d="${ma5Path}" fill="none" stroke="var(--warn)" stroke-width="1.35" opacity="0.9" stroke-linejoin="round" />` : '')
      + thSvg
      + spikeNeedles
      + futureMaskSvg
      + noonLineSvg
      + xTicksSvg
      + `<g class="xh-layer" style="display:none;pointer-events:none;"></g>`
      + `<rect class="xh-overlay" x="${padL}" y="${topT}" width="${plotW}" height="${botT + botH - topT}" fill="transparent" style="cursor:crosshair;" />`
      + `</svg><div class="svg-float-tip hidden"></div></div>`;

    const tipHost = chartHost.querySelector('.svg-tip-host');
    if (tipHost && typeof attachSvgCrosshair === 'function') {
      const baseMed = Math.max(0.01, Number(nt.baseline_med_yi || 0.2));
      attachSvgCrosshair(tipHost, {
        W, H, padL, padR, topY: topT, botY: botT + botH, count: n, xAt, bandW: 6,
        markers: i => {
          const p = pts[i];
          return [
            { y: hasPct ? yTopAt(p.pct) : yTopAt(p.cum), color: hasPct ? (p.pct >= 0 ? 'var(--up)' : 'var(--down)') : 'var(--brand)' },
            { y: yAmtAt(p.amt), color: p.spike ? 'var(--up)' : 'var(--brand)' }
          ];
        },
        renderTip: i => {
          const p = pts[i];
          const isFormingHere = lastForming && i === n - 1;
          const mult = (p.amt / baseMed).toFixed(1);
          return `<div class="tip-hd"><b>${fDate(nt.trade_date)} ${esc(p.tm)}</b><span>${p.spike ? '🏛️ 护盘脉冲' : (isFormingHere ? '⚡ 当前采集中' : '当日分时')}</span></div>`
            + (hasPct ? `<div class="tip-row"><span>24宽基合成涨跌</span><b class="${pCls(p.pct)}">${fPct(p.pct)}</b></div>` : '')
            + `<div class="tip-row"><span>该分钟合计成交</span><b class="${p.spike ? 'up' : 'brand'}">${p.amt.toFixed(2)} 亿 (${mult}x常态)</b></div>`
            + `<div class="tip-row"><span>截至该分累计成交</span><b>${p.cum.toFixed(1)} 亿</b></div>`
            + (p.topTxt ? `<div class="tip-note">主力宽基：${esc(p.topTxt)}</div>` : '');
        }
      });
    }
  } else if (chartHost) {
    chartHost.innerHTML = '<div class="empty">当日开盘分时点不足（开盘满 2 分钟后自动绘制当日曲线）</div>';
  }

  $('ntStatsStrip').innerHTML =
    `<div class="stat-pill"><span>全宽基(24只)当日成交</span><b class="mono">${Number(nt.total_amt_yi || 0).toFixed(1)} 亿</b></div>`
    + `<div class="stat-pill"><span>异常护盘脉冲成交</span><b class="mono up">${Number(nt.pulse_amt_yi || 0).toFixed(1)} 亿</b></div>`
    + `<div class="stat-pill"><span>常态中位 / 分钟</span><b class="mono">${Number(nt.baseline_med_yi || 0).toFixed(2)} 亿</b></div>`;

  const waves = nt.waves || [];
  $('ntWavesMeta').textContent = `共捕获 ${waves.length} 轮显著脉冲`;
  $('ntWaves').innerHTML = waves.length ? waves.map((w, idx) => {
    const lds = (w.leaders || []).map(l => `${esc(l.name)} ${l.amt_yi}亿`).join(' · ') || '多宽基共振';
    return `<div class="wave-row">`
      + `<div style="min-width:0;">`
      + `<div><b>#${idx + 1} ${esc(w.start)}–${esc(w.end)}</b> <span class="sub">(${w.mins}分钟 · 峰值${w.peak_yi}亿/分 · ${w.peak_ratio}x常态)</span></div>`
      + `<div class="sub" style="font-size:0.78125rem;margin-top:2px;">主力方向：${lds}</div>`
      + `</div>`
      + `<div class="mono up" style="font-size:0.9375rem;font-weight:800;flex-shrink:0;">${w.amt_yi}亿</div>`
      + `</div>`;
  }).join('') : '<div class="empty" style="padding:14px;">当日未监测到异常放量护盘波次</div>';

  const etfs = nt.etfs || [];
  $('ntEtfMeta').textContent = `${etfs.length} 只核心宽基（覆盖全市场 ~90% 宽基成交）`;
  $('ntEtfGrid').className = 'clean-tbl-host';
  $('ntEtfGrid').innerHTML = etfs.length
    ? `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>#</th><th>宽基ETF / 代码</th><th>宽基阵营</th><th>现价</th><th>当日涨跌</th><th>当日成交额</th><th>异常脉冲(分/额)</th><th>盘中峰值(倍数)</th><th>操作</th></tr></thead><tbody>`
      + etfs.map((e, idx) => {
        const isHot = Number(e.spike_amt_yi || 0) >= 5.0 || Number(e.peak_ratio || 0) >= 15;
        return `<tr class="${isHot ? 'row-danger' : ''}" onclick="openChartDrawer('${_jsArg(e.code)}','${_jsArg(e.full_name || e.name)}','',null)">`
          + `<td class="mono sub">${idx + 1}</td>`
          + `<td><b class="tbl-nm">${esc(e.full_name || e.name)}</b> <span class="mono sub">${esc(e.code)}</span>${isHot ? ' <span class="badge b-up">⚡强脉冲</span>' : ''}</td>`
          + `<td><span class="badge b-brand" style="margin-left:0;">${esc(e.group || '宽基')}</span></td>`
          + `<td class="mono">${e.close != null ? `<b>¥${Number(e.close).toFixed(3)}</b>` : '—'}</td>`
          + `<td class="mono ${pCls(e.pct)}"><b>${fPct(e.pct)}</b></td>`
          + `<td class="mono"><b>${Number(e.total_amt_yi || 0).toFixed(2)}亿</b></td>`
          + `<td class="mono ${e.spike_mins > 0 ? 'up' : 'sub'}">${e.spike_mins || 0}分 / ${Number(e.spike_amt_yi || 0).toFixed(2)}亿</td>`
          + `<td class="mono sub">${esc(e.peak_time || '—')} (${e.peak_ratio || 0}x)</td>`
          + `<td onclick="event.stopPropagation()"><button class="chart-btn" onclick="openChartDrawer('${_jsArg(e.code)}','${_jsArg(e.full_name || e.name)}','',null)">📈K线</button></td>`
          + `</tr>`;
      }).join('')
      + `</tbody></table></div>`
    : '<div class="empty">暂无宽基 ETF 分时成交明细</div>';
}


/* ================= 渲染陶博士式 ZSETF 全市场 ETF 资金申赎雷达 ================= */
function renderZsetf() {
  const z = STATE.data && STATE.data.zsetf;
  if (!z || !z.summary) {
    if ($('zsetfKpis')) $('zsetfKpis').innerHTML = '';
    if ($('zsetfBroadBars')) $('zsetfBroadBars').innerHTML = '<div class="empty">暂无 ZSETF 份额申赎数据</div>';
    if ($('zsetfList')) $('zsetfList').innerHTML = '';
    return;
  }
  const s = z.summary;
  const fmtFlow = v => `${Number(v || 0) >= 0 ? '+' : ''}${Number(v || 0).toFixed(1)}亿`;
  $('zsetfKpis').innerHTML = [
    { lbl: '8大宽基 1日净申购', val: `<span class="${pCls(s.broad_1d_yi)}">${fmtFlow(s.broad_1d_yi)}</span>`, sub: `5日 ${fmtFlow(s.broad_5d_yi)}` },
    { lbl: '8大宽基 20日累计', val: `<span class="${pCls(s.broad_20d_yi)}">${fmtFlow(s.broad_20d_yi)}</span>`, sub: `${fDate(z.prev20_date).slice(5)} ~ ${fDate(z.trade_date).slice(5)}` },
    { lbl: '全权益ETF 1日净申购', val: `<span class="${pCls(s.equity_1d_yi)}">${fmtFlow(s.equity_1d_yi)}</span>`, sub: `覆盖 ${z.etf_count || 0} 只非货债ETF` },
    { lbl: '全权益ETF 20日累计', val: `<span class="${pCls(s.equity_20d_yi)}">${fmtFlow(s.equity_20d_yi)}</span>`, sub: `5日 ${fmtFlow(s.equity_5d_yi)}` }
  ].map(k => `<div class="kpi" style="cursor:default;"><div class="kpi-lbl">${k.lbl}</div><div class="kpi-val" style="font-size:1.125rem;">${k.val}</div><div class="kpi-sub">${k.sub}</div></div>`).join('');

  const key = STATE.zsetfWin === '20d' ? 'net_20d' : (STATE.zsetfWin === '5d' ? 'net_5d' : 'net_1d');
  const groups = (z.broad_groups || []).slice().sort((a, b) => Number(b[key] || 0) - Number(a[key] || 0));
  const maxAbs = Math.max(5, ...groups.map(g => Math.abs(Number(g[key] || 0))));
  $('zsetfBroadBars').innerHTML = groups.map(g => {
    const v = Number(g[key] || 0);
    const wPct = Math.min(48, Math.max(2, Math.round(Math.abs(v) / maxAbs * 48)));
    return `<div class="flow-row" style="cursor:pointer;" title="点击在下方展开 ${esc(g.name)} 阵营份额×净申赎三联曲线" onclick="if(typeof selectEtfShareTri==='function')selectEtfShareTri('CAMP_${_jsArg(g.name)}',true)">`
      + `<div class="flow-lbl">${esc(g.name)}</div>`
      + `<div class="flow-track"><div class="flow-mid"></div><div class="flow-fill ${v >= 0 ? 'pos' : 'neg'}" style="width:${wPct}%"></div></div>`
      + `<div class="flow-val ${pCls(v)}">${v >= 0 ? '+' : ''}${v.toFixed(1)}亿</div>`
      + `<div class="flow-aum">${Math.round(g.aum_yi || 0)}亿</div>`
      + `</div>`;
  }).join('');

  if (typeof renderEtfShareTriPanel === 'function') {
    renderEtfShareTriPanel();
  }

  if ($('zsetfNote')) {
    $('zsetfNote').textContent = `数据日 ${fDate(z.trade_date)}（已剔除货币/纯债ETF；份数严格按 Tushare 万份量纲折算）`;
  }

  let list = [];
  let valKey = 'net_1d', chgKey = 'chg_1d_pct', winLbl = '1日';
  if (STATE.zsetfFilter === 'contra') { list = z.contrarian_buy_1d || []; }
  else if (STATE.zsetfFilter === 'out1d') { list = z.top_outflow_1d || []; }
  else if (STATE.zsetfFilter === 'in5d') { list = z.top_inflow_5d || []; valKey = 'net_5d'; chgKey = 'chg_5d_pct'; winLbl = '5日'; }
  else if (STATE.zsetfFilter === 'in20d') { list = z.top_inflow_20d || []; valKey = 'net_20d'; chgKey = 'chg_20d_pct'; winLbl = '20日'; }
  else { list = z.top_inflow_1d || []; }

  const maxCard = Math.max(1, ...list.map(x => Math.abs(Number(x[valKey] || 0))));
  if (STATE.listViewMode !== 'card') {
    $('zsetfList').className = 'clean-tbl-host';
    $('zsetfList').innerHTML = list.length
      ? `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>#</th><th>ETF名称 / 代码</th><th>类别</th><th>现价 / 当日</th><th>${winLbl}净申购(份额变化)</th><th>5日 / 20日净申购</th><th>最新规模</th><th>操作</th></tr></thead><tbody>`
        + list.map((r, i) => {
          const nv = Number(r[valKey] || 0);
          const cv = Number(r[chgKey] || 0);
          const catB = r.cat === 'broad' ? `<span class="badge b-brand" style="margin-left:0;">${esc(r.subcat)}</span>`
            : (r.cat === 'cross_border' ? `<span class="badge b-purple" style="margin-left:0;">跨境</span>`
            : (r.cat === 'commodity' ? `<span class="badge b-warn" style="margin-left:0;">商品</span>` : `<span class="badge b-neu" style="margin-left:0;">行业主题</span>`));
          return `<tr onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','',null)">`
            + `<td class="mono sub">${i + 1}</td>`
            + `<td><b class="tbl-nm">${esc(r.name)}</b> <span class="mono sub">${r.code6}</span></td>`
            + `<td>${catB}</td>`
            + `<td class="mono"><b>¥${r.close}</b> <span class="${pCls(r.pct)}">(${fPct(r.pct)})</span></td>`
            + `<td class="mono ${pCls(nv)}"><b>${nv >= 0 ? '+' : ''}${nv.toFixed(2)}亿</b> <span class="sub">(${cv >= 0 ? '+' : ''}${cv.toFixed(2)}%)</span></td>`
            + `<td class="mono"><span class="${pCls(r.net_5d)}">${r.net_5d >= 0 ? '+' : ''}${r.net_5d}亿</span> / <span class="${pCls(r.net_20d)}">${r.net_20d >= 0 ? '+' : ''}${r.net_20d}亿</span></td>`
            + `<td class="mono sub">${r.aum_yi}亿</td>`
            + `<td onclick="event.stopPropagation()" style="white-space:nowrap;"><button class="chart-btn" style="margin-right:4px;" onclick="if(typeof selectEtfShareTri==='function')selectEtfShareTri('${_jsArg(r.code6)}',true)">📊份额</button><button class="chart-btn" onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','',null)">📈K线</button></td>`
            + `</tr>`;
        }).join('')
        + `</tbody></table></div>`
      : '<div class="empty">当前筛选条件下暂无 ETF 记录</div>';
    return;
  }
  $('zsetfList').className = 'card-grid-2';
  $('zsetfList').innerHTML = list.map((r, i) => {
    const nv = Number(r[valKey] || 0);
    const cv = Number(r[chgKey] || 0);
    const barW = Math.max(6, Math.round(Math.abs(nv) / maxCard * 100));
    const catB = r.cat === 'broad' ? `<span class="badge b-brand">${esc(r.subcat)}</span>`
      : (r.cat === 'cross_border' ? `<span class="badge b-purple">跨境</span>`
      : (r.cat === 'commodity' ? `<span class="badge b-warn">商品</span>` : `<span class="badge" style="background:var(--surface-2);color:var(--sub);">行业主题</span>`));
    return `<div class="scard">`
      + `<div class="scard-bar ${nv >= 0 ? 'up-b' : 'dn-b'}" style="width:${barW}%"></div>`
      + `<div class="scard-body">`
      + `<div class="sc-row1">`
      + `<div class="sc-left"><span class="sc-rank ${i < 3 ? 'top3' : ''}">${i + 1}</span><span class="sc-name clickable-title" onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','',null)">${esc(r.name)}</span><span class="sc-code">${r.code6}</span>${catB}`
      + `<div class="sub" style="font-size:0.78125rem;margin-top:3px;">现价 ¥${r.close} (<span class="${pCls(r.pct)}">${fPct(r.pct)}</span>) · 规模 ${r.aum_yi}亿 (${r.share_yi}亿份)</div></div>`
      + `<div class="sc-right"><div class="sc-amt ${pCls(nv)}">${nv >= 0 ? '+' : ''}${nv.toFixed(2)}亿</div><div class="sc-pct sub">${winLbl}份额 ${cv >= 0 ? '+' : ''}${cv.toFixed(2)}%</div></div>`
      + `</div>`
      + `<div class="sc-row2"><span>日成交 ${r.amount_yi}亿 · 5日 ${r.net_5d >= 0 ? '+' : ''}${r.net_5d}亿 · 20日 ${r.net_20d >= 0 ? '+' : ''}${r.net_20d}亿</span>${qLinks(r.code6, '', r.name)}</div>`
      + `</div></div>`;
  }).join('') || '<div class="empty">当前筛选条件下暂无 ETF 记录</div>';
}

/* ================= 渲染场内 ETF 量化底仓轮动信号 ================= */
function renderEtfRotation() {
  const rot = STATE.data && STATE.data.etf_rotation;
  const box = $('rotActionBox');
  if (!rot || !rot.ok) {
    if (box) { box.className = 'guidance'; box.innerHTML = '<b>⚖️ 场内 ETF 量化底仓信号</b>暂无数据'; }
    if ($('rotList')) $('rotList').innerHTML = '<div class="empty">暂无全球五大类 ETF 轮动信号</div>';
    return;
  }
  const hasRisk = (rot.momentum_alloc || []).some(a => a.code6 !== '511010');
  if (box) {
    box.className = 'guidance ' + (hasRisk ? 'warm' : 'cold');
    const allocPills = (rot.momentum_alloc || []).map(a =>
      `<span class="pill brand" style="margin-top:5px;">${esc(a.name)} (${a.code6}) · <b>${a.weight}%</b></span>`
    ).join('');
    box.innerHTML = `<b>⚖️ 当期量化轮动建议（${fDate(rot.trade_date)}）</b>${esc(rot.action || '')}<div class="pill-row" style="margin:4px 0 0;">${allocPills}</div>`;
  }
  if (!$('rotList')) return;
  if (STATE.listViewMode !== 'card') {
    $('rotList').className = 'clean-tbl-host';
    $('rotList').innerHTML = (rot.rows || []).length
      ? `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>#</th><th>大类ETF / 代码</th><th>资产定位</th><th>现价 / 当日</th><th>20日涨跌</th><th>MA20滤网</th><th>R²动量分</th><th>60日ERC底仓权重(波动率)</th><th>操作</th></tr></thead><tbody>`
        + (rot.rows || []).map((r, idx) => {
          const maB = r.above_ma20 ? `<span class="badge b-up" style="margin-left:0;">站上MA20</span>` : `<span class="badge b-neu" style="margin-left:0;">跌破MA20</span>`;
          return `<tr class="${r.qualified ? 'row-ok' : ''}" onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','',null)">`
            + `<td class="mono sub">${idx + 1}</td>`
            + `<td><b class="tbl-nm">${esc(r.name)}</b> <span class="mono sub">${r.code6}</span>${r.qualified ? ' <span class="badge b-warn">入选动量池</span>' : ''}</td>`
            + `<td class="sub">${esc(r.role)}</td>`
            + `<td class="mono"><b>¥${r.close}</b> <span class="${pCls(r.pct)}">(${fPct(r.pct)})</span></td>`
            + `<td class="mono ${pCls(r.ret20_pct)}"><b>${fPct(r.ret20_pct)}</b></td>`
            + `<td>${maB} <span class="mono sub">¥${r.ma20}</span></td>`
            + `<td class="mono ${pCls(r.mom_score)}"><b>${Number(r.mom_score) > 0 ? '+' : ''}${Number(r.mom_score || 0).toFixed(1)}</b></td>`
            + `<td class="mono"><b>${r.erc_weight_pct}%</b> <span class="sub">(波动${r.vol60_pct}%)</span></td>`
            + `<td onclick="event.stopPropagation()" style="white-space:nowrap;"><button class="chart-btn" style="margin-right:4px;" onclick="if(typeof selectEtfShareTri==='function')selectEtfShareTri('${_jsArg(r.code6)}',true)">📊份额</button><button class="chart-btn" onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','',null)">📈K线</button></td>`
            + `</tr>`;
        }).join('')
        + `</tbody></table></div>`
      : '<div class="empty">暂无全球五大类 ETF 轮动信号</div>';
    return;
  }
  $('rotList').className = 'stock-cards';
  $('rotList').innerHTML = (rot.rows || []).map((r, idx) => {
    const maB = r.above_ma20 ? `<span class="badge b-up">站上MA20</span>` : `<span class="badge" style="background:var(--down-bg);color:var(--down);">跌破MA20</span>`;
    const qB = r.qualified ? `<span class="badge b-warn">入选动量池</span>` : '';
    return `<div class="scard"><div class="scard-body">`
      + `<div class="sc-row1">`
      + `<div class="sc-left"><span class="sc-rank ${idx < 2 && r.qualified ? 'top3' : ''}">${idx + 1}</span><span class="sc-name clickable-title" onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','',null)">${esc(r.name)}</span><span class="sc-code">${r.code6}</span>${maB}${qB}`
      + `<div class="sub" style="font-size:0.8125rem;margin-top:3px;">${esc(r.role)} · 现价 ¥${r.close} (MA20 ¥${r.ma20}) · 20日 <span class="${pCls(r.ret20_pct)}">${fPct(r.ret20_pct)}</span></div></div>`
      + `<div class="sc-right"><div class="sc-amt ${pCls(r.mom_score)}">${Number(r.mom_score) > 0 ? '+' : ''}${Number(r.mom_score || 0).toFixed(1)}</div><div class="sub" style="font-size:0.78125rem;">R²动量分</div></div>`
      + `</div>`
      + `<div style="margin-top:8px;">`
      + `<div style="display:flex;justify-content:space-between;font-size:0.78125rem;margin-bottom:3px;"><span class="sub">60日风险平价(ERC)建议底仓权重 · 年化波动 ${r.vol60_pct}%</span><b class="mono">${r.erc_weight_pct}%</b></div>`
      + `<div class="rps-track"><div class="rps-fill ${r.erc_weight_pct >= 25 ? 'hi' : ''}" style="width:${Math.min(100, Math.max(4, r.erc_weight_pct))}%"></div></div>`
      + `</div>`
      + `<div class="sc-row2"><span>当日涨跌 <b class="${pCls(r.pct)}">${fPct(r.pct)}</b></span>${qLinks(r.code6, '', r.name)}</div>`
      + `</div></div>`;
  }).join('');
}

/* ================= 独立实盘持仓栏：始终绑定最新实盘数据（不受日期切换影响）+ A股红涨绿跌 ================= */
function isPrivateLocked() {
  return !!(STATE.briefLocked && ((STATE.briefs && STATE.briefs.encrypted) || (STATE.latestBriefsRaw && STATE.latestBriefsRaw.encrypted)));
}

function getActivePrivateBundle() {
  const b = STATE.briefs || {};
  const lp = STATE.latestPrivate || {};
  const hasPort = !!(lp.portfolio && lp.portfolio.holdings && lp.portfolio.holdings.length);
  const hasAr = !!(lp.account_rules && lp.account_rules.iron_rules && lp.account_rules.iron_rules.length);
  const hasRt = !!(lp.redteam && lp.redteam.items && lp.redteam.items.length);
  const bMorning = (b.slots && b.slots.morning) || null;
  return {
    portfolio: hasPort ? lp.portfolio : (b.portfolio || {}),
    account_rules: hasAr ? lp.account_rules : (b.account_rules || {}),
    redteam: hasRt ? lp.redteam : (b.redteam || {}),
    morningSlot: lp.morningSlot || bMorning
  };
}

function extractHoldingAuditSection(md) {
  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  let start = -1;
  let heading = '';
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].trim().match(/^##\s+(.+)$/);
    if (m && /持仓排雷|红黄绿灯总览|实盘.*持仓.*监控/.test(m[1])) {
      start = i;
      heading = m[1].trim();
      break;
    }
  }
  if (start < 0) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i].trim())) {
      end = i;
      break;
    }
  }
  const bodyLines = lines.slice(start + 1, end);
  while (bodyLines.length && (!bodyLines[bodyLines.length - 1].trim() || /^---+$/.test(bodyLines[bodyLines.length - 1].trim()))) {
    bodyLines.pop();
  }
  const bodyMd = bodyLines.join('\n').trim();
  if (!bodyMd) return null;
  return { heading, bodyMd };
}

function splitAuditNoteAndCmd(rawNote) {
  const txt = String(rawNote || '').trim();
  if (!txt) return { intel: '', cmd: '' };
  const m = txt.match(/([\s\S]*?)(?:^|[。；;！!\s])(?:\*\*(?:操作指令|今日指令|指令)\*\*|(?:操作指令|今日指令|指令))\s*[：:]\s*([\s\S]+)$/);
  if (m) {
    const intel = m[1].replace(/[。；;，,\s]+$/, '').trim();
    const cmd = m[2].trim();
    return { intel, cmd };
  }
  return { intel: txt, cmd: '' };
}

function parseHoldingAuditBlock(bodyMd) {
  const lines = String(bodyMd || '').replace(/\r\n/g, '\n').split('\n');
  const preambleLines = [];
  const summaryLines = [];
  let headers = null;
  const rawRows = [];
  let i = 0;
  let foundTable = false;

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!foundTable && trimmed.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
      foundTable = true;
      const parseRow = r => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
      headers = parseRow(trimmed).map(h => h.replace(/[*`]/g, '').trim());
      i += 2;
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rawRows.push(parseRow(lines[i]));
        i++;
      }
      continue;
    }
    if (!foundTable) preambleLines.push(lines[i]);
    else summaryLines.push(lines[i]);
    i++;
  }

  const findCol = (re, fallbackIdx) => {
    if (!headers) return fallbackIdx;
    const idx = headers.findIndex(h => re.test(h));
    return idx >= 0 ? idx : fallbackIdx;
  };
  const iTitle = findCol(/标的|代码|名称/, 0);
  const iQty = findCol(/持仓|数量|成本/, 1);
  const iClose = findCol(/收盘|现价|涨跌/, 2);
  const iMv = findCol(/市值|占总资产|仓位/, 3);
  const iPnl = findCol(/盈亏|收益/, 4);
  const iMa = findCol(/均线|止损/, 5);
  const iNote = findCol(/公告|事件|排雷|指令/, headers ? Math.max(5, headers.length - 2) : 6);
  const iLight = findCol(/灯色|状态|评级/, headers ? headers.length - 1 : 7);

  const rows = rawRows.map(cols => {
    const rawTitle = cols[iTitle] || '';
    const cm = rawTitle.match(/(\d{6})/);
    const code6 = cm ? cm[1] : '';
    const cleanName = rawTitle
      .replace(/`/g, '')
      .replace(/\*\*/g, '')
      .replace(/\d{6}/g, '')
      .replace(/[()（）/]/g, ' ')
      .trim() || code6;
    const rawNote = cols[iNote] || '';
    const { intel, cmd } = splitAuditNoteAndCmd(rawNote);
    const light = cols[iLight] || '';
    const sev = /🔴|🚨/.test(light) ? 'red' : (/🟠|🟡|⚠️/.test(light) ? 'orange' : (/🟢|✅/.test(light) ? 'green' : 'neu'));
    return {
      rawTitle,
      name: cleanName,
      code6,
      qtyCost: cols[iQty] || '',
      closeInfo: cols[iClose] || '',
      mvWeight: cols[iMv] || '',
      pnlInfo: cols[iPnl] || '',
      maStop: cols[iMa] || '',
      intel,
      cmd,
      rawNote,
      light,
      sev
    };
  }).filter(r => r.name || r.code6);

  return {
    preambleMd: preambleLines.join('\n').trim(),
    rows,
    summaryMd: summaryLines.join('\n').trim()
  };
}

function parseMorningHoldingAuditMap(md) {
  const mp = {};
  const ext = extractHoldingAuditSection(md);
  if (!ext || !ext.bodyMd) return mp;
  const parsed = parseHoldingAuditBlock(ext.bodyMd);
  parsed.rows.forEach(r => {
    if (!r.code6) return;
    mp[r.code6] = {
      note: r.rawNote,
      intel: r.intel,
      cmd: r.cmd,
      light: r.light,
      maStop: r.maStop,
      sev: r.sev
    };
  });
  return mp;
}

function toggleAllAuditIntel(ev) {
  if (ev) ev.stopPropagation();
  STATE.portAuditIntelAllOpen = !STATE.portAuditIntelAllOpen;
  renderPortfolioAuditCard();
}

function renderPortfolioAuditCard() {
  const el = $('portfolioAuditCard');
  if (!el) return;
  const locked = isPrivateLocked();
  if (locked) {
    el.innerHTML = '';
    el.classList.add('hidden');
    return;
  }
  const priv = getActivePrivateBundle();
  const m = priv.morningSlot;
  const extracted = m && m.markdown ? extractHoldingAuditSection(m.markdown) : null;
  if (!extracted) {
    el.innerHTML = '';
    el.classList.add('hidden');
    return;
  }
  el.classList.remove('hidden');
  const stamp = m.updated_at ? esc(m.updated_at.slice(5, 16)) : fDate(m.date);
  const titleClean = extracted.heading.replace(/^[^\u4e00-\u9fa5A-Za-z0-9]*/, '').replace(/^一、\s*/, '');
  const parsed = parseHoldingAuditBlock(extracted.bodyMd);

  let innerBodyHtml = '';
  if (parsed.rows.length) {
    const verdictHtml = parsed.summaryMd
      ? `<div class="audit-verdict-box md-view">${renderMarkdown(parsed.summaryMd)}</div>`
      : '';

    const itemsHtml = parsed.rows.map(r => {
      const nameHtml = r.code6
        ? `<b class="audit-item-name clickable-title" onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','',null)">${esc(r.name)}</b> <span class="sub mono">${esc(r.code6)}</span>`
        : `<b class="audit-item-name">${esc(r.name)}</b>`;
      const lightBadge = r.light
        ? `<span class="audit-light-pill sev-${r.sev}">${renderInlineMd(r.light)}</span>`
        : '';
      const metricsHtml = [
        r.mvWeight ? `<span class="audit-m-chip"><small>市值/仓位</small><span>${renderInlineMd(r.mvWeight)}</span></span>` : '',
        r.pnlInfo ? `<span class="audit-m-chip"><small>累计盈亏</small><span>${renderInlineMd(r.pnlInfo)}</span></span>` : '',
        r.closeInfo ? `<span class="audit-m-chip"><small>昨收</small><span>${renderInlineMd(r.closeInfo)}</span></span>` : '',
        r.qtyCost ? `<span class="audit-m-chip"><small>数量/成本</small><span>${renderInlineMd(r.qtyCost)}</span></span>` : ''
      ].filter(Boolean).join('');

      const maHtml = r.maStop
        ? `<div class="audit-item-ma"><span class="audit-tag-lbl">均线止损</span><span>${renderInlineMd(r.maStop)}</span></div>`
        : '';
      const cmdHtml = r.cmd
        ? `<div class="audit-item-cmd"><span class="audit-cmd-lbl">🎯 今日指令</span><span>${renderInlineMd(r.cmd)}</span></div>`
        : '';
      const intelHtml = r.intel
        ? (r.cmd
          ? `<details class="audit-intel-fold" ${STATE.portAuditIntelAllOpen ? 'open' : ''}>`
            + `<summary>📡 公告 / 事件与六群排雷详情</summary>`
            + `<div class="audit-intel-body">${renderInlineMd(r.intel)}</div>`
            + `</details>`
          : `<div class="audit-item-cmd"><span class="audit-cmd-lbl">📡 排雷要点</span><span>${renderInlineMd(r.intel)}</span></div>`)
        : '';

      return `<div class="audit-item sev-${r.sev}">`
        + `<div class="audit-item-hd">`
        + `<div class="audit-item-title">${nameHtml}${lightBadge}</div>`
        + `</div>`
        + (metricsHtml ? `<div class="audit-item-metrics">${metricsHtml}</div>` : '')
        + maHtml
        + cmdHtml
        + intelHtml
        + `</div>`;
    }).join('');

    const preambleFoldHtml = parsed.preambleMd
      ? `<details class="audit-review-fold">`
        + `<summary>📋 昨日操作复盘与五维体检明细</summary>`
        + `<div class="audit-review-body md-view">${renderMarkdown(parsed.preambleMd)}</div>`
        + `</details>`
      : '';

    innerBodyHtml = verdictHtml
      + `<div class="audit-list md-view">${itemsHtml}</div>`
      + preambleFoldHtml;
  } else {
    innerBodyHtml = `<div class="md-view">${renderMarkdown(extracted.bodyMd)}</div>`;
  }

  const hasIntel = parsed.rows.some(r => r.cmd && r.intel);
  const expandAllBtn = hasIntel
    ? `<button class="mini-action-btn" onclick="toggleAllAuditIntel(event)">${STATE.portAuditIntelAllOpen ? '收起排雷详情' : '展开全部排雷'}</button>`
    : '';

  el.innerHTML = `<div class="audit-port-card ${STATE.portAuditOpen ? '' : 'collapsed'}" id="auditPortCardInner">`
    + `<div class="brief-hd" onclick="STATE.portAuditOpen=!STATE.portAuditOpen;$('auditPortCardInner').classList.toggle('collapsed',!STATE.portAuditOpen);this.querySelector('.audit-tog').textContent=STATE.portAuditOpen?'收起 ▴':'展开 ▾'">`
    + `<div style="min-width:0;">`
    + `<div class="card-title">🚨 ${esc(titleClean)} <span class="badge b-warn" style="margin-left:4px;">早报快照 · ${stamp}</span></div>`
    + `<div class="sub" style="font-size:0.78125rem;margin-top:3px;">核心指令已融合至上方各持仓卡与路线图 · 点击可展开原始早报对照快照</div>`
    + `</div>`
    + `<div style="display:flex;align-items:center;gap:6px;flex-shrink:0;flex-wrap:wrap;justify-content:flex-end;">`
    + expandAllBtn
    + `<button class="mini-action-btn" onclick="event.stopPropagation();openBriefSlot('morning')">完整早报 ›</button>`
    + `<span class="brief-toggle audit-tog">${STATE.portAuditOpen ? '收起 ▴' : '展开 ▾'}</span>`
    + `</div></div>`
    + `<div class="audit-port-body">${innerBodyHtml}</div>`
    + `</div>`;
}

function _buildLockCardHtml(scope, titleText, descText) {
  const sfx = scope ? ('_' + scope) : '';
  return `<div class="lock-card">`
    + `<div class="lock-ico">🔐</div>`
    + `<div class="lock-title">${esc(titleText)}</div>`
    + `<div class="lock-desc">${descText}</div>`
    + `<div class="lock-row">`
    + `<input type="password" class="lock-inp" id="lockPassInput${sfx}" placeholder="输入个人访问口令…" onkeydown="if(event.key==='Enter')submitBriefUnlock('${scope}')" />`
    + `<button class="lock-btn" id="lockSubmitBtn${sfx}" onclick="submitBriefUnlock('${scope}')">🔓 解锁阅读</button>`
    + `</div>`
    + `<label class="lock-opt"><input type="checkbox" id="lockRemember${sfx}" checked /> 记住口令在此设备（仅存本地，不上传）</label>`
    + `<div class="lock-err" id="lockErr${sfx}"></div>`
    + `</div>`;
}

function renderPortfolioTab() {
  const lockBox = $('portfolioLockBox');
  const locked = isPrivateLocked();
  if (lockBox) {
    if (locked) {
      lockBox.classList.remove('hidden');
      lockBox.innerHTML = _buildLockCardHtml(
        'port',
        '实盘持仓与红队底稿已启用 AES-256-GCM 隐私保护',
        '本栏常驻展示你的实盘五维风控驾驶舱、持仓排雷总览、6年账本军规与20股红队尽调（不随日期归档切换消失）。<br/>输入一次个人访问口令，即可同时解锁「实盘持仓」与「每日简报」。'
      );
    } else {
      lockBox.innerHTML = '';
      lockBox.classList.add('hidden');
    }
  }
  renderPortfolioCockpit();
  if (typeof renderForensicsLabBox === 'function') renderForensicsLabBox();
  if (typeof renderWatchlistCard === 'function') renderWatchlistCard();
  renderPortfolioAuditCard();
  renderAccountRules();
  renderRedteamQuickBar();
}

function _liveBadgeCls(v) {
  if (v == null || isNaN(v)) return 'is-neu';
  const n = Number(v);
  if (n > 0.001) return 'is-up';
  if (n < -0.001) return 'is-down';
  return 'is-neu';
}

let _PORT_HOVER_META = {};

function highlightHoldingCode(code) {
  const c = String(code || '');
  STATE.hoverHoldCode = c;
  document.querySelectorAll('.pv-arc[data-hcode]').forEach(el => {
    const match = el.dataset.hcode === c;
    el.classList.toggle('is-active', match);
    el.classList.toggle('is-dim', !!c && !match);
  });
  document.querySelectorAll('.pv-leg-row[data-hcode], .pv-wf-row[data-hcode]').forEach(el => {
    el.classList.toggle('is-active', el.dataset.hcode === c);
  });
  document.querySelectorAll('.hold-card[data-hcode], .hold-tbl-row[data-hcode]').forEach(el => {
    el.classList.toggle('is-linked-hover', el.dataset.hcode === c);
  });
  const meta = _PORT_HOVER_META[c];
  if (meta && $('pvDonutCenterLbl')) {
    $('pvDonutCenterLbl').textContent = meta.name;
    $('pvDonutCenterVal').textContent = meta.weightTxt;
    $('pvDonutCenterSub').textContent = meta.retTxt;
    $('pvDonutCenterSub').className = 'pv-dc-sub ' + (meta.retCls || 'sub');
  }
}

function clearHoldingHighlight() {
  STATE.hoverHoldCode = '';
  document.querySelectorAll('.pv-arc.is-active, .pv-arc.is-dim').forEach(el => {
    el.classList.remove('is-active', 'is-dim');
  });
  document.querySelectorAll('.pv-leg-row.is-active, .pv-wf-row.is-active, .hold-card.is-linked-hover, .hold-tbl-row.is-linked-hover').forEach(el => {
    el.classList.remove('is-active', 'is-linked-hover');
  });
  const def = _PORT_HOVER_META.__DEFAULT__;
  if (def && $('pvDonutCenterLbl')) {
    $('pvDonutCenterLbl').textContent = def.name;
    $('pvDonutCenterVal').textContent = def.weightTxt;
    $('pvDonutCenterSub').textContent = def.retTxt;
    $('pvDonutCenterSub').className = 'pv-dc-sub ' + (def.retCls || 'sub');
  }
}

function scrollToHoldingCard(code) {
  const card = document.querySelector(`.hold-tbl-row[data-hcode="${code}"], .hold-card[data-hcode="${code}"]`);
  if (card) {
    highlightHoldingCode(code);
    try { card.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (_) {}
    setTimeout(() => clearHoldingHighlight(), 1800);
  }
}

function _buildHoldingPriceRulerHtml(px, cost, effStop, ma20, breached, name, code, tsCode) {
  const pts = [
    effStop != null && effStop > 0 ? { key: 'stop', val: Number(effStop), lbl: '止损', col: '#e11d48' } : null,
    cost > 0 ? { key: 'cost', val: Number(cost), lbl: '成本', col: '#64748b' } : null,
    ma20 != null && Number(ma20) > 0 ? { key: 'ma20', val: Number(ma20), lbl: 'MA20', col: '#2563eb' } : null
  ].filter(Boolean);
  if (!(px > 0) || !pts.length) return '';

  const dec = px < 5 ? 3 : 2;
  const allVals = [px, ...pts.map(p => p.val)];
  const rawMin = Math.min(...allVals);
  const rawMax = Math.max(...allVals);
  const span = Math.max(rawMax - rawMin, px * 0.04);
  const lo = Math.max(0.0001, rawMin - span * 0.16);
  const hi = rawMax + span * 0.16;
  const posAt = v => Math.max(3, Math.min(97, ((v - lo) / Math.max(1e-6, hi - lo)) * 100));

  const pxPos = posAt(px);
  let zoneHtml = '';
  if (effStop != null && effStop > 0) {
    const stPos = posAt(effStop);
    const leftP = Math.min(pxPos, stPos).toFixed(1);
    const widthP = Math.max(1, Math.abs(pxPos - stPos)).toFixed(1);
    zoneHtml = `<div class="${px > effStop ? 'hcr-zone-safe' : 'hcr-zone-breach'}" style="left:${leftP}%;width:${widthP}%;"></div>`;
  }

  // 按位置排序避免底部标签重叠
  const sortedPts = pts.map(p => ({ ...p, pos: posAt(p.val) })).sort((a, b) => a.pos - b.pos);
  let lastLblPos = -99;
  const pinsHtml = sortedPts.map(p => {
    const diffPct = ((px / p.val - 1) * 100);
    const tip = `${p.lbl} ¥${p.val.toFixed(dec)}（现价较${p.lbl} ${diffPct >= 0 ? '+' : ''}${diffPct.toFixed(2)}%）`;
    const showLbl = (p.pos - lastLblPos) >= 13;
    if (showLbl) lastLblPos = p.pos;
    return `<div class="hcr-pin" style="left:${p.pos.toFixed(1)}%;background:${p.col};" title="${esc(tip)}"></div>`
      + (showLbl ? `<span class="hcr-pin-lbl" style="left:${p.pos.toFixed(1)}%;color:${p.col};">${p.lbl} ${p.val.toFixed(dec)}</span>` : '');
  }).join('');

  const statusHint = breached
    ? `<span class="down" style="font-weight:700;">🚨 现价位于生效止损左侧（破位风险区）</span>`
    : `<span class="up" style="font-weight:700;">🛡️ 现价位于生效止损右侧（安全垫保护区）</span>`;

  return `<div class="hc-ruler">`
    + `<div class="hcr-hd"><span>📏 关键价位空间标尺（悬停标尺看偏离度 · 圆点为现价）</span>${statusHint}</div>`
    + `<div class="hcr-track">`
    + zoneHtml
    + pinsHtml
    + `<div class="hcr-now ${breached ? 'is-breach' : 'is-safe'}" style="left:${pxPos.toFixed(1)}%;" title="现价 ¥${px.toFixed(dec)}（点击打开K线图）" onclick="event.stopPropagation();openChartDrawer('${_jsArg(code)}','${_jsArg(name)}','${_jsArg(tsCode || '')}',${effStop != null ? effStop : 'null'})"></div>`
    + `</div>`
    + `</div>`;
}

function _buildPortfolioVisualPanelHtml(enrichedHoldings, totAsset, avail, pos, effPos, morningMd) {
  const palette = ['#2563eb', '#e11d48', '#f59e0b', '#8b5cf6', '#0d9488', '#ec4899', '#06b6d4', '#6366f1'];
  const r = 48;
  const circ = 2 * Math.PI * r;
  let offset = 0;
  _PORT_HOVER_META = {
    __DEFAULT__: {
      name: '名义总仓位',
      weightTxt: `${pos.toFixed(1)}%`,
      retTxt: effPos != null ? `有效 ${effPos.toFixed(1)}%` : `现金 ${(Math.max(0, 100 - pos)).toFixed(1)}%`,
      retCls: effPos != null && effPos < 45 ? 'down' : 'up'
    }
  };

  const slices = enrichedHoldings.map((it, idx) => {
    const w = totAsset > 0 ? Math.max(0, (it.mv / totAsset) * 100) : Math.max(0, Number(it.h.weight_pct || 0));
    const col = palette[idx % palette.length];
    _PORT_HOVER_META[it.h.code] = {
      name: it.h.name,
      weightTxt: `${w.toFixed(1)}%`,
      retTxt: `${it.holdRet >= 0 ? '浮盈 ' : '浮亏 '}${fPct(it.holdRet)}`,
      retCls: pCls(it.holdRet)
    };
    return { code: it.h.code, name: it.h.name, w, col, holdRet: it.holdRet, pnlYuan: Number(it.holdPnlYuan || 0) };
  });

  const cashPct = Math.max(0, 100 - slices.reduce((s, x) => s + x.w, 0));
  if (cashPct >= 0.4) {
    _PORT_HOVER_META.__CASH__ = {
      name: '可用现金',
      weightTxt: `${cashPct.toFixed(1)}%`,
      retTxt: `¥${(avail / 1e4).toFixed(2)}万`,
      retCls: 'sub'
    };
  }

  let arcsSvg = `<circle cx="68" cy="68" r="${r}" fill="none" stroke="var(--border)" stroke-width="17" />`;
  const allRingItems = cashPct >= 0.4 ? [...slices, { code: '__CASH__', name: '可用现金', w: cashPct, col: '#10b981', isCash: true }] : slices;
  allRingItems.forEach(s => {
    const segLen = Math.max(0, (s.w / 100) * circ - (allRingItems.length > 1 ? 1.8 : 0));
    if (segLen <= 0.2) return;
    const clickAct = s.isCash ? '' : `onclick="scrollToHoldingCard('${_jsArg(s.code)}')"`;
    arcsSvg += `<circle class="pv-arc" data-hcode="${esc(s.code)}" cx="68" cy="68" r="${r}" fill="none" stroke="${s.col}" stroke-width="17"`
      + ` stroke-dasharray="${segLen.toFixed(2)} ${circ.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}"`
      + ` transform="rotate(-90 68 68)" onmouseenter="highlightHoldingCode('${_jsArg(s.code)}')" onmouseleave="clearHoldingHighlight()" ${clickAct}>`
      + `<title>${esc(s.name)}: ${s.w.toFixed(1)}%</title></circle>`;
    offset += (s.w / 100) * circ;
  });

  const legendHtml = slices.map(s =>
    `<div class="pv-leg-row" data-hcode="${esc(s.code)}" onmouseenter="highlightHoldingCode('${_jsArg(s.code)}')" onmouseleave="clearHoldingHighlight()" onclick="scrollToHoldingCard('${_jsArg(s.code)}')">`
    + `<span style="display:inline-flex;align-items:center;gap:6px;min-width:0;"><i class="pv-leg-dot" style="background:${s.col};"></i><b style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(s.name)}</b></span>`
    + `<span class="mono" style="flex-shrink:0;"><b>${s.w.toFixed(1)}%</b></span>`
    + `</div>`
  ).join('');

  // 右侧：双向累计盈亏瀑布图 + 早报五步行动路线胶囊
  const wfSorted = slices.slice().sort((a, b) => b.pnlYuan - a.pnlYuan);
  const maxAbsPnl = Math.max(500, ...wfSorted.map(x => Math.abs(x.pnlYuan)));
  const wfHtml = wfSorted.map(s => {
    const barPct = Math.min(49, Math.max(2, (Math.abs(s.pnlYuan) / maxAbsPnl) * 49)).toFixed(1);
    const isPos = s.pnlYuan >= 0;
    return `<div class="pv-wf-row" data-hcode="${esc(s.code)}" onmouseenter="highlightHoldingCode('${_jsArg(s.code)}')" onmouseleave="clearHoldingHighlight()" onclick="scrollToHoldingCard('${_jsArg(s.code)}')">`
      + `<span class="pv-wf-nm">${esc(s.name)}</span>`
      + `<div class="pv-wf-track"><div class="pv-wf-zero"></div><div class="pv-wf-bar ${isPos ? 'is-pos' : 'is-neg'}" style="width:${barPct}%;"></div></div>`
      + `<span class="pv-wf-val ${pCls(s.pnlYuan)}">${s.pnlYuan >= 0 ? '+' : ''}${Math.round(s.pnlYuan).toLocaleString()}元</span>`
      + `</div>`;
  }).join('');

  // 自动提取早报排雷总评中的行动顺序 (如 589720 → 588170 → 603127...)
  let stepFlowHtml = '';
  if (morningMd) {
    const ext = extractHoldingAuditSection(morningMd);
    const parsed = ext ? parseHoldingAuditBlock(ext.bodyMd) : null;
    const sumTxt = (parsed && parsed.summaryMd) || '';
    const codeSeq = [];
    const seenC = new Set();
    const re = /\b((?:00|30|60|68|51|56|58|15|16)\d{4})\b/g;
    let m;
    while ((m = re.exec(sumTxt)) !== null) {
      if (!seenC.has(m[1])) {
        seenC.add(m[1]);
        const hit = slices.find(s => s.code === m[1]);
        if (hit) codeSeq.push(hit);
      }
    }
    if (codeSeq.length >= 2) {
      stepFlowHtml = `<div class="pv-steps-strip"><span class="sub" style="font-size:0.75rem;font-weight:700;">🧭 今日优先处置顺序：</span>`
        + codeSeq.map((s, i) =>
          `<span class="pv-step-pill" onmouseenter="highlightHoldingCode('${_jsArg(s.code)}')" onmouseleave="clearHoldingHighlight()" onclick="scrollToHoldingCard('${_jsArg(s.code)}')">`
          + `<span class="pv-step-num">${i + 1}</span><span>${esc(s.name)}</span></span>`
          + (i < codeSeq.length - 1 ? `<span class="sub" style="font-size:0.75rem;">→</span>` : '')
        ).join('')
        + `</div>`;
    }
  }

  return `<div class="port-visual-grid">`
    + `<div class="pv-box">`
    + `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">`
    + `<b style="font-size:0.84375rem;">🍩 持仓仓位分布环形图</b>`
    + `<span class="sub" style="font-size:0.75rem;">悬停切片联动 · 点击定位</span>`
    + `</div>`
    + `<div class="pv-donut-layout">`
    + `<div class="pv-donut-wrap"><svg viewBox="0 0 136 136" class="pv-donut-svg">${arcsSvg}</svg>`
    + `<div class="pv-donut-center"><span class="pv-dc-lbl" id="pvDonutCenterLbl">名义总仓位</span><b class="pv-dc-val" id="pvDonutCenterVal">${pos.toFixed(1)}%</b><span class="pv-dc-sub ${effPos != null && effPos < 45 ? 'down' : 'up'}" id="pvDonutCenterSub">${effPos != null ? '有效 ' + effPos.toFixed(1) + '%' : ''}</span></div>`
    + `</div>`
    + `<div class="pv-legend">${legendHtml}</div>`
    + `</div></div>`
    + `<div class="pv-box">`
    + `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">`
    + `<b style="font-size:0.84375rem;">📊 持仓盈亏贡献瀑布条（元）</b>`
    + `<span class="sub" style="font-size:0.75rem;">左绿浮亏 · 右红浮盈</span>`
    + `</div>`
    + `<div class="pv-wf-list">${wfHtml}</div>`
    + stepFlowHtml
    + `</div>`
    + `</div>`;
}

function renderPortfolioCockpit() {
  const el = $('portfolioCockpit');
  if (!el) return;
  const locked = isPrivateLocked();
  const p = getActivePrivateBundle().portfolio;
  if (locked || !p || !p.holdings || !p.holdings.length) {
    el.innerHTML = locked ? '' : '<div class="card"><div class="empty">暂无实盘持仓快照数据</div></div>';
    el.classList.toggle('hidden', locked);
    return;
  }
  el.classList.remove('hidden');
  const effPos = p.effective_position_pct != null ? Number(p.effective_position_pct) : null;
  const purity = p.effective_purity_pct != null ? Number(p.effective_purity_pct) : null;
  const cap = Number(p.env_cap_pct || 40);
  const avail = Number(p.available_funds || 0);
  const riskStop = Number(p.total_risk_at_stop_yuan || 0);
  const riskPct = Number(p.total_risk_at_stop_pct || 0);
  const breachLoss = Number(p.total_breach_overloss_yuan || 0);

  let liveDayPnlSum = 0;
  let liveMvSum = 0;
  let hasLiveAny = false;

  const enrichedHoldings = p.holdings.map(h => {
    const lq = STATE.liveQuotes && STATE.liveQuotes[h.code];
    const px = lq ? lq.price : Number(h.close || 0);
    const cost = Number(h.cost || 0);
    const qty = Number(h.quantity || 0);
    const dayPct = lq ? lq.pct : (h.day_profit_pct != null ? Number(h.day_profit_pct) : null);
    const mv = (lq && qty > 0) ? (px * qty) : Number(h.market_value || (px * qty) || 0);
    liveMvSum += mv;
    let holdRet = Number(h.hold_rate_pct || 0);
    let holdPnlYuan = h.hold_profit_yuan != null ? Number(h.hold_profit_yuan) : null;
    if (lq && cost > 0) {
      holdRet = (px / cost - 1) * 100;
      if (qty > 0) holdPnlYuan = (px - cost) * qty;
    }
    if (lq && lq.preClose > 0 && qty > 0) {
      liveDayPnlSum += (px - lq.preClose) * qty;
      hasLiveAny = true;
    }
    return { h, lq, px, cost, qty, dayPct, mv, holdRet, holdPnlYuan };
  });

  const totAsset = hasLiveAny ? (avail + liveMvSum) : Number(p.total_asset || 0);
  const pos = (hasLiveAny && totAsset > 0) ? (liveMvSum / totAsset * 100) : Number(p.position_ratio_pct || 0);
  const isOver = pos > cap + 0.5;
  const liveDayPct = (hasLiveAny && totAsset > 0) ? (liveDayPnlSum / (totAsset - liveDayPnlSum) * 100) : (p.day_profit_pct != null ? Number(p.day_profit_pct) : null);

  const privBundle = getActivePrivateBundle();
  const auditByCode = (privBundle.morningSlot && privBundle.morningSlot.markdown)
    ? parseMorningHoldingAuditMap(privBundle.morningSlot.markdown)
    : {};

  const _shortFpTitle = txt => {
    const s = String(txt || '').trim();
    const m = s.match(/^([^：:]+)[：:]/);
    return m ? m[1].trim() : (s.length > 24 ? s.slice(0, 24) + '…' : s);
  };

  const hasTrackRules = enrichedHoldings.some(x => x.h && x.h.asset_track_rule);
  const trackLegendHtml = hasTrackRules
    ? `<div class="hold-track-legend">🧭 <b>双轨纪律</b>：<span><b>个股 S6b 轨</b> -4%/-8%交错止损 · 禁浮亏摊平 · 浮盈≥+8%提保本 · 15日+20%锁8周</span><span><b>ETF 独立轨</b> -12%宽止损 · 红灯/破位期禁抄底网格</span></div>`
    : '';

  const cardsHtml = enrichedHoldings.map(({ h, lq, px, cost, qty, dayPct, mv, holdRet, holdPnlYuan }) => {
    const weightPct = (hasLiveAny && totAsset > 0) ? (mv / totAsset * 100) : Number(h.weight_pct || 0);
    const effStop = h.effective_stop != null ? Number(h.effective_stop) : (h.hard_stop != null ? Number(h.hard_stop) : null);
    const stopDist = (effStop != null && px > 0) ? ((px - effStop) / px * 100) : (h.stop_dist_pct != null ? Number(h.stop_dist_pct) : null);
    const breached = (effStop != null && px > 0) ? (px <= effStop) : !!h.stop_breached;
    const dist20 = (h.ma20 && px > 0) ? ((px / Number(h.ma20) - 1) * 100) : Number(h.dist_ma20_pct || 0);
    const pxDec = px < 5 ? 3 : 2;
    const costDec = cost < 5 ? 3 : 2;
    const stopDec = (effStop != null && effStop < 5) ? 3 : 2;

    const stCls = breached ? 'st-red' : ((h.status === 'orange' || h.is_effective === false) ? 'st-orange' : '');
    const stTag = breached
      ? `<span class="badge b-red-solid">🚨已破止损</span>`
      : (h.is_effective === false ? `<span class="badge b-warn">低效滞留仓</span>` : `<span class="badge b-green">✅有效核心仓</span>`);
    const isEtf = h.asset_type === 'etf' || /^(51|56|58|15|16)/.test(String(h.code || ''));
    const trackChip = h.asset_track_rule
      ? `<span class="hc-track-pill" title="${esc(h.asset_track_rule)}">${isEtf ? 'ETF轨' : '个股·S6b'}</span>`
      : '';
    const cpaChip = h.cpa_grade
      ? `<span class="badge ${h.cpa_grade === 'A' ? 'b-green' : ((h.cpa_grade === 'C' || h.cpa_grade === 'D' || h.cpa_grade === 'F') ? 'b-red-solid' : 'b-brand')}" style="cursor:pointer;" onclick="event.stopPropagation();openChartDrawer('${_jsArg(h.code)}','${_jsArg(h.name)}','${_jsArg(h.ts_code || '')}',${effStop != null ? effStop : 'null'},false,'cpa')">CPA ${esc(h.cpa_grade)}${h.cpa_score != null ? '(' + h.cpa_score + ')' : ''}</span>`
      : '';
    const liveSpan = lq
      ? `<span class="live-badge ${_liveBadgeCls(lq.pct)}">⚡实时 ${fPct(lq.pct)}</span>`
      : (dayPct != null ? `<span class="live-badge ${_liveBadgeCls(dayPct)}">日 ${fPct(dayPct)}</span>` : '');
    const rtBtn = _rtBtn(h.code);
    const chartBtn = `<button class="chart-btn" title="查看盘中分时与60日K线(含止损线)" onclick="event.stopPropagation();openChartDrawer('${_jsArg(h.code)}','${_jsArg(h.name)}','${_jsArg(h.ts_code || '')}',${effStop != null ? effStop : 'null'})">📈 K线</button>`;

    // 精简信号胶囊行：保留高信息密度标签，去除大段文字横幅堆砌
    const sigPills = [];
    if (Array.isArray(h.fp_alerts) && h.fp_alerts.length) {
      h.fp_alerts.forEach(a => {
        const cls = a.sev === 'P0' ? 'is-danger' : (a.sev === 'P1' ? 'is-warn' : '');
        sigPills.push(`<span class="hc-sig ${cls}" title="${esc(a.text)}">${esc(_shortFpTitle(a.text))}</span>`);
      });
    }
    if (h.violation_items && h.violation_items.length) {
      sigPills.push(`<span class="hc-sig is-danger" title="突破后违规(${h.violation_groups || 1}组)：${esc(h.violation_items.join(' · '))}">⚠️ 违规: ${esc(h.violation_items.join(' / '))}</span>`);
    }
    if (h.trend_stage_label) {
      sigPills.push(`<span class="hc-sig ${h.trend_stage === 'S2A' ? 'is-ok' : (h.trend_stage === 'S4' || h.trend_stage === 'S3' ? 'is-purple' : '')}">${esc(h.trend_stage_label)}</span>`);
    }
    if ((h.is_plan_breakeven || h.is_zero_risk) && !breached) {
      const gsTip = h.gap_stress_yuan > 0 ? `（隔夜5%跳空压力≈¥${Math.round(h.gap_stress_yuan)}）` : '';
      sigPills.push(`<span class="hc-sig is-ok" title="计划止损已覆盖成本+税费${gsTip}">🛡️ 止损覆成本</span>`);
    }
    if (h.eight_week_active && h.eight_week_label) {
      sigPills.push(`<span class="hc-sig is-ok">${esc(h.eight_week_label)}</span>`);
    }
    if (h.seven_week_label) {
      const swShort = String(h.seven_week_label).replace(/^🧭\s*/, '').replace(/·守MA50\/SafeZone/, '');
      const swCls = h.seven_week_mav_stage === 'CONFIRMED_SELL_HALF' ? 'is-purple' : (h.seven_week_mav_stage === 'WATCH_DAY1' ? 'is-warn' : (h.seven_week_full ? 'is-ok' : ''));
      sigPills.push(`<span class="hc-sig ${swCls}" title="${esc(h.seven_week_label)}">${esc(swShort)}</span>`);
    }
    if (h.tennis_label) {
      sigPills.push(`<span class="hc-sig ${h.tennis_label.includes('网球') ? 'is-ok' : 'is-warn'}">${esc(h.tennis_label)}</span>`);
    }
    if (h.mvp_hit) sigPills.push(`<span class="hc-sig is-ok">🐜 MVP共振</span>`);
    if (h.earnings_window_warn) sigPills.push(`<span class="hc-sig is-warn">${esc(h.earnings_window_label)}</span>`);
    if (h.climax_sell_warn && h.climax_sell_label) sigPills.push(`<span class="hc-sig is-purple">${esc(h.climax_sell_label)}</span>`);

    // 单一最新主操作指令（优先采用当日早报排雷拆出的「今日指令」，避免与旧红队段落重复冲突）
    const auditInfo = auditByCode[h.code];
    const primaryAction = (auditInfo && auditInfo.cmd)
      || h.note
      || h.redteam_action
      || '按计划跟踪';
    const primaryLabel = (auditInfo && auditInfo.cmd)
      ? `🎯 今日指令${auditInfo.light ? `（${esc(auditInfo.light)}）` : ''}`
      : '🎯 操作建议';

    // 折叠诊断详情区（完整保留 FP 细则、均线/状态、早报排雷原文、红队手术刀原文）
    const detailBlocks = [];
    if (Array.isArray(h.fp_alerts) && h.fp_alerts.length) {
      detailBlocks.push(`<div class="hc-detail-sec"><div class="hc-detail-lbl">🚨 风控错题指纹明细</div>`
        + h.fp_alerts.map(a => `<div class="hold-fp-item ${a.sev === 'P1' ? 'sev-p1' : (a.sev === 'P2' ? 'sev-p2' : '')}">${esc(a.text)}</div>`).join('')
        + `</div>`);
    }
    const techLines = [];
    if (h.day3_status) techLines.push(`${renderInlineMd(h.day3_status)}${h.left_sell_warning ? ' · ' + renderInlineMd(h.left_sell_warning) : ''}`);
    if (h.free_roll_plan) techLines.push(esc(h.free_roll_plan));
    if (h.staggered_stops && h.staggered_stops.half_shares >= 100 && !breached && holdRet < 8) {
      techLines.push(`🪜 交错止损参考：各半 ${h.staggered_stops.half_shares}股 → -4%(¥${h.staggered_stops.stop_1_px}) / -8%(¥${h.staggered_stops.stop_2_px})`);
    }
    if (h.gap_stress_yuan > 0) techLines.push(`隔夜 5% 跳空压力估算：约 ¥${Math.round(h.gap_stress_yuan)}`);
    if (techLines.length) {
      detailBlocks.push(`<div class="hc-detail-sec"><div class="hc-detail-lbl">📐 趋势与风控状态</div>`
        + techLines.map(t => `<div class="hc-detail-line">${t}</div>`).join('')
        + `</div>`);
    }
    if (auditInfo && auditInfo.intel) {
      detailBlocks.push(`<div class="hc-detail-sec"><div class="hc-detail-lbl">🔍 早报排雷原文（${esc(auditInfo.light || '早报快照')}）</div>`
        + `<div class="hc-detail-line md-view">${renderInlineMd(auditInfo.intel)}</div>`
        + `</div>`);
    }
    if (h.redteam_action && h.redteam_action !== primaryAction) {
      detailBlocks.push(`<div class="hc-detail-sec"><div class="hc-detail-lbl">🔪 红队尽调手术刀参考</div>`
        + `<div class="hc-detail-line md-view">${renderInlineMd(h.redteam_action)}</div>`
        + `</div>`);
    }

    if (sigPills.length) {
      detailBlocks.unshift(`<div class="hc-detail-sec"><div class="hc-detail-lbl">🏷️ 信号与阶段标签</div><div class="hc-signals" style="margin-bottom:0;">${sigPills.join('')}</div></div>`);
    }
    const detailTags = [];
    if (sigPills.length) detailTags.push(`${sigPills.length}项状态标签`);
    if (h.fp_alerts && h.fp_alerts.length) detailTags.push(`${h.fp_alerts.length}项风控细则`);
    if (auditInfo && auditInfo.intel) detailTags.push('早报排雷');
    if (h.redteam_action && h.redteam_action !== primaryAction) detailTags.push('红队手术刀');
    const detailFoldHtml = detailBlocks.length
      ? `<details class="hc-more" ${foldAttr('hold-' + h.code, false)}><summary>展开诊断与标签详情${detailTags.length ? '（' + detailTags.join(' · ') + '）' : ''}</summary><div class="hc-more-body">${detailBlocks.join('')}</div></details>`
      : '';

    const qtyTxt = qty > 0 ? `${Math.round(qty).toLocaleString()}${isEtf ? '份' : '股'}` : '';
    const pnlYuanTxt = holdPnlYuan != null ? `${holdPnlYuan >= 0 ? '+' : ''}${Math.round(holdPnlYuan).toLocaleString()}元` : '';
    const rTxt = h.r_multiple != null ? ` · ${h.r_multiple >= 0 ? '+' : ''}${h.r_multiple}R` : '';
    const szSub = h.safezone_stop != null ? `SZ ¥${Number(h.safezone_stop).toFixed(Number(h.safezone_stop) < 5 ? 3 : 2)}` : '';
    const w10Sub = h.ext_wma10_pct != null ? `10周线 ${h.ext_wma10_pct >= 0 ? '+' : ''}${h.ext_wma10_pct}%` : '';

    const rulerHtml = _buildHoldingPriceRulerHtml(px, cost, effStop, h.ma20, breached, h.name, h.code, h.ts_code);

    return `<div class="hold-card ${stCls}" data-hcode="${esc(h.code)}" onmouseenter="highlightHoldingCode('${_jsArg(h.code)}')" onmouseleave="clearHoldingHighlight()">`
      + `<div class="hc-hd">`
      + `<div class="hc-hd-left">`
      + `<b class="hc-name clickable-title" onclick="openChartDrawer('${_jsArg(h.code)}','${_jsArg(h.name)}','${_jsArg(h.ts_code || '')}',${effStop != null ? effStop : 'null'})">${esc(h.name)}</b>`
      + `<span class="sub mono hc-code">${esc(h.code)}</span>`
      + `${stTag}${trackChip}${cpaChip}`
      + `</div>`
      + `<div class="hc-hd-right">`
      + `${liveSpan}`
      + `<span class="hc-weight mono">仓位 <b>${weightPct.toFixed(1)}%</b></span>`
      + `${chartBtn}${rtBtn}`
      + `</div>`
      + `</div>`
      + `<div class="hc-metrics">`
      + `<div class="hc-mcell"><span class="hc-mlbl">现价 / 成本</span><b class="mono ${pCls(dayPct)}">¥${px.toFixed(pxDec)}</b><small class="mono">成本 ¥${cost.toFixed(costDec)}${qtyTxt ? ' · ' + qtyTxt : ''}</small></div>`
      + `<div class="hc-mcell"><span class="hc-mlbl">累计盈亏</span><b class="mono ${pCls(holdRet)}">${fPct(holdRet)}</b><small class="mono">${pnlYuanTxt || '—'}${rTxt}</small></div>`
      + `<div class="hc-mcell"><span class="hc-mlbl">生效止损</span><b class="mono">${effStop != null ? '¥' + effStop.toFixed(stopDec) : '—'}</b><small class="mono">${stopDist != null ? `<span class="${pCls(stopDist)}">${stopDist >= 0 ? '安全垫 +' : '已跌穿 -'}${Math.abs(stopDist).toFixed(1)}%</span>` : '—'}${h.risk_at_stop_yuan != null ? ` · 在险¥${Math.round(h.risk_at_stop_yuan)}` : ''}</small></div>`
      + `<div class="hc-mcell"><span class="hc-mlbl">均线位置</span><b class="mono">MA20 ¥${h.ma20 ?? '—'} <span class="${pCls(dist20)}">(${dist20 >= 0 ? '+' : ''}${dist20.toFixed(1)}%)</span></b><small class="mono">${[szSub, w10Sub].filter(Boolean).join(' · ') || '—'}</small></div>`
      + `</div>`
      + rulerHtml
      + `<div class="hc-action ${breached ? 'is-danger' : ''} md-view"><span class="hc-action-lbl">${primaryLabel}：</span><span>${renderInlineMd(primaryAction)}</span></div>`
      + detailFoldHtml
      + `</div>`;
  }).join('');

  const alertsHtml = (p.alerts && p.alerts.length)
    ? `<div class="alert-summary-bar" onclick="STATE.portAlertsOpen=!STATE.portAlertsOpen;this.nextElementSibling.classList.toggle('open',STATE.portAlertsOpen)">`
      + `<span>🚨 检测到 ${p.alerts.length} 项账户风控红警（超配/有效仓偏低/止损击穿）</span>`
      + `<span>${STATE.portAlertsOpen ? '收起细则 ▴' : '展开细则 ▾'}</span></div>`
      + `<div class="alert-detail-list ${STATE.portAlertsOpen ? 'open' : ''}">${p.alerts.map(a => `<div class="port-alert-item">${renderInlineMd(a)}</div>`).join('')}</div>`
    : (p.sector_warning ? `<div class="port-warn">⚠️ ${renderInlineMd(p.sector_warning)}</div>` : '');

  const thirdStat = hasLiveAny
    ? `<div class="stat-pill"><span>盘中实时盈亏估算</span><b class="mono ${pCls(liveDayPnlSum)}">${liveDayPnlSum >= 0 ? '+' : ''}${liveDayPnlSum.toFixed(0)}元${liveDayPct != null ? ` (${fPct(liveDayPct)})` : ''}</b></div>`
    : `<div class="stat-pill"><span>止损在险(10%月护栏)</span><b class="mono ${riskPct > 10 ? 'up' : ''}">¥${Math.round(riskStop)} (${riskPct.toFixed(1)}%)</b></div>`;

  // 放宽版「月度 10% 风险熔断水位条 & 渐进暴露」+「近 20 笔 RBA 数学期望 & 关联赛道集中度闸门」
  const mc = p.monthly_circuit || {};
  const rba = p.journal_rba || {};
  const sc = p.sector_concentration || {};
  const pe = p.progressive_exposure || {};
  let bookCockpitHtml = '';
  if (mc.limit_pct || rba.window) {
    const lim = Number(mc.limit_pct || 10);
    const realW = Math.min(100, Math.max(0, Number(mc.month_loss_used_pct || 0) / lim * 100)).toFixed(1);
    const openW = Math.min(100 - Number(realW), Math.max(0, Number(mc.open_risk_pct || riskPct) / lim * 100)).toFixed(1);
    const warnPos = Math.min(98, Math.round(Number(mc.warn_pct || 7.5) / lim * 100));
    const secCap = Number(sc.active_cap_pct || 20);
    const secTopTxt = sc.top_sector
      ? `关联赛道：<b>${esc(sc.top_sector)}</b> <b class="mono ${sc.breached ? 'up' : ''}">${sc.top_weight_pct}%</b> <span class="sub">(上限${secCap}%)</span>`
      : '';
    bookCockpitHtml = `<div class="mc-bento">`
      + `<div class="mc-box">`
      + `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">`
      + `<b>🛡️ 月度 ${lim}% 放宽熔断条 (${esc(mc.month || '当月')})</b>`
      + `<span class="mono" style="font-weight:700;color:${mc.status === 'TRIPPED' ? 'var(--up)' : (mc.status === 'WARN' ? 'var(--warn)' : 'var(--down)')};">已占 ${mc.used_risk_pct ?? riskPct.toFixed(1)}% / ${lim}%</span>`
      + `</div>`
      + `<div class="mc-track" title="红色=当月已发生净亏损占用(${mc.month_loss_used_pct || 0}%)；橙色=当前持仓止损在险(${mc.open_risk_pct || riskPct.toFixed(1)}%)；竖线=7.5%降档警戒线">`
      + `<div class="mc-seg-real" style="width:${realW}%"></div>`
      + `<div class="mc-seg-open" style="width:${openW}%"></div>`
      + `<div class="mc-warn-pin" style="left:${warnPos}%"></div>`
      + `</div>`
      + `<div class="sub" style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:4px;">`
      + `<span>当月实现 <b class="mono">${mc.month_pnl_yuan >= 0 ? '+' : ''}${Math.round(mc.month_pnl_yuan || 0)}元</b> + 在险 <b class="mono">¥${Math.round(mc.open_risk_yuan ?? riskStop)}</b></span>`
      + `<b>${esc(mc.status_label || '')}</b>`
      + `</div>`
      + (pe.stage_label ? `<div style="margin-top:5px;padding-top:5px;border-top:1px dashed var(--border);font-size:0.78125rem;">🪜 <b>渐进暴露：${esc(pe.stage_label)}</b> · <span class="sub">${esc(pe.hint || '')}</span></div>` : '')
      + `</div>`
      + `<div class="mc-box">`
      + `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">`
      + `<b>📐 近 ${rba.window || 20} 笔 ${esc(rba.scope || 'A股个股RBA')}</b>`
      + `<span class="mono" style="font-weight:700;">${esc(rba.throttle_label || '')}</span>`
      + `</div>`
      + (rba.window
        ? `<div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;margin:5px 0 4px;" class="mono">`
          + `<span>胜率 <b>${rba.win_rate_pct}%</b></span>`
          + `<span>盈亏比 <b class="up">${rba.payoff_ratio}</b></span>`
          + `<span>最优r* <b style="color:var(--brand);">${rba.optimal_risk_r_star_pct ?? '—'}%</b></span>`
          + `<span>止损上限 <b class="down">≤${rba.rba_max_stop_pct ?? '—'}%</b></span>`
          + `</div>`
          + (rba.etf_rba && rba.etf_rba.window ? `<div class="sub mono" style="font-size:0.75rem;">对照·独立ETF账本(近${rba.etf_rba.window}笔)：胜率 ${rba.etf_rba.win_rate_pct}% · 盈亏比 ${rba.etf_rba.payoff_ratio} · 期望 ${rba.etf_rba.expectancy_pct >= 0 ? '+' : ''}${rba.etf_rba.expectancy_pct}%</div>` : '')
        : '')
      + (secTopTxt ? `<div style="margin-top:5px;padding-top:5px;border-top:1px dashed var(--border);font-size:0.78125rem;display:flex;justify-content:space-between;flex-wrap:wrap;gap:4px;"><span>🎯 ${secTopTxt}</span><span class="sub">${sc.breached ? '🚨 同源赛道超限' : '✅ 分散达标'}</span></div>` : '')
      + `</div>`
      + `</div>`;
  }

  // 290 笔 A 股真实收益分布直方图 + 左尾 -8% 红墙贡献 + 可点击 K 线 B/S 交割复盘回放
  const sDist = rba.stock_distribution || null;
  const repList = Array.isArray(rba.replay_trades) ? rba.replay_trades : [];
  let distReplayHtml = '';
  if (sDist && Array.isArray(sDist.bins) && sDist.bins.length) {
    const W = 520, H = 112, padL = 8, padR = 8, padT = 18, padB = 22;
    const bins = sDist.bins;
    const maxCnt = Math.max(1, ...bins.map(b => Number(b.count || 0)));
    const slotW = (W - padL - padR) / bins.length;
    const bw = Math.max(14, slotW * 0.62);
    let barsSvg = '';
    bins.forEach((b, i) => {
      const cx = padL + slotW * (i + 0.5);
      const bh = Math.max(2, (Number(b.count || 0) / maxCnt) * (H - padT - padB));
      const by = H - padB - bh;
      const col = b.is_left_tail ? 'var(--up)' : (b.label.startsWith('-') ? 'var(--warn)' : '#10b981');
      barsSvg += `<rect x="${(cx - bw / 2).toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${col}" opacity="${b.is_left_tail ? '0.92' : '0.78'}"><title>${b.label}: ${b.count}笔 · 累计盈亏 ${b.pnl_yuan >= 0 ? '+' : ''}${b.pnl_yuan}元</title></rect>`
        + `<text x="${cx.toFixed(1)}" y="${(by - 3).toFixed(1)}" text-anchor="middle" font-size="9.2" font-weight="700" font-family="var(--mono)" fill="${col}">${b.count}</text>`
        + `<text x="${cx.toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="8.6" font-family="var(--mono)" fill="var(--sub)">${esc(b.label)}</text>`;
    });
    const repChips = repList.slice(0, 14).map(t => {
      const isLt = t.ret_pct <= -8;
      return `<button class="replay-chip ${isLt ? 'is-lt' : ''}" onclick="openReplayDrawer('${_jsArg(t.trade_id)}')" title="点击打开 K 线复盘（含 B/S 逐笔成交锚点、-8%红墙与盲测逐根揭示）">`
        + `<span>${isLt ? '🔴' : (t.ret_pct > 0 ? '🟢' : '⚪')} ${esc(t.name)}</span>`
        + `<b class="mono ${pCls(t.ret_pct)}">${t.ret_pct > 0 ? '+' : ''}${t.ret_pct}%</b>`
        + `</button>`;
    }).join('');
    distReplayHtml = `<details class="cockpit-fold" ${foldAttr('port-dist-replay', false)}>`
      + `<summary><span>📊 ${sDist.total} 笔收益分布 & 历史交割 K 线回放（${repList.length} 笔可盲测）</span><span class="sub mono" style="font-size:0.75rem;color:var(--up);">${sDist.le8_count}笔左尾占 ${sDist.le8_loss_share_pct}% 亏损</span></summary>`
      + `<div class="dist-hist-box" style="margin-top:8px;">`
      + `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:5px;">`
      + `<b style="font-size:0.8125rem;">📊 ${sDist.total} 笔 A 股股票真实收益分布 & 左尾 -8% 红墙诊断</b>`
      + `<span class="mono" style="font-size:0.75rem;color:var(--up);font-weight:700;">仅 ${sDist.le8_count}笔(${sDist.le8_pct_trades}%) ≤-8% 左尾单吃掉 ${sDist.le8_loss_share_pct}% 总亏损 (${Math.round(sDist.le8_loss_yuan / 100) / 100}万)</span>`
      + `</div>`
      + `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">${barsSvg}</svg>`
      + `<div class="sub mono" style="font-size:0.75rem;display:flex;flex-wrap:wrap;gap:10px;margin-top:4px;">`
      + `<span>持仓天数：盈利均 <b>${sDist.win_avg_days}天</b>(中位${sDist.win_med_days}) vs 亏损均 <b>${sDist.loss_avg_days}天</b>(中位${sDist.loss_med_days})</span>`
      + `<span>均MFE <b>+${sDist.avg_mfe_pct ?? '—'}%</b> / 均MAE <b>${sDist.avg_mae_pct ?? '—'}%</b></span>`
      + `<span>坐电梯(曾盈≥7%转亏) <b>${sDist.giveback_all_count}笔</b></span>`
      + `</div>`
      + (repChips ? `<div style="margin-top:7px;padding-top:6px;border-top:1px dashed var(--border);"><div class="sub" style="font-size:0.75rem;margin-bottom:4px;">🔬 <b>历史交割 K 线 B/S 打点视觉解剖回放</b>（点击任意单在抽屉盲测逐根复盘）：</div><div class="replay-strip">${repChips}</div></div>` : '')
      + `</div></details>`;
  }

  const lockMini = ((STATE.briefs && STATE.briefs.encrypted) || (STATE.latestBriefsRaw && STATE.latestBriefsRaw.encrypted))
    ? `<button class="lock-mini-btn" onclick="lockBriefsNow()">🔒 锁定</button>`
    : '';
  const snapMeta = p.updated_at ? `持仓快照 ${esc(p.updated_at.slice(5, 16))}` : '';

  const visualPanelHtml = _buildPortfolioVisualPanelHtml(
    enrichedHoldings,
    totAsset,
    avail,
    pos,
    effPos,
    privBundle.morningSlot && privBundle.morningSlot.markdown
  );

  const holdTableRowsHtml = enrichedHoldings.map(({ h, lq, px, cost, qty, dayPct, mv, holdRet, holdPnlYuan }) => {
    const weightPct = (hasLiveAny && totAsset > 0) ? (mv / totAsset * 100) : Number(h.weight_pct || 0);
    const effStop = h.effective_stop != null ? Number(h.effective_stop) : (h.hard_stop != null ? Number(h.hard_stop) : null);
    const stopDist = (effStop != null && px > 0) ? ((px - effStop) / px * 100) : (h.stop_dist_pct != null ? Number(h.stop_dist_pct) : null);
    const breached = (effStop != null && px > 0) ? (px <= effStop) : !!h.stop_breached;
    const dist20 = (h.ma20 && px > 0) ? ((px / Number(h.ma20) - 1) * 100) : Number(h.dist_ma20_pct || 0);
    const pxDec = px < 5 ? 3 : 2;
    const costDec = cost < 5 ? 3 : 2;
    const stopDec = (effStop != null && effStop < 5) ? 3 : 2;
    const isEtf = h.asset_type === 'etf' || /^(51|56|58|15|16)/.test(String(h.code || ''));
    const stTag = breached
      ? `<span class="badge b-red-solid">🚨破止损</span>`
      : (h.is_effective === false ? `<span class="badge b-warn">滞留仓</span>` : `<span class="badge b-green">✅核心仓</span>`);
    const auditInfo = auditByCode[h.code];
    const primaryAction = (auditInfo && auditInfo.cmd) || h.note || h.redteam_action || '按计划跟踪';
    const qtyTxt = qty > 0 ? `${Math.round(qty).toLocaleString()}${isEtf ? '份' : '股'}` : '—';
    const pnlYuanTxt = holdPnlYuan != null ? `${holdPnlYuan >= 0 ? '+' : ''}${Math.round(holdPnlYuan).toLocaleString()}元` : '';
    const rowCls = breached ? 'row-danger' : (h.is_effective === false ? 'row-warn' : 'row-ok');
    const clickAct = `openChartDrawer('${_jsArg(h.code)}','${_jsArg(h.name)}','${_jsArg(h.ts_code || '')}',${effStop != null ? effStop : 'null'})`;
    return `<tr class="hold-tbl-row hold-main-row ${rowCls}" data-hcode="${esc(h.code)}" onmouseenter="highlightHoldingCode('${_jsArg(h.code)}')" onmouseleave="clearHoldingHighlight()" onclick="${clickAct}">`
      + `<td><b class="tbl-nm">${esc(h.name)}</b> <span class="mono sub">${esc(h.code)}</span>${stTag} <span class="sub" style="font-size:0.75rem;">${isEtf ? 'ETF轨' : 'S6b'}</span></td>`
      + `<td class="mono"><b>${weightPct.toFixed(1)}%</b></td>`
      + `<td class="mono"><b>¥${px.toFixed(pxDec)}</b> <span class="${pCls(dayPct)}">(${dayPct != null ? fPct(dayPct) : '—'})</span></td>`
      + `<td class="mono sub">¥${cost.toFixed(costDec)} · ${qtyTxt}</td>`
      + `<td class="mono ${pCls(holdRet)}"><b>${fPct(holdRet)}</b>${pnlYuanTxt ? ` <span class="sub">(${pnlYuanTxt})</span>` : ''}</td>`
      + `<td class="mono">${effStop != null ? `<b>¥${effStop.toFixed(stopDec)}</b>` : '—'}${stopDist != null ? ` <span class="${pCls(stopDist)}">(${stopDist >= 0 ? '+' : '-'}${Math.abs(stopDist).toFixed(1)}%)</span>` : ''} · <span class="sub">MA20</span> <span class="${pCls(dist20)}">${dist20 >= 0 ? '+' : ''}${dist20.toFixed(1)}%</span></td>`
      + `<td onclick="event.stopPropagation()"><div class="tbl-acts"><button class="chart-btn" onclick="${clickAct}">📈K线</button>${_rtBtn(h.code)}</div></td>`
      + `</tr>`
      + `<tr class="hold-tbl-row hold-cmd-row ${rowCls}" data-hcode="${esc(h.code)}" onmouseenter="highlightHoldingCode('${_jsArg(h.code)}')" onmouseleave="clearHoldingHighlight()" onclick="${clickAct}">`
      + `<td colspan="7"><div class="hold-cmd-inline md-view"><b style="color:${breached ? 'var(--up)' : 'var(--brand)'};">🎯 今日指令：</b>${renderInlineMd(primaryAction)}</div></td>`
      + `</tr>`;
  }).join('');

  const useHoldTable = STATE.portHoldView !== 'card';
  const holdingsViewHtml = useHoldTable
    ? `<div class="clean-tbl-wrap" style="margin-bottom:12px;"><table class="clean-list-tbl"><thead><tr><th>标的 / 状态</th><th>仓位</th><th>现价 / 当日</th><th>成本 / 持仓</th><th>累计盈亏</th><th>生效止损(安全垫) / MA20</th><th>操作</th></tr></thead><tbody>${holdTableRowsHtml}</tbody></table></div>`
    : `<div class="hold-grid">${cardsHtml}</div>`;

  el.innerHTML = `<div class="port-card">`
    + `<div class="card-hd" style="margin-bottom:6px;flex-wrap:wrap;gap:6px;">`
    + `<div class="card-title">🛡️ 实盘五维风控驾驶舱 V2 ${STATE.liveUpdatedAt ? `<span class="live-badge is-brand">⚡实时 ${STATE.liveUpdatedAt}</span>` : ''}${snapMeta ? `<span class="card-meta" style="font-weight:500;">${snapMeta}</span>` : ''}</div>`
    + `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">`
    + `<div class="brief-mode-seg" title="切换清爽一行一股对比榜或展开价格标尺详单卡">`
    + `<button class="brief-mode-btn ${useHoldTable ? 'active' : ''}" type="button" onclick="setPortHoldView('table')">☰ 对比榜</button>`
    + `<button class="brief-mode-btn ${!useHoldTable ? 'active' : ''}" type="button" onclick="setPortHoldView('card')">🃏 详单卡</button>`
    + `</div>`
    + `<button class="mini-action-btn" onclick="refreshHoldingsAndResonanceLive(false)">⚡ 刷新实时价</button>${lockMini}</div>`
    + `</div>`
    + `<div class="stat-strip" style="margin-top:0;margin-bottom:10px;">`
    + `<div class="stat-pill"><span>总资产 / 可用现金</span><b class="mono">¥${(totAsset / 1e4).toFixed(2)}万 / ¥${(avail / 1e4).toFixed(2)}万</b></div>`
    + `<div class="stat-pill"><span>有效仓位纯度</span><b class="mono" style="color:${purity != null && purity < 60 ? 'var(--warn)' : 'var(--brand)'};">${effPos != null ? effPos.toFixed(1) + '%' : '—'} (${purity != null ? purity + '%' : '—'})</b></div>`
    + thirdStat
    + `</div>`
    + `<div class="port-bar-wrap">`
    + `<div class="port-bar-hd"><span>名义总仓 <b class="mono" style="color:${isOver ? 'var(--warn)' : 'var(--text)'};">${pos.toFixed(1)}%</b>${effPos != null ? ` · <b style="color:#10b981;">■ 有效仓 ${effPos.toFixed(1)}%</b>` : ''}</span><span class="sub">双环境上限 <b class="mono">${cap}%</b>${breachLoss > 0 ? ` · 破损超亏¥${Math.round(breachLoss)}` : ''}</span></div>`
    + `<div class="port-bar-track">`
    + `<div class="port-bar-fill ${isOver ? 'over' : ''}" style="width:${Math.min(100, Math.max(2, pos))}%"></div>`
    + (effPos != null ? `<div class="port-bar-eff" style="width:${Math.min(100, Math.max(1, effPos))}%"></div>` : '')
    + `<div class="port-cap-mark" style="left:${Math.min(98, Math.max(2, cap))}%"><span class="port-cap-tag">上限${cap}%</span></div>`
    + `</div></div>`
    + visualPanelHtml
    + alertsHtml
    + ((bookCockpitHtml || trackLegendHtml)
      ? `<details class="clean-fold" ${foldAttr('port-rba-rules', false)} style="margin-bottom:12px;">`
        + `<summary><span>🛡️ 查看月度 10% 风险熔断水位、近 20 笔 RBA 数学期望与双轨纪律说明</span><span class="card-meta">按需展开</span></summary>`
        + `<div class="clean-fold-body">${bookCockpitHtml}${trackLegendHtml}</div>`
        + `</details>`
      : '')
    + holdingsViewHtml
    + distReplayHtml
    + `</div>`;
}

function renderAccountRules() {
  const el = $('accountRulesBox');
  if (!el) return;
  const locked = isPrivateLocked();
  const ar = getActivePrivateBundle().account_rules;
  if (locked || !ar || !ar.iron_rules || !ar.iron_rules.length) {
    el.innerHTML = '';
    el.classList.add('hidden');
    return;
  }
  el.classList.remove('hidden');
  const statsHtml = (ar.key_stats || []).map(s =>
    `<div class="stat-pill"><span>${esc(s.k)}</span><b class="mono">${renderInlineMd(s.v)}</b></div>`
  ).join('');
  const rulesHtml = ar.iron_rules.map(r =>
    `<div class="rule-item"><b>📌 ${esc(r.id)} · ${esc(r.title)}</b><div class="sub" style="margin-top:2px;">${renderInlineMd(r.detail)}</div></div>`
  ).join('');
  el.innerHTML = `<div class="rules-card" id="rulesCardInner">`
    + `<div class="brief-hd" onclick="$('rulesCardInner').classList.toggle('open')">`
    + `<div><div class="card-title">📜 6年实盘 RBA 体检档案 & 个人五条铁血军规</div>`
    + `<div class="sub" style="font-size:0.8125rem;margin-top:3px;">${renderInlineMd(ar.headline || '')}</div></div>`
    + `<span class="brief-toggle">展开军规 ▾</span>`
    + `</div>`
    + `<div class="rules-body">`
    + `<div class="stat-strip" style="margin-top:0;margin-bottom:9px;grid-template-columns:repeat(2,minmax(0,1fr));">${statsHtml}</div>`
    + rulesHtml
    + `</div></div>`;
}

function renderRedteamQuickBar() {
  if (typeof renderRedteam200QuickBar === 'function') {
    renderRedteam200QuickBar();
    return;
  }
  const el = $('redteamQuickBar');
  if (!el) return;
  const locked = isPrivateLocked();
  const priv = getActivePrivateBundle();
  const items = (priv.redteam && priv.redteam.items) || [];
  if (locked || !items.length) {
    el.innerHTML = '';
    el.classList.add('hidden');
    return;
  }
  el.classList.remove('hidden');
  const chips = items.map(it => {
    const cls = it.audit_gate === 'Veto' || it.total_score < 45 ? 'up' : (it.total_score >= 70 ? 'brand' : '');
    const ico = it.source_group && it.source_group.includes('实盘') ? '⭐' : (it.audit_gate === 'Veto' ? '🔴' : (it.total_score >= 70 ? '🟢' : '🟡'));
    return `<span class="pill ${cls}" style="cursor:pointer;" onclick="openRedteamDrawer('${esc(it.code6)}')">${ico}${esc(it.name)} <b>${it.total_score}</b></span>`;
  }).join('');
  el.innerHTML = `<div class="card" style="margin-bottom:10px;">`
    + `<div class="card-hd" style="margin-bottom:6px;"><div class="card-title">🛡️ 20股多智能体红队尽调速查（点击弹出三方详单）</div><span class="card-meta">🔒 AES-GCM 密文保护</span></div>`
    + `<div class="pill-row" style="margin-bottom:0;">${chips}</div>`
    + `</div>`;
}

/* ================= 渲染行业ETF实战雷达 & 陶博士105行业板块RPS ================= */
function _mkRpsBox(lbl, val) {
  const v = Number(val || 0);
  const cls = v >= 90 ? 'hi' : (v >= 85 ? 'mid' : '');
  const txtCls = v >= 90 ? 'up' : '';
  return `<div class="rps-box"><div class="rps-hd"><span class="sub">${lbl}</span><b class="mono ${txtCls}">${val != null ? Math.round(v) : '—'}</b></div>`
    + `<div class="rps-track"><div class="rps-fill ${cls}" style="width:${Math.min(100, Math.max(0, v))}%"></div></div></div>`;
}

function _tagBadge(tag) {
  if (!tag) return '';
  if (tag.includes('小黄人')) return `<span class="badge b-up">🟡 ${esc(tag)}</span>`;
  if (tag.includes('首次一线红') || tag.includes('早鸟')) return `<span class="badge b-warn">🆕 ${esc(tag)}</span>`;
  if (tag.includes('三重滤网')) return `<span class="badge b-green">🎯 ${esc(tag)}</span>`;
  if (tag.includes('资金共振')) return `<span class="badge b-purple">🌊 ${esc(tag)}</span>`;
  if (tag.includes('回踩')) return `<span class="badge b-brand">🧲 ${esc(tag)}</span>`;
  return `<span class="badge" style="background:var(--surface-2);color:var(--sub);">${esc(tag)}</span>`;
}

function renderSectorEtfRadar() {
  const d = STATE.data || {};
  const etfData = d.industry_etf_rps || {};
  const etfRowsAll = etfData.rows || [];
  const etfSum = etfData.summary || {};

  // ---- 子页 1：52 大行业 ETF 实战雷达 ----
  if ($('etfRpsKpis')) {
    const tsCnt = etfSum.triple_screen_count ?? 0;
    const gCnt = etfSum.impulse_green_count ?? 0, bCnt = etfSum.impulse_blue_count ?? 0, rCnt = etfSum.impulse_red_count ?? 0;
    $('etfRpsKpis').innerHTML = [
      { cls: 'k-up', lbl: '🟡 ETF小黄人(三线红)', f: 'three_red', val: `<span class="up">${etfSum.three_red_count ?? 0}</span>`, sub: 'RPS50/120/250全≥85' },
      { cls: 'k-warn', lbl: '🆕 首次一线红 / 早鸟', f: 'first_one_red', val: `<span style="color:var(--warn);">${(etfSum.first_one_red_count ?? 0)} / ${(etfSum.early20_count ?? 0)}</span>`, sub: '近5日首次上90启动' },
      { cls: 'k-brand', lbl: '🎯 三重滤网 / 回踩低吸', f: tsCnt > 0 ? 'triple_screen' : 'dip_buy', val: `<span style="color:var(--brand);">${tsCnt} / ${etfSum.dip_buy_count ?? 0}</span>`, sub: `动力灯 🟢${gCnt} 🔵${bCnt} 🔴${rCnt}` },
      { cls: 'k-purple', lbl: '🌊 趋势×资金共振', f: 'flow_res', val: `<span style="color:var(--purple);">${etfSum.flow_resonance_count ?? 0}</span>`, sub: `覆盖 ${etfSum.total ?? etfRowsAll.length} 只旗舰行业ETF` }
    ].map(k =>
      `<div class="kpi ${k.cls}" onclick="openEtfRadar('etf','${k.f}',null)"><div class="kpi-lbl"><span>${k.lbl}</span><span>›</span></div><div class="kpi-val">${k.val}</div><div class="kpi-sub">${k.sub}</div></div>`
    ).join('');
  }

  let eRows = etfRowsAll.slice();
  if (STATE.etfFilter === 'three_red') eRows = eRows.filter(r => r.three_red);
  else if (STATE.etfFilter === 'first_one_red') eRows = eRows.filter(r => r.first_one_red);
  else if (STATE.etfFilter === 'early20') eRows = eRows.filter(r => r.first_early20);
  else if (STATE.etfFilter === 'triple_screen') eRows = eRows.filter(r => r.triple_screen_buy || (r.dip_buy && r.impulse !== 'RED'));
  else if (STATE.etfFilter === 'dip_buy') eRows = eRows.filter(r => r.dip_buy);
  else if (STATE.etfFilter === 'train_ma') eRows = eRows.filter(r => r.train_ma);
  else if (STATE.etfFilter === 'flow_res') eRows = eRows.filter(r => r.flow_resonance || Number(r.net_5d || 0) > 1.0);

  const ekw = (STATE.etfKw || '').toLowerCase();
  if (ekw) {
    eRows = eRows.filter(r =>
      String(r.code6 || '').includes(ekw)
      || String(r.name || '').toLowerCase().includes(ekw)
      || String(r.group || r.theme || r.cat_label || '').toLowerCase().includes(ekw)
      || (r.tags || []).some(t => String(t).toLowerCase().includes(ekw))
    );
  }
  eRows = typeof sortEtfRows === 'function' ? sortEtfRows(eRows) : eRows;

  const eLimit = (STATE.etfShowAll || ekw || STATE.etfFilter !== 'all' || STATE.listViewMode === 'table') ? eRows.length : 10;
  const eSlice = eRows.slice(0, eLimit);

  if ($('etfRpsList')) {
    if (STATE.listViewMode === 'table') {
      $('etfRpsList').className = 'clean-tbl-host';
      $('etfRpsList').innerHTML = eSlice.length
        ? `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>#</th><th>ETF名称 / 代码</th><th>赛道 / 信号</th><th>现价</th><th>当日</th><th>20日涨跌</th><th>RPS 20/50/120</th><th>5日申购</th><th>操作</th></tr></thead><tbody>`
          + eSlice.map((r, idx) => {
            const tag0 = (r.tags && r.tags[0]) ? _tagBadge(r.tags[0]) : `<span class="sub">${esc(r.group || '行业ETF')}</span>`;
            const f5 = r.net_5d != null ? `${Number(r.net_5d) >= 0 ? '+' : ''}${Number(r.net_5d).toFixed(1)}亿` : '—';
            return `<tr onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','${_jsArg(r.ts_code || '')}',null)">`
              + `<td class="mono sub">${idx + 1}</td>`
              + `<td>${_impulseDot(r)}<b class="tbl-nm">${esc(r.name)}</b> <span class="mono sub">${r.code6}</span></td>`
              + `<td>${tag0}</td>`
              + `<td class="mono"><b>¥${r.close ?? '—'}</b></td>`
              + `<td class="mono ${pCls(r.pct)}"><b>${fPct(r.pct)}</b></td>`
              + `<td class="mono ${pCls(r.ret20_pct)}"><b>${fPct(r.ret20_pct)}</b></td>`
              + `<td class="mono">${Math.round(r.rps20 || 0)} / <b class="${(r.rps50 || 0) >= 85 ? 'up' : ''}">${Math.round(r.rps50 || 0)}</b> / ${Math.round(r.rps120 || 0)}</td>`
              + `<td class="mono ${pCls(r.net_5d)}">${f5}</td>`
              + `<td onclick="event.stopPropagation()"><button class="chart-btn" onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','${_jsArg(r.ts_code || '')}',null)">📈K线</button></td>`
              + `</tr>`;
          }).join('')
          + `</tbody></table></div>`
        : '<div class="empty">当前筛选条件下暂无匹配的行业 ETF</div>';
    } else {
      $('etfRpsList').className = 'card-grid-2';
      $('etfRpsList').innerHTML = eSlice.map((r, idx) => {
        const cat = r.group || r.theme || r.cat_label || '行业ETF';
        const tagsHtml = (r.tags || []).slice(0, 2).map(_tagBadge).join('');
        const f5 = r.net_5d != null ? `${Number(r.net_5d) >= 0 ? '+' : ''}${Number(r.net_5d).toFixed(1)}亿` : '—';
        const cardAccent = r.three_red ? 'hot-etf' : ((r.first_one_red || r.first_early20) ? 'early-etf' : '');
        return `<div class="scard scard-clean ${cardAccent}"><div class="scard-body">`
          + `<div class="sc-row1">`
          + `<div class="sc-left">`
          + `<span class="sc-rank ${idx < 3 ? 'top3' : ''}">${idx + 1}</span>`
          + `${_impulseDot(r)}<span class="sc-name clickable-title" onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','${_jsArg(r.ts_code || '')}',null)">${esc(r.name)}</span><span class="sc-code">${r.code6}</span>`
          + `<div style="margin-top:5px;display:flex;flex-wrap:wrap;gap:4px;align-items:center;"><span class="badge b-neu" style="margin-left:0;">${esc(cat)}</span>${tagsHtml}</div>`
          + `</div>`
          + `<div class="sc-right">`
          + `<div class="sc-amt ${pCls(r.pct)}">${fPct(r.pct)}</div>`
          + `<div class="sc-pct ${pCls(r.ret20_pct)}">20日 ${fPct(r.ret20_pct)}</div>`
          + `</div></div>`
          + `<div class="rps-bars cols-4">${_mkRpsBox('RPS20', r.rps20)}${_mkRpsBox('RPS50', r.rps50)}${_mkRpsBox('RPS120', r.rps120)}${_mkRpsBox('RPS250', r.rps250)}</div>`
          + `<div class="sc-row2"><span>现价 <b class="mono">¥${r.close ?? '—'}</b> · 5日申购 <b class="mono ${pCls(r.net_5d)}">${f5}</b> · 偏MA20 <b class="mono">${r.ext_ma20_pct != null ? (r.ext_ma20_pct > 0 ? '+' : '') + r.ext_ma20_pct + '%' : '—'}</b></span>${qLinks(r.code6, '', r.name)}</div>`
          + `</div></div>`;
      }).join('') || '<div class="empty">当前筛选条件下暂无匹配的行业 ETF（点击“综合强榜”查看全部 52 只）</div>';
    }
  }
  if ($('etfRpsMore')) {
    $('etfRpsMore').innerHTML = eRows.length > eSlice.length
      ? `<button class="more-btn" onclick="STATE.etfShowAll=true;renderSectorEtfRadar()">展开查看全部 ${eRows.length} 只行业 ETF（剩余 ${eRows.length - eSlice.length} 只）▾</button>`
      : '';
  }

  // ---- 子页 2：陶博士全市场 105 细分行业板块 RPS ----
  const secData = d.sector_rps_radar || {};
  const secRowsAll = secData.rows || [];
  const secSum = secData.summary || {};

  if ($('secRpsKpis')) {
    $('secRpsKpis').innerHTML = [
      { cls: 'k-up', lbl: '🟡 板块小黄人(三线红)', f: 'three_red', val: `<span class="up">${secSum.three_red ?? 0}</span>`, sub: 'RPS50/120/250全≥85' },
      { cls: 'k-warn', lbl: '🔥 任意一线红(≥90)', f: 'one_red_90', val: `<span class="up">${secSum.one_red_90 ?? 0}</span>`, sub: `全市场共 ${secSum.total ?? secRowsAll.length} 个活跃行业` },
      { cls: 'k-purple', lbl: '🆕 首次一线红 / 早鸟', f: 'first_red', val: `<span style="color:var(--warn);">${(secSum.first_one_red ?? 0)} / ${(secSum.first_early20 ?? 0)}</span>`, sub: '近5日首次突破启动' },
      { cls: 'k-brand', lbl: '🚆 行业顺向火车轨', f: 'train_ma', val: `<span style="color:var(--brand);">${secSum.train_ma ?? 0}</span>`, sub: 'C>MA20>MA50且多头抬升' }
    ].map(k =>
      `<div class="kpi ${k.cls}" onclick="openEtfRadar('sector','${k.f}',null)"><div class="kpi-lbl"><span>${k.lbl}</span><span>›</span></div><div class="kpi-val">${k.val}</div><div class="kpi-sub">${k.sub}</div></div>`
    ).join('');
  }

  let sRows = secRowsAll.slice();
  if (STATE.secFilter === 'three_red') sRows = sRows.filter(r => r.three_red);
  else if (STATE.secFilter === 'one_red_90') sRows = sRows.filter(r => r.one_red_90);
  else if (STATE.secFilter === 'first_red') sRows = sRows.filter(r => r.first_three_red || r.first_one_red || r.first_early20);
  else if (STATE.secFilter === 'train_ma') sRows = sRows.filter(r => r.train_ma);

  const skw = (STATE.secKw || '').toLowerCase();
  if (skw) {
    sRows = sRows.filter(r =>
      String(r.industry || '').toLowerCase().includes(skw)
      || String(r.etf_name || '').toLowerCase().includes(skw)
      || String(r.etf_code || '').includes(skw)
      || (r.leaders || []).some(l => String(l.name || '').toLowerCase().includes(skw) || String(l.code6 || '').includes(skw))
    );
  }

  const sLimit = (STATE.secShowAll || skw || STATE.secFilter !== 'all' || STATE.listViewMode === 'table') ? Math.min(sRows.length, 80) : 10;
  const sSlice = sRows.slice(0, sLimit);

  if ($('secRpsList')) {
    if (STATE.listViewMode === 'table') {
      $('secRpsList').className = 'clean-tbl-host';
      $('secRpsList').innerHTML = sSlice.length
        ? `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>#</th><th>细分行业</th><th>主信号</th><th>1日 / 20日</th><th>RPS 20/50/120</th><th>关联ETF</th><th>领头羊</th><th>看图</th></tr></thead><tbody>`
          + sSlice.map((s, idx) => {
            const tag0 = (s.tags && s.tags[0]) ? _tagBadge(s.tags[0]) : '<span class="sub">观察</span>';
            const ld0 = (s.leaders && s.leaders[0]) ? `<span class="clickable-title" onclick="event.stopPropagation();openChartDrawer('${_jsArg(s.leaders[0].code6)}','${_jsArg(s.leaders[0].name)}','',null)">${esc(s.leaders[0].name)}</span>` : '—';
            return `<tr onclick="openSectorChartDrawer('${_jsArg(s.industry)}')">`
              + `<td class="mono sub">${idx + 1}</td>`
              + `<td><b class="tbl-nm">${esc(s.industry)}</b> <span class="sub">(${s.stock_count}只)</span></td>`
              + `<td>${tag0}</td>`
              + `<td class="mono"><span class="${pCls(s.ret1_pct)}">${fPct(s.ret1_pct)}</span> / <b class="${pCls(s.ret20_pct)}">${fPct(s.ret20_pct)}</b></td>`
              + `<td class="mono">${Math.round(s.rps20 || 0)} / <b class="${(s.rps50 || 0) >= 85 ? 'up' : ''}">${Math.round(s.rps50 || 0)}</b> / ${Math.round(s.rps120 || 0)}</td>`
              + `<td>${s.etf_code ? `<span class="clickable-title" onclick="event.stopPropagation();openChartDrawer('${_jsArg(s.etf_code)}','${_jsArg(s.etf_name)}','',null)">${esc(s.etf_name)}</span>` : '—'}</td>`
              + `<td>${ld0}</td>`
              + `<td onclick="event.stopPropagation()"><button class="sec-kline-btn" style="margin:0;" onclick="openSectorChartDrawer('${_jsArg(s.industry)}')">📈K线</button></td>`
              + `</tr>`;
          }).join('')
          + `</tbody></table></div>`
        : '<div class="empty">当前筛选条件下暂无匹配行业</div>';
    } else {
      $('secRpsList').className = 'card-grid-2';
      $('secRpsList').innerHTML = sSlice.map((s, idx) => {
        const tagsHtml = (s.tags || []).slice(0, 2).map(_tagBadge).join('');
        const cardAccent = s.three_red ? 'hot-etf' : ((s.first_one_red || s.first_early20) ? 'early-etf' : '');
        const etfBridge = s.etf_code
          ? `<div class="etf-bridge">`
            + `<span class="clickable-title" title="点击查看 ${esc(s.etf_name)} 实时K线" onclick="openChartDrawer('${_jsArg(s.etf_code)}','${_jsArg(s.etf_name)}','',null,false,'kline')">🔗 <b>${esc(s.etf_name)}</b> <span class="mono">${s.etf_code}</span>`
            + (s.etf_pct != null ? ` · <b class="${pCls(s.etf_pct)}">${fPct(s.etf_pct)}</b>` : '')
            + `</span>`
            + `<button class="etf-jump-btn" onclick="openEtfRadar('etf','all','${esc(s.etf_code)}')">看ETF ›</button>`
            + `</div>`
          : '';
        const leadersHtml = (s.leaders || []).length
          ? `<div class="leader-row"><span class="sub">👑 领头羊：</span>`
            + s.leaders.slice(0, 3).map(l =>
              `<button class="leader-chip" title="点击查看分时与60日K线" onclick="openChartDrawer('${_jsArg(l.code6)}','${_jsArg(l.name)}','',null)"><b>${esc(l.name)}</b> <span class="sub mono">${l.rps50}/${l.rps120}</span></button>`
            ).join('') + `</div>`
          : '';

        return `<div class="scard scard-clean ${cardAccent}"><div class="scard-body">`
          + `<div class="sc-row1">`
          + `<div class="sc-left">`
          + `<span class="sc-rank ${idx < 3 ? 'top3' : ''}">${idx + 1}</span>`
          + `<span class="sc-name clickable-title" title="点击查看 ${esc(s.industry)} 行业等权指数K线图" onclick="openSectorChartDrawer('${_jsArg(s.industry)}')">${esc(s.industry)}</span>`
          + `<span class="sc-code">${s.stock_count}只</span>`
          + `<button class="sec-kline-btn" title="查看 ${esc(s.industry)} 等权指数日线与52周K线" onclick="openSectorChartDrawer('${_jsArg(s.industry)}')">📈 K线</button>`
          + `<div style="margin-top:5px;display:flex;flex-wrap:wrap;gap:4px;">${tagsHtml || '<span class="sub" style="font-size:0.8125rem;">等权行业指数</span>'}</div>`
          + `</div>`
          + `<div class="sc-right">`
          + `<div class="sc-amt ${pCls(s.ret20_pct)}">${fPct(s.ret20_pct)}</div>`
          + `<div class="sub mono" style="font-size:0.8125rem;">1日 ${fPct(s.ret1_pct)}</div>`
          + `</div></div>`
          + `<div class="rps-bars cols-4">${_mkRpsBox('RPS20', s.rps20)}${_mkRpsBox('RPS50', s.rps50)}${_mkRpsBox('RPS120', s.rps120)}${_mkRpsBox('RPS250', s.rps250)}</div>`
          + etfBridge
          + leadersHtml
          + `</div></div>`;
      }).join('') || '<div class="empty">当前筛选条件下暂无匹配行业</div>';
    }
  }
  if ($('secRpsMore')) {
    $('secRpsMore').innerHTML = sRows.length > sSlice.length
      ? `<button class="more-btn" onclick="STATE.secShowAll=true;renderSectorEtfRadar()">展开查看更多细分行业（共 ${sRows.length} 个）▾</button>`
      : '';
  }
  renderIndustryEarnings();
}

/* ================= 渲染双引擎选股决策卡（陶博士2006 × 博士之路2018） ================= */
function renderBoshi() {
  const d = STATE.data, reg = d.regime || {}, th = d.thermometer || {};
  const dual = d.dual_engine || {};
  const buckets = dual.buckets || {};
  const counts = dual.counts || {};
  const meta = dual.bucket_meta || [];

  const actTotal = counts.actionable_total ?? (d.boshi_candidates || []).length;
  const resCnt = counts.dual_resonance ?? 0;
  const tm = d.tao_mid_monitor || {};
  const taoBull = !!(tm.triggered || reg.tao_mid_bull);
  const live399Close = tm.close != null ? tm.close : (reg.tao_399106_close ?? '—');
  const liveKeyLevel = Math.round(Number(tm.key_level || 2100));

  $('boshiThermGrid').innerHTML = [
    { cls: 'k-brand', lbl: '大盘中期环境', val: esc(reg.label || '—'), sub: `建议总仓 ≤ ${reg.env_pos_cap_pct != null ? Math.round(reg.env_pos_cap_pct) : '—'}%` },
    { cls: taoBull ? 'k-up' : 'k-down', lbl: '陶博士中期(周RSI)', val: `<span class="${taoBull ? 'up' : 'down'}" style="font-size:1.0625rem;">${esc(reg.tao_mid_signal || '观察中')}</span>`, sub: `深证综指 ${live399Close} · 颈线 ${liveKeyLevel}`, onClick: "openChartDrawer('399106','深证综指','399106.SZ',null)" },
    { cls: 'k-warn', lbl: '结构宽度 / 柳叶刀', val: `${th.mtp_rps_count ?? '—'}<span style="font-size:0.8125rem;"> 双强</span>`, sub: `柳叶刀：${esc(reg.scalpel_state || '—')}` },
    { cls: 'k-purple', lbl: '双引擎信号', val: `<span class="${actTotal ? 'up' : 'sub'}">${actTotal}</span><span style="font-size:0.8125rem;"> 可行动</span>`, sub: `双引擎共振 ${resCnt} 只 · ${fDate(d.trend_date).slice(5)}` }
  ].map(k =>
    `<div class="kpi ${k.cls}" style="cursor:${k.onClick ? 'pointer' : 'default'};" ${k.onClick ? `onclick="${k.onClick}"` : ''}><div class="kpi-lbl">${k.lbl}</div><div class="kpi-val">${k.val}</div><div class="kpi-sub">${k.sub}</div></div>`
  ).join('');

  const stineObj = dual.stine_superstocks || {};
  const stineRows = Array.isArray(stineObj.rows) ? stineObj.rows : [];
  const dualAbRows = Array.isArray(dual.dual_ab_resonance) ? dual.dual_ab_resonance : [];
  const track = STATE.dualTrack || 'all';
  if ($('dualTrackSeg')) {
    const btns = $('dualTrackSeg').querySelectorAll('[data-dtrack]');
    btns.forEach(b => {
      const k = b.dataset.dtrack;
      b.classList.toggle('active', k === track);
      if (k === 'track_b') b.textContent = `💎 B轨·斯泰恩(${stineRows.length})`;
      else if (k === 'dual_ab') b.textContent = `⚡ 双轨共振(${dualAbRows.length})`;
    });
  }

  // 构建双引擎分桶筛选芯片（B轨/双轨共振时自动隐藏 A 轨专属细分桶，避免混淆）
  const chipSpecs = [
    { key: 'all_act', lbl: `🔥 全部可行动 (${actTotal})` },
    ...meta.map(m => {
      const ico = m.key === 'dual_resonance' ? '⭐ '
        : m.key === 'tao_ma10_dip' ? '🧲 '
        : m.key === 'tao_mr65' ? '📘 '
        : m.key === 'tao_train30' ? '🚆 '
        : m.key === 'tao_pp' ? '🎯 '
        : m.key === 'earnings_gap' ? '🔥 '
        : m.key === 'pbb' ? '⚡ '
        : m.key === 'pp_start' ? '🚀 '
        : m.key === 'pp_mid' ? '📈 '
        : '💎 ';
      return { key: m.key, lbl: `${ico}${m.label} (${m.count})` };
    })
  ];
  if ($('dualChips')) {
    $('dualChips').classList.toggle('hidden', track === 'track_b' || track === 'dual_ab');
    $('dualChips').innerHTML = chipSpecs.map(c =>
      `<button class="chip ${STATE.dualBucket === c.key ? 'active' : ''}" data-db="${c.key}">${esc(c.lbl)}</button>`
    ).join('');
  }

  // 组装展示列表（支持 A/B 双轨正交视角）
  let list = [];
  if (track === 'track_b') {
    list = stineRows.slice();
  } else if (track === 'dual_ab') {
    list = dualAbRows.slice();
  } else if (STATE.dualBucket === 'all_act') {
    const seen = new Set();
    const order = ['dual_resonance', 'tao_ma10_dip', 'tao_mr65', 'tao_train30', 'tao_pp', 'earnings_gap', 'pbb', 'pp_start', 'pp_mid'];
    order.forEach(bk => {
      (buckets[bk] || []).forEach(it => {
        if (!seen.has(it.code6)) {
          seen.add(it.code6);
          list.push(it);
        }
      });
    });
    if (track === 'all') {
      stineRows.slice(0, 8).forEach(it => {
        if (!seen.has(it.code6)) {
          seen.add(it.code6);
          list.push(it);
        }
      });
    }
    if (!list.length && (d.boshi_candidates || []).length) list = d.boshi_candidates.slice();
  } else {
    list = (buckets[STATE.dualBucket] || []).slice();
  }

  const kw = (STATE.dualKw || '').toLowerCase();
  if (kw) {
    list = list.filter(r =>
      String(r.code6 || '').includes(kw)
      || String(r.name || '').toLowerCase().includes(kw)
      || String(r.industry || '').toLowerCase().includes(kw)
      || String(r.signal_label || '').toLowerCase().includes(kw)
      || String(r.stine_setup || '').toLowerCase().includes(kw)
    );
  }
  if (STATE.dualAuditFilter === 'no_red') {
    list = list.filter(r => r.tang_status !== 'RED' && !r.stine_supply_veto && r.cpa_verdict !== 'VETO');
  } else if (STATE.dualAuditFilter === 'f5d_pass') {
    list = list.filter(r => r.f5d_tier === 'tier_c' || r.f5d_tier === 'tier_b' || (r.trade_track === 'B_STINE' && !r.stine_supply_veto && r.tang_status !== 'RED'));
  } else if (STATE.dualAuditFilter === 'apgar_pass') {
    list = list.filter(r => !!r.apgar_pass);
  }
  if (typeof renderBoshiPreFlightBar === 'function') renderBoshiPreFlightBar(list);
  if (typeof VAULT_CACHE !== 'undefined' && VAULT_CACHE.lowExtOnly) {
    list = list.filter(r => !r.fp03_ext_warn);
  }

  // 渲染放宽版风险铁三角档位切换条（P0修复后：真实止损距离+隔夜压力风险，超宽/不足1手返0股）
  const ironBar = $('ironProfileBar');
  if (ironBar) {
    const curProf = _getIronProfile();
    const sampleSizing = _calcIronSharesLive(20, 18.8, 6.0, '600000');
    const eqNote = sampleSizing.isReal
      ? `🔒 已绑定实盘净值 ¥${(sampleSizing.equity / 1e4).toFixed(2)}万`
      : `演示基准 ¥15.0万（解锁实盘页自动切换真实净值）`;
    ironBar.innerHTML = `<span>📐 <b>真实风控铁三角</b> · <span class="sub">${eqNote}（止损>10.5%或不足1手返0股）</span></span>`
      + `<div class="iron-seg">`
      + Object.values(IRON_PROFILES).map(pf =>
        `<button class="iron-seg-btn ${pf.key === curProf.key ? 'active' : ''}" onclick="setIronProfile('${pf.key}')">${esc(pf.label)}</button>`
      ).join('')
      + `</div>`;
  }

  // 风险/纪律提示横幅（蓝色钻石 or B轨斯泰恩纪律提醒）
  const warnBox = $('dualWarnBox');
  if (warnBox) {
    if (track === 'track_b') {
      warnBox.className = 'warn-banner';
      warnBox.textContent = '💎 B轨·斯泰恩《100倍超级强势股》独立潜伏池（全市场直扫，不受 A 轨高 RPS 与 TTM 负 PE 拦截）：严禁追突破尖端与向上金字塔加仓！专买 30 周破冰后的 10 周神奇均线 BLT 缩量回踩；近 6 月现金定增自动一票否决；周五收破 10 周线或偏离 >60% 离场。';
    } else if (track === 'dual_ab') {
      warnBox.className = 'warn-banner';
      warnBox.textContent = '⚡ A×B 双轨共振：同时命中「右侧高RPS动量突破」与「斯泰恩10周神奇均线+业绩拐点」。注意：每笔实盘开仓须在下单前绑定唯一一套退出纪律，禁止亏损后跨轨改口！';
    } else if (STATE.dualBucket === 'tao_blue_diamond') {
      warnBox.className = 'warn-banner';
      warnBox.textContent = '⚠️ 陶博士原话提示：蓝色钻石仅用于筛选【长线潜力股观察池】，绝非立即买点！建议加入自选池，专等右侧口袋支点、顺向火车轨或首次回踩10日线再介入。';
    } else {
      warnBox.className = 'hidden';
      warnBox.textContent = '';
    }
  }

  const dLimit = (STATE.dualShowAll || kw || track !== 'all' || STATE.dualBucket !== 'all_act' || STATE.dualAuditFilter !== 'all' || STATE.listViewMode === 'table') ? Math.min(list.length, 60) : 10;
  const dSlice = list.slice(0, dLimit);
  $('boshiMeta').textContent = `当前匹配 ${list.length} 只`;
  if (STATE.listViewMode === 'table') {
    $('boshiList').className = 'clean-tbl-host';
    $('boshiList').innerHTML = dSlice.length
      ? `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>标的 / 代码</th><th>买点信号</th><th>所属行业</th><th>现价</th><th>涨跌幅</th><th>RPS 50/120/250</th><th>结构止损</th><th>铁三角仓位</th><th>操作</th></tr></thead><tbody>`
        + dSlice.map(r => {
          const lq = STATE.liveQuotes && STATE.liveQuotes[r.code6];
          const dispClose = lq ? lq.price : r.close;
          const dispPct = lq ? lq.pct : r.pct_chg;
          const iron = _calcIronSharesLive(dispClose, r.ref_stop, r.stop_dist_pct, r.code6);
          const ironShort = iron.shares > 0 ? `${iron.shares}股 (${iron.weightPct}%)` : `0股(${iron.rejectReason || '超限'})`;
          return `<tr onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','${_jsArg(r.ts_code || '')}',${r.ref_stop != null ? Number(r.ref_stop) : 'null'})">`
            + `<td><b class="tbl-nm">${esc(r.name)}</b> <span class="mono sub">${r.code6}</span>${_tangBadge(r)}</td>`
            + `<td><span class="badge b-brand" style="margin-left:0;">${esc(r.signal_label || r.engine || '信号')}</span></td>`
            + `<td class="sub">${esc(r.industry || '—')}</td>`
            + `<td class="mono"><b>¥${dispClose ?? '—'}</b></td>`
            + `<td class="mono ${pCls(dispPct)}"><b>${fPct(dispPct)}</b></td>`
            + `<td class="mono"><b class="${(r.rps50 || 0) >= 90 ? 'up' : ''}">${Math.round(r.rps50 || 0)}</b> / ${Math.round(r.rps120 || 0)} / ${Math.round(r.rps250 || 0)}</td>`
            + `<td class="mono down">${r.ref_stop != null ? `¥${r.ref_stop} (-${r.stop_dist_pct ?? '—'}%)` : '—'}</td>`
            + `<td class="mono">${esc(ironShort)}</td>`
            + `<td onclick="event.stopPropagation()"><div class="tbl-acts"><button class="chart-btn" onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','${_jsArg(r.ts_code || '')}',${r.ref_stop != null ? Number(r.ref_stop) : 'null'})">📈K线</button>${_rtBtn(r.code6)}</div></td>`
            + `</tr>`;
        }).join('')
        + `</tbody></table></div>`
      : '<div class="empty">当前轨道或筛选条件下暂无匹配标的</div>';
  } else {
    $('boshiList').className = 'card-grid-2';
    $('boshiList').innerHTML = dSlice.map(r => {
      const isBTrack = r.trade_track === 'B_STINE' || r.trade_track === 'DUAL_AB';
      const isDualAB = !!r.is_dual_ab_resonance || r.trade_track === 'DUAL_AB';
      const eng = r.engine || '';
      const isRes = !!(r.is_dual_resonance || eng.includes('双引擎') || isDualAB);
      const bCls = isDualAB ? 'b-purple'
        : (isBTrack ? 'b-green' : (isRes ? 'b-purple' : (eng.includes('陶') ? 'b-up' : (eng.includes('观察') ? 'b-warn' : 'b-brand'))));
      const sec3r = !!(r.ind_three_red || r.sector_three_red);
      const secR50 = r.ind_rps50 != null ? r.ind_rps50 : r.sector_rps50;
      const tangTag = _tangBadge(r);
      const rtBtn = _rtBtn(r.code6);
      const lq = STATE.liveQuotes && STATE.liveQuotes[r.code6];
      const dispClose = lq ? lq.price : r.close;
      const dispPct = lq ? lq.pct : r.pct_chg;
      const ddVal = r.dd120_pct != null ? r.dd120_pct : r.max_dd120_pct;
      const ddTxt = ddVal != null ? `${ddVal}%` : '—';
      const isWatchOnly = (track === 'all' || track === 'track_a') && (STATE.dualBucket === 'tao_blue_diamond' || eng.includes('观察'));
      const iron = _calcIronSharesLive(dispClose, r.ref_stop, r.stop_dist_pct, r.code6);

      let midBarHtml = '';
      if (isBTrack) {
        const stineMetrics = [
          r.pe_seasonal != null ? `季调PE <b>${r.pe_seasonal}x</b>` : '',
          r.sq_dedt_yoy != null ? `单季扣非 <b class="${pCls(r.sq_dedt_yoy)}">${r.sq_dedt_yoy >= 0 ? '+' : ''}${r.sq_dedt_yoy}%</b>` : (r.is_turnaround ? '<b class="up">单季扭亏</b>' : ''),
          r.wma10 != null ? `10周线 ¥${r.wma10} (${r.ext_wma10_pct >= 0 ? '+' : ''}${r.ext_wma10_pct}%)` : ''
        ].filter(Boolean).join(' · ');
        midBarHtml = `<div class="pivot-bar is-golden"><span>💎 ${stineMetrics || '斯泰恩周线潜伏结构'}</span></div>`;
      } else if (r.pivot_price != null) {
        const pClsBar = r.buy_zone_code === 'GOLDEN' ? 'is-golden' : (r.buy_zone_code === 'NO_CHASE' ? 'is-nochase' : '');
        midBarHtml = `<div class="pivot-bar ${pClsBar}">`
          + `<span>🎯 突破中枢 <b class="mono">¥${r.pivot_price}</b> · <b>${esc(r.buy_zone_label || '')}</b></span>`
          + `</div>`;
      }

      const ironTxt = iron.shares > 0
        ? `${iron.shares}股 (${iron.weightPct}%·险¥${iron.riskYuan})`
        : `<span class="up">0股(${esc(iron.rejectReason || '超风控')})</span>`;

      return `<div class="scard scard-clean ${isBTrack ? 'stine-card' : ''} ${isDualAB ? 'is-dual-ab' : ''} ${isRes ? 'resonance' : ''}"><div class="scard-body">`
        + `<div class="sc-row1">`
        + `<div class="sc-left">`
        + `<span class="sc-name clickable-title" onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','${_jsArg(r.ts_code || '')}',${r.ref_stop != null ? Number(r.ref_stop) : 'null'})">${esc(r.name)}</span><span class="sc-code">${r.code6}</span>`
        + `<span class="badge ${bCls}">${esc(r.signal_label || eng)}</span>${tangTag}${_f5dBadge(r)}${_apgarBadge(r)}`
        + `<div class="sub" style="font-size:0.84375rem;margin-top:4px;">${esc(r.industry || '—')}${sec3r ? ' · <b class="up">行业三线红</b>' : (secR50 != null ? ` · 行业R50:${Math.round(secR50)}` : '')} · 成交 ${r.amount_yi ?? '—'}亿</div>`
        + `</div>`
        + `<div class="sc-right"><div class="sc-amt ${pCls(dispPct)}">¥${dispClose ?? '—'}${lq ? '⚡' : ''}</div><div class="sc-pct ${pCls(dispPct)}">${fPct(dispPct)}</div></div>`
        + `</div>`
        + midBarHtml
        + `<div class="rps-bars">${_mkRpsBox('RPS50', r.rps50)}${_mkRpsBox('RPS120', r.rps120)}${_mkRpsBox('RPS250', r.rps250)}</div>`
        + `<div class="zt-kv" style="margin-bottom:6px;">`
        + (isWatchOnly
          ? `<div><span>定位性质</span><b class="warn" style="color:var(--warn);">仅观察池</b></div>`
            + `<div><span>120日回撤</span><b>${ddTxt}</b></div>`
            + `<div><span>偏离 MA20</span><b>${r.ext_ma20_pct != null ? (r.ext_ma20_pct > 0 ? '+' : '') + r.ext_ma20_pct + '%' : '—'}</b></div>`
          : `<div><span>结构止损位</span><b class="down">¥${r.ref_stop ?? '—'} (-${r.stop_dist_pct ?? '—'}%)</b></div>`
            + `<div><span>铁三角(${Math.round(iron.prof.riskPct * 1000) / 10}%)</span><b class="mono">${ironTxt}</b></div>`
            + `<div><span>${isBTrack ? '10周 / 30周线' : '偏MA20 / 回撤'}</span><b>${isBTrack ? `¥${r.wma10 ?? '—'} / ¥${r.wma30 ?? '—'}` : `${r.ext_ma20_pct != null ? (r.ext_ma20_pct > 0 ? '+' : '') + r.ext_ma20_pct + '%' : '—'} / ${ddTxt}`}</b></div>`)
        + `</div>`
        + `<div class="sc-row2"><span>${esc(r.exit_hint || '点击标题查看K线/CPA财报穿透')}</span><span style="display:inline-flex;align-items:center;gap:5px;">${rtBtn}${qLinks(r.code6, r.std_code, r.name, r.ref_stop)}</span></div>`
        + `</div></div>`;
    }).join('') || '<div class="empty">当前轨道或筛选条件下暂无匹配标的（可切换上方 A/B 轨道或放宽排雷过滤）</div>';
  }
  if ($('dualMore')) {
    $('dualMore').innerHTML = list.length > dSlice.length
      ? `<button class="more-btn" onclick="STATE.dualShowAll=true;renderBoshi()">展开查看全部 ${list.length} 只信号（剩余 ${list.length - dSlice.length} 只）▾</button>`
      : '';
  }

  // 渲染近 10 日蓄势重现榜（统一清爽对比榜）
  const accumCard = $('accumReappearCard'), accumList = $('accumList');
  const accumRows = dual.accum_reappear_top || [];
  if (accumCard && accumList) {
    if (accumRows.length) {
      accumCard.classList.remove('hidden');
      if ($('accumMeta')) $('accumMeta').textContent = `Top ${Math.min(12, accumRows.length)} / 共 ${accumRows.length} 只`;
      accumList.className = 'clean-tbl-host';
      accumList.innerHTML = `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>#</th><th>名称 / 代码</th><th>所属行业</th><th>10日触发 / 15日振幅</th><th>现价 / 当日</th><th>RPS 50/120</th><th>结构止损</th><th>铁三角仓位</th><th>操作</th></tr></thead><tbody>`
        + accumRows.slice(0, 12).map((a, idx) => {
          const aIron = _calcIronSharesLive(a.close, a.ref_stop, a.stop_dist_pct, a.code6);
          return `<tr onclick="openChartDrawer('${_jsArg(a.code6)}','${_jsArg(a.name)}','',${a.ref_stop != null ? Number(a.ref_stop) : 'null'})">`
            + `<td class="mono sub">${idx + 1}</td>`
            + `<td><b class="tbl-nm">${esc(a.name)}</b> <span class="mono sub">${a.code6}</span>${_tangBadge(a)}</td>`
            + `<td class="sub">${esc(a.industry || '—')}${a.ind_three_red ? ' <span class="badge b-up">三线红</span>' : ''}</td>`
            + `<td class="mono"><b>${a.trigger_count_10d}次</b> / ${a.tight15_pct}%</td>`
            + `<td class="mono"><b>¥${a.close ?? '—'}</b> <span class="${pCls(a.pct_chg)}">(${fPct(a.pct_chg)})</span></td>`
            + `<td class="mono"><b>${Math.round(a.rps50 || 0)}</b> / ${Math.round(a.rps120 || 0)}</td>`
            + `<td class="mono down">¥${a.ref_stop ?? '—'}</td>`
            + `<td class="mono">${aIron.shares}股 (${aIron.weightPct}%)</td>`
            + `<td onclick="event.stopPropagation()"><div class="tbl-acts"><button class="chart-btn" onclick="openChartDrawer('${_jsArg(a.code6)}','${_jsArg(a.name)}','',${a.ref_stop != null ? Number(a.ref_stop) : 'null'})">📈K线</button>${_rtBtn(a.code6)}</div></td>`
            + `</tr>`;
        }).join('')
        + `</tbody></table></div>`;
    } else {
      accumCard.classList.add('hidden');
    }
  }

  // 渲染进攻端双权威实证表（任务 ⑤ 2024-2026 纯样本外五维过滤 + 任务 ③ 4年消融）
  const v2bt = dual.v2_backtests || {};
  const oos = v2bt.tao_forensic_oos || {};
  const abl = v2bt.boshi_ablation_4y || {};
  const bt = dual.backtest_summary || {};
  const btCard = $('btSummaryCard');
  if (btCard && ((oos.strategies && oos.strategies.length) || (abl.strategies && abl.strategies.length) || (bt.strategies && bt.strategies.length))) {
    btCard.classList.remove('hidden');
    if ($('btOosTableWrap')) {
      if (oos.strategies && oos.strategies.length) {
        const oRows = oos.strategies.map((s, idx) =>
          `<tr><td><b>${esc(s.label)}</b></td>`
          + `<td class="mono ${pCls(s.total_ret_pct)}"><b>${fPct(s.total_ret_pct)}</b></td>`
          + `<td class="mono ${pCls(s.cagr_pct)}">${fPct(s.cagr_pct)}</td>`
          + `<td class="mono down">${s.max_dd_pct != null ? Number(s.max_dd_pct).toFixed(1) + '%' : '—'}</td>`
          + `<td class="mono ${s.sharpe >= 1 ? 'up' : ''}"><b>${s.sharpe ?? '—'}</b></td>`
          + `<td class="mono">${s.payoff_ratio != null ? Number(s.payoff_ratio).toFixed(2) : '—'}</td></tr>`
        ).join('') + (oos.benchmarks || []).map(b =>
          `<tr class="bench-row"><td>📊 基准·${esc(b.name)}</td><td class="mono ${pCls(b.total_ret_pct)}">${fPct(b.total_ret_pct)}</td><td class="mono">${fPct(b.cagr_pct)}</td><td class="mono down">${b.max_dd_pct}%</td><td class="sub">—</td><td class="sub">—</td></tr>`
        ).join('');
        $('btOosTableWrap').innerHTML = `<table class="bt-tbl"><thead><tr><th>2024–2026 纯样本外五维硬过滤 (T+1实盘约束)</th><th>总收益</th><th>年化</th><th>最大回撤</th><th>夏普</th><th>盈亏比</th></tr></thead><tbody>${oRows}</tbody></table>`;
      } else {
        $('btOosTableWrap').innerHTML = '';
      }
    }
    const aList = (abl.strategies && abl.strategies.length) ? abl.strategies : (bt.strategies || []);
    const aRows = aList.map(s =>
      `<tr><td><b>${esc(s.label)}</b></td>`
      + `<td class="mono ${pCls(s.total_ret_pct)}"><b>${fPct(s.total_ret_pct)}</b></td>`
      + `<td class="mono ${pCls(s.cagr_pct)}">${fPct(s.cagr_pct)}</td>`
      + `<td class="mono down">${s.max_dd_pct != null ? Number(s.max_dd_pct).toFixed(1) + '%' : '—'}</td>`
      + `<td class="mono">${s.sharpe != null ? s.sharpe : (s.win_rate_pct != null ? Number(s.win_rate_pct).toFixed(1) + '%' : '—')}</td>`
      + `<td class="mono">${s.payoff_ratio != null ? Number(s.payoff_ratio).toFixed(2) : '—'}</td></tr>`
    ).join('');
    $('btTableWrap').innerHTML = `<table class="bt-tbl"><thead><tr><th>2023–2026 四年消融实证 (真实摩擦成本)</th><th>总收益</th><th>年化</th><th>最大回撤</th><th>夏普</th><th>盈亏比</th></tr></thead><tbody>${aRows}</tbody></table>`;
    if ($('btAblationNote')) $('btAblationNote').textContent = abl.note || '';
  } else if (btCard) {
    btCard.classList.add('hidden');
  }

  const boshiAmtCur = (STATE.marketLiveAmtYi != null && !STATE.isArchiveView) ? Math.round(STATE.marketLiveAmtYi) : (reg.market_amount_yi != null ? Math.round(reg.market_amount_yi) : '—');
  const boshiEstTxt = (STATE.marketEstAmtYi != null && !STATE.isArchiveView) ? ` · 预估${Math.round(STATE.marketEstAmtYi)}亿` : '';
  const boshiRatio = (STATE.marketLiveRatio != null && !STATE.isArchiveView) ? STATE.marketLiveRatio : (reg.market_amount_ratio ?? '—');
  $('boshiAmtMeta').textContent = `两市 ${boshiAmtCur}亿${boshiEstTxt} (量比 ${boshiRatio}x)`;
  $('boshiIdxList').innerHTML = (reg.indices || []).map(x => {
    const sc = x.state === '右侧多头' ? 's-bull' : (x.state === '左侧空头' ? 's-bear' : 's-neu');
    const c6 = String(x.ts_code || '').split('.')[0];
    return `<div class="mini-row clickable-title" onclick="openChartDrawer('${_jsArg(c6)}','${_jsArg(x.name || '')}','${_jsArg(x.ts_code || '')}',null)"><span><b>${esc(x.name)}</b> <span class="sub mono">${x.close ?? '—'}</span></span>`
      + `<span><b class="mono ${pCls(x.pct_chg)}" style="margin-right:8px;">${fPct(x.pct_chg)}</b><span class="s ${sc}">${esc(x.state || '—')}</span></span></div>`;
  }).join('');

  renderTianjieDefensive();
}

/* ================= 渲染防守端：天阶高股息 × 唐朝财报排雷核心底仓 Top 16 ================= */
function renderTianjieDefensive() {
  const tj = STATE.data && STATE.data.tianjie_defensive;
  const s4El = $('defS4Card'), kpiEl = $('defAuditKpis'), listEl = $('defTop16List');
  if (!tj || !tj.ok) {
    if (listEl) listEl.innerHTML = '<div class="empty">暂无天阶高股息防守池数据</div>';
    return;
  }
  const s4 = tj.s4_allocation || {};
  const ps = tj.portfolio_stats || {};
  const ac = tj.audit_counts || {};
  const ap = tj.audit_pct || {};

  if (s4El) {
    const eq = Number(s4.target_equity_pct || 45), bd = Number(s4.target_bond_pct || 55);
    s4El.innerHTML = `<div class="s4-strip">`
      + `<div class="card-hd" style="margin-bottom:4px;"><div class="card-title">⚖️ S4 天阶 × 估值水位 动态股债再平衡指令</div><span class="badge ${s4.in_peak_cooldown ? 'b-warn' : 'b-green'}">${s4.in_peak_cooldown ? '❄️ 高位回落冻结保护期' : '🟢 低估建仓期'}</span></div>`
      + `<div style="font-size:0.8125rem;">沪深300 PE <b class="mono">${s4.csi300_pe}x</b>（10年 <b class="mono">${s4.pe_quantile_10y_pct}%</b> 分位）→ 建议配置 <b>权益底仓 ${eq}%</b> + <b>国债/短债 ${bd}%</b>（历史十年 9/10 年正收益，最大回撤仅 <b>-19.8%</b>）</div>`
      + `<div class="s4-alloc-bar"><div class="s4-eq" style="width:${eq}%"></div><div class="s4-bd" style="width:${bd}%"></div></div>`
      + `<div class="sub" style="font-size:0.78125rem;">📌 ${esc(s4.unlock_hint || '')} · 组合操作：非银个股涨 +30% 止盈轮换更高息净白股，银行股息 ≥5% 豁免长持。</div>`
      + `</div>`;
  }

  if (kpiEl) {
    kpiEl.innerHTML = [
      { cls: 'k-up', lbl: '🔴 唐朝红牌否决', val: `<span class="up">${ac.RED ?? '—'}</span>`, sub: `占全市场 ${ap.RED ?? '—'}% (5583股)` },
      { cls: 'k-down', lbl: '🟢 绿灯净白池', val: `<span class="down">${ac.GREEN ?? '—'}</span>`, sub: `占 ${ap.GREEN ?? '—'}% · 天阶合格 ${tj.qualified_count ?? 32}只` },
      { cls: 'k-brand', lbl: '🛡️ 终选 Top 16 估值', val: `<span style="color:var(--brand);">${ps.weighted_pe ?? '—'}x</span>`, sub: `加权扣非ROE ${ps.weighted_roe_pct ?? '—'}% · ${ps.industries ?? 10}行业` },
      { cls: 'k-purple', lbl: '💰 预期股息率', val: `<span class="up">${ps.weighted_exp_div_pct ?? '—'}%</span>`, sub: `含注销回购回报 >6.35%` }
    ].map(k => `<div class="kpi ${k.cls}" style="cursor:default;"><div class="kpi-lbl">${k.lbl}</div><div class="kpi-val">${k.val}</div><div class="kpi-sub">${k.sub}</div></div>`).join('');
  }

  if ($('defPortfolioMeta')) {
    $('defPortfolioMeta').textContent = `扫描日 ${fDate(tj.scan_date)} · 暴雷提前1-3年召回率 ${tj.thunder_recall}`;
  }

  let rows = (tj.top16 || []).slice();
  if (STATE.defTier !== 'all') rows = rows.filter(r => r.tier === STATE.defTier);
  const kw = (STATE.defKw || '').toLowerCase();
  if (kw) {
    rows = rows.filter(r =>
      String(r.code6 || '').includes(kw)
      || String(r.name || '').toLowerCase().includes(kw)
      || String(r.industry || '').toLowerCase().includes(kw)
      || String(r.thesis || '').toLowerCase().includes(kw)
    );
  }

  if (listEl) {
    if (STATE.listViewMode === 'table') {
      listEl.className = 'clean-tbl-host';
      listEl.innerHTML = rows.length
        ? `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>档位</th><th>名称 / 代码</th><th>行业</th><th>预期股息</th><th>真·净回报</th><th>PE / PB</th><th>扣非ROE</th><th>建议权重</th><th>操作</th></tr></thead><tbody>`
          + rows.map(r => {
            const lq = STATE.liveQuotes && STATE.liveQuotes[r.code6];
            const syCell = r.true_sy_pct != null
              ? `<span class="mono ${r.true_sy_pct >= 4.0 ? 'up' : (r.true_sy_pct < 2.0 ? 'down' : '')}"><b>${Number(r.true_sy_pct).toFixed(2)}%</b></span>${r.is_cannibal ? ' 🦁' : (r.dilution_pct >= 2.0 || (r.delta_org_3y_pct || 0) >= 10 ? ' ⚠️' : '')}`
              : '—';
            return `<tr onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','${_jsArg(r.ts_code || '')}',null)">`
              + `<td><span class="badge ${r.tier === 'A' ? 'b-purple' : 'b-brand'}" style="margin-left:0;">${esc(r.tier_rank)}</span></td>`
              + `<td><b class="tbl-nm">${esc(r.name)}</b> <span class="mono sub">${r.code6}</span>${lq ? ` <span class="mono ${pCls(lq.pct)}">¥${Number(lq.price).toFixed(2)}</span>` : ''}</td>`
              + `<td class="sub">${esc(r.industry)}</td>`
              + `<td class="mono up"><b>${Number(r.exp_div_pct || 0).toFixed(2)}%</b></td>`
              + `<td>${syCell}</td>`
              + `<td class="mono">${r.pe_ttm}x / ${r.pb}x</td>`
              + `<td class="mono">${r.core_roe_pct}%</td>`
              + `<td class="mono"><b>${r.weight_pct}%</b></td>`
              + `<td onclick="event.stopPropagation()"><div class="tbl-acts"><button class="chart-btn" onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','${_jsArg(r.ts_code || '')}',null)">📈K线</button>${_rtBtn(r.code6)}</div></td>`
              + `</tr>`;
          }).join('')
          + `</tbody></table></div>`
        : '<div class="empty">无匹配的防守底仓标的</div>';
    } else {
      listEl.className = 'card-grid-2';
      listEl.innerHTML = rows.map(r => {
        const tCls = r.tier === 'A' ? 'b-purple' : 'b-brand';
        const lq = STATE.liveQuotes && STATE.liveQuotes[r.code6];
        const livePxSpan = lq
          ? `<span class="mono">现价 <b class="${pCls(lq.pct)}">¥${Number(lq.price).toFixed(2)} (${fPct(lq.pct)})</b> · </span>`
          : '';
        const syBadge = (typeof formatTop16TrueSyBadge === 'function') ? formatTop16TrueSyBadge(r) : '';
        return `<div class="scard scard-clean ${r.tier === 'A' ? 'resonance' : ''}"><div class="scard-body">`
          + `<div class="sc-row1">`
          + `<div class="sc-left">`
          + `<span class="badge ${tCls}" style="margin-left:0;margin-right:4px;">${esc(r.tier_rank)}</span>`
          + `<span class="sc-name clickable-title" onclick="openChartDrawer('${_jsArg(r.code6)}','${_jsArg(r.name)}','${_jsArg(r.ts_code || '')}',null)">${esc(r.name)}</span><span class="sc-code">${r.code6}</span>`
          + `<span class="badge b-green">🟢唐朝净白</span>${syBadge}`
          + `<div class="sub" style="font-size:0.84375rem;margin-top:4px;">${esc(r.industry)} · ${esc(r.grade)} · 建议权重 <b class="mono">${r.weight_pct}%</b></div>`
          + `</div>`
          + `<div class="sc-right"><div class="sc-amt up">${Number(r.exp_div_pct || 0).toFixed(2)}%</div><div class="sc-pct sub">预期股息</div></div>`
          + `</div>`
          + `<div class="zt-kv" style="margin:8px 0 6px;">`
          + `<div><span>PE / PB</span><b class="mono">${r.pe_ttm}x / ${r.pb}x</b></div>`
          + `<div><span>扣非 ROE</span><b class="mono">${r.core_roe_pct}%</b></div>`
          + `<div><span>真·净回报</span><b class="mono ${r.true_sy_pct != null && r.true_sy_pct < 2.0 ? 'down' : 'up'}">${r.true_sy_pct != null ? r.true_sy_pct + '%' : (r.static_dv_pct + '%')}</b></div>`
          + `</div>`
          + `<div class="sub" style="font-size:0.84375rem;line-height:1.5;margin-bottom:6px;">💎 ${esc(r.thesis)}</div>`
          + `<div class="sc-row2"><span class="sub">${livePxSpan}非银 +30% 止盈轮换 · 银行 ≥5% 豁免</span><span style="display:inline-flex;align-items:center;gap:5px;">${_rtBtn(r.code6)}${qLinks(r.code6, '', r.name)}</span></div>`
          + `</div></div>`;
      }).join('') || '<div class="empty">无匹配的防守底仓标的</div>';
    }
  }

  if (typeof renderTrueShareholderYieldCard === 'function') {
    renderTrueShareholderYieldCard(tj);
  }

  const trapsCard = $('defTrapsCard'), trapsList = $('defTrapsList');
  if (trapsCard && trapsList && tj.excluded_traps && tj.excluded_traps.length) {
    trapsCard.classList.remove('hidden');
    trapsList.className = 'clean-tbl-host';
    trapsList.innerHTML = `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>剔除警示标的 / 代码</th><th>表面高息诱饵</th><th>定性穿透排雷否决原因</th><th>操作</th></tr></thead><tbody>`
      + tj.excluded_traps.map(t => `<tr class="row-danger" onclick="openChartDrawer('${_jsArg(t.code6)}','${_jsArg(t.name)}','',null)">`
        + `<td><b class="tbl-nm">⛔ ${esc(t.name)}</b> <span class="mono sub">${esc(t.code6)}</span></td>`
        + `<td class="mono up">${esc(t.bait)}</td>`
        + `<td class="wrap-cell">${esc(t.reason)}</td>`
        + `<td onclick="event.stopPropagation()"><button class="chart-btn" onclick="openChartDrawer('${_jsArg(t.code6)}','${_jsArg(t.name)}','',null)">📈K线</button></td>`
        + `</tr>`).join('')
      + `</tbody></table></div>`;
  }

  const bt10Card = $('defBt10yCard'), bt10Wrap = $('defBt10yWrap');
  if (bt10Card && bt10Wrap && tj.backtest_10y && tj.backtest_10y.length) {
    bt10Card.classList.remove('hidden');
    const bRows = tj.backtest_10y.map(s =>
      `<tr class="${s.is_bench ? 'bench-row' : ''}"><td><b>${esc(s.label)}</b></td>`
      + `<td class="mono ${pCls(s.total_ret_pct)}"><b>${fPct(s.total_ret_pct)}</b></td>`
      + `<td class="mono ${pCls(s.cagr_pct)}">${fPct(s.cagr_pct)}</td>`
      + `<td class="mono down">${Number(s.max_dd_pct || 0).toFixed(1)}%</td>`
      + `<td class="mono">${s.sharpe ?? '—'}</td>`
      + `<td class="mono">${esc(s.pos_years || '—')}</td>`
      + `<td class="mono">${s.delisted_hits > 0 ? `<span class="up">${s.delisted_hits}次</span>` : '0次'}</td></tr>`
    ).join('');
    bt10Wrap.innerHTML = `<table class="bt-tbl"><thead><tr><th>2017–2026 十年防守赛马 (含退市股/分红税)</th><th>总收益</th><th>年化</th><th>最大回撤</th><th>夏普</th><th>正收益年</th><th>退市雷</th></tr></thead><tbody>${bRows}</tbody></table>`;
  }
}

/* ================= 轻量零依赖 Markdown 渲染器（A股红涨绿跌自动高亮：覆盖裸文本、加粗与反引号数值） ================= */
function _colorizePlainFinanceText(seg) {
  let t = seg;
  // 带符号百分比（红涨绿跌；兼容中文前导词如 浮盈+11.25%、浮亏-11.70%、深套-20.74%）
  t = t.replace(/(^|[\s(（:：|/>，,、\u4e00-\u9fa5])(\+\d+(?:\.\d+)?%\+?)/g, '$1<span class="up mono"><b>$2</b></span>');
  t = t.replace(/(^|[\s(（:：|/>，,、\u4e00-\u9fa5])(-\d+(?:\.\d+)?%\+?)/g, '$1<span class="down mono"><b>$2</b></span>');
  // 带符号金额/盈亏/点数（仅匹配带金融单位，避免误伤日期 12-21 或代码如 智翔金泰-U）
  t = t.replace(/(^|[\s(（:：|/>，,、\u4e00-\u9fa5])(\+(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:\s*(?:元|万元|亿|亿元|万|点|bp)))/g, '$1<span class="up mono"><b>$2</b></span>');
  t = t.replace(/(^|[\s(（:：|/>，,、\u4e00-\u9fa5])(-(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:\s*(?:元|万元|亿|亿元|万|点|bp)))/g, '$1<span class="down mono"><b>$2</b></span>');
  return t;
}

function renderInlineMd(raw) {
  let s = esc(raw);
  const signedNumRe = /^([+-])(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:\s*(?:%\+?|元|万元|亿|亿元|万|点|bp))?$/;
  const code6Re = /^(?:00|30|60|68|51|56|58|15|16|43|83|87|92)\d{4}$/;
  const codeWithNameRe = /^((?:00|30|60|68|51|56|58|15|16|43|83|87|92)\d{4})\s+([\u4e00-\u9fa5A-Za-z0-9\-]+)$/;
  const nameWithCodeRe = /^([\u4e00-\u9fa5A-Za-z0-9\-]+)\s*[（(]((?:00|30|60|68|51|56|58|15|16|43|83|87|92)\d{4})[)）]$/;

  s = s.replace(/`([^`]+)`/g, (_, inner) => {
    const t = inner.trim();
    const m = t.match(signedNumRe);
    if (m) {
      return `<span class="md-signed ${m[1] === '+' ? 'up' : 'down'}">${inner}</span>`;
    }
    if (code6Re.test(t)) {
      const nm = (STATE.staticStockMeta[t] && STATE.staticStockMeta[t].name) || '';
      return `<code class="code-chart-link" title="点击查看分时与60日K线" onclick="event.stopPropagation();openChartDrawer('${t}','${_jsArg(nm)}','',null)">${inner} 📈</code>`;
    }
    const mCN = t.match(codeWithNameRe);
    if (mCN) {
      return `<code class="code-chart-link" title="点击查看分时与60日K线" onclick="event.stopPropagation();openChartDrawer('${mCN[1]}','${_jsArg(mCN[2])}','',null)">${inner} 📈</code>`;
    }
    const mNC = t.match(nameWithCodeRe);
    if (mNC) {
      return `<code class="code-chart-link" title="点击查看分时与60日K线" onclick="event.stopPropagation();openChartDrawer('${mNC[2]}','${_jsArg(mNC[1])}','',null)">${inner} 📈</code>`;
    }
    const mappedCode = STATE.nameToCode && STATE.nameToCode[t.replace(/\s+/g, '')];
    if (mappedCode) {
      return `<code class="code-chart-link" title="点击查看 ${esc(t)} (${mappedCode}) 分时与60日K线" onclick="event.stopPropagation();openChartDrawer('${mappedCode}','${_jsArg(t)}','',null)">${inner} 📈</code>`;
    }
    // 普通日期、时间段、指数点位与报价：用无灰底框的清晰等宽数字排版，彻底消除满屏灰框碎块噪音
    return `<span class="md-num">${inner}</span>`;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1 ↗</a>');
  // 仅对 <code> / <span> / <a> 之外的纯文本执行红涨绿跌着色，防止重复包裹
  return s.split(/(<code[^>]*>[\s\S]*?<\/code>|<span[^>]*>[\s\S]*?<\/span>|<a[^>]*>[\s\S]*?<\/a>)/g)
    .map((part, idx) => (idx % 2 === 1 ? part : _colorizePlainFinanceText(part)))
    .join('');
}

function _stripFrontmatter(md) {
  const s = String(md || '').replace(/^\ufeff/, '').replace(/\r\n/g, '\n');
  if (!/^---\n/.test(s)) return s;
  const lines = s.split('\n');
  const maxScan = Math.min(lines.length, 46);
  let closeIdx = -1;
  for (let i = 1; i < maxScan; i++) {
    if (lines[i].trim() === '---') { closeIdx = i; break; }
  }
  if (closeIdx < 2) return s;
  let hasKv = false;
  for (let i = 1; i < closeIdx; i++) {
    const t = lines[i].trim();
    if (!t) continue;
    if (/^(##|\||>)/.test(t)) return s;
    if (/^[A-Za-z0-9_\-\u4e00-\u9fff]+\s*:/.test(t)) hasKv = true;
    else if (!/^(?:[-*]\s+\S|#)/.test(t) && !/^\s+\S/.test(lines[i])) return s;
  }
  return hasKv ? lines.slice(closeIdx + 1).join('\n').replace(/^\n+/, '') : s;
}

function _splitLeadAndDetail(itemRaw) {
  const txt = String(itemRaw || '').trim();
  // 匹配 "🔥 **核心标题**：详细正文" 或 "**核心标题**：详细正文"
  const m = txt.match(/^((?:[^\s*]{1,3}\s*)?\*\*[^*]{3,66}\*\*(?:[^：:\n]{0,18}))[：:]\s*([\s\S]+)$/);
  if (!m) return null;
  const head = m[1].trim();
  const rest = m[2].trim();
  const plainRest = rest.replace(/[*`]/g, '');
  if (plainRest.length < 48) return null;
  // 提取首句结论作为极简模式预览
  const firstClauseMatch = rest.match(/^([^。；！？\n]{8,86}[。；！？]?)/);
  const shortSummary = firstClauseMatch ? firstClauseMatch[1].trim() : rest.slice(0, 72) + '…';
  const moreBody = firstClauseMatch ? rest.slice(firstClauseMatch[0].length).replace(/^[；;，,\s—\-]+/, '').trim() : rest;
  return { head, rest, shortSummary, moreBody };
}

function toggleBriefCheckItem(chkKey, el) {
  if (!STATE.briefCheckMap) STATE.briefCheckMap = {};
  const next = !STATE.briefCheckMap[chkKey];
  if (next) STATE.briefCheckMap[chkKey] = 1;
  else delete STATE.briefCheckMap[chkKey];
  safeSet('radar_brief_checks_v1', JSON.stringify(STATE.briefCheckMap));
  const row = el && el.closest ? el.closest('.md-chk-item') : null;
  if (row) row.classList.toggle('is-done', next);
}

function _renderStructuredListItem(rawItem, idx, opts) {
  const mode = (opts && opts.mode) || 'full';
  const isActionSec = !!(opts && opts.isActionSec);
  const checkPrefix = rawItem.match(/^\[([ xX])\]\s+([\s\S]+)$/);
  if (checkPrefix || isActionSec) {
    const cleanBody = checkPrefix ? checkPrefix[2] : rawItem;
    const seed = `${(opts && opts.slotKey) || 'b'}:${(opts && opts.secIdx) || 0}:${idx}:${cleanBody.replace(/[*`\s]/g, '').slice(0, 18)}`;
    const checked = !!(STATE.briefCheckMap && STATE.briefCheckMap[seed]) || (checkPrefix && checkPrefix[1].toLowerCase() === 'x');
    const sp = _splitLeadAndDetail(cleanBody);
    const inner = (mode === 'summary' && sp && sp.moreBody.length > 26)
      ? `<div class="md-tk-head">${renderInlineMd(sp.head)}：<span>${renderInlineMd(sp.shortSummary)}</span></div>`
        + `<details class="md-tk-more" onclick="event.stopPropagation()"><summary>展开执行细则</summary><div class="md-tk-body">${renderInlineMd(sp.moreBody)}</div></details>`
      : (sp
        ? `<div class="md-tk-head">${renderInlineMd(sp.head)}</div><div class="md-tk-prose">${renderInlineMd(sp.rest)}</div>`
        : `<div>${renderInlineMd(cleanBody)}</div>`);
    return `<div class="md-chk-item ${checked ? 'is-done' : ''}">`
      + `<input type="checkbox" ${checked ? 'checked' : ''} onchange="toggleBriefCheckItem('${_jsArg(seed)}', this)" />`
      + `<div class="md-chk-content">${inner}</div>`
      + `</div>`;
  }

  if (mode === 'full') {
    return `<li>${renderInlineMd(rawItem)}</li>`;
  }

  const sp = _splitLeadAndDetail(rawItem);
  if (!sp) {
    return `<div class="md-takeaway-item"><div class="md-tk-prose">${renderInlineMd(rawItem)}</div></div>`;
  }
  if (mode === 'summary' && sp.moreBody.length > 28) {
    return `<div class="md-takeaway-item">`
      + `<div class="md-tk-head">${renderInlineMd(sp.head)}</div>`
      + `<div class="md-tk-lead">${renderInlineMd(sp.shortSummary)}</div>`
      + `<details class="md-tk-more"><summary>展开数据与逻辑依据</summary><div class="md-tk-body">${renderInlineMd(sp.moreBody)}</div></details>`
      + `</div>`;
  }
  return `<div class="md-takeaway-item">`
    + `<div class="md-tk-head">${renderInlineMd(sp.head)}</div>`
    + `<div class="md-tk-prose">${renderInlineMd(sp.rest)}</div>`
    + `</div>`;
}

function renderMarkdown(md, opts) {
  const mode = (opts && opts.mode) || 'full';
  const cleanedMd = _stripFrontmatter(md);
  const lines = cleanedMd.split('\n');
  let html = '';
  let i = 0;
  let activeSubIsAction = !!(opts && opts.isActionSec);

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) { i++; continue; }
    if (/^---+$/.test(trimmed)) { html += '<hr />'; i++; continue; }

    // 代码块（自动换行，严禁产生横向滚动条）
    if (trimmed.startsWith('```')) {
      i++;
      const codeLines = [];
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(esc(lines[i]));
        i++;
      }
      if (i < lines.length) i++;
      html += `<pre class="md-pre"><code>${codeLines.join('\n')}</code></pre>`;
      continue;
    }

    // 标题
    const hm = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hm) {
      const lvl = hm[1].length;
      if (lvl >= 2) activeSubIsAction = /作战.*清单|行动.*清单|执行.*清单|今日操作清单/.test(hm[2]) || !!(opts && opts.isActionSec);
      html += `<h${lvl}>${renderInlineMd(hm[2])}</h${lvl}>`;
      i++; continue;
    }

    // 引用块（智能识别多行结构化导语与编号要点，告别大段挤压灰块）
    if (trimmed.startsWith('>')) {
      const rawQLines = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        const qTxt = lines[i].trim().replace(/^>\s?/, '').trim();
        if (qTxt) rawQLines.push(qTxt);
        i++;
      }
      if (!rawQLines.length) continue;
      const hasNumbered = rawQLines.some(l => /^\d+\.\s+/.test(l) || /^[-*•]\s+/.test(l));
      if (mode !== 'full' && hasNumbered) {
        const hdrLines = [];
        const listItems = [];
        rawQLines.forEach(l => {
          if (/^\d+\.\s+/.test(l)) listItems.push(l.replace(/^\d+\.\s+/, ''));
          else if (/^[-*•]\s+/.test(l)) listItems.push(l.replace(/^[-*•]\s+/, ''));
          else if (!listItems.length) hdrLines.push(l);
          else listItems[listItems.length - 1] += ' ' + l;
        });
        const isDangerAlert = /红灯|警报|预警|禁追|风险/.test(hdrLines.join(''));
        html += `<div class="md-callout-card ${isDangerAlert ? 'is-alert' : ''}">`
          + (hdrLines.length ? `<div class="md-callout-hd">${hdrLines.map(renderInlineMd).join(' ')}</div>` : '')
          + `<div class="md-takeaway-list">${listItems.map((it, idx) => _renderStructuredListItem(it, idx, { ...opts, mode, isActionSec: false })).join('')}</div>`
          + `</div>`;
      } else {
        html += `<blockquote>${rawQLines.map(renderInlineMd).join('<br/>')}</blockquote>`;
      }
      continue;
    }

    // 表格（智能三分法：① ≥7列宽表→单列指标卡；② 3-6列长叙事对照表(如隔夜海外➔国内ETF映射)→双栏图文映射卡；③ 紧凑数字表→清爽大字表格）
    if (trimmed.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
      const parseRow = r => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
      const headers = parseRow(trimmed);
      const plainHeaders = headers.map(h => h.replace(/`/g, '').replace(/\*\*/g, '').trim());
      i += 2;
      const bodyRows = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        bodyRows.push(parseRow(lines[i]));
        i++;
      }
      const colCnt = headers.length;
      const maxRowChars = bodyRows.reduce((mx, r) => Math.max(mx, r.join('').replace(/[*`]/g, '').length), 0);
      const maxCellChars = bodyRows.reduce((mx, r) => Math.max(mx, ...r.map(c => String(c || '').replace(/[*`]/g, '').length)), 0);
      const isHeavyWide = colCnt >= 7 || (colCnt >= 6 && maxRowChars >= 140);
      const isNarrativeMap = mode !== 'full' && !isHeavyWide && colCnt >= 3 && colCnt <= 6 && (maxCellChars >= 42 || maxRowChars >= 105);

      if (isHeavyWide) {
        const lastHdr = plainHeaders[colCnt - 1] || '';
        const hoistLast = colCnt >= 5 && /灯色|状态|结论|评级|信号/.test(lastHdr);
        const endCol = hoistLast ? colCnt - 1 : colCnt;
        const cardsHtml = bodyRows.map(r => {
          const titleCell = r[0] || '';
          const statusCell = hoistLast ? (r[colCnt - 1] || '') : '';
          const cells = [];
          for (let ci = 1; ci < endCol; ci++) {
            const valRaw = r[ci] != null ? r[ci] : '';
            if (!valRaw || valRaw === '—' || valRaw === '-') continue;
            const lbl = plainHeaders[ci] || `项${ci}`;
            const plainLen = valRaw.replace(/[*`]/g, '').length;
            const isFull = plainLen >= 34 || (ci === endCol - 1 && plainLen >= 24);
            cells.push(
              `<div class="md-rcard-cell ${isFull ? 'is-full' : ''}">`
              + `<span class="md-rcard-lbl">${esc(lbl)}</span>`
              + `<div class="md-rcard-val">${renderInlineMd(valRaw)}</div>`
              + `</div>`
            );
          }
          return `<div class="md-rcard">`
            + `<div class="md-rcard-hd"><span>${renderInlineMd(titleCell)}</span>${statusCell ? `<span class="md-rcard-st">${renderInlineMd(statusCell)}</span>` : ''}</div>`
            + `<div class="md-rcard-grid">${cells.join('')}</div>`
            + `</div>`;
        }).join('');
        html += `<div class="md-row-cards">${cardsHtml}</div>`;
      } else if (isNarrativeMap) {
        // 3–6列长叙事对照表 → 双栏视觉映射卡片（左：标的/报价/驱动 ➔ 右：A股/ETF映射结论与操作）
        const mapCards = bodyRows.map(r => {
          const titleRaw = r[0] || '';
          const targetRaw = r[colCnt - 1] || '';
          const midParts = [];
          for (let ci = 1; ci < colCnt - 1; ci++) {
            const v = r[ci] || '';
            if (!v || v === '—' || v === '-') continue;
            midParts.push(`<div class="md-map-kv"><span class="md-map-klbl">${esc(plainHeaders[ci] || '')}</span><span>${renderInlineMd(v)}</span></div>`);
          }
          const toneCls = /禁追|减半|止损|清仓|红灯|临停|破位/.test(targetRaw)
            ? 'tone-warn'
            : (/压舱石|低吸|底背离|入选|绿灯|多头/.test(targetRaw) ? 'tone-good' : '');
          return `<div class="md-map-card ${toneCls}">`
            + `<div class="md-map-src">`
            + `<div class="md-map-title">${renderInlineMd(titleRaw)}</div>`
            + midParts.join('')
            + `</div>`
            + `<div class="md-map-arrow" aria-hidden="true">➔</div>`
            + `<div class="md-map-dst">`
            + `<div class="md-map-dlbl">${esc(plainHeaders[colCnt - 1] || '实战映射与策略')}</div>`
            + `<div class="md-map-dbody">${renderInlineMd(targetRaw)}</div>`
            + `</div>`
            + `</div>`;
        }).join('');
        html += `<div class="md-map-list">${mapCards}</div>`;
      } else {
        const isMid = colCnt >= 4 || (colCnt === 3 && maxRowChars >= 80);
        html += `<div class="md-tbl-wrap ${isMid ? 'is-mid-cols' : ''}"><table class="${isMid ? 'md-tbl-mid' : ''}"><thead><tr>${headers.map(h => `<th>${renderInlineMd(h)}</th>`).join('')}</tr></thead>`
          + `<tbody>${bodyRows.map(r => `<tr>${r.map((c, ci) => {
            const plainLen = String(c || '').replace(/[*`]/g, '').length;
            return `<td data-th="${esc(plainHeaders[ci] || '')}" class="${plainLen >= 36 ? 'is-long-cell' : ''}">${renderInlineMd(c)}</td>`;
          }).join('')}</tr>`).join('')}</tbody></table></div>`;
      }
      continue;
    }

    // 无序列表
    if (/^[-*•]\s+/.test(trimmed)) {
      const rawItems = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        rawItems.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      const useCards = (mode !== 'full' && (activeSubIsAction || rawItems.some(x => x.replace(/[*`]/g, '').length >= 58)));
      if (useCards) {
        html += `<div class="md-takeaway-list">${rawItems.map((it, idx) => _renderStructuredListItem(it, idx, { ...opts, mode, isActionSec: activeSubIsAction })).join('')}</div>`;
      } else {
        html += `<ul>${rawItems.map(it => `<li>${renderInlineMd(it)}</li>`).join('')}</ul>`;
      }
      continue;
    }

    // 有序列表
    if (/^\d+\.\s+/.test(trimmed)) {
      const rawItems = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        rawItems.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      const useCards = (mode !== 'full' && (activeSubIsAction || rawItems.some(x => x.replace(/[*`]/g, '').length >= 58)));
      if (useCards) {
        html += `<div class="md-takeaway-list is-numbered">${rawItems.map((it, idx) => _renderStructuredListItem(it, idx, { ...opts, mode, isActionSec: activeSubIsAction })).join('')}</div>`;
      } else {
        html += `<ol>${rawItems.map(it => `<li>${renderInlineMd(it)}</li>`).join('')}</ol>`;
      }
      continue;
    }

    html += `<p>${renderInlineMd(trimmed)}</p>`;
    i++;
  }
  return html || '<div class="empty">暂无正文内容</div>';
}

const DEFAULT_SCHEDULE = [
  { slot: 'morning', time: '07:00', days: '周一至周五（交易日）', icon: '🌅', label: '盘前全景复盘与排雷早报', short: '早报复盘' },
  { slot: 'wechat', time: '09:00', days: '每日', icon: '📚', label: '公众号入库 + AI 精读', short: '公众号' },
  { slot: 'sentinel', time: '14:40', days: '周一至周五（交易日）', icon: '🔔', label: '尾盘决策哨兵', short: '尾盘哨兵' }
];

const LEGACY_SCHEDULE_META = {
  afterclose: { slot: 'afterclose', time: '17:30', days: '历史归档', icon: '📊', label: 'A股盘后复盘（旧归档）', short: '盘后(旧)' },
  night: { slot: 'night', time: '23:50', days: '历史归档', icon: '🌙', label: '晚间全景复盘（旧归档）', short: '晚报(旧)' }
};

function getEffectiveBriefSchedule(b) {
  if (!STATE.isArchiveView) {
    if (STATE.briefSlot === 'afterclose' || STATE.briefSlot === 'night') {
      STATE.briefSlot = 'all';
    }
    return DEFAULT_SCHEDULE;
  }
  const sched = DEFAULT_SCHEDULE.slice();
  const slots = (b && b.slots) || {};
  const slotMeta = (b && b.slot_meta) || {};
  ['afterclose', 'night'].forEach(k => {
    if ((slots[k] || slotMeta[k]) && LEGACY_SCHEDULE_META[k]) {
      sched.push(LEGACY_SCHEDULE_META[k]);
    }
  });
  if (STATE.briefSlot !== 'all' && !sched.some(s => s.slot === STATE.briefSlot)) {
    STATE.briefSlot = 'all';
  }
  return sched;
}

function renderAutoHub() {
  const b = STATE.briefs || {};
  const sched = getEffectiveBriefSchedule(b);
  const slots = b.slots || {};
  const slotMeta = b.slot_meta || {};
  const isLocked = !!(b.encrypted && STATE.briefLocked);
  const readyCount = sched.filter(s => slots[s.slot] || slotMeta[s.slot]).length;
  $('autoHubMeta').textContent = isLocked
    ? `${readyCount}/${sched.length} 已加密就绪 · 点选解锁 ›`
    : `${readyCount}/${sched.length} 已就绪 · 点选阅读 ›`;

  if ($('autoHubGrid')) {
    $('autoHubGrid').style.gridTemplateColumns = 'repeat(' + Math.max(1, sched.length) + ', minmax(0, 1fr))';
    $('autoHubGrid').innerHTML = sched.map(s => {
      const entry = slots[s.slot];
      const meta = slotMeta[s.slot];
      const dotCls = entry ? ('dot-' + (entry.color || 'blue')) : (meta ? ('dot-' + (meta.color || 'blue')) : 'dot-grey');
      return `<div class="auto-slot" style="padding:7px 5px;text-align:center;align-items:center;" onclick="openBriefSlot('${s.slot}')" title="${esc(s.time + ' ' + s.label)}">`
        + `<div style="display:flex;align-items:center;gap:4px;font-size:0.75rem;color:var(--sub);font-family:var(--mono);"><span>${s.time}</span><span class="sdot ${dotCls}"></span></div>`
        + `<div class="auto-slot-name" style="font-size:0.78125rem;margin-top:2px;">${esc(s.short)}</div>`
        + `</div>`;
    }).join('');
  }
  renderOverviewRightDeck();
}

function splitMarkdownSections(md) {
  const cleanedMd = _stripFrontmatter(md);
  const lines = cleanedMd.split('\n');
  const preambleLines = [];
  const sections = [];
  let cur = null;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const t = raw.trim();
    const m2 = t.match(/^##\s+(.+)$/);
    if (m2) {
      if (cur) sections.push(cur);
      const title = m2[1].trim();
      const shortTitle = title
        .replace(/^[一二三四五六七八九十]+[、.]\s*/, '')
        .replace(/（[^）]{6,}）/g, '')
        .trim();
      cur = {
        title,
        shortTitle: shortTitle.length > 22 ? shortTitle.slice(0, 22) + '…' : shortTitle,
        isHoldingAudit: /持仓排雷|红黄绿灯总览/.test(title),
        isPriority: /行动|清单|结论|定级|锚点|买点|总览/.test(title) && !/持仓排雷|红黄绿灯总览/.test(title),
        lines: []
      };
      continue;
    }
    if (cur) {
      cur.lines.push(raw);
    } else {
      // 精简模式下忽略与卡片标题重复的一级 # 标题及纯分隔线
      if (/^#\s+/.test(t) || /^---+$/.test(t)) continue;
      preambleLines.push(raw);
    }
  }
  if (cur) sections.push(cur);
  sections.forEach(s => {
    while (s.lines.length && (!s.lines[s.lines.length - 1].trim() || /^---+$/.test(s.lines[s.lines.length - 1].trim()))) {
      s.lines.pop();
    }
    s.body = s.lines.join('\n').trim();
  });
  // 若早报有“行动/清单”优先展开它，否则展开第一个重点章
  let defaultOpenIdx = sections.findIndex(s => !s.isHoldingAudit && /行动|清单/.test(s.title));
  if (defaultOpenIdx < 0) defaultOpenIdx = sections.findIndex(s => s.isPriority);
  if (defaultOpenIdx < 0) defaultOpenIdx = sections.findIndex(s => !s.isHoldingAudit);
  return {
    preamble: preambleLines.join('\n').trim(),
    sections,
    defaultOpenIdx
  };
}

function _buildBriefVisualDigestHtml(slotKey, entry) {
  const md = String((entry && entry.markdown) || '');
  if (!md || slotKey === 'wechat') return '';
  const tiles = [];

  // Tile 1: 持仓红黄绿灯分布条 (早报) 或 章节密度
  const ext = extractHoldingAuditSection(md);
  const auditParsed = ext ? parseHoldingAuditBlock(ext.bodyMd) : null;
  if (auditParsed && auditParsed.rows.length) {
    const total = auditParsed.rows.length;
    const gN = auditParsed.rows.filter(r => r.sev === 'green').length;
    const oN = auditParsed.rows.filter(r => r.sev === 'orange').length;
    const rN = auditParsed.rows.filter(r => r.sev === 'red').length;
    tiles.push(`<div class="bd-tile">`
      + `<div class="bd-tile-hd"><span>🚦 持仓排雷红绿灯</span><span class="mono">🟢${gN} · 🟠${oN} · 🔴${rN}</span></div>`
      + `<div class="bd-light-bar">`
      + (gN ? `<div style="width:${(gN / total * 100).toFixed(1)}%;background:#10b981;"></div>` : '')
      + (oN ? `<div style="width:${(oN / total * 100).toFixed(1)}%;background:var(--warn);"></div>` : '')
      + (rN ? `<div style="width:${(rN / total * 100).toFixed(1)}%;background:var(--up);"></div>` : '')
      + `</div>`
      + `<div class="sub" style="font-size:0.75rem;">共体检 ${total} 只实盘持仓 · 红灯优先减撤</div>`
      + `</div>`);
  }

  // Tile 2: 群聊/盘面情绪水位提取
  const sentM = md.match(/情绪水位[^0-9\n]{0,18}`?(\d{1,3})\s*(?:\/\s*100|分)`?/);
  if (sentM) {
    const sv = Math.max(0, Math.min(100, Number(sentM[1])));
    const sCol = sv <= 30 ? '#10b981' : (sv >= 70 ? 'var(--up)' : 'var(--brand)');
    tiles.push(`<div class="bd-tile">`
      + `<div class="bd-tile-hd"><span>🌡️ 六群情绪温度计</span><b class="mono" style="color:${sCol};">${sv} / 100</b></div>`
      + `<div class="bd-light-bar"><div style="width:${sv}%;background:${sCol};border-radius:999px;"></div></div>`
      + `<div class="sub" style="font-size:0.75rem;">${sv <= 30 ? '偏冷谨慎区（忌盲目左侧接刀）' : (sv >= 70 ? '高热拥挤区（警惕一致看多反指）' : '中性分歧区（重个股结构锚点）')}</div>`
      + `</div>`);
  }

  // Tile 3: 核心行动铁律提取
  const ruleM = md.match(/(?:唯一铁律是|核心铁律[：:]|排雷总评\*\*[：:])\s*\*\*“?([^”*\n]{6,46})”?\*\*/);
  if (ruleM) {
    tiles.push(`<div class="bd-tile" style="border-left:3px solid var(--up);">`
      + `<div class="bd-tile-hd"><span>🎯 今日第一铁律</span><span class="badge b-up" style="margin:0;">最高优先级</span></div>`
      + `<div style="font-size:0.8125rem;font-weight:800;line-height:1.4;color:var(--text);">“${esc(ruleM[1])}”</div>`
      + `</div>`);
  }

  return tiles.length ? `<div class="brief-digest-grid">${tiles.join('')}</div>` : '';
}

function _renderBriefPreambleHtml(preambleMd, slotKey, mode) {
  if (!preambleMd) return '';
  // 修复此前仅提取首行 `> 🔴 持仓与系统最高级别红灯置顶警报：` 导致下方编号警报全丢的 Bug！
  return renderMarkdown(preambleMd, { mode, slotKey, secIdx: 'pre' });
}

function renderBriefBodyByMode(slotKey, md, mode) {
  if (mode === 'full') {
    return renderMarkdown(md, { mode: 'full', slotKey });
  }
  const parsed = splitMarkdownSections(md);
  if (!parsed.sections.length) {
    return renderMarkdown(md, { mode, slotKey });
  }
  let html = '';
  if (parsed.preamble) {
    html += _renderBriefPreambleHtml(parsed.preamble, slotKey, mode);
  }
  const forceAllOpen = mode === 'structured' || !!(STATE.briefExpandAllSec && STATE.briefExpandAllSec[slotKey]);
  parsed.sections.forEach((sec, idx) => {
    if (sec.isHoldingAudit) return;
    const isActionSec = /作战.*清单|行动.*清单|执行.*清单|今日操作/.test(sec.title);
    const defaultOpen = forceAllOpen || idx === parsed.defaultOpenIdx || isActionSec || idx === 0 || (parsed.sections.length <= 3);
    const fId = `bsec-${slotKey}-${idx}`;
    const openState = forceAllOpen
      ? 'open'
      : ((STATE.openFolds && Object.prototype.hasOwnProperty.call(STATE.openFolds, fId))
        ? (STATE.openFolds[fId] ? 'open' : '')
        : (defaultOpen ? 'open' : ''));
    html += `<details class="md-acc" id="bacc-${esc(slotKey)}-${idx}" data-fold-id="${esc(fId)}" ${openState}>`
      + `<summary>${renderInlineMd(sec.title)}</summary>`
      + `<div class="md-acc-body">${renderMarkdown(sec.body, { mode, slotKey, secIdx: idx, isActionSec })}</div>`
      + `</details>`;
  });
  return html;
}

function renderCompactBriefBody(slotKey, md) {
  return renderBriefBodyByMode(slotKey, md, STATE.briefReadMode || 'summary');
}

function setBriefReadMode(mode) {
  const valid = ['summary', 'structured', 'full'];
  STATE.briefReadMode = valid.includes(mode) ? mode : 'summary';
  STATE.briefCompact = STATE.briefReadMode !== 'full';
  if (typeof BRIEF_MODE_KEY !== 'undefined') safeSet(BRIEF_MODE_KEY, STATE.briefReadMode);
  if ($('briefModeSeg')) {
    $('briefModeSeg').querySelectorAll('[data-bmode]').forEach(b => {
      b.classList.toggle('active', b.dataset.bmode === STATE.briefReadMode);
    });
  }
  renderBriefs();
}

function setBriefCompact(isCompact) {
  setBriefReadMode(isCompact ? 'summary' : 'full');
}

function toggleBriefAllSections(slotKey) {
  if (!STATE.briefExpandAllSec) STATE.briefExpandAllSec = {};
  const next = !STATE.briefExpandAllSec[slotKey];
  STATE.briefExpandAllSec[slotKey] = next;
  if (STATE.openFolds) {
    Object.keys(STATE.openFolds).forEach(k => {
      if (k.startsWith(`bsec-${slotKey}-`)) delete STATE.openFolds[k];
    });
  }
  renderBriefs();
}

function toggleBriefCard(slotKey, cardEl) {
  const willOpen = !cardEl.classList.contains('open');
  cardEl.classList.toggle('open', willOpen);
  STATE.briefOpenMap[slotKey] = willOpen;
  const tog = cardEl.querySelector('.brief-toggle');
  if (tog) tog.textContent = willOpen ? '收起 ▴' : '展开 ▾';
}

function openBriefSection(slotKey, secIdx) {
  const card = $('bcard-' + slotKey);
  if (card && !card.classList.contains('open')) {
    toggleBriefCard(slotKey, card);
  }
  const acc = $('bacc-' + slotKey + '-' + secIdx);
  if (acc) {
    acc.open = true;
    if (STATE.openFolds) STATE.openFolds[`bsec-${slotKey}-${secIdx}`] = true;
    document.querySelectorAll('.toc-sec-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.tocTarget === `${slotKey}-${secIdx}`);
    });
    try { acc.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (_) {}
  } else {
    const cardEl = $('bcard-' + slotKey);
    if (cardEl) {
      try { cardEl.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (_) {}
    }
  }
}

function _pickDefaultBriefSlot(slots, sched) {
  if (slots.morning && !slots.sentinel) return 'morning';
  if (slots.sentinel) {
    try {
      const hr = new Date().getHours();
      if (hr >= 14) return 'sentinel';
    } catch (_) {}
  }
  if (slots.morning) return 'morning';
  if (slots.wechat) return 'wechat';
  const firstReady = sched.find(s => slots[s.slot]);
  return firstReady ? firstReady.slot : 'morning';
}

function renderBriefs() {
  if (typeof MC_STATE !== 'undefined' && MC_STATE.workspace === 'corpus' && typeof renderMasterCorpusStage === 'function') {
    renderMasterCorpusStage();
  }
  const b = STATE.briefs || {};
  const sched = getEffectiveBriefSchedule(b);
  const slots = b.slots || {};
  const slotMeta = b.slot_meta || {};
  const isLocked = !!(b.encrypted && STATE.briefLocked);
  const readyCount = sched.filter(s => slots[s.slot] || slotMeta[s.slot]).length;
  const mode = ['summary', 'structured', 'full'].includes(STATE.briefReadMode) ? STATE.briefReadMode : 'summary';

  // 默认单篇聚焦（不再一进简报页把早报+公众号+尾盘三篇万字长文全部堆在一屏里）
  if (!STATE.briefSlot || (STATE.briefSlot !== 'all' && !sched.some(s => s.slot === STATE.briefSlot))) {
    STATE.briefSlot = _pickDefaultBriefSlot(slots, sched);
  }

  if ($('briefChips')) {
    const chipBtns = [
      ...sched.map(s => {
        const hasReady = !!(slots[s.slot] || slotMeta[s.slot]);
        return `<button class="chip ${STATE.briefSlot === s.slot ? 'active' : ''}" data-bslot="${esc(s.slot)}">${s.icon} ${esc(s.short)}${hasReady ? '' : ' · 待更'}</button>`;
      }),
      `<button class="chip ${STATE.briefSlot === 'all' ? 'active' : ''}" data-bslot="all">📅 全部合辑</button>`
    ];
    $('briefChips').innerHTML = chipBtns.join('');
  }

  const lockBtnHtml = (b.encrypted && !isLocked)
    ? `<button class="lock-mini-btn" onclick="lockBriefsNow()">🔒 锁定</button>`
    : '';
  if ($('briefsMeta')) {
    $('briefsMeta').textContent = b.updated_at ? `已就绪 ${readyCount}/${sched.length} · ${b.updated_at.slice(5, 16)}` : `${readyCount}/${sched.length}`;
  }
  if ($('briefLockBtnSlot')) $('briefLockBtnSlot').innerHTML = lockBtnHtml;
  if ($('briefModeSeg')) {
    $('briefModeSeg').querySelectorAll('[data-bmode]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.bmode === mode);
    });
  }

  const tocEl = $('briefTocSidebar');
  if (isLocked) {
    if (tocEl) { tocEl.innerHTML = ''; tocEl.classList.add('hidden'); }
    $('briefList').innerHTML = _buildLockCardHtml(
      'brief',
      '每日简报已启用 AES-256-GCM 隐私保护',
      '本页包含个人实盘持仓排雷、飞书六群过滤与账户复盘，数据在公网以纯密文存储。<br/>输入一次个人访问口令，即可同时解锁「实盘与纪律」与「每日简报」。'
    );
    return;
  }

  const targets = STATE.briefSlot === 'all' ? sched : sched.filter(s => s.slot === STATE.briefSlot);
  const pendingSlots = [];
  const cards = [];
  const sidebarBlocks = [];

  targets.forEach(s => {
    const entry = slots[s.slot];
    if (!entry) {
      if (STATE.briefSlot === 'all') {
        pendingSlots.push(s);
        return;
      }
      cards.push(`<div class="brief-card c-grey open">`
        + `<div class="brief-hd" style="cursor:default;">`
        + `<div><div class="brief-title">${s.icon} ${esc(s.time)} ${esc(s.label)}</div>`
        + `<div class="brief-meta"><span>📅 ${esc(s.days)}</span></div></div>`
        + `<span class="badge b-neu">待自动触发</span>`
        + `</div>`
        + `<div class="empty" style="padding:18px 10px;">该时段简报尚未触发生成，可先点击上方已就绪时段阅读。</div>`
        + `</div>`);
      return;
    }

    const explicitOpen = STATE.briefOpenMap[s.slot];
    const shouldOpen = explicitOpen != null ? !!explicitOpen : true;
    const col = entry.color || 'blue';
    const bCls = col === 'red' ? 'b-up' : col === 'orange' ? 'b-warn' : col === 'indigo' || col === 'purple' ? 'b-purple' : 'b-brand';
    const docBtn = entry.doc_url
      ? `<a class="doc-btn" href="${esc(entry.doc_url)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">📄 云文档 ↗</a>`
      : '';

    const parsed = splitMarkdownSections(entry.markdown || '');
    const tocItems = parsed.sections.map((sec, idx) => ({ sec, idx })).filter(x => !x.sec.isHoldingAudit);
    if (tocItems.length) {
      sidebarBlocks.push({ slot: s.slot, icon: s.icon, short: s.short, items: tocItems });
    }
    const mobileTocChips = tocItems.length > 1
      ? `<div class="brief-toc mobile-only-toc" onclick="event.stopPropagation()">` + tocItems.map(({ sec, idx }) =>
          `<button class="brief-toc-chip" onclick="openBriefSection('${esc(s.slot)}',${idx})">${esc(sec.shortTitle)}</button>`
        ).join('') + `</div>`
      : '';

    const visualDigestHtml = _buildBriefVisualDigestHtml(s.slot, entry);
    const bodyHtml = renderBriefBodyByMode(s.slot, entry.markdown || '', mode);
    const allExp = !!(STATE.briefExpandAllSec && STATE.briefExpandAllSec[s.slot]);
    const expBtn = (mode === 'summary' && tocItems.length > 1)
      ? `<button class="mini-action-btn" onclick="event.stopPropagation();toggleBriefAllSections('${esc(s.slot)}')">${allExp ? '收起次要章节' : '展开全部章节'}</button>`
      : '';

    cards.push(`<article class="brief-card reader-article c-${esc(col)} ${shouldOpen ? 'open' : ''}" id="bcard-${esc(s.slot)}">`
      + `<div class="brief-hd" onclick="toggleBriefCard('${esc(s.slot)}',this.parentElement)">`
      + `<div style="min-width:0;">`
      + `<div class="brief-title">${esc(entry.title || (s.icon + ' ' + s.label))}</div>`
      + `<div class="brief-meta">`
      + `<span class="badge ${bCls}" style="margin-left:0;">${esc(entry.status_text || '已更新')}</span>`
      + `<span>🗓️ ${fDate(entry.date)}</span>`
      + `<span>🕒 ${esc((entry.updated_at || '').slice(11, 16) || s.time)}</span>`
      + (tocItems.length ? `<span>· ${tocItems.length}大章节</span>` : '')
      + `</div></div>`
      + `<div class="brief-actions">${expBtn}${docBtn}<span class="brief-toggle">${shouldOpen ? '收起 ▴' : '展开 ▾'}</span></div>`
      + `</div>`
      + (entry.summary ? `<div class="brief-sum">${renderInlineMd(entry.summary)}</div>` : '')
      + visualDigestHtml
      + mobileTocChips
      + `<div class="brief-body"><div class="md-view">${bodyHtml}</div></div>`
      + `</article>`);
  });

  if (pendingSlots.length) {
    cards.push(`<div class="brief-pending-strip"><span>⏳ 今日待自动触发：</span>`
      + pendingSlots.map(s => `<span class="pill" style="padding:2px 8px;font-size:0.78125rem;">${s.icon} ${esc(s.time)} ${esc(s.short)}</span>`).join('')
      + `</div>`);
  }

  // 桌面端左侧吸顶章节目录导航 (Sticky TOC)
  if (tocEl) {
    if (sidebarBlocks.length) {
      tocEl.classList.remove('hidden');
      const modeHint = mode === 'summary' ? '⚡ 极简结论（点击展开依据）' : (mode === 'structured' ? '📖 章节精读（全章卡片化）' : '📄 原始全文');
      tocEl.innerHTML = `<div class="toc-card">`
        + `<div class="toc-hd"><span>📑 章节导航</span><span class="mono sub" style="font-size:0.75rem;">${STATE.readerPx || READER_PX_DEFAULT}px</span></div>`
        + `<div class="toc-mode-tag">${modeHint}</div>`
        + sidebarBlocks.map(blk =>
          (sidebarBlocks.length > 1 ? `<div class="toc-group-lbl">${blk.icon} ${esc(blk.short)}</div>` : '')
          + `<div class="toc-links">`
          + blk.items.map(({ sec, idx }, i) =>
            `<button class="toc-sec-btn ${i === 0 ? 'active' : ''}" data-toc-target="${esc(blk.slot)}-${idx}" type="button" onclick="openBriefSection('${esc(blk.slot)}',${idx})">`
            + `<span class="toc-num">${i + 1}</span><span class="toc-txt">${esc(sec.shortTitle)}</span>`
            + `</button>`
          ).join('')
          + `</div>`
        ).join('')
        + `<div class="toc-ft-jump"><button class="mini-action-btn" style="width:100%;justify-content:center;" type="button" onclick="switchTab('portfolio');switchPortSub('watch')">🚦 查看早报持仓排雷表 ›</button></div>`
        + `</div>`;
    } else {
      tocEl.innerHTML = '';
      tocEl.classList.add('hidden');
    }
  }

  $('briefList').innerHTML = cards.join('') || '<div class="empty">暂无简报数据</div>';
}

function renderLiveTargets(opts) {
  const isSilent = !!(opts && opts.silent);
  if (STATE.data && $('hdrSub')) {
    const d = STATE.data;
    const hdrLiveTag = STATE.liveUpdatedAt && !STATE.isArchiveView
      ? ` · ⚡实时 ${STATE.liveUpdatedAt}`
      : (STATE.isArchiveView ? ' · 历史归档' : '');
    $('hdrSub').textContent = `${fDate(STATE.liveTradeDate && !STATE.isArchiveView ? STATE.liveTradeDate : (d.trend_date || d.view_date))} · 双账户投研指挥台${hdrLiveTag}`;
  }
  if (typeof renderLiveAlertBar === 'function') renderLiveAlertBar();

  // 盘中 15 秒后台静默轮询：仅局部刷新当前可见工作区，隐藏工作区标记 dirtyTabs 延后至切页时渲染，彻底杜绝阅读抖动与闪烁！
  if (isSilent) {
    if (!STATE.dirtyTabs) STATE.dirtyTabs = {};
    ['overview', 'portfolio', 'picks', 'amount'].forEach(t => {
      if (t !== STATE.tab) STATE.dirtyTabs[t] = true;
    });
    if (STATE.tab === 'briefs') return;
    if (STATE.tab === 'overview' && STATE.data) {
      renderOverview();
    } else if (STATE.tab === 'portfolio') {
      renderPortfolioTab();
      if (STATE.portSub === 'ring2027' && typeof renderRing2027 === 'function') renderRing2027();
    } else if (STATE.tab === 'picks' && STATE.data) {
      if (STATE.picksSub === 'etf') renderSectorEtfRadar();
      else renderBoshi();
    } else if (STATE.tab === 'amount' && STATE.data) {
      if (STATE.fundSub === 'nt') renderNationalTeam();
      else if (STATE.fundSub === 'zsetf') renderZsetf();
      else if (STATE.fundSub === 'topamt') renderAmount();
      else if (STATE.fundSub === 'smart') renderSmartMoney();
      else if (STATE.fundSub === 'supply') renderSupplyCycle();
      else if (STATE.fundSub === 'rot') renderEtfRotation();
    }
    return;
  }

  STATE.dirtyTabs = {};
  if (STATE.data) {
    renderOverview();
    renderSectorEtfRadar();
    renderBoshi();
    renderAmount();
    renderNationalTeam();
    renderZsetf();
    renderSmartMoney();
    renderSupplyCycle();
    renderEtfRotation();
    if (typeof renderRing2027 === 'function') renderRing2027();
  }
  renderPortfolioTab();
}

function renderAll() {
  if (STATE.data) {
    renderOverview();
    if (typeof renderOverviewSentimentBar === 'function') renderOverviewSentimentBar();
    if (typeof renderRing2027 === 'function') renderRing2027();
    renderSectorEtfRadar();
    renderBoshi();
    renderAmount();
    renderNationalTeam();
    renderZsetf();
    renderSmartMoney();
    renderSupplyCycle();
    renderEtfRotation();
  }
  renderAutoHub();
  renderPortfolioTab();
  if (typeof renderRing2027 === 'function') renderRing2027();
  if (typeof renderCorpusCalibBox === 'function') renderCorpusCalibBox();
  renderBriefs();
  if (!isPrivateLocked() && typeof onPrivateVaultUnlocked === 'function') onPrivateVaultUnlocked();
  if (typeof evaluateLiveAlerts === 'function') evaluateLiveAlerts();
}

/* ================= Tab 4 子页：🧭 杠杆温度计 × 期指基差 × 大小单流向 × 回购回血 × 期权PCR ================= */
function setSmBuybackTab(tab) {
  STATE.smBuybackTab = tab === 'plan' ? 'plan' : 'exec';
  renderSmartMoney();
}

function renderSmartMoney() {
  const sm = STATE.data && STATE.data.smart_money;
  const thermEl = $('smThermBox');
  if (!thermEl) return;
  if (!sm || !sm.ok) {
    thermEl.className = 'guidance';
    thermEl.innerHTML = '<b>🧭 二级市场快变量资金雷达（杠杆 × 期指 × 大小单 × 回购）</b><div class="sub">当前快照暂无快变量资金数据，请运行最新数据导出。</div>';
    ['smKpis', 'smMarginCard', 'smFuturesCard', 'smParallelCard', 'smBuybackCard', 'smPcrCard'].forEach(id => {
      if ($(id)) $(id).innerHTML = '';
    });
    return;
  }

  const mg = sm.margin || {};
  const fb = sm.futures_basis || {};
  const ofw = sm.orderflow || {};
  const rep = sm.repurchase || {};
  const pcr = sm.options_pcr || {};

  // 顶部综合定调横幅
  const toneCls = mg.temp_level === 'HOT' ? 'hot' : (mg.temp_level === 'ICE' || mg.temp_level === 'COOL' ? 'cold' : 'warm');
  thermEl.className = 'guidance ' + toneCls;
  const futItems = fb.items || [];
  const icObj = futItems.find(x => x.fut_code === 'IC') || futItems[0];
  const imObj = futItems.find(x => x.fut_code === 'IM') || futItems[futItems.length - 1];
  thermEl.innerHTML = `<b>🧭 二级市场快变量温度计 · ${esc(mg.temp_label || '多维资金监测')}</b>`
    + `<div style="font-size:0.8125rem;line-height:1.5;">沪深融资买入占A股成交比 <b class="mono">${mg.ok ? mg.ratio_pct + '%' : '—'}</b>（5日均 <b class="mono">${mg.ok ? mg.ratio_ma5_pct + '%' : '—'}</b> · 近1年 <b>${mg.quantile_250d_pct ?? '—'}%</b> 分位 / 近3年 <b>${mg.quantile_750d_pct ?? '—'}%</b> 分位）；`
    + (icObj ? `期指主力 <b>${esc(icObj.main.contract)}</b> 基差 <b class="mono ${pCls(icObj.main.basis_pct)}">${fPct(icObj.main.basis_pct)}</b>（${esc(icObj.state_label)}）；` : '')
    + (rep.ok ? `近30日实际实施回购回血 <b class="mono up">${rep.executed_30d_yi}亿</b>（差分去重）。` : '')
    + `</div>`;

  // 顶部 4 格 KPI
  if ($('smKpis')) {
    const icTxt = imObj
      ? `${esc(imObj.main.contract)} <span class="${pCls(imObj.main.basis_pct)}">${fPct(imObj.main.basis_pct)}</span>`
      : '—';
    const icSub = imObj
      ? `当月 ${esc(imObj.front.contract)} ${fPct(imObj.front.basis_pct)} · 截至 ${fDate(fb.as_of_date).slice(5)}`
      : '暂无期指数据';
    $('smKpis').innerHTML = [
      {
        cls: mg.temp_level === 'HOT' ? 'k-up' : (mg.temp_level === 'ICE' ? 'k-down' : 'k-brand'),
        lbl: `🔥 融资买入占比 (${mg.as_of_date ? fDate(mg.as_of_date).slice(5) : '—'})`,
        val: mg.ok ? `${mg.ratio_pct}<span style="font-size:0.8125rem;">%</span>` : '—',
        sub: mg.ok ? `1Y分位 ${mg.quantile_250d_pct}% · 3Y分位 ${mg.quantile_750d_pct}%` : '数据缺失'
      },
      {
        cls: (mg.net_buy_1d_yi || 0) >= 0 ? 'k-up' : 'k-down',
        lbl: `💳 沪深北融资净买入 (${mg.as_of_date ? fDate(mg.as_of_date).slice(5) : '—'})`,
        val: mg.ok ? `<span class="${pCls(mg.net_buy_1d_yi)}">${mg.net_buy_1d_yi >= 0 ? '+' : ''}${mg.net_buy_1d_yi}</span><span style="font-size:0.8125rem;">亿</span>` : '—',
        sub: mg.ok ? `5日 ${mg.net_buy_5d_yi >= 0 ? '+' : ''}${mg.net_buy_5d_yi}亿 · 总余额 ${_fmtWanYi(mg.total_balance_yi)}` : '数据缺失'
      },
      {
        cls: 'k-purple',
        lbl: '📉 IM中证1000主力基差',
        val: `<span style="font-size:1.0625rem;">${icTxt}</span>`,
        sub: icSub
      },
      {
        cls: 'k-warn',
        lbl: `♻️ 近30日回购实施 (${rep.as_of_date ? fDate(rep.as_of_date).slice(5) : '—'})`,
        val: rep.ok ? `<span class="up">${rep.executed_30d_yi}</span><span style="font-size:0.8125rem;">亿</span>` : '—',
        sub: rep.ok ? `本月实施 ${rep.executed_cur_month_yi}亿 · 新预案 ${rep.planned_30d_yi}亿` : '数据缺失'
      }
    ].map(k => `<div class="kpi ${k.cls}" style="cursor:default;"><div class="kpi-lbl">${k.lbl}</div><div class="kpi-val">${k.val}</div><div class="kpi-sub">${k.sub}</div></div>`).join('');
  }

  // 卡片 1：近 60 交易日「融资买入占A股成交比(滚动分位带) × 每日融资净买入」SVG
  const mgEl = $('smMarginCard');
  if (mgEl) {
    const pts = (mg.ok && Array.isArray(mg.series_60d)) ? mg.series_60d : [];
    if (pts.length >= 5) {
      const n = pts.length;
      const W = 680, H = 236, padL = 44, padR = 16, topT = 24, topH = 104, botT = 148, botH = 62;
      const plotW = W - padL - padR;
      const xAt = i => padL + (n > 1 ? (i / (n - 1)) * plotW : 0);

      const rVals = pts.map(p => Number(p.r || 0));
      const p15 = Number(mg.band_p15_250d || 7.5), p85 = Number(mg.band_p85_250d || 10.5);
      const rMin = Math.max(3.5, Math.min(...rVals, p15, 7.0) - 0.6);
      const rMax = Math.max(...rVals, p85, 10.5) + 0.6;
      const yR = v => topT + ((rMax - v) / Math.max(0.5, rMax - rMin)) * topH;

      const rPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yR(p.r).toFixed(1)}`).join(' ');
      const ma5Path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yR(p.ma5).toFixed(1)}`).join(' ');
      const yP85 = yR(p85), yP15 = yR(p15);

      const nbVals = pts.map(p => Number(p.nb || 0));
      const maxNb = Math.max(30, ...nbVals.map(v => Math.abs(v))) * 1.1;
      const zeroNb = botT + botH / 2;
      const bw = Math.max(3, Math.min(9, plotW / n * 0.66));
      let nbBars = `<line x1="${padL}" y1="${zeroNb.toFixed(1)}" x2="${W - padR}" y2="${zeroNb.toFixed(1)}" stroke="var(--border-strong)" stroke-width="0.9" stroke-dasharray="3,2" />`;
      pts.forEach((p, i) => {
        const v = Number(p.nb || 0);
        const bh = Math.max(1, (Math.abs(v) / maxNb) * (botH / 2 - 2));
        const bx = xAt(i) - bw / 2;
        const by = v >= 0 ? zeroNb - bh : zeroNb;
        const col = v >= 0 ? 'var(--up)' : 'var(--down)';
        nbBars += `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="1.2" fill="${col}" opacity="0.82"><title>${fDate(p.d)} | 融资买入占比 ${p.r}% (5日均 ${p.ma5}%) | 融资净买入 ${v >= 0 ? '+' : ''}${v}亿 | 两融余额 ${_fmtWanYi(p.bal)}</title></rect>`;
      });

      const tickIdxs = Array.from(new Set([0, Math.floor(n / 3), Math.floor(2 * n / 3), n - 1]));
      const xTicks = tickIdxs.map((i, idx) =>
        `<text x="${xAt(i).toFixed(1)}" y="${H - 5}" text-anchor="${idx === 0 ? 'start' : (idx === tickIdxs.length - 1 ? 'end' : 'middle')}" font-size="9.5" fill="var(--sub)" font-family="var(--mono)">${fDate(pts[i].d).slice(5)}</text>`
      ).join('');

      mgEl.innerHTML = `<div class="card-hd" style="flex-wrap:wrap;gap:6px;">`
        + `<div class="card-title">🔥 近 60 日融资买入占A股成交比 × 每日融资净买入</div>`
        + `<span class="card-meta">截至 ${fDate(mg.as_of_date)} · 滚动分位主判定</span>`
        + `</div>`
        + `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" aria-label="近60日两融杠杆温度计">`
        + `<text x="${padL}" y="14" font-size="10.2" font-weight="700" fill="var(--brand)">━ 日占比(${mg.ratio_pct}%)</text>`
        + `<text x="${padL + 115}" y="14" font-size="10.2" font-weight="700" fill="var(--warn)">━ 5日均(${mg.ratio_ma5_pct}%)</text>`
        + `<text x="${W - padR}" y="14" text-anchor="end" font-size="9.6" fill="var(--sub)">虚线带：近250日 15%分位(${p15}%) ~ 85%分位(${p85}%)</text>`
        + `<rect x="${padL}" y="${yP85.toFixed(1)}" width="${plotW}" height="${Math.max(2, yP15 - yP85).toFixed(1)}" fill="var(--brand)" opacity="0.06" />`
        + `<line x1="${padL}" y1="${yP85.toFixed(1)}" x2="${W - padR}" y2="${yP85.toFixed(1)}" stroke="var(--up)" stroke-width="1" stroke-dasharray="4,3" opacity="0.7" />`
        + `<line x1="${padL}" y1="${yP15.toFixed(1)}" x2="${W - padR}" y2="${yP15.toFixed(1)}" stroke="var(--down)" stroke-width="1" stroke-dasharray="4,3" opacity="0.7" />`
        + `<line x1="${padL}" y1="${topT + topH}" x2="${W - padR}" y2="${topT + topH}" stroke="var(--border)" stroke-width="1" />`
        + `<text x="${padL - 4}" y="${(yP85 + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="var(--up)" font-family="var(--mono)">${p85}%</text>`
        + `<text x="${padL - 4}" y="${(yP15 + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="var(--down)" font-family="var(--mono)">${p15}%</text>`
        + `<path d="${rPath}" fill="none" stroke="var(--brand)" stroke-width="1.45" opacity="0.72" />`
        + `<path d="${ma5Path}" fill="none" stroke="var(--warn)" stroke-width="2.1" stroke-linejoin="round" />`
        + `<text x="${padL}" y="${botT - 5}" font-size="9.8" font-weight="700" fill="var(--sub)">下栏：沪深北每日融资净买入 rzmre - rzche (亿元)</text>`
        + nbBars
        + xTicks
        + `</svg>`
        + `<div class="sub" style="font-size:0.78125rem;margin-top:6px;">📌 ${esc(mg.sample_note || '')}（历史固定参考线 7.0% / 10.5%，以 250 日滚动分位为主避免跨年市场结构漂移）。</div>`;
    } else {
      mgEl.innerHTML = '<div class="empty">暂无两融历史占比序列</div>';
    }
  }

  // 卡片 2：四大股指期货 IF / IH / IC / IM 真实合约基差矩阵
  const futEl = $('smFuturesCard');
  if (futEl) {
    if (fb.ok && futItems.length) {
      const fCards = futItems.map(it => {
        const m = it.main || {}, fr = it.front || {};
        const mAnnTxt = m.ann_basis_pct != null ? `年化 ${fPct(m.ann_basis_pct)}` : '临近交割不计年化';
        const frAnnTxt = fr.ann_basis_pct != null ? `年化 ${fPct(fr.ann_basis_pct)}` : '临近交割(≤5d)';
        const chg5Txt = it.same_contract_5d_chg_pct != null
          ? `<b class="${pCls(it.same_contract_5d_chg_pct)}">${it.same_contract_5d_chg_pct >= 0 ? '+' : ''}${it.same_contract_5d_chg_pct}%</b>`
          : '—';
        const rollTag = it.rolled_today
          ? '<span class="badge b-warn">今日主力换月</span>'
          : (it.rolled_in_5d ? '<span class="badge" style="background:var(--surface);color:var(--sub);">近5日曾换月</span>' : '');
        const bBadgeCls = it.main.basis_pct >= 0 ? 'b-up' : (String(it.state_label).includes('收敛') ? 'b-green' : 'b-brand');
        return `<div class="fut-card">`
          + `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">`
          + `<div><b>${esc(it.fut_code)} · ${esc(it.spot_name)}</b> <span class="sub mono">现货 ${it.spot_close}</span>${rollTag}</div>`
          + `<span class="badge ${bBadgeCls}" style="margin:0;">${esc(it.state_label)}</span>`
          + `</div>`
          + `<div class="fut-row-kv">`
          + `<div class="fut-leg"><span>主力 <b>${esc(m.contract)}</b> (余${m.days_to_expiry ?? '—'}天·持仓${Math.round((m.oi || 0) / 1000)}k)</span>`
          + `<b class="${pCls(m.basis_pts)}">${m.basis_pts >= 0 ? '+' : ''}${m.basis_pts}点 (${fPct(m.basis_pct)})</b>`
          + `<div class="sub" style="font-size:0.75rem;">期货 ${m.close} · ${mAnnTxt}</div></div>`
          + `<div class="fut-leg"><span>${it.same_as_front ? '当月即主力' : `当月 <b>${esc(fr.contract)}</b>`} (余${fr.days_to_expiry ?? '—'}天)</span>`
          + `<b class="${pCls(fr.basis_pts)}">${fr.basis_pts >= 0 ? '+' : ''}${fr.basis_pts}点 (${fPct(fr.basis_pct)})</b>`
          + `<div class="sub" style="font-size:0.75rem;">期货 ${fr.close} · ${frAnnTxt}</div></div>`
          + `</div>`
          + `<div class="sub" style="font-size:0.78125rem;margin-top:6px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:4px;">`
          + `<span>同主力合约(${esc(m.contract)})近5日基差率变化：${chg5Txt}</span>`
          + `<span class="mono">到期日 ${fDate(m.delist_date)}</span>`
          + `</div></div>`;
      }).join('');
      futEl.innerHTML = `<div class="card-hd" style="flex-wrap:wrap;gap:6px;">`
        + `<div class="card-title">🎯 四大股指期货（IF/IH/IC/IM）真实合约升贴水矩阵</div>`
        + `<span class="card-meta">截至 ${fDate(fb.as_of_date)}</span>`
        + `</div>`
        + `<div class="fut-grid-2x2">${fCards}</div>`
        + `<div class="sub" style="font-size:0.78125rem;margin-top:7px;">📌 ${esc(fb.note || '')}</div>`;
    } else {
      futEl.innerHTML = '<div class="empty">暂无股指期货基差数据</div>';
    }
  }

  // 卡片 3：多路二级市场资金并列互验表（绝不把交叉口径强行相加）
  const parEl = $('smParallelCard');
  if (parEl) {
    const pRows = (sm.parallel_matrix || []).map(r => {
      const fmtYiCell = v => v == null ? '<span class="sub">—</span>' : `<b class="mono ${pCls(v)}">${Number(v) >= 0 ? '+' : ''}${Number(v).toFixed(1)}亿</b>`;
      return `<tr>`
        + `<td><b>${esc(r.channel)}</b><div class="sub" style="font-size:0.75rem;">${esc(r.source)} · 截至 ${r.as_of ? fDate(r.as_of).slice(5) : '—'}</div></td>`
        + `<td>${fmtYiCell(r.d1_yi)}</td>`
        + `<td>${fmtYiCell(r.d5_yi)}</td>`
        + `<td>${fmtYiCell(r.d20_yi)}</td>`
        + `</tr>`;
    }).join('');
    parEl.innerHTML = `<div class="card-hd" style="flex-wrap:wrap;gap:6px;">`
      + `<div class="card-title">⚖️ 二级市场多路资金并列互验表（亿元）</div>`
      + `<span class="card-meta">多视角交叉印证 · 不做重叠累加</span>`
      + `</div>`
      + `<div class="bt-tbl-wrap"><table class="bt-tbl"><thead><tr><th>资金观测渠道与统计口径</th><th>最新1日</th><th>近5日累计</th><th>近20日累计</th></tr></thead><tbody>${pRows}</tbody></table></div>`
      + `<div class="sub" style="font-size:0.78125rem;margin-top:6px;">📌 ${esc((ofw && ofw.note) || '大单/小单按委托成交规模划分，不可直接等同于机构/散户身份；与ETF申赎、两融存在重叠，严禁简单相加。')}</div>`;
  }

  // 卡片 4：上市公司股份回购回血（相邻累计进度差分去重）+ 一级半供给平行对照
  const repEl = $('smBuybackCard');
  if (repEl) {
    if (rep.ok) {
      const bo = sm.buyback_offset_ref || {};
      const bTab = STATE.smBuybackTab === 'plan' ? 'plan' : 'exec';
      const offsetStrip = (bo.raw_equity_supply_yi != null && bo.executed_buyback_yi != null)
        ? `<div class="s4-strip" style="margin-bottom:8px;padding:9px 11px;">`
          + `<div style="font-size:0.8125rem;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">`
          + `<span>🔄 <b>本月(${esc(String(bo.cur_month || ''))})产业资本平行对照：</b>原口径股权净供给 <b class="mono">${bo.raw_equity_supply_yi}亿</b> vs 已披露回购实施 <b class="mono up">-${bo.executed_buyback_yi}亿</b></span>`
          + `<span>回购抵扣后估算净供给：<b class="mono ${pCls(bo.adjusted_net_supply_est_yi)}">${bo.adjusted_net_supply_est_yi}亿</b></span>`
          + `</div></div>`
        : '';
      const listItems = bTab === 'plan' ? (rep.top_plans_30d || []) : (rep.top_executions_30d || []);
      const tblHtml = listItems.length
        ? `<div class="clean-tbl-wrap"><table class="clean-list-tbl"><thead><tr><th>#</th><th>公司名称 / 代码</th><th>${bTab === 'plan' ? '拟回购金额上限' : '本期实施回血额'}</th><th>${bTab === 'plan' ? '预案状态' : '累计已回购'}</th><th>公告日期</th><th>操作</th></tr></thead><tbody>`
          + listItems.map((it, idx) => `<tr onclick="openChartDrawer('${_jsArg(it.code6)}','${_jsArg(it.name)}','${_jsArg(it.ts_code)}',null)">`
            + `<td class="mono sub">${idx + 1}</td>`
            + `<td><b class="tbl-nm">${esc(it.name)}</b> <span class="mono sub">${esc(it.code6)}</span></td>`
            + (bTab === 'plan'
              ? `<td class="mono" style="color:var(--brand);"><b>拟回购 ${it.plan_yi}亿</b></td><td class="sub">新增预案</td><td class="mono sub">${fDate(it.ann_date)}</td>`
              : `<td class="mono up"><b>+${it.delta_yi}亿</b></td><td class="mono">${it.cum_yi}亿</td><td class="mono sub">${fDate(it.date)}</td>`)
            + `<td onclick="event.stopPropagation()"><button class="chart-btn" onclick="openChartDrawer('${_jsArg(it.code6)}','${_jsArg(it.name)}','${_jsArg(it.ts_code)}',null)">📈K线</button></td>`
            + `</tr>`).join('')
          + `</tbody></table></div>`
        : '<div class="empty">近30日暂无记录</div>';

      repEl.innerHTML = `<div class="card-hd" style="flex-wrap:wrap;gap:6px;">`
        + `<div class="card-title">♻️ 上市公司回购真金回血（相邻进度差分去重） <span class="card-meta">公告截至 ${fDate(rep.as_of_date)}</span></div>`
        + `<div class="brief-mode-seg">`
        + `<button class="brief-mode-btn ${bTab === 'exec' ? 'active' : ''}" onclick="setSmBuybackTab('exec')">近30日实际实施 (${rep.executed_30d_yi}亿)</button>`
        + `<button class="brief-mode-btn ${bTab === 'plan' ? 'active' : ''}" onclick="setSmBuybackTab('plan')">近30日新增预案 (${rep.planned_30d_yi}亿)</button>`
        + `</div></div>`
        + offsetStrip
        + tblHtml
        + `<div class="sub" style="font-size:0.78125rem;margin-top:7px;">📌 ${esc(rep.note || '')}</div>`;
    } else {
      repEl.innerHTML = '<div class="empty">暂无股份回购数据</div>';
    }
  }

  // 卡片 5（底部降噪收纳）：上交所宽基 ETF 期权成交量 PCR & 持仓量 PCR
  const pcrEl = $('smPcrCard');
  if (pcrEl) {
    if (pcr.ok) {
      const uCells = (pcr.underlyings || []).map(u =>
        `<div class="cycle-cell"><span>${esc(u.name)}</span><b>量 ${u.vol_pcr ?? '—'} / 仓 ${u.oi_pcr ?? '—'}</b><small>${esc(u.opt_code.replace('OP', ''))}</small></div>`
      ).join('');
      pcrEl.innerHTML = `<div class="card-hd" style="flex-wrap:wrap;gap:6px;">`
        + `<div class="card-title">🛡️ 宽基 ETF 期权认沽/认购比（PCR 极值辅助观察）</div>`
        + `<span class="card-meta">截至 ${fDate(pcr.as_of_date)} · 成交PCR ${pcr.total_vol_pcr ?? '—'} / 持仓PCR ${pcr.total_oi_pcr ?? '—'}</span>`
        + `</div>`
        + `<div class="sub" style="font-size:0.8125rem;margin-bottom:7px;"><b>${esc(pcr.hint || '')}</b> — 埃尔德群体心理反向参考：仅在急跌成交量 PCR 极端飙高(>1.15)或暴涨极低(<0.65)时具反向警示意义。</div>`
        + `<div class="cycle-kv4">${uCells}</div>`;
    } else {
      pcrEl.innerHTML = '<div class="empty">暂无上交所宽基ETF期权 PCR 数据</div>';
    }
  }
}

/* ================= 事件绑定 ================= */
document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));
$('themeBtn').addEventListener('click', () => {
  const cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', cur);
  safeSet(THEME_KEY, cur);
  $('themeBtn').textContent = cur === 'dark' ? '☀️' : '🌙';
});
if ($('autoLiveBtn')) $('autoLiveBtn').addEventListener('click', toggleAutoLive);
$('liveBtn').addEventListener('click', () => refreshAllLive({ force: true, includeNt: true, silent: false }));
$('dateSel').addEventListener('change', e => loadArchiveDate(e.target.value));

if ($('etfRadarSubTabs')) {
  $('etfRadarSubTabs').addEventListener('click', e => {
    const b = e.target.closest('[data-esub]');
    if (!b) return;
    switchEtfRadarSub(b.dataset.esub);
  });
}
if ($('etfRpsChips')) {
  $('etfRpsChips').addEventListener('click', e => {
    const b = e.target.closest('[data-ef]');
    if (!b) return;
    STATE.etfFilter = b.dataset.ef;
    $('etfRpsChips').querySelectorAll('.chip').forEach(x => x.classList.toggle('active', x === b));
    renderSectorEtfRadar();
  });
}
if ($('etfRpsSearch')) {
  $('etfRpsSearch').addEventListener('input', e => { STATE.etfKw = e.target.value.trim(); renderSectorEtfRadar(); });
}
if ($('secRpsChips')) {
  $('secRpsChips').addEventListener('click', e => {
    const b = e.target.closest('[data-sf]');
    if (!b) return;
    STATE.secFilter = b.dataset.sf;
    $('secRpsChips').querySelectorAll('.chip').forEach(x => x.classList.toggle('active', x === b));
    renderSectorEtfRadar();
  });
}
if ($('secRpsSearch')) {
  $('secRpsSearch').addEventListener('input', e => { STATE.secKw = e.target.value.trim(); renderSectorEtfRadar(); });
}
if ($('stockSubTabs')) {
  $('stockSubTabs').addEventListener('click', e => {
    const b = e.target.closest('[data-ssub]');
    if (!b) return;
    switchStockSub(b.dataset.ssub);
  });
}
if ($('dualChips')) {
  $('dualChips').addEventListener('click', e => {
    const b = e.target.closest('[data-db]');
    if (!b) return;
    STATE.dualBucket = b.dataset.db;
    renderBoshi();
  });
}
if ($('dualAuditChips')) {
  $('dualAuditChips').addEventListener('click', e => {
    const b = e.target.closest('[data-daf]');
    if (!b) return;
    STATE.dualAuditFilter = b.dataset.daf;
    $('dualAuditChips').querySelectorAll('.chip').forEach(x => x.classList.toggle('active', x === b));
    renderBoshi();
  });
}
if ($('dualSearch')) {
  $('dualSearch').addEventListener('input', e => { STATE.dualKw = e.target.value.trim(); renderBoshi(); });
}
if ($('defTierChips')) {
  $('defTierChips').addEventListener('click', e => {
    const b = e.target.closest('[data-dt]');
    if (!b) return;
    STATE.defTier = b.dataset.dt;
    $('defTierChips').querySelectorAll('.chip').forEach(x => x.classList.toggle('active', x === b));
    renderTianjieDefensive();
  });
}
if ($('defSearch')) {
  $('defSearch').addEventListener('input', e => { STATE.defKw = e.target.value.trim(); renderTianjieDefensive(); });
}
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (STATE.cmdkOpen) closeGlobalSearch();
    else openGlobalSearch();
    return;
  }
  if (e.key === '/' && !STATE.cmdkOpen) {
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
    if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
      e.preventDefault();
      openGlobalSearch();
      return;
    }
  }
  if (e.key === 'Escape') {
    if (STATE.cmdkOpen) { closeGlobalSearch(); return; }
    if (typeof closeChartEyeModal === 'function' && typeof VAULT_CACHE !== 'undefined' && VAULT_CACHE.ceOpen) { closeChartEyeModal(); return; }
    if (typeof closeMasterCorpusDrawer === 'function') closeMasterCorpusDrawer();
    closeRedteamDrawer();
    if (typeof closeChartDrawer === 'function') closeChartDrawer();
  }
});

$('amtChips').addEventListener('click', e => {
  const b = e.target.closest('[data-af]');
  if (!b) return;
  STATE.amtFilter = b.dataset.af;
  $('amtChips').querySelectorAll('.chip').forEach(x => x.classList.toggle('active', x === b));
  renderAmount();
});
$('amtSearch').addEventListener('input', e => { STATE.amtKw = e.target.value.trim(); renderAmount(); });

$('fundSubTabs').addEventListener('click', e => {
  const b = e.target.closest('[data-fsub]');
  if (!b) return;
  switchFundSub(b.dataset.fsub);
});
if ($('ntRefreshBtn')) $('ntRefreshBtn').addEventListener('click', refreshNationalTeamLive);
if ($('zsetfBroadWin')) {
  $('zsetfBroadWin').addEventListener('click', e => {
    const b = e.target.closest('[data-bwin]');
    if (!b) return;
    STATE.zsetfWin = b.dataset.bwin;
    $('zsetfBroadWin').querySelectorAll('.chip').forEach(x => x.classList.toggle('active', x === b));
    renderZsetf();
  });
}
if ($('zsetfChips')) {
  $('zsetfChips').addEventListener('click', e => {
    const b = e.target.closest('[data-zf]');
    if (!b) return;
    STATE.zsetfFilter = b.dataset.zf;
    $('zsetfChips').querySelectorAll('.chip').forEach(x => x.classList.toggle('active', x === b));
    renderZsetf();
  });
}
if ($('supplyWinSeg')) {
  $('supplyWinSeg').addEventListener('click', e => {
    const b = e.target.closest('[data-swin]');
    if (!b) return;
    STATE.supplyWin = Number(b.dataset.swin || 36);
    $('supplyWinSeg').querySelectorAll('[data-swin]').forEach(x => x.classList.toggle('active', x === b));
    renderSupplyCycle();
  });
}
if ($('supplyMetricChips')) {
  $('supplyMetricChips').addEventListener('click', e => {
    const b = e.target.closest('[data-smet]');
    if (!b) return;
    STATE.supplyMetric = b.dataset.smet;
    $('supplyMetricChips').querySelectorAll('.chip').forEach(x => x.classList.toggle('active', x === b));
    renderSupplyCycle();
  });
}
if ($('supplyDetailChips')) {
  $('supplyDetailChips').addEventListener('click', e => {
    const b = e.target.closest('[data-sdet]');
    if (!b) return;
    STATE.supplyDetail = b.dataset.sdet;
    $('supplyDetailChips').querySelectorAll('.chip').forEach(x => x.classList.toggle('active', x === b));
    renderSupplyCycle();
  });
}
if ($('earnWinSeg')) {
  $('earnWinSeg').addEventListener('click', e => {
    const b = e.target.closest('[data-ewin2]');
    if (!b) return;
    STATE.earnWin = Number(b.dataset.ewin2 || 20);
    $('earnWinSeg').querySelectorAll('[data-ewin2]').forEach(x => x.classList.toggle('active', x === b));
    renderIndustryEarnings();
  });
}
if ($('earnScopeSeg')) {
  $('earnScopeSeg').addEventListener('click', e => {
    const b = e.target.closest('[data-escope]');
    if (!b) return;
    STATE.earnScope = b.dataset.escope;
    $('earnScopeSeg').querySelectorAll('[data-escope]').forEach(x => x.classList.toggle('active', x === b));
    renderIndustryEarnings();
  });
}
if ($('earnModeSeg')) {
  $('earnModeSeg').addEventListener('click', e => {
    const b = e.target.closest('[data-emode]');
    if (!b) return;
    STATE.earnMode = b.dataset.emode;
    $('earnModeSeg').querySelectorAll('[data-emode]').forEach(x => x.classList.toggle('active', x === b));
    renderIndustryEarnings();
  });
}
if ($('earnQuadChips')) {
  $('earnQuadChips').addEventListener('click', e => {
    const b = e.target.closest('[data-eq]');
    if (!b) return;
    STATE.earnQuad = b.dataset.eq;
    $('earnQuadChips').querySelectorAll('.chip').forEach(x => x.classList.toggle('active', x === b));
    renderIndustryEarnings();
  });
}
if ($('earnSearch')) {
  $('earnSearch').addEventListener('input', e => { STATE.earnKw = e.target.value.trim(); renderIndustryEarnings(); });
}

$('briefChips').addEventListener('click', e => {
  const b = e.target.closest('[data-bslot]');
  if (!b) return;
  STATE.briefSlot = b.dataset.bslot;
  $('briefChips').querySelectorAll('[data-bslot]').forEach(x => x.classList.toggle('active', x === b));
  renderBriefs();
});

/* ================= PWA 安装引导与 Service Worker 注册 ================= */
function initInteractiveSpotlight() {
  try {
    if (!window.matchMedia || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    let rafId = 0;
    let lastE = null;
    document.addEventListener('pointermove', e => {
      lastE = e;
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        if (!lastE || !lastE.target || typeof lastE.target.closest !== 'function') return;
        const card = lastE.target.closest('.card, .hold-card, .scard, .focus-card, .deck-box, .brief-card');
        if (!card) return;
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--mx', (lastE.clientX - rect.left).toFixed(0) + 'px');
        card.style.setProperty('--my', (lastE.clientY - rect.top).toFixed(0) + 'px');
      });
    }, { passive: true });
  } catch (_) {}
}

let _deferredInstallPrompt = null;
function initPWA() {
  try {
    const isHttp = (location.protocol === 'http:' || location.protocol === 'https:') && location.hostname && location.hostname !== 't3-page.localhost';
    if (!isHttp) return;
    if ('serviceWorker' in navigator) {
      let hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.register('./sw.js?v=31').then(reg => {
        try { reg.update(); } catch (_) {}
      }).catch(() => {});
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (hadController && $('swUpdateBanner')) {
          $('swUpdateBanner').classList.remove('hidden');
        }
        hadController = true;
      });
    }
    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault();
      _deferredInstallPrompt = e;
      if ($('installBtn')) $('installBtn').classList.remove('hidden');
    });
    window.addEventListener('appinstalled', () => {
      _deferredInstallPrompt = null;
      if ($('installBtn')) $('installBtn').classList.add('hidden');
      toast('📲 已安装「复盘雷达」到手机桌面');
    });
    if ($('installBtn')) {
      $('installBtn').addEventListener('click', async () => {
        if (!_deferredInstallPrompt) return;
        _deferredInstallPrompt.prompt();
        try { await _deferredInstallPrompt.userChoice; } catch (_) {}
        _deferredInstallPrompt = null;
        $('installBtn').classList.add('hidden');
      });
    }
  } catch (_) {}
}

initTheme();
initReaderPrefs();
initFoldPersistence();
initInteractiveSpotlight();
initWatchlist();
initPWA();
loadInitial();
