(function () {
  "use strict";

  var MAX_RESULTS = 150;
  var CAT_COLORS = {
    se: "var(--cat-se)",
    cen: "var(--cat-cen)",
    lin: "var(--cat-lin)",
    eq: "var(--cat-eq)",
    id: "var(--cat-id)"
  };
  var CAT_PRIORITY = { se: 60, cen: 55, lin: 20, id: 15, eq: 5 };

  var els = {
    sidebar: document.getElementById("sidebar"),
    sidebarBackdrop: document.getElementById("sidebar-backdrop"),
    docSubtitle: document.getElementById("doc-subtitle"),
    btnInstall: document.getElementById("btn-install"),
    btnQr: document.getElementById("btn-qr"),
    btnCollapse: document.getElementById("btn-collapse"),
    btnExpand: document.getElementById("btn-expand"),
    searchInput: document.getElementById("search-input"),
    btnClear: document.getElementById("btn-clear"),
    categoryFilters: document.getElementById("category-filters"),
    regionSelect: document.getElementById("region-select"),
    btnGoRegion: document.getElementById("btn-go-region"),
    resultsMeta: document.getElementById("results-meta"),
    resultsList: document.getElementById("results-list"),
    viewport: document.getElementById("viewport"),
    layerPaper: document.getElementById("layer-paper"),
    layerBase: document.getElementById("layer-base"),
    layerActive: document.getElementById("layer-active"),
    highlightBox: document.getElementById("highlight-box"),
    highlightLabel: document.getElementById("highlight-label"),
    navPill: document.getElementById("nav-pill"),
    navCatDot: document.getElementById("nav-cat-dot"),
    navTitle: document.getElementById("nav-title"),
    navRegion: document.getElementById("nav-region"),
    navCounter: document.getElementById("nav-counter"),
    btnPrev: document.getElementById("btn-prev"),
    btnNext: document.getElementById("btn-next"),
    btnCenter: document.getElementById("btn-center"),
    btnClearSel: document.getElementById("btn-clear-sel"),
    btnZoomIn: document.getElementById("btn-zoom-in"),
    btnZoomOut: document.getElementById("btn-zoom-out"),
    btnFit: document.getElementById("btn-fit"),
    zoomReadout: document.getElementById("zoom-readout"),
    errorBanner: document.getElementById("error-banner"),
    qrModal: document.getElementById("qr-modal"),
    btnQrClose: document.getElementById("btn-qr-close"),
    qrPreview: document.getElementById("qr-preview"),
    qrCanvas: document.getElementById("qr-canvas"),
    qrHint: document.getElementById("qr-hint"),
    qrUrlInput: document.getElementById("qr-url-input"),
    btnQrShare: document.getElementById("btn-qr-share"),
    btnQrDownload: document.getElementById("btn-qr-download"),
    qrCopyStatus: document.getElementById("qr-copy-status"),
    installModal: document.getElementById("install-modal"),
    btnInstallClose: document.getElementById("btn-install-close"),
    btnInstallNow: document.getElementById("btn-install-now"),
    installSteps: document.getElementById("install-steps"),
    btnInstallContinue: document.getElementById("btn-install-continue")
  };

  var DATA = window.SEN_DATA;
  if (!DATA || !DATA.items || !DATA.levels) {
    els.errorBanner.textContent =
      "No se encontró el índice del plano (data/index.js). Ejecuta ACTUALIZAR_PLANO.bat para generar el buscador.";
    els.errorBanner.classList.remove("hidden");
    els.docSubtitle.textContent = "Índice no disponible";
    return;
  }

  var META = DATA.meta;
  var CATEGORIES = DATA.categories;
  var REGIONS = DATA.regions;
  var LEVELS = DATA.levels;
  var TILE_SIZE = META.tileSize || 1024;
  var PAGE_W = META.pageWidth;
  var PAGE_H = META.pageHeight;

  function normalizeStr(str) {
    return String(str)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[-_/.,:;()]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Preprocesar índice una sola vez
  var ITEMS = new Array(DATA.items.length);
  for (var i = 0; i < DATA.items.length; i++) {
    var raw = DATA.items[i];
    ITEMS[i] = {
      idx: i,
      text: raw[0],
      norm: normalizeStr(raw[0]),
      cat: raw[1],
      reg: raw[2],
      x0: raw[3],
      y0: raw[4],
      x1: raw[5],
      y1: raw[6]
    };
  }

  // Estado UI y mapa
  var state = {
    query: "",
    activeCat: -1,
    activeReg: -1,
    matches: [],
    renderedLimit: 0,
    selectedMatchPos: -1,
    selectedItem: null
  };

  var view = {
    scale: 1,
    minScale: 0.05,
    maxScale: 20.0,
    tx: 0,
    ty: 0,
    animId: 0,
    needsRender: false
  };

  var baseTilesMounted = false;
  var activeTileCache = new Map(); // key -> { img, z, tx, ty }

  function hasTile(zIdx, tx, ty) {
    var lv = LEVELS[zIdx];
    if (!lv || tx < 0 || ty < 0 || tx >= lv.cols || ty >= lv.rows) return false;
    var hex = lv.present[ty];
    if (!hex) return false;
    var nibbleFromRight = tx >> 2;
    var charIdx = hex.length - 1 - nibbleFromRight;
    if (charIdx < 0) return false;
    var nibble = parseInt(hex.charAt(charIdx), 16);
    return ((nibble >> (tx & 3)) & 1) === 1;
  }

  function isMobileLayout() {
    return window.innerWidth <= 820;
  }

  function getViewportSize() {
    return {
      w: els.viewport.clientWidth || window.innerWidth,
      h: els.viewport.clientHeight || window.innerHeight
    };
  }

  var lastVp = { w: 0, h: 0 };

  function clampScale(s) {
    return Math.max(view.minScale, Math.min(view.maxScale, s));
  }

  function computeMinScale() {
    var vp = getViewportSize();
    return Math.max(0.03, Math.min(vp.w / PAGE_W, vp.h / PAGE_H) * 0.8);
  }

  function fitDiagram(animate) {
    var vp = getViewportSize();
    view.minScale = computeMinScale();
    // Ajustar alto cómodamente (permite ver el trazado general con buena altura)
    var s = Math.min(vp.w / PAGE_W, vp.h / PAGE_H) * 0.94;
    if (s < 0.14 && vp.h > 450) {
      // En un plano panorámico 13.6:1, encajar a ~75% del alto y centrar en la zona central o Norte si es muy angosto
      s = Math.min((vp.h * 0.85) / PAGE_H, 0.75);
    }
    var targetTx = Math.max(24, (vp.w - PAGE_W * s) / 2);
    if (PAGE_W * s > vp.w) {
      targetTx = 24; // Iniciar desde Arica (extremo norte/izquierdo)
    }
    var targetTy = (vp.h - PAGE_H * s) / 2;
    if (animate) {
      animateTo(s, targetTx, targetTy, 300);
    } else {
      cancelAnimation();
      view.scale = s;
      view.tx = targetTx;
      view.ty = targetTy;
      scheduleRender();
    }
  }

  function cancelAnimation() {
    if (view.animId) {
      cancelAnimationFrame(view.animId);
      view.animId = 0;
    }
  }

  function animateTo(targetScale, targetTx, targetTy, durationMs) {
    cancelAnimation();
    var startScale = view.scale;
    var startTx = view.tx;
    var startTy = view.ty;
    var startTime = performance.now();
    var dur = durationMs || 350;

    function step(now) {
      var t = Math.min(1, (now - startTime) / dur);
      var ease = 1 - Math.pow(1 - t, 3);
      view.scale = startScale + (targetScale - startScale) * ease;
      view.tx = startTx + (targetTx - startTx) * ease;
      view.ty = startTy + (targetTy - startTy) * ease;
      renderScene();
      if (t < 1) {
        view.animId = requestAnimationFrame(step);
      } else {
        view.animId = 0;
      }
    }
    view.animId = requestAnimationFrame(step);
  }

  function flyToBox(x0, y0, x1, y1, minZoom, maxZoom) {
    var vp = getViewportSize();
    var bw = Math.max(10, x1 - x0);
    var bh = Math.max(6, y1 - y0);
    var s = Math.min(vp.w / Math.max(bw * 6, 130), vp.h / Math.max(bh * 6, 85));
    s = Math.max(minZoom || 4.0, Math.min(maxZoom || 10.0, s));
    s = clampScale(s);
    var cx = (x0 + x1) / 2;
    var cy = (y0 + y1) / 2;
    var targetTx = vp.w / 2 - cx * s;
    var targetTy = vp.h / 2 - cy * s;
    animateTo(s, targetTx, targetTy, 340);
  }

  function flyToRegion(regId) {
    var reg = REGIONS[regId];
    if (!reg) return;
    var vp = getViewportSize();
    var rw = Math.max(100, reg.x1 - reg.x0);
    var s = Math.min((vp.w * 0.92) / rw, (vp.h * 0.9) / PAGE_H);
    s = clampScale(Math.max(s, 0.35));
    var cx = (reg.x0 + reg.x1) / 2;
    var cy = PAGE_H / 2;
    animateTo(s, vp.w / 2 - cx * s, vp.h / 2 - cy * s, 360);
  }

  function zoomAtPoint(factor, clientX, clientY) {
    cancelAnimation();
    var rect = els.viewport.getBoundingClientRect();
    var px = clientX - rect.left;
    var py = clientY - rect.top;
    var oldScale = view.scale;
    var newScale = clampScale(oldScale * factor);
    if (newScale === oldScale) return;
    var pdfX = (px - view.tx) / oldScale;
    var pdfY = (py - view.ty) / oldScale;
    view.scale = newScale;
    view.tx = px - pdfX * newScale;
    view.ty = py - pdfY * newScale;
    scheduleRender();
  }

  function pickLevelIndex(screenScale) {
    var target = screenScale * (window.devicePixelRatio || 1) * 0.85;
    for (var z = 0; z < LEVELS.length; z++) {
      if (LEVELS[z].scale >= target) return z;
    }
    return LEVELS.length - 1;
  }

  function mountBaseLayer() {
    if (baseTilesMounted) return;
    var lv = LEVELS[0];
    var frag = document.createDocumentFragment();
    for (var ty = 0; ty < lv.rows; ty++) {
      for (var tx = 0; tx < lv.cols; tx++) {
        if (!hasTile(0, tx, ty)) continue;
        var img = document.createElement("img");
        img.className = "tile-img";
        img.decoding = "async";
        img.draggable = false;
        img.src = "tiles/z0/" + tx + "_" + ty + ".png";
        img.dataset.tx = String(tx);
        img.dataset.ty = String(ty);
        frag.appendChild(img);
      }
    }
    els.layerBase.appendChild(frag);
    baseTilesMounted = true;
  }

  function positionTileImg(img, lv, tx, ty, scale, offX, offY) {
    var pdfX0 = (tx * TILE_SIZE) / lv.scale;
    var pdfY0 = (ty * TILE_SIZE) / lv.scale;
    var pdfX1 = Math.min(PAGE_W, ((tx + 1) * TILE_SIZE) / lv.scale);
    var pdfY1 = Math.min(PAGE_H, ((ty + 1) * TILE_SIZE) / lv.scale);
    var left = Math.floor(pdfX0 * scale + offX);
    var top = Math.floor(pdfY0 * scale + offY);
    var right = Math.ceil(pdfX1 * scale + offX);
    var bottom = Math.ceil(pdfY1 * scale + offY);
    img.style.left = left + "px";
    img.style.top = top + "px";
    img.style.width = Math.max(1, right - left + 1) + "px";
    img.style.height = Math.max(1, bottom - top + 1) + "px";
  }

  function scheduleRender() {
    if (!view.needsRender) {
      view.needsRender = true;
      requestAnimationFrame(renderScene);
    }
  }

  function renderScene() {
    view.needsRender = false;
    var vp = getViewportSize();
    var s = view.scale;
    var tx = view.tx;
    var ty = view.ty;

    // Fondo blanco del plano en coordenadas exactas de pantalla
    els.layerPaper.style.left = Math.floor(tx) + "px";
    els.layerPaper.style.top = Math.floor(ty) + "px";
    els.layerPaper.style.width = Math.ceil(PAGE_W * s) + "px";
    els.layerPaper.style.height = Math.ceil(PAGE_H * s) + "px";

    // Nivel base (z0) siempre posicionado en pantalla
    mountBaseLayer();
    var baseLv = LEVELS[0];
    var baseImgs = els.layerBase.children;
    for (var b = 0; b < baseImgs.length; b++) {
      var bImg = baseImgs[b];
      positionTileImg(
        bImg,
        baseLv,
        Number(bImg.dataset.tx),
        Number(bImg.dataset.ty),
        s,
        tx,
        ty
      );
    }

    // Nivel activo (z1..z4) según zoom actual
    var activeZ = pickLevelIndex(s);
    var neededKeys = new Set();
    if (activeZ > 0) {
      var lv = LEVELS[activeZ];
      var pdfLeft = Math.max(0, -tx / s);
      var pdfTop = Math.max(0, -ty / s);
      var pdfRight = Math.min(PAGE_W, (vp.w - tx) / s);
      var pdfBottom = Math.min(PAGE_H, (vp.h - ty) / s);

      if (pdfRight > pdfLeft && pdfBottom > pdfTop) {
        var colMin = Math.max(0, Math.floor((pdfLeft * lv.scale) / TILE_SIZE) - 1);
        var colMax = Math.min(lv.cols - 1, Math.floor((pdfRight * lv.scale) / TILE_SIZE) + 1);
        var rowMin = Math.max(0, Math.floor((pdfTop * lv.scale) / TILE_SIZE) - 1);
        var rowMax = Math.min(lv.rows - 1, Math.floor((pdfBottom * lv.scale) / TILE_SIZE) + 1);

        for (var r = rowMin; r <= rowMax; r++) {
          for (var c = colMin; c <= colMax; c++) {
            if (!hasTile(activeZ, c, r)) continue;
            var key = activeZ + "/" + c + "_" + r;
            neededKeys.add(key);
            var rec = activeTileCache.get(key);
            if (!rec) {
              var img = document.createElement("img");
              img.className = "tile-img";
              img.decoding = "async";
              img.draggable = false;
              img.src = "tiles/z" + activeZ + "/" + c + "_" + r + ".png";
              rec = { img: img, z: activeZ, tx: c, ty: r };
              activeTileCache.set(key, rec);
              els.layerActive.appendChild(img);
            }
            positionTileImg(rec.img, lv, c, r, s, tx, ty);
          }
        }
      }
    }

    // Podar mosaicos fuera de pantalla (manteniendo el nivel previo mientras cargan los nuevos)
    var allActiveReady = true;
    neededKeys.forEach(function (k) {
      var r = activeTileCache.get(k);
      if (r && !r.img.complete) allActiveReady = false;
    });

    activeTileCache.forEach(function (rec, key) {
      if (neededKeys.has(key)) return;
      if (rec.z === activeZ || allActiveReady || activeTileCache.size > 90) {
        if (rec.img.parentNode) rec.img.parentNode.removeChild(rec.img);
        activeTileCache.delete(key);
      } else {
        // Mantener visible temporalmente durante la transición de zoom
        positionTileImg(rec.img, LEVELS[rec.z], rec.tx, rec.ty, s, tx, ty);
      }
    });

    // Posicionar resaltado del elemento seleccionado
    if (state.selectedItem) {
      var it = state.selectedItem;
      var pad = 5;
      var hx = it.x0 * s + tx - pad;
      var hy = it.y0 * s + ty - pad;
      var hw = Math.max(14, (it.x1 - it.x0) * s + pad * 2);
      var hh = Math.max(12, (it.y1 - it.y0) * s + pad * 2);
      els.highlightBox.style.left = hx + "px";
      els.highlightBox.style.top = hy + "px";
      els.highlightBox.style.width = hw + "px";
      els.highlightBox.style.height = hh + "px";
      els.highlightBox.classList.remove("hidden");
    } else {
      els.highlightBox.classList.add("hidden");
    }

    els.zoomReadout.textContent = s.toFixed(s >= 10 ? 0 : 1) + "x";
  }

  // Búsqueda y ranking
  function runSearch() {
    var rawQuery = els.searchInput.value;
    state.query = rawQuery;
    els.btnClear.classList.toggle("hidden", rawQuery.length === 0);

    var normQ = normalizeStr(rawQuery);
    var tokens = normQ ? normQ.split(" ") : [];
    var regFilter = state.activeReg;
    var catFilter = state.activeCat;

    var catCounts = new Array(CATEGORIES.length).fill(0);
    var totalAcrossCats = 0;
    var scored = [];

    for (var i = 0; i < ITEMS.length; i++) {
      var it = ITEMS[i];
      if (regFilter !== -1 && it.reg !== regFilter) continue;

      if (tokens.length > 0) {
        var matchedAll = true;
        for (var t = 0; t < tokens.length; t++) {
          if (it.norm.indexOf(tokens[t]) === -1) {
            matchedAll = false;
            break;
          }
        }
        if (!matchedAll) continue;
      }

      catCounts[it.cat]++;
      totalAcrossCats++;

      if (catFilter !== -1 && it.cat !== catFilter) continue;

      var score = CAT_PRIORITY[CATEGORIES[it.cat].id] || 0;
      if (tokens.length > 0) {
        if (it.norm === normQ) {
          score += 1000;
        } else if (it.norm.indexOf(normQ) === 0) {
          score += 500;
        } else {
          var allWordStart = true;
          for (var w = 0; w < tokens.length; w++) {
            var pos = it.norm.indexOf(tokens[w]);
            if (pos > 0 && it.norm.charAt(pos - 1) !== " ") {
              allWordStart = false;
              break;
            }
          }
          score += allWordStart ? 250 : 100;
        }
        score -= Math.min(40, it.norm.length * 0.4);
      }
      scored.push({ item: it, score: score });
    }

    if (tokens.length > 0) {
      scored.sort(function (a, b) {
        if (b.score !== a.score) return b.score - a.score;
        return a.item.text.localeCompare(b.item.text, "es");
      });
    }

    state.matches = new Array(scored.length);
    for (var m = 0; m < scored.length; m++) {
      state.matches[m] = scored[m].item;
    }

    updateCategoryCounts(totalAcrossCats, catCounts);
    renderResultsList(tokens);
  }

  function highlightTokensHtml(text, tokens) {
    if (!tokens || tokens.length === 0) return escapeHtml(text);
    // Construir regex tolerante a tildes sobre texto original
    var escapedTokens = [];
    for (var i = 0; i < tokens.length; i++) {
      if (tokens[i].length < 1) continue;
      var pat = "";
      for (var c = 0; c < tokens[i].length; c++) {
        var ch = tokens[i].charAt(c);
        if (ch === "a") pat += "[aáäà]";
        else if (ch === "e") pat += "[eéëè]";
        else if (ch === "i") pat += "[iíïì]";
        else if (ch === "o") pat += "[oóöò]";
        else if (ch === "u") pat += "[uúüù]";
        else if (ch === "n") pat += "[nñ]";
        else pat += ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      }
      escapedTokens.push(pat);
    }
    if (escapedTokens.length === 0) return escapeHtml(text);
    var rx = new RegExp("(" + escapedTokens.join("|") + ")", "gi");
    var parts = text.split(rx);
    var out = "";
    for (var p = 0; p < parts.length; p++) {
      if (!parts[p]) continue;
      if (p % 2 === 1) {
        out += "<mark>" + escapeHtml(parts[p]) + "</mark>";
      } else {
        out += escapeHtml(parts[p]);
      }
    }
    return out;
  }

  function renderCategoryChips() {
    var frag = document.createDocumentFragment();
    var allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.className = "cat-chip active";
    allBtn.dataset.cat = "-1";
    allBtn.innerHTML =
      '<span class="cat-dot" style="background:var(--cat-all)"></span>' +
      '<span>Todas</span><span class="cat-count" id="cnt-all"></span>';
    frag.appendChild(allBtn);

    for (var i = 0; i < CATEGORIES.length; i++) {
      var cat = CATEGORIES[i];
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cat-chip";
      btn.dataset.cat = String(i);
      btn.innerHTML =
        '<span class="cat-dot" style="background:' +
        (CAT_COLORS[cat.id] || "#94a3b8") +
        '"></span><span>' +
        escapeHtml(cat.label) +
        '</span><span class="cat-count" id="cnt-' +
        i +
        '"></span>';
      frag.appendChild(btn);
    }
    els.categoryFilters.appendChild(frag);
  }

  function updateCategoryCounts(total, counts) {
    var allEl = document.getElementById("cnt-all");
    if (allEl) allEl.textContent = "(" + total.toLocaleString("es-CL") + ")";
    for (var i = 0; i < counts.length; i++) {
      var el = document.getElementById("cnt-" + i);
      if (el) el.textContent = "(" + counts[i].toLocaleString("es-CL") + ")";
    }
  }

  function renderResultsList(tokens) {
    var list = els.resultsList;
    list.innerHTML = "";
    var total = state.matches.length;
    var limit = Math.min(total, MAX_RESULTS);
    state.renderedLimit = limit;

    if (total === 0) {
      els.resultsMeta.textContent = "0 resultados";
      list.innerHTML =
        '<div class="empty-state">No se encontraron coincidencias.<br>Prueba con otra palabra, quita filtros o revisa el código ID.</div>';
      return;
    }

    els.resultsMeta.textContent =
      total > limit
        ? "Mostrando " + limit + " de " + total.toLocaleString("es-CL") + " resultados"
        : total.toLocaleString("es-CL") + (total === 1 ? " resultado" : " resultados");

    var frag = document.createDocumentFragment();
    for (var i = 0; i < limit; i++) {
      var it = state.matches[i];
      var cat = CATEGORIES[it.cat];
      var reg = REGIONS[it.reg];
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "result-item";
      btn.setAttribute("role", "option");
      btn.dataset.pos = String(i);
      if (state.selectedItem && state.selectedItem.idx === it.idx) {
        btn.classList.add("selected");
        state.selectedMatchPos = i;
      }
      btn.innerHTML =
        '<div class="result-top">' +
        '<span class="cat-dot" style="background:' +
        (CAT_COLORS[cat.id] || "#94a3b8") +
        '"></span>' +
        '<span class="result-title">' +
        highlightTokensHtml(it.text, tokens) +
        "</span></div>" +
        '<div class="result-sub"><span>' +
        escapeHtml(cat.label) +
        "</span><span>" +
        escapeHtml(reg ? reg.name : "") +
        "</span></div>";
      frag.appendChild(btn);
    }
    list.appendChild(frag);
  }

  function selectMatch(pos, shouldFly) {
    if (pos < 0 || pos >= state.matches.length) return;
    var item = state.matches[pos];
    state.selectedMatchPos = pos;
    state.selectedItem = item;

    // Resaltar en la lista
    var prev = els.resultsList.querySelector(".result-item.selected");
    if (prev) prev.classList.remove("selected");
    var curr = els.resultsList.querySelector('.result-item[data-pos="' + pos + '"]');
    if (curr) {
      curr.classList.add("selected");
      curr.scrollIntoView({ block: "nearest" });
    }

    // Actualizar barra flotante
    var cat = CATEGORIES[item.cat];
    var reg = REGIONS[item.reg];
    els.navCatDot.style.background = CAT_COLORS[cat.id] || "#94a3b8";
    els.navTitle.textContent = item.text;
    els.navRegion.textContent = reg ? reg.name : "";
    els.navCounter.textContent = pos + 1 + " / " + state.matches.length;
    els.highlightLabel.textContent = item.text;
    els.navPill.classList.remove("hidden");

    if (shouldFly !== false) {
      if (isMobileLayout() && !els.sidebar.classList.contains("collapsed")) {
        toggleSidebar(true);
      }
      flyToBox(item.x0, item.y0, item.x1, item.y1, 4.5, 10.0);
    } else {
      scheduleRender();
    }
  }

  function clearSelection() {
    state.selectedItem = null;
    state.selectedMatchPos = -1;
    var prev = els.resultsList.querySelector(".result-item.selected");
    if (prev) prev.classList.remove("selected");
    els.navPill.classList.add("hidden");
    scheduleRender();
  }

  function stepMatch(delta) {
    if (state.matches.length === 0) return;
    var maxNav = state.matches.length;
    var nextPos =
      state.selectedMatchPos === -1
        ? 0
        : (state.selectedMatchPos + delta + maxNav) % maxNav;
    // Si está fuera del límite renderizado, asegurar foco visual y zoom
    selectMatch(nextPos, true);
  }

  // Inicializar UI
  els.docSubtitle.textContent =
    META.pdfName + " · " + META.totalItems.toLocaleString("es-CL") + " elementos";
  renderCategoryChips();

  var regFrag = document.createDocumentFragment();
  for (var r = 0; r < REGIONS.length; r++) {
    var opt = document.createElement("option");
    opt.value = String(REGIONS[r].id);
    opt.textContent = REGIONS[r].name;
    regFrag.appendChild(opt);
  }
  els.regionSelect.appendChild(regFrag);

  // Eventos de búsqueda y filtros
  var searchTimer = 0;
  els.searchInput.addEventListener("input", function () {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(runSearch, 45);
  });

  els.btnClear.addEventListener("click", function () {
    els.searchInput.value = "";
    runSearch();
    els.searchInput.focus();
  });

  els.categoryFilters.addEventListener("click", function (ev) {
    var btn = ev.target.closest(".cat-chip");
    if (!btn) return;
    var catVal = Number(btn.dataset.cat);
    state.activeCat = catVal;
    var chips = els.categoryFilters.querySelectorAll(".cat-chip");
    for (var i = 0; i < chips.length; i++) {
      chips[i].classList.toggle("active", chips[i] === btn);
    }
    runSearch();
  });

  els.regionSelect.addEventListener("change", function () {
    state.activeReg = Number(els.regionSelect.value);
    runSearch();
    if (state.activeReg !== -1 && !els.searchInput.value.trim()) {
      if (isMobileLayout()) toggleSidebar(true);
      flyToRegion(state.activeReg);
    }
  });

  els.btnGoRegion.addEventListener("click", function () {
    var regVal = Number(els.regionSelect.value);
    if (isMobileLayout()) toggleSidebar(true);
    if (regVal === -1) {
      fitDiagram(true);
    } else {
      flyToRegion(regVal);
    }
  });

  els.resultsList.addEventListener("click", function (ev) {
    var row = ev.target.closest(".result-item");
    if (!row) return;
    selectMatch(Number(row.dataset.pos), true);
  });

  // Navegación flotante y sidebar
  els.btnPrev.addEventListener("click", function () {
    stepMatch(-1);
  });
  els.btnNext.addEventListener("click", function () {
    stepMatch(1);
  });
  els.btnCenter.addEventListener("click", function () {
    if (state.selectedItem) {
      var it = state.selectedItem;
      flyToBox(it.x0, it.y0, it.x1, it.y1, 4.5, 10.0);
    }
  });
  els.btnClearSel.addEventListener("click", clearSelection);

  function syncSidebarBackdrop() {
    var isOpen = !els.sidebar.classList.contains("collapsed");
    els.sidebarBackdrop.classList.toggle("hidden", !(isOpen && isMobileLayout()));
  }

  function toggleSidebar(collapse) {
    var willCollapse =
      typeof collapse === "boolean"
        ? collapse
        : !els.sidebar.classList.contains("collapsed");
    els.sidebar.classList.toggle("collapsed", willCollapse);
    els.btnExpand.classList.toggle("hidden", !willCollapse);
    syncSidebarBackdrop();
    setTimeout(scheduleRender, 210);
  }

  els.sidebarBackdrop.addEventListener("click", function () {
    toggleSidebar(true);
  });

  els.btnCollapse.addEventListener("click", function () {
    toggleSidebar(true);
  });
  els.btnExpand.addEventListener("click", function () {
    toggleSidebar(false);
    if (!isMobileLayout()) els.searchInput.focus();
  });

  // Controles de zoom
  els.btnZoomIn.addEventListener("click", function () {
    var rect = els.viewport.getBoundingClientRect();
    zoomAtPoint(1.5, rect.left + rect.width / 2, rect.top + rect.height / 2);
  });
  els.btnZoomOut.addEventListener("click", function () {
    var rect = els.viewport.getBoundingClientRect();
    zoomAtPoint(1 / 1.5, rect.left + rect.width / 2, rect.top + rect.height / 2);
  });
  els.btnFit.addEventListener("click", function () {
    fitDiagram(true);
  });

  // Pan & Zoom con mouse y táctil
  var pointers = new Map();
  var dragStart = null;
  var pinchStart = null;

  els.viewport.addEventListener("pointerdown", function (ev) {
    if (ev.target.closest(".zoom-controls, .nav-pill, .floating-expand")) return;
    cancelAnimation();
    els.viewport.setPointerCapture(ev.pointerId);
    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });

    if (pointers.size === 1) {
      els.viewport.classList.add("dragging");
      dragStart = { x: ev.clientX, y: ev.clientY, tx: view.tx, ty: view.ty };
      pinchStart = null;
    } else if (pointers.size === 2) {
      var pts = Array.from(pointers.values());
      var dx = pts[1].x - pts[0].x;
      var dy = pts[1].y - pts[0].y;
      var rect = els.viewport.getBoundingClientRect();
      var midX = (pts[0].x + pts[1].x) / 2 - rect.left;
      var midY = (pts[0].y + pts[1].y) / 2 - rect.top;
      pinchStart = {
        dist: Math.hypot(dx, dy) || 1,
        scale: view.scale,
        pdfX: (midX - view.tx) / view.scale,
        pdfY: (midY - view.ty) / view.scale
      };
      dragStart = null;
    }
  });

  els.viewport.addEventListener("pointermove", function (ev) {
    if (!pointers.has(ev.pointerId)) return;
    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });

    if (pointers.size === 1 && dragStart) {
      view.tx = dragStart.tx + (ev.clientX - dragStart.x);
      view.ty = dragStart.ty + (ev.clientY - dragStart.y);
      scheduleRender();
    } else if (pointers.size === 2 && pinchStart) {
      var pts = Array.from(pointers.values());
      var dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      var rect = els.viewport.getBoundingClientRect();
      var midX = (pts[0].x + pts[1].x) / 2 - rect.left;
      var midY = (pts[0].y + pts[1].y) / 2 - rect.top;
      var newScale = clampScale(pinchStart.scale * (dist / pinchStart.dist));
      view.scale = newScale;
      view.tx = midX - pinchStart.pdfX * newScale;
      view.ty = midY - pinchStart.pdfY * newScale;
      scheduleRender();
    }
  });

  function endPointer(ev) {
    pointers.delete(ev.pointerId);
    if (pointers.size === 0) {
      dragStart = null;
      pinchStart = null;
      els.viewport.classList.remove("dragging");
    }
  }

  els.viewport.addEventListener("pointerup", endPointer);
  els.viewport.addEventListener("pointercancel", endPointer);

  els.viewport.addEventListener(
    "wheel",
    function (ev) {
      ev.preventDefault();
      var factor = ev.deltaY < 0 ? 1.18 : 1 / 1.18;
      zoomAtPoint(factor, ev.clientX, ev.clientY);
    },
    { passive: false }
  );

  els.viewport.addEventListener("dblclick", function (ev) {
    if (ev.target.closest(".zoom-controls, .nav-pill, .floating-expand")) return;
    zoomAtPoint(2.0, ev.clientX, ev.clientY);
  });

  // Atajos de teclado
  document.addEventListener("keydown", function (ev) {
    var activeEl = document.activeElement;
    var inSearch = activeEl === els.searchInput;

    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") {
      ev.preventDefault();
      if (els.sidebar.classList.contains("collapsed")) toggleSidebar(false);
      els.searchInput.focus();
      els.searchInput.select();
      return;
    }

    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "b") {
      ev.preventDefault();
      toggleSidebar();
      return;
    }

    if (ev.key === "/" && !inSearch && (!activeEl || activeEl.tagName !== "SELECT")) {
      ev.preventDefault();
      if (els.sidebar.classList.contains("collapsed")) toggleSidebar(false);
      els.searchInput.focus();
      els.searchInput.select();
      return;
    }

    if (ev.key === "F3") {
      ev.preventDefault();
      stepMatch(ev.shiftKey ? -1 : 1);
      return;
    }

    if (ev.key === "Escape") {
      if (!els.qrModal.classList.contains("hidden")) {
        closeQrModal();
      } else if (!els.installModal.classList.contains("hidden")) {
        closeInstallModal();
      } else if (inSearch && els.searchInput.value) {
        els.searchInput.value = "";
        runSearch();
      } else if (state.selectedItem) {
        clearSelection();
      } else if (inSearch) {
        els.searchInput.blur();
      }
      return;
    }

    if (inSearch || (activeEl && activeEl.closest && activeEl.closest("#results-list"))) {
      if (ev.key === "ArrowDown") {
        ev.preventDefault();
        var maxIdx = Math.min(state.matches.length, state.renderedLimit) - 1;
        if (maxIdx >= 0) {
          var next = state.selectedMatchPos < 0 ? 0 : Math.min(maxIdx, state.selectedMatchPos + 1);
          selectMatch(next, false);
        }
      } else if (ev.key === "ArrowUp") {
        ev.preventDefault();
        if (state.matches.length > 0) {
          var prev = state.selectedMatchPos <= 0 ? 0 : state.selectedMatchPos - 1;
          selectMatch(prev, false);
        }
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        if (state.selectedMatchPos >= 0) {
          selectMatch(state.selectedMatchPos, true);
        } else if (state.matches.length > 0) {
          selectMatch(0, true);
        }
      }
    }
  });

  // Modal QR para compartir e instalar en celular
  function buildShareUrl(rawUrl) {
    var clean = (rawUrl || "").trim();
    if (!clean) return "";
    if (!/^https?:\/\//i.test(clean)) return clean;
    try {
      var u = new URL(clean);
      u.searchParams.set("instalar", "1");
      return u.toString();
    } catch (e) {
      return clean.indexOf("instalar=") === -1
        ? clean + (clean.indexOf("?") === -1 ? "?" : "&") + "instalar=1"
        : clean;
    }
  }

  function showCopyStatus(msg) {
    els.qrCopyStatus.textContent = msg;
    els.qrCopyStatus.classList.remove("hidden");
    setTimeout(function () {
      els.qrCopyStatus.classList.add("hidden");
    }, 2400);
  }

  function renderQrPreview() {
    var raw = (els.qrUrlInput.value || "").trim();
    var shareUrl = buildShareUrl(raw);
    if (!shareUrl) {
      els.qrPreview.innerHTML =
        '<div class="qr-preview-empty">Ingresa un enlace <strong>http://</strong> o <strong>https://</strong> para generar el código QR.</div>';
      els.btnQrDownload.disabled = true;
      els.btnQrShare.disabled = true;
      return;
    }
    try {
      els.qrPreview.innerHTML = window.SEN_QR.toSvg(shareUrl, 4);
      els.btnQrDownload.disabled = false;
      els.btnQrShare.disabled = false;
    } catch (err) {
      els.qrPreview.innerHTML =
        '<div class="qr-preview-empty">' + escapeHtml(err.message || "Enlace inválido para QR.") + "</div>";
      els.btnQrDownload.disabled = true;
      els.btnQrShare.disabled = true;
    }
  }

  function openQrModal() {
    var isHttp = location.protocol === "http:" || location.protocol === "https:";
    if (isHttp) {
      els.qrUrlInput.value = buildShareUrl(location.origin + location.pathname);
      els.qrHint.textContent =
        "Escanea este QR con tu celular para abrir directamente el asistente de instalación.";
    } else {
      if (!els.qrUrlInput.value) els.qrUrlInput.value = "";
      els.qrHint.innerHTML =
        "Estás abriendo un archivo local (<code>file://</code>). Para compartir e instalar en celular ejecuta <strong>COMPARTIR_EN_CELULAR.bat</strong> o pega aquí tu enlace publicado.";
    }
    els.btnQrShare.textContent = typeof navigator.share === "function" ? "Compartir" : "Copiar enlace";
    els.qrCopyStatus.classList.add("hidden");
    renderQrPreview();
    els.qrModal.classList.remove("hidden");
  }

  function closeQrModal() {
    els.qrModal.classList.add("hidden");
  }

  els.btnQr.addEventListener("click", openQrModal);
  els.btnQrClose.addEventListener("click", closeQrModal);
  els.qrModal.addEventListener("click", function (ev) {
    if (ev.target === els.qrModal) closeQrModal();
  });
  els.qrUrlInput.addEventListener("input", renderQrPreview);
  els.btnQrShare.addEventListener("click", function () {
    var shareUrl = buildShareUrl(els.qrUrlInput.value);
    if (!shareUrl) return;
    if (typeof navigator.share === "function") {
      navigator
        .share({
          title: "Buscador SEN v 1.00",
          text: "Instala el Buscador SEN (Diagrama Unilineal) en tu celular:",
          url: shareUrl
        })
        .catch(function () {});
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(shareUrl)
        .then(function () {
          showCopyStatus("Enlace de instalación copiado");
        })
        .catch(function () {
          els.qrUrlInput.select();
          document.execCommand("copy");
          showCopyStatus("Enlace de instalación copiado");
        });
    } else {
      els.qrUrlInput.select();
      document.execCommand("copy");
      showCopyStatus("Enlace de instalación copiado");
    }
  });
  els.btnQrDownload.addEventListener("click", function () {
    var shareUrl = buildShareUrl(els.qrUrlInput.value);
    if (!shareUrl || !window.SEN_QR) return;
    window.SEN_QR.drawCanvas(els.qrCanvas, shareUrl, 420, 4);
    var link = document.createElement("a");
    link.download = "QR_Buscador_SEN.png";
    link.href = els.qrCanvas.toDataURL("image/png");
    link.click();
  });

  // Flujo dedicado de instalación al llegar desde el QR (?instalar=1)
  function renderInstallSteps() {
    var ua = navigator.userAgent || "";
    var isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    var isAndroid = /Android/i.test(ua);
    if (isIos) {
      els.installSteps.innerHTML =
        '<div class="install-steps-title">Cómo instalar en iPhone / iPad (Safari):</div>' +
        "<ol>" +
        "<li>Toca el botón <strong>Compartir</strong> (cuadro con flecha ↑ abajo).</li>" +
        "<li>Desliza y selecciona <strong>Agregar a inicio</strong>.</li>" +
        "<li>Pulsa <strong>Agregar</strong> arriba a la derecha.</li>" +
        "</ol>";
    } else if (isAndroid) {
      els.installSteps.innerHTML =
        '<div class="install-steps-title">Cómo instalar en Android (Chrome):</div>' +
        "<ol>" +
        '<li>Si aparece el botón azul arriba, pulsa <strong>Instalar aplicación ahora</strong>.</li>' +
        "<li>O abre el menú <strong>⋮</strong> (arriba a la derecha) → <strong>Agregar a la pantalla principal / Instalar aplicación</strong>.</li>" +
        "</ol>";
    } else {
      els.installSteps.innerHTML =
        '<div class="install-steps-title">Cómo instalar en este navegador:</div>' +
        "<ol>" +
        '<li>Pulsa <strong>Instalar aplicación ahora</strong> si aparece arriba, o el ícono de instalación en la barra de direcciones.</li>' +
        "<li>En celular, escanea el QR con la cámara para instalarlo en tu pantalla de inicio.</li>" +
        "</ol>";
    }
  }

  function closeInstallModal() {
    els.installModal.classList.add("hidden");
    if (
      (location.protocol === "http:" || location.protocol === "https:") &&
      window.history &&
      window.history.replaceState &&
      location.search.indexOf("instalar=") !== -1
    ) {
      try {
        var cleanUrl = new URL(location.href);
        cleanUrl.searchParams.delete("instalar");
        window.history.replaceState(null, "", cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
      } catch (e) {}
    }
  }

  function triggerNativeInstall() {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    deferredInstallPrompt.userChoice.finally(function () {
      deferredInstallPrompt = null;
      els.btnInstall.classList.add("hidden");
      els.btnInstallNow.classList.add("hidden");
    });
  }

  els.btnInstallClose.addEventListener("click", closeInstallModal);
  els.btnInstallContinue.addEventListener("click", closeInstallModal);
  els.btnInstallNow.addEventListener("click", triggerNativeInstall);
  els.installModal.addEventListener("click", function (ev) {
    if (ev.target === els.installModal) closeInstallModal();
  });

  // PWA: Service Worker + botón Instalar
  var deferredInstallPrompt = null;
  if (
    "serviceWorker" in navigator &&
    (location.protocol === "https:" ||
      location.hostname === "localhost" ||
      location.hostname === "127.0.0.1")
  ) {
    navigator.serviceWorker.register("./sw.js").catch(function () {});
  }

  window.addEventListener("beforeinstallprompt", function (ev) {
    ev.preventDefault();
    deferredInstallPrompt = ev;
    els.btnInstall.classList.remove("hidden");
    els.btnInstallNow.classList.remove("hidden");
  });

  els.btnInstall.addEventListener("click", triggerNativeInstall);

  window.addEventListener("appinstalled", function () {
    deferredInstallPrompt = null;
    els.btnInstall.classList.add("hidden");
    els.btnInstallNow.classList.add("hidden");
    closeInstallModal();
  });

  var isStandalone =
    (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
    window.navigator.standalone === true;
  var wantsInstall = false;
  try {
    wantsInstall = new URLSearchParams(location.search).get("instalar") === "1";
  } catch (e) {}
  if (wantsInstall && !isStandalone) {
    renderInstallSteps();
    els.installModal.classList.remove("hidden");
  }

  function handleViewportResize() {
    var newVp = getViewportSize();
    if (lastVp.w > 0 && lastVp.h > 0 && (newVp.w !== lastVp.w || newVp.h !== lastVp.h)) {
      var centerPdfX = (lastVp.w / 2 - view.tx) / view.scale;
      var centerPdfY = (lastVp.h / 2 - view.ty) / view.scale;
      view.minScale = computeMinScale();
      view.scale = clampScale(view.scale);
      view.tx = newVp.w / 2 - centerPdfX * view.scale;
      view.ty = newVp.h / 2 - centerPdfY * view.scale;
    } else {
      view.minScale = computeMinScale();
    }
    lastVp = newVp;
    syncSidebarBackdrop();
    scheduleRender();
  }

  window.addEventListener("resize", handleViewportResize);
  window.addEventListener("orientationchange", function () {
    setTimeout(handleViewportResize, 120);
  });

  // Arranque
  runSearch();
  fitDiagram(false);
  lastVp = getViewportSize();
  syncSidebarBackdrop();
  if (!isMobileLayout()) {
    els.searchInput.focus();
  }
})();
