const $ = id => document.getElementById(id);
const output = $('palette-output');
const historyList = $('history-list');
const imgPreview = $('image-preview');
const paletteView = $('palette-view');
const mCanvas = $('main-canvas');
const mCtx = mCanvas.getContext('2d', { willReadFrequently: true });

let colors = [];
let currentImgBase64 = null;
let historyImage = null;
let layout = 'grid';
let contrastOn = 'white';
let frame = 0;

function setStatus(text, tone = '') {
    $('status').textContent = text;
    $('status').dataset.tone = tone;
}

function postToolBridgeMessage(type, payload, requestId) {
    if (!window.parent || window.parent === window) return;
    window.parent.postMessage({ source: 'urage-tool', type, requestId, payload }, '*');
}

function postToolError(error, requestId) {
    const detail = error instanceof Error ? error.message : String(error || 'Tool action failed.');
    postToolBridgeMessage('tool:error', { error: detail }, requestId);
}

function readCanvasImageDataUrl() {
    if (!currentImgBase64 || !mCanvas.width || !mCanvas.height) throw new Error('Load an image first.');
    return mCanvas.toDataURL('image/png');
}

function buildPaletteTextureDataUrl() {
    if (colors.length === 0) throw new Error('Generate a palette first.');
    const tex = document.createElement('canvas');
    tex.width = colors.length;
    tex.height = 1;
    const ctx = tex.getContext('2d');
    orderedColors().forEach((color, index) => {
        ctx.fillStyle = color;
        ctx.fillRect(index, 0, 1, 1);
    });
    return tex.toDataURL('image/png');
}

function loadImageSource(source, fileName, savedColors) {
    return new Promise((resolve, reject) => {
        const normalizedSource = String(source || '').trim();
        if (!normalizedSource) {
            reject(new Error('No image source was provided.'));
            return;
        }
        const img = new Image();
        img.onload = () => {
            mCanvas.width = img.width;
            mCanvas.height = img.height;
            mCtx.drawImage(img, 0, 0);
            currentImgBase64 = normalizedSource;
            historyImage = savedColors ? normalizedSource : makeHistoryImage();
            imgPreview.src = normalizedSource;
            imgPreview.hidden = false;
            if (savedColors) {
                colors = savedColors;
                render();
                setStatus(`${colors.length} colors`);
            } else {
                process();
            }
            resolve({
                width: img.width,
                height: img.height,
                fileName: String(fileName || 'palette-source.png').trim() || 'palette-source.png'
            });
        };
        img.onerror = () => reject(new Error('Failed to load image.'));
        img.src = normalizedSource;
    });
}

function loadImageFile(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) return setStatus(`${file.name} is not an image.`, 'error');
    const failed = () => setStatus(`Could not open ${file.name}. Try a PNG, JPEG or WebP.`, 'error');
    const reader = new FileReader();
    reader.onload = () => loadImageSource(reader.result, file.name).catch(failed);
    reader.onerror = failed;
    reader.readAsDataURL(file);
}

function applyDashboardTheme(theme) {
    window.applyDashboardThemeVars?.(theme || document.body.getAttribute('data-dashboard-theme') || 'fire');
}

/* ---------- History ---------- */

// Browser storage is small, so the history keeps a reduced copy.
function makeHistoryImage() {
    const scale = Math.min(1, 480 / Math.max(mCanvas.width, mCanvas.height));
    const small = document.createElement('canvas');
    small.width = Math.max(1, Math.round(mCanvas.width * scale));
    small.height = Math.max(1, Math.round(mCanvas.height * scale));
    small.getContext('2d').drawImage(mCanvas, 0, 0, small.width, small.height);
    return small.toDataURL('image/webp', 0.85);
}

function readHistory() {
    try {
        const history = JSON.parse(localStorage.getItem('arch_history') || '[]');
        return Array.isArray(history) ? history.filter(item => item?.img && Array.isArray(item.colors)) : [];
    } catch { return []; }
}

function saveToHistory() {
    const history = readHistory().filter(item => item.img !== historyImage);
    history.unshift({ img: historyImage, colors, time: Date.now() });
    history.length = Math.min(history.length, 12);
    while (history.length) {
        try {
            localStorage.setItem('arch_history', JSON.stringify(history));
            break;
        } catch { history.pop(); }
    }
    renderHistory();
}

function renderHistory() {
    const history = readHistory();
    $('clear-history').hidden = history.length === 0;
    historyList.replaceChildren(...history.map(item => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'history-item';
        button.setAttribute('aria-label', `Open image and palette from ${new Date(item.time).toLocaleString()}`);
        button.title = new Date(item.time).toLocaleString();
        button.onclick = () => restoreHistory(item);
        const thumb = document.createElement('img');
        thumb.src = item.img;
        thumb.alt = '';
        const palette = document.createElement('span');
        palette.className = 'history-palette';
        for (const color of item.colors.slice(0, 10)) {
            const part = document.createElement('span');
            part.style.background = color;
            palette.append(part);
        }
        button.append(thumb, palette);
        return button;
    }));
    if (!history.length) {
        const hint = document.createElement('p');
        hint.className = 'tool-hint';
        hint.textContent = 'Images you open appear here, so you can come back to them.';
        historyList.append(hint);
    }
}

