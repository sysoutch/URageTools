const $ = id => document.getElementById(id);
const canvas = $('canvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
const canvasWrap = $('canvasWrap');
const slider = $('decimateSlider');
const presetSelect = $('presetSelect');
const paletteGrid = $('paletteGrid');
const maxSwatches = 256;

let originalBuffer = null;
let selectedRGB = null;

const presets = {
    dmg_classic: [[15, 56, 15], [48, 98, 48], [139, 172, 15], [155, 188, 15]],
    pocket_silver: [[0, 0, 0], [82, 82, 82], [173, 173, 173], [255, 255, 255]],
    light_teal: [[0, 50, 50], [10, 95, 95], [30, 165, 165], [80, 230, 230]],
    pico8: [[0, 0, 0], [29, 43, 83], [126, 37, 83], [0, 135, 81], [171, 82, 54], [95, 87, 79], [194, 195, 199], [255, 241, 232], [255, 0, 77], [255, 163, 0], [255, 236, 39], [0, 228, 54], [41, 173, 255], [131, 118, 156], [255, 119, 168], [255, 204, 170]]
};

const toKey = (r, g, b) => (r << 16) | (g << 8) | b;
const toRgb = key => [key >> 16, (key >> 8) & 255, key & 255];
const toHex = rgb => '#' + rgb.map(value => value.toString(16).padStart(2, '0')).join('').toUpperCase();

function setStatus(text, tone = '') {
    $('status').textContent = text;
    $('status').dataset.tone = tone;
}

function applyDashboardTheme(nextTheme) {
    window.applyDashboardThemeVars?.(nextTheme || document.body.getAttribute('data-dashboard-theme') || 'fire');
}

/* ---------- Open ---------- */

function loadImageSource(source) {
    return new Promise((resolve, reject) => {
        const normalizedSource = String(source || '').trim();
        if (!normalizedSource) {
            reject(new Error('No image source was provided.'));
            return;
        }
        const img = new Image();
        img.onload = () => {
            canvas.width = img.width;
            canvas.height = img.height;
            canvas.style.setProperty('--aspect', img.width / img.height);
            canvas.classList.toggle('pixels', Math.max(img.width, img.height) <= 512);
            ctx.drawImage(img, 0, 0);
            originalBuffer = ctx.getImageData(0, 0, canvas.width, canvas.height);
            canvas.hidden = false;
            $('empty').hidden = true;
            for (const id of ['applyPalette', 'resetButton', 'downloadButton']) $(id).disabled = false;
            select(null);
            refreshPalette();
            setStatus(`${img.width} × ${img.height} px. Click a color in the image to pick it.`);
            resolve();
        };
        img.onerror = () => reject(new Error('Failed to load image.'));
        img.src = normalizedSource;
    });
}

function openFile(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) return setStatus(`${file.name} is not an image.`, 'error');
    const url = URL.createObjectURL(file);
    loadImageSource(url)
        .catch(() => setStatus(`Could not open ${file.name}. Try a PNG, JPEG or WebP.`, 'error'))
        .finally(() => URL.revokeObjectURL(url));
}

/* ---------- Pick and swap ---------- */

function select(key) {
    selectedRGB = key === null ? null : toRgb(key);
    const box = $('selectedColor');
    box.classList.toggle('picked', Boolean(selectedRGB));
    box.textContent = selectedRGB ? toHex(selectedRGB) : 'Pick one';
    box.style.background = selectedRGB ? toHex(selectedRGB) : '';
    box.style.color = selectedRGB ? (0.299 * selectedRGB[0] + 0.587 * selectedRGB[1] + 0.114 * selectedRGB[2] > 140 ? '#000' : '#fff') : '';
    $('applySwap').disabled = !selectedRGB;
    let swatch = null;
    for (const item of paletteGrid.children) {
        const active = Number(item.dataset.key) === key && key !== null;
        item.setAttribute('aria-pressed', String(active));
        if (active) swatch = item;
    }
    return swatch;
}

canvas.addEventListener('pointerdown', event => {
    if (!originalBuffer) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.min(canvas.width - 1, Math.floor((event.clientX - rect.left) * canvas.width / rect.width));
    const y = Math.min(canvas.height - 1, Math.floor((event.clientY - rect.top) * canvas.height / rect.height));
    const [r, g, b, a] = ctx.getImageData(Math.max(0, x), Math.max(0, y), 1, 1).data;
    if (a < 10) return setStatus('That spot is transparent. Pick a colored one.');
    select(toKey(r, g, b));
    setStatus(`Picked ${toHex([r, g, b])}`);
});

$('applySwap').addEventListener('click', () => {
    if (!selectedRGB) return;
    const hex = $('colorPicker').value;
    const next = parseInt(hex.slice(1), 16);
    const [r, g, b] = toRgb(next);
    const [fromR, fromG, fromB] = selectedRGB;
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imgData.data;
    let changed = 0;
    for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] === 0 || data[i] !== fromR || data[i + 1] !== fromG || data[i + 2] !== fromB) continue;
        data[i] = r; data[i + 1] = g; data[i + 2] = b;
        changed++;
    }
    ctx.putImageData(imgData, 0, 0);
    refreshPalette();
    setStatus(`${toHex(selectedRGB)} is now ${hex.toUpperCase()} in ${changed.toLocaleString('en')} pixels.`, 'success');
    select(next);
});

/* ---------- Palette ---------- */

