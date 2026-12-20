// =========================================================
// Export ZIP - Bundle PNG + JSON + models into a downloadable zip
// =========================================================

import { exportRendererPng, renderMap } from "./renderer.js";
import { getModelAssets } from "./model-assets.js";
import { state } from "./state.js";

import { createZipBlob } from '../../../../shared/libs/zip.js';

let _canvasRef = null;

export function setCanvasReference(canvasEl) {
  _canvasRef = canvasEl;
}

function getCanvas() {
  return _canvasRef || document.getElementById("mapCanvas");
}

function buildFileName() {
  return `3d-game-map-${state.mode === "topdown-flat" ? "topdown" : state.mode}-${state.seed}`;
}

export function exportPngOnly() {
  const canvas = getCanvas();
  renderMap(canvas, state);
  const link = document.createElement("a");
  link.download = `${buildFileName()}.png`;
  link.href = exportRendererPng();
  link.click();
}

export function exportJsonOnly() {
  const payload = buildMapJsonPayload();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.download = `${buildFileName()}.json`;
  link.href = URL.createObjectURL(blob);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export async function exportZip() {
  const button = document.getElementById("exportZipButton");
  const status = document.getElementById("zipStatus");
  button.disabled = true;
  status.hidden = true;
  try {
    const { blob, fileName } = await buildZipBlob();
    const link = document.createElement("a");
    link.download = fileName;
    link.href = URL.createObjectURL(blob);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  } catch (error) {
    status.textContent = error.message;
    status.hidden = false;
  } finally {
    button.disabled = false;
  }
}

export async function buildZipBlob() {
  const folderName = buildFileName();
  renderMap(getCanvas(), state);
  const preview = exportRendererPng();
  const modelAssets = getModelAssets();
  const entries = {
    "map.json": JSON.stringify(buildMapJsonPayload(), null, 2)
  };
  for (const asset of modelAssets) {
    const path = "models/" + asset.id + "/" + asset.name;
    entries[path] = asset.file;
    entries[path + ".meta.json"] = JSON.stringify({
      name: asset.name,
      role: asset.role,
      scale: asset.scale,
      id: asset.id,
      file: path
    }, null, 2);
  }
  entries["settings.json"] = JSON.stringify({
    tool: "map-generator",
    version: 2,
    mode: state.mode,
    projection: state.projection,
    palette: state.palette,
    seed: state.seed,
    width: state.width,
    depth: state.depth,
    density: state.density,
    height: state.height,
    pathWidth: state.pathWidth,
    gap: state.gap,
    yaw: state.yaw,
    pitch: state.pitch,
    zoom: state.zoom,
    mirrorPattern: state.mirrorPattern,
    mirrorRepeatX: state.mirrorRepeatX,
    mirrorRepeatY: state.mirrorRepeatY,
    propDensity: state.propDensity,
    modelCount: modelAssets.length
  }, null, 2);
  entries["preview.png"] = await (await fetch(preview)).blob();
  const blob = await createZipBlob(Object.fromEntries(Object.entries(entries)
    .map(([file, content]) => [folderName + "/" + file, content])));
  return { blob, fileName: folderName + ".zip", folderName };
}

function buildMapJsonPayload() {
  // Every sprite image is stored once; the layers name the one they use.
  const layers = state.spriteLayers || [];
  return {
    tool: "map-generator",
    version: 2,
    mode: "3d",
    settings: { ...state, map: undefined, spriteLayers: layers.map(({ src, ...layer }) => layer) },
    sprites: Object.fromEntries(layers.map(layer => [layer.sprite, layer.src])),
    map: state.map
  };
}

// Export for auto-describe bridge
export function describeCurrentAssets() {
  const canvas = getCanvas();
  renderMap(canvas, state);
  const pngDataUrl = exportRendererPng();
  const jsonText = JSON.stringify(buildMapJsonPayload(), null, 2);
  return [
    {
      kind: "image",
      title: "3D Game Map PNG",
      fileName: `${buildFileName()}.png`,
      mimeType: "image/png",
      dataUrl: pngDataUrl,
      width: canvas?.width || 0,
      height: canvas?.height || 0,
      previewKind: "image",
      previewUrl: pngDataUrl,
      sourceDetail: "Rendered blockout preview from Map Generator 3D mode.",
      metadata: { sourceTool: "map-generator", mode: "3d", mapMode: state.mode, projection: state.projection }
    },
    {
      kind: "text",
      title: "3D Game Map JSON",
      fileName: `${buildFileName()}.json`,
      mimeType: "application/json",
      textContent: jsonText,
      previewKind: "text",
      previewText: jsonText,
      sourceDetail: "Structured 3D blockout data from Map Generator 3D mode.",
      metadata: { sourceTool: "map-generator", mode: "3d", resourceFormat: "blockout-json" }
    }
  ];
}

// Exported for testing
export { buildMapJsonPayload };