function restoreHistory(item) {
    loadImageSource(item.img, undefined, item.colors).catch(() => setStatus('This saved image can no longer be opened.', 'error'));
}

function clearHistory() {
    $('clear-dialog').returnValue = '';
    $('clear-dialog').showModal();
}

/* ---------- Palette ---------- */

function process() {
    frame = 0;
    const count = Number($('c-count').value);
    if (!currentImgBase64) return;
    const data = mCtx.getImageData(0, 0, mCanvas.width, mCanvas.height).data;

    const map = new Map();
    const step = Math.max(1, Math.ceil(data.length / 4 / 250000)) * 4;
    for (let i = 0; i < data.length; i += step) {
        if (data[i + 3] === 0) continue;
        const rgb = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
        map.set(rgb, (map.get(rgb) || 0) + 1);
    }

    const final = [];
    for (const [rgb] of [...map].sort((a, b) => b[1] - a[1])) {
        if (final.length >= count) break;
        const [r, g, b] = [rgb >> 16, (rgb >> 8) & 255, rgb & 255];
        if (final.every(([x, y, z]) => Math.hypot(r - x, g - y, b - z) > 35)) final.push([r, g, b]);
    }
    colors = final.map(rgb => '#' + rgb.map(value => value.toString(16).padStart(2, '0')).join('').toUpperCase());

    if (!colors.length) setStatus('This image is fully transparent, so it has no colors.', 'error');
    else if (colors.length < count) setStatus(`Only ${colors.length} clearly different colors`);
    else setStatus(`${colors.length} colors`);
    if (colors.length) saveToHistory();
    render();
}

function getLum(hex) {
    const value = parseInt(hex.slice(1), 16);
    const linear = channel => channel <= 10 ? channel / 3294.6 : ((channel / 255 + 0.055) / 1.055) ** 2.4;
    return 0.2126 * linear((value >> 16) & 255) + 0.7152 * linear((value >> 8) & 255) + 0.0722 * linear(value & 255);
}

function orderedColors() {
    return $('sort').value === 'lum' ? [...colors].sort((a, b) => getLum(b) - getLum(a)) : colors;
}

function render() {
    output.className = layout + '-view' + (colors.length > 24 ? ' many' : '');
    output.replaceChildren(...orderedColors().map(color => {
        const swatch = document.createElement('button');
        swatch.type = 'button';
        swatch.className = 'swatch';
        swatch.title = `Copy ${color}`;
        swatch.style.setProperty('--swatch', color);
        swatch.style.setProperty('--on-swatch', getLum(color) > 0.18 ? '#000' : '#fff');
        const label = document.createElement('span');
        label.textContent = color;
        swatch.append(label);
        swatch.onclick = () => copy(color, color);
        return swatch;
    }));
    $('empty').hidden = Boolean(currentImgBase64 || colors.length);
    $('download-texture').disabled = $('copy-all').disabled = colors.length === 0;
    renderContrast();
}

function renderContrast() {
    $('contrast-list').replaceChildren(...orderedColors().map(color => {
        const lum = getLum(color);
        const ratio = contrastOn === 'white' ? 1.05 / (lum + 0.05) : (lum + 0.05) / 0.05;
        const item = document.createElement('div');
        item.className = `contrast-item ${ratio >= 4.5 ? 'pass' : 'fail'}`;
        item.innerHTML = `<span class="contrast-sample" style="background:${contrastOn === 'white' ? '#fff' : '#000'}" aria-hidden="true">Aa</span><span><code></code> ${ratio.toFixed(1)}</span><span class="tool-badge">${ratio >= 7 ? 'AAA' : ratio >= 4.5 ? 'AA' : 'Low'}</span>`;
        item.querySelector('.contrast-sample').style.color = color;
        item.querySelector('code').textContent = color;
        return item;
    }));
    if (!colors.length) {
        const hint = document.createElement('p');
        hint.className = 'tool-hint';
        hint.textContent = 'The colors of your image are checked here.';
        $('contrast-list').append(hint);
    }
}

async function copy(text, name) {
    try {
        await navigator.clipboard.writeText(text);
        setStatus(`Copied ${name}`, 'success');
    } catch {
        setStatus(`Copying is blocked here. The color is ${text}`, 'error');
    }
}

function downloadTexture() {
    if (colors.length === 0) return;
    const link = document.createElement('a');
    link.download = `palette_${Date.now()}.png`;
    link.href = buildPaletteTextureDataUrl();
    link.click();
}

/* ---------- URage dashboard ---------- */

