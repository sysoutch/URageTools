const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
const placeholder = document.getElementById('placeholder');
const fileInput = document.getElementById('fileInput');
const statusEl = document.getElementById('status');
const filenameEl = document.getElementById('filename');
const canvasWrap = document.getElementById('canvasWrap');
const downloadBtn = document.getElementById('downloadBtn');

function applyDashboardTheme(themeName) {
  window.applyDashboardThemeVars?.(String(themeName || 'fire').trim() || 'fire');
}

const controls = {
  levels: document.getElementById('levels'),
  outline: document.getElementById('outline'),
  inkWidth: document.getElementById('inkWidth'),
  smoothing: document.getElementById('smoothing'),
  sat: document.getElementById('sat'),
  contrast: document.getElementById('contrast'),
  shadowShape: document.getElementById('shadowShape'),
  edgeDetail: document.getElementById('edgeDetail'),
  rim: document.getElementById('rim'),
  paper: document.getElementById('paper'),
  toneMode: document.getElementById('toneMode'),
  inkColor: document.getElementById('inkColor'),
  rimColor: document.getElementById('rimColor'),
  split: document.getElementById('split'),
  dither: document.getElementById('dither'),
  halftone: document.getElementById('halftone'),
  transparentBg: document.getElementById('transparentBg'),
};

const valueEls = {
  levels: document.getElementById('levelsVal'),
  outline: document.getElementById('outlineVal'),
  inkWidth: document.getElementById('inkWidthVal'),
  smoothing: document.getElementById('smoothingVal'),
  sat: document.getElementById('satVal'),
  contrast: document.getElementById('contrastVal'),
  shadowShape: document.getElementById('shadowShapeVal'),
  edgeDetail: document.getElementById('edgeDetailVal'),
  rim: document.getElementById('rimVal'),
  paper: document.getElementById('paperVal'),
};

let originalCanvas = document.createElement('canvas');
let originalCtx = originalCanvas.getContext('2d', { willReadFrequently: true });
let hasImage = false;
let renderQueued = false;

const presets = {
  softAnime: { levels: 10, outline: 54, inkWidth: 1, smoothing: 3, sat: 161, contrast: 112, shadowShape: 30, edgeDetail: 55, rim: 18, paper: 8, toneMode: 'warm', dither: true, halftone: false, inkColor: '#1f2937', rimColor: '#9be7ff' },
  comicInk: { levels: 5, outline: 78, inkWidth: 3, smoothing: 1, sat: 132, contrast: 150, shadowShape: 64, edgeDetail: 78, rim: 8, paper: 14, toneMode: 'cool', dither: false, halftone: true, inkColor: '#06070a', rimColor: '#ffffff' },
  flatCel: { levels: 3, outline: 42, inkWidth: 2, smoothing: 5, sat: 118, contrast: 125, shadowShape: 88, edgeDetail: 36, rim: 10, paper: 0, toneMode: 'color', dither: false, halftone: false, inkColor: '#111827', rimColor: '#d8f3ff' },
  mangaMono: { levels: 4, outline: 86, inkWidth: 4, smoothing: 0, sat: 0, contrast: 174, shadowShape: 72, edgeDetail: 84, rim: 0, paper: 28, toneMode: 'mono', dither: false, halftone: true, inkColor: '#000000', rimColor: '#ffffff' },
};

function updateLabels() {
  valueEls.levels.textContent = controls.levels.value;
  valueEls.outline.textContent = controls.outline.value + '%';
  valueEls.inkWidth.textContent = controls.inkWidth.value + ' px';
  valueEls.smoothing.textContent = controls.smoothing.value;
  valueEls.sat.textContent = controls.sat.value + '%';
  valueEls.contrast.textContent = (controls.contrast.value > 100 ? '+' : '') + (controls.contrast.value - 100) + '%';
  valueEls.shadowShape.textContent = controls.shadowShape.value + '%';
  valueEls.edgeDetail.textContent = controls.edgeDetail.value + '%';
  valueEls.rim.textContent = controls.rim.value + '%';
  valueEls.paper.textContent = controls.paper.value + '%';
  document.querySelectorAll('[data-preset]').forEach(button => {
    const active = Object.entries(presets[button.dataset.preset]).every(([key, value]) => typeof value === 'boolean' ? controls[key].checked === value : controls[key].value === String(value));
    button.setAttribute('aria-pressed', String(active));
  });
}

