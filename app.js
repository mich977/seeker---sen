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
    enclosureSvg: document.getElementById("enclosure-svg"),
    enclosureGlow: document.getElementById("enclosure-glow"),
    enclosurePoly: document.getElementById("enclosure-poly"),
    enclosureBadge: document.getElementById("enclosure-badge"),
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
    btnInstallContinue: document.getElementById("btn-install-continue"),
    chilePanel: document.getElementById("chile-panel"),
    chileBackdrop: document.getElementById("chile-backdrop"),
    btnChileToggle: document.getElementById("btn-chile-toggle"),
    btnChileExpand: document.getElementById("btn-chile-expand"),
    chileRegionLabel: document.getElementById("chile-region-label"),
    btnChileAll: document.getElementById("btn-chile-all"),
    chileMapWrap: document.getElementById("chile-map-wrap"),
    tabSearch: document.getElementById("tab-search"),
    tabEnel: document.getElementById("tab-enel"),
    enelTabBadge: document.getElementById("enel-tab-badge"),
    paneSearch: document.getElementById("pane-search"),
    paneEnel: document.getElementById("pane-enel"),
    enelFilterInput: document.getElementById("enel-filter-input"),
    btnEnelClear: document.getElementById("btn-enel-clear"),
    enelTree: document.getElementById("enel-tree"),
    btnSaveBookmark: document.getElementById("btn-save-bookmark"),
    bookmarkForm: document.getElementById("bookmark-form"),
    bookmarkNameInput: document.getElementById("bookmark-name-input"),
    btnBookmarkConfirm: document.getElementById("btn-bookmark-confirm"),
    btnBookmarkCancel: document.getElementById("btn-bookmark-cancel"),
    bookmarksList: document.getElementById("bookmarks-list")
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

  var ENCLOSURES = [];
  if (Array.isArray(DATA.enclosures)) {
    for (var eIdx = 0; eIdx < DATA.enclosures.length; eIdx++) {
      var rawEnc = DATA.enclosures[eIdx];
      ENCLOSURES.push({
        x0: rawEnc[0],
        y0: rawEnc[1],
        x1: rawEnc[2],
        y1: rawEnc[3],
        poly: rawEnc[4] || null,
        se: rawEnc[5] || ""
      });
    }
  }

  var TECH_ID_TO_CODE = {
    solar: "s",
    eolica: "e",
    hidro: "h",
    termica: "t",
    geotermia: "g",
    bess: "b",
    pmgd: "p"
  };

  var ICON_COLORS = {
    se: "#f97316",
    s: "#f59e0b",
    e: "#38bdf8",
    h: "#3b82f6",
    t: "#ef4444",
    g: "#a855f7",
    b: "#10b981",
    p: "#fbbf24"
  };

  var ASSET_SVGS = {
    e: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 11v10"/><path d="M9 21h6"/><circle cx="12" cy="10" r="1.5" fill="currentColor"/><path d="M12 10l-1.3-7.2a1.3 1.3 0 0 1 2.6 0z" fill="currentColor" stroke="none"/><path d="M12 10l-6.8 2.4a1.3 1.3 0 0 0 1.3 2.3z" fill="currentColor" stroke="none"/><path d="M12 10l5.5 4.7a1.3 1.3 0 0 0 1.3-2.3z" fill="currentColor" stroke="none"/></svg>',
    s: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="4 6 20 6 22 15 2 15" fill="currentColor" fill-opacity="0.18"/><line x1="8" y1="6" x2="7" y2="15"/><line x1="12" y1="6" x2="12" y2="15"/><line x1="16" y1="6" x2="17" y2="15"/><line x1="3" y1="10.5" x2="21" y2="10.5"/><line x1="12" y1="15" x2="12" y2="20"/><line x1="8" y1="20" x2="16" y2="20"/></svg>',
    p: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="7 9 17 9 18.5 15.5 5.5 15.5" fill="currentColor" fill-opacity="0.18"/><line x1="12" y1="9" x2="12" y2="15.5"/><line x1="6.3" y1="12.2" x2="17.7" y2="12.2"/><line x1="12" y1="15.5" x2="12" y2="19.5"/><line x1="9.5" y1="19.5" x2="14.5" y2="19.5"/></svg>',
    t: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21V11l5 3v-3l5 3v-2h3V7h4v14H3z" fill="currentColor" fill-opacity="0.16"/><path d="M16.5 4.2c.8-.9 2-.9 2.8-.2.6.5 1.4.4 2-.2"/><line x1="6.5" y1="17" x2="9.5" y2="17"/></svg>',
    h: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 5 9 5 13 18 3 18" fill="currentColor" fill-opacity="0.2"/><path d="M10 8c3 0 4.5 2.5 5 8"/><path d="M11 12c2.5 0 4 2 4.5 5"/><path d="M2 20c2-1.2 4-1.2 6 0s4 1.2 6 0 4-1.2 6 0"/></svg>',
    b: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="5" width="12" height="16" rx="2" fill="currentColor" fill-opacity="0.16"/><path d="M10 2.5h4"/><polygon points="13 8.5 9.5 13.5 12.2 13.5 11 17.5 14.5 12.5 11.8 12.5" fill="currentColor" stroke="none"/></svg>',
    g: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="14" x2="21" y2="14"/><path d="M10.5 14v7.5h3V14" fill="currentColor" fill-opacity="0.2"/><path d="M9 11c-1.2-1.8 1-3.5 0-5.5"/><path d="M12 11c-1.2-2 1-4 0-6.5"/><path d="M15 11c-1.2-1.8 1-3.5 0-5.5"/></svg>',
    se: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M7 21l4-18h2l4 18"/><line x1="4" y1="8" x2="20" y2="8"/><line x1="6" y1="13" x2="18" y2="13"/><line x1="8.5" y1="16" x2="15.5" y2="16"/><path d="M2 10.5c.8-.8 1.5-1.6 2-2.5"/><path d="M22 10.5c-.8-.8-1.5-1.6-2-2.5"/><path d="M4 15.2c.8-.7 1.4-1.4 2-2.2"/><path d="M20 15.2c-.8-.7-1.4-1.4-2-2.2"/></svg>'
  };

  function getAssetIconHtml(iconKey, fallbackColor) {
    var svg = iconKey ? ASSET_SVGS[iconKey] : "";
    var col = ICON_COLORS[iconKey] || fallbackColor || "#94a3b8";
    if (svg) {
      return '<span class="asset-icon" style="color:' + escapeHtml(col) + '" aria-hidden="true">' + svg + "</span>";
    }
    return '<span class="cat-dot" style="background:' + escapeHtml(col) + '"></span>';
  }

  function getItemIconKey(item) {
    if (!item) return "";
    if (item.cat === 0) return "se";
    if (item.tech && ASSET_SVGS[item.tech]) return item.tech;
    if (item.enelTech) {
      var low = normalizeStr(item.enelTech);
      if (low.indexOf("solar") !== -1) return "s";
      if (low.indexOf("eol") !== -1) return "e";
      if (low.indexOf("hidro") !== -1) return "h";
      if (low.indexOf("term") !== -1) return "t";
      if (low.indexOf("geot") !== -1) return "g";
      if (low.indexOf("bess") !== -1) return "b";
      if (low.indexOf("pmgd") !== -1) return "p";
    }
    return "";
  }

  // Preprocesar índice una sola vez
  var ITEMS = new Array(DATA.items.length);
  for (var i = 0; i < DATA.items.length; i++) {
    var raw = DATA.items[i];
    var baseNorm = normalizeStr(raw[0]);
    ITEMS[i] = {
      idx: i,
      text: raw[0],
      norm: baseNorm,
      searchNorm: baseNorm,
      cat: raw[1],
      reg: raw[2],
      x0: raw[3],
      y0: raw[4],
      x1: raw[5],
      y1: raw[6],
      enc: raw.length > 7 && raw[7] !== null && raw[7] !== undefined ? raw[7] : -1,
      tech: raw.length > 8 && raw[8] ? raw[8] : "",
      geo: raw.length > 9 && Array.isArray(raw[9]) ? raw[9] : null,
      isEnel: false,
      enelTech: "",
      enelSub: "",
      se: ""
    };
  }

  function stripSePrefix(normStr) {
    return normStr.replace(/^s e\s+/, "").trim();
  }

  function mergeEnelIntoItems() {
    var enelData = DATA.enel;
    if (!enelData) return;
    var baseCount = ITEMS.length;

    function integrateEntry(entry, targetCat, techLabel, techCode) {
      var enNorm = normalizeStr(entry.name);
      if (!enNorm) return;
      var enNoSe = stripSePrefix(enNorm);
      var cx = (entry.x0 + entry.x1) / 2;
      var cy = (entry.y0 + entry.y1) / 2;
      var maxDist = targetCat === 0 ? 35 : 30;

      var matched = null;
      for (var j = 0; j < baseCount; j++) {
        var it = ITEMS[j];
        if (it.cat !== 0 && it.cat !== 1) continue;
        var icx = (it.x0 + it.x1) / 2;
        var icy = (it.y0 + it.y1) / 2;
        if (Math.abs(icx - cx) > maxDist || Math.abs(icy - cy) > maxDist) continue;
        if (targetCat === 1) {
          if (it.norm === enNorm) {
            matched = it;
            break;
          }
        } else {
          if (it.norm === enNorm || stripSePrefix(it.norm) === enNoSe) {
            matched = it;
            break;
          }
        }
      }

      var extraNorm = normalizeStr(
        "enel " + entry.name + " " + techLabel + " " + (entry.se || "") + " " + (entry.sub || "")
      );

      if (matched) {
        matched.isEnel = true;
        if (techLabel && (!matched.enelTech || matched.cat === 1)) {
          matched.enelTech = techLabel;
        }
        if (techCode && !matched.tech) matched.tech = techCode;
        if (entry.sub && !matched.enelSub) matched.enelSub = entry.sub;
        if (entry.se && !matched.se) matched.se = entry.se;
        if (typeof entry.enc === "number" && entry.enc >= 0) matched.enc = entry.enc;
        if (Array.isArray(entry.geo) && !matched.geo) matched.geo = entry.geo;
        matched.searchNorm = matched.norm + " " + extraNorm;
      } else {
        ITEMS.push({
          idx: ITEMS.length,
          text: entry.name,
          norm: enNorm,
          searchNorm: enNorm + " " + extraNorm,
          cat: targetCat,
          reg: entry.reg,
          x0: entry.x0,
          y0: entry.y0,
          x1: entry.x1,
          y1: entry.y1,
          enc: typeof entry.enc === "number" ? entry.enc : -1,
          tech: techCode || "",
          geo: Array.isArray(entry.geo) ? entry.geo : null,
          isEnel: true,
          enelTech: techLabel,
          enelSub: entry.sub || "",
          se: entry.se || ""
        });
      }
    }

    var cenGroups = enelData.centrales || [];
    for (var g = 0; g < cenGroups.length; g++) {
      var grp = cenGroups[g];
      var grpCode = TECH_ID_TO_CODE[grp.id] || "";
      for (var c = 0; c < grp.items.length; c++) {
        integrateEntry(grp.items[c], 1, grp.label || "", grpCode);
      }
    }

    var seList = enelData.subestaciones || [];
    for (var sIdx = 0; sIdx < seList.length; sIdx++) {
      integrateEntry(seList[sIdx], 0, "", "");
    }

    ITEMS.sort(function (a, b) {
      if (a.cat !== b.cat) return a.cat - b.cat;
      var cmp = a.text.localeCompare(b.text, "es");
      if (cmp !== 0) return cmp;
      return a.x0 - b.x0;
    });
    for (var k = 0; k < ITEMS.length; k++) {
      ITEMS[k].idx = k;
    }
  }

  mergeEnelIntoItems();

  function getEnclosureFor(item) {
    if (!item || typeof item.enc !== "number" || item.enc < 0 || item.enc >= ENCLOSURES.length) {
      return null;
    }
    return ENCLOSURES[item.enc];
  }

  function getHostSeLabel(item) {
    if (!item) return "";
    var enc = getEnclosureFor(item);
    var seName = item.se || (enc ? enc.se : "");
    if (!seName) return "";
    var itemNorm = normalizeStr(item.text || item.name || "");
    var seNorm = normalizeStr(seName);
    if (!seNorm || itemNorm.indexOf(seNorm) !== -1) return "";
    return "S/E " + seName;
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

  function flyToSelection(item) {
    var enc = getEnclosureFor(item);
    if (enc) {
      var vp = getViewportSize();
      var ew = Math.max(12, enc.x1 - enc.x0);
      var eh = Math.max(12, enc.y1 - enc.y0);
      var usableW = Math.max(120, vp.w * 0.78);
      var usableH = Math.max(120, (vp.h - 74) * 0.78);
      var s = clampScale(Math.max(1.2, Math.min(8.5, Math.min(usableW / ew, usableH / eh))));
      var cx = (enc.x0 + enc.x1) / 2;
      var cy = (enc.y0 + enc.y1) / 2;
      var targetTx = vp.w / 2 - cx * s;
      var targetTy = vp.h / 2 + 18 - cy * s;
      animateTo(s, targetTx, targetTy, 360);
    } else {
      flyToBox(item.x0, item.y0, item.x1, item.y1, 4.5, 10.0);
    }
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

    // Posicionar delimitación interlineal (recinto Fronteras) o resaltado puntual
    var enc = state.selectedItem ? getEnclosureFor(state.selectedItem) : null;
    if (enc && els.enclosureSvg) {
      var ptsArr = [];
      if (enc.poly && enc.poly.length >= 6) {
        for (var j = 0; j < enc.poly.length; j += 2) {
          ptsArr.push((enc.poly[j] * s + tx).toFixed(1) + "," + (enc.poly[j + 1] * s + ty).toFixed(1));
        }
      } else {
        ptsArr.push((enc.x0 * s + tx).toFixed(1) + "," + (enc.y0 * s + ty).toFixed(1));
        ptsArr.push((enc.x1 * s + tx).toFixed(1) + "," + (enc.y0 * s + ty).toFixed(1));
        ptsArr.push((enc.x1 * s + tx).toFixed(1) + "," + (enc.y1 * s + ty).toFixed(1));
        ptsArr.push((enc.x0 * s + tx).toFixed(1) + "," + (enc.y1 * s + ty).toFixed(1));
      }
      var ptsStr = ptsArr.join(" ");
      els.enclosureGlow.setAttribute("points", ptsStr);
      els.enclosurePoly.setAttribute("points", ptsStr);
      els.enclosureSvg.classList.remove("hidden");
      if (els.enclosureBadge) els.enclosureBadge.classList.add("hidden");
      els.highlightBox.classList.add("hidden");
    } else {
      if (els.enclosureSvg) els.enclosureSvg.classList.add("hidden");
      if (els.enclosureBadge) els.enclosureBadge.classList.add("hidden");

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
    }

    els.zoomReadout.textContent = s.toFixed(s >= 10 ? 0 : 1) + "x";
    updateChileInView(Math.max(0, -tx / s), Math.min(PAGE_W, (vp.w - tx) / s));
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
          if (it.searchNorm.indexOf(tokens[t]) === -1) {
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
        var matchedTitle = true;
        for (var tm = 0; tm < tokens.length; tm++) {
          if (it.norm.indexOf(tokens[tm]) === -1) {
            matchedTitle = false;
            break;
          }
        }
        if (!matchedTitle) {
          score += 40;
        } else if (it.norm === normQ) {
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
      var subParts = [cat.label];
      if (it.enelTech) subParts.push(it.enelTech);
      var hostSe = it.cat === 1 ? getHostSeLabel(it) : "";
      if (hostSe) {
        subParts.push(hostSe);
      } else if (it.cat === 1 && it.enelSub && it.enelSub.indexOf("vía S/E") === 0) {
        subParts.push(it.enelSub);
      }
      var subLeft = subParts.join(" · ");
      var iconKey = getItemIconKey(it);
      btn.innerHTML =
        '<div class="result-top">' +
        getAssetIconHtml(iconKey, CAT_COLORS[cat.id] || "#94a3b8") +
        '<span class="result-title">' +
        highlightTokensHtml(it.text, tokens) +
        "</span>" +
        (it.isEnel ? '<span class="enel-pill">ENEL</span>' : "") +
        "</div>" +
        '<div class="result-sub"><span>' +
        escapeHtml(subLeft) +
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
    state.enelNav = null;
    if (els.enelTree) {
      var prevLeaf = els.enelTree.querySelector(".tree-leaf.selected");
      if (prevLeaf) prevLeaf.classList.remove("selected");
    }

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
    var hostSe = getHostSeLabel(item);
    els.navCatDot.style.background = "";
    els.navCatDot.innerHTML = getAssetIconHtml(getItemIconKey(item), CAT_COLORS[cat.id] || "#94a3b8");
    els.navTitle.textContent = item.text;
    els.navRegion.textContent = hostSe ? hostSe + (reg ? " · " + reg.name : "") : reg ? reg.name : "";
    els.navCounter.textContent = pos + 1 + " / " + state.matches.length;
    els.highlightLabel.textContent = item.text;
    els.navPill.classList.remove("hidden");

    if (shouldFly !== false) {
      if (isMobileLayout() && !els.sidebar.classList.contains("collapsed")) {
        toggleSidebar(true);
      }
      flyToSelection(item);
    } else {
      scheduleRender();
    }
    updateChilePin();
  }

  function clearSelection() {
    state.selectedItem = null;
    state.selectedMatchPos = -1;
    state.enelNav = null;
    var prev = els.resultsList.querySelector(".result-item.selected");
    if (prev) prev.classList.remove("selected");
    if (els.enelTree) {
      var prevLeaf = els.enelTree.querySelector(".tree-leaf.selected");
      if (prevLeaf) prevLeaf.classList.remove("selected");
    }
    els.navPill.classList.add("hidden");
    updateChilePin();
    scheduleRender();
  }

  function stepMatch(delta) {
    if (state.enelNav && state.enelNav.items.length > 0) {
      var en = state.enelNav;
      var nextEn = (en.pos + delta + en.items.length) % en.items.length;
      focusEnelItem(en.items, nextEn, en.color, null, en.iconKey);
      return;
    }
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
    META.pdfName + " · " + ITEMS.length.toLocaleString("es-CL") + " elementos";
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
    syncChileSelection();
    if (state.activeReg !== -1 && !els.searchInput.value.trim()) {
      if (isMobileLayout()) toggleSidebar(true);
      flyToRegion(state.activeReg);
    }
  });

  els.btnGoRegion.addEventListener("click", function () {
    var regVal = Number(els.regionSelect.value);
    state.activeReg = regVal;
    syncChileSelection();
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
      flyToSelection(state.selectedItem);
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
      switchSidebarTab("search");
      els.searchInput.focus();
      els.searchInput.select();
      return;
    }

    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "b") {
      ev.preventDefault();
      toggleSidebar();
      return;
    }

    if (ev.key === "/" && !inSearch && (!activeEl || (activeEl.tagName !== "SELECT" && activeEl.tagName !== "INPUT"))) {
      ev.preventDefault();
      if (els.sidebar.classList.contains("collapsed")) toggleSidebar(false);
      switchSidebarTab("search");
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
          title: "Buscador SEN v 1.09",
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

  // Panel derecho: Mapa interactivo de Regiones de Chile
  var chilePathByRegId = new Map();
  var chileRegMetaByRegId = new Map();
  var chileSvgEl = null;
  var chilePinEl = null;
  var lastInViewKey = "";
  var hoveredChileText = "";
  var inViewChileText = "Todas las regiones";

  function updateChilePin() {
    if (!chilePinEl || !chileSvgEl || !window.CHILE_MAP) return;
    if (!state.selectedItem) {
      chilePinEl.classList.add("hidden");
      return;
    }
    var iconKey = getItemIconKey(state.selectedItem);
    if (!iconKey || !ASSET_SVGS[iconKey]) {
      chilePinEl.classList.add("hidden");
      return;
    }

    var mx = null;
    var my = null;
    if (Array.isArray(state.selectedItem.geo) && state.selectedItem.geo.length === 2) {
      mx = state.selectedItem.geo[0];
      my = state.selectedItem.geo[1];
    } else {
      var regMeta = chileRegMetaByRegId.get(state.selectedItem.reg);
      if (regMeta && typeof regMeta.cx === "number" && typeof regMeta.cy === "number") {
        mx = regMeta.cx;
        my = regMeta.cy;
      }
    }
    if (mx === null || my === null) {
      chilePinEl.classList.add("hidden");
      return;
    }

    var wrapRect = els.chileMapWrap.getBoundingClientRect();
    var svgRect = chileSvgEl.getBoundingClientRect();
    if (svgRect.width <= 0 || svgRect.height <= 0) {
      chilePinEl.classList.add("hidden");
      return;
    }
    var vbW = window.CHILE_MAP.width || 163.8;
    var vbH = window.CHILE_MAP.height || 760.0;
    var fitScale = Math.min(svgRect.width / vbW, svgRect.height / vbH);
    var offX = (svgRect.left - wrapRect.left) + (svgRect.width - vbW * fitScale) / 2;
    var offY = (svgRect.top - wrapRect.top) + (svgRect.height - vbH * fitScale) / 2;
    var px = Math.max(15, Math.min(wrapRect.width - 15, offX + mx * fitScale));
    var py = Math.max(15, Math.min(wrapRect.height - 15, offY + my * fitScale));

    var col = ICON_COLORS[iconKey] || "#f97316";
    chilePinEl.style.setProperty("--pin-color", col);
    chilePinEl.style.left = px.toFixed(1) + "px";
    chilePinEl.style.top = py.toFixed(1) + "px";
    chilePinEl.innerHTML = '<span class="chile-pin-pulse"></span>' + ASSET_SVGS[iconKey];
    chilePinEl.classList.remove("hidden");
  }

  function refreshChileLabel() {
    if (!els.chileRegionLabel) return;
    if (hoveredChileText) {
      els.chileRegionLabel.textContent = hoveredChileText;
    } else if (state.activeReg !== -1 && REGIONS[state.activeReg]) {
      els.chileRegionLabel.textContent = REGIONS[state.activeReg].name;
    } else {
      els.chileRegionLabel.textContent = inViewChileText;
    }
  }

  function syncChileSelection() {
    chilePathByRegId.forEach(function (pathEl, regId) {
      pathEl.classList.toggle("selected", regId === state.activeReg);
    });
    if (els.btnChileAll) {
      els.btnChileAll.classList.toggle("hidden", state.activeReg === -1);
    }
    refreshChileLabel();
  }

  function setRegionFilter(regId, shouldFly) {
    state.activeReg = regId;
    els.regionSelect.value = String(regId);
    runSearch();
    syncChileSelection();
    if (shouldFly) {
      if (regId === -1) {
        fitDiagram(true);
      } else {
        flyToRegion(regId);
      }
    }
    if (isMobileLayout()) {
      toggleChilePanel(true);
    }
  }

  function updateChileInView(pdfLeft, pdfRight) {
    if (chilePathByRegId.size === 0) return;
    var centerPdf = (pdfLeft + pdfRight) / 2;
    var visibleIds = [];
    var centerRegId = -1;

    for (var i = 0; i < REGIONS.length; i++) {
      var r = REGIONS[i];
      if (centerPdf >= r.x0 && centerPdf <= r.x1) {
        centerRegId = r.id;
      }
      var overlap = Math.min(r.x1, pdfRight) - Math.max(r.x0, pdfLeft);
      var minNeed = Math.min(80, (r.x1 - r.x0) * 0.18);
      if (overlap >= minNeed || (centerPdf >= r.x0 && centerPdf <= r.x1)) {
        visibleIds.push(r.id);
      }
    }

    var key = visibleIds.join(",");
    if (key === lastInViewKey) return;
    lastInViewKey = key;

    var visSet = new Set(visibleIds);
    chilePathByRegId.forEach(function (pathEl, regId) {
      pathEl.classList.toggle("in-view", visSet.has(regId));
    });

    if (visibleIds.length === 0 || visibleIds.length >= REGIONS.length) {
      inViewChileText = "Todas las regiones";
    } else if (visibleIds.length === 1) {
      inViewChileText = REGIONS[visibleIds[0]].name;
    } else if (visibleIds.length === 2) {
      inViewChileText = REGIONS[visibleIds[0]].name + " / " + REGIONS[visibleIds[1]].name;
    } else {
      var mainName = centerRegId !== -1 ? REGIONS[centerRegId].name : REGIONS[visibleIds[0]].name;
      inViewChileText = mainName + " (+" + (visibleIds.length - 1) + ")";
    }
    refreshChileLabel();
  }

  function syncChileBackdrop() {
    if (!els.chilePanel) return;
    var isOpen = !els.chilePanel.classList.contains("collapsed");
    if (els.chileBackdrop) {
      els.chileBackdrop.classList.toggle("hidden", !(isOpen && isMobileLayout()));
    }
    if (els.btnChileExpand) {
      els.btnChileExpand.classList.toggle("hidden", isOpen || !isMobileLayout());
    }
  }

  function toggleChilePanel(collapse) {
    if (!els.chilePanel) return;
    var willCollapse =
      typeof collapse === "boolean"
        ? collapse
        : !els.chilePanel.classList.contains("collapsed");
    els.chilePanel.classList.toggle("collapsed", willCollapse);
    syncChileBackdrop();
    setTimeout(handleViewportResize, 220);
  }

  function initChileMap() {
    var mapData = window.CHILE_MAP;
    if (!mapData || !mapData.regions || !els.chileMapWrap) return;
    var NS = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", mapData.viewBox);
    svg.setAttribute("class", "chile-svg");
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Regiones de Chile");

    for (var i = 0; i < mapData.regions.length; i++) {
      var reg = mapData.regions[i];
      var path = document.createElementNS(NS, "path");
      path.setAttribute("d", reg.d);
      path.setAttribute("class", reg.inSen ? "chile-region" : "chile-region disabled");
      path.dataset.regId = String(reg.regId);
      path.dataset.name = reg.name;
      path.dataset.inSen = reg.inSen ? "1" : "0";

      var titleEl = document.createElementNS(NS, "title");
      titleEl.textContent = reg.inSen ? reg.name : reg.name + " (Fuera del SEN)";
      path.appendChild(titleEl);

      svg.appendChild(path);
      if (reg.inSen && reg.regId >= 0) {
        chilePathByRegId.set(reg.regId, path);
        chileRegMetaByRegId.set(reg.regId, {
          cx: reg.cx,
          cy: reg.cy,
          name: reg.name
        });
      }
    }

    svg.addEventListener("mousemove", function (ev) {
      var target = ev.target.closest(".chile-region");
      if (!target) return;
      var inSen = target.dataset.inSen === "1";
      var label = inSen ? target.dataset.name : target.dataset.name + " (Fuera del SEN)";
      if (hoveredChileText !== label) {
        hoveredChileText = label;
        refreshChileLabel();
      }
    });

    svg.addEventListener("mouseleave", function () {
      if (hoveredChileText) {
        hoveredChileText = "";
        refreshChileLabel();
      }
    });

    svg.addEventListener("click", function (ev) {
      var target = ev.target.closest(".chile-region");
      if (!target || target.dataset.inSen !== "1") return;
      var regId = Number(target.dataset.regId);
      setRegionFilter(regId, true);
    });

    chileSvgEl = svg;
    els.chileMapWrap.appendChild(svg);

    chilePinEl = document.createElement("div");
    chilePinEl.id = "chile-pin";
    chilePinEl.className = "chile-pin hidden";
    chilePinEl.setAttribute("aria-hidden", "true");
    els.chileMapWrap.appendChild(chilePinEl);
  }

  if (els.btnChileToggle) {
    els.btnChileToggle.addEventListener("click", function () {
      toggleChilePanel();
    });
  }
  if (els.btnChileExpand) {
    els.btnChileExpand.addEventListener("click", function () {
      toggleChilePanel(false);
    });
  }
  if (els.chileBackdrop) {
    els.chileBackdrop.addEventListener("click", function () {
      toggleChilePanel(true);
    });
  }
  if (els.btnChileAll) {
    els.btnChileAll.addEventListener("click", function () {
      setRegionFilter(-1, true);
    });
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
    syncChileBackdrop();
    updateChilePin();
    scheduleRender();
  }

  window.addEventListener("resize", handleViewportResize);
  window.addEventListener("orientationchange", function () {
    setTimeout(handleViewportResize, 120);
  });

  // Pestañas Buscar | ENEL, árbol de activos ENEL y Mis marcadores
  var ENEL = DATA.enel || { centrales: [], subestaciones: [] };
  var enelOpenState = {
    centrales: true,
    subestaciones: false,
    tech: {}
  };
  var activeEnelKey = "";

  function switchSidebarTab(tabName) {
    var isEnel = tabName === "enel";
    if (els.tabSearch) {
      els.tabSearch.classList.toggle("active", !isEnel);
      els.tabSearch.setAttribute("aria-selected", !isEnel ? "true" : "false");
    }
    if (els.tabEnel) {
      els.tabEnel.classList.toggle("active", isEnel);
      els.tabEnel.setAttribute("aria-selected", isEnel ? "true" : "false");
    }
    if (els.paneSearch) els.paneSearch.classList.toggle("hidden", isEnel);
    if (els.paneEnel) els.paneEnel.classList.toggle("hidden", !isEnel);
  }

  if (els.tabSearch) {
    els.tabSearch.addEventListener("click", function () {
      switchSidebarTab("search");
    });
  }
  if (els.tabEnel) {
    els.tabEnel.addEventListener("click", function () {
      switchSidebarTab("enel");
    });
  }

  function focusEnelItem(groupItems, pos, dotColor, leafKey, iconKey) {
    if (!groupItems || pos < 0 || pos >= groupItems.length) return;
    var entry = groupItems[pos];
    state.selectedMatchPos = -1;
    state.enelNav = { items: groupItems, pos: pos, color: dotColor, iconKey: iconKey || "" };
    state.selectedItem = {
      idx: -1,
      text: entry.name,
      cat: iconKey === "se" ? 0 : 1,
      tech: iconKey && iconKey !== "se" ? iconKey : "",
      reg: entry.reg,
      x0: entry.x0,
      y0: entry.y0,
      x1: entry.x1,
      y1: entry.y1,
      enc: typeof entry.enc === "number" ? entry.enc : -1,
      se: entry.se || "",
      geo: Array.isArray(entry.geo) ? entry.geo : null
    };

    if (leafKey) activeEnelKey = leafKey;
    if (els.enelTree) {
      var prevLeaf = els.enelTree.querySelector(".tree-leaf.selected");
      if (prevLeaf) prevLeaf.classList.remove("selected");
      var currLeaf = els.enelTree.querySelector('.tree-leaf[data-pos="' + pos + '"][data-color="' + dotColor + '"]');
      if (currLeaf) {
        currLeaf.classList.add("selected");
        currLeaf.scrollIntoView({ block: "nearest" });
      }
    }

    var reg = REGIONS[entry.reg];
    var hostSe = getHostSeLabel(state.selectedItem);
    els.navCatDot.style.background = "";
    els.navCatDot.innerHTML = getAssetIconHtml(iconKey, dotColor || "#f97316");
    els.navTitle.textContent = entry.name;
    els.navRegion.textContent = hostSe ? hostSe + (reg ? " · " + reg.name : "") : reg ? reg.name : "";
    els.navCounter.textContent = pos + 1 + " / " + groupItems.length;
    els.highlightLabel.textContent = entry.name;
    els.navPill.classList.remove("hidden");

    if (isMobileLayout() && !els.sidebar.classList.contains("collapsed")) {
      toggleSidebar(true);
    }
    flyToSelection(state.selectedItem);
    updateChilePin();
  }

  function buildLeafNode(entry, pos, groupItems, color, leafKey, iconKey) {
    var reg = REGIONS[entry.reg];
    var hostSe = getHostSeLabel({ name: entry.name, enc: typeof entry.enc === "number" ? entry.enc : -1, se: entry.se || "" });
    var subText = entry.sub || "";
    if (hostSe && subText.indexOf("S/E") === -1) {
      subText = subText ? hostSe + " · " + subText : hostSe;
    }
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tree-leaf" + (activeEnelKey === leafKey ? " selected" : "");
    btn.dataset.pos = String(pos);
    btn.dataset.color = color;
    btn.innerHTML =
      '<div class="tree-leaf-top">' +
      getAssetIconHtml(iconKey, color) +
      '<span class="tree-leaf-name">' +
      escapeHtml(entry.name) +
      "</span></div>" +
      '<div class="tree-leaf-meta"><span>' +
      escapeHtml(subText) +
      "</span><span>" +
      escapeHtml(reg ? reg.name : "") +
      "</span></div>";
    btn.addEventListener("click", function () {
      focusEnelItem(groupItems, pos, color, leafKey, iconKey);
    });
    return btn;
  }

  function renderEnelTree() {
    if (!els.enelTree) return;
    var rawQ = els.enelFilterInput ? els.enelFilterInput.value : "";
    if (els.btnEnelClear) els.btnEnelClear.classList.toggle("hidden", rawQ.length === 0);
    var normQ = normalizeStr(rawQ);
    var tokens = normQ ? normQ.split(" ") : [];
    var isFiltering = tokens.length > 0;

    function matchesFilter(entry) {
      if (!isFiltering) return true;
      var hay = normalizeStr(
        entry.name +
          " " +
          (entry.se || "") +
          " " +
          (entry.sub || "") +
          " " +
          (REGIONS[entry.reg] ? REGIONS[entry.reg].name : "")
      );
      for (var t = 0; t < tokens.length; t++) {
        if (hay.indexOf(tokens[t]) === -1) return false;
      }
      return true;
    }

    els.enelTree.innerHTML = "";
    var frag = document.createDocumentFragment();

    // 1. Centrales ENEL por tecnología
    var cenGroups = ENEL.centrales || [];
    var filteredCenGroups = [];
    var totalFilteredCen = 0;
    for (var g = 0; g < cenGroups.length; g++) {
      var grp = cenGroups[g];
      var grpItems = grp.items.filter(matchesFilter);
      if (!isFiltering || grpItems.length > 0) {
        filteredCenGroups.push({ id: grp.id, label: grp.label, color: grp.color, items: grpItems });
        totalFilteredCen += grpItems.length;
      }
    }

    if (!isFiltering || totalFilteredCen > 0) {
      var cenOpen = isFiltering || enelOpenState.centrales;
      var cenWrap = document.createElement("div");
      cenWrap.className = "tree-group";

      var cenBtn = document.createElement("button");
      cenBtn.type = "button";
      cenBtn.className = "tree-toggle";
      cenBtn.innerHTML =
        '<span class="tree-chevron">' +
        (cenOpen ? "&#9662;" : "&#9656;") +
        '</span><span>Centrales</span><span class="tree-count">' +
        totalFilteredCen +
        "</span>";
      cenBtn.addEventListener("click", function () {
        if (!isFiltering) {
          enelOpenState.centrales = !enelOpenState.centrales;
          renderEnelTree();
        }
      });
      cenWrap.appendChild(cenBtn);

      if (cenOpen) {
        var cenChildren = document.createElement("div");
        cenChildren.className = "tree-children";
        for (var cg = 0; cg < filteredCenGroups.length; cg++) {
          (function (subGrp) {
            var techOpen = isFiltering || !!enelOpenState.tech[subGrp.id];
            var subWrap = document.createElement("div");
            subWrap.className = "tree-group";

            var techCode = TECH_ID_TO_CODE[subGrp.id] || "";
            var subBtn = document.createElement("button");
            subBtn.type = "button";
            subBtn.className = "tree-sub-toggle";
            subBtn.innerHTML =
              '<span class="tree-chevron">' +
              (techOpen ? "&#9662;" : "&#9656;") +
              "</span>" +
              getAssetIconHtml(techCode, subGrp.color) +
              "<span>" +
              escapeHtml(subGrp.label) +
              '</span><span class="tree-count">' +
              subGrp.items.length +
              "</span>";
            subBtn.addEventListener("click", function () {
              if (!isFiltering) {
                enelOpenState.tech[subGrp.id] = !enelOpenState.tech[subGrp.id];
                renderEnelTree();
              }
            });
            subWrap.appendChild(subBtn);

            if (techOpen) {
              var techChildren = document.createElement("div");
              techChildren.className = "tree-children";
              for (var k = 0; k < subGrp.items.length; k++) {
                techChildren.appendChild(
                  buildLeafNode(subGrp.items[k], k, subGrp.items, subGrp.color, "cen-" + subGrp.id + "-" + k, techCode)
                );
              }
              subWrap.appendChild(techChildren);
            }
            cenChildren.appendChild(subWrap);
          })(filteredCenGroups[cg]);
        }
        cenWrap.appendChild(cenChildren);
      }
      frag.appendChild(cenWrap);
    }

    // 2. Subestaciones ENEL (48)
    var seAll = (ENEL.subestaciones || []).filter(matchesFilter);
    if (!isFiltering || seAll.length > 0) {
      var seOpen = isFiltering || enelOpenState.subestaciones;
      var seWrap = document.createElement("div");
      seWrap.className = "tree-group";

      var seBtn = document.createElement("button");
      seBtn.type = "button";
      seBtn.className = "tree-toggle";
      seBtn.innerHTML =
        '<span class="tree-chevron">' +
        (seOpen ? "&#9662;" : "&#9656;") +
        "</span>" +
        getAssetIconHtml("se", "#f97316") +
        '<span>Subestaciones</span><span class="tree-count">' +
        seAll.length +
        "</span>";
      seBtn.addEventListener("click", function () {
        if (!isFiltering) {
          enelOpenState.subestaciones = !enelOpenState.subestaciones;
          renderEnelTree();
        }
      });
      seWrap.appendChild(seBtn);

      if (seOpen) {
        var seChildren = document.createElement("div");
        seChildren.className = "tree-children";
        for (var sIdx = 0; sIdx < seAll.length; sIdx++) {
          seChildren.appendChild(buildLeafNode(seAll[sIdx], sIdx, seAll, "#f97316", "se-" + sIdx, "se"));
        }
        seWrap.appendChild(seChildren);
      }
      frag.appendChild(seWrap);
    }

    if (!frag.childNodes.length) {
      var empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "Sin coincidencias en instalaciones ENEL.";
      frag.appendChild(empty);
    }

    els.enelTree.appendChild(frag);
  }

  function initEnelBadge() {
    if (!els.enelTabBadge) return;
    var totalCen = 0;
    var cenGroups = ENEL.centrales || [];
    for (var i = 0; i < cenGroups.length; i++) totalCen += cenGroups[i].items.length;
    var totalAll = totalCen + (ENEL.subestaciones ? ENEL.subestaciones.length : 0);
    if (totalAll > 0) {
      els.enelTabBadge.textContent = String(totalAll);
    } else {
      els.enelTabBadge.classList.add("hidden");
    }
  }

  if (els.enelFilterInput) {
    var enelFilterTimer = 0;
    els.enelFilterInput.addEventListener("input", function () {
      clearTimeout(enelFilterTimer);
      enelFilterTimer = setTimeout(renderEnelTree, 45);
    });
  }
  if (els.btnEnelClear) {
    els.btnEnelClear.addEventListener("click", function () {
      els.enelFilterInput.value = "";
      renderEnelTree();
      els.enelFilterInput.focus();
    });
  }

  // Mis marcadores (guardado local en dispositivo)
  var BOOKMARKS_KEY = "sen_buscador_bookmarks_v1";
  var bookmarks = [];

  function loadBookmarks() {
    try {
      var raw = localStorage.getItem(BOOKMARKS_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      bookmarks = Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      bookmarks = [];
    }
  }

  function saveBookmarks() {
    try {
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(bookmarks));
    } catch (e) {}
  }

  function renderBookmarks() {
    if (!els.bookmarksList) return;
    els.bookmarksList.innerHTML = "";
    if (bookmarks.length === 0) {
      var empty = document.createElement("div");
      empty.className = "bookmarks-empty";
      empty.textContent = "Guarda una vista del plano para volver en 1 toque.";
      els.bookmarksList.appendChild(empty);
      return;
    }

    var frag = document.createDocumentFragment();
    for (var i = 0; i < bookmarks.length; i++) {
      (function (bm) {
        var row = document.createElement("div");
        row.className = "bookmark-row";

        var goBtn = document.createElement("button");
        goBtn.type = "button";
        goBtn.className = "bookmark-go";
        goBtn.innerHTML =
          '<span class="bookmark-title">' +
          escapeHtml(bm.name) +
          '</span><span class="bookmark-sub">' +
          escapeHtml(bm.reg || "") +
          " · " +
          Number(bm.scale).toFixed(1) +
          "x</span>";
        goBtn.addEventListener("click", function () {
          var vp = getViewportSize();
          var targetScale = clampScale(bm.scale);
          if (isMobileLayout() && !els.sidebar.classList.contains("collapsed")) {
            toggleSidebar(true);
          }
          animateTo(targetScale, vp.w / 2 - bm.cx * targetScale, vp.h / 2 - bm.cy * targetScale, 340);
        });

        var delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "bookmark-delete";
        delBtn.title = "Eliminar marcador";
        delBtn.setAttribute("aria-label", "Eliminar marcador");
        delBtn.innerHTML = "&times;";
        delBtn.addEventListener("click", function () {
          bookmarks = bookmarks.filter(function (b) {
            return b.id !== bm.id;
          });
          saveBookmarks();
          renderBookmarks();
        });

        row.appendChild(goBtn);
        row.appendChild(delBtn);
        frag.appendChild(row);
      })(bookmarks[i]);
    }
    els.bookmarksList.appendChild(frag);
  }

  function openBookmarkForm() {
    if (!els.bookmarkForm) return;
    var defaultName = state.selectedItem ? state.selectedItem.text : inViewChileText;
    els.bookmarkNameInput.value = defaultName || "Vista SEN";
    els.bookmarkForm.classList.remove("hidden");
    els.bookmarkNameInput.focus();
    els.bookmarkNameInput.select();
  }

  function closeBookmarkForm() {
    if (!els.bookmarkForm) return;
    els.bookmarkForm.classList.add("hidden");
  }

  function confirmBookmark() {
    var name = (els.bookmarkNameInput.value || "").trim();
    if (!name) return;
    var vp = getViewportSize();
    var cx = (vp.w / 2 - view.tx) / view.scale;
    var cy = (vp.h / 2 - view.ty) / view.scale;
    bookmarks.unshift({
      id: Date.now(),
      name: name,
      cx: Math.round(cx * 10) / 10,
      cy: Math.round(cy * 10) / 10,
      scale: Math.round(view.scale * 100) / 100,
      reg: state.selectedItem && REGIONS[state.selectedItem.reg] ? REGIONS[state.selectedItem.reg].name : inViewChileText
    });
    saveBookmarks();
    renderBookmarks();
    closeBookmarkForm();
  }

  if (els.btnSaveBookmark) {
    els.btnSaveBookmark.addEventListener("click", openBookmarkForm);
  }
  if (els.btnBookmarkCancel) {
    els.btnBookmarkCancel.addEventListener("click", closeBookmarkForm);
  }
  if (els.btnBookmarkConfirm) {
    els.btnBookmarkConfirm.addEventListener("click", confirmBookmark);
  }
  if (els.bookmarkNameInput) {
    els.bookmarkNameInput.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") {
        ev.preventDefault();
        confirmBookmark();
      } else if (ev.key === "Escape") {
        ev.preventDefault();
        closeBookmarkForm();
      }
    });
  }

  // Arranque
  initChileMap();
  initEnelBadge();
  renderEnelTree();
  loadBookmarks();
  renderBookmarks();
  if (isMobileLayout() && els.chilePanel) {
    els.chilePanel.classList.add("collapsed");
  }
  runSearch();
  fitDiagram(false);
  lastVp = getViewportSize();
  syncSidebarBackdrop();
  syncChileBackdrop();
  syncChileSelection();
  if (!isMobileLayout()) {
    els.searchInput.focus();
  }
})();
