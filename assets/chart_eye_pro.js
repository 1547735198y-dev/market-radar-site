/* ================= V12 实战视觉升级模块：228幅超清大师图表眼影院分栏/全屏无级缩放看图台 (I1-A) + 核心ETF份额三联交互图 (I2-ETF) ================= */

const CE_PRO = {
  search: '',
  scope: 'all',      // 'all' | 'paid' | 'cn' | 'us' | 'buy_setup' | 'shakeout_trap' | 'sell_climax'
  layout: 'split',   // 'split' | 'stack'
  canvasTheme: 'light', // 'light' | 'dark'
  zoom: 1,
  tx: 0,
  ty: 0,
  dragging: false,
  dragStartX: 0,
  dragStartY: 0,
  dragOriginTx: 0,
  dragOriginTy: 0,
  fullscreen: false,
  fsZoom: 1,
  fsTx: 0,
  fsTy: 0,
  filteredIds: [],
  keyBound: false,
  pinchDist0: 0,
  pinchZoom0: 1
};

const ETF_TRI = {
  data: null,
  loading: false,
  selectedId: 'CAMP_ALL_BROAD',
  bucket: '宽基阵营总览',
  win: 38,
  search: '',
  hoverIdx: -1
};

const CE_DIR_META = {
  buy_setup: { lbl: '🟢 标准买点', cls: 'b-green' },
  add_or_hold: { lbl: '🔵 持仓/加仓', cls: 'b-brand' },
  shakeout_trap: { lbl: '🟠 洗盘/排雷', cls: 'b-warn' },
  sell_climax: { lbl: '🔴 见顶/卖点', cls: 'b-up' }
};

function _ceEnsureStateDefaults() {
  if (typeof VAULT_CACHE === 'undefined') return;
  if (!VAULT_CACHE.ceCat) VAULT_CACHE.ceCat = 'all';
  if (!VAULT_CACHE.ceMaster) VAULT_CACHE.ceMaster = 'all';
}

function _ceGetFilteredCards(ce) {
  if (!ce || !Array.isArray(ce.cards)) return [];
  const kw = String(CE_PRO.search || '').trim().toLowerCase();
  return ce.cards.filter(c => {
    if (VAULT_CACHE.ceCat && VAULT_CACHE.ceCat !== 'all' && c.category !== VAULT_CACHE.ceCat) return false;
    if (VAULT_CACHE.ceMaster && VAULT_CACHE.ceMaster !== 'all' && c.master !== VAULT_CACHE.ceMaster) return false;
    if (CE_PRO.scope === 'paid' && !c.is_paid) return false;
    if (CE_PRO.scope === 'cn' && c.market !== 'A股') return false;
    if (CE_PRO.scope === 'us' && c.market !== '美股') return false;
    if ((CE_PRO.scope === 'buy_setup' || CE_PRO.scope === 'shakeout_trap' || CE_PRO.scope === 'sell_climax') && c.direction !== CE_PRO.scope) return false;
    if (kw) {
      if (!c._kwBlob) {
        c._kwBlob = [
          c.plate_no, c.card_id, c.case_name, c.master, c.book, c.category,
          c.chapter_num, c.subtype, c.timeframe, c.price_volume, c.pivot_buy,
          c.shakeout_trap, c.climax_sell, c.a_share_adaptation,
          (c.annotations || []).join(' '), c.is_paid ? '付费专享 地金刚付费原图' : ''
        ].join(' ').toLowerCase();
      }
      const parts = kw.split(/\s+/).filter(Boolean);
      for (let i = 0; i < parts.length; i++) {
        if (!c._kwBlob.includes(parts[i])) return false;
      }
    }
    return true;
  });
}

function _ceResetTransform(isFs) {
  if (isFs) {
    CE_PRO.fsZoom = 1;
    CE_PRO.fsTx = 0;
    CE_PRO.fsTy = 0;
  } else {
    CE_PRO.zoom = 1;
    CE_PRO.tx = 0;
    CE_PRO.ty = 0;
  }
  _ceApplyTransformDom(isFs);
}

