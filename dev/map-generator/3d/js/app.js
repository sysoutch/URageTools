import { generateMap } from "./generator.js";
import { getModelAssets, importModelFiles, removeModelAsset } from "./model-assets.js";
import { exportRendererPng, getSceneStats, renderMap, resizeView, setupScrollZoom } from "./renderer.js";
import { readNumber, state, syncStateFromControls } from "./state.js";
import { registerToolTheme } from "./theme.js";
import { setCanvasReference, exportZip as doExportZip, buildZipBlob, buildMapJsonPayload } from "./export-zip.js";

const canvas = document.getElementById("mapCanvas");
const statsNode = document.getElementById("mapStats");
const titleNode = document.getElementById("previewTitle");
const assetListNode = document.getElementById("modelAssetList");

let lastControlSignature = "";
let refreshQueued = false;

function getControl(id) {
  return document.getElementById(id);
}

function updateButtons(selector, valueAttr, value) {
  document.querySelectorAll(selector).forEach(button => {
    button.classList.toggle("active", button.getAttribute(valueAttr) === value);
    button.setAttribute("aria-pressed", String(button.getAttribute(valueAttr) === value));
  });
}

function updateUiText() {
  const modeLabel = state.mode === "sidescroller" ? "Side Scroller" : state.mode === "isometric" ? "Isometric" : "Topdown";
  const projectionLabel = state.projection === "perspective" ? "Perspective" : "Orthographic";
  titleNode.textContent = `${modeLabel} ${projectionLabel} Blockout`;
  const blocks = state.map.flat().filter(tile => tile && (tile.kind === "block" || tile.kind === "path")).length;
  const sprites = (state.spriteLayers || []).length;
  const rows = state.map.length;
  const stats = [[`${Math.max(0, ...state.map.map(row => row.length))} × ${rows}`, "tiles"], [blocks, "blocks"]];
  if (sprites) stats.push([sprites, "sprites"]);
  statsNode.replaceChildren(...stats.map(([value, label]) => {
    const node = document.createElement("span");
    node.append(Object.assign(document.createElement("strong"), { textContent: value }), ` ${label}`);
    return node;
  }));
  const side = state.mode === "sidescroller";
  setLabel("depthInput", side ? "Tiles up" : "Tiles down");
  setLabel("heightInput", side ? "Hills" : "Block height");
  setLabel("pathWidthInput", side ? "Platform width" : "Path width");
  getControl("gapInput").closest(".tool-field").hidden = !side;
  getControl("angleFields").hidden = state.mode !== "isometric";
  ["mirrorRepeatXInput", "mirrorRepeatYInput"].forEach((id, index) => {
    getControl(id).disabled = !(state.mirrorPattern === "xy" || state.mirrorPattern === "xy"[index]);
  });
  getControl("propDensityInput").disabled = !getModelAssets().some(asset => asset.role === "prop");
  getControl("sharedMapNote").hidden = !state.shared;
  document.querySelectorAll("output[data-for]").forEach(node => {
    node.textContent = getControl(node.dataset.for).value + node.dataset.suffix;
  });
}

function setLabel(id, text) {
  getControl(`${id}Label`).textContent = text;
}

function updateAssetList() {
  const assets = getModelAssets();
  assetListNode.innerHTML = "";
  assets.forEach(asset => {
    const row = document.createElement("div");
    row.className = "asset-row";
    const name = document.createElement("strong");
    name.textContent = asset.name;
    const role = document.createElement("span");
    role.className = "tool-badge";
    role.textContent = asset.role === "tile" ? "Blocks" : "Objects";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "ghost small icon";
    remove.title = `Remove ${asset.name}`;
    remove.setAttribute("aria-label", remove.title);
    remove.innerHTML = '<i class="bi bi-trash" aria-hidden="true"></i>';
    remove.addEventListener("click", () => {
      removeModelAsset(asset.id);
      updateAssetList();
      refreshView();
    });
    name.title = asset.name;
    row.append(name, role, remove);
    assetListNode.appendChild(row);
  });
}

