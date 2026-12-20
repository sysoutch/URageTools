(() => {
  const state = {
    mode: "video-to-gif",
    sourceFile: null,
    sourceDataUrl: "",
    sourceObjectUrl: "",
    result: null,
    converting: false,
    sourceVersion: 0,
    framePreviewTimerId: 0,
    framePreviewIndex: 0
  };

  const inputNode = document.getElementById("media-source-input");
  const fpsNode = document.getElementById("media-fps-input");
  const widthNode = document.getElementById("media-width-input");
  const convertButton = document.getElementById("media-convert-button");
  const clearButton = document.getElementById("media-clear-button");
  const statusNode = document.getElementById("media-status-line");
  const sourceVideoNode = document.getElementById("media-source-preview");
  const sourceGifNode = document.getElementById("media-source-gif-preview");
  const resultTitleNode = document.getElementById("media-result-title");
  const resultImageNode = document.getElementById("media-result-image");
  const resultMetaNode = document.getElementById("media-result-meta");
  const downloadResultLink = document.getElementById("media-download-result-link");
  const downloadArchiveLink = document.getElementById("media-download-archive-link");
  const previewFramesButton = document.getElementById("media-preview-frames-button");
  const framesPanel = document.getElementById("media-frames-panel");
  const framesGrid = document.getElementById("media-frames-grid");
  const frameCountNode = document.getElementById("media-frame-count");
  const stageNode = document.querySelector(".tool-stage");
  const stageBar = document.getElementById("media-stage-bar");
  const emptyNode = document.getElementById("media-empty");
  const sourceShell = document.getElementById("media-source-preview-shell");
  const resultShell = document.getElementById("media-result-preview-shell");
  const sourceNameNode = document.getElementById("media-source-name");
  const sourceInfoNode = document.getElementById("media-source-info");
  const estimateNode = document.getElementById("media-estimate");
  const browserFrameLimit = 480;

  function applyDashboardTheme(themeName) {
    document.body.setAttribute("data-dashboard-theme", themeName || "fire");
  }
  function describeCurrentAssets() {
    if (!state.result) {
      return [];
    }
    if (state.result.mode === "video-to-gif" && state.result.resultUrl) {
      return [{
        kind: "gif",
        title: state.result.resultFileName || "converted.gif",
        fileName: state.result.resultFileName || "converted.gif",
        mimeType: "image/gif",
        sourceUrl: state.result.resultUrl,
        previewKind: "gif",
        previewUrl: state.result.resultUrl,
        metadata: {
          inferenceSource: "media-converter",
          mode: state.result.mode,
          sourceFileName: state.result.sourceFileName || ""
        }
      }];
    }
    if (state.result.mode === "video-to-png-frames") {
      const descriptors = [];
      const previewUrl = Array.isArray(state.result.frameUrls) ? String(state.result.frameUrls[0] || "").trim() : "";
      if (state.result.archiveUrl) {
        descriptors.push({
          kind: "file",
          title: state.result.archiveFileName || "frames.zip",
          fileName: state.result.archiveFileName || "frames.zip",
          mimeType: "application/zip",
          sourceUrl: state.result.archiveUrl,
          previewKind: previewUrl ? "image" : "file",
          previewUrl,
          metadata: {
            inferenceSource: "media-converter",
            mode: state.result.mode,
            frameCount: Array.isArray(state.result.frameUrls) ? state.result.frameUrls.length : 0,
            sourceFileName: state.result.sourceFileName || ""
          }
        });
      }
      if (previewUrl) {
        descriptors.push({
          kind: "image",
          title: state.result.sourceFileName || "frame-preview.png",
          fileName: "frame-preview.png",
          mimeType: "image/png",
          sourceUrl: previewUrl,
          previewKind: "image",
          previewUrl,
          metadata: {
            inferenceSource: "media-converter",
            mode: state.result.mode,
            frameCount: Array.isArray(state.result.frameUrls) ? state.result.frameUrls.length : 0
          }
        });
      }
      return descriptors;
    }
    return [];
  }
  function describeCurrentAsset() {
    const described = describeCurrentAssets();
    return Array.isArray(described) ? described[0] || null : described || null;
  }

  function setStatus(text, tone = "") {
    statusNode.textContent = String(text || "").trim() || "Ready.";
    statusNode.dataset.tone = tone;
  }

  function showView(view) {
    const result = view === "result" && Boolean(state.result);
    sourceShell.hidden = result;
    resultShell.hidden = !result;
    framesPanel.hidden = !result || !framesGrid.children.length;
    if (result) sourceVideoNode.pause();
    document.querySelectorAll("[data-view]").forEach(button => {
      button.setAttribute("aria-pressed", String((button.dataset.view === "result") === result));
      if (button.dataset.view === "result") button.disabled = !state.result;
    });
  }

  function updateControls() {
    const hasSource = Boolean(state.sourceFile);
    [inputNode, fpsNode, widthNode, ...document.querySelectorAll("[data-mode]")].forEach(node => { node.disabled = state.converting; });
    convertButton.disabled = clearButton.disabled = state.converting || !hasSource;
    stageBar.hidden = !hasSource;
    emptyNode.hidden = hasSource;
    sourceNameNode.textContent = hasSource ? state.sourceFile.name : "Open a video or GIF";
  }

  function updateEstimate() {
    const seconds = sourceVideoNode.hidden ? 0 : sourceVideoNode.duration;
    const known = Boolean(state.sourceFile) && Number.isFinite(seconds) && seconds > 0;
    sourceInfoNode.hidden = !known;
    estimateNode.hidden = !known;
    if (!known) return;
    const frames = Math.ceil(seconds * conversionOptions().fps);
    sourceInfoNode.textContent = `${seconds.toFixed(1)} s, ${sourceVideoNode.videoWidth} × ${sourceVideoNode.videoHeight} px`;
    estimateNode.textContent = frames > browserFrameLimit
      ? `About ${frames} frames. The browser handles ${browserFrameLimit}, so lower the frames per second or use a shorter clip.`
      : `About ${frames} frames`;
    estimateNode.dataset.tone = frames > browserFrameLimit ? "warning" : "";
  }

  function setPlaying(playing) {
    previewFramesButton.querySelector("span").textContent = playing ? "Stop" : "Play frames";
    previewFramesButton.querySelector(".bi").className = "bi " + (playing ? "bi-stop-fill" : "bi-play-fill");
  }

  function postDashboardMessage(type, payload, requestId) {
    if (!window.parent || window.parent === window) {
      return;
    }
    window.parent.postMessage({
      source: "media-converter",
      type,
      requestId: String(requestId || "").trim(),
      payload: payload || {}
    }, "*");
  }

  function clearFramePreviewTimer() {
    if (state.framePreviewTimerId) {
      window.clearTimeout(state.framePreviewTimerId);
      state.framePreviewTimerId = 0;
    }
  }

  function resetResultUi() {
    clearFramePreviewTimer();
    state.result?.localUrls?.forEach(url => URL.revokeObjectURL(url));
    state.result = null;
    state.framePreviewIndex = 0;
    resultMetaNode.textContent = "";
    resultImageNode.hidden = true;
    resultImageNode.removeAttribute("src");
    for (const link of [downloadResultLink, downloadArchiveLink]) {
      link.hidden = true;
      link.removeAttribute("href");
      link.removeAttribute("download");
    }
    previewFramesButton.hidden = true;
    framesGrid.replaceChildren();
    showView("source");
  }

  function resetSourcePreview() {
    if (sourceVideoNode) {
      sourceVideoNode.hidden = true;
      sourceVideoNode.pause();
      sourceVideoNode.removeAttribute("src");
      sourceVideoNode.load();
    }
    if (sourceGifNode) {
      sourceGifNode.hidden = true;
      sourceGifNode.removeAttribute("src");
    }
  }

  function renderSourcePreview() {
    resetSourcePreview();
    const source = state.sourceObjectUrl || state.sourceDataUrl;
    if (!source || !state.sourceFile) {
      return;
    }
    if (/\.gif$/i.test(state.sourceFile.name) || String(state.sourceFile.type || "").toLowerCase() === "image/gif") {
      if (sourceGifNode) {
        sourceGifNode.hidden = false;
        sourceGifNode.src = source;
      }
      return;
    }
    if (sourceVideoNode) {
      sourceVideoNode.hidden = false;
      sourceVideoNode.src = source;
      sourceVideoNode.load();
    }
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
      reader.onerror = () => reject(reader.error || new Error("Failed to read media file."));
      reader.readAsDataURL(file);
    });
  }

  async function fetchSourceAsDataUrl(sourceUrl) {
    if (!sourceUrl) {
      throw new Error("No media source URL was provided.");
    }
    const response = await fetch(sourceUrl, { cache: "no-store" });
    if (!response.ok) {
      throw new Error("Failed to load media source (" + response.status + ").");
    }
    const blob = await response.blob();
    return await readFileAsDataUrl(blob);
  }

  async function requestJson(url, options) {
    const response = await fetch(url, options);
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(payload?.error || "Media conversion service is unavailable.");
      error.status = response.status;
      throw error;
    }
    return payload;
  }

  function updateModeUi() {
    document.querySelectorAll("[data-mode]").forEach(button => {
      button.setAttribute("aria-pressed", String(button.getAttribute("data-mode") === state.mode));
    });
    if (resultTitleNode) {
      resultTitleNode.textContent = state.mode === "video-to-gif" ? "GIF result" : "PNG frames result";
    }
  }

  function renderFrameGrid(frameUrls) {
    frameCountNode.textContent = `${frameUrls.length} frame${frameUrls.length === 1 ? "" : "s"}`;
    framesGrid.replaceChildren(...frameUrls.map((frameUrl, index) => {
      const tile = document.createElement("button");
      tile.type = "button";
      tile.setAttribute("aria-label", `Show frame ${index + 1}`);
      const image = document.createElement("img");
      image.src = frameUrl;
      image.alt = "";
      image.loading = "lazy";
      tile.append(image, String(index + 1));
      tile.addEventListener("click", () => {
        clearFramePreviewTimer();
        setPlaying(false);
        state.framePreviewIndex = index;
        resultImageNode.src = frameUrl;
        markFrame(index);
      });
      return tile;
    }));
  }

  function markFrame(index) {
    [...framesGrid.children].forEach((tile, position) => tile.setAttribute("aria-pressed", String(position === index)));
  }

  function startFramePreview() {
    clearFramePreviewTimer();
    if (!state.result || !Array.isArray(state.result.frameUrls) || state.result.frameUrls.length === 0 || !resultImageNode) {
      return;
    }
    const frameUrls = state.result.frameUrls;
    const nextFrame = () => {
      if (!resultImageNode || !state.result || !Array.isArray(state.result.frameUrls) || state.result.frameUrls.length === 0) {
        clearFramePreviewTimer();
        return;
      }
      resultImageNode.hidden = false;
      resultImageNode.src = frameUrls[state.framePreviewIndex] || frameUrls[0];
      markFrame(state.framePreviewIndex);
      state.framePreviewIndex = (state.framePreviewIndex + 1) % frameUrls.length;
      state.framePreviewTimerId = window.setTimeout(nextFrame, 1000 / Math.max(1, Number(fpsNode && fpsNode.value) || 12));
    };
    setPlaying(true);
    nextFrame();
  }

  function renderConversionResult(result) {
    clearFramePreviewTimer();
    state.result = result;
    state.framePreviewIndex = 0;
    const isGif = result.mode === "video-to-gif";
    const frameUrls = Array.isArray(result.frameUrls) ? result.frameUrls : [];
    resultTitleNode.textContent = isGif ? "GIF result" : "PNG frames result";
    resultMetaNode.textContent = isGif ? result.resultFileName || "converted.gif" : `${frameUrls.length} frames`;
    downloadResultLink.hidden = !isGif;
    downloadArchiveLink.hidden = isGif || !result.archiveUrl;
    previewFramesButton.hidden = isGif || !frameUrls.length;
    if (isGif) {
      resultImageNode.hidden = false;
      resultImageNode.src = downloadResultLink.href = result.resultUrl;
      downloadResultLink.download = result.resultFileName || "converted.gif";
    } else {
      renderFrameGrid(frameUrls);
      if (result.archiveUrl) {
        downloadArchiveLink.href = result.archiveUrl;
        downloadArchiveLink.download = result.archiveFileName || "frames.zip";
      }
      startFramePreview();
    }
    showView("result");
  }

  function clearSourceObjectUrl() {
    if (state.sourceObjectUrl) URL.revokeObjectURL(state.sourceObjectUrl);
    state.sourceObjectUrl = "";
  }

  function handleFileSelection(file) {
    if (state.converting) return;
    if (!/^(video\/|image\/gif)/i.test(file.type) && !/\.(mp4|m4v|webm|mov|mkv|gif)$/i.test(file.name)) {
      setStatus(`${file.name} is not a video or GIF.`, "error");
      return;
    }
    state.sourceVersion++;
    clearSourceObjectUrl();
    state.sourceFile = file;
    state.sourceObjectUrl = URL.createObjectURL(file);
    state.sourceDataUrl = "";
    resetResultUi();
    renderSourcePreview();
    updateControls();
    setStatus("Ready to convert.");
  }

  function setConversionBusy(busy) {
    state.converting = busy;
    updateControls();
  }

  function conversionOptions() {
    return {
      mode: state.mode,
      sourceFileName: state.sourceFile.name,
      fps: Math.min(60, Math.max(1, Number(fpsNode.value) || 12)),
      width: Math.min(2048, Math.max(64, Math.round(Number(widthNode.value) || 512)))
    };
  }

  async function convertLocally(options) {
    const { convertInBrowser } = await import('./browser-convert.js');
    const blob = state.sourceFile instanceof Blob ? state.sourceFile : await (await fetch(state.sourceDataUrl)).blob();
    return convertInBrowser(blob, { ...options, onProgress: count => setStatus(`Converted ${count} frames…`) });
  }

  async function convertWithService(options) {
    setStatus("Converting on the local service…");
    const sourceDataUrl = state.sourceDataUrl || await readFileAsDataUrl(state.sourceFile);
    return requestJson("/api/media-convert", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...options, sourceDataUrl })
    });
  }

  function renderCompleted(result) {
    renderConversionResult(result);
    setStatus(result.mode === "video-to-gif" ? "The GIF is ready." : "The frames are ready.", "success");
    return result;
  }

  async function handleConvert() {
    if (state.converting) return;
    if (!state.sourceFile) {
      setStatus("Open a video or GIF first.", "error");
      return;
    }
    try {
      setConversionBusy(true);
      setStatus("Reading the file…");
      resetResultUi();
      const options = conversionOptions();
      fpsNode.value = options.fps;
      widthNode.value = options.width;
      try {
        renderCompleted(await convertLocally(options));
      } catch (error) {
        if (error.name !== "NotSupportedError") throw error;
        try {
          renderCompleted(await convertWithService(options));
        } catch {
          throw error;
        }
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "The conversion failed. Try another file.", "error");
    } finally {
      setConversionBusy(false);
    }
  }

  async function loadAutomationSource(payload) {
    const version = ++state.sourceVersion;
    const input = payload && typeof payload === "object" ? payload : {};
    const sourceDataUrl = String(input.sourceDataUrl || "").trim() || await fetchSourceAsDataUrl(String(input.sourceUrl || input.mediaUrl || input.videoUrl || "").trim());
    if (version !== state.sourceVersion) throw new Error("A newer source was selected.");
    clearSourceObjectUrl();
    const sourceFileName = String(input.sourceFileName || input.fileName || input.videoFileName || "dashboard-video.mp4").trim() || "dashboard-video.mp4";
    state.mode = input.mode === "video-to-png-frames" ? "video-to-png-frames" : "video-to-gif";
    state.sourceFile = {
      name: sourceFileName,
      type: sourceDataUrl.match(/^data:([^;,]+)/i)?.[1] || "video/mp4"
    };
    state.sourceDataUrl = sourceDataUrl;
    if (fpsNode && input.fps) fpsNode.value = String(input.fps);
    if (widthNode && input.width) widthNode.value = String(input.width);
    updateModeUi();
    resetResultUi();
    renderSourcePreview();
    updateControls();
    setStatus("Ready to convert.");
  }

  async function convertAutomationSource(payload) {
    if (state.converting) throw new Error("A conversion is already running.");
    setConversionBusy(true);
    try {
      await loadAutomationSource(payload);
      const options = conversionOptions();
      try {
        return renderCompleted(await convertWithService(options));
      } catch (error) {
        if (![404, 405, 501].includes(error.status) && !(error instanceof TypeError)) throw error;
        return renderCompleted(await convertLocally(options));
      }
    } finally {
      setConversionBusy(false);
    }
  }

  function clearAll() {
    state.sourceVersion++;
    clearSourceObjectUrl();
    clearFramePreviewTimer();
    state.sourceFile = null;
    state.sourceDataUrl = "";
    if (inputNode) {
      inputNode.value = "";
    }
    resetSourcePreview();
    resetResultUi();
    updateControls();
    updateEstimate();
    setStatus("Open a video or GIF to start.");
  }

  document.querySelectorAll("[data-mode]").forEach(button => {
    button.addEventListener("click", () => {
      state.mode = button.getAttribute("data-mode") === "video-to-png-frames" ? "video-to-png-frames" : "video-to-gif";
      updateModeUi();
      resetResultUi();
    });
  });

  inputNode.addEventListener("change", () => {
    const file = inputNode.files[0];
    if (file) handleFileSelection(file);
    inputNode.value = "";
  });
  for (const type of ["dragover", "dragleave", "drop"]) {
    document.addEventListener(type, event => {
      event.preventDefault();
      stageNode.classList.toggle("dragging", type === "dragover");
      if (type === "drop" && event.dataTransfer.files[0]) handleFileSelection(event.dataTransfer.files[0]);
    });
  }
  convertButton.addEventListener("click", () => void handleConvert());
  clearButton.addEventListener("click", clearAll);
  document.querySelectorAll("[data-view]").forEach(button => {
    button.addEventListener("click", () => showView(button.dataset.view));
  });
  previewFramesButton.addEventListener("click", () => {
    showView("result");
    if (state.framePreviewTimerId) {
      clearFramePreviewTimer();
      setPlaying(false);
    } else {
      startFramePreview();
    }
  });
  fpsNode.addEventListener("input", updateEstimate);
  sourceVideoNode.addEventListener("loadedmetadata", updateEstimate);
  sourceVideoNode.addEventListener("durationchange", updateEstimate);
  sourceVideoNode.addEventListener("error", () => {
    if (sourceVideoNode.hidden) return;
    setStatus("This browser cannot play the file. Converting may still work if the conversion service is running.", "error");
  });

  window.__URAGE_MEDIA_CONVERTER_AUTOMATION_RECEIVE__ = async payload => {
    try {
      const result = await convertAutomationSource(payload);
      postDashboardMessage("media-converter:converted", result, payload && payload.requestId);
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Media conversion failed.";
      setStatus(message, "error");
      postDashboardMessage("media-converter:error", { error: message }, payload && payload.requestId);
      throw error;
    }
  };

  window.addEventListener("message", event => {
    const message = event && event.data ? event.data : null;
    if (!message || message.source !== "urage-dashboard" || (message.type !== "media-converter:convert" && message.type !== "tool:load-asset")) {
      return;
    }
    const requestId = String(message.requestId || "").trim();
    if (message.type === "tool:load-asset") {
      if (state.converting) return;
      void loadAutomationSource(message.payload || {}).catch(error => {
        setStatus(error instanceof Error ? error.message : "The file could not be loaded.", "error");
      });
      return;
    }
    void window.__URAGE_MEDIA_CONVERTER_AUTOMATION_RECEIVE__({
      ...(message.payload || {}),
      requestId
    }).catch(() => undefined);
  });

  updateModeUi();
  updateControls();
  if (typeof window.registerDashboardToolBridge === "function") {
    window.registerDashboardToolBridge({
      onDescribeCurrentAssets: describeCurrentAssets,
      onDescribeCurrentAsset: describeCurrentAsset,
      onTheme: applyDashboardTheme
    });
  } else {
    window.__urageToolDescribeCurrentAssets = describeCurrentAssets;
    window.__urageToolDescribeCurrentAsset = describeCurrentAsset;
  }
  if (typeof window.registerDashboardThemeSync === "function") {
    window.registerDashboardThemeSync();
  } else {
    applyDashboardTheme(document.body.getAttribute("data-dashboard-theme") || "fire");
  }
})();