function _ceApplyTransformDom(isFs) {
  const img = $(isFs ? 'ceFsImg' : 'ceStageImg');
  const lbl = $(isFs ? 'ceFsZoomLbl' : 'ceZoomPctLbl');
  const vp = $(isFs ? 'ceFsViewport' : 'ceZoomViewport');
  const z = isFs ? CE_PRO.fsZoom : CE_PRO.zoom;
  const tx = isFs ? CE_PRO.fsTx : CE_PRO.tx;
  const ty = isFs ? CE_PRO.fsTy : CE_PRO.ty;
  if (img) {
    img.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${z.toFixed(3)})`;
  }
  if (lbl) {
    lbl.textContent = `${Math.round(z * 100)}%`;
  }
  if (vp) {
    vp.classList.toggle('is-zoomed', z > 1.01);
  }
  document.querySelectorAll(isFs ? '[data-cefsz]' : '[data-cez]').forEach(btn => {
    const target = Number(btn.dataset[isFs ? 'cefsz' : 'cez'] || 0);
    btn.classList.toggle('active', Math.abs(target - z) < 0.04);
  });
}

function ceSetZoomPreset(factor, isFs) {
  const f = Math.max(1, Math.min(isFs ? 6 : 5, Number(factor) || 1));
  if (f <= 1.001) {
    _ceResetTransform(!!isFs);
    return;
  }
  if (isFs) {
    CE_PRO.fsZoom = f;
    CE_PRO.fsTx = 0;
    CE_PRO.fsTy = 0;
  } else {
    CE_PRO.zoom = f;
    CE_PRO.tx = 0;
    CE_PRO.ty = 0;
  }
  _ceApplyTransformDom(!!isFs);
}

function ceStepZoom(delta, isFs) {
  const cur = isFs ? CE_PRO.fsZoom : CE_PRO.zoom;
  const next = Math.max(1, Math.min(isFs ? 6 : 5, Math.round((cur + delta) * 100) / 100));
  if (next <= 1.01) {
    _ceResetTransform(!!isFs);
    return;
  }
  const vp = $(isFs ? 'ceFsViewport' : 'ceZoomViewport');
  if (vp) {
    const rect = vp.getBoundingClientRect();
    _ceZoomAroundPoint(next, rect.width / 2, rect.height / 2, !!isFs);
  } else {
    ceSetZoomPreset(next, !!isFs);
  }
}

function _ceZoomAroundPoint(nextZoom, cx, cy, isFs) {
  const vp = $(isFs ? 'ceFsViewport' : 'ceZoomViewport');
  const maxZ = isFs ? 6 : 5;
  const nz = Math.max(1, Math.min(maxZ, nextZoom));
  if (nz <= 1.005) {
    _ceResetTransform(isFs);
    return;
  }
  const oldZ = isFs ? CE_PRO.fsZoom : CE_PRO.zoom;
  const oldTx = isFs ? CE_PRO.fsTx : CE_PRO.tx;
  const oldTy = isFs ? CE_PRO.fsTy : CE_PRO.ty;
  // Center-origin CSS transform math: screenPt - center = (localPt - center)*z + tx
  const rect = vp ? vp.getBoundingClientRect() : { width: 800, height: 500 };
  const ox = cx - rect.width / 2;
  const oy = cy - rect.height / 2;
  const ratio = nz / Math.max(oldZ, 0.1);
  const ntx = ox - (ox - oldTx) * ratio;
  const nty = oy - (oy - oldTy) * ratio;
  if (isFs) {
    CE_PRO.fsZoom = nz;
    CE_PRO.fsTx = ntx;
    CE_PRO.fsTy = nty;
  } else {
    CE_PRO.zoom = nz;
    CE_PRO.tx = ntx;
    CE_PRO.ty = nty;
  }
  _ceApplyTransformDom(isFs);
}

function _ceBindViewportInteractions(vpId, isFs) {
  const vp = $(vpId);
  if (!vp || vp.dataset.ceBound === '1') return;
  vp.dataset.ceBound = '1';

  vp.addEventListener('wheel', e => {
    e.preventDefault();
    const rect = vp.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const cur = isFs ? CE_PRO.fsZoom : CE_PRO.zoom;
    const factor = e.deltaY < 0 ? 1.18 : (1 / 1.18);
    _ceZoomAroundPoint(cur * factor, cx, cy, isFs);
  }, { passive: false });

  vp.addEventListener('dblclick', e => {
    e.preventDefault();
    const cur = isFs ? CE_PRO.fsZoom : CE_PRO.zoom;
    if (cur > 1.15) {
      _ceResetTransform(isFs);
    } else {
      const rect = vp.getBoundingClientRect();
      _ceZoomAroundPoint(2.25, e.clientX - rect.left, e.clientY - rect.top, isFs);
    }
  });

  vp.addEventListener('pointerdown', e => {
    const cur = isFs ? CE_PRO.fsZoom : CE_PRO.zoom;
    if (cur <= 1.01 || e.button !== 0) return;
    CE_PRO.dragging = true;
    CE_PRO.dragIsFs = isFs;
    CE_PRO.dragStartX = e.clientX;
    CE_PRO.dragStartY = e.clientY;
    CE_PRO.dragOriginTx = isFs ? CE_PRO.fsTx : CE_PRO.tx;
    CE_PRO.dragOriginTy = isFs ? CE_PRO.fsTy : CE_PRO.ty;
    vp.classList.add('is-dragging');
    try { vp.setPointerCapture(e.pointerId); } catch (_) {}
  });

  vp.addEventListener('pointermove', e => {
    if (!CE_PRO.dragging || CE_PRO.dragIsFs !== isFs) return;
    const dx = e.clientX - CE_PRO.dragStartX;
    const dy = e.clientY - CE_PRO.dragStartY;
    if (isFs) {
      CE_PRO.fsTx = CE_PRO.dragOriginTx + dx;
      CE_PRO.fsTy = CE_PRO.dragOriginTy + dy;
    } else {
      CE_PRO.tx = CE_PRO.dragOriginTx + dx;
      CE_PRO.ty = CE_PRO.dragOriginTy + dy;
    }
    _ceApplyTransformDom(isFs);
  });

  const endDrag = e => {
    if (!CE_PRO.dragging) return;
    CE_PRO.dragging = false;
    vp.classList.remove('is-dragging');
    try { if (e && e.pointerId != null) vp.releasePointerCapture(e.pointerId); } catch (_) {}
  };
  vp.addEventListener('pointerup', endDrag);
  vp.addEventListener('pointercancel', endDrag);

  // Touch pinch-to-zoom on phones / tablets
  vp.addEventListener('touchstart', e => {
    if (e.touches && e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      CE_PRO.pinchDist0 = Math.hypot(dx, dy);
      CE_PRO.pinchZoom0 = isFs ? CE_PRO.fsZoom : CE_PRO.zoom;
    }
  }, { passive: true });

  vp.addEventListener('touchmove', e => {
    if (e.touches && e.touches.length === 2 && CE_PRO.pinchDist0 > 12) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const rect = vp.getBoundingClientRect();
      const mx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left;
      const my = (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top;
      _ceZoomAroundPoint(CE_PRO.pinchZoom0 * (dist / CE_PRO.pinchDist0), mx, my, isFs);
    }
  }, { passive: false });
}

function _ceBindGlobalKeys() {
  if (CE_PRO.keyBound) return;
  CE_PRO.keyBound = true;
  document.addEventListener('keydown', e => {
    if (typeof VAULT_CACHE === 'undefined' || !VAULT_CACHE.ceOpen) return;
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select') {
      if (e.key === 'Escape') e.target.blur();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      if (CE_PRO.fullscreen) {
        closeCeFullscreen();
      } else if (VAULT_CACHE.ceZoomCard) {
        VAULT_CACHE.ceZoomCard = null;
        renderChartEyeModal();
      } else {
        closeChartEyeModal();
      }
      return;
    }
    if (!VAULT_CACHE.ceZoomCard) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); ceStepCard(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); ceStepCard(1); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); ceStepZoom(0.35, CE_PRO.fullscreen); }
    else if (e.key === '-') { e.preventDefault(); ceStepZoom(-0.35, CE_PRO.fullscreen); }
    else if (e.key === '0') { e.preventDefault(); _ceResetTransform(CE_PRO.fullscreen); }
    else if (e.key === 'f' || e.key === 'F') {
      e.preventDefault();
      if (CE_PRO.fullscreen) closeCeFullscreen();
      else openCeFullscreen();
    }
  });
}

function ceStepCard(offset) {
  const cs = VAULT_CACHE.corpusSentiment;
  const ce = cs && cs.chart_eye_gallery;
  if (!ce || !Array.isArray(ce.cards) || !VAULT_CACHE.ceZoomCard) return;
  const list = CE_PRO.filteredIds && CE_PRO.filteredIds.length
    ? CE_PRO.filteredIds
    : ce.cards.map(x => x.card_id);
  const curIdx = list.indexOf(VAULT_CACHE.ceZoomCard.card_id);
  const baseIdx = curIdx >= 0 ? curIdx : 0;
  const nextIdx = (baseIdx + offset + list.length) % list.length;
  const hit = ce.cards.find(x => x.card_id === list[nextIdx]);
  if (hit) {
    VAULT_CACHE.ceZoomCard = hit;
    CE_PRO.zoom = 1; CE_PRO.tx = 0; CE_PRO.ty = 0;
    CE_PRO.fsZoom = 1; CE_PRO.fsTx = 0; CE_PRO.fsTy = 0;
    renderChartEyeModal();
    if (CE_PRO.fullscreen) renderCeFullscreenOverlay();
  }
}

function toggleCeLayout(mode) {
  CE_PRO.layout = mode || (CE_PRO.layout === 'split' ? 'stack' : 'split');
  _ceResetTransform(false);
  renderChartEyeModal();
}

function toggleCeCanvasTheme() {
  CE_PRO.canvasTheme = CE_PRO.canvasTheme === 'light' ? 'dark' : 'light';
  renderChartEyeModal();
  if (CE_PRO.fullscreen) renderCeFullscreenOverlay();
}

function openCeFullscreen() {
  if (!VAULT_CACHE.ceZoomCard) return;
  CE_PRO.fullscreen = true;
  CE_PRO.fsZoom = 1;
  CE_PRO.fsTx = 0;
  CE_PRO.fsTy = 0;
  renderCeFullscreenOverlay();
}

function closeCeFullscreen() {
  CE_PRO.fullscreen = false;
  const ov = $('ceFsLightbox');
  if (ov) ov.classList.add('hidden');
}

function renderCeFullscreenOverlay() {
  let ov = $('ceFsLightbox');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'ceFsLightbox';
    ov.className = 'ce-fs-lightbox hidden';
    document.body.appendChild(ov);
  }
  if (!CE_PRO.fullscreen || !VAULT_CACHE.ceZoomCard) {
    ov.classList.add('hidden');
    return;
  }
  const z = VAULT_CACHE.ceZoomCard;
  const cs = VAULT_CACHE.corpusSentiment;
  const ce = cs && cs.chart_eye_gallery;
  const list = (CE_PRO.filteredIds && CE_PRO.filteredIds.length)
    ? CE_PRO.filteredIds
    : ((ce && ce.cards) ? ce.cards.map(x => x.card_id) : [z.card_id]);
  const pos = Math.max(0, list.indexOf(z.card_id)) + 1;
  const isDark = CE_PRO.canvasTheme === 'dark';

  ov.className = `ce-fs-lightbox ${isDark ? 'is-dark' : 'is-light'}`;
  ov.innerHTML = `<div class="ce-fs-topbar">`
    + `<div class="ce-fs-title">`
    + `<span class="ce-plate-pill">${esc(z.plate_no || '')}</span>`
    + (z.is_paid ? `<span class="badge b-up" style="margin:0;">💎付费原图</span>` : '')
    + `<b>${esc(z.case_name)}</b>`
    + `<span class="ce-fs-sub">${esc(z.master)} · ${esc(z.book)} · ${esc(z.category)} (${z.img_w || 1600}×${z.img_h || 750} 超清)</span>`
    + `</div>`
    + `<div class="ce-fs-actions">`
    + `<button class="ce-tool-btn" type="button" onclick="ceStepCard(-1)" title="上一幅 (←)">◀ 上一幅</button>`
    + `<span class="ce-nav-pos mono">${pos} / ${list.length}</span>`
    + `<button class="ce-tool-btn" type="button" onclick="ceStepCard(1)" title="下一幅 (→)">下一幅 ▶</button>`
    + `<span class="ce-tool-sep"></span>`
    + `<button class="ce-tool-btn active" data-cefsz="1" type="button" onclick="ceSetZoomPreset(1,true)">适应</button>`
    + `<button class="ce-tool-btn" data-cefsz="1.6" type="button" onclick="ceSetZoomPreset(1.6,true)">160%</button>`
    + `<button class="ce-tool-btn" data-cefsz="2.4" type="button" onclick="ceSetZoomPreset(2.4,true)">240%</button>`
    + `<button class="ce-tool-btn" data-cefsz="3.5" type="button" onclick="ceSetZoomPreset(3.5,true)">350%</button>`
    + `<button class="ce-tool-btn" type="button" onclick="ceStepZoom(-0.35,true)">−</button>`
    + `<span class="ce-zoom-readout mono" id="ceFsZoomLbl">100%</span>`
    + `<button class="ce-tool-btn" type="button" onclick="ceStepZoom(0.35,true)">+</button>`
    + `<button class="ce-tool-btn" type="button" onclick="_ceResetTransform(true)">↺ 复位</button>`
    + `<button class="ce-tool-btn" type="button" onclick="toggleCeCanvasTheme()">${isDark ? '☀️ 亮底' : '🌙 暗底'}</button>`
    + `<a class="ce-tool-btn" href="${esc(z.web_img)}" target="_blank" rel="noopener" style="text-decoration:none;">↗ 原图</a>`
    + `<button class="ce-tool-btn danger" type="button" onclick="closeCeFullscreen()">✕ 退出全屏 (Esc)</button>`
    + `</div>`
    + `</div>`
    + `<div class="ce-fs-viewport" id="ceFsViewport">`
    + `<img id="ceFsImg" src="${esc(z.web_img)}" alt="${esc(z.case_name)}" draggable="false" />`
    + `</div>`
    + `<div class="ce-fs-foot">💡 鼠标滚轮可在光标处 100%~600% 无级放大 · 按住左键拖拽平移查看 K 线细节与小字批注 · 双击快速放大 · 键盘 ← / → 连续翻图</div>`;

  _ceBindViewportInteractions('ceFsViewport', true);
  _ceApplyTransformDom(true);
}

/* 覆盖升级 vaults.js 原有 78 张抽屉函数（100% 兼容所有既有调用入口） */
async function openChartEyeModal() {
  _ceEnsureStateDefaults();
  _ceBindGlobalKeys();
  VAULT_CACHE.ceOpen = true;
  VAULT_CACHE.ceZoomCard = null;
  CE_PRO.zoom = 1; CE_PRO.tx = 0; CE_PRO.ty = 0;
  renderChartEyeModal();
  if (!VAULT_CACHE.corpusSentiment) {
    await ensureCorpusSentiment();
    renderChartEyeModal();
  }
}

async function openChartEyeCardDirect(cardId) {
  _ceEnsureStateDefaults();
  _ceBindGlobalKeys();
  VAULT_CACHE.ceOpen = true;
  CE_PRO.zoom = 1; CE_PRO.tx = 0; CE_PRO.ty = 0;
  renderChartEyeModal();
  if (!VAULT_CACHE.corpusSentiment) {
    await ensureCorpusSentiment();
  }
  const cs = VAULT_CACHE.corpusSentiment;
  const cards = (cs && cs.chart_eye_gallery && cs.chart_eye_gallery.cards) || [];
  const cleanId = String(cardId || '').replace(/^chart_/, '');
  const hit = cards.find(x => x.card_id === cleanId || x.plate_no === cleanId) || null;
  if (hit) {
    // Ensure prev/next walks full catalog when opened directly from homepage
    CE_PRO.filteredIds = cards.map(x => x.card_id);
  }
  VAULT_CACHE.ceZoomCard = hit;
  renderChartEyeModal();
}

function closeChartEyeModal() {
  closeCeFullscreen();
  VAULT_CACHE.ceOpen = false;
  VAULT_CACHE.ceZoomCard = null;
  renderChartEyeModal();
}

function openChartEyeZoom(cardId) {
  const cs = VAULT_CACHE.corpusSentiment;
  const cards = (cs && cs.chart_eye_gallery && cs.chart_eye_gallery.cards) || [];
  const card = cards.find(x => x.card_id === cardId);
  if (card) {
    VAULT_CACHE.ceZoomCard = card;
    CE_PRO.zoom = 1; CE_PRO.tx = 0; CE_PRO.ty = 0;
    renderChartEyeModal();
  }
}

function setCeScope(sc) {
  CE_PRO.scope = sc;
  _ceUpdateGalleryGridOnly();
}

function setCeCat(cat) {
  VAULT_CACHE.ceCat = cat;
  _ceUpdateGalleryGridOnly();
}

function setCeMaster(m) {
  VAULT_CACHE.ceMaster = m;
  _ceUpdateGalleryGridOnly();
}

function _ceUpdateGalleryGridOnly() {
  const cs = VAULT_CACHE.corpusSentiment;
  const ce = cs && cs.chart_eye_gallery;
  if (!ce || VAULT_CACHE.ceZoomCard) {
    renderChartEyeModal();
    return;
  }
  const gridHost = $('ceProGalleryHost');
  if (!gridHost) {
    renderChartEyeModal();
    return;
  }
  const filtered = _ceGetFilteredCards(ce);
  CE_PRO.filteredIds = filtered.map(x => x.card_id);
  if ($('ceProHitMeta')) {
    $('ceProHitMeta').textContent = `当前匹配 ${filtered.length} / ${ce.cards.length} 幅高清图谱`;
  }
  document.querySelectorAll('[data-cescope]').forEach(b => b.classList.toggle('active', b.dataset.cescope === CE_PRO.scope));
  document.querySelectorAll('[data-cemaster]').forEach(b => b.classList.toggle('active', b.dataset.cemaster === VAULT_CACHE.ceMaster));
  document.querySelectorAll('[data-cecat]').forEach(b => b.classList.toggle('active', b.dataset.cecat === VAULT_CACHE.ceCat));
  gridHost.innerHTML = _ceBuildCardsGridHtml(filtered);
}

function _ceBuildCardsGridHtml(cards) {
  if (!cards.length) {
    return `<div class="empty" style="grid-column:1/-1;padding:42px 12px;">当前筛选无匹配 K 线图卡，请点击上方「重置筛选」或更换关键词。</div>`;
  }
  return cards.map(c => {
    const dm = CE_DIR_META[c.direction] || { lbl: '🟢 实战图解', cls: 'b-brand' };
    const mShort = String(c.master || '').split('(')[0];
    return `<div class="ce-pro-card" onclick="openChartEyeZoom('${_jsArg(c.card_id)}')">`
      + `<div class="ce-pro-thumb-box">`
      + (c.web_img ? `<img loading="lazy" src="${esc(c.web_img)}" alt="${esc(c.case_name)}" class="ce-pro-thumb"/>` : '')
      + `<span class="ce-pro-plate">${esc(c.plate_no || '')}</span>`
      + (c.is_paid ? `<span class="ce-pro-paid">💎付费原图</span>` : '')
      + `<span class="ce-pro-res">${c.img_w || 1600}×${c.img_h || 750}</span>`
      + `</div>`
      + `<div class="ce-pro-card-body">`
      + `<div class="ce-pro-card-title">${esc(c.case_name)}</div>`
      + `<div class="ce-pro-card-meta">`
      + `<span class="badge ${dm.cls}" style="margin:0;font-size:0.7rem;padding:1px 6px;">${dm.lbl}</span>`
      + `<span>${esc(mShort)} · ${esc(c.category)}</span>`
      + `</div>`
      + `</div>`
      + `</div>`;
  }).join('');
}

function resetCeFilters() {
  CE_PRO.search = '';
  CE_PRO.scope = 'all';
  VAULT_CACHE.ceCat = 'all';
  VAULT_CACHE.ceMaster = 'all';
  if ($('ceSearchInput')) $('ceSearchInput').value = '';
  _ceUpdateGalleryGridOnly();
}

function renderChartEyeModal() {
  _ceEnsureStateDefaults();
  const bd = $('ceBackdrop'), dr = $('ceDrawer');
  if (!bd || !dr) return;
  if (!VAULT_CACHE.ceOpen) {
    bd.classList.add('hidden');
    dr.classList.add('hidden');
    dr.classList.remove('ce-pro-modal');
    return;
  }
  bd.classList.remove('hidden');
  dr.classList.remove('hidden');
  dr.classList.add('ce-pro-modal');

  const cs = VAULT_CACHE.corpusSentiment;
  const ce = cs && cs.chart_eye_gallery;
  if (!ce || !Array.isArray(ce.cards)) {
    dr.innerHTML = `<div class="ce-pro-hd"><div class="card-title">🖼️ 大师图表眼（228张中外八大宗师超清批注K线图鉴）</div><button class="rt-close" onclick="closeChartEyeModal()">✕</button></div><div class="empty" style="padding:48px;">正在按需加载 228 幅超清 K 线图鉴元数据…</div>`;
    return;
  }

  /* ====== 1. 单图超清影院分栏 / 无级缩放看图台 ====== */
  if (VAULT_CACHE.ceZoomCard) {
    const z = VAULT_CACHE.ceZoomCard;
    const list = (CE_PRO.filteredIds && CE_PRO.filteredIds.length)
      ? CE_PRO.filteredIds
      : ce.cards.map(x => x.card_id);
    const pos = Math.max(0, list.indexOf(z.card_id)) + 1;
    const dm = CE_DIR_META[z.direction] || { lbl: '🟢 实战图解', cls: 'b-brand' };
    const fCtrl = typeof buildInlineReaderFontCtrlHtml === 'function' ? buildInlineReaderFontCtrlHtml() : '';
    const isSplit = CE_PRO.layout !== 'stack';
    const isDark = CE_PRO.canvasTheme === 'dark';

    const pivTxt = z.pivot_buy || z.pivot_buy_point || '';
    const shkTxt = z.shakeout_trap || z.shakeout_trap_warning || '';
    const clmTxt = z.climax_sell || z.climax_sell_signature || '';
    const ashTxt = z.a_share_adaptation || z.a_share_note || '';

    dr.innerHTML = `<div class="ce-pro-hd">`
      + `<div class="ce-pro-hd-left">`
      + `<div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">`
      + `<span class="ce-plate-pill">${esc(z.plate_no || '#001')}</span>`
      + `<span class="badge ${dm.cls}" style="margin:0;">${dm.lbl}</span>`
      + (z.is_paid ? `<span class="badge b-up" style="margin:0;">💎 博士之路付费专享原图</span>` : '')
      + `<span class="ce-zoom-title">${esc(z.case_name)}</span>`
      + `</div>`
      + `<div class="sub" style="font-size:0.8125rem;margin-top:3px;">`
      + `<b>${esc(z.master)}</b> · ${esc(z.book)} · ${esc(z.chapter_num ? z.chapter_num + '·' : '')}${esc(z.category)} · ${esc(z.market || '')}${z.timeframe ? '·' + esc(z.timeframe) : ''} · <span class="mono">${z.img_w || 1600}×${z.img_h || 750} 超清WebP (${z.img_kb || 165}KB)</span>`
      + `</div>`
      + `</div>`
      + `<div class="ce-pro-hd-right">`
      + `<button class="mini-action-btn" type="button" onclick="ceStepCard(-1)" title="键盘左方向键 ←">◀ 上一幅</button>`
      + `<span class="mono sub" style="font-size:0.8125rem;font-weight:700;padding:0 3px;">${pos} / ${list.length}</span>`
      + `<button class="mini-action-btn" type="button" onclick="ceStepCard(1)" title="键盘右方向键 →">下一幅 ▶</button>`
      + `<button class="mini-action-btn" type="button" onclick="toggleCeLayout()" title="切换左右宽屏对照或上下全宽大图">${isSplit ? '▭ 上下全宽' : '◫ 左右分栏'}</button>`
      + fCtrl
      + `<button class="mini-action-btn" type="button" onclick="VAULT_CACHE.ceZoomCard=null;renderChartEyeModal()">⊞ 返回228图库</button>`
      + `<button class="rt-close" type="button" onclick="closeChartEyeModal()">✕</button>`
      + `</div>`
      + `</div>`
      + `<div class="ce-pro-detail-body ${isSplit ? 'is-split' : 'is-stack'}">`
      + `<div class="ce-stage-pane ${isDark ? 'is-dark' : 'is-light'}">`
      + `<div class="ce-stage-toolbar">`
      + `<div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">`
      + `<button class="ce-stage-btn active" data-cez="1" type="button" onclick="ceSetZoomPreset(1,false)">适应窗口</button>`
      + `<button class="ce-stage-btn" data-cez="1.5" type="button" onclick="ceSetZoomPreset(1.5,false)">150%</button>`
      + `<button class="ce-stage-btn" data-cez="2.2" type="button" onclick="ceSetZoomPreset(2.2,false)">220%</button>`
      + `<button class="ce-stage-btn" data-cez="3.2" type="button" onclick="ceSetZoomPreset(3.2,false)">320%</button>`
      + `<button class="ce-stage-btn" type="button" onclick="ceStepZoom(-0.3,false)">−</button>`
      + `<span class="mono" id="ceZoomPctLbl" style="font-size:0.78rem;font-weight:800;min-width:42px;text-align:center;">100%</span>`
      + `<button class="ce-stage-btn" type="button" onclick="ceStepZoom(0.3,false)">+</button>`
      + `<button class="ce-stage-btn" type="button" onclick="_ceResetTransform(false)">↺ 复位</button>`
      + `<button class="ce-stage-btn" type="button" onclick="toggleCeCanvasTheme()" title="切换浅色原书底框或深色看盘底框">${isDark ? '☀️ 亮白框' : '🌙 深色框'}</button>`
      + `</div>`
      + `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">`
      + `<button class="ce-fs-cta-btn" type="button" onclick="openCeFullscreen()" title="快捷键 F 打开 100% 屏幕独占超清看图灯箱">⛶ 全屏超清大图 (F)</button>`
      + `<a class="ce-stage-btn" href="${esc(z.web_img)}" target="_blank" rel="noopener" style="text-decoration:none;" title="在浏览器独立标签页打开原始超清图">↗ 原图</a>`
      + `</div>`
      + `</div>`
      + `<div class="ce-zoom-viewport" id="ceZoomViewport">`
      + (z.web_img ? `<img id="ceStageImg" src="${esc(z.web_img)}" alt="${esc(z.case_name)}" draggable="false" />` : '<div class="empty">暂无图像</div>')
      + `</div>`
      + `<div class="ce-stage-hint">🔍 <b>滚轮</b>在光标处无级放大(100%~500%) · 放大后<b>按住左键拖拽</b>平移查看任意K线与批注文字 · <b>双击图片</b>秒切 225% 局部放大 · 按 <b>F</b> 键进入全屏灯箱</div>`
      + `</div>`
      + `<div class="ce-notes-pane drawer-reader-body">`
      + (Array.isArray(z.annotations) && z.annotations.length
        ? `<div class="rt-sec" style="border-left:3.5px solid #0f172a;"><h4>📝 原图标注摘录与关键读数</h4><div>${z.annotations.map(a => `• ${esc(a)}`).join('<br/>')}</div></div>`
        : '')
      + `<div class="rt-sec" style="border-left:3.5px solid var(--brand);"><h4>📐 量价形态结构拆解</h4><div>${esc(z.price_volume || z.subtype || '—')}</div></div>`
      + (pivTxt ? `<div class="rt-sec" style="border-left:3.5px solid #059669;"><h4>🎯 标准中枢与触发买点</h4><div>${esc(pivTxt)}</div></div>` : '')
      + (shkTxt ? `<div class="rt-sec" style="border-left:3.5px solid #d97706;"><h4>⚠️ 洗盘陷阱与假突破排雷</h4><div>${esc(shkTxt)}</div></div>` : '')
      + (clmTxt ? `<div class="rt-sec" style="border-left:3.5px solid #e11d48;"><h4>🚨 高潮见顶与离场纪律</h4><div>${esc(clmTxt)}</div></div>` : '')
      + (ashTxt ? `<div class="rt-sec" style="border-left:3.5px solid #7c3aed;background:var(--brand-bg);"><h4>🇨🇳 A股 T+1 实盘适配细则</h4><div>${esc(ashTxt)}</div></div>` : '')
      + `</div>`
      + `</div>`;

    _ceBindViewportInteractions('ceZoomViewport', false);
    _ceApplyTransformDom(false);
    return;
  }

  /* ====== 2. 228 幅中外八大宗师全景图鉴检索浏览台 ====== */
  const cats = Object.keys(ce.by_category || {});
  const masters = Object.keys(ce.by_master || {});
  const filtered = _ceGetFilteredCards(ce);
  CE_PRO.filteredIds = filtered.map(x => x.card_id);

  const paidCnt = ce.paid_exclusive_cards || ce.cards.filter(x => x.is_paid).length;
  const cnCnt = ce.a_share_cards || ce.cards.filter(x => x.market === 'A股').length;
  const usCnt = ce.us_cards || (ce.cards.length - cnCnt);

  const scopeBtns = [
    { k: 'all', lbl: `全部图谱 (${ce.cards.length})` },
    { k: 'paid', lbl: `💎 博士之路付费原图 (${paidCnt})` },
    { k: 'cn', lbl: `🇨🇳 A股实战 (${cnCnt})` },
    { k: 'us', lbl: `🌎 海外原典 (${usCnt})` },
    { k: 'buy_setup', lbl: '🟢 标准买点' },
    { k: 'shakeout_trap', lbl: '🟠 洗盘排雷' },
    { k: 'sell_climax', lbl: '🔴 见顶卖点' }
  ].map(s => `<button class="brief-mode-btn ${CE_PRO.scope === s.k ? 'active' : ''}" data-cescope="${s.k}" type="button" onclick="setCeScope('${s.k}')">${s.lbl}</button>`).join('');

  const mChips = [`<button class="brief-mode-btn ${VAULT_CACHE.ceMaster === 'all' ? 'active' : ''}" data-cemaster="all" type="button" onclick="setCeMaster('all')">全八大宗师</button>`]
    .concat(masters.map(m => `<button class="brief-mode-btn ${VAULT_CACHE.ceMaster === m ? 'active' : ''}" data-cemaster="${esc(m)}" type="button" onclick="setCeMaster('${_jsArg(m)}')">${esc(m.split('(')[0])} (${ce.by_master[m]})</button>`)).join('');

  const catChips = [`<button class="chip ${VAULT_CACHE.ceCat === 'all' ? 'active' : ''}" data-cecat="all" type="button" onclick="setCeCat('all')">全部九章 (${ce.cards.length})</button>`]
    .concat(cats.map(c => `<button class="chip ${VAULT_CACHE.ceCat === c ? 'active' : ''}" data-cecat="${esc(c)}" type="button" onclick="setCeCat('${_jsArg(c)}')">${esc(c)} (${ce.by_category[c]})</button>`)).join('');

  dr.innerHTML = `<div class="ce-pro-hd">`
    + `<div>`
    + `<div style="font-size:1.125rem;font-weight:800;display:flex;align-items:center;gap:8px;flex-wrap:wrap;">`
    + `<span>🖼️ 大师图表眼（${ce.cards.length} 幅中外八大宗师超清批注 K 线图鉴）</span>`
    + `<span class="badge b-up" style="margin:0;">新增博士之路 ${paidCnt} 幅付费原图 + 陶博士 31 幅 + 小怪兽 11 幅</span>`
    + `</div>`
    + `<div class="sub" style="font-size:0.8125rem;margin-top:3px;">1600px+ 无损/超清 WebP · 点击任一图卡进入「左右宽屏分栏 + 100%~500% 滚轮无级缩放 + 全屏灯箱」精读台</div>`
    + `</div>`
    + `<div style="display:flex;align-items:center;gap:8px;">`
    + `<span class="mono sub" id="ceProHitMeta" style="font-size:0.8125rem;">当前匹配 ${filtered.length} / ${ce.cards.length} 幅高清图谱</span>`
    + `<button class="mini-action-btn" type="button" onclick="resetCeFilters()">重置筛选</button>`
    + `<button class="rt-close" type="button" onclick="closeChartEyeModal()">✕</button>`
    + `</div>`
    + `</div>`
    + `<div class="ce-pro-filters">`
    + `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:7px;">`
    + `<input type="text" class="search-box" id="ceSearchInput" style="margin:0;flex:1;min-width:240px;" placeholder="搜索图号(#001~#228) / 股票名 / 战术形态 / 批注关键词（如：九分位、TBA、道琼斯、杯柄、袋鼠尾）…" value="${esc(CE_PRO.search)}" />`
    + `<div class="brief-mode-seg" style="flex-wrap:wrap;">${scopeBtns}</div>`
    + `</div>`
    + `<div class="brief-mode-seg" style="margin-bottom:6px;flex-wrap:wrap;">${mChips}</div>`
    + `<div class="chips" style="margin-bottom:0;">${catChips}</div>`
    + `</div>`
    + `<div class="ce-pro-grid-scroll">`
    + `<div class="ce-pro-grid" id="ceProGalleryHost">${_ceBuildCardsGridHtml(filtered)}</div>`
    + `</div>`;

  const inp = $('ceSearchInput');
  if (inp) {
    let t = 0;
    inp.addEventListener('input', e => {
      clearTimeout(t);
      const v = e.target.value;
      t = setTimeout(() => {
        CE_PRO.search = v;
        _ceUpdateGalleryGridOnly();
      }, 80);
    });
  }
}