function controlSignature() {
  return JSON.stringify({
    mode: state.mode,
    projection: state.projection,
    palette: state.palette,
    seed: getControl("seedInput")?.value,
    width: getControl("widthInput")?.value,
    depth: getControl("depthInput")?.value,
    density: getControl("densityInput")?.value,
    height: getControl("heightInput")?.value,
    pathWidth: getControl("pathWidthInput")?.value,
    gap: getControl("gapInput")?.value,
    yaw: getControl("yawInput")?.value,
    pitch: getControl("pitchInput")?.value,
    zoom: getControl("zoomInput")?.value,
    mirrorPattern: getControl("mirrorPatternInput")?.value,
    mirrorRepeatX: getControl("mirrorRepeatXInput")?.value,
    mirrorRepeatY: getControl("mirrorRepeatYInput")?.value,
    propDensity: getControl("propDensityInput")?.value
  });
}

function refresh(options = {}) {
  syncStateFromControls();
  if (options.forceNewSeed) {
    const nextSeed = Math.floor(1 + Math.random() * 999999);
    const seedInput = getControl("seedInput");
    if (seedInput) seedInput.value = String(nextSeed);
    state.seed = nextSeed;
  }
  lastControlSignature = controlSignature();
  state.map = generateMap(state);
  state.shared = false;
  state.spriteLayers = [];
  renderMap(canvas, state);
  updateUiText();
}

// Camera, color and model changes keep the map, which may have come from the 2D view.
function refreshView() {
  const { width, depth } = state;
  syncStateFromControls();
  if (state.shared) Object.assign(state, { width, depth });
  lastControlSignature = controlSignature();
  renderMap(canvas, state);
  updateUiText();
}

const VIEW_CONTROLS = ["zoomInput", "yawInput", "pitchInput", "propDensityInput"];

function queueRefresh(update = refresh) {
  if (refreshQueued) return;
  refreshQueued = true;
  requestAnimationFrame(() => {
    refreshQueued = false;
    const signature = controlSignature();
    if (signature !== lastControlSignature) {
      update();
    }
  });
}

function exportPng() {
  renderMap(canvas, state);
  const link = document.createElement("a");
  link.download = buildMapFileName(".png");
  link.href = exportRendererPng();
  link.click();
}

function exportJson() {
  const payload = buildMapJsonPayload();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.download = buildMapFileName(".json");
  link.href = URL.createObjectURL(blob);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function buildMapFileName(extension) {
  return `3d-game-map-${state.mode === "topdown-flat" ? "topdown" : state.mode}-${state.seed}${extension}`;
}

// Register canvas reference for export-zip module
setCanvasReference(canvas);

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error("Failed to read blob."));
    reader.readAsDataURL(blob);
  });
}

async function describeCurrentAssets() {
  renderMap(canvas, state);
  const pngDataUrl = exportRendererPng();
  const jsonText = JSON.stringify(buildMapJsonPayload(), null, 2);
  const descriptors = [
    {
      kind: "image",
      title: "3D Game Map PNG",
      fileName: buildMapFileName(".png"),
      mimeType: "image/png",
      dataUrl: pngDataUrl,
      width: canvas.width,
      height: canvas.height,
      previewKind: "image",
      previewUrl: pngDataUrl,
      sourceDetail: "Rendered blockout preview from Map Generator 3D mode.",
      metadata: { sourceTool: "map-generator", mode: "3d", mapMode: state.mode, projection: state.projection }
    },
    {
      kind: "text",
      title: "3D Game Map JSON",
      fileName: buildMapFileName(".json"),
      mimeType: "application/json",
      textContent: jsonText,
      previewKind: "text",
      previewText: jsonText,
      sourceDetail: "Structured 3D blockout data from Map Generator 3D mode.",
      metadata: { sourceTool: "map-generator", mode: "3d", resourceFormat: "blockout-json" }
    }
  ];
  try {
    const zipResult = await buildZipBlob();
    descriptors.push({
      kind: "file",
      title: "3D Game Map ZIP",
      fileName: zipResult.fileName,
      mimeType: "application/zip",
      dataUrl: await blobToDataUrl(zipResult.blob),
      previewKind: "file",
      sourceDetail: "3D blockout package with JSON, preview image, settings, and imported model files.",
      metadata: { sourceTool: "map-generator", mode: "3d", resourceFormat: "map-generator-zip" }
    });
  } catch (error) {
    console.warn("[MapGenerator 3D] Could not describe ZIP output.", error);
  }
  return descriptors;
}