function clamp(v, min = 0, max = 255) { return Math.max(min, Math.min(max, v)); }
function luminance(r, g, b) { return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
function hexToRgb(hex) {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
function adjustSaturation(r, g, b, sat) {
  const gray = luminance(r, g, b);
  return [gray + (r - gray) * sat, gray + (g - gray) * sat, gray + (b - gray) * sat];
}
function adjustContrast(v, c) { return (v - 128) * c + 128; }
function bayerDither(x, y) {
  const matrix = [[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]];
  return (matrix[y & 3][x & 3] / 16 - 0.5) * 18;
}
function hashNoise(x, y) {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return (n - Math.floor(n)) - 0.5;
}
function lerp(a, b, t) { return a + (b - a) * t; }

function queueRender() {
  updateLabels();
  if (!hasImage || renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    if (!renderQueued) return;
    renderQueued = false;
    renderToon();
  });
}

// Box blur in two passes, then mixed with the source.
function getSmoothedSource(src, w, h, radius) {
  if (radius <= 0) return src.data;
  const data = src.data;
  const step = Math.min(5, radius);
  const count = (step * 2 + 1) ** 2;
  const mix = radius / 8;
  const rows = new Uint32Array(data.length);
  const temp = new Uint8ClampedArray(data.length);
  for (let c = 0; c < 4; c++) {
    for (let y = 0; y < h; y++) {
      const at = x => data[(y * w + clamp(x, 0, w - 1)) * 4 + c];
      let sum = 0;
      for (let x = -step; x <= step; x++) sum += at(x);
      for (let x = 0; x < w; x++) {
        rows[(y * w + x) * 4 + c] = sum;
        sum += at(x + step + 1) - at(x - step);
      }
    }
    for (let x = 0; x < w; x++) {
      const at = y => rows[(clamp(y, 0, h - 1) * w + x) * 4 + c];
      let sum = 0;
      for (let y = -step; y <= step; y++) sum += at(y);
      for (let y = 0; y < h; y++) {
        const idx = (y * w + x) * 4 + c;
        temp[idx] = c === 3 ? sum / count : lerp(data[idx], sum / count, mix);
        sum += at(y + step + 1) - at(y - step);
      }
    }
  }
  return temp;
}

// The strongest edge within the ink width of every pixel.
function getEdges(lum, w, h, width) {
  const edges = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      edges[y * w + x] = Math.abs(lum[y * w + Math.min(w - 1, x + 1)] - lum[y * w + Math.max(0, x - 1)])
        + Math.abs(lum[Math.min(h - 1, y + 1) * w + x] - lum[Math.max(0, y - 1) * w + x]);
    }
  }
  const rows = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let max = 0;
      for (let nx = Math.max(0, x - width); nx <= Math.min(w - 1, x + width); nx++) max = Math.max(max, edges[y * w + nx]);
      rows[y * w + x] = max;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let max = 0;
      for (let ny = Math.max(0, y - width); ny <= Math.min(h - 1, y + width); ny++) max = Math.max(max, rows[ny * w + x]);
      edges[y * w + x] = max;
    }
  }
  return edges;
}