/* ================= I2-ETF：核心 ETF 份额折线 & 净申赎三联交互图（纯场内 ETF 份额，零商品期货冗余） ================= */

async function ensureEtfShareSeriesData() {
  if (ETF_TRI.data) return ETF_TRI.data;
  if (window.__ETF_SHARE_SERIES__) {
    ETF_TRI.data = window.__ETF_SHARE_SERIES__;
    return ETF_TRI.data;
  }
  if (ETF_TRI.loading) return null;
  ETF_TRI.loading = true;
  try {
    const res = await fetch('./data/static_etf_share_series.json', { cache: 'no-cache' });
    if (res && res.ok) {
      ETF_TRI.data = await res.json();
    }
  } catch (_) {
  } finally {
    ETF_TRI.loading = false;
  }
  return ETF_TRI.data;
}

function selectEtfShareTri(idOrCode, scrollIntoViewFlag) {
  if (!ETF_TRI.data || !Array.isArray(ETF_TRI.data.etfs)) return;
  const hit = ETF_TRI.data.etfs.find(x => x.id === idOrCode || x.code6 === idOrCode || x.id === ('CAMP_' + idOrCode));
  if (!hit) return;
  ETF_TRI.selectedId = hit.id;
  ETF_TRI.bucket = hit.bucket || ETF_TRI.bucket;
  ETF_TRI.hoverIdx = -1;
  renderEtfShareTriPanel();
  if (scrollIntoViewFlag && $('zsetfShareTriCard')) {
    $('zsetfShareTriCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

function setEtfTriBucket(b) {
  ETF_TRI.bucket = b;
  if (ETF_TRI.data && Array.isArray(ETF_TRI.data.etfs)) {
    const inB = ETF_TRI.data.etfs.filter(x => x.bucket === b);
    if (inB.length && !inB.some(x => x.id === ETF_TRI.selectedId)) {
      ETF_TRI.selectedId = inB[0].id;
    }
  }
  ETF_TRI.hoverIdx = -1;
  renderEtfShareTriPanel();
}

function setEtfTriWin(w) {
  ETF_TRI.win = Number(w) || 38;
  ETF_TRI.hoverIdx = -1;
  renderEtfShareTriPanel();
}

async function renderEtfShareTriPanel() {
  const host = $('zsetfShareTriCard');
  if (!host) return;
  const payload = await ensureEtfShareSeriesData();
  if (!payload || !Array.isArray(payload.dates) || !payload.dates.length) {
    host.innerHTML = `<div class="card-hd"><div class="card-title">📈 核心 ETF 场内份额 × 每日净申赎 × 10日资金动量三联图</div></div><div class="empty">正在加载本地 ETF 份额时间序列…</div>`;
    return;
  }

  const allEtfs = payload.etfs || [];
  const cur = allEtfs.find(x => x.id === ETF_TRI.selectedId) || allEtfs[0];
  if (!cur) return;
  ETF_TRI.selectedId = cur.id;

  const ser = (payload.series && payload.series[cur.id]) || null;
  if (!ser) return;

  const totalLen = payload.dates.length;
  const win = Math.min(totalLen, Math.max(10, ETF_TRI.win || totalLen));
  const start = Math.max(0, totalLen - win);
  const dates = payload.dates.slice(start);
  const shares = (ser.shares_yi || []).slice(start);
  const closes = (ser.close || []).slice(start);
  const nets = (ser.net_yi || []).slice(start);
  const cum10s = (ser.cum10_yi || []).slice(start);
  const n = dates.length;
  const idx = (ETF_TRI.hoverIdx >= 0 && ETF_TRI.hoverIdx < n) ? ETF_TRI.hoverIdx : (n - 1);

  const buckets = payload.buckets || ['宽基阵营总览', '核心宽基', '红利与金融', '科技AI制造', '医药消费金融', '港股黄金周期'];
  const kw = String(ETF_TRI.search || '').trim().toLowerCase();
  const bucketItems = kw
    ? allEtfs.filter(x => (x.name + ' ' + x.code6 + ' ' + x.full_name + ' ' + (x.tag || '')).toLowerCase().includes(kw)).slice(0, 18)
    : allEtfs.filter(x => x.bucket === ETF_TRI.bucket);

  const bucketTabs = buckets.map(b =>
    `<button class="brief-mode-btn ${!kw && ETF_TRI.bucket === b ? 'active' : ''}" type="button" onclick="ETF_TRI.search='';setEtfTriBucket('${_jsArg(b)}')">${esc(b)}</button>`
  ).join('');

  const etfPills = bucketItems.slice(0, 16).map(item => {
    const n10 = Number(item.net_10d_yi || 0);
    const active = item.id === cur.id;
    const divBadge = item.divergence === '越跌越买·底部吸筹' ? '🎯' : (item.divergence === '越涨越卖·高位兑现' ? '⚠️' : '');
    return `<button class="chip ${active ? 'active' : ''}" type="button" onclick="selectEtfShareTri('${_jsArg(item.id)}',false)" title="${esc(item.full_name)} · 最新规模 ${item.latest_aum_yi}亿">`
      + `${divBadge}${esc(item.name)} <span class="mono ${n10 >= 0 ? 'up' : 'down'}" style="font-size:0.72rem;margin-left:3px;">${n10 >= 0 ? '+' : ''}${n10.toFixed(1)}亿</span>`
      + `</button>`;
  }).join('');

  const winBtns = [15, 25, totalLen].filter((v, i, a) => a.indexOf(v) === i).map(w =>
    `<button class="brief-mode-btn ${win === w ? 'active' : ''}" type="button" onclick="setEtfTriWin(${w})">${w >= totalLen ? `全量(${totalLen}日)` : `近${w}日`}</button>`
  ).join('');

  const shChgWin = shares.length >= 2 && shares[0] > 0 ? ((shares[idx] - shares[0]) / shares[0] * 100) : 0;
  const pxChgWin = closes.length >= 2 && closes[0] > 0 ? ((closes[idx] - closes[0]) / closes[0] * 100) : 0;
  const divTagHtml = cur.divergence
    ? `<span class="badge ${cur.divergence.includes('越跌越买') ? 'b-purple' : (cur.divergence.includes('兑现') ? 'b-warn' : 'b-up')}">${esc(cur.divergence)}</span>`
    : '';

  host.innerHTML = `<div class="card-hd" style="flex-wrap:wrap;gap:8px;margin-bottom:8px;">`
    + `<div>`
    + `<div class="card-title">📈 核心 ETF 份额与机构净申赎三联交互图 <span class="badge b-brand">${esc(cur.name)} (${esc(cur.code6)})</span> ${divTagHtml}</div>`
    + `<div class="sub" style="font-size:0.78125rem;margin-top:2px;">① 场内总份额×收盘价双轴背离观察（识破机构越跌越买/越涨越卖） · ② 每日净申赎红绿柱 · ③ 10日滚动净申赎资金动量</div>`
    + `</div>`
    + `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">`
    + `<input type="text" class="search-box" id="etfTriSearchInp" style="margin:0;width:170px;padding:4px 9px;font-size:0.8rem;" placeholder="搜ETF名称/代码…" value="${esc(ETF_TRI.search)}" />`
    + `<div class="brief-mode-seg">${winBtns}</div>`
    + (!cur.is_camp ? `<button class="chart-btn" type="button" onclick="openChartDrawer('${_jsArg(cur.code6)}','${_jsArg(cur.name)}','${_jsArg(cur.ts_code || '')}',null)">📈 分时/日K</button>` : '')
    + `</div>`
    + `</div>`
    + `<div class="brief-mode-seg" style="margin-bottom:7px;flex-wrap:wrap;">${bucketTabs}</div>`
    + `<div class="chips" style="margin-bottom:9px;">${etfPills || '<span class="sub" style="font-size:0.8rem;">无匹配 ETF，请清空右上角搜索词</span>'}</div>`
    + `<div class="etf-tri-readout" id="etfTriReadoutBar">${_buildEtfTriReadoutHtml(cur, dates[idx], shares[idx], closes[idx], nets[idx], cum10s[idx], shChgWin, pxChgWin)}</div>`
    + `<div class="etf-tri-grid" id="etfTriSvgHost">`
    + `<div class="etf-tri-box is-top">${_buildEtfPanel1DualLineSvg(dates, shares, closes, idx, cur.is_camp)}</div>`
    + `<div class="etf-tri-box">${_buildEtfPanel2DailyBarSvg(dates, nets, idx)}</div>`
    + `<div class="etf-tri-box">${_buildEtfPanel3CumAreaSvg(dates, cum10s, idx)}</div>`
    + `</div>`;

  const sInp = $('etfTriSearchInp');
  if (sInp) {
    sInp.addEventListener('input', e => {
      ETF_TRI.search = e.target.value;
      renderEtfShareTriPanel();
      const el2 = $('etfTriSearchInp');
      if (el2) { el2.focus(); el2.setSelectionRange(el2.value.length, el2.value.length); }
    });
  }

  _bindEtfTriCrosshair(n);
}

function _buildEtfTriReadoutHtml(cur, dtStr, shVal, clVal, netVal, cum10Val, shChgWin, pxChgWin) {
  const fmtYi = v => `${Number(v || 0) >= 0 ? '+' : ''}${Number(v || 0).toFixed(2)}亿`;
  return `<div class="etf-tri-kv"><span class="sub">📅 读数日期</span><b class="mono">${esc(dtStr || '')}</b></div>`
    + `<div class="etf-tri-kv"><span style="color:#2563eb;font-weight:700;">● 场内总份额</span><b class="mono">${Number(shVal || 0).toFixed(2)}亿份</b> <span class="mono sub">(${shChgWin >= 0 ? '+' : ''}${shChgWin.toFixed(1)}%)</span></div>`
    + `<div class="etf-tri-kv"><span style="color:#d97706;font-weight:700;">● ${cur.is_camp ? '代表ETF净值' : '收盘价格'}</span><b class="mono">¥${Number(clVal || 0).toFixed(3)}</b> <span class="mono ${pCls(pxChgWin)}">(${fPct(pxChgWin)})</span></div>`
    + `<div class="etf-tri-kv"><span class="sub">📊 当日净申赎</span><b class="mono ${pCls(netVal)}">${fmtYi(netVal)}</b></div>`
    + `<div class="etf-tri-kv"><span class="sub">🌊 近10日累计申赎</span><b class="mono ${pCls(cum10Val)}">${fmtYi(cum10Val)}</b></div>`
    + `<div class="etf-tri-kv"><span class="sub">🏛️ 最新估算规模</span><b class="mono">${Number(cur.latest_aum_yi || 0).toFixed(1)}亿元</b></div>`;
}

function _bindEtfTriCrosshair(n) {
  const host = $('etfTriSvgHost');
  if (!host || n < 2) return;
  host.querySelectorAll('svg[data-etftri="1"]').forEach(svg => {
    const onMove = clientX => {
      const rect = svg.getBoundingClientRect();
      const padL = Number(svg.dataset.padl || 54);
      const padR = Number(svg.dataset.padr || 52);
      const vbW = Number(svg.dataset.vbw || 760);
      const relX = ((clientX - rect.left) / Math.max(rect.width, 1)) * vbW;
      const plotW = vbW - padL - padR;
      const ratio = Math.max(0, Math.min(1, (relX - padL) / Math.max(plotW, 1)));
      const newIdx = Math.round(ratio * (n - 1));
      if (newIdx !== ETF_TRI.hoverIdx) {
        ETF_TRI.hoverIdx = newIdx;
        renderEtfShareTriPanel();
      }
    };
    svg.addEventListener('mousemove', e => onMove(e.clientX));
    svg.addEventListener('touchmove', e => {
      if (e.touches && e.touches[0]) onMove(e.touches[0].clientX);
    }, { passive: true });
  });
}

function _buildEtfPanel1DualLineSvg(dates, shares, closes, hiIdx, isCamp) {
  const W = 880, H = 205, padL = 58, padR = 56, padT = 26, padB = 26;
  const pw = W - padL - padR, ph = H - padT - padB;
  const n = dates.length;
  const xAt = i => padL + (n <= 1 ? pw / 2 : (i / (n - 1)) * pw);

  let sMin = Math.min(...shares), sMax = Math.max(...shares);
  if (sMax - sMin < 1e-4) { sMin *= 0.98; sMax *= 1.02 + 0.1; }
  const sPad = (sMax - sMin) * 0.1;
  sMin -= sPad; sMax += sPad;

  let cMin = Math.min(...closes), cMax = Math.max(...closes);
  if (cMax - cMin < 1e-4) { cMin *= 0.98; cMax *= 1.02 + 0.01; }
  const cPad = (cMax - cMin) * 0.12;
  cMin -= cPad; cMax += cPad;

  const yShare = v => padT + (1 - (v - sMin) / Math.max(sMax - sMin, 1e-6)) * ph;
  const yClose = v => padT + (1 - (v - cMin) / Math.max(cMax - cMin, 1e-6)) * ph;

  const shPts = shares.map((v, i) => `${xAt(i).toFixed(1)},${yShare(v).toFixed(1)}`).join(' ');
  const clPts = closes.map((v, i) => `${xAt(i).toFixed(1)},${yClose(v).toFixed(1)}`).join(' ');
  const shArea = `${xAt(0).toFixed(1)},${(padT + ph).toFixed(1)} ${shPts} ${xAt(n - 1).toFixed(1)},${(padT + ph).toFixed(1)}`;
  const hx = xAt(hiIdx);

  return `<div class="etf-tri-hdr"><span><b>① 场内总份额(亿份·左轴蓝)</b> × <b>${isCamp ? '锚定指数ETF价' : 'ETF收盘价'}(元·右轴金)</b></span><span class="sub">蓝升金跌 = 机构逢低吸筹背离</span></div>`
    + `<svg viewBox="0 0 ${W} ${H}" data-etftri="1" data-vbw="${W}" data-padl="${padL}" data-padr="${padR}" class="etf-tri-svg">`
    + `<defs><linearGradient id="etfShGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#2563eb" stop-opacity="0.22"/><stop offset="100%" stop-color="#2563eb" stop-opacity="0.01"/></linearGradient></defs>`
    + [0, 0.5, 1].map(r => {
      const yy = (padT + r * ph).toFixed(1);
      const sv = (sMax - r * (sMax - sMin)).toFixed(1);
      const cv = (cMax - r * (cMax - cMin)).toFixed(3);
      return `<line x1="${padL}" y1="${yy}" x2="${W - padR}" y2="${yy}" stroke="var(--border)" stroke-dasharray="3,3" stroke-width="1"/>`
        + `<text x="${padL - 5}" y="${Number(yy) + 4}" text-anchor="end" font-size="11" fill="#2563eb" font-family="var(--mono)">${sv}</text>`
        + `<text x="${W - padR + 5}" y="${Number(yy) + 4}" text-anchor="start" font-size="11" fill="#d97706" font-family="var(--mono)">¥${cv}</text>`;
    }).join('')
    + `<polygon points="${shArea}" fill="url(#etfShGrad)"/>`
    + `<polyline points="${shPts}" fill="none" stroke="#2563eb" stroke-width="2.4" stroke-linejoin="round"/>`
    + `<polyline points="${clPts}" fill="none" stroke="#d97706" stroke-width="2.0" stroke-dasharray="5,2.5" stroke-linejoin="round"/>`
    + `<line x1="${hx.toFixed(1)}" y1="${padT}" x2="${hx.toFixed(1)}" y2="${padT + ph}" stroke="var(--sub)" stroke-dasharray="2,2" stroke-width="1.1"/>`
    + `<circle cx="${hx.toFixed(1)}" cy="${yShare(shares[hiIdx]).toFixed(1)}" r="4.2" fill="#2563eb" stroke="#fff" stroke-width="1.5"/>`
    + `<circle cx="${hx.toFixed(1)}" cy="${yClose(closes[hiIdx]).toFixed(1)}" r="4.0" fill="#d97706" stroke="#fff" stroke-width="1.5"/>`
    + `<text x="${padL}" y="${H - 6}" font-size="10.5" fill="var(--sub)" font-family="var(--mono)">${dates[0].slice(5)}</text>`
    + `<text x="${(padL + W - padR) / 2}" y="${H - 6}" text-anchor="middle" font-size="10.5" fill="var(--sub)" font-family="var(--mono)">${dates[Math.floor(n / 2)].slice(5)}</text>`
    + `<text x="${W - padR}" y="${H - 6}" text-anchor="end" font-size="10.5" fill="var(--sub)" font-family="var(--mono)">${dates[n - 1].slice(5)}</text>`
    + `</svg>`;
}

function _buildEtfPanel2DailyBarSvg(dates, nets, hiIdx) {
  const W = 430, H = 165, padL = 48, padR = 16, padT = 22, padB = 24;
  const pw = W - padL - padR, ph = H - padT - padB;
  const n = dates.length;
  const maxAbs = Math.max(0.5, ...nets.map(v => Math.abs(Number(v || 0)))) * 1.12;
  const yZero = padT + ph / 2;
  const step = pw / Math.max(n, 1);
  const bw = Math.max(2.5, Math.min(13, step * 0.66));

  const bars = nets.map((v, i) => {
    const cx = padL + (n <= 1 ? pw / 2 : (i / (n - 1)) * pw);
    const bh = Math.max(1.2, (Math.abs(v) / maxAbs) * (ph / 2));
    const y = v >= 0 ? (yZero - bh) : yZero;
    const col = v >= 0 ? '#e11d48' : '#059669';
    const op = i === hiIdx ? '1' : '0.82';
    return `<rect x="${(cx - bw / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="1.2" fill="${col}" opacity="${op}"/>`;
  }).join('');

  const hx = padL + (n <= 1 ? pw / 2 : (hiIdx / (n - 1)) * pw);
  return `<div class="etf-tri-hdr"><span><b>② 每日份额净申赎额（亿元）</b></span><span class="mono ${pCls(nets[hiIdx])}">${nets[hiIdx] >= 0 ? '+' : ''}${Number(nets[hiIdx] || 0).toFixed(2)}亿</span></div>`
    + `<svg viewBox="0 0 ${W} ${H}" data-etftri="1" data-vbw="${W}" data-padl="${padL}" data-padr="${padR}" class="etf-tri-svg">`
    + `<text x="${padL - 5}" y="${padT + 8}" text-anchor="end" font-size="10.5" fill="#e11d48" font-family="var(--mono)">+${maxAbs.toFixed(1)}</text>`
    + `<text x="${padL - 5}" y="${yZero + 4}" text-anchor="end" font-size="10.5" fill="var(--sub)" font-family="var(--mono)">0</text>`
    + `<text x="${padL - 5}" y="${padT + ph}" text-anchor="end" font-size="10.5" fill="#059669" font-family="var(--mono)">-${maxAbs.toFixed(1)}</text>`
    + `<line x1="${padL}" y1="${yZero.toFixed(1)}" x2="${W - padR}" y2="${yZero.toFixed(1)}" stroke="var(--border-strong,var(--border))" stroke-width="1"/>`
    + bars
    + `<line x1="${hx.toFixed(1)}" y1="${padT}" x2="${hx.toFixed(1)}" y2="${padT + ph}" stroke="var(--sub)" stroke-dasharray="2,2" stroke-width="1"/>`
    + `<text x="${padL}" y="${H - 5}" font-size="10" fill="var(--sub)" font-family="var(--mono)">${dates[0].slice(5)}</text>`
    + `<text x="${W - padR}" y="${H - 5}" text-anchor="end" font-size="10" fill="var(--sub)" font-family="var(--mono)">${dates[n - 1].slice(5)}</text>`
    + `</svg>`;
}

function _buildEtfPanel3CumAreaSvg(dates, cum10s, hiIdx) {
  const W = 430, H = 165, padL = 48, padR = 16, padT = 22, padB = 24;
  const pw = W - padL - padR, ph = H - padT - padB;
  const n = dates.length;
  const maxAbs = Math.max(1.0, ...cum10s.map(v => Math.abs(Number(v || 0)))) * 1.12;
  const yZero = padT + ph / 2;
  const xAt = i => padL + (n <= 1 ? pw / 2 : (i / (n - 1)) * pw);
  const yAt = v => yZero - (v / maxAbs) * (ph / 2);

  const pts = cum10s.map((v, i) => `${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(' ');
  const areaPts = `${xAt(0).toFixed(1)},${yZero.toFixed(1)} ${pts} ${xAt(n - 1).toFixed(1)},${yZero.toFixed(1)}`;
  const curVal = Number(cum10s[hiIdx] || 0);
  const strokeCol = curVal >= 0 ? '#e11d48' : '#059669';
  const hx = xAt(hiIdx);

  return `<div class="etf-tri-hdr"><span><b>③ 近 10 日滚动累计净申赎动量（亿元）</b></span><span class="mono ${pCls(curVal)}">${curVal >= 0 ? '+' : ''}${curVal.toFixed(2)}亿</span></div>`
    + `<svg viewBox="0 0 ${W} ${H}" data-etftri="1" data-vbw="${W}" data-padl="${padL}" data-padr="${padR}" class="etf-tri-svg">`
    + `<text x="${padL - 5}" y="${padT + 8}" text-anchor="end" font-size="10.5" fill="#e11d48" font-family="var(--mono)">+${maxAbs.toFixed(1)}</text>`
    + `<text x="${padL - 5}" y="${yZero + 4}" text-anchor="end" font-size="10.5" fill="var(--sub)" font-family="var(--mono)">0</text>`
    + `<text x="${padL - 5}" y="${padT + ph}" text-anchor="end" font-size="10.5" fill="#059669" font-family="var(--mono)">-${maxAbs.toFixed(1)}</text>`
    + `<line x1="${padL}" y1="${yZero.toFixed(1)}" x2="${W - padR}" y2="${yZero.toFixed(1)}" stroke="var(--border-strong,var(--border))" stroke-dasharray="3,2" stroke-width="1"/>`
    + `<polygon points="${areaPts}" fill="${strokeCol}" opacity="0.16"/>`
    + `<polyline points="${pts}" fill="none" stroke="${strokeCol}" stroke-width="2.2" stroke-linejoin="round"/>`
    + `<line x1="${hx.toFixed(1)}" y1="${padT}" x2="${hx.toFixed(1)}" y2="${padT + ph}" stroke="var(--sub)" stroke-dasharray="2,2" stroke-width="1"/>`
    + `<circle cx="${hx.toFixed(1)}" cy="${yAt(curVal).toFixed(1)}" r="3.8" fill="${strokeCol}" stroke="#fff" stroke-width="1.4"/>`
    + `<text x="${padL}" y="${H - 5}" font-size="10" fill="var(--sub)" font-family="var(--mono)">${dates[0].slice(5)}</text>`
    + `<text x="${W - padR}" y="${H - 5}" text-anchor="end" font-size="10" fill="var(--sub)" font-family="var(--mono)">${dates[n - 1].slice(5)}</text>`
    + `</svg>`;
}
