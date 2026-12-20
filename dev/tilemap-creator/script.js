import { applyBrushMirror, flipBrushTiles, getBrushSize, normalizeBrushTiles } from "./js/brushTransforms.js";
import { drawOrderCells, gridNodePoint, mapPixelSize, normalizeGridMode, pointToCell, tileDrawRect, traceCellPath } from "./js/gridProjection.js";
import { renderLayerPanel } from "./js/layerPanel.js";
import { normalizePaintSourceMode, paintOptionsLabel, pickPaintTile, selectedPaintTiles } from "./js/paintOptions.js";
import { getTilesetEntriesFromPayload, restoreTilesetsFromPayload as restoreTilesetsFromEntries, serializeTilesetsForExport } from "./js/tilesetPersistence.js";
import { composeTilesetFromImages, loadTilesetImagesFromFiles } from "./js/tilesetUploads.js";

(function() {
  const $ = id => document.getElementById(id);
  const state = {
    projectName: "tilemap",
    image: new Image(), imageLoaded: false, tileSize: 32, columns: 0, rows: 0,
    tilesets: [], activeTilesetIndex: 0,
    selectedTile: 0, brushTiles: [[0]], mirrorX: false, mirrorY: false, brushMirrorX: false, brushMirrorY: false, tilesetSelectMode: "single", tilesetDrag: null, tilesetHovered: false,
    smartBrush: { enabled: false, activeProfileId: "default", profiles: [{ id: "default", name: "Brush 1", roles: {} }], paintToken: 0 },
    tilesetZoom: 1, selectedRole: "cross", autoFit: true, pointerOver: false, strokeChanged: false, layerBefore: null, touches: new Map(), pinch: null,
    layers: [], layerMeta: [], currentLayer: 0, brushMode: "paint", mapShapeMode: "single", gridMode: "orthogonal", showGrid: true,
    paintOptions: { sourceMode: "stamp", sequenceIndex: 0, lastCellKey: "", lastTile: -1 },
    scale: 1, offsetX: 0, offsetY: 0, drawing: false, panning: false,
    lastX: 0, lastY: 0, hoverX: -1, hoverY: -1, dragStartCell: null, lineAnchor: null, mapSelection: null, moveDrag: null,
    history: [], historyIndex: -1, maxHistory: 80,
    imagePools: [], recentImages: [], mediaTrayTab: "pools"
  };

  const els = {
    projectNameInput: $("projectNameInput"), uploadInput: $("uploadInput"), uploadModeSelect: $("uploadModeSelect"), tileSizeInput: $("tileSizeInput"), gridWidthInput: $("gridWidthInput"), gridHeightInput: $("gridHeightInput"), gridModeSelect: $("gridModeSelect"),
    createGridButton: $("createGridButton"), layerSelect: $("layerSelect"), addLayerButton: $("addLayerButton"), duplicateLayerButton: $("duplicateLayerButton"), clearLayerButton: $("clearLayerButton"), clearAllButton: $("clearAllButton"), resetViewButton: $("resetViewButton"), fitViewButton: $("fitViewButton"),
    importJsonButton: $("importJsonButton"), importJsonInput: $("importJsonInput"), exportJsonButton: $("exportJsonButton"), exportTiledButton: $("exportTiledButton"), exportPngButton: $("exportPngButton"),
    mapCanvas: $("mapCanvas"), tilesetCanvas: $("tilesetCanvas"), canvasStage: $("canvasStage"), statusOutput: $("statusOutput"),
    tilesetStats: $("tilesetStats"), tilesetTabs: $("tilesetTabs"), activeTilesetTileSizeInput: $("activeTilesetTileSizeInput"), duplicateTilesetButton: $("duplicateTilesetButton"), tilesetTabPreview: $("tilesetTabPreview"), layerStats: $("layerStats"), layerList: $("layerList"),
    tilesetView: $("tilesetView"), tilesetEmpty: $("tilesetEmpty"), removeTilesetButton: $("removeTilesetButton"), matchMapSizeButton: $("matchMapSizeButton"), mapEmpty: $("mapEmpty"), mapStats: $("mapStats"), undoButton: $("undoButton"), redoButton: $("redoButton"), smartRoleDetail: $("smartRoleDetail"), mediaStatus: $("mediaStatus"),
    openMediaTrayButton: $("openMediaTrayButton"), closeMediaTrayButton: $("closeMediaTrayButton"),
    refreshDashboardMediaButton: $("refreshDashboardMediaButton"), floatingMediaTray: $("floatingMediaTray"), imagePoolSelect: $("imagePoolSelect"),
    imagePoolList: $("imagePoolList"), recentMediaList: $("recentMediaList"),
    mirrorXInput: $("mirrorXInput"), mirrorYInput: $("mirrorYInput"), brushMirrorXInput: $("brushMirrorXInput"), brushMirrorYInput: $("brushMirrorYInput"), showGridInput: $("showGridInput"), smartBrushEnabledInput: $("smartBrushEnabledInput"), smartBrushMirrorXInput: $("smartBrushMirrorXInput"), smartBrushMirrorYInput: $("smartBrushMirrorYInput"),
    flipBrushXButton: $("flipBrushXButton"), flipBrushYButton: $("flipBrushYButton"),
    selectAllMapButton: $("selectAllMapButton"), flipSelectionXButton: $("flipSelectionXButton"), flipSelectionYButton: $("flipSelectionYButton"),
    smartBrushRoleGrid: $("smartBrushRoleGrid"), smartBrushProfileTabs: $("smartBrushProfileTabs"), addSmartBrushProfileButton: $("addSmartBrushProfileButton"), duplicateSmartBrushProfileButton: $("duplicateSmartBrushProfileButton"), renameSmartBrushProfileButton: $("renameSmartBrushProfileButton"), deleteSmartBrushProfileButton: $("deleteSmartBrushProfileButton"), smartBrushFromSelectionButton: $("smartBrushFromSelectionButton"), smartBrushAddVariantsFromSelectionButton: $("smartBrushAddVariantsFromSelectionButton"), smartBrushClearButton: $("smartBrushClearButton"),
    mediaTrayTabs: Array.from(document.querySelectorAll("[data-media-tray-tab]")), mediaTrayPanels: Array.from(document.querySelectorAll("[data-media-tray-panel]"))
  };
  const mapCtx = els.mapCanvas.getContext("2d");
  const tilesetCtx = els.tilesetCanvas.getContext("2d");
  const MIN_SCALE = 0.02, MAX_SCALE = 8;
  const colors = {};
  const icon = name => "<i class='bi bi-" + name + "' aria-hidden='true'></i>";

  function activeTileset() { return state.tilesets[state.activeTilesetIndex] || null; }

  // Runs a change to the tilesets, then points every painted tile, undo step and wall role at the same picture again.
  function changeTilesets(change) {
    const before = state.tilesets.map(tileset => ({ tileset, first: tileset.firstTile, count: tileset.tileCount, columns: tileset.columns, size: tileset.tileSize }));
    change();
    recalcTilesetOffsets();
    remapTiles(tile => {
      const old = before.find(entry => tile >= entry.first && tile < entry.first + entry.count);
      if (!old) return tile;
      const { tileset } = old, local = tile - old.first;
      if (!state.tilesets.includes(tileset)) return -1;
      if (tileset.tileSize === old.size) return tileset.firstTile + local;
      const column = Math.min(tileset.columns - 1, Math.floor((local % old.columns) * old.size / tileset.tileSize));
      const row = Math.min(tileset.rows - 1, Math.floor(Math.floor(local / old.columns) * old.size / tileset.tileSize));
      return tileset.firstTile + row * tileset.columns + column;
    });
  }

  function remapTiles(convert) {
    const known = new Map([[-1, -1]]);
    const next = tile => {
      if (!known.has(tile)) known.set(tile, convert(tile));
      return known.get(tile);
    };
    [state.layers, ...state.history.map(step => step.layers)].forEach(layers => layers.forEach(layer => layer.forEach(row => row.forEach((tile, x) => { row[x] = next(tile); }))));
    state.smartBrush.profiles.forEach(profile => Object.keys(profile.roles).forEach(role => {
      const tiles = normalizeSmartRoleTiles(normalizeSmartRoleTiles(profile.roles[role]).map(next));
      if (tiles.length) profile.roles[role] = tiles.length === 1 ? tiles[0] : tiles; else delete profile.roles[role];
    }));
  }

  function tilesetTileSize(tileset) {
    return tileset ? clampNumber(tileset.tileSize, 1, 4096, state.tileSize) : state.tileSize;
  }

  function tileGridSpan(tile) {
    const hit = resolveTile(tile);
    const size = hit ? tilesetTileSize(hit.tileset) : state.tileSize;
    return Math.max(1, Math.round(size / Math.max(1, state.tileSize)));
  }

  function activeTilesetTileSize() {
    return tilesetTileSize(activeTileset());
  }

  function syncActiveTilesetTileSizeInput() {
    const size = activeTilesetTileSize(), tileset = activeTileset();
    els.activeTilesetTileSizeInput.value = size;
    els.matchMapSizeButton.hidden = !tileset || size === state.tileSize || size < 4 || size > 256;
    els.matchMapSizeButton.textContent = "Map cells are " + state.tileSize + " px. Use " + size + " px";
    [els.activeTilesetTileSizeInput, els.duplicateTilesetButton, els.removeTilesetButton].forEach(node => { node.disabled = !tileset; });
  }

  function updateTilesetMetrics(tileset) {
    const size = tilesetTileSize(tileset);
    tileset.tileSize = size;
    tileset.columns = Math.max(1, Math.floor(tileset.image.width / size));
    tileset.rows = Math.max(1, Math.floor(tileset.image.height / size));
    tileset.tileCount = tileset.columns * tileset.rows;
  }

  function setActiveTilesetTileSize(value) {
    const tileset = activeTileset();
    if (!tileset) return;
    const size = clampNumber(value || NaN, 1, Math.min(4096, Math.max(tileset.image.width, tileset.image.height)), tileset.tileSize);
    if (size === tileset.tileSize) { syncActiveTilesetTileSizeInput(); return; }
    changeTilesets(() => { tileset.tileSize = size; });
    state.selectedTile = tileset.firstTile;
    state.brushTiles = [[state.selectedTile]];
    renderTilesetTabs();
    renderSmartBrushManager();
    drawTileset();
    drawMap();
    updateStats();
    setStatus("Tiles in " + tileset.label + " are now " + tileset.tileSize + " px.");
  }

  function syncActiveTilesetFields() {
    const tileset = activeTileset();
    state.imageLoaded = !!tileset;
    state.image = tileset ? tileset.image : new Image();
    state.columns = tileset ? tileset.columns : 0;
    state.rows = tileset ? tileset.rows : 0;
    syncActiveTilesetTileSizeInput();
  }

  function recalcTilesetOffsets() {
    let firstTile = 0;
    state.tilesets.forEach(tileset => {
      updateTilesetMetrics(tileset);
      tileset.firstTile = firstTile;
      firstTile += tileset.tileCount;
    });
    syncActiveTilesetFields();
  }

  function resolveTile(tile) {
    for (const tileset of state.tilesets) {
      if (tile >= tileset.firstTile && tile < tileset.firstTile + tileset.tileCount) return { tileset, local: tile - tileset.firstTile };
    }
    return null;
  }

  function activeLocalToGlobal(localTile) {
    const tileset = activeTileset();
    return tileset ? tileset.firstTile + localTile : localTile;
  }

  function selectedTileLocal() {
    const tileset = activeTileset();
    return tileset ? state.selectedTile - tileset.firstTile : state.selectedTile;
  }

  function clampNumber(value, min, max, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.max(min, Math.min(max, Math.round(number)));
  }

  function projectFileStem(extension) {
    const rawName = String(els.projectNameInput && els.projectNameInput.value || state.projectName || "tilemap").trim();
    const safeName = rawName.replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, "-").replace(/^-+|-+$/g, "") || "tilemap";
    return extension ? safeName + extension : safeName;
  }

  function setStatus(text, tone) {
    els.statusOutput.textContent = text;
    els.statusOutput.dataset.tone = tone || "";
  }

  function cloneLayers() { return state.layers.map(layer => layer.map(row => row.slice())); }
  function ensureLayerMeta() {
    while (state.layerMeta.length < state.layers.length) state.layerMeta.push({ visible: true, opacity: 1 });
    state.layerMeta = state.layerMeta.slice(0, state.layers.length).map(meta => ({ visible: meta.visible !== false, opacity: Number.isFinite(Number(meta.opacity)) ? Math.max(0, Math.min(1, Number(meta.opacity))) : 1 }));
  }

  function pushHistory(label) {
    state.history = state.history.slice(0, state.historyIndex + 1);
    state.history.push({ label, layers: cloneLayers(), layerMeta: state.layerMeta.map(meta => ({ ...meta })) });
    if (state.history.length > state.maxHistory) state.history.shift();
    state.historyIndex = state.history.length - 1;
  }

  function restoreHistory(index) {
    if (index < 0 || index >= state.history.length) return;
    const snapshot = state.history[index];
    state.historyIndex = index;
    state.layers = snapshot.layers.map(layer => layer.map(row => row.slice()));
    state.layerMeta = snapshot.layerMeta.map(meta => ({ ...meta })); state.mapSelection = null; state.moveDrag = null;
    state.currentLayer = Math.min(state.currentLayer, state.layers.length - 1);
    syncSizeInputs(); ensureLayerMeta(); updateLayerSelect(); updateLayerList(); updateStats(); if (state.autoFit) fitView(); else drawMap();
  }

  function undo() {
    if (state.historyIndex < 1) return;
    const label = state.history[state.historyIndex].label;
    restoreHistory(state.historyIndex - 1);
    setStatus("Undone: " + label.toLowerCase() + ".");
  }
  function redo() {
    if (state.historyIndex >= state.history.length - 1) return;
    restoreHistory(state.historyIndex + 1);
    setStatus("Redone: " + state.history[state.historyIndex].label.toLowerCase() + ".");
  }

  function syncSizeInputs() {
    const d = getMapDimensions();
    els.gridWidthInput.value = d.width; els.gridHeightInput.value = d.height; els.tileSizeInput.value = state.tileSize;
  }

  function readColors() {
    const probe = document.createElement("i");
    document.body.append(probe);
    const style = getComputedStyle(document.documentElement);
    Object.entries({ accent: "--ui-tick", text: "--ui-text", muted: "--ui-muted", danger: "--ui-danger", raised: "--ui-raised", line: "--ui-line-strong", a: "--ui-checker-a", b: "--ui-checker-b" }).forEach(([name, token]) => {
      probe.style.color = style.getPropertyValue(token);
      colors[name] = getComputedStyle(probe).color;
    });
    probe.remove();
    const tile = document.createElement("canvas"), ctx = tile.getContext("2d");
    tile.width = tile.height = 32;
    ctx.fillStyle = colors.a; ctx.fillRect(0, 0, 32, 32);
    ctx.fillStyle = colors.b; ctx.fillRect(0, 0, 16, 16); ctx.fillRect(16, 16, 16, 16);
    colors.checker = mapCtx.createPattern(tile, "repeat");
  }

  // Folds keep the open state they had last time.
  function initSidebarSections() {
    document.querySelectorAll("details[data-section]").forEach(section => {
      const key = "tilemapCreator.sidebar." + section.dataset.section;
      try { const saved = localStorage.getItem(key); if (saved) section.open = saved !== "1"; } catch {}
      section.addEventListener("toggle", () => { try { localStorage.setItem(key, section.open ? "0" : "1"); } catch {} });
    });
  }

  function syncTheme() {
    readColors();
    if (typeof window.registerDashboardThemeSync !== "function") return;
    window.registerDashboardThemeSync(() => requestAnimationFrame(() => { readColors(); drawMap(); drawTileset(); renderSmartBrushManager(); }));
  }

  function resizeMapCanvas() {
    const width = Math.max(1, els.canvasStage.clientWidth), height = Math.max(1, els.canvasStage.clientHeight);
    if (els.mapCanvas.width === width && els.mapCanvas.height === height) return;
    els.mapCanvas.width = width; els.mapCanvas.height = height;
    if (state.autoFit) fitView(); else paintMap();
  }

  function zoomMap(factor, x = els.mapCanvas.width / 2, y = els.mapCanvas.height / 2) {
    const scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, state.scale * factor)), ratio = scale / state.scale;
    state.offsetX = x - (x - state.offsetX) * ratio;
    state.offsetY = y - (y - state.offsetY) * ratio;
    state.scale = scale; state.autoFit = false;
    drawMap();
  }

  function resetView() {
    const d = getMapDimensions(), size = mapPixelSize(d.width, d.height, state.tileSize, state.gridMode);
    state.scale = 1; state.autoFit = false;
    state.offsetX = Math.max(16, Math.round((els.mapCanvas.width - size.width) / 2));
    state.offsetY = Math.max(16, Math.round((els.mapCanvas.height - size.height) / 2));
    drawMap();
  }
  function fitView() {
    const d = getMapDimensions(), { width, height } = els.mapCanvas;
    if (!d.width || !d.height) return;
    const margin = Math.min(24, width * 0.03);
    const size = mapPixelSize(d.width, d.height, state.tileSize, state.gridMode);
    state.scale = Math.max(MIN_SCALE, Math.min(6, (width - margin * 2) / size.width, (height - margin * 2) / size.height));
    state.offsetX = (width - size.width * state.scale) / 2;
    state.offsetY = (height - size.height * state.scale) / 2;
    state.autoFit = true;
    paintMap();
  }
  function getMapDimensions() {
    const first = state.layers[0] || [];
    return { width: first[0] ? first[0].length : 0, height: first.length };
  }

  function createLayer(width, height) { return Array.from({ length: height }, () => Array(width).fill(-1)); }

  function resizeLayer(layer, width, height) {
    const resized = createLayer(width, height);
    const oldHeight = Math.min(height, layer.length);
    for (let y = 0; y < oldHeight; y++) {
      const oldWidth = Math.min(width, layer[y].length);
      for (let x = 0; x < oldWidth; x++) resized[y][x] = layer[y][x];
    }
    return resized;
  }

  function createGrid() {
    const width = clampNumber(els.gridWidthInput.value || NaN, 1, 512, 30);
    const height = clampNumber(els.gridHeightInput.value || NaN, 1, 512, 20);
    state.tileSize = clampNumber(els.tileSizeInput.value || NaN, 4, 256, 32);
    state.gridMode = normalizeGridMode(els.gridModeSelect.value);
    recalcTilesetOffsets();
    const first = !state.layers.length;
    state.layers = first ? [createLayer(width, height)] : state.layers.map(layer => resizeLayer(layer, width, height));
    ensureLayerMeta(); state.mapSelection = null; state.moveDrag = null;
    pushHistory(first ? "Created map" : "Resized map"); syncSizeInputs(); updateLayerSelect(); updateLayerList(); updateStats(); fitView();
    setStatus("The map is " + width + " × " + height + " cells of " + state.tileSize + " px.");
  }

  function addLayer() {
    const dimensions = getMapDimensions();
    const width = dimensions.width || clampNumber(els.gridWidthInput.value, 1, 512, 30);
    const height = dimensions.height || clampNumber(els.gridHeightInput.value, 1, 512, 20);
    state.layers.push(createLayer(width, height)); state.layerMeta.push({ visible: true, opacity: 1 }); state.currentLayer = state.layers.length - 1;
    pushHistory("Added layer"); updateLayerSelect(); updateLayerList(); drawMap(); updateStats();
  }

  function duplicateLayer() {
    const source = activeLayer();
    if (!source) return;
    const insertAt = state.currentLayer + 1;
    state.layers.splice(insertAt, 0, source.map(row => row.slice()));
    const meta = state.layerMeta[state.currentLayer] || { visible: true, opacity: 1 };
    state.layerMeta.splice(insertAt, 0, { ...meta });
    state.currentLayer = insertAt;
    pushHistory("Duplicated layer");
    updateLayerSelect();
    updateLayerList();
    drawMap();
    updateStats();
  }

  function deleteLayer(index) {
    if (state.layers.length < 2 || !state.layers[index]) return;
    state.layers.splice(index, 1); state.layerMeta.splice(index, 1);
    if (state.currentLayer > index || state.currentLayer >= state.layers.length) state.currentLayer -= 1;
    state.mapSelection = null;
    pushHistory("Deleted layer"); updateLayerSelect(); updateLayerList(); drawMap(); updateStats();
    setStatus("Deleted layer " + (index + 1) + ". Ctrl+Z brings it back.");
  }

  function updateLayerSelect() {
    els.layerSelect.innerHTML = "";
    state.layers.forEach((layer, index) => {
      const option = document.createElement("option");
      option.value = String(index); option.textContent = "Layer " + (index + 1); els.layerSelect.appendChild(option);
    });
    els.layerSelect.value = String(state.currentLayer);
  }

  function moveLayer(fromIndex, toIndex, commit = true) {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= state.layers.length || toIndex >= state.layers.length) return;
    const [layer] = state.layers.splice(fromIndex, 1);
    const [meta] = state.layerMeta.splice(fromIndex, 1);
    state.layers.splice(toIndex, 0, layer);
    state.layerMeta.splice(toIndex, 0, meta);
    if (state.currentLayer === fromIndex) state.currentLayer = toIndex;
    else if (fromIndex < state.currentLayer && toIndex >= state.currentLayer) state.currentLayer -= 1;
    else if (fromIndex > state.currentLayer && toIndex <= state.currentLayer) state.currentLayer += 1;
    if (commit) pushHistory("Reordered layers");
    updateLayerSelect(); updateLayerList(); drawMap(); updateStats();
  }

  function updateLayerList() {
    ensureLayerMeta();
    els.layerStats.textContent = state.layers.length + (state.layers.length === 1 ? " layer" : " layers");
    renderLayerPanel(els.layerList, {
      layers: state.layers,
      layerMeta: state.layerMeta,
      currentLayer: state.currentLayer,
      onSelect: selectLayer,
      onToggleVisible: toggleLayerVisibility,
      onClear: clearLayer,
      onDelete: deleteLayer,
      onMoveUp: index => moveLayer(index, Math.min(state.layers.length - 1, index + 1)),
      onMoveDown: index => moveLayer(index, Math.max(0, index - 1)),
      onOpacityInput: setLayerOpacityPreview,
      onOpacityCommit: commitLayerOpacity,
      onStartReorder: startLayerPointerReorder
    });
  }

  function selectLayer(index) {
    if (index < 0 || index >= state.layers.length) return;
    state.currentLayer = index;
    updateLayerSelect();
    updateLayerList();
    drawMap();
  }

  function toggleLayerVisibility(index) {
    ensureLayerMeta();
    if (!state.layerMeta[index]) return;
    state.layerMeta[index].visible = !state.layerMeta[index].visible;
    pushHistory("Changed layer visibility");
    updateLayerList();
    drawMap();
  }

  function setLayerOpacityPreview(index, value) {
    ensureLayerMeta();
    if (!state.layerMeta[index]) return;
    state.layerMeta[index].opacity = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 1));
    drawMap();
  }

  function commitLayerOpacity(index, value) {
    setLayerOpacityPreview(index, value);
    pushHistory("Changed layer opacity");
  }

  function startLayerPointerReorder(event, index) {
    if (event.button !== 0) return;
    event.preventDefault();
    selectLayer(index);
    state.layerReorderDrag = { pointerId: event.pointerId, fromIndex: index, currentIndex: index, active: true };
    els.layerList.classList.add("is-sorting");
    document.addEventListener("pointermove", onLayerPointerReorder);
    document.addEventListener("pointerup", stopLayerPointerReorder, { once: true });
    document.addEventListener("pointercancel", stopLayerPointerReorder, { once: true });
  }

  function onLayerPointerReorder(event) {
    const drag = state.layerReorderDrag;
    if (!drag || !drag.active || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    const rows = Array.from(els.layerList.querySelectorAll(".layer-row"));
    const targetRow = rows.find(row => {
      const rect = row.getBoundingClientRect();
      return event.clientY >= rect.top && event.clientY <= rect.bottom;
    });
    if (!targetRow) return;
    const toIndex = Number(targetRow.dataset.layerIndex);
    if (!Number.isInteger(toIndex) || toIndex === drag.currentIndex) return;
    moveLayer(drag.currentIndex, toIndex, false);
    drag.currentIndex = toIndex;
    state.layerReorderDrag = drag;
  }

  function stopLayerPointerReorder() {
    const drag = state.layerReorderDrag;
    if (!drag) return;
    state.layerReorderDrag = null;
    els.layerList.classList.remove("is-sorting");
    if (drag.currentIndex !== drag.fromIndex) pushHistory("Reordered layers");
    document.removeEventListener("pointermove", onLayerPointerReorder);
    document.removeEventListener("pointerup", stopLayerPointerReorder);
    document.removeEventListener("pointercancel", stopLayerPointerReorder);
  }

  function updateStats() {
    const d = getMapDimensions(), tileset = activeTileset();
    const painted = state.layers.reduce((sum, layer) => sum + layer.reduce((rows, row) => rows + row.filter(tile => tile >= 0).length, 0), 0);
    els.tilesetStats.textContent = tileset ? tileset.label + ", " + state.columns + " × " + state.rows + " tiles" : "";
    els.mapStats.textContent = d.width + " × " + d.height + " cells, " + painted + (painted === 1 ? " tile" : " tiles");
    els.mapEmpty.hidden = !!state.tilesets.length || painted > 0;
  }

  function setGridMode(mode) {
    state.gridMode = normalizeGridMode(mode);
    if (els.gridModeSelect) els.gridModeSelect.value = state.gridMode;
    resetPaintSourceSequenceTracking();
    updateStats();
    drawMap();
    if (state.autoFit) fitView();
    setStatus(state.gridMode === "isometric" ? "The map is shown as an isometric diamond." : "The map is shown straight.");
  }

  function markActive(attribute, value) {
    document.querySelectorAll("[" + attribute + "]").forEach(node => {
      const active = node.getAttribute(attribute) === value;
      node.classList.toggle("active", active);
      node.setAttribute("aria-pressed", String(active));
    });
  }

  function setBrushMode(mode) {
    state.brushMode = ["paint", "erase", "fill", "pick", "move"].includes(mode) ? mode : "paint";
    markActive("data-brush-mode", state.brushMode);
    els.mapCanvas.dataset.tool = state.brushMode;
    drawMap();
  }

  function setPaintSourceMode(mode) {
    state.paintOptions.sourceMode = normalizePaintSourceMode(mode);
    state.paintOptions.sequenceIndex = 0;
    state.paintOptions.lastCellKey = "";
    state.paintOptions.lastTile = -1;
    markActive("data-paint-source-mode", state.paintOptions.sourceMode);
    $("sourceHint").textContent = {
      stamp: "The selected tiles are placed together, as one block.",
      random: "Each cell gets a random tile of the selection.",
      forward: "Each new cell gets the next tile of the selection.",
      reverse: "Each new cell gets the previous tile of the selection.",
      pingpong: "The selection runs forward, then back.",
      noise: "The cell decides the tile, so painting again gives the same result."
    }[state.paintOptions.sourceMode];
    setStatus("Painting mode: " + paintOptionsLabel(state.paintOptions.sourceMode) + ".");
  }

  function resetPaintSourceSequenceTracking() {
    state.paintOptions.lastCellKey = "";
    state.paintOptions.lastTile = -1;
  }

  function setMapShapeMode(mode) {
    state.mapShapeMode = ["single", "rect", "rectOutline", "circle"].includes(mode) ? mode : "single";
    markActive("data-map-shape-mode", state.mapShapeMode);
    drawMap();
  }

  function setTilesetSelectMode(mode) {
    state.tilesetSelectMode = ["single", "rect", "rectOutline", "circle"].includes(mode) ? mode : "single";
    markActive("data-tileset-select-mode", state.tilesetSelectMode);
    els.tilesetCanvas.style.touchAction = state.tilesetSelectMode === "single" ? "pan-x pan-y" : "none";
    drawTileset();
  }

  function normalizeSmartBrushProfiles() {
    if (!state.smartBrush || typeof state.smartBrush !== "object") state.smartBrush = {};
    if (!Array.isArray(state.smartBrush.profiles) || !state.smartBrush.profiles.length) {
      state.smartBrush.profiles = [{ id: "default", name: "Brush 1", roles: state.smartBrush.roles && typeof state.smartBrush.roles === "object" ? state.smartBrush.roles : {} }];
    }
    state.smartBrush.profiles = state.smartBrush.profiles.map((profile, index) => ({
      id: String(profile.id || ("profile-" + Date.now() + "-" + index)),
      name: String(profile.name || ("Brush " + (index + 1))),
      roles: profile.roles && typeof profile.roles === "object" ? profile.roles : {},
      mirrorX: !!profile.mirrorX,
      mirrorY: !!profile.mirrorY
    }));
    if (!state.smartBrush.profiles.some(profile => profile.id === state.smartBrush.activeProfileId)) state.smartBrush.activeProfileId = state.smartBrush.profiles[0].id;
    delete state.smartBrush.roles;
  }

  function activeSmartBrushProfile() {
    normalizeSmartBrushProfiles();
    return state.smartBrush.profiles.find(profile => profile.id === state.smartBrush.activeProfileId) || state.smartBrush.profiles[0];
  }

  function activeSmartBrushRoles() {
    return activeSmartBrushProfile().roles;
  }

  function syncSmartBrushOrientationInputs() {
    const profile = activeSmartBrushProfile();
    if (els.smartBrushMirrorXInput) els.smartBrushMirrorXInput.checked = !!profile.mirrorX;
    if (els.smartBrushMirrorYInput) els.smartBrushMirrorYInput.checked = !!profile.mirrorY;
  }

  function setSmartBrushRoleMirror(axis, enabled) {
    const profile = activeSmartBrushProfile();
    if (axis === "x") profile.mirrorX = !!enabled;
    if (axis === "y") profile.mirrorY = !!enabled;
    syncSmartBrushOrientationInputs();
    setStatus("Inner corners " + (enabled ? "are" : "are not") + " mirrored " + (axis === "x" ? "left to right." : "top to bottom."));
  }

  function uniqueSmartBrushProfileId() {
    return "profile-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
  }

  function renderSmartBrushProfiles() {
    if (!els.smartBrushProfileTabs) return;
    normalizeSmartBrushProfiles();
    els.smartBrushProfileTabs.innerHTML = "";
    state.smartBrush.profiles.forEach(profile => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "smart-profile-tab";
      button.setAttribute("aria-pressed", String(profile.id === state.smartBrush.activeProfileId));
      button.textContent = button.title = profile.name;
      button.addEventListener("click", () => { state.smartBrush.activeProfileId = profile.id; renderSmartBrushManager(); drawMap(); els.smartBrushProfileTabs.querySelector("[aria-pressed=true]").focus(); setStatus("Wall brush: " + profile.name + "."); });
      els.smartBrushProfileTabs.appendChild(button);
    });
  }

  function addSmartBrushProfile(copyActive = false) {
    normalizeSmartBrushProfiles();
    const source = copyActive ? activeSmartBrushProfile() : null;
    const profile = {
      id: uniqueSmartBrushProfileId(),
      name: (copyActive && source ? source.name + " copy" : "Brush " + (state.smartBrush.profiles.length + 1)),
      roles: source ? { ...source.roles } : {},
      mirrorX: !!(source && source.mirrorX),
      mirrorY: !!(source && source.mirrorY)
    };
    state.smartBrush.profiles.push(profile);
    state.smartBrush.activeProfileId = profile.id;
    renderSmartBrushManager();
    setStatus("Added wall brush " + profile.name + ".");
  }

  // Small dialog for a name or a yes/no question. Gives null when cancelled.
  function ask({ title, text = "", value, confirm = "OK", danger = false }) {
    const dialog = $("askDialog"), input = $("askInput"), button = $("askConfirm");
    $("askTitle").textContent = title;
    $("askText").textContent = text; $("askText").hidden = !text;
    input.hidden = value === undefined; input.value = value || "";
    button.textContent = confirm; button.classList.toggle("primary", !danger); button.classList.toggle("danger", danger);
    dialog.returnValue = "";
    dialog.showModal();
    if (value !== undefined) input.select();
    return new Promise(resolve => dialog.addEventListener("close", () => resolve(dialog.returnValue === "ok" ? input.value.trim() : null), { once: true }));
  }

  async function renameSmartBrushProfile() {
    const profile = activeSmartBrushProfile();
    const name = await ask({ title: "Rename wall brush", value: profile.name, confirm: "Rename" });
    if (!name) return;
    profile.name = name;
    renderSmartBrushManager();
    setStatus("Renamed the wall brush to " + name + ".");
  }

  function deleteSmartBrushProfile() {
    normalizeSmartBrushProfiles();
    if (state.smartBrush.profiles.length <= 1) {
      activeSmartBrushProfile().roles = {};
      renderSmartBrushManager();
      setSmartBrushEnabled(false);
      setStatus("Cleared the last wall brush.");
      return;
    }
    const index = state.smartBrush.profiles.findIndex(profile => profile.id === state.smartBrush.activeProfileId);
    const [removed] = state.smartBrush.profiles.splice(Math.max(0, index), 1);
    state.smartBrush.activeProfileId = state.smartBrush.profiles[Math.max(0, index - 1)].id;
    renderSmartBrushManager();
    setStatus("Deleted wall brush " + removed.name + ".");
  }

  const smartBrushRoles = [
    { role: "single", label: "Single", hint: "Dot or isolated post", mask: 0, icon: "connect" },
    { role: "hStart", label: "Line left cap", hint: "Connects right", mask: 2, visualMask: 8, icon: "connect" },
    { role: "hMid", label: "Line middle, across", hint: "Connects left + right", mask: 10, icon: "connect" },
    { role: "hEnd", label: "Line right cap", hint: "Connects left", mask: 8, visualMask: 2, icon: "connect" },
    { role: "vStart", label: "Line top cap", hint: "Connects down", mask: 4, visualMask: 1, icon: "connect" },
    { role: "vMid", label: "Line middle, down", hint: "Connects up + down", mask: 5, icon: "connect" },
    { role: "vEnd", label: "Line bottom cap", hint: "Connects up", mask: 1, visualMask: 4, icon: "connect" },
    { role: "cornerSE", label: "Corner up-left", hint: "Visible top + left corner", mask: 6, visualMask: 9, icon: "edge" },
    { role: "cornerSW", label: "Corner up-right", hint: "Visible top + right corner", mask: 12, visualMask: 3, icon: "edge" },
    { role: "cornerNE", label: "Corner down-left", hint: "Visible bottom + left corner", mask: 3, visualMask: 12, icon: "edge" },
    { role: "cornerNW", label: "Corner down-right", hint: "Visible bottom + right corner", mask: 9, visualMask: 6, icon: "edge" },
    { role: "innerNW", label: "Inner corner up-left", hint: "Cutout at top-left", mask: 15, visualMask: 9, icon: "inner" },
    { role: "innerNE", label: "Inner corner up-right", hint: "Cutout at top-right", mask: 15, visualMask: 3, icon: "inner" },
    { role: "innerSE", label: "Inner corner down-right", hint: "Cutout at bottom-right", mask: 15, visualMask: 6, icon: "inner" },
    { role: "innerSW", label: "Inner corner down-left", hint: "Cutout at bottom-left", mask: 15, visualMask: 12, icon: "inner" },
    { role: "cross", label: "Center", hint: "Fully surrounded tile", mask: 15, visualMask: 0, icon: "edge" },
    { role: "teeN", label: "Top edge", hint: "Visible top edge", mask: 14, visualMask: 1, icon: "edge" },
    { role: "teeE", label: "Right edge", hint: "Visible right edge", mask: 13, visualMask: 2, icon: "edge" },
    { role: "teeS", label: "Bottom edge", hint: "Visible bottom edge", mask: 11, visualMask: 4, icon: "edge" },
    { role: "teeW", label: "Left edge", hint: "Visible left edge", mask: 7, visualMask: 8, icon: "edge" }
  ];

  function transformedBrushTiles() {
    return applyBrushMirror(normalizeBrushTiles(state.brushTiles, state.selectedTile), {
      mirrorX: state.brushMirrorX,
      mirrorY: state.brushMirrorY
    });
  }

  function brushSize(brush) {
    return getBrushSize(brush);
  }

  function mirrorText(what, x, y) {
    if (!x && !y) return what + " is not mirrored.";
    return what + " is mirrored " + [x && "left to right", y && "top to bottom"].filter(Boolean).join(" and ") + ".";
  }

  function setBrushMirror(axis, enabled) {
    if (axis === "x") state.brushMirrorX = !!enabled;
    if (axis === "y") state.brushMirrorY = !!enabled;
    if (els.brushMirrorXInput) els.brushMirrorXInput.checked = state.brushMirrorX;
    if (els.brushMirrorYInput) els.brushMirrorYInput.checked = state.brushMirrorY;
    updateStats();
    drawMap();
    setStatus(mirrorText("The brush", state.brushMirrorX, state.brushMirrorY));
  }

  function flipCurrentBrush(axis) {
    state.brushTiles = flipBrushTiles(state.brushTiles, axis);
    drawTileset();
    drawMap();
    setStatus("Flipped the brush " + (axis === "y" ? "top to bottom." : "left to right."));
  }

  function mirroredAnchorsForBrush(x, y, brush) {
    const d = getMapDimensions();
    const size = brushSize(brush);
    const anchors = [{ x, y }];
    const add = (mx, my) => {
      const key = mx + "," + my;
      if (!anchors.some(anchor => anchor.x + "," + anchor.y === key)) anchors.push({ x: mx, y: my });
    };
    if (state.mirrorX) add(d.width - x - size.width, y);
    if (state.mirrorY) add(x, d.height - y - size.height);
    if (state.mirrorX && state.mirrorY) add(d.width - x - size.width, d.height - y - size.height);
    return anchors;
  }

  function mirroredCells(cells) {
    const d = getMapDimensions();
    const unique = new Map();
    const add = (x, y) => { if (inBounds(x, y)) unique.set(x + "," + y, { x, y }); };
    cells.forEach(cell => {
      add(cell.x, cell.y);
      if (state.mirrorX) add(d.width - 1 - cell.x, cell.y);
      if (state.mirrorY) add(cell.x, d.height - 1 - cell.y);
      if (state.mirrorX && state.mirrorY) add(d.width - 1 - cell.x, d.height - 1 - cell.y);
    });
    return Array.from(unique.values());
  }

  function setMirror(axis, enabled) {
    if (axis === "x") state.mirrorX = !!enabled;
    if (axis === "y") state.mirrorY = !!enabled;
    if (els.mirrorXInput) els.mirrorXInput.checked = state.mirrorX;
    if (els.mirrorYInput) els.mirrorYInput.checked = state.mirrorY;
    drawMap();
    setStatus(mirrorText("Painting", state.mirrorX, state.mirrorY));
  }

  function setSmartBrushEnabled(enabled) {
    state.smartBrush.enabled = !!enabled;
    if (els.smartBrushEnabledInput) els.smartBrushEnabledInput.checked = state.smartBrush.enabled;
    drawMap();
  }

  function normalizeSmartRoleTiles(value) {
    const unique = [];
    function visit(entry) {
      if (Array.isArray(entry)) {
        entry.forEach(visit);
        return;
      }
      const id = Number(entry);
      if (Number.isFinite(id) && id >= 0 && !unique.includes(id)) unique.push(id);
    }
    visit(value);
    return unique;
  }

  function smartRoleTileList(role) {
    return normalizeSmartRoleTiles(activeSmartBrushRoles()[role]);
  }

  function setSmartRoleTileList(role, tiles) {
    const list = normalizeSmartRoleTiles(tiles);
    if (!list.length) {
      delete activeSmartBrushRoles()[role];
    } else {
      activeSmartBrushRoles()[role] = list.length === 1 ? list[0] : list;
    }
  }

  function addSmartRoleTile(role, tile) {
    if (!Number.isFinite(tile) || tile < 0) {
      setStatus("Select a tile in the tileset first.", "error");
      return;
    }
    setSmartRoleTileList(role, [...smartRoleTileList(role), tile]);
  }

  function removeSmartRoleTile(role, tile) {
    setSmartRoleTileList(role, smartRoleTileList(role).filter(value => value !== tile));
  }

  function replaceSmartRoleTile(role, tile) {
    if (!Number.isFinite(tile) || tile < 0) {
      setStatus("Select a tile in the tileset first.", "error");
      return;
    }
    setSmartRoleTileList(role, [tile]);
  }

  function selectedBrushTileList() {
    return normalizeSmartRoleTiles(cropBrushToContent(state.brushTiles).flat());
  }

  function replaceSmartRoleSelection(role) {
    const tiles = selectedBrushTileList();
    if (!tiles.length) {
      setStatus("Select tiles in the tileset first.", "error");
      return false;
    }
    setSmartRoleTileList(role, tiles);
    return true;
  }

  function addSmartRoleSelection(role) {
    const tiles = selectedBrushTileList();
    if (!tiles.length) {
      setStatus("Select tiles in the tileset first.", "error");
      return false;
    }
    setSmartRoleTileList(role, [...smartRoleTileList(role), ...tiles]);
    return true;
  }

  function smartVariantIndex(role, x, y, count) {
    if (count <= 1) return 0;
    const hash = Math.abs((((x + 101) * 73856093) ^ ((y + 37) * 19349663) ^ (role.length * 83492791)) | 0);
    return hash % count;
  }

  function mirroredInnerCornerRole(role) {
    const profile = activeSmartBrushProfile();
    let mapped = role;
    if (profile.mirrorX) {
      const mapX = {
        innerNW: "innerNE", innerNE: "innerNW",
        innerSW: "innerSE", innerSE: "innerSW"
      };
      mapped = mapX[mapped] || mapped;
    }
    if (profile.mirrorY) {
      const mapY = {
        innerNW: "innerSW", innerSW: "innerNW",
        innerNE: "innerSE", innerSE: "innerNE"
      };
      mapped = mapY[mapped] || mapped;
    }
    return mapped;
  }

  function pickSmartRoleTile(role, x = 0, y = 0) {
    const tiles = smartRoleTileList(role);
    return tiles.length ? tiles[smartVariantIndex(role, x, y, tiles.length)] : undefined;
  }

  function smartRoleTiles() {
    return Array.from(new Set(Object.values(activeSmartBrushRoles()).flatMap(normalizeSmartRoleTiles)));
  }

  function isSmartTile(tile) {
    return tile >= 0 && smartRoleTiles().includes(tile);
  }

  function smartFallbackAt(x, y, ...roles) {
    for (const role of roles) {
      const tile = pickSmartRoleTile(role, x, y);
      if (Number.isFinite(tile) && tile >= 0) return tile;
    }
    return Number.isFinite(state.selectedTile) ? state.selectedTile : 0;
  }

  function smartCellKey(x, y) {
    return x + "," + y;
  }

  function cellSetFromList(cells) {
    const set = new Set();
    (Array.isArray(cells) ? cells : []).forEach(cell => {
      if (!cell || !Number.isFinite(cell.x) || !Number.isFinite(cell.y) || !inBounds(cell.x, cell.y)) return;
      set.add(smartCellKey(cell.x, cell.y));
    });
    return set;
  }

  function chooseSmartTile(mask, x = 0, y = 0) {
    const n = !!(mask & 1), e = !!(mask & 2), s = !!(mask & 4), w = !!(mask & 8);
    const nw = !!(mask & 16), ne = !!(mask & 32), se = !!(mask & 64), sw = !!(mask & 128);
    const count = [n, e, s, w].filter(Boolean).length;
    if (count === 0) return smartFallbackAt(x, y, "single", "cross", "hMid", "vMid");
    // Four cardinal neighbors with a missing diagonal means this tile borders an inner hole/cutout.
    if (count === 4) {
      if (!nw) return smartFallbackAt(x, y, "innerNW", "cross", "single", "hMid", "vMid");
      if (!ne) return smartFallbackAt(x, y, "innerNE", "cross", "single", "hMid", "vMid");
      if (!se) return smartFallbackAt(x, y, "innerSE", "cross", "single", "hMid", "vMid");
      if (!sw) return smartFallbackAt(x, y, "innerSW", "cross", "single", "hMid", "vMid");
      return smartFallbackAt(x, y, "cross", "single", "hMid", "vMid");
    }
    // Three neighbors means one exposed side. These double as terrain edge roles when a 3x3 tile block is auto-mapped.
    if (count === 3) {
      if (!n) return smartFallbackAt(x, y, "teeN", "cross", "single", "hMid", "vMid");
      if (!e) return smartFallbackAt(x, y, "teeE", "cross", "single", "vMid", "hMid");
      if (!s) return smartFallbackAt(x, y, "teeS", "cross", "single", "hMid", "vMid");
      return smartFallbackAt(x, y, "teeW", "cross", "single", "vMid", "hMid");
    }
    if (n && s && !e && !w) return smartFallbackAt(x, y, "vMid", "single", "cross");
    if (e && w && !n && !s) return smartFallbackAt(x, y, "hMid", "single", "cross");
    if (e && s) return smartFallbackAt(x, y, "cornerSE", "teeN", "teeW", "hMid", "vMid", "single");
    if (w && s) return smartFallbackAt(x, y, "cornerSW", "teeN", "teeE", "hMid", "vMid", "single");
    if (e && n) return smartFallbackAt(x, y, "cornerNE", "teeS", "teeW", "hMid", "vMid", "single");
    if (w && n) return smartFallbackAt(x, y, "cornerNW", "teeS", "teeE", "hMid", "vMid", "single");
    if (e) return smartFallbackAt(x, y, "hStart", "hMid", "single", "cross");
    if (w) return smartFallbackAt(x, y, "hEnd", "hMid", "single", "cross");
    if (s) return smartFallbackAt(x, y, "vStart", "vMid", "single", "cross");
    if (n) return smartFallbackAt(x, y, "vEnd", "vMid", "single", "cross");
    return smartFallbackAt(x, y, "single", "cross", "hMid", "vMid");
  }

  function isSmartOccupied(layer, x, y, extraFilled = null) {
    if (!inBounds(x, y)) return false;
    if (extraFilled && extraFilled.has(smartCellKey(x, y))) return true;
    return isSmartTile(layer[y][x]);
  }

  function smartMaskAt(layer, x, y, extraFilled = null) {
    let mask = 0;
    if (isSmartOccupied(layer, x, y - 1, extraFilled)) mask |= 1;
    if (isSmartOccupied(layer, x + 1, y, extraFilled)) mask |= 2;
    if (isSmartOccupied(layer, x, y + 1, extraFilled)) mask |= 4;
    if (isSmartOccupied(layer, x - 1, y, extraFilled)) mask |= 8;
    if (isSmartOccupied(layer, x - 1, y - 1, extraFilled)) mask |= 16;
    if (isSmartOccupied(layer, x + 1, y - 1, extraFilled)) mask |= 32;
    if (isSmartOccupied(layer, x + 1, y + 1, extraFilled)) mask |= 64;
    if (isSmartOccupied(layer, x - 1, y + 1, extraFilled)) mask |= 128;
    return mask;
  }

  function refreshSmartCell(layer, x, y, extraFilled = null) {
    if (!inBounds(x, y) || !isSmartTile(layer[y][x])) return false;
    const next = chooseSmartTile(smartMaskAt(layer, x, y, extraFilled), x, y);
    if (layer[y][x] === next) return false;
    layer[y][x] = next;
    return true;
  }

  function refreshSmartTilesAcrossLayers() {
    let changed = false;
    state.layers.forEach(layer => {
      layer.forEach((row, y) => row.forEach((tile, x) => {
        if (!isSmartTile(tile)) return;
        if (refreshSmartCell(layer, x, y)) changed = true;
      }));
    });
    return changed;
  }

  function paintSmartCells(cells, erase, options = {}) {
    const layer = activeLayer();
    if (!layer) return false;
    const extraFilled = erase ? null : cellSetFromList(options.extraFilledCells);
    const unique = new Map();
    cells.forEach(cell => { if (inBounds(cell.x, cell.y)) unique.set(cell.x + "," + cell.y, cell); });
    if (!unique.size) return false;
    let changed = false;
    const affected = new Map();
    unique.forEach(cell => {
      const next = erase ? -1 : smartFallbackAt(cell.x, cell.y, "single", "hMid", "vMid");
      if (layer[cell.y][cell.x] !== next) { layer[cell.y][cell.x] = next; changed = true; }
      [
        {x:cell.x,y:cell.y},{x:cell.x+1,y:cell.y},{x:cell.x-1,y:cell.y},{x:cell.x,y:cell.y+1},{x:cell.x,y:cell.y-1},
        {x:cell.x-1,y:cell.y-1},{x:cell.x+1,y:cell.y-1},{x:cell.x+1,y:cell.y+1},{x:cell.x-1,y:cell.y+1}
      ].forEach(c => affected.set(c.x + "," + c.y, c));
    });
    affected.forEach(cell => { if (refreshSmartCell(layer, cell.x, cell.y, extraFilled)) changed = true; });
    return changed;
  }

  function smartCellsForBrushAt(x, y) {
    const brush = transformedBrushTiles();
    const cells = [];
    mirroredAnchorsForBrush(x, y, brush).forEach(anchor => {
      brush.forEach((row, by) => row.forEach((tile, bx) => { if (tile >= 0) cells.push({ x: anchor.x + bx, y: anchor.y + by }); }));
    });
    return cells;
  }

  function cropBrushToContent(brush) {
    const normalized = normalizeBrushTiles(brush);
    let minX = Infinity, minY = Infinity, maxX = -1, maxY = -1;
    normalized.forEach((row, y) => row.forEach((tile, x) => {
      if (Number.isFinite(tile) && tile >= 0) {
        minX = Math.min(minX, x); minY = Math.min(minY, y);
        maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
      }
    }));
    if (maxX < 0 || maxY < 0) return [];
    const cropped = [];
    for (let y = minY; y <= maxY; y++) cropped.push(normalized[y].slice(minX, maxX + 1));
    return cropped;
  }

  function brushIslands(brush) {
    const normalized = normalizeBrushTiles(brush, -1);
    const visited = new Set();
    const islands = [];
    const key = (x, y) => x + "," + y;
    const tileAt = (x, y) => normalized[y] && Number.isFinite(normalized[y][x]) && normalized[y][x] >= 0 ? normalized[y][x] : undefined;
    normalized.forEach((row, y) => row.forEach((tile, x) => {
      if (!Number.isFinite(tile) || tile < 0 || visited.has(key(x, y))) return;
      const cells = [];
      const stack = [{ x, y }];
      visited.add(key(x, y));
      while (stack.length) {
        const cell = stack.pop();
        cells.push({ ...cell, tile: tileAt(cell.x, cell.y) });
        [{x:cell.x + 1,y:cell.y},{x:cell.x - 1,y:cell.y},{x:cell.x,y:cell.y + 1},{x:cell.x,y:cell.y - 1}].forEach(next => {
          const nextKey = key(next.x, next.y);
          if (visited.has(nextKey) || !Number.isFinite(tileAt(next.x, next.y))) return;
          visited.add(nextKey);
          stack.push(next);
        });
      }
      const xs = cells.map(cell => cell.x), ys = cells.map(cell => cell.y);
      const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
      const mapped = new Map(cells.map(cell => [key(cell.x, cell.y), cell.tile]));
      const islandBrush = [];
      for (let by = minY; by <= maxY; by++) {
        const outRow = [];
        for (let bx = minX; bx <= maxX; bx++) outRow.push(mapped.has(key(bx, by)) ? mapped.get(key(bx, by)) : -1);
        islandBrush.push(outRow);
      }
      islands.push({ brush: islandBrush, width: maxX - minX + 1, height: maxY - minY + 1, tileCount: cells.length });
    }));
    return islands;
  }

  function brushTileMap(brush) {
    const normalized = normalizeBrushTiles(brush, -1);
    const cells = new Map();
    normalized.forEach((row, y) => row.forEach((tile, x) => {
      if (Number.isFinite(tile) && tile >= 0) cells.set(smartCellKey(x, y), { x, y, tile });
    }));
    return cells;
  }

  function brushFromTileMap(cells) {
    const list = Array.from(cells.values());
    if (!list.length) return [];
    const xs = list.map(cell => cell.x), ys = list.map(cell => cell.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const brush = [];
    for (let y = minY; y <= maxY; y++) {
      const row = [];
      for (let x = minX; x <= maxX; x++) {
        const hit = cells.get(smartCellKey(x, y));
        row.push(hit ? hit.tile : -1);
      }
      brush.push(row);
    }
    return brush;
  }

  function extractInlineInnerCornerBrushes(brush) {
    const normalized = normalizeBrushTiles(brush, -1);
    const width = Math.max(1, ...normalized.map(row => row.length));
    const height = Math.max(1, normalized.length);
    if (width < 4 || height < 3) return null;
    const tileAt = (x, y) => normalized[y] && Number.isFinite(normalized[y][x]) && normalized[y][x] >= 0 ? normalized[y][x] : undefined;
    for (let y = 0; y <= height - 2; y++) {
      for (let x = 0; x <= width - 2; x++) {
        const innerBrush = [
          [tileAt(x, y), tileAt(x + 1, y)],
          [tileAt(x, y + 1), tileAt(x + 1, y + 1)]
        ];
        if (normalizeSmartRoleTiles(innerBrush).length !== 4) continue;
        const remaining = brushTileMap(normalized);
        remaining.delete(smartCellKey(x, y));
        remaining.delete(smartCellKey(x + 1, y));
        remaining.delete(smartCellKey(x, y + 1));
        remaining.delete(smartCellKey(x + 1, y + 1));
        const mainBrush = brushFromTileMap(remaining);
        const islands = brushIslands(mainBrush).sort((a, b) => b.tileCount - a.tileCount);
        const main = islands[0];
        const isFilledRectangle = !!main && main.tileCount === main.width * main.height;
        if (!main || islands.length !== 1 || main.width < 3 || main.height < 3 || !isFilledRectangle) continue;
        return { mainBrush: main.brush, innerCornerBrushes: [innerBrush] };
      }
    }
    return null;
  }

  function smartAutoMapBrushParts(brush) {
    const inlineInnerCorners = extractInlineInnerCornerBrushes(brush);
    if (inlineInnerCorners) return inlineInnerCorners;
    const islands = brushIslands(brush).sort((a, b) => b.tileCount - a.tileCount);
    const main = islands[0] || null;
    const innerCornerBrushes = islands
      .filter((island, index) => index > 0 && island.width === 2 && island.height === 2 && island.tileCount === 4)
      .map(island => island.brush);
    return { mainBrush: main ? main.brush : cropBrushToContent(brush), innerCornerBrushes };
  }

  function mapInnerCornerBrush(brush, put) {
    const at = (x, y) => brush[y] && Number.isFinite(brush[y][x]) && brush[y][x] >= 0 ? brush[y][x] : undefined;
    put(mirroredInnerCornerRole("innerNW"), at(0, 0));
    put(mirroredInnerCornerRole("innerNE"), at(1, 0));
    put(mirroredInnerCornerRole("innerSE"), at(1, 1));
    put(mirroredInnerCornerRole("innerSW"), at(0, 1));
  }

  function autoMapSmartBrushFromSelection(appendVariants = false) {
    if (!state.tilesets.length) { setStatus("Add a tileset first.", "error"); return; }
    const brushParts = smartAutoMapBrushParts(state.brushTiles);
    const brush = cropBrushToContent(brushParts.mainBrush);
    if (!brush.length) {
      setStatus("Select a block of 3 × 3 tiles, a strip of 3 or one tile in the tileset first.", "error");
      return;
    }
    const at = (x, y) => brush[y] && Number.isFinite(brush[y][x]) && brush[y][x] >= 0 ? brush[y][x] : undefined;
    const cleanTiles = tiles => normalizeSmartRoleTiles(tiles);
    const put = (roles, tiles) => {
      const list = cleanTiles(tiles);
      if (!list.length) return;
      (Array.isArray(roles) ? roles : [roles]).forEach(role => {
        const current = appendVariants ? normalizeSmartRoleTiles(mapped[role] ?? smartRoleTileList(role)) : [];
        const next = appendVariants ? [...current, ...list] : list;
        const unique = normalizeSmartRoleTiles(next);
        mapped[role] = unique.length === 1 ? unique[0] : unique;
      });
    };
    const rowTiles = (y, x0, x1) => {
      const tiles = [];
      for (let x = x0; x <= x1; x++) tiles.push(at(x, y));
      return cleanTiles(tiles);
    };
    const colTiles = (x, y0, y1) => {
      const tiles = [];
      for (let y = y0; y <= y1; y++) tiles.push(at(x, y));
      return cleanTiles(tiles);
    };
    const rectTiles = (x0, y0, x1, y1) => {
      const tiles = [];
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) tiles.push(at(x, y));
      return cleanTiles(tiles);
    };
    const all = cleanTiles(brush.flat());
    const width = Math.max(1, ...brush.map(row => row.length));
    const height = Math.max(1, brush.length);
    const mapped = {};

    if (!all.length) {
      setStatus("The selection has no tiles.", "error");
      return;
    }

    if (width >= 3 && height >= 3) {
      const top = rowTiles(0, 1, width - 2);
      const bottom = rowTiles(height - 1, 1, width - 2);
      const left = colTiles(0, 1, height - 2);
      const right = colTiles(width - 1, 1, height - 2);
      const center = rectTiles(1, 1, width - 2, height - 2);
      put(["cornerSE", "hStart", "vStart"], at(0, 0));
      put(["cornerSW", "hEnd"], at(width - 1, 0));
      put(["cornerNE", "vEnd"], at(0, height - 1));
      put("cornerNW", at(width - 1, height - 1));
      put(["teeN", "hMid"], top);
      put("teeS", bottom);
      put(["teeW", "vMid"], left);
      put("teeE", right);
      put(["cross", "single"], center.length ? center : all[Math.floor(all.length / 2)]);
      const midX = Math.floor(width / 2), midY = Math.floor(height / 2);
      if (!Number.isFinite(at(midX, midY))) {
        put("innerSE", at(midX - 1, midY - 1));
        put("innerSW", at(midX + 1, midY - 1));
        put("innerNE", at(midX - 1, midY + 1));
        put("innerNW", at(midX + 1, midY + 1));
      }
    } else if (width >= 3) {
      put("hStart", at(0, 0));
      put("hMid", rowTiles(0, 1, width - 2));
      put("hEnd", at(width - 1, 0));
      put("single", mapped.hMid || all[0]);
    } else if (height >= 3) {
      put("vStart", at(0, 0));
      put("vMid", colTiles(0, 1, height - 2));
      put("vEnd", at(0, height - 1));
      put("single", mapped.vMid || all[0]);
    } else {
      put(["single", "hMid", "vMid", "cross"], all);
    }
    (brushParts.innerCornerBrushes || []).forEach(innerBrush => mapInnerCornerBrush(innerBrush, put));

    if (!Object.keys(mapped).length) {
      setStatus("That selection does not fit. Try a block of 3 × 3 tiles, a strip of 3, or set the positions one by one.", "error");
      return;
    }
    Object.entries(mapped).forEach(([role, value]) => setSmartRoleTileList(role, value));
    renderSmartBrushManager();
    setSmartBrushEnabled(true);
    const assignedRoles = Object.keys(mapped).filter(role => smartRoleTileList(role).length);
    const variantCount = assignedRoles.reduce((sum, role) => sum + smartRoleTileList(role).length, 0);
    setStatus((appendVariants ? "Added variants. " : "") + "Filled " + assignedRoles.length + " positions with " + variantCount + " tile" + (variantCount === 1 ? "" : "s") + ".");
  }

  function drawSmartConnectionIcon(canvas, mask, mode = "connect") {
    const ctx = canvas.getContext("2d");
    canvas.width = canvas.height = 54;
    ctx.strokeStyle = colors.line; ctx.lineWidth = 1; ctx.strokeRect(9.5, 9.5, 35, 35);
    ctx.strokeStyle = ctx.fillStyle = colors.muted; ctx.lineCap = "round";
    const line = (x1, y1, x2, y2, width = 7) => { ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
    if (mode === "edge" || mode === "inner") {
      if (mask === 0) { ctx.fillRect(19, 19, 16, 16); return; }
      if (mode === "inner") {
        ctx.fillRect(15, 15, 24, 24);
        ctx.clearRect(20, 20, 14, 14);
      }
      if (mask & 1) line(16, 14, 38, 14, 6);
      if (mask & 2) line(40, 16, 40, 38, 6);
      if (mask & 4) line(16, 40, 38, 40, 6);
      if (mask & 8) line(14, 16, 14, 38, 6);
      return;
    }
    ctx.beginPath(); ctx.arc(27, 27, 4, 0, Math.PI * 2); ctx.fill();
    if (mask & 1) line(27, 27, 27, 8);
    if (mask & 2) line(27, 27, 46, 27);
    if (mask & 4) line(27, 27, 27, 46);
    if (mask & 8) line(27, 27, 8, 27);
  }

  function drawTileAt(ctx, tile, x, y, size) {
    const hit = resolveTile(tile);
    if (!hit) return;
    const source = tilesetTileSize(hit.tileset);
    ctx.imageSmoothingEnabled = source > size;
    ctx.drawImage(hit.tileset.image, (hit.local % hit.tileset.columns) * source, Math.floor(hit.local / hit.tileset.columns) * source, source, source, x, y, size, size);
  }

  // One tile, or the first four variants and how many more there are.
  function drawSmartTilePreview(canvas, tiles) {
    const ctx = canvas.getContext("2d");
    canvas.width = canvas.height = 54;
    if (tiles.length === 1) { drawTileAt(ctx, tiles[0], 3, 3, 48); return; }
    tiles.slice(0, 4).forEach((tile, index) => drawTileAt(ctx, tile, 3 + (index % 2) * 25, 3 + Math.floor(index / 2) * 25, 23));
    if (tiles.length > 4) {
      ctx.fillStyle = colors.raised; ctx.fillRect(24, 32, 30, 22);
      ctx.fillStyle = colors.text; ctx.font = "600 17px Inter, system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("+" + (tiles.length - 4), 39, 44);
    }
  }

  function renderSmartBrushManager() {
    renderSmartBrushProfiles();
    syncSmartBrushOrientationInputs();
    const focused = els.smartBrushRoleGrid.contains(document.activeElement);
    els.smartBrushRoleGrid.innerHTML = "";
    smartBrushRoles.forEach(({ role, label, mask, visualMask, icon: kind }) => {
      const tiles = smartRoleTileList(role), button = document.createElement("button"), canvas = document.createElement("canvas");
      button.type = "button";
      button.className = "smart-role" + (tiles.length ? " is-set" : "");
      button.dataset.role = role;
      button.title = label + (tiles.length ? "" : " (not set)");
      button.setAttribute("aria-label", button.title);
      button.setAttribute("aria-pressed", String(role === state.selectedRole));
      if (tiles.length) drawSmartTilePreview(canvas, tiles); else drawSmartConnectionIcon(canvas, visualMask ?? mask, kind);
      button.append(canvas);
      button.addEventListener("click", () => { state.selectedRole = role; renderSmartBrushManager(); });
      els.smartBrushRoleGrid.append(button);
      if (focused && role === state.selectedRole) button.focus();
    });
    renderSmartRoleDetail();
  }

  function renderSmartRoleDetail() {
    const { role, label, hint } = smartBrushRoles.find(entry => entry.role === state.selectedRole);
    const tiles = smartRoleTileList(role), detail = els.smartRoleDetail;
    const focusedAct = detail.contains(document.activeElement) ? document.activeElement.dataset.act : "";
    const action = (act, name, text, title) => "<button class='small' type='button' data-act='" + act + "' title='" + title + "'>" + icon(name) + text + "</button>";
    detail.innerHTML = "<div class='smart-role-name'><strong>" + label + "</strong><small>" + hint + "</small></div><div class='smart-variant-list'></div><div class='smart-role-actions'>"
      + action("use", "arrow-repeat", "Set tile", "Use only the selected tile here") + action("add", "plus-lg", "Add tile", "Add the selected tile as a variant")
      + action("replaceSelection", "grid-3x3-gap", "Set selection", "Use only the tiles selected in the tileset here") + action("addSelection", "plus-square", "Add selection", "Add all tiles selected in the tileset as variants")
      + "</div>" + action("clear", "x-lg", "Clear this position", "Remove all tiles from this position");
    const list = detail.querySelector(".smart-variant-list");
    tiles.forEach(tile => {
      const chip = document.createElement("button"), canvas = document.createElement("canvas");
      chip.type = "button"; chip.className = "smart-variant"; chip.title = "Remove tile " + tile; chip.setAttribute("aria-label", chip.title);
      canvas.width = canvas.height = 32;
      drawTileAt(canvas.getContext("2d"), tile, 0, 0, 32);
      chip.append(canvas);
      chip.insertAdjacentHTML("beforeend", icon("x"));
      chip.addEventListener("click", () => { removeSmartRoleTile(role, tile); renderSmartBrushManager(); drawMap(); setStatus("Removed tile " + tile + " from " + label.toLowerCase() + "."); });
      list.append(chip);
    });
    if (!tiles.length) list.innerHTML = "<small>No tile set</small>";
    const run = (act, change) => detail.querySelector("[data-act='" + act + "']").addEventListener("click", () => {
      if (!state.tilesets.length && act !== "clear") { setStatus("Add a tileset first.", "error"); return; }
      if (change() === false) return;
      renderSmartBrushManager();
      if (act === "clear") drawMap(); else setSmartBrushEnabled(true);
      const count = smartRoleTileList(role).length;
      setStatus(label + (count ? " uses " + count + (count === 1 ? " tile." : " tiles.") : " is empty now."));
    });
    run("use", () => replaceSmartRoleTile(role, state.selectedTile));
    run("add", () => addSmartRoleTile(role, state.selectedTile));
    run("replaceSelection", () => replaceSmartRoleSelection(role));
    run("addSelection", () => addSmartRoleSelection(role));
    run("clear", () => setSmartRoleTileList(role, []));
    detail.querySelector("[data-act='clear']").disabled = !tiles.length;
    if (focusedAct) detail.querySelector("[data-act='" + focusedAct + "']").focus();
  }

  function setSingleSelectedTile(tile) {
    const max = Math.max(0, state.columns * state.rows - 1);
    const local = Math.max(0, Math.min(max, tile));
    state.selectedTile = activeLocalToGlobal(local);
    state.brushTiles = [[state.selectedTile]];
    drawTileset();
  }

  // Selects a tile anywhere, also in a tileset that is not shown right now.
  function pickTile(tile) {
    const hit = resolveTile(tile);
    if (hit && hit.tileset !== activeTileset()) {
      state.activeTilesetIndex = state.tilesets.indexOf(hit.tileset);
      syncActiveTilesetFields(); renderTilesetTabs(); updateStats();
    }
    state.selectedTile = tile; state.brushTiles = [[tile]];
    drawTileset(); setBrushMode("paint"); setStatus("Picked tile " + tile + ".");
  }

  function tilesetCellFromEvent(event) {
    const rect = els.tilesetCanvas.getBoundingClientRect(), size = activeTilesetTileSize();
    const cell = (at, length, pixels, count) => Math.max(0, Math.min(count - 1, Math.floor(at / Math.max(1, length) * pixels / size)));
    return { x: cell(event.clientX - rect.left, rect.width, state.image.width, state.columns), y: cell(event.clientY - rect.top, rect.height, state.image.height, state.rows) };
  }

  function isCircleCell(x, y, minX, maxX, minY, maxY) {
    const width = maxX - minX + 1, height = maxY - minY + 1;
    if (width <= 1 && height <= 1) return true;
    if (width <= 2 && height <= 2) return true;
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    const rx = Math.max(0.5, width / 2 - 0.25), ry = Math.max(0.5, height / 2 - 0.25);
    return (((x - cx) ** 2) / (rx ** 2) + ((y - cy) ** 2) / (ry ** 2)) <= 1;
  }

  function makeTilesetSelection(start, end, shape) {
    const minX = Math.min(start.x, end.x), maxX = Math.max(start.x, end.x), minY = Math.min(start.y, end.y), maxY = Math.max(start.y, end.y);
    if (shape === "single") return [[activeLocalToGlobal(start.y * state.columns + start.x)]];
    const brush = [];
    for (let y = minY; y <= maxY; y++) {
      const row = [];
      for (let x = minX; x <= maxX; x++) {
        const onOutline = x === minX || x === maxX || y === minY || y === maxY;
        const inside = shape === "circle" ? isCircleCell(x, y, minX, maxX, minY, maxY) : shape === "rectOutline" ? onOutline : true;
        row.push(inside ? activeLocalToGlobal(y * state.columns + x) : -1);
      }
      brush.push(row);
    }
    return normalizeBrushTiles(brush);
  }

  function collectActiveTilesetBrushTiles(brush) {
    const tileset = activeTileset();
    const collected = new Map();
    if (!tileset) return collected;
    normalizeBrushTiles(brush, -1).forEach(row => row.forEach(tile => {
      if (!Number.isFinite(tile) || tile < tileset.firstTile || tile >= tileset.firstTile + tileset.tileCount) return;
      const local = tile - tileset.firstTile;
      collected.set(local, tileset.firstTile + local);
    }));
    return collected;
  }

  function buildActiveTilesetBrushFromMap(tileMap) {
    const locals = Array.from(tileMap.keys());
    if (!locals.length) return [[state.selectedTile]];
    const xs = locals.map(local => local % state.columns);
    const ys = locals.map(local => Math.floor(local / state.columns));
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const brush = [];
    for (let y = minY; y <= maxY; y++) {
      const row = [];
      for (let x = minX; x <= maxX; x++) {
        const local = y * state.columns + x;
        row.push(tileMap.has(local) ? tileMap.get(local) : -1);
      }
      brush.push(row);
    }
    return normalizeBrushTiles(brush, -1);
  }

  function mergeTilesetSelection(selection) {
    const merged = collectActiveTilesetBrushTiles(state.brushTiles);
    collectActiveTilesetBrushTiles(selection).forEach((tile, local) => merged.set(local, tile));
    return buildActiveTilesetBrushFromMap(merged);
  }

  function renderTilesetTabs() {
    const focused = els.tilesetTabs.contains(document.activeElement);
    els.tilesetTabs.hidden = state.tilesets.length < 2;
    els.tilesetTabs.innerHTML = "";
    state.tilesets.forEach((tileset, index) => {
      const button = document.createElement("button"), active = index === state.activeTilesetIndex;
      button.type = "button";
      button.className = "tileset-tab";
      button.setAttribute("aria-pressed", String(active));
      button.textContent = tileset.label;
      button.addEventListener("click", () => { hideTilesetPreview(); switchTileset(index); });
      button.addEventListener("pointerenter", event => { if (event.pointerType === "mouse") showTilesetPreview(index, event); });
      button.addEventListener("pointermove", moveTilesetPreview);
      button.addEventListener("pointerleave", hideTilesetPreview);
      els.tilesetTabs.appendChild(button);
      if (active && focused) button.focus();
      if (active) els.tilesetTabs.scrollTop = button.offsetTop - els.tilesetTabs.clientHeight / 2;
    });
  }

  function switchTileset(index) {
    if (!state.tilesets.length) return;
    state.activeTilesetIndex = (index + state.tilesets.length) % state.tilesets.length;
    syncActiveTilesetFields();
    const tileset = activeTileset();
    state.selectedTile = tileset.firstTile;
    state.brushTiles = [[state.selectedTile]];
    renderTilesetTabs(); drawTileset(); drawMap(); updateStats();
    setStatus("Active tileset: " + tileset.label + ".");
  }

  function showTilesetPreview(index, event) {
    const tileset = state.tilesets[index];
    if (!tileset || !els.tilesetTabPreview) return;
    els.tilesetTabPreview.querySelector("img").src = tileset.url;
    els.tilesetTabPreview.querySelector("strong").textContent = tileset.label;
    els.tilesetTabPreview.querySelector("span").textContent = tileset.columns + " × " + tileset.rows + " tiles";
    els.tilesetTabPreview.hidden = false;
    moveTilesetPreview(event);
  }

  // Next to the list, so it does not cover the tiles below.
  function moveTilesetPreview(event) {
    const preview = els.tilesetTabPreview;
    if (preview.hidden) return;
    const list = els.tilesetTabs.getBoundingClientRect(), width = preview.offsetWidth, height = preview.offsetHeight;
    const left = list.right + 28 + width < window.innerWidth ? list.right + 18 : window.innerWidth - width - 10;
    preview.style.left = left + "px";
    preview.style.top = Math.max(10, Math.min(window.innerHeight - height - 10, event.clientY - 20)) + "px";
  }

  function hideTilesetPreview() {
    els.tilesetTabPreview.hidden = true;
  }

  function addTileset(image, label, url, options = {}) {
    const tileSize = clampNumber(options.tileSize, 1, 4096, state.tileSize);
    const columns = Math.max(1, Math.floor(image.width / tileSize));
    const rows = Math.max(1, Math.floor(image.height / tileSize));
    state.tilesets.push({ image, label: label || "Tileset " + (state.tilesets.length + 1), url: url || image.src, sourceDataUrl: String(image.src || "").startsWith("data:") ? image.src : "", tileSize, columns, rows, tileCount: columns * rows, firstTile: 0 });
    state.activeTilesetIndex = state.tilesets.length - 1;
    recalcTilesetOffsets();
    state.selectedTile = activeTileset().firstTile;
    state.brushTiles = [[state.selectedTile]];
    renderTilesetTabs(); drawTileset(); drawMap(); updateStats();
    if (options.announce !== false) setStatus("Added tileset " + activeTileset().label + ".");
  }

  function duplicateActiveTileset() {
    const source = activeTileset();
    if (!source) {
      setStatus("Add a tileset first.", "error");
      return;
    }
    const local = Math.max(0, Math.min(source.tileCount - 1, selectedTileLocal()));
    const baseLabel = source.label.replace(/\s+copy(?:\s+\d+)?$/i, "");
    const existing = new Set(state.tilesets.map(tileset => tileset.label));
    let label = baseLabel + " copy";
    for (let i = 2; existing.has(label); i++) label = baseLabel + " copy " + i;
    state.tilesets.push({
      image: source.image,
      label,
      url: source.url,
      sourceDataUrl: source.sourceDataUrl || "",
      tileSize: tilesetTileSize(source),
      columns: source.columns,
      rows: source.rows,
      tileCount: source.tileCount,
      firstTile: 0
    });
    state.activeTilesetIndex = state.tilesets.length - 1;
    recalcTilesetOffsets();
    const duplicate = activeTileset();
    state.selectedTile = duplicate.firstTile + local;
    state.brushTiles = [[state.selectedTile]];
    state.smartBrush.enabled = false;
    if (els.smartBrushEnabledInput) els.smartBrushEnabledInput.checked = false;
    renderTilesetTabs();
    drawTileset();
    drawMap();
    updateStats();
    setStatus("Duplicated tileset " + source.label + " as " + duplicate.label + ".");
  }

  async function removeActiveTileset() {
    const tileset = activeTileset();
    if (!tileset) return;
    const used = state.layers.flat(2).filter(tile => tile >= tileset.firstTile && tile < tileset.firstTile + tileset.tileCount).length;
    if (used && await ask({ title: "Remove " + tileset.label + "?", text: used + (used === 1 ? " painted tile uses" : " painted tiles use") + " it and will be erased. This cannot be undone.", confirm: "Remove", danger: true }) === null) return;
    changeTilesets(() => { state.tilesets.splice(state.tilesets.indexOf(tileset), 1); state.activeTilesetIndex = Math.max(0, state.activeTilesetIndex - 1); });
    state.selectedTile = activeTileset() ? activeTileset().firstTile : 0;
    state.brushTiles = [[state.selectedTile]];
    renderTilesetTabs(); renderSmartBrushManager(); drawTileset(); drawMap(); updateLayerList(); updateStats();
    setStatus("Removed " + tileset.label + ".");
  }

  // Dropped or chosen files: images become tilesets, a JSON file opens as a map.
  async function openFiles(files) {
    const map = files.find(file => /\.json$/i.test(file.name));
    if (map) { await openMapFile(map); return; }
    const images = files.filter(file => file.type.startsWith("image/"));
    if (!images.length) { setStatus("Use image files for tiles or a JSON file for a map.", "error"); return; }
    setStatus("Loading images...");
    try { await addUploadedTilesets(images); } catch (error) { setStatus(error.message, "error"); }
  }

  async function openMapFile(file) {
    let payload;
    try { payload = JSON.parse(await file.text()); } catch { setStatus(file.name + " is not a JSON file.", "error"); return; }
    try { await importMap(payload); } catch (error) { setStatus("Could not open " + file.name + ": " + error.message, "error"); }
  }

  async function addUploadedTilesets(files) {
    if (!files.length) return;
    const uploadMode = String(els.uploadModeSelect && els.uploadModeSelect.value || "separate");
    if (uploadMode === "combined") {
      const combined = await composeTilesetFromImages(files, state.tileSize);
      addTileset(combined.image, combined.label, combined.url, { announce: false });
      setStatus("Combined " + files.length + " images into one tileset.");
      return;
    }
    const uploads = await loadTilesetImagesFromFiles(files);
    uploads.forEach(entry => addTileset(entry.image, entry.file.name, entry.url, { announce: false }));
    setStatus("Added " + uploads.length + (uploads.length === 1 ? " tileset." : " tilesets."));
  }

  function tilesetScale() {
    const width = els.tilesetView.clientWidth || 260, size = activeTilesetTileSize();
    return state.tilesetZoom * Math.max(20 / size, Math.min(56 / size, width / state.image.width));
  }

  function drawTileset() {
    const canvas = els.tilesetCanvas;
    canvas.hidden = !state.imageLoaded; els.tilesetEmpty.hidden = state.imageLoaded;
    if (!state.imageLoaded) return;
    const zoom = tilesetScale(), tileSize = activeTilesetTileSize();
    // Drawn at the size it is shown, so grid lines stay sharp on small pixel art.
    const draw = Math.max(1, Math.min(4, Math.round(zoom)));
    canvas.style.width = state.image.width * zoom + "px";
    canvas.width = state.image.width * draw; canvas.height = state.image.height * draw;
    tilesetCtx.imageSmoothingEnabled = false;
    drawTransparencyCheckerboard(tilesetCtx, canvas.width, canvas.height);
    tilesetCtx.scale(draw, draw);
    tilesetCtx.drawImage(state.image, 0, 0);
    tilesetCtx.globalAlpha = 0.6; tilesetCtx.strokeStyle = colors.line; tilesetCtx.lineWidth = 1 / zoom;
    tilesetCtx.beginPath();
    for (let x = 0; x <= state.columns; x++) { tilesetCtx.moveTo(x * tileSize, 0); tilesetCtx.lineTo(x * tileSize, state.rows * tileSize); }
    for (let y = 0; y <= state.rows; y++) { tilesetCtx.moveTo(0, y * tileSize); tilesetCtx.lineTo(state.columns * tileSize, y * tileSize); }
    tilesetCtx.stroke();
    const line = 2 / zoom, first = activeTileset().firstTile;
    tilesetCtx.strokeStyle = tilesetCtx.fillStyle = colors.accent; tilesetCtx.lineWidth = line;
    const drawCells = tiles => new Set(tiles).forEach(tile => {
      const local = tile - first;
      if (tile < 0 || local < 0 || local >= state.columns * state.rows) return;
      const x = local % state.columns * tileSize, y = Math.floor(local / state.columns) * tileSize;
      tilesetCtx.globalAlpha = 0.22; tilesetCtx.fillRect(x, y, tileSize, tileSize);
      tilesetCtx.globalAlpha = 1; tilesetCtx.strokeRect(x + line / 2, y + line / 2, tileSize - line, tileSize - line);
    });
    const drag = state.tilesetDrag;
    if (!drag || drag.additive) drawCells(state.brushTiles.flat());
    if (drag) drawCells(makeTilesetSelection(state.tilesetSelectMode === "single" ? drag.end : drag.start, drag.end, state.tilesetSelectMode).flat());
    tilesetCtx.globalAlpha = 1;
  }

  function zoomTileset(factor) {
    const view = els.tilesetView, x = (view.scrollLeft + view.clientWidth / 2) / view.scrollWidth, y = (view.scrollTop + view.clientHeight / 2) / view.scrollHeight;
    state.tilesetZoom = Math.max(0.4, Math.min(8, state.tilesetZoom * factor));
    drawTileset();
    view.scrollTo(x * view.scrollWidth - view.clientWidth / 2, y * view.scrollHeight - view.clientHeight / 2);
  }

  function moveTilesetSelection(dx, dy) {
    const local = Math.max(0, selectedTileLocal());
    const x = Math.max(0, Math.min(state.columns - 1, local % state.columns + dx)), y = Math.max(0, Math.min(state.rows - 1, Math.floor(local / state.columns) + dy));
    setSingleSelectedTile(y * state.columns + x);
  }

  function worldPoint(event) { return { x: (event.offsetX - state.offsetX) / state.scale, y: (event.offsetY - state.offsetY) / state.scale }; }
  function cellFromEvent(event) { const d = getMapDimensions(); return pointToCell(worldPoint(event), d.width, d.height, state.tileSize, state.gridMode); }
  function inBounds(x, y) { const d = getMapDimensions(); return x >= 0 && y >= 0 && x < d.width && y < d.height; }
  function activeLayer() { return state.layers[state.currentLayer]; }

  function paintSourceTiles(brush) {
    return selectedPaintTiles(brush, state.selectedTile);
  }

  function usesPaintSourcePool(brush = transformedBrushTiles()) {
    return state.paintOptions.sourceMode !== "stamp" && paintSourceTiles(brush).length > 0;
  }

  function shouldPaintWithSourcePool(brush = transformedBrushTiles()) {
    return state.brushMode !== "erase" && usesPaintSourcePool(brush);
  }

  function pickPaintSourceTile(x, y, brush) {
    const cellKey = x + "," + y;
    if (state.paintOptions.sourceMode !== "random" && state.paintOptions.sourceMode !== "noise" && state.paintOptions.lastCellKey === cellKey && state.paintOptions.lastTile >= 0) {
      return state.paintOptions.lastTile;
    }
    const pick = pickPaintTile({
      mode: state.paintOptions.sourceMode,
      tiles: paintSourceTiles(brush),
      fallbackTile: state.selectedTile,
      sequenceIndex: state.paintOptions.sequenceIndex,
      x,
      y
    });
    state.paintOptions.sequenceIndex = pick.sequenceIndex;
    state.paintOptions.lastCellKey = cellKey;
    state.paintOptions.lastTile = pick.tile;
    return pick.tile;
  }

  function paintSingleSourceAt(layer, anchor, brush, erase) {
    const tile = erase ? -1 : pickPaintSourceTile(anchor.x, anchor.y, brush);
    if (!erase && tile < 0) return false;
    if (layer[anchor.y][anchor.x] === tile) return false;
    layer[anchor.y][anchor.x] = tile;
    return true;
  }

  function placeBrushAt(x, y, erase) {
    const layer = activeLayer();
    if (!layer) return false;
    let changed = false;
    const brush = transformedBrushTiles();
    const useSourcePool = !erase && shouldPaintWithSourcePool(brush);
    const anchorBrush = useSourcePool ? [[state.selectedTile]] : brush;
    mirroredAnchorsForBrush(x, y, anchorBrush).forEach(anchor => {
      if (useSourcePool) {
        if (inBounds(anchor.x, anchor.y) && paintSingleSourceAt(layer, anchor, brush, erase)) changed = true;
        return;
      }
      const span = tileGridSpan(brush.flat().find(tile => tile >= 0));
      brush.forEach((row, by) => row.forEach((tile, bx) => {
        if (!erase && tile < 0) return;
        const tx = anchor.x + bx * span, ty = anchor.y + by * span;
        if (!inBounds(tx, ty)) return;
        const next = erase ? -1 : tile;
        if (layer[ty][tx] !== next) { layer[ty][tx] = next; changed = true; }
      }));
    });
    return changed;
  }

  function lineCells(a, b) {
    const cells = [];
    let x0 = a.x, y0 = a.y, x1 = b.x, y1 = b.y;
    const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1, dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    while (true) {
      cells.push({ x: x0, y: y0 });
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
    return cells;
  }

  function floodFill(x, y, erase) {
    const layer = activeLayer();
    if (!layer || !inBounds(x, y)) return false;
    const target = layer[y][x];
    const brush = transformedBrushTiles();
    const useSourcePool = !erase && shouldPaintWithSourcePool(brush);
    const replacement = erase ? -1 : state.selectedTile;
    if (!useSourcePool && target === replacement) return false;
    const stack = [{ x, y }], seen = new Set();
    while (stack.length) {
      const c = stack.pop();
      const key = c.y * layer[0].length + c.x;
      if (!inBounds(c.x, c.y) || seen.has(key) || layer[c.y][c.x] !== target) continue;
      seen.add(key);
      layer[c.y][c.x] = useSourcePool ? pickPaintSourceTile(c.x, c.y, brush) : replacement;
      stack.push({ x: c.x + 1, y: c.y }, { x: c.x - 1, y: c.y }, { x: c.x, y: c.y + 1 }, { x: c.x, y: c.y - 1 });
    }
    return true;
  }

  function paintCell(cell, event) {
    if (!inBounds(cell.x, cell.y)) return false;
    const brush = transformedBrushTiles();
    const useSourcePool = shouldPaintWithSourcePool(brush);
    if (state.brushMode === "pick") {
      const tile = activeLayer()?.[cell.y]?.[cell.x];
      if (tile >= 0) pickTile(tile); else setStatus("This cell is empty on layer " + (state.currentLayer + 1) + ".");
      return false;
    }
    if (state.brushMode === "fill") { let changed = false; mirroredCells([cell]).forEach(c => { if (floodFill(c.x, c.y, isEraseGesture(event))) changed = true; }); return changed; }
    if (!useSourcePool && state.smartBrush.enabled && smartRoleTiles().length && (state.brushMode === "paint" || state.brushMode === "erase" || isEraseGesture(event))) {
      return paintSmartCells(smartCellsForBrushAt(cell.x, cell.y), isEraseGesture(event));
    }
    return placeBrushAt(cell.x, cell.y, isEraseGesture(event));
  }

  function isEraseGesture(event) {
    return state.brushMode === "erase" || event.buttons === 2 || event.button === 2;
  }

  function paintLine(from, to, event) {
    let changed = false;
    lineCells(from, to).forEach(cell => { if (paintCell(cell, event)) changed = true; });
    return changed;
  }

  function shapeCells(start, end, shape) {
    const minX = Math.min(start.x, end.x), maxX = Math.max(start.x, end.x), minY = Math.min(start.y, end.y), maxY = Math.max(start.y, end.y);
    const cells = [];
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const onOutline = x === minX || x === maxX || y === minY || y === maxY;
      const inside = shape === "circle" ? isCircleCell(x, y, minX, maxX, minY, maxY) : shape === "rectOutline" ? onOutline : true;
      if (inside) cells.push({ x, y });
    }
    return cells;
  }

  function applyShapeBrush(start, end, event) {
    if (!shouldPaintWithSourcePool() && state.smartBrush.enabled && smartRoleTiles().length && (state.brushMode === "paint" || state.brushMode === "erase" || isEraseGesture(event))) {
      const outlineCells = shapeCells(start, end, state.mapShapeMode);
      const extraFilledCells = state.mapShapeMode === "rectOutline" && !isEraseGesture(event) ? mirroredCells(shapeCells(start, end, "rect")) : null;
      return paintSmartCells(mirroredCells(outlineCells), isEraseGesture(event), { extraFilledCells });
    }
    let changed = false;
    shapeCells(start, end, state.mapShapeMode).forEach(cell => { if (paintCell(cell, event)) changed = true; });
    return changed;
  }

  function pickShapeBrush(start, end) {
    const layer = activeLayer();
    if (!layer) return false;
    const rect = rectFromCells(start, end);
    const cells = new Set(shapeCells(start, end, state.mapShapeMode).map(c => c.x + "," + c.y));
    const brush = Array.from({ length: rect.height }, (_, y) => Array.from({ length: rect.width }, (_, x) => {
      const tx = rect.x + x, ty = rect.y + y;
      return cells.has(tx + "," + ty) && inBounds(tx, ty) ? layer[ty][tx] : -1;
    }));
    const first = brush.flat().find(tile => tile >= 0);
    if (first === undefined) { setStatus("This area is empty on layer " + (state.currentLayer + 1) + "."); return false; }
    pickTile(first);
    state.brushTiles = normalizeBrushTiles(brush);
    drawTileset(); setStatus("The brush is now a copy of this area.");
    return false;
  }

  function rectFromCells(a, b) {
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x) + 1, height: Math.abs(a.y - b.y) + 1 };
  }

  function selectionContains(selection, cell) {
    return selection && cell.x >= selection.x && cell.y >= selection.y && cell.x < selection.x + selection.width && cell.y < selection.y + selection.height;
  }

  function captureSelection(selection) {
    const layer = activeLayer();
    if (!layer || !selection) return [];
    return Array.from({ length: selection.height }, (_, y) => Array.from({ length: selection.width }, (_, x) => {
      const tx = selection.x + x, ty = selection.y + y;
      return inBounds(tx, ty) ? layer[ty][tx] : -1;
    }));
  }

  function selectAllMapTiles() {
    const d = getMapDimensions();
    if (!d.width || !d.height) return;
    state.mapSelection = { x: 0, y: 0, width: d.width, height: d.height };
    setBrushMode("move"); setStatus("Selected all of layer " + (state.currentLayer + 1) + ". Drag to move it.");
  }

  function selectEntireTileset() {
    if (!state.imageLoaded) return;
    state.brushTiles = makeTilesetSelection({ x: 0, y: 0 }, { x: state.columns - 1, y: state.rows - 1 }, "rect");
    state.selectedTile = state.brushTiles.flat().find(tile => tile >= 0) ?? 0;
    setStatus("The whole tileset is selected."); drawTileset();
  }

  function applySelectionTransform(label, transform) {
    const layer = activeLayer();
    const selection = state.mapSelection;
    if (!layer || !selection) {
      setStatus("Select an area of the map first.", "error");
      return;
    }
    const snapshot = captureSelection(selection);
    if (!snapshot.length || !snapshot[0].length) {
      setStatus("Selection is empty.");
      return;
    }
    const transformed = transform(snapshot.map(row => row.slice()));
    let changed = false;
    for (let y = 0; y < selection.height; y++) {
      for (let x = 0; x < selection.width; x++) {
        const tx = selection.x + x;
        const ty = selection.y + y;
        const next = transformed[y] && Number.isFinite(transformed[y][x]) ? transformed[y][x] : -1;
        if (!inBounds(tx, ty) || layer[ty][tx] === next) continue;
        layer[ty][tx] = next;
        changed = true;
      }
    }
    if (!changed) {
      setStatus("The selection looks the same flipped.");
      return;
    }
    pushHistory(label);
    updateLayerList();
    updateStats();
    drawMap();
    setStatus(label + ".");
  }

  function flipSelectionHorizontal() {
    applySelectionTransform("Flipped selection left to right", snapshot => snapshot.map(row => row.slice().reverse()));
  }

  function flipSelectionVertical() {
    applySelectionTransform("Flipped selection top to bottom", snapshot => snapshot.slice().reverse().map(row => row.slice()));
  }

  function clearLayer(index) {
    const layer = state.layers[index];
    if (!layer) return;
    let changed = false;
    layer.forEach(row => row.forEach((tile, x) => { if (tile !== -1) { row[x] = -1; changed = true; } }));
    if (!changed) return;
    state.mapSelection = null; pushHistory("Erased layer"); updateLayerList(); updateStats(); drawMap();
    setStatus("Erased layer " + (index + 1) + ". Ctrl+Z brings it back.");
  }

  function clearAllLayers() {
    let changed = false;
    state.layers.forEach(layer => layer.forEach(row => row.forEach((tile, x) => { if (tile !== -1) { row[x] = -1; changed = true; } })));
    if (!changed) return;
    state.mapSelection = null; pushHistory("Erased all layers"); updateLayerList(); updateStats(); drawMap();
    setStatus("Erased all layers. Ctrl+Z brings them back.");
  }

  function deleteSelectedTiles() {
    const layer = activeLayer();
    const selection = state.mapSelection;
    if (!layer || !selection) {
      setStatus("Select an area of the map first.", "error");
      return;
    }

    let changed = false;
    for (let y = 0; y < selection.height; y++) {
      for (let x = 0; x < selection.width; x++) {
        const tx = selection.x + x, ty = selection.y + y;
        if (!inBounds(tx, ty) || layer[ty][tx] < 0) continue;
        layer[ty][tx] = -1;
        changed = true;
      }
    }

    if (!changed) {
      setStatus("Selected area was already empty.");
      return;
    }

    state.mapSelection = null;
    state.moveDrag = null;
    pushHistory("Deleted selected tiles");
    updateLayerList();
    updateStats();
    drawMap();
  }

  function startMoveDrag(cell) {
    const layer = activeLayer();
    if (!layer || !inBounds(cell.x, cell.y)) return false;
    let selection = state.mapSelection;
    if (!selectionContains(selection, cell)) selection = { x: cell.x, y: cell.y, width: 1, height: 1 };
    const data = captureSelection(selection);
    if (!data.flat().some(tile => tile >= 0)) return false;
    state.mapSelection = selection;
    state.moveDrag = { selection, data, offsetX: cell.x - selection.x, offsetY: cell.y - selection.y, targetX: selection.x, targetY: selection.y };
    return true;
  }

  function finishMoveDrag() {
    const drag = state.moveDrag, layer = activeLayer();
    if (!drag || !layer) return false;
    const target = { x: drag.targetX, y: drag.targetY, width: drag.selection.width, height: drag.selection.height };
    let changed = target.x !== drag.selection.x || target.y !== drag.selection.y;
    if (!changed) { state.moveDrag = null; return false; }
    for (let y = 0; y < drag.selection.height; y++) for (let x = 0; x < drag.selection.width; x++) {
      const tx = drag.selection.x + x, ty = drag.selection.y + y;
      if (inBounds(tx, ty)) layer[ty][tx] = -1;
    }
    drag.data.forEach((row, y) => row.forEach((tile, x) => {
      const tx = target.x + x, ty = target.y + y;
      if (tile >= 0 && inBounds(tx, ty)) layer[ty][tx] = tile;
    }));
    state.mapSelection = target; state.moveDrag = null;
    return true;
  }

  function drawGrid(width, height, ctx = mapCtx, scale = state.scale) {
    if (scale * state.tileSize < 4) return;
    ctx.strokeStyle = colors.line; ctx.lineWidth = 1 / scale;
    if (state.gridMode === "isometric") {
      ctx.beginPath();
      for (let y = 0; y <= height; y++) {
        const start = gridNodePoint(0, y, width, height, state.tileSize, state.gridMode);
        const end = gridNodePoint(width, y, width, height, state.tileSize, state.gridMode);
        ctx.moveTo(start.x, start.y); ctx.lineTo(end.x, end.y);
      }
      for (let x = 0; x <= width; x++) {
        const start = gridNodePoint(x, 0, width, height, state.tileSize, state.gridMode);
        const end = gridNodePoint(x, height, width, height, state.tileSize, state.gridMode);
        ctx.moveTo(start.x, start.y); ctx.lineTo(end.x, end.y);
      }
      ctx.stroke();
      return;
    }
    ctx.beginPath();
    for (let x = 0; x <= width; x++) { ctx.moveTo(x * state.tileSize, 0); ctx.lineTo(x * state.tileSize, height * state.tileSize); }
    for (let y = 0; y <= height; y++) { ctx.moveTo(0, y * state.tileSize); ctx.lineTo(width * state.tileSize, y * state.tileSize); }
    ctx.stroke();
  }

  function drawTransparencyCheckerboard(ctx, width, height) {
    ctx.fillStyle = colors.checker;
    ctx.fillRect(0, 0, width, height);
  }

  const isoOrder = { key: "", cells: [] };
  function eachCell(d, view, reach, draw) {
    if (state.gridMode === "isometric") {
      const key = d.width + "x" + d.height;
      if (isoOrder.key !== key) { isoOrder.key = key; isoOrder.cells = drawOrderCells(d.width, d.height, state.gridMode); }
      isoOrder.cells.forEach(cell => draw(cell.x, cell.y));
      return;
    }
    const size = state.tileSize, clamp = (value, max) => Math.max(0, Math.min(max, value));
    const x0 = view ? clamp(Math.floor((view.left - reach) / size), d.width) : 0, x1 = view ? clamp(Math.ceil(view.right / size), d.width) : d.width;
    const y0 = view ? clamp(Math.floor((view.top - reach) / size), d.height) : 0, y1 = view ? clamp(Math.ceil(view.bottom / size), d.height) : d.height;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) draw(x, y);
  }

  function drawTileLayers(ctx, view) {
    ensureLayerMeta();
    const d = getMapDimensions();
    const reach = Math.max(state.tileSize, ...state.tilesets.map(tilesetTileSize));
    state.layers.forEach((layer, index) => {
      const meta = state.layerMeta[index];
      if (!meta.visible) return;
      ctx.globalAlpha = meta.opacity;
      eachCell(d, view, reach, (x, y) => { if (layer[y][x] >= 0) drawMapTile(ctx, layer[y][x], x, y, d, view); });
      ctx.globalAlpha = 1;
    });
  }

  function drawMapTile(ctx, tile, x, y, d, view) {
    const hit = resolveTile(tile);
    if (!hit) return;
    const size = tilesetTileSize(hit.tileset);
    const dest = tileDrawRect(x, y, d.width, d.height, state.tileSize, size, state.gridMode);
    if (view && (dest.x > view.right || dest.y > view.bottom || dest.x + dest.width < view.left || dest.y + dest.height < view.top)) return;
    ctx.drawImage(hit.tileset.image, (hit.local % hit.tileset.columns) * size, Math.floor(hit.local / hit.tileset.columns) * size, size, size, dest.x, dest.y, dest.width, dest.height);
  }

  function renderMapToCanvas(options = {}) {
    const d = getMapDimensions();
    const size = mapPixelSize(d.width, d.height, state.tileSize, state.gridMode);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(size.width));
    canvas.height = Math.max(1, Math.ceil(size.height));
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    if (options.background) drawTransparencyCheckerboard(ctx, canvas.width, canvas.height);
    drawTileLayers(ctx);
    if (options.grid) drawGrid(d.width, d.height, ctx, 1);
    return canvas;
  }

  function drawCellOverlay(cells, color = colors.accent) {
    const d = getMapDimensions();
    mapCtx.fillStyle = mapCtx.strokeStyle = color;
    mapCtx.lineWidth = 2 / state.scale;
    cells.forEach(cell => {
      if (!inBounds(cell.x, cell.y)) return;
      traceCellPath(mapCtx, cell.x, cell.y, d.width, d.height, state.tileSize, state.gridMode);
      mapCtx.globalAlpha = 0.2; mapCtx.fill();
      mapCtx.globalAlpha = 1; mapCtx.stroke();
    });
  }

  // The cells, and tiles, the next click would change.
  function brushFootprint() {
    const brush = transformedBrushTiles(), cell = { x: state.hoverX, y: state.hoverY }, erase = state.brushMode === "erase";
    if (state.mapShapeMode !== "single" || !(erase || state.brushMode === "paint")) return ["pick", "move"].includes(state.brushMode) ? [cell] : mirroredCells([cell]);
    if (!erase && usesPaintSourcePool(brush)) return mirroredAnchorsForBrush(cell.x, cell.y, [[0]]);
    const walls = state.smartBrush.enabled && smartRoleTiles().length > 0, cells = [];
    const span = walls ? 1 : tileGridSpan(brush.flat().find(tile => tile >= 0));
    mirroredAnchorsForBrush(cell.x, cell.y, brush).forEach(anchor => brush.forEach((row, by) => row.forEach((tile, bx) => {
      if (tile >= 0 || erase) cells.push({ x: anchor.x + bx * span, y: anchor.y + by * span, tile: walls || erase ? -1 : tile });
    })));
    return cells;
  }

  function drawPreviewRect(start, end) {
    if (state.gridMode === "isometric") { drawCellOverlay(shapeCells(start, end, "rect")); return; }
    const size = state.tileSize, x = Math.min(start.x, end.x) * size, y = Math.min(start.y, end.y) * size;
    const width = (Math.abs(start.x - end.x) + 1) * size, height = (Math.abs(start.y - end.y) + 1) * size;
    mapCtx.fillStyle = mapCtx.strokeStyle = colors.accent; mapCtx.lineWidth = 2 / state.scale;
    mapCtx.globalAlpha = 0.18; mapCtx.fillRect(x, y, width, height);
    mapCtx.globalAlpha = 1; mapCtx.strokeRect(x, y, width, height);
  }

  function drawPreviewShape(start, end, shape) {
    if (!start || !end) return;
    if (shape === "rect") { drawPreviewRect(start, end); return; }
    const cells = shapeCells(start, end, shape);
    drawCellOverlay(cells);
  }

  function drawPreviewLine(start, end) {
    drawCellOverlay(lineCells(start, end));
  }

  function drawMirrorAxes(d) {
    if (!state.mirrorX && !state.mirrorY) return;
    if (state.gridMode === "isometric") return;
    mapCtx.save();
    mapCtx.strokeStyle = colors.accent;
    mapCtx.setLineDash([8 / state.scale, 6 / state.scale]);
    mapCtx.lineWidth = 2 / state.scale;
    if (state.mirrorX) {
      const x = (d.width * state.tileSize) / 2;
      mapCtx.beginPath(); mapCtx.moveTo(x, 0); mapCtx.lineTo(x, d.height * state.tileSize); mapCtx.stroke();
    }
    if (state.mirrorY) {
      const y = (d.height * state.tileSize) / 2;
      mapCtx.beginPath(); mapCtx.moveTo(0, y); mapCtx.lineTo(d.width * state.tileSize, y); mapCtx.stroke();
    }
    mapCtx.restore();
  }

  let drawFrame = 0;
  function drawMap() { if (!drawFrame) drawFrame = requestAnimationFrame(paintMap); }

  function paintMap() {
    cancelAnimationFrame(drawFrame); drawFrame = 0;
    els.undoButton.disabled = state.historyIndex < 1; els.redoButton.disabled = state.historyIndex >= state.history.length - 1;
    [els.flipSelectionXButton, els.flipSelectionYButton].forEach(button => { button.disabled = !state.mapSelection; });
    els.resetViewButton.textContent = Math.round(state.scale * 100) + "%";
    mapCtx.setTransform(1, 0, 0, 1, 0, 0); mapCtx.clearRect(0, 0, els.mapCanvas.width, els.mapCanvas.height);
    mapCtx.imageSmoothingEnabled = state.scale < 1;
    mapCtx.setTransform(state.scale, 0, 0, state.scale, state.offsetX, state.offsetY);
    const d = getMapDimensions();
    if (!d.width || !d.height) return;
    const mapSize = mapPixelSize(d.width, d.height, state.tileSize, state.gridMode);
    drawTransparencyCheckerboard(mapCtx, mapSize.width, mapSize.height);
    drawTileLayers(mapCtx, { left: -state.offsetX / state.scale, top: -state.offsetY / state.scale, right: (els.mapCanvas.width - state.offsetX) / state.scale, bottom: (els.mapCanvas.height - state.offsetY) / state.scale });
    if (state.showGrid) drawGrid(d.width, d.height);
    drawMirrorAxes(d);
    if (state.drawing && state.dragStartCell && state.mapShapeMode !== "single" && !state.lineAnchor && state.brushMode !== "move") drawPreviewShape(state.dragStartCell, { x: state.hoverX, y: state.hoverY }, state.mapShapeMode);
    if (state.drawing && state.lineAnchor) drawPreviewLine(state.lineAnchor, { x: state.hoverX, y: state.hoverY });
    if (state.mapSelection) drawPreviewRect(state.mapSelection, { x: state.mapSelection.x + state.mapSelection.width - 1, y: state.mapSelection.y + state.mapSelection.height - 1 });
    if (state.moveDrag) drawPreviewRect({ x: state.moveDrag.targetX, y: state.moveDrag.targetY }, { x: state.moveDrag.targetX + state.moveDrag.selection.width - 1, y: state.moveDrag.targetY + state.moveDrag.selection.height - 1 });
    const busy = state.drawing && (state.mapShapeMode !== "single" || state.lineAnchor) || state.moveDrag || state.panning;
    if (!busy && inBounds(state.hoverX, state.hoverY)) {
      const cells = brushFootprint();
      mapCtx.globalAlpha = 0.6;
      if (!state.drawing) cells.forEach(cell => { if (cell.tile >= 0 && inBounds(cell.x, cell.y)) drawMapTile(mapCtx, cell.tile, cell.x, cell.y, d); });
      mapCtx.globalAlpha = 1;
      drawCellOverlay(cells, state.brushMode === "erase" ? colors.danger : colors.accent);
    }
  }

  function downloadJson(payload, name) {
    downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }), name);
  }

  function downloadBlob(blob, name) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  async function buildTilemapProjectPayload() {
    const d = getMapDimensions();
    const tilesets = await serializeTilesetsForExport(state.tilesets);
    return { name: String(els.projectNameInput && els.projectNameInput.value || state.projectName || "tilemap").trim() || "tilemap", tileSize: state.tileSize, width: d.width, height: d.height, gridMode: state.gridMode, showGrid: state.showGrid, layers: state.layers, layerMeta: state.layerMeta, mirrorX: state.mirrorX, mirrorY: state.mirrorY, brushMirrorX: state.brushMirrorX, brushMirrorY: state.brushMirrorY, paintOptions: { sourceMode: state.paintOptions.sourceMode }, smartBrush: state.smartBrush, tilesets };
  }

  async function buildTiledMapPayload() {
    const d = getMapDimensions();
    const serializedTilesets = await serializeTilesetsForExport(state.tilesets);
    const layers = state.layers.map((layer, index) => ({
      id: index + 1, name: "Layer " + (index + 1), type: "tilelayer", visible: state.layerMeta[index].visible, opacity: state.layerMeta[index].opacity,
      width: d.width, height: d.height, x: 0, y: 0, data: layer.flat().map(tile => tile < 0 ? 0 : tile + 1)
    }));
    const tilesets = serializedTilesets.length ? serializedTilesets.map(t => ({ firstgid: t.firstTile + 1, name: t.name, tilewidth: t.tileSize || state.tileSize, tileheight: t.tileSize || state.tileSize, columns: t.columns, tilecount: t.tileCount, image: t.name, imagewidth: t.columns * (t.tileSize || state.tileSize), imageheight: t.rows * (t.tileSize || state.tileSize), sourceUrl: t.sourceUrl, sourceDataUrl: t.sourceDataUrl })) : [{ firstgid: 1, name: "spritesheet", tilewidth: state.tileSize, tileheight: state.tileSize, columns: state.columns, tilecount: state.columns * state.rows, image: "spritesheet.png", imagewidth: state.columns * state.tileSize, imageheight: state.rows * state.tileSize }];
    const tiledTileHeight = state.gridMode === "isometric" ? Math.max(1, Math.round(state.tileSize / 2)) : state.tileSize;
    return { compressionlevel: -1, height: d.height, width: d.width, tileheight: tiledTileHeight, tilewidth: state.tileSize, infinite: false, orientation: state.gridMode === "isometric" ? "isometric" : "orthogonal", renderorder: "right-down", tiledversion: "1.10", type: "map", version: "1.10", layers, tilesets };
  }

  async function exportJson() {
    downloadJson(await buildTilemapProjectPayload(), projectFileStem(".json"));
    setStatus("Saved " + projectFileStem(".json") + " with its tilesets.", "success");
  }

  async function exportTiledJson() {
    downloadJson(await buildTiledMapPayload(), projectFileStem(".tiled.json"));
    setStatus("Saved " + projectFileStem(".tiled.json") + ".", "success");
  }

  function exportPng() {
    const d = getMapDimensions();
    if (!d.width || !d.height) return;
    if (!state.layers.flat(2).some(tile => tile >= 0)) { setStatus("Paint something first.", "error"); return; }
    const canvas = renderMapToCanvas({ grid: false, background: false });
    try {
      canvas.toBlob(blob => {
        if (!blob) { setStatus("This map is too large for one PNG.", "error"); return; }
        downloadBlob(blob, projectFileStem(".png"));
        setStatus("Saved " + projectFileStem(".png") + ", " + canvas.width + " × " + canvas.height + " px.", "success");
      }, "image/png");
    } catch (error) {
      setStatus("Could not save the PNG. Use tiles from your computer or the URage library.", "error");
    }
  }

  async function describeCurrentAssets() {
    const d = getMapDimensions();
    const descriptors = [];
    if (d.width && d.height) {
      const canvas = renderMapToCanvas({ grid: false, background: false });
      const dataUrl = canvas.toDataURL("image/png");
      descriptors.push({
        kind: "image",
        title: "Tilemap PNG",
        fileName: projectFileStem(".png"),
        mimeType: "image/png",
        dataUrl,
        width: canvas.width,
        height: canvas.height,
        previewKind: "image",
        previewUrl: dataUrl,
        sourceDetail: "Rendered PNG preview from Tilemap Creator.",
        metadata: { sourceTool: "tilemap-creator", gridMode: state.gridMode, width: d.width, height: d.height }
      });
    }
    const projectPayload = await buildTilemapProjectPayload();
    const tiledPayload = await buildTiledMapPayload();
    descriptors.push({
      kind: "text",
      title: "Tilemap Project JSON",
      fileName: projectFileStem(".json"),
      mimeType: "application/json",
      textContent: JSON.stringify(projectPayload, null, 2),
      previewKind: "text",
      previewText: JSON.stringify(projectPayload, null, 2),
      sourceDetail: "Native Tilemap Creator project JSON.",
      metadata: { sourceTool: "tilemap-creator", resourceFormat: "tilemap-project-json" }
    });
    descriptors.push({
      kind: "text",
      title: "Tiled Map JSON",
      fileName: projectFileStem(".tiled.json"),
      mimeType: "application/json",
      textContent: JSON.stringify(tiledPayload, null, 2),
      previewKind: "text",
      previewText: JSON.stringify(tiledPayload, null, 2),
      sourceDetail: "Tiled-compatible map JSON from Tilemap Creator.",
      metadata: { sourceTool: "tilemap-creator", resourceFormat: "tiled-json" }
    });
    return descriptors;
  }

  window.__urageToolDescribeCurrentAssets = describeCurrentAssets;
  window.__urageToolDescribeCurrentAsset = async () => (await describeCurrentAssets())[0] || null;

  // Reads a layer's rows, or Tiled's flat list, into a full grid. Tiled counts from 1 and keeps flips in the top bits.
  function readLayer(source, width, height, tiled) {
    return Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => {
      const value = Number(tiled ? source[y * width + x] : source[y]?.[x] ?? -1);
      const tile = tiled ? value % 0x20000000 - 1 : value;
      return Number.isInteger(tile) && tile >= 0 ? tile : -1;
    }));
  }

  async function importMap(payload) {
    const tiled = !!payload && payload.type === "map", layers = payload && Array.isArray(payload.layers) ? payload.layers : [];
    const source = layers.filter(layer => tiled ? layer.type === "tilelayer" && Array.isArray(layer.data) : Array.isArray(layer));
    if (!source.length) throw new Error(tiled ? "it has no tile layers saved as CSV." : "it is not a tilemap.");
    const width = clampNumber(payload.width || NaN, 1, 4096, Math.max(1, ...source.map(layer => layer[0]?.length || 1)));
    const height = clampNumber(payload.height || NaN, 1, 4096, Math.max(1, ...source.map(layer => layer.length || 1)));
    const entries = getTilesetEntriesFromPayload(payload);
    state.tileSize = clampNumber((tiled ? payload.tilewidth : payload.tileSize) || NaN, 4, 256, state.tileSize);
    const restored = await restoreTilesetsFromEntries(entries, state.tileSize);
    state.layers = source.map(layer => readLayer(tiled ? layer.data : layer, width, height, tiled));
    state.layerMeta = (tiled ? source : Array.isArray(payload.layerMeta) ? payload.layerMeta : []).map(meta => ({ visible: meta.visible, opacity: meta.opacity }));
    ensureLayerMeta();
    state.history = []; state.historyIndex = -1; state.mapSelection = null; state.currentLayer = 0;
    els.projectNameInput.value = state.projectName = String(payload.name || state.projectName);
    state.gridMode = normalizeGridMode(tiled ? payload.orientation : payload.gridMode); els.gridModeSelect.value = state.gridMode;
    if (!tiled) {
      ["mirrorX", "mirrorY", "brushMirrorX", "brushMirrorY"].forEach(key => { state[key] = !!payload[key]; els[key + "Input"].checked = state[key]; });
      state.showGrid = payload.showGrid !== false; els.showGridInput.checked = state.showGrid;
    }
    const walls = !tiled && payload.smartBrush || {};
    state.smartBrush = { enabled: !!walls.enabled, activeProfileId: walls.activeProfileId || "default", profiles: Array.isArray(walls.profiles) ? walls.profiles : [], roles: walls.roles, paintToken: 0 };
    normalizeSmartBrushProfiles();
    setPaintSourceMode(payload.paintOptions && payload.paintOptions.sourceMode);
    state.tilesets = restored; state.activeTilesetIndex = 0; recalcTilesetOffsets();
    if (restored.length) {
      const starts = entries.map(entry => ({ first: entry.firstTile, tileset: restored.find(tileset => tileset.entry === entry) })).sort((a, b) => b.first - a.first);
      remapTiles(tile => {
        const hit = starts.find(entry => tile >= entry.first);
        return hit && hit.tileset ? hit.tileset.firstTile + tile - hit.first : -1;
      });
    }
    state.selectedTile = 0; state.brushTiles = [[0]]; state.tilesetZoom = 1;
    pushHistory("Opened map"); syncSizeInputs(); updateLayerSelect(); updateLayerList(); updateStats(); renderTilesetTabs(); setSmartBrushEnabled(state.smartBrush.enabled); renderSmartBrushManager(); drawTileset(); fitView();
    const missing = (Array.isArray(payload.tilesets) ? payload.tilesets.length : 0) - restored.length;
    if (missing > 0) setStatus("Opened the map, but " + missing + (missing === 1 ? " tileset image is" : " tileset images are") + " not in the file.", "error");
    else setStatus("Opened " + state.projectName + ".", "success");
  }

  function setMediaStatus(text, tone) {
    els.mediaStatus.textContent = text; els.mediaStatus.dataset.tone = tone || "";
  }

  function loadSpritesheetFromUrl(url, label) {
    const source = String(url || "").trim();
    if (!source) return;
    const image = new Image(); image.crossOrigin = "anonymous";
    image.onload = () => { addTileset(image, label || "Library image", source); setMediaStatus("Added " + activeTileset().label + " as a tileset.", "success"); };
    image.onerror = () => setMediaStatus("Could not load this image.", "error"); image.src = source;
  }

  function getGeneratedImageUrl(image) {
    const explicitUrl = String(image && image.url || "").trim();
    if (explicitUrl) return explicitUrl;
    const imageId = String(image && image.id || "").trim(); const fileName = String(image && (image.imageFileName || image.fileName) || "").trim();
    return imageId && fileName ? "/api/generated-image-file?imageId=" + encodeURIComponent(imageId) + "&file=" + encodeURIComponent(fileName) : "";
  }

  function normalizeGeneratedImage(image, index) {
    const url = getGeneratedImageUrl(image);
    if (!url) return null;
    return { id: String(image && image.id || "recent-" + index), name: String(image && (image.imageFileName || image.fileName) || "Generated " + (index + 1)).trim(), url, detail: String(image && image.prompt || "").trim() };
  }

  function normalizePoolImage(poolId, image, index) {
    if (typeof image === "string") { const url = image.trim(); return url ? { id: poolId + ":" + index, name: "Image " + (index + 1), url, detail: "" } : null; }
    const url = String(image && (image.url || image.source) || "").trim();
    if (!url) return null;
    return { id: poolId + ":" + index, name: String(image && (image.fileName || image.name) || "Image " + (index + 1)).trim(), url, detail: /^(data:|blob:|https?:|\/)/.test(image.source || "/") ? "" : String(image.source).trim() };
  }

  function renderMediaList(container, items, emptyText) {
    if (!container) return;
    container.innerHTML = "";
    if (!Array.isArray(items) || items.length === 0) { const empty = document.createElement("p"); empty.className = "tool-hint"; empty.textContent = emptyText; container.appendChild(empty); return; }
    items.forEach(item => {
      const card = document.createElement("div"); card.className = "media-card"; card.innerHTML = "<img alt='' loading='lazy'><strong></strong><span></span><button class='small' type='button'>" + icon("plus-lg") + "Add as tileset</button>";
      card.querySelector("img").src = item.url; card.querySelector("img").alt = item.name; card.querySelector("strong").textContent = item.name; card.querySelector("span").textContent = item.detail || "";
      card.querySelector("button").addEventListener("click", () => loadSpritesheetFromUrl(item.url, item.name)); container.appendChild(card);
    });
  }

  function renderDashboardMedia() {
    const selectedPoolId = String(els.imagePoolSelect && els.imagePoolSelect.value || "").trim();
    const pool = state.imagePools.find(entry => entry.id === selectedPoolId) || null;
    const poolImages = pool ? pool.images.map((image, index) => normalizePoolImage(pool.id, image, index)).filter(Boolean) : [];
    renderMediaList(els.imagePoolList, poolImages, "There are no images in this pool."); renderMediaList(els.recentMediaList, state.recentImages, "There are no recent images.");
  }

  function populatePoolSelect() {
    if (!els.imagePoolSelect) return;
    const previous = String(els.imagePoolSelect.value || "").trim(); els.imagePoolSelect.innerHTML = "";
    if (state.imagePools.length === 0) { els.imagePoolSelect.appendChild(new Option("No image pools loaded", "")); renderDashboardMedia(); return; }
    state.imagePools.forEach(pool => els.imagePoolSelect.appendChild(new Option(pool.name + " (" + pool.images.length + ")", pool.id)));
    els.imagePoolSelect.value = state.imagePools.some(pool => pool.id === previous) ? previous : state.imagePools[0].id; renderDashboardMedia();
  }

  function applyDashboardMediaPayload(payload) {
    setMediaStatus("");
    if (Array.isArray(payload && payload.pools)) {
      state.imagePools = payload.pools.map(pool => ({ id: String(pool && pool.id || "").trim(), name: String(pool && pool.name || "Image Pool").trim() || "Image Pool", images: Array.isArray(pool && pool.images) ? pool.images : [] })).filter(pool => pool.id);
      populatePoolSelect();
    }
    if (Array.isArray(payload && payload.recentImages)) { state.recentImages = payload.recentImages.map(normalizeGeneratedImage).filter(Boolean); renderDashboardMedia(); }
  }

  async function refreshDashboardMedia() {
    setMediaStatus("Loading your library...");
    try {
      const [poolsResponse, recentResponse] = await Promise.all([fetch("/api/image-pools"), fetch("/api/image-history")]);
      if (!poolsResponse.ok || !recentResponse.ok) throw new Error("Dashboard media APIs failed.");
      applyDashboardMediaPayload({ pools: await poolsResponse.json(), recentImages: (await recentResponse.json()).slice(0, 24) }); setMediaStatus("");
    } catch { setMediaStatus("The library only works inside URage Now. You can add images from your computer instead.", "error"); }
  }

  function setMediaTrayTab(tab) {
    state.mediaTrayTab = tab === "recent" ? "recent" : "pools";
    els.mediaTrayTabs.forEach(button => { const active = button.dataset.mediaTrayTab === state.mediaTrayTab; button.classList.toggle("active", active); button.setAttribute("aria-selected", String(active)); });
    els.mediaTrayPanels.forEach(panel => { panel.hidden = panel.dataset.mediaTrayPanel !== state.mediaTrayTab; });
  }

  function setMediaTrayOpen(open, tab) {
    if (tab) setMediaTrayTab(tab);
    if (open !== true) { els.floatingMediaTray.close(); return; }
    if (!els.floatingMediaTray.open) els.floatingMediaTray.showModal();
    populatePoolSelect();
    if (!state.imagePools.length && !state.recentImages.length) refreshDashboardMedia();
  }

  function endStroke(label = "Painted map") {
    if (state.strokeChanged) { pushHistory(label); updateLayerList(); updateStats(); }
    resetPaintSourceSequenceTracking();
    state.drawing = false; state.panning = false; state.dragStartCell = null; state.lineAnchor = null; state.moveDrag = null; state.strokeChanged = false;
    drawMap();
  }

  function startStroke(event) {
    state.panning = event.button === 1 || event.shiftKey; state.drawing = !state.panning; state.lastX = event.clientX; state.lastY = event.clientY;
    resetPaintSourceSequenceTracking();
    const cell = cellFromEvent(event); state.hoverX = cell.x; state.hoverY = cell.y;
    if (state.panning) return;
    if (!state.tilesets.length && ["paint", "fill"].includes(state.brushMode) && !isEraseGesture(event)) { state.drawing = false; setStatus("Add a tileset first, then choose a tile to paint with.", "error"); return; }
    if (!state.layerMeta[state.currentLayer].visible) setStatus("Layer " + (state.currentLayer + 1) + " is hidden, so you will not see changes.", "error");
    state.dragStartCell = cell; state.lineAnchor = event.ctrlKey && state.brushMode !== "move" ? cell : null;
    if (state.brushMode === "move") {
      if (state.mapShapeMode === "single" || selectionContains(state.mapSelection, cell)) startMoveDrag(cell);
    } else if (state.mapShapeMode === "single" && !state.lineAnchor && paintCell(cell, event)) state.strokeChanged = true;
    drawMap();
  }

  function moveStroke(event) {
    const cell = cellFromEvent(event), from = { x: state.hoverX, y: state.hoverY };
    state.hoverX = cell.x; state.hoverY = cell.y;
    if (state.panning) { state.offsetX += event.clientX - state.lastX; state.offsetY += event.clientY - state.lastY; state.lastX = event.clientX; state.lastY = event.clientY; state.autoFit = false; }
    else if (state.moveDrag) { state.moveDrag.targetX = cell.x - state.moveDrag.offsetX; state.moveDrag.targetY = cell.y - state.moveDrag.offsetY; }
    else if (state.drawing && state.mapShapeMode === "single" && !state.lineAnchor && ["paint", "erase"].includes(state.brushMode)) {
      // Fast moves skip cells, so paint the whole way.
      lineCells(from, cell).slice(1).forEach(step => { if (paintCell(step, event)) state.strokeChanged = true; });
    }
    drawMap();
  }

  function finishStroke(event) {
    if (state.moveDrag) { if (finishMoveDrag()) state.strokeChanged = true; endStroke("Moved tiles"); return; }
    if (state.drawing && state.dragStartCell) {
      const start = state.dragStartCell, cell = { x: state.hoverX, y: state.hoverY };
      if (state.lineAnchor) state.strokeChanged = paintLine(state.lineAnchor, cell, event);
      else if (state.mapShapeMode !== "single") {
        if (state.brushMode === "pick") pickShapeBrush(start, cell);
        else if (state.brushMode === "move") {
          const d = getMapDimensions(), keep = point => ({ x: Math.max(0, Math.min(d.width - 1, point.x)), y: Math.max(0, Math.min(d.height - 1, point.y)) });
          state.mapSelection = rectFromCells(keep(start), keep(cell));
          setStatus("Selected " + state.mapSelection.width + " × " + state.mapSelection.height + " cells. Drag them to move, or press Delete.");
        } else state.strokeChanged = applyShapeBrush(start, cell, event);
      }
    }
    endStroke();
  }

  // Two fingers move and zoom the map; a stroke the first finger began is taken back.
  function pinch() {
    const [a, b] = Array.from(state.touches.values());
    if (!b) return false;
    const next = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
    if (!state.pinch) {
      if (state.strokeChanged) { state.layers[state.currentLayer] = state.layerBefore; state.strokeChanged = false; }
      endStroke();
    } else {
      state.offsetX += next.x - state.pinch.x; state.offsetY += next.y - state.pinch.y;
      zoomMap(next.distance / state.pinch.distance, next.x, next.y);
    }
    state.pinch = next; state.hoverX = -1;
    return true;
  }

  function bindMapEvents() {
    const canvas = els.mapCanvas;
    canvas.addEventListener("pointerenter", () => { state.pointerOver = true; });
    canvas.addEventListener("pointerdown", event => {
      if (event.button > 2) return;
      event.preventDefault();
      document.activeElement?.blur();
      canvas.setPointerCapture(event.pointerId);
      if (event.pointerType === "touch") {
        state.touches.set(event.pointerId, { x: event.offsetX, y: event.offsetY });
        if (pinch()) return;
        state.layerBefore = activeLayer().map(row => row.slice());
      }
      if (!state.drawing && !state.panning) startStroke(event);
    });
    canvas.addEventListener("pointermove", event => {
      if (state.touches.has(event.pointerId)) { state.touches.set(event.pointerId, { x: event.offsetX, y: event.offsetY }); if (pinch()) return; }
      if (!state.pinch) moveStroke(event);
    });
    const release = event => {
      const touch = state.touches.delete(event.pointerId);
      if (state.pinch) { if (!state.touches.size) state.pinch = null; return; }
      if (event.type === "pointercancel") endStroke(); else if (state.drawing || state.panning) finishStroke(event);
      if (touch) { state.hoverX = -1; drawMap(); }
    };
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener("pointerleave", () => { state.pointerOver = false; if (!state.drawing && !state.panning) { state.hoverX = -1; drawMap(); } });
    canvas.addEventListener("wheel", event => { event.preventDefault(); zoomMap(event.deltaY < 0 ? 1.1 : 1 / 1.1, event.offsetX, event.offsetY); }, { passive: false });
    canvas.addEventListener("contextmenu", event => event.preventDefault());
  }

  function bindTilesetEvents() {
    const canvas = els.tilesetCanvas;
    els.tilesetView.addEventListener("pointerenter", () => { state.tilesetHovered = true; });
    els.tilesetView.addEventListener("pointerleave", () => { state.tilesetHovered = false; });
    canvas.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      const cell = tilesetCellFromEvent(event);
      state.tilesetDrag = { start: cell, end: cell, pointerId: event.pointerId, additive: event.ctrlKey || event.metaKey };
      canvas.setPointerCapture(event.pointerId);
      drawTileset();
    });
    canvas.addEventListener("pointermove", event => {
      if (!state.tilesetDrag || state.tilesetDrag.pointerId !== event.pointerId) return;
      state.tilesetDrag.end = tilesetCellFromEvent(event); drawTileset();
    });
    canvas.addEventListener("pointercancel", () => { state.tilesetDrag = null; drawTileset(); });
    canvas.addEventListener("pointerup", event => {
      const drag = state.tilesetDrag;
      if (!drag || drag.pointerId !== event.pointerId) return;
      const end = tilesetCellFromEvent(event);
      const selection = makeTilesetSelection(state.tilesetSelectMode === "single" ? end : drag.start, end, state.tilesetSelectMode);
      state.brushTiles = drag.additive ? mergeTilesetSelection(selection) : selection;
      state.selectedTile = state.brushTiles.flat().find(tile => tile >= 0) ?? 0; state.tilesetDrag = null; drawTileset();
      const count = state.brushTiles.flat().filter(tile => tile >= 0).length;
      setStatus(count === 1 ? "Selected tile " + state.selectedTile + "." : "Selected " + count + " tiles.");
      if (["erase", "pick"].includes(state.brushMode)) setBrushMode("paint");
    });
    canvas.addEventListener("keydown", event => {
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (!step) return;
      event.preventDefault(); moveTilesetSelection(...step); setStatus("Selected tile " + state.selectedTile + ".");
    });
    $("tilesetZoomIn").addEventListener("click", () => zoomTileset(1.25));
    $("tilesetZoomOut").addEventListener("click", () => zoomTileset(0.8));
    els.activeTilesetTileSizeInput.addEventListener("change", () => setActiveTilesetTileSize(els.activeTilesetTileSizeInput.value));
    els.duplicateTilesetButton.addEventListener("click", duplicateActiveTileset);
    els.removeTilesetButton.addEventListener("click", removeActiveTileset);
    els.matchMapSizeButton.addEventListener("click", () => { els.tileSizeInput.value = activeTilesetTileSize(); createGrid(); });
    els.uploadInput.addEventListener("change", () => { const files = Array.from(els.uploadInput.files); els.uploadInput.value = ""; if (files.length) openFiles(files); });
    [$("tilesetDrop"), els.canvasStage].forEach(zone => {
      zone.addEventListener("dragover", event => { event.preventDefault(); zone.classList.add("dragging"); });
      zone.addEventListener("dragleave", event => { if (!zone.contains(event.relatedTarget)) zone.classList.remove("dragging"); });
      zone.addEventListener("drop", event => { event.preventDefault(); zone.classList.remove("dragging"); const files = Array.from(event.dataTransfer.files); if (files.length) openFiles(files); });
    });
  }

  function onKeyDown(event) {
    // Enter takes a typed value over and gives the shortcuts back.
    if (event.key === "Enter" && event.target.matches?.(".tool-side input")) { event.target.blur(); return; }
    if (document.querySelector("dialog[open]") || event.target.matches?.("select, textarea, input:not([type=checkbox], [type=range], [type=file])")) return;
    const key = event.key.toLowerCase();
    if (event.ctrlKey || event.metaKey) {
      if (key === "z") { event.preventDefault(); event.shiftKey ? redo() : undo(); }
      if (key === "y") { event.preventDefault(); redo(); }
      if (key === "a") { event.preventDefault(); state.tilesetHovered ? selectEntireTileset() : selectAllMapTiles(); }
      return;
    }
    if (event.altKey) return;
    if (key === "tab" && state.tilesets.length > 1 && (state.pointerOver || state.tilesetHovered)) { event.preventDefault(); switchTileset(state.activeTilesetIndex + (event.shiftKey ? -1 : 1)); return; }
    const actions = {
      delete: deleteSelectedTiles, backspace: deleteSelectedTiles,
      x: () => setMirror("x", !state.mirrorX), y: () => setMirror("y", !state.mirrorY), g: () => setShowGrid(!state.showGrid),
      w: () => { setSmartBrushEnabled(!state.smartBrush.enabled); setStatus("Auto walls are " + (state.smartBrush.enabled ? "on." : "off.")); },
      "[": () => flipCurrentBrush("x"), "]": () => flipCurrentBrush("y")
    };
    const tools = { p: "paint", e: "erase", f: "fill", i: "pick", m: "move" };
    const shapes = { "1": "single", "2": "rect", "3": "circle", "4": "rectOutline", r: "rect", o: "rectOutline", c: "circle" };
    const run = actions[key] || (tools[key] && (() => setBrushMode(tools[key]))) || (shapes[key] && (() => setMapShapeMode(shapes[key])));
    if (run) { event.preventDefault(); run(); }
  }

  function setShowGrid(show) {
    state.showGrid = show; els.showGridInput.checked = show;
    drawMap(); setStatus(show ? "Grid shown." : "Grid hidden.");
  }

  function bindEvents() {
    const click = (node, run) => (typeof node === "string" ? $(node) : node).addEventListener("click", () => run());
    const toggle = (input, run) => input.addEventListener("change", () => run(input.checked));
    bindMapEvents(); bindTilesetEvents();
    click(els.createGridButton, createGrid);
    els.gridModeSelect.addEventListener("change", () => setGridMode(els.gridModeSelect.value));
    els.projectNameInput.addEventListener("input", () => { state.projectName = els.projectNameInput.value.trim() || "tilemap"; });
    click(els.addLayerButton, addLayer); click(els.duplicateLayerButton, duplicateLayer);
    click(els.clearLayerButton, () => clearLayer(state.currentLayer)); click(els.clearAllButton, clearAllLayers);
    els.layerSelect.addEventListener("change", () => selectLayer(Number(els.layerSelect.value)));
    [["data-brush-mode", setBrushMode], ["data-map-shape-mode", setMapShapeMode], ["data-tileset-select-mode", setTilesetSelectMode], ["data-paint-source-mode", setPaintSourceMode], ["data-media-tray-tab", setMediaTrayTab]]
      .forEach(([attribute, run]) => document.querySelectorAll("[" + attribute + "]").forEach(button => click(button, () => run(button.getAttribute(attribute)))));
    toggle(els.mirrorXInput, on => setMirror("x", on)); toggle(els.mirrorYInput, on => setMirror("y", on));
    toggle(els.brushMirrorXInput, on => setBrushMirror("x", on)); toggle(els.brushMirrorYInput, on => setBrushMirror("y", on));
    toggle(els.smartBrushMirrorXInput, on => setSmartBrushRoleMirror("x", on)); toggle(els.smartBrushMirrorYInput, on => setSmartBrushRoleMirror("y", on));
    toggle(els.showGridInput, setShowGrid);
    toggle(els.smartBrushEnabledInput, on => { setSmartBrushEnabled(on); if (on && !smartRoleTiles().length) setStatus("Fill the wall positions first, then paint."); });
    click(els.flipBrushXButton, () => flipCurrentBrush("x")); click(els.flipBrushYButton, () => flipCurrentBrush("y"));
    click(els.flipSelectionXButton, flipSelectionHorizontal); click(els.flipSelectionYButton, flipSelectionVertical);
    click(els.selectAllMapButton, selectAllMapTiles);
    click(els.addSmartBrushProfileButton, () => addSmartBrushProfile(false)); click(els.duplicateSmartBrushProfileButton, () => addSmartBrushProfile(true));
    click(els.renameSmartBrushProfileButton, renameSmartBrushProfile); click(els.deleteSmartBrushProfileButton, deleteSmartBrushProfile);
    click(els.smartBrushFromSelectionButton, () => autoMapSmartBrushFromSelection(false)); click(els.smartBrushAddVariantsFromSelectionButton, () => autoMapSmartBrushFromSelection(true));
    click(els.smartBrushClearButton, () => { activeSmartBrushProfile().roles = {}; renderSmartBrushManager(); setSmartBrushEnabled(false); setStatus("Cleared all positions."); });
    click(els.undoButton, undo); click(els.redoButton, redo);
    click(els.resetViewButton, resetView); click(els.fitViewButton, fitView); click("zoomInButton", () => zoomMap(1.25)); click("zoomOutButton", () => zoomMap(0.8));
    click("helpButton", () => $("helpDialog").showModal());
    click(els.exportJsonButton, exportJson); click(els.exportTiledButton, exportTiledJson); click(els.exportPngButton, exportPng);
    click(els.importJsonButton, () => els.importJsonInput.click());
    els.importJsonInput.addEventListener("change", () => { const file = els.importJsonInput.files[0]; els.importJsonInput.value = ""; if (file) openMapFile(file); });
    click(els.openMediaTrayButton, () => setMediaTrayOpen(true)); click(els.closeMediaTrayButton, () => setMediaTrayOpen(false));
    click(els.refreshDashboardMediaButton, refreshDashboardMedia); els.imagePoolSelect.addEventListener("change", renderDashboardMedia);
    click("askCancel", () => $("askDialog").close(""));
    document.querySelectorAll("dialog").forEach(dialog => dialog.addEventListener("pointerdown", event => {
      const box = dialog.getBoundingClientRect();
      if (event.target === dialog && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)) dialog.close("");
    }));
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("message", event => {
      const message = event.data;
      if (!message || message.source !== "urage-dashboard") return;
      const payload = message.payload || {};
      if (message.type === "tool:image-pools") applyDashboardMediaPayload({ pools: payload.pools });
      if (message.type === "tilemap-creator:media-tray") { applyDashboardMediaPayload(payload); setMediaTrayOpen(payload.open !== false, payload.tab || "pools"); }
    });
    new ResizeObserver(resizeMapCanvas).observe(els.canvasStage);
    let tilesetWidth = 0;
    new ResizeObserver(() => { if (tilesetWidth !== els.tilesetView.clientWidth) { tilesetWidth = els.tilesetView.clientWidth; drawTileset(); } }).observe(els.tilesetView);
  }

  function init() {
    syncTheme(); initSidebarSections(); bindEvents(); createGrid(); renderTilesetTabs(); renderSmartBrushManager(); drawTileset(); resizeMapCanvas();
    setPaintSourceMode(state.paintOptions.sourceMode); setTilesetSelectMode(state.tilesetSelectMode); setBrushMode(state.brushMode);
    setStatus("");
  }

  init();
})();