function countColors(data, minAlpha) {
    const counts = new Map();
    for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < minAlpha) continue;
        const key = toKey(data[i], data[i + 1], data[i + 2]);
        counts.set(key, (counts.get(key) || 0) + 1);
    }
    return [...counts].sort((a, b) => b[1] - a[1]).map(([key]) => key);
}

function getNearestColor(r, g, b, palette) {
    let minD = Infinity, closest = palette[0];
    for (const c of palette) {
        const d = (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2;
        if (d < minD) { minD = d; closest = c; }
    }
    return closest;
}

function processImage() {
    if (!originalBuffer) return;
    const imageData = new ImageData(new Uint8ClampedArray(originalBuffer.data), canvas.width, canvas.height);
    const data = imageData.data;
    const palette = presets[presetSelect.value] || countColors(data, 128).slice(0, Number(slider.value)).map(toRgb);
    const nearest = new Map();
    for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 128) continue;
        const key = toKey(data[i], data[i + 1], data[i + 2]);
        let closest = nearest.get(key);
        if (!closest) nearest.set(key, closest = getNearestColor(data[i], data[i + 1], data[i + 2], palette));
        [data[i], data[i + 1], data[i + 2]] = closest;
    }
    ctx.putImageData(imageData, 0, 0);
    select(null);
    const total = refreshPalette();
    setStatus(`The image now uses ${total.toLocaleString('en')} ${total === 1 ? 'color' : 'colors'}.`, 'success');
}

function refreshPalette() {
    const keys = countColors(ctx.getImageData(0, 0, canvas.width, canvas.height).data, 129);
    paletteGrid.replaceChildren(...keys.slice(0, maxSwatches).map(key => {
        const hex = toHex(toRgb(key));
        const swatch = document.createElement('button');
        swatch.type = 'button';
        swatch.className = 'color-swatch';
        swatch.dataset.key = key;
        swatch.dataset.rgb = toRgb(key).join(',');
        swatch.title = hex;
        swatch.setAttribute('aria-label', `Pick ${hex}`);
        swatch.setAttribute('aria-pressed', 'false');
        swatch.style.background = hex;
        swatch.onclick = () => {
            select(key);
            setStatus(`Picked ${hex}`);
        };
        return swatch;
    }));
    $('colorCount').textContent = keys.length.toLocaleString('en');
    $('paletteHint').textContent = keys.length > maxSwatches
        ? `The ${maxSwatches} most used are shown. A swap changes one exact color, so limit the colors first.`
        : 'Most used first. Click one to pick it.';
    return keys.length;
}

function updatePreset() {
    const preset = presets[presetSelect.value];
    $('presetColors').hidden = !preset;
    $('decimateField').hidden = Boolean(preset);
    $('presetColors').replaceChildren(...(preset || []).map(rgb => {
        const part = document.createElement('span');
        part.style.background = toHex(rgb);
        return part;
    }));
}

/* ---------- Controls ---------- */

slider.addEventListener('input', () => { $('sliderVal').textContent = slider.value + ' colors'; });
presetSelect.addEventListener('change', updatePreset);
$('applyPalette').addEventListener('click', processImage);
$('resetButton').addEventListener('click', () => {
    ctx.putImageData(originalBuffer, 0, 0);
    select(null);
    refreshPalette();
    setStatus('Back to the opened image.');
});
$('downloadButton').addEventListener('click', download);
$('upload').addEventListener('change', event => {
    openFile(event.target.files[0]);
    event.target.value = '';
});
canvasWrap.addEventListener('dragover', event => {
    event.preventDefault();
    canvasWrap.classList.add('dragging');
});
canvasWrap.addEventListener('dragleave', () => canvasWrap.classList.remove('dragging'));
canvasWrap.addEventListener('drop', event => {
    event.preventDefault();
    canvasWrap.classList.remove('dragging');
    openFile(event.dataTransfer.files[0]);
});
window.addEventListener('paste', event => {
    const item = [...(event.clipboardData?.items || [])].find(entry => entry.type.startsWith('image/'));
    if (item) openFile(item.getAsFile());
});

/* ---------- Download and URage dashboard ---------- */

function buildCurrentAssetDescriptor() {
    if (!originalBuffer) throw new Error('Load an image first.');
    const dataUrl = canvas.toDataURL('image/png');
    return {
        kind: 'image',
        title: 'Color Swapped Image',
        fileName: 'arcade-asset.png',
        mimeType: 'image/png',
        dataUrl,
        width: canvas.width,
        height: canvas.height,
        previewKind: 'image',
        previewUrl: dataUrl,
        sourceDetail: 'Processed image from Color Swapper.',
        metadata: { sourceTool: 'color-swapper' }
    };
}

function download() {
    if (!originalBuffer) return;
    const a = document.createElement('a');
    a.download = 'arcade-asset.png';
    a.href = buildCurrentAssetDescriptor().dataUrl;
    a.click();
}

window.addEventListener('message', event => {
    const message = event && event.data;
    if (message && message.type === 'tool:theme') applyDashboardTheme(message.payload && message.payload.theme);
});

if (typeof window.registerDashboardToolBridge === 'function') {
    window.registerDashboardToolBridge({
        onTheme: applyDashboardTheme,
        onLoadAsset: payload => loadImageSource(payload && (payload.dataUrl || payload.imageUrl || payload.previewImageUrl || payload.url)),
        onExportImage: buildCurrentAssetDescriptor,
        onDescribeCurrentAsset: buildCurrentAssetDescriptor
    });
}

slider.dispatchEvent(new Event('input'));
updatePreset();