function renderToon(split = controls.split.checked) {
  const w = originalCanvas.width;
  const h = originalCanvas.height;
  if (!w || !h) return;

  const levels = Number(controls.levels.value);
  const outlinePower = Number(controls.outline.value) / 100;
  const inkWidth = Number(controls.inkWidth.value);
  const smoothing = Number(controls.smoothing.value);
  const sat = Number(controls.sat.value) / 100;
  const contrast = Number(controls.contrast.value) / 100;
  const shadowShape = Number(controls.shadowShape.value) / 100;
  const edgeDetail = Number(controls.edgeDetail.value) / 100;
  const rim = Number(controls.rim.value) / 100;
  const paper = Number(controls.paper.value) / 100;
  const useDither = controls.dither.checked;
  const halftone = controls.halftone.checked;
  const transparentBg = controls.transparentBg.checked;
  const toneMode = controls.toneMode.value;
  const inkRgb = hexToRgb(controls.inkColor.value);
  const rimRgb = hexToRgb(controls.rimColor.value);

  canvas.width = w;
  canvas.height = h;
  const src = originalCtx.getImageData(0, 0, w, h);
  const source = getSmoothedSource(src, w, h, smoothing);
  const out = ctx.createImageData(w, h);
  const s = src.data;
  const d = out.data;
  const lum = new Float32Array(w * h);

  for (let i = 0, p = 0; i < source.length; i += 4, p++) lum[p] = luminance(source[i], source[i + 1], source[i + 2]);

  const threshold = 30 - edgeDetail * 24;
  const edgeMap = getEdges(lum, w, h, inkWidth).map(edge => clamp((edge - threshold) / 92, 0, 1));

  const bandScale = 255 / Math.max(1, levels - 1);
  const gamma = lerp(1.35, 0.62, shadowShape);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const p = y * w + x;
      let r = source[idx], g = source[idx + 1], b = source[idx + 2], a = source[idx + 3];

      if (transparentBg && a < 245) { d.set(s.subarray(idx, idx + 4), idx); continue; }

      let [sr, sg, sb] = adjustSaturation(r, g, b, sat);
      sr = adjustContrast(sr, contrast);
      sg = adjustContrast(sg, contrast);
      sb = adjustContrast(sb, contrast);

      const l = clamp(luminance(sr, sg, sb)) / 255;
      const shaped = Math.pow(l, gamma);
      const shade = lerp(0.72, 1.18, Math.round(shaped * (levels - 1)) / (levels - 1));

      const noise = useDither ? bayerDither(x, y) : 0;
      sr = Math.round(clamp(sr * shade + noise) / bandScale) * bandScale;
      sg = Math.round(clamp(sg * shade + noise) / bandScale) * bandScale;
      sb = Math.round(clamp(sb * shade + noise) / bandScale) * bandScale;

      if (toneMode === 'warm') { sr *= 1.06; sg *= 1.01; sb *= 0.95; }
      if (toneMode === 'cool') { sr *= 0.94; sg *= 1.02; sb *= 1.08; }
      if (toneMode === 'mono') {
        const m = luminance(sr, sg, sb);
        sr = sg = sb = m;
      }

      const ink = edgeMap[p] * outlinePower;
      let tr = lerp(sr, inkRgb[0], ink);
      let tg = lerp(sg, inkRgb[1], ink);
      let tb = lerp(sb, inkRgb[2], ink);

      const rimMask = clamp(edgeMap[p] * rim, 0, 1);
      tr = lerp(tr, rimRgb[0], rimMask);
      tg = lerp(tg, rimRgb[1], rimMask);
      tb = lerp(tb, rimRgb[2], rimMask);

      if (halftone) {
        const dot = ((x % 8) - 4) ** 2 + ((y % 8) - 4) ** 2;
        const dotStrength = dot < 7 ? 0.12 + shadowShape * 0.18 : 0;
        tr = lerp(tr, inkRgb[0], dotStrength * (1 - l));
        tg = lerp(tg, inkRgb[1], dotStrength * (1 - l));
        tb = lerp(tb, inkRgb[2], dotStrength * (1 - l));
      }

      if (paper > 0) {
        const grain = hashNoise(x, y) * 38 * paper;
        tr += grain; tg += grain; tb += grain;
      }

      if (split && x < w / 2) { tr = s[idx]; tg = s[idx + 1]; tb = s[idx + 2]; }

      d[idx] = clamp(tr);
      d[idx + 1] = clamp(tg);
      d[idx + 2] = clamp(tb);
      d[idx + 3] = a;
    }
  }

  ctx.putImageData(out, 0, 0);
  if (split) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,.92)';
    ctx.lineWidth = Math.max(2, w * 0.004);
    ctx.beginPath();
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2, h);
    ctx.stroke();
    ctx.restore();
  }
  setStatus(`${w} × ${h} px`);
}

function setStatus(text, tone = '') {
  statusEl.textContent = text;
  statusEl.dataset.tone = tone;
}

function showImage(name) {
  hasImage = true;
  placeholder.hidden = true;
  canvas.hidden = false;
  canvas.style.setProperty('--aspect', originalCanvas.width / originalCanvas.height);
  downloadBtn.disabled = false;
  filenameEl.textContent = filenameEl.title = name;
  setStatus('Working…');
  queueRender();
}

function fitImageToCanvas(img, name = 'Uploaded image') {
  const maxSide = 2200;
  let w = img.naturalWidth || img.width;
  let h = img.naturalHeight || img.height;
  const scale = Math.min(1, maxSide / Math.max(w, h));
  w = Math.round(w * scale);
  h = Math.round(h * scale);
  originalCanvas.width = w;
  originalCanvas.height = h;
  originalCtx.clearRect(0, 0, w, h);
  originalCtx.drawImage(img, 0, 0, w, h);
  showImage(name);
}

function loadFile(file) {
  if (!file) return;
  if (!file.type.startsWith('image/')) return setStatus(`${file.name} is not an image.`, 'error');
  const img = new Image();
  img.onload = () => {
    fitImageToCanvas(img, file.name);
    URL.revokeObjectURL(img.src);
  };
  img.onerror = () => {
    URL.revokeObjectURL(img.src);
    setStatus(`Could not open ${file.name}. Try a PNG, JPEG or WebP.`, 'error');
  };
  img.src = URL.createObjectURL(file);
}