function buildCurrentAssetDescriptors() {
    const descriptors = [];
    if (colors.length > 0) {
        const paletteText = JSON.stringify({ colors: orderedColors() }, null, 2);
        const paletteDataUrl = buildPaletteTextureDataUrl();
        descriptors.push({
            kind: 'image',
            title: 'Palette Texture',
            fileName: 'palette-texture.png',
            mimeType: 'image/png',
            dataUrl: paletteDataUrl,
            width: colors.length,
            height: 1,
            previewKind: 'image',
            previewUrl: paletteDataUrl,
            sourceDetail: '1D color palette texture from Color Palette Extractor.',
            metadata: { sourceTool: 'color-palette-extractor', colorCount: colors.length }
        });
        descriptors.push({
            kind: 'text',
            title: 'Palette JSON',
            fileName: 'palette.json',
            mimeType: 'application/json',
            textContent: paletteText,
            previewKind: 'text',
            previewText: paletteText,
            sourceDetail: 'Extracted palette colors as JSON.',
            metadata: { sourceTool: 'color-palette-extractor', resourceFormat: 'palette-json' }
        });
    }
    if (currentImgBase64) {
        const sourceDataUrl = readCanvasImageDataUrl();
        descriptors.push({
            kind: 'image',
            title: 'Palette Source Preview',
            fileName: 'palette-source-preview.png',
            mimeType: 'image/png',
            dataUrl: sourceDataUrl,
            width: mCanvas.width,
            height: mCanvas.height,
            previewKind: 'image',
            previewUrl: sourceDataUrl,
            sourceDetail: 'Current source image used for palette extraction.',
            metadata: { sourceTool: 'color-palette-extractor' }
        });
    }
    return descriptors;
}

window.__urageToolDescribeCurrentAssets = buildCurrentAssetDescriptors;
window.__urageToolDescribeCurrentAsset = () => buildCurrentAssetDescriptors()[0] || null;

window.addEventListener('message', async event => {
    const message = event && event.data ? event.data : null;
    if (!message || message.source !== 'urage-dashboard') return;
    if (message.type === 'tool:theme') applyDashboardTheme(message.payload && message.payload.theme);
    if (message.type === 'tool:load-asset') {
        try {
            const payload = message.payload || {};
            await loadImageSource(payload.dataUrl || payload.url, payload.fileName);
        } catch (error) {
            setStatus('Could not open the image that was sent here.', 'error');
            postToolError(error, message.requestId);
        }
    }
    if (message.type === 'tool:request-export-image') {
        try {
            const payload = message.payload || {};
            const mode = payload.mode === 'palette-texture' ? 'palette-texture' : 'preview';
            const dataUrl = mode === 'palette-texture' ? buildPaletteTextureDataUrl() : readCanvasImageDataUrl();
            const defaultFileName = mode === 'palette-texture' ? 'palette-texture.png' : 'palette-preview.png';
            postToolBridgeMessage('tool:export-image', {
                dataUrl,
                fileName: String(payload.fileName || defaultFileName).trim() || defaultFileName,
                width: mode === 'palette-texture' ? colors.length : mCanvas.width,
                height: mode === 'palette-texture' ? 1 : mCanvas.height
            }, message.requestId);
        } catch (error) {
            postToolError(error, message.requestId);
        }
    }
});

/* ---------- Controls ---------- */

function pickOne(groupId, key, apply) {
    const buttons = [...$(groupId).children];
    buttons.forEach(button => button.addEventListener('click', () => {
        buttons.forEach(other => other.setAttribute('aria-pressed', String(other === button)));
        apply(button.dataset[key]);
    }));
}
pickOne('layout', 'layout', value => { layout = value; render(); });
pickOne('contrast-on', 'on', value => { contrastOn = value; renderContrast(); });

$('file-input').addEventListener('change', event => {
    loadImageFile(event.target.files[0]);
    event.target.value = '';
});
$('sort').addEventListener('change', render);
$('c-count').addEventListener('input', () => {
    $('c-val').textContent = $('c-count').value;
    if (!frame) frame = requestAnimationFrame(process);
});
$('copy-all').addEventListener('click', () => copy(orderedColors().join('\n'), `${colors.length} colors`));
$('download-texture').addEventListener('click', downloadTexture);
$('clear-history').addEventListener('click', clearHistory);
$('clear-dialog').addEventListener('close', () => {
    if ($('clear-dialog').returnValue !== 'clear') return;
    localStorage.removeItem('arch_history');
    renderHistory();
});
paletteView.addEventListener('dragover', event => {
    event.preventDefault();
    paletteView.classList.add('dragging');
});
paletteView.addEventListener('dragleave', () => paletteView.classList.remove('dragging'));
paletteView.addEventListener('drop', event => {
    event.preventDefault();
    paletteView.classList.remove('dragging');
    loadImageFile(event.dataTransfer.files[0]);
});
window.addEventListener('paste', event => {
    const item = [...(event.clipboardData?.items || [])].find(entry => entry.type.startsWith('image/'));
    if (item) loadImageFile(item.getAsFile());
});

try {
    const saved = JSON.parse(localStorage.getItem('last_palette') || '[]');
    if (Array.isArray(saved)) colors = saved;
} catch { /* Start without a palette. */ }
$('c-val').textContent = $('c-count').value;
renderHistory();
render();
