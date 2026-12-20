import { bindDashboardBridge } from "./bridge.js?v=3";
import { loadDashboardPayload, loadFile } from "./imageLoader.js?v=3";
import { exportCanvasToBlob, exportImagePayload, renderProcessedImage, setStatus, updateControls } from "./processing.js?v=3";
import { createToolState, getDomElements } from "./state.js?v=3";

function registerDashboardApi(elements, state) {
  window.__imageTransparencyToolReady = false;
  window.__urageToolLoadAssetPayload = payload => loadDashboardPayload(payload, elements, state);
  window.__urageToolRequestExportImage = () => exportImagePayload(state);
  window.__imageTransparencyToolLoadAssetPayload = payload => loadDashboardPayload(payload, elements, state);
  window.__imageTransparencyToolRequestExportImage = () => exportImagePayload(state);
}

function bindUploadEvents(elements, state) {
  if (!elements.upload) {
    setStatus(elements, "Upload control is missing.", "error");
    return;
  }
  elements.upload.addEventListener("change", async event => {
    const file = event.target?.files?.[0];
    if (!file) {
      return;
    }
    try {
      await loadFile(file, elements, state);
    } catch (error) {
      setStatus(elements, error?.message || "Failed to load image.", "error");
    } finally {
      elements.upload.value = "";
    }
  });
  const open = async file => {
    if (!file) return;
    try {
      await loadFile(file, elements, state);
    } catch (error) {
      setStatus(elements, error?.message || "Failed to load image.", "error");
    }
  };
  const highlight = active => elements.dropZone.classList.toggle("is-dragging", active);
  document.addEventListener("dragover", event => {
    event.preventDefault();
    highlight(true);
  });
  document.addEventListener("dragleave", event => {
    if (!event.relatedTarget) highlight(false);
  });
  document.addEventListener("drop", event => {
    event.preventDefault();
    highlight(false);
    void open(event.dataTransfer?.files?.[0]);
  });
  document.addEventListener("paste", event => void open(event.clipboardData?.files?.[0]));
}

function bindBackdrop(elements) {
  const buttons = [...document.querySelectorAll("button[data-backdrop]")];
  buttons.forEach(button => button.addEventListener("click", () => {
    elements.canvasWrap.dataset.backdrop = button.dataset.backdrop;
    buttons.forEach(other => {
      other.classList.toggle("active", other === button);
      other.setAttribute("aria-pressed", String(other === button));
    });
  }));
}

function bindControlEvents(elements, state) {
  [elements.opacityRange, elements.alphaThreshold, elements.cleanupMode, elements.replacementColor].forEach(control => {
    control.addEventListener("input", () => {
      updateControls(elements);
      void renderProcessedImage(elements, state).catch(error => {
        setStatus(elements, error?.message || "Failed to process image.", "error");
      });
    });
  });
}

function bindDownload(elements, state) {
  elements.downloadBtn.addEventListener("click", async () => {
    if (state.loading || state.processing || !state.hasOutput) {
      setStatus(elements, "Wait for an image to be ready before downloading.", "error");
      return;
    }
    try {
      const blob = await exportCanvasToBlob(state.processedCanvas);
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.download = `${(state.sourceFileName || "transparent-result").replace(/\.[^.]+$/, "")}-transparent.png`;
      link.href = objectUrl;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      setStatus(elements, `Downloaded ${link.download}.`, "ok");
    } catch (error) {
      setStatus(elements, error?.message || "Failed to download image.", "error");
    }
  });
}

export function initTransparencyTool() {
  const elements = getDomElements();
  const state = createToolState();
  state.originalContext = state.originalCanvas.getContext("2d", { willReadFrequently: true });
  state.processedContext = state.processedCanvas.getContext("2d", { willReadFrequently: true });
  updateControls(elements);
  elements.downloadBtn.disabled = true;
  setStatus(elements, "Open an image to start.", "idle");
  bindUploadEvents(elements, state);
  bindControlEvents(elements, state);
  bindBackdrop(elements);
  bindDownload(elements, state);
  bindDashboardBridge(elements, state);
  registerDashboardApi(elements, state);
  window.__imageTransparencyToolReady = true;
}