function loadImageSource(source, name = 'Dashboard image') {
  return new Promise((resolve, reject) => {
    const normalizedSource = String(source || '').trim();
    if (!normalizedSource) {
      reject(new Error('No image source was provided.'));
      return;
    }
    const img = new Image();
    img.onload = () => {
      fitImageToCanvas(img, name);
      resolve();
    };
    img.onerror = () => reject(new Error('Failed to load image.'));
    img.src = normalizedSource;
  });
}

function loadSample() {
  const w = 1400, h = 900;
  originalCanvas.width = w;
  originalCanvas.height = h;
  const g = originalCtx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#f97316');
  g.addColorStop(.35, '#a855f7');
  g.addColorStop(.72, '#06b6d4');
  g.addColorStop(1, '#22c55e');
  originalCtx.fillStyle = g;
  originalCtx.fillRect(0, 0, w, h);
  originalCtx.globalAlpha = .92;
  for (let i = 0; i < 18; i++) {
    originalCtx.beginPath();
    originalCtx.fillStyle = `hsl(${i * 22}, 88%, ${42 + (i % 5) * 8}%)`;
    originalCtx.arc(120 + i * 72, 180 + Math.sin(i) * 120, 90 + (i % 4) * 28, 0, Math.PI * 2);
    originalCtx.fill();
  }
  originalCtx.globalAlpha = 1;
  originalCtx.fillStyle = 'rgba(255,255,255,.86)';
  originalCtx.font = '900 120px system-ui';
  originalCtx.fillText('TOON', 90, 720);
  originalCtx.font = '700 48px system-ui';
  originalCtx.fillText('shader bands + outlines', 100, 790);
  showImage('Sample picture');
}

fileInput.addEventListener('change', e => {
  loadFile(e.target.files[0]);
  e.target.value = '';
});
canvasWrap.addEventListener('dragover', e => {
  e.preventDefault();
  canvasWrap.classList.add('dragging');
});
canvasWrap.addEventListener('dragleave', () => canvasWrap.classList.remove('dragging'));
canvasWrap.addEventListener('drop', e => {
  e.preventDefault();
  canvasWrap.classList.remove('dragging');
  loadFile(e.dataTransfer.files[0]);
});
window.addEventListener('paste', e => {
  const item = [...(e.clipboardData?.items || [])].find(entry => entry.type.startsWith('image/'));
  if (item) loadFile(item.getAsFile());
});
Object.values(controls).forEach(control => control.addEventListener('input', queueRender));

function applyPreset(preset) {
  Object.entries(preset).forEach(([key, value]) => {
    if (typeof value === 'boolean') controls[key].checked = value;
    else controls[key].value = value;
  });
  queueRender();
}

document.querySelectorAll('[data-preset]').forEach(button => {
  button.addEventListener('click', () => applyPreset(presets[button.dataset.preset]));
});
document.getElementById('resetBtn').addEventListener('click', () => {
  controls.split.checked = false;
  controls.transparentBg.checked = false;
  applyPreset(presets.softAnime);
});

// The whole picture as a PNG, also while the split view is on.
function exportPng() {
  renderQueued = false;
  renderToon(false);
  const dataUrl = canvas.toDataURL('image/png');
  if (controls.split.checked) renderToon();
  return dataUrl;
}

downloadBtn.addEventListener('click', () => {
  const link = document.createElement('a');
  link.download = 'toon-shaded-image.png';
  link.href = exportPng();
  link.click();
});

document.getElementById('sampleBtn').addEventListener('click', loadSample);
updateLabels();
applyDashboardTheme(document.body.getAttribute('data-dashboard-theme') || 'fire');
function describeCurrentAsset() {
  if (!hasImage || !canvas.width || !canvas.height) throw new Error('Load an image first.');
  const dataUrl = exportPng();
  return {
    kind: 'image',
    title: 'Toon Shaded Image',
    fileName: 'toon-shaded-image.png',
    mimeType: 'image/png',
    dataUrl,
    width: canvas.width,
    height: canvas.height,
    previewKind: 'image',
    previewUrl: dataUrl,
    sourceDetail: 'Processed toon-shaded image.',
    metadata: { sourceTool: 'toon-image-shader' }
  };
}
if (window.registerDashboardToolBridge) {
  window.registerDashboardToolBridge({
    onTheme: applyDashboardTheme,
    onLoadAsset: payload => loadImageSource(payload && (payload.dataUrl || payload.imageUrl || payload.previewImageUrl || payload.url), payload && (payload.fileName || payload.imageFileName || 'Dashboard image')),
    onExportImage: describeCurrentAsset,
    onDescribeCurrentAsset: describeCurrentAsset
  });
}
