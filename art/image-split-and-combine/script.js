(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const els = {
    splitTab: $('tab-split'), combineTab: $('tab-combine'),
    splitPanels: [...document.querySelectorAll('[data-mode-panel="split"]')],
    combinePanels: [...document.querySelectorAll('[data-mode-panel="combine"]')],
    splitUpload: $('texture-upload'), combineUpload: $('combine-upload'),
    splitStatus: $('split-status'), combineStatus: $('combine-status'),
    splitX: $('split-x'), splitY: $('split-y'), splitOffsetX: $('split-offset-x'), splitOffsetY: $('split-offset-y'), splitPadding: $('split-padding'), edgeOnly: $('padding-edge-only'), splitOutput: $('split-output'),
    downloadSplitsBtn: $('download-splits-btn'), downloadSplitGifBtn: $('download-split-gif-btn'), downloadSplitFramesBtn: $('download-split-frames-btn'), splitFrameDelay: $('split-frame-delay'),
    combineCols: $('combine-cols'), combineRows: $('combine-rows'), combinePadding: $('combine-padding'), combineCellMode: $('combine-cell-mode'), combineOutput: $('combine-output'),
    downloadCombinedBtn: $('download-combined-btn'), downloadCombineGifBtn: $('download-combine-gif-btn'), downloadCombineFramesBtn: $('download-combine-frames-btn'), clearCombineBtn: $('clear-combine-btn'), combineFrameDelay: $('combine-frame-delay'),
    combineQueueEmpty: $('combine-queue-empty'), combineQueueList: $('combine-queue-list'),
    splitGifPreview: $('split-gif-preview'), combineGifPreview: $('combine-gif-preview'),
    texturePreview: $('texture-preview'), splitCanvas: $('split-canvas'), tilesCanvas: $('tiles-canvas'), inputCanvas: $('input-canvas'), combinedCanvas: $('combined-canvas'),
    splitStage: $('split-stage'), combineStage: $('combine-stage'), splitEmpty: $('split-empty'), combineEmpty: $('combine-empty')
  };

  const ctx = {
    texturePreview: els.texturePreview.getContext('2d'),
    input: els.inputCanvas.getContext('2d'),
    combined: els.combinedCanvas.getContext('2d')
  };

  const state = {
    mode: 'split',
    splitImage: null,
    splitName: '',
    combineImages: [],
    splitGifPreviewUrl: '',
    combineGifPreviewUrl: '',
    view: { split: 'grid', combine: 'sheet' }
  };
  const splitPreviewMaxSize = 1024;

  function setStatus(mode, text, tone = '') {
    const node = mode === 'combine' ? els.combineStatus : els.splitStatus;
    node.textContent = text;
    node.dataset.tone = tone;
  }

  function showPanels() {
    const split = state.mode === 'split';
    els.splitPanels.forEach(panel => { panel.hidden = !split; });
    els.combinePanels.forEach(panel => { panel.hidden = split; });
    els.splitEmpty.hidden = !split || Boolean(state.splitImage);
    els.splitStage.hidden = !split || !state.splitImage;
    els.combineEmpty.hidden = split || state.combineImages.length > 0;
    els.combineStage.hidden = split || !state.combineImages.length;
    document.querySelectorAll('[data-view]').forEach(button => {
      button.disabled = button.closest('[data-mode-panel="split"]') ? !state.splitImage : !state.combineImages.length;
    });
  }

  function setMode(mode) {
    state.mode = mode === 'combine' ? 'combine' : 'split';
    for (const tab of [els.splitTab, els.combineTab]) {
      const active = tab.dataset.modeTab === state.mode;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
    }
    showPanels();
  }

  // Grid / tiles / original / animation, or sheet / images / animation.
  function setView(mode, view) {
    state.view[mode] = view;
    document.querySelectorAll(`.tool-stage-bar[data-mode-panel="${mode}"] [data-view]`).forEach(button => {
      button.classList.toggle('active', button.dataset.view === view);
      button.setAttribute('aria-pressed', String(button.dataset.view === view));
    });
    (mode === 'split' ? els.splitStage : els.combineStage).querySelectorAll('[data-pane]').forEach(pane => {
      pane.hidden = pane.dataset.pane !== view;
    });
    if (view === 'gif') void (mode === 'split' ? previewSplitGif() : previewCombineGif());
  }

  function setCanvasSize(canvas, width, height) {
    canvas.width = Math.max(1, Math.round(width));
    canvas.height = Math.max(1, Math.round(height));
  }
  function getPreviewDimensions(width, height, maxSize) {
    const safeWidth = Math.max(1, Number(width) || 1);
    const safeHeight = Math.max(1, Number(height) || 1);
    const limit = Math.max(64, Number(maxSize) || 1024);
    // Small pictures are drawn in whole steps of their size, so pixel art stays sharp.
    const fit = limit / Math.max(safeWidth, safeHeight);
    const scale = fit < 1 ? fit : Math.floor(fit);
    return {
      width: Math.max(1, Math.round(safeWidth * scale)),
      height: Math.max(1, Math.round(safeHeight * scale)),
      scale
    };
  }

  function clearCanvas(context, canvas) {
    context.clearRect(0, 0, canvas.width, canvas.height);
  }

  function loadImageFromFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = event => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Failed to load image.'));
        img.src = String(event.target?.result || '');
      };
      reader.onerror = () => reject(new Error('Failed to read file.'));
      reader.readAsDataURL(file);
    });
  }

  function downloadBytes(fileName, bytes, mimeType) {
    const blob = new Blob([bytes], { type: mimeType || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function extensionForFormat(format) {
    return format === 'jpeg' ? 'jpg' : format === 'webp' ? 'webp' : 'png';
  }

  function mimeTypeForFormat(format) {
    return format === 'jpeg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
  }

  function getFrameDelay(input) {
    return Math.min(2000, Math.max(20, Number.parseInt(String(input?.value || '140'), 10) || 140));
  }

  function createFrameCanvas(width, height) {
    const canvas = document.createElement('canvas');
    setCanvasSize(canvas, width, height);
    return canvas;
  }

  // GIF has no soft edges: pixels under half opacity get their own color index, so no other color shifts.
  async function renderFramesToGifBlob(frames, delay) {
    const { GIFEncoder, quantize, applyPalette } = window.gifenc;
    const width = Math.max(...frames.map(frame => frame.width));
    const height = Math.max(...frames.map(frame => frame.height));
    const encoder = GIFEncoder();
    for (const frame of frames) {
      await new Promise(resolve => setTimeout(resolve));
      const canvas = createFrameCanvas(width, height);
      const context = canvas.getContext('2d');
      context.drawImage(frame, 0, 0);
      const rgba = context.getImageData(0, 0, width, height).data;
      const opaque = new Uint8Array(rgba.length);
      let used = 0;
      for (let i = 0; i < rgba.length; i += 4) {
        if (rgba[i + 3] < 128) continue;
        opaque.set([rgba[i], rgba[i + 1], rgba[i + 2], 255], used);
        used += 4;
      }
      const transparent = used < rgba.length;
      const palette = used ? quantize(opaque.slice(0, used), 255) : [[0, 0, 0]];
      const index = applyPalette(rgba, palette);
      const transparentIndex = palette.length;
      if (transparent) {
        palette.push([0, 0, 0]);
        for (let i = 0; i < index.length; i++) if (rgba[i * 4 + 3] < 128) index[i] = transparentIndex;
      }
      encoder.writeFrame(index, width, height, { palette, delay, transparent, transparentIndex, dispose: 2 });
    }
    encoder.finish();
    return new Blob([encoder.bytes()], { type: 'image/gif' });
  }

  function getSplitBaseName() {
    const rawName = String(state.splitName || 'split-image').trim();
    return rawName.replace(/\.[a-z0-9]+$/i, '') || 'split-image';
  }

  function getSplitSettings() {
    return {
      cols: Math.min(64, Math.max(1, Number.parseInt(els.splitX.value, 10) || 1)),
      rows: Math.min(64, Math.max(1, Number.parseInt(els.splitY.value, 10) || 1)),
      offsetX: Math.min(5000, Math.max(0, Number.parseInt(String(els.splitOffsetX.value || '0'), 10) || 0)),
      offsetY: Math.min(5000, Math.max(0, Number.parseInt(String(els.splitOffsetY.value || '0'), 10) || 0)),
      padding: Math.min(128, Math.max(0, Number.parseInt(String(els.splitPadding.value || '0'), 10) || 0)),
      edgeOnly: els.edgeOnly.checked === true
    };
  }

  function revokePreviewUrl(stateKey) {
    const currentUrl = String(state[stateKey] || '');
    if (currentUrl) {
      URL.revokeObjectURL(currentUrl);
      state[stateKey] = '';
    }
  }

  function resetGifPreview(imageNode, stateKey) {
    revokePreviewUrl(stateKey);
    imageNode.removeAttribute('src');
  }

  function showGifPreview(imageNode, blob, stateKey) {
    revokePreviewUrl(stateKey);
    state[stateKey] = URL.createObjectURL(blob);
    imageNode.src = state[stateKey];
  }

  const gifJobs = { split: 0, combine: 0 };
  async function previewGif(mode, buildFrames, delayInput, imageNode, stateKey) {
    const job = ++gifJobs[mode];
    const stage = mode === 'split' ? els.splitStage : els.combineStage;
    const frames = buildFrames();
    resetGifPreview(imageNode, stateKey);
    if (!frames.length) return;
    stage.classList.add('is-busy');
    setStatus(mode, 'Making the animation…');
    try {
      const blob = await renderFramesToGifBlob(frames, getFrameDelay(delayInput));
      if (job !== gifJobs[mode]) return;
      showGifPreview(imageNode, blob, stateKey);
      mode === 'split' ? drawSplitPreview() : drawCombinePreview();
    } catch (error) {
      if (job === gifJobs[mode]) setStatus(mode, error.message, 'error');
    } finally {
      if (job === gifJobs[mode]) stage.classList.remove('is-busy');
    }
  }

  async function saveGif(mode, button, buildFrames, delayInput, fileName) {
    const frames = buildFrames();
    if (!frames.length) return;
    button.disabled = true;
    setStatus(mode, 'Making the GIF…');
    try {
      const blob = await renderFramesToGifBlob(frames, getFrameDelay(delayInput));
      downloadBytes(fileName, blob, 'image/gif');
      setStatus(mode, `Downloaded ${fileName}.`, 'success');
    } catch (error) {
      setStatus(mode, error.message, 'error');
    } finally {
      button.disabled = false;
    }
  }

  // Typing quickly must not start one GIF per key.
  const gifTimers = {};
  function refreshGif(mode) {
    if (state.view[mode] !== 'gif') return;
    clearTimeout(gifTimers[mode]);
    gifTimers[mode] = setTimeout(() => { if (state.view[mode] === 'gif') setView(mode, 'gif'); }, 250);
  }

  function splitGeometry() {
    const image = state.splitImage;
    if (!image) return null;
    const { cols, rows, offsetX, offsetY, padding, edgeOnly } = getSplitSettings();
    const gap = edgeOnly ? 0 : padding;
    const width = Math.floor((image.naturalWidth - offsetX - padding * 2 - (cols - 1) * gap) / cols);
    const height = Math.floor((image.naturalHeight - offsetY - padding * 2 - (rows - 1) * gap) / rows);
    if (width < 1 || height < 1) return null;
    return { cols, rows, width, height, x: offsetX + padding, y: offsetY + padding, gap };
  }

  // Canvas pixels per screen pixel, so grid lines stay equally thick at every window size.
  function screenPixel(canvas) {
    const { clientWidth, clientHeight } = canvas;
    return clientWidth ? Math.max(canvas.width / clientWidth, canvas.height / clientHeight) : 1;
  }

  function renderSplitPreview(canvas, previewWidth, previewHeight, strong = false) {
    const source = state.splitImage;
    setCanvasSize(canvas, previewWidth, previewHeight);
    const context = canvas.getContext('2d');
    context.imageSmoothingEnabled = previewWidth < source.naturalWidth;
    context.drawImage(source, 0, 0, previewWidth, previewHeight);
    const geometry = splitGeometry();
    if (!geometry) return;
    const scaleX = previewWidth / source.naturalWidth;
    const scaleY = previewHeight / source.naturalHeight;
    const { rows, cols, width, height, x, y, gap } = geometry;
    const px = strong ? screenPixel(canvas) : 1;
    // On screen a dark line under a light one shows on any picture.
    const lines = strong ? [['rgba(0,0,0,0.75)', 4], ['#fff', 1.25]] : [['rgba(255,255,255,0.55)', 1]];
    for (const [color, size] of lines) {
      context.strokeStyle = color;
      context.lineWidth = size * px;
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          context.strokeRect((x + col * (width + gap)) * scaleX, (y + row * (height + gap)) * scaleY, width * scaleX, height * scaleY);
        }
      }
    }
  }

  function renderTiles() {
    const geometry = splitGeometry();
    if (!geometry) return setCanvasSize(els.tilesCanvas, 1, 1);
    const { cols, rows, width, height, x, y, gap } = geometry;
    const { scale } = getPreviewDimensions(cols * width, rows * height, 1280);
    const space = Math.max(4, Math.round(72 / Math.max(cols, rows)));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    setCanvasSize(els.tilesCanvas, cols * (w + space) - space, rows * (h + space) - space);
    const context = els.tilesCanvas.getContext('2d');
    context.imageSmoothingEnabled = scale < 1;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        context.drawImage(state.splitImage, x + col * (width + gap), y + row * (height + gap), width, height, col * (w + space), row * (h + space), w, h);
      }
    }
  }

  const splitArchives = new Set();

  function drawSplitPreview() {
    const source = state.splitImage;
    const geometry = splitGeometry();
    for (const button of [els.downloadSplitsBtn, els.downloadSplitGifBtn, els.downloadSplitFramesBtn]) {
      button.disabled = !geometry || splitArchives.has(button);
    }
    showPanels();
    if (!source) {
      setStatus('split', 'Open a sheet to start.');
      return;
    }
    const preview = getPreviewDimensions(source.naturalWidth, source.naturalHeight, splitPreviewMaxSize);
    renderSplitPreview(els.splitCanvas, preview.width, preview.height, true);
    renderTiles();
    if (!geometry) {
      setStatus('split', 'The grid does not fit. Use fewer tiles, a smaller gap or a smaller offset.', 'error');
      return;
    }
    const count = geometry.cols * geometry.rows;
    setStatus('split', `${source.naturalWidth} × ${source.naturalHeight} px · ${count} tile${count === 1 ? '' : 's'} of ${geometry.width} × ${geometry.height} px`);
  }

  function buildSplitPreviewCanvas() {
    const source = state.splitImage;
    if (!source) return null;
    const canvas = createFrameCanvas(source.naturalWidth, source.naturalHeight);
    renderSplitPreview(canvas, canvas.width, canvas.height);
    return canvas;
  }

  async function applySplitFile(file) {
    if (!file) return;
    let image;
    try {
      if (!(file.type || '').startsWith('image/')) throw new Error();
      image = await loadImageFromFile(file);
    } catch {
      setStatus('split', `${file.name || 'This file'} could not be read as an image.`, 'error');
      return;
    }
    state.splitImage = image;
    state.splitName = file.name || 'split-image.png';
    const preview = getPreviewDimensions(image.naturalWidth, image.naturalHeight, splitPreviewMaxSize);
    setCanvasSize(els.texturePreview, preview.width, preview.height);
    ctx.texturePreview.imageSmoothingEnabled = preview.scale < 1;
    ctx.texturePreview.drawImage(image, 0, 0, preview.width, preview.height);
    drawSplitPreview();
    refreshGif('split');
  }

  function paintTile(context, source, geometry, row, col) {
    const { width, height, x, y, gap } = geometry;
    context.clearRect(0, 0, width, height);
    context.drawImage(source, x + col * (width + gap), y + row * (height + gap), width, height, 0, 0, width, height);
  }

  // JPEG has no transparency; without this it turns black.
  function fillBehind(canvas) {
    const context = canvas.getContext('2d');
    context.save();
    context.globalCompositeOperation = 'destination-over';
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.restore();
  }

  async function exportSplitArchive(frames = false) {
    const geometry = splitGeometry();
    if (!geometry) return;
    const format = frames ? 'png' : els.splitOutput.value;
    const ext = extensionForFormat(format);
    const mime = mimeTypeForFormat(format);
    const base = getSplitBaseName().replace(/[\\/:]/g, '-');
    const source = state.splitImage;
    const zip = new ZipWriter();
    const canvas = createFrameCanvas(geometry.width, geometry.height);
    const context = canvas.getContext('2d');
    const button = frames ? els.downloadSplitFramesBtn : els.downloadSplitsBtn;
    if (button.disabled) return;
    splitArchives.add(button);
    button.disabled = true;
    try {
      for (let row = 0; row < geometry.rows; row++) {
        for (let col = 0; col < geometry.cols; col++) {
          paintTile(context, source, geometry, row, col);
          if (format === 'jpeg') fillBehind(canvas);
          const blob = await new Promise(resolve => canvas.toBlob(resolve, mime, 0.95));
          if (!blob || blob.type !== mime) throw new Error('This browser could not encode ' + format.toUpperCase() + '.');
          const part = frames ? 'frame-' + String(row * geometry.cols + col + 1).padStart(3, '0') : (row + 1) + '-' + (col + 1);
          zip.add(base + '-' + part + '.' + ext, new Uint8Array(await blob.arrayBuffer()));
        }
      }
      const archive = zip.finish();
      const fileName = base + (frames ? '-frames.zip' : '-tiles.zip');
      downloadBytes(fileName, archive, archive.type);
      setStatus('split', `Downloaded ${fileName}.`, 'success');
    } catch (error) {
      setStatus('split', error.message, 'error');
    } finally {
      splitArchives.delete(button);
      button.disabled = !splitGeometry();
    }
  }

  function buildSplitFrameCanvases() {
    const geometry = splitGeometry();
    if (!geometry) return [];
    const frames = [];
    for (let row = 0; row < geometry.rows; row++) {
      for (let col = 0; col < geometry.cols; col++) {
        const canvas = createFrameCanvas(geometry.width, geometry.height);
        paintTile(canvas.getContext('2d'), state.splitImage, geometry, row, col);
        frames.push(canvas);
      }
    }
    return frames;
  }

  const exportSplitGif = () => saveGif('split', els.downloadSplitGifBtn, buildSplitFrameCanvases, els.splitFrameDelay, `${getSplitBaseName()}-split.gif`);
  const previewSplitGif = () => previewGif('split', buildSplitFrameCanvases, els.splitFrameDelay, els.splitGifPreview, 'splitGifPreviewUrl');

  function iconButton(icon, label, disabled, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'small icon ghost';
    button.title = button.ariaLabel = label;
    button.disabled = disabled;
    button.innerHTML = `<i class="bi bi-${icon}" aria-hidden="true"></i>`;
    button.addEventListener('click', onClick);
    return button;
  }

  function refreshCombine() {
    renderCombineQueue();
    drawCombinePreview();
    refreshGif('combine');
  }

  function moveCombineImage(index, step) {
    const [entry] = state.combineImages.splice(index, 1);
    state.combineImages.splice(index + step, 0, entry);
    refreshCombine();
    els.combineQueueList.children[index + step].querySelector(step < 0 ? 'button' : 'button:nth-of-type(2)').focus();
  }

  function renderCombineQueue() {
    const last = state.combineImages.length - 1;
    els.combineQueueEmpty.hidden = last >= 0;
    els.combineQueueList.hidden = last < 0;
    els.combineQueueList.replaceChildren(...state.combineImages.map((entry, index) => {
      const row = document.createElement('li');
      row.innerHTML = '<img class="tool-checker" alt=""><div><strong></strong><span></span></div>';
      row.querySelector('img').src = entry.url;
      row.querySelector('strong').textContent = entry.name;
      row.querySelector('strong').title = entry.name;
      row.querySelector('span').textContent = `${entry.image.naturalWidth} × ${entry.image.naturalHeight}`;
      row.append(
        iconButton('arrow-up', `Move ${entry.name} up`, index === 0, () => moveCombineImage(index, -1)),
        iconButton('arrow-down', `Move ${entry.name} down`, index === last, () => moveCombineImage(index, 1)),
        iconButton('x-lg', `Remove ${entry.name}`, false, () => {
          URL.revokeObjectURL(entry.url);
          state.combineImages.splice(index, 1);
          refreshCombine();
        }));
      return row;
    }));
  }

  function getCombineSettings() {
    return {
      cols: Math.min(64, Math.max(1, Number.parseInt(els.combineCols.value, 10) || 1)),
      rows: Math.min(64, Math.max(1, Number.parseInt(els.combineRows.value, 10) || 1)),
      padding: Math.min(128, Math.max(0, Number.parseInt(els.combinePadding.value, 10) || 0)),
      cellMode: String(els.combineCellMode.value || 'largest')
    };
  }

  function getCombineCellSize(images, settings) {
    if (!images.length) {
      return { width: 300, height: 300 };
    }
    if (settings.cellMode === 'first') {
      return { width: images[0].image.naturalWidth, height: images[0].image.naturalHeight };
    }
    return images.reduce((acc, entry) => ({
      width: Math.max(acc.width, entry.image.naturalWidth),
      height: Math.max(acc.height, entry.image.naturalHeight)
    }), { width: 1, height: 1 });
  }

  function buildCombineResultCanvas(images) {
    const settings = getCombineSettings();
    const cell = getCombineCellSize(images, settings);
    const outputWidth = settings.cols * cell.width + Math.max(0, settings.cols - 1) * settings.padding;
    const outputHeight = settings.rows * cell.height + Math.max(0, settings.rows - 1) * settings.padding;
    const canvas = createFrameCanvas(outputWidth, outputHeight);
    const context = canvas.getContext('2d');
    images.slice(0, settings.cols * settings.rows).forEach((entry, index) => {
      const col = index % settings.cols;
      const row = Math.floor(index / settings.cols);
      const dx = col * (cell.width + settings.padding);
      const dy = row * (cell.height + settings.padding);
      const scale = Math.min(cell.width / entry.image.naturalWidth, cell.height / entry.image.naturalHeight);
      const drawWidth = Math.max(1, Math.round(entry.image.naturalWidth * scale));
      const drawHeight = Math.max(1, Math.round(entry.image.naturalHeight * scale));
      const drawX = dx + Math.round((cell.width - drawWidth) / 2);
      const drawY = dy + Math.round((cell.height - drawHeight) / 2);
      context.drawImage(entry.image, drawX, drawY, drawWidth, drawHeight);
    });
    return canvas;
  }

  function drawCombineInputStrip(images) {
    if (!images.length) {
      setCanvasSize(els.inputCanvas, 300, 300);
      clearCanvas(ctx.input, els.inputCanvas);
      return;
    }
    const maxHeight = Math.max(...images.map(entry => entry.image.naturalHeight));
    const totalWidth = images.reduce((sum, entry) => sum + entry.image.naturalWidth, 0);
    const preview = getPreviewDimensions(totalWidth, maxHeight, splitPreviewMaxSize);
    setCanvasSize(els.inputCanvas, preview.width, preview.height);
    ctx.input.imageSmoothingEnabled = preview.scale < 1;
    let cursorX = 0;
    images.forEach(entry => {
      const drawWidth = Math.max(1, Math.round(entry.image.naturalWidth * preview.scale));
      const drawHeight = Math.max(1, Math.round(entry.image.naturalHeight * preview.scale));
      const drawY = Math.round((preview.height - drawHeight) / 2);
      ctx.input.drawImage(entry.image, cursorX, drawY, drawWidth, drawHeight);
      cursorX += drawWidth;
    });
  }

  function drawCombinePreview() {
    const images = state.combineImages.slice();
    drawCombineInputStrip(images);
    showPanels();
    for (const button of [els.downloadCombinedBtn, els.downloadCombineGifBtn, els.downloadCombineFramesBtn, els.clearCombineBtn]) {
      button.disabled = !images.length;
    }
    if (!images.length) {
      setView('combine', 'sheet');
      setCanvasSize(els.combinedCanvas, 300, 300);
      clearCanvas(ctx.combined, els.combinedCanvas);
      setStatus('combine', 'Add images to start.');
      return;
    }

    const settings = getCombineSettings();
    const cell = getCombineCellSize(images, settings);
    const outputWidth = settings.cols * cell.width + Math.max(0, settings.cols - 1) * settings.padding;
    const outputHeight = settings.rows * cell.height + Math.max(0, settings.rows - 1) * settings.padding;
    const preview = getPreviewDimensions(outputWidth, outputHeight, splitPreviewMaxSize);
    setCanvasSize(els.combinedCanvas, preview.width, preview.height);
    ctx.combined.imageSmoothingEnabled = preview.scale < 1;

    images.slice(0, settings.cols * settings.rows).forEach((entry, index) => {
      const col = index % settings.cols;
      const row = Math.floor(index / settings.cols);
      const dx = (col * (cell.width + settings.padding)) * preview.scale;
      const dy = (row * (cell.height + settings.padding)) * preview.scale;
      const scale = Math.min(cell.width / entry.image.naturalWidth, cell.height / entry.image.naturalHeight);
      const drawWidth = Math.max(1, Math.round(entry.image.naturalWidth * scale * preview.scale));
      const drawHeight = Math.max(1, Math.round(entry.image.naturalHeight * scale * preview.scale));
      const drawX = dx + Math.round(((cell.width * preview.scale) - drawWidth) / 2);
      const drawY = dy + Math.round(((cell.height * preview.scale) - drawHeight) / 2);
      ctx.combined.drawImage(entry.image, drawX, drawY, drawWidth, drawHeight);
    });
    const px = screenPixel(els.combinedCanvas);
    for (const [color, size] of [['rgba(0,0,0,0.5)', 3], ['rgba(255,255,255,0.8)', 1.25]]) {
      ctx.combined.strokeStyle = color;
      ctx.combined.lineWidth = size * px;
      for (let index = 0; index < settings.cols * settings.rows; index++) {
        const x = (index % settings.cols) * (cell.width + settings.padding) * preview.scale;
        const y = Math.floor(index / settings.cols) * (cell.height + settings.padding) * preview.scale;
        ctx.combined.strokeRect(x, y, cell.width * preview.scale, cell.height * preview.scale);
      }
    }

    const places = settings.cols * settings.rows;
    [...els.combineQueueList.children].forEach((row, index) => row.classList.toggle('is-left-out', index >= places));
    if (images.length > places) setStatus('combine', `${images.length - places} of ${images.length} images do not fit. Add columns or rows.`, 'error');
    else setStatus('combine', `${outputWidth} × ${outputHeight} px · ${images.length} of ${places} cells filled`);
  }

  function buildCombineFrameCanvases() {
    const images = state.combineImages.slice();
    if (!images.length) {
      return [];
    }
    const settings = getCombineSettings();
    const cell = getCombineCellSize(images, settings);
    return images.map(entry => {
      const frameCanvas = createFrameCanvas(cell.width, cell.height);
      const frameCtx = frameCanvas.getContext('2d');
      frameCtx.clearRect(0, 0, cell.width, cell.height);
      const scale = Math.min(cell.width / entry.image.naturalWidth, cell.height / entry.image.naturalHeight);
      const drawWidth = Math.max(1, Math.round(entry.image.naturalWidth * scale));
      const drawHeight = Math.max(1, Math.round(entry.image.naturalHeight * scale));
      const drawX = Math.round((cell.width - drawWidth) / 2);
      const drawY = Math.round((cell.height - drawHeight) / 2);
      frameCtx.drawImage(entry.image, drawX, drawY, drawWidth, drawHeight);
      return frameCanvas;
    });
  }

  const exportCombineGif = () => saveGif('combine', els.downloadCombineGifBtn, buildCombineFrameCanvases, els.combineFrameDelay, 'combined-queue.gif');
  const previewCombineGif = () => previewGif('combine', buildCombineFrameCanvases, els.combineFrameDelay, els.combineGifPreview, 'combineGifPreviewUrl');

  async function exportCombineFrames() {
    els.downloadCombineFramesBtn.disabled = true;
    try {
      const zip = new ZipWriter();
      for (const [index, canvas] of buildCombineFrameCanvases().entries()) {
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
        if (!blob) throw new Error('The frames are too big to save.');
        zip.add(`combine-frame-${String(index + 1).padStart(3, '0')}.png`, new Uint8Array(await blob.arrayBuffer()));
      }
      downloadBytes('combine-frames.zip', zip.finish(), 'application/zip');
      setStatus('combine', 'Downloaded combine-frames.zip.', 'success');
    } catch (error) {
      setStatus('combine', error.message, 'error');
    } finally {
      els.downloadCombineFramesBtn.disabled = !state.combineImages.length;
    }
  }

  async function addCombineFiles(fileList) {
    const failed = [];
    for (const file of Array.from(fileList || [])) {
      try {
        if (!(file.type || '').startsWith('image/')) throw new Error();
        const image = await loadImageFromFile(file);
        state.combineImages.push({ name: file.name || 'combine-image.png', image, url: URL.createObjectURL(file) });
      } catch {
        failed.push(file.name || 'one file');
      }
    }
    refreshCombine();
    if (failed.length) setStatus('combine', `Not readable as an image: ${failed.join(', ')}.`, 'error');
  }

  async function fetchDashboardAssetBlob(payload) {
    const dataUrl = String(payload?.dataUrl || '').trim();
    if (/^data:image\//i.test(dataUrl)) {
      const response = await fetch(dataUrl);
      if (!response.ok) {
        throw new Error('Failed to decode dashboard image payload.');
      }
      return await response.blob();
    }
    const imageUrl = String(payload?.imageUrl || payload?.previewImageUrl || payload?.url || '').trim();
    if (!imageUrl) {
      throw new Error('No dashboard image payload was provided.');
    }
    const response = await fetch(imageUrl, { cache: 'no-store' });
    if (!response.ok) {
      throw new Error(`Failed to load dashboard image (${response.status}).`);
    }
    return await response.blob();
  }
  async function loadDashboardImagePayload(payload) {
    const blob = await fetchDashboardAssetBlob(payload);
    const fileName = String(payload?.imageFileName || payload?.fileName || payload?.previewFileName || 'dashboard-image.png').trim() || 'dashboard-image.png';
    const file = new File([blob], fileName, { type: blob.type || 'image/png' });
    if (state.mode === 'combine') {
      await addCombineFiles([file]);
      return;
    }
    await applySplitFile(file);
  }
  window.__imageSplitAndCombineLoadAssetPayload = loadDashboardImagePayload;

  function clearCombineImages() {
    resetGifPreview(els.combineGifPreview, 'combineGifPreviewUrl');
    state.combineImages.forEach(entry => URL.revokeObjectURL(entry.url));
    state.combineImages = [];
    refreshCombine();
  }

  async function downloadCombinedImage() {
    const format = String(els.combineOutput.value || 'png');
    const mime = mimeTypeForFormat(format);
    const fileName = `combined-atlas.${extensionForFormat(format)}`;
    const canvas = buildCombineResultCanvas(state.combineImages.slice());
    if (format === 'jpeg') fillBehind(canvas);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, mime, 0.95));
    if (!blob || blob.type !== mime) {
      setStatus('combine', `A sheet of ${canvas.width} × ${canvas.height} px cannot be saved as ${format.toUpperCase()}. Use fewer cells or another file type.`, 'error');
      return;
    }
    downloadBytes(fileName, blob, mime);
    setStatus('combine', `Downloaded ${fileName}.`, 'success');
  }

  const openFiles = files => state.mode === 'combine' ? addCombineFiles(files) : applySplitFile(files[0]);

  async function handlePaste(event) {
    const items = Array.from(event.clipboardData?.items || []);
    const imageFiles = items.filter(item => item.kind === 'file').map(item => item.getAsFile()).filter(Boolean);
    if (!imageFiles.length) {
      return;
    }
    event.preventDefault();
    await openFiles(imageFiles);
  }

  function bindSplitControls() {
    els.splitUpload.addEventListener('change', async event => {
      const file = event.target.files?.[0];
      event.target.value = '';
      await applySplitFile(file);
    });
    els.downloadSplitsBtn.addEventListener('click', () => {
      void exportSplitArchive();
    });
    els.downloadSplitGifBtn.addEventListener('click', () => {
      void exportSplitGif();
    });
    els.downloadSplitFramesBtn.addEventListener('click', () => {
      void exportSplitArchive(true);
    });
    [els.splitX, els.splitY, els.splitOffsetX, els.splitOffsetY, els.splitPadding, els.edgeOnly].forEach(node => {
      const handlePreviewRefresh = () => {
        drawSplitPreview();
        refreshGif('split');
      };
      node.addEventListener('input', handlePreviewRefresh);
      node.addEventListener('change', handlePreviewRefresh);
    });
  }

  function bindCombineControls() {
    els.combineUpload.addEventListener('change', async event => {
      const files = [...event.target.files];
      event.target.value = '';
      await addCombineFiles(files);
    });
    els.downloadCombinedBtn.addEventListener('click', downloadCombinedImage);
    els.downloadCombineGifBtn.addEventListener('click', () => {
      void exportCombineGif();
    });
    els.downloadCombineFramesBtn.addEventListener('click', () => {
      void exportCombineFrames();
    });
    els.clearCombineBtn.addEventListener('click', clearCombineImages);
    [els.combineCols, els.combineRows, els.combinePadding, els.combineCellMode].forEach(node => {
      const handlePreviewRefresh = () => {
        drawCombinePreview();
        refreshGif('combine');
      };
      node.addEventListener('input', handlePreviewRefresh);
      node.addEventListener('change', handlePreviewRefresh);
    });
  }

  function bindTabs() {
    els.splitTab.addEventListener('click', () => setMode('split'));
    els.combineTab.addEventListener('click', () => setMode('combine'));
    document.querySelectorAll('[data-view]').forEach(button => {
      button.addEventListener('click', () => setView(button.closest('[data-mode-panel]').dataset.modePanel, button.dataset.view));
    });
    els.splitFrameDelay.addEventListener('input', () => refreshGif('split'));
    els.combineFrameDelay.addEventListener('input', () => refreshGif('combine'));
  }

  function bindDrop() {
    document.addEventListener('dragover', event => {
      event.preventDefault();
      document.body.classList.add('dragging');
    });
    document.addEventListener('dragleave', event => {
      if (!event.relatedTarget) document.body.classList.remove('dragging');
    });
    document.addEventListener('drop', event => {
      event.preventDefault();
      document.body.classList.remove('dragging');
      if (event.dataTransfer.files.length) void openFiles([...event.dataTransfer.files]);
    });
  }

  function postDashboardMessage(type, payload, requestId) {
    if (!window.parent || window.parent === window) {
      return;
    }
    window.parent.postMessage({
      source: 'urage-tool',
      type,
      requestId: requestId || '',
      payload: payload || {}
    }, '*');
  }

  function getProcessedCanvasForCurrentMode() {
    if (state.mode === 'combine') {
      return state.combineImages.length > 0 ? buildCombineResultCanvas(state.combineImages.slice()) : null;
    }
    return state.splitImage ? buildSplitPreviewCanvas() : null;
  }

  function getProcessedFileNameForCurrentMode() {
    if (state.mode === 'combine') {
      return 'combined-atlas.png';
    }
    return `${getSplitBaseName()}-split-preview.png`;
  }

  function exportProcessedImageToDashboard(requestId) {
    const canvas = getProcessedCanvasForCurrentMode();
    if (!canvas || canvas.width <= 0 || canvas.height <= 0) {
      postDashboardMessage('tool:error', {
        error: 'This tool has no processed image ready yet.'
      }, requestId);
      return;
    }
    postDashboardMessage('tool:export-image', {
      kind: 'image',
      dataUrl: canvas.toDataURL('image/png'),
      fileName: getProcessedFileNameForCurrentMode(),
      width: canvas.width,
      height: canvas.height,
      sourceToolMode: state.mode
    }, requestId);
  }

  function describeCurrentAssets() {
    if (state.mode === 'split') {
      const { cols } = getSplitSettings();
      const frames = buildSplitFrameCanvases();
      const baseName = getSplitBaseName();
      return frames.map((canvas, index) => {
        const row = Math.floor(index / cols) + 1;
        const col = index % cols + 1;
        const fileName = `${baseName}-split-${row}-${col}.png`;
        const dataUrl = canvas.toDataURL('image/png');
        return {
          kind: 'image',
          title: `Split ${index + 1} of ${frames.length}`,
          fileName,
          mimeType: 'image/png',
          dataUrl,
          width: canvas.width,
          height: canvas.height,
          previewKind: 'image',
          previewUrl: dataUrl,
          sourceDetail: `Split output ${index + 1} of ${frames.length} (row ${row}, column ${col}).`,
          metadata: {
            sourceTool: 'image-split-and-combine',
            mode: 'split',
            splitIndex: index + 1,
            splitRow: row,
            splitColumn: col
          }
        };
      });
    }
    const canvas = getProcessedCanvasForCurrentMode();
    if (!canvas || canvas.width <= 0 || canvas.height <= 0) {
      return [];
    }
    const fileName = getProcessedFileNameForCurrentMode();
    const dataUrl = canvas.toDataURL('image/png');
    return [{
      kind: 'image',
      title: 'Combined Atlas',
      fileName,
      mimeType: 'image/png',
      dataUrl,
      width: canvas.width,
      height: canvas.height,
      previewKind: 'image',
      previewUrl: dataUrl,
      sourceDetail: 'Combined atlas from Image Split + Combine.',
      metadata: {
        sourceTool: 'image-split-and-combine',
        mode: state.mode
      }
    }];
  }

  function bindDashboardToolMessages() {
    window.addEventListener('message', event => {
      const message = event?.data || null;
      if (!message || message.source !== 'urage-dashboard') {
        return;
      }
      if (message.type === 'tool:load-asset') {
        void loadDashboardImagePayload(message.payload).catch(error => {
          const detail = error instanceof Error ? error.message : 'Failed to load dashboard image.';
          setStatus(state.mode, detail, 'error');
        });
        return;
      }
      if (message.type === 'tool:request-export-image') {
        exportProcessedImageToDashboard(String(message.requestId || '').trim());
      }
    });
  }

  window.__urageToolDescribeCurrentAssets = describeCurrentAssets;
  window.__urageToolDescribeCurrentAsset = () => describeCurrentAssets()[0] || null;

  function init() {
    bindTabs();
    bindSplitControls();
    bindCombineControls();
    bindDrop();
    bindDashboardToolMessages();
    document.addEventListener('paste', event => {
      void handlePaste(event);
    });
    setMode('split');
    new ResizeObserver(drawSplitPreview).observe(els.splitCanvas);
    new ResizeObserver(drawCombinePreview).observe(els.combinedCanvas);
    drawSplitPreview();
    drawCombinePreview();
  }

  init();
})();