function bindControls() {
  document.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;

    if (button.matches("[data-mode]")) {
      state.mode = button.getAttribute("data-mode") || "topdown-flat";
      updateButtons("[data-mode]", "data-mode", state.mode);
      if (state.shared) refreshView();
      else refresh();
      return;
    }
    if (button.matches("[data-projection]")) {
      state.projection = button.getAttribute("data-projection") || "orthographic";
      updateButtons("[data-projection]", "data-projection", state.projection);
      refreshView();
      return;
    }
    if (button.matches("[data-palette]")) {
      state.palette = button.getAttribute("data-palette") || "ruins";
      updateButtons("[data-palette]", "data-palette", state.palette);
      refreshView();
      return;
    }
    if (button.id === "generateButton") {
      refresh();
      publishMap();
      return;
    }
    if (button.id === "randomizeSeedButton") {
      refresh({ forceNewSeed: true });
      publishMap();
      return;
    }
    if (button.id === "exportPngButton") {
      exportPng();
      return;
    }
    if (button.id === "exportJsonButton") {
      exportJson();
      return;
    }
    if (button.id === "exportZipButton") {
      doExportZip();
      return;
    }
  });

  document.addEventListener("input", event => {
    if (event.target.matches("input[type='range']")) queueRefresh(VIEW_CONTROLS.includes(event.target.id) ? refreshView : refresh);
  });
  document.addEventListener("change", event => {
    if (!event.target.matches("input, select")) return;
    if (event.target.id === "modelFileInput") return;
    if (event.target.id === "spriteToggleInput") {
      state.showSprites = event.target.checked;
      renderMap(canvas, state);
      updateUiText();
      return;
    }
    if (VIEW_CONTROLS.includes(event.target.id) || event.target.id === "modelRoleInput" || event.target.id === "modelScaleInput") {
      refreshView();
      return;
    }
    if (event.target.type === "number") event.target.value = readNumber(event.target.id, event.target.defaultValue);
    if (event.target.type === "range" && controlSignature() === lastControlSignature) return;
    refresh();
  });

  getControl("modelFileInput")?.addEventListener("change", async event => {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;
    const role = getControl("modelRoleInput")?.value === "prop" ? "prop" : "tile";
    const scale = Math.max(0.1, Number(getControl("modelScaleInput")?.value) || 1);
    const status = getControl("modelImportStatus");
    const failed = [];
    status.hidden = true;
    event.target.value = "";
    for (const file of files) {
      try {
        const imported = await importModelFiles([file], { role, scale });
        if (!imported.length) failed.push(file.name);
      } catch {
        failed.push(file.name);
      }
    }
    if (failed.length) {
      status.textContent = "Could not import " + failed.join(", ") + ". Use an OBJ, GLB or FBX file that has everything inside.";
      status.hidden = false;
    }
    updateAssetList();
    refreshView();
  });

  new ResizeObserver(() => resizeView(canvas)).observe(canvas);
}

setupScrollZoom(canvas);
bindControls();
updateAssetList();
refresh();
registerToolTheme(() => renderMap(canvas, state));
if (typeof window.registerDashboardToolBridge === "function") {
  window.registerDashboardToolBridge({
    onDescribeCurrentAssets: describeCurrentAssets,
    onExportImage: () => {
      renderMap(canvas, state);
      return {
        fileName: buildMapFileName(".png"),
        mimeType: "image/png",
        dataUrl: exportRendererPng(),
        width: canvas.width,
        height: canvas.height
      };
    }
  });
} else {
  window.__urageToolDescribeCurrentAssets = describeCurrentAssets;
  window.__urageToolDescribeCurrentAsset = () => describeCurrentAssets().then(descriptors => descriptors[0] || null);
}

function sharedSnapshot() {
  return { version: 1, mode: state.mode, seed: String(state.seed), map: state.map.map(row => row.map(tile => tile && (tile.kind === "block" || state.mode === "sidescroller" && tile.kind === "path") ? "platform" : "hole")), items: [], players: [], sprites: [] };
}

function resolveSpriteSrc(sprite) {
  return (sprite && (sprite.dataUrl || sprite.src)) || "";
}

function applySharedMap(snapshot) {
  if (!snapshot || !Array.isArray(snapshot.map)) return;
  // The 2D side view counts its rows from the ground up.
  const flip = snapshot.mode === "sidescroller";
  const rows = snapshot.map.filter(Array.isArray);
  if (flip) rows.reverse();
  const rowOf = z => flip ? rows.length - 1 - z : z;
  const width = Math.max(1, ...rows.map(row => row.length));
  const spritesById = new Map((snapshot.sprites || []).filter(sprite => sprite && sprite.id).map(sprite => [sprite.id, sprite]));
  state.mode = snapshot.mode === "sidescroller" ? "sidescroller" : snapshot.mode === "isometric" ? "isometric" : "topdown-flat";
  state.seed = Math.max(1, Number(snapshot.seed) || state.seed);
  state.width = width;
  state.depth = Math.max(1, rows.length);
  state.map = rows.map((row, z) => Array.from({ length: width }, (_, x) => ({ x, z, y: 0, height: row[x] === "platform" ? 1 : 0.04, kind: row[x] === "platform" ? "block" : "ground" })));
  // Sprites + players from the shared map, drawn as upright game-space billboards.
  state.shared = true;
  state.spriteLayers = [];
  (snapshot.items || []).forEach((row, z) => (row || []).forEach((itemId, x) => { const src = resolveSpriteSrc(spritesById.get(itemId)); if (src) state.spriteLayers.push({ x, z: rowOf(z), src, sprite: itemId }); }));
  const playerSprites = Array.isArray(snapshot.playerSprites) ? snapshot.playerSprites : [];
  (snapshot.players || []).forEach(player => {
    const sprite = playerSprites.length ? playerSprites[(player.variantIndex || 0) % playerSprites.length] : null;
    const src = resolveSpriteSrc(sprite) || resolveSpriteSrc({ src: snapshot.playerSprite });
    if (src) state.spriteLayers.push({ x: player.col, z: rowOf(player.row), src, sprite: `player-${(player.variantIndex || 0) + 1}`, player: true });
  });
  ["seedInput", "widthInput", "depthInput"].forEach((id, index) => { const control = getControl(id); if (control) control.value = String([state.seed, state.width, state.depth][index]); });
  updateButtons("[data-mode]", "data-mode", state.mode);
  lastControlSignature = controlSignature();
  renderMap(canvas, state);
  updateUiText();
}

window.__urageGetSharedMap = sharedSnapshot;
window.__urageApplySharedMap = applySharedMap;
let seenOnce = false;
window.__urageMapGeneratorBecameVisible = () => {
  if (seenOnce) resizeView(canvas);
  else renderMap(canvas, state);
  seenOnce = true;
};

function publishMap() {
  window.parent.postMessage({ type: "urage-map-generator-snapshot", source: "3d", snapshot: sharedSnapshot() }, "*");
}

getControl("resetViewButton")?.addEventListener("click", () => {
  VIEW_CONTROLS.slice(0, 3).forEach(id => { getControl(id).value = getControl(id).defaultValue; });
  refreshView();
});

// Debug/verification accessor (used by automated checks). Reports what the live scene
// actually contains when available, falling back to pending state before first render.
window.__urageDebugScene = () => {
  const scene = getSceneStats();
  return { tiles: (state.map || []).flat().filter(Boolean).length, spriteLayers: scene ? scene.sprites : (state.spriteLayers || []).length, mode: state.mode, showSprites: state.showSprites !== false };
};
