const $ = id => document.getElementById(id);
const fileInput = $('file-input');
const previews = $('previews');
const dlAllBtn = $('download-all-btn');
const modeSelect = $('mode-select');
const globalStrategy = $('global-strategy');
const bgPicker = $('bg-picker');
const resetFocusBtn = $('reset-focus');
const transparentBgEnabled = $('transparent-bg-enabled');
const autoCropEnabled = $('auto-crop-enabled');
const autoCropMode = $('auto-crop-mode');
const MAX_SIDE = 8192;

let sourceBounds = null;
let sourceImg = null;
let sourceName = '';
let customList = [];
let overrides = {};
let focusPoint = { x: 0.5, y: 0.5 };

function setStatus(text, tone = '') {
    $('status').textContent = text;
    $('status').dataset.tone = tone;
}

function loadSourceImage(source, name = '') {
    return new Promise((resolve, reject) => {
        const normalizedSource = String(source || '').trim();
        if (!normalizedSource) {
            reject(new Error('No image source was provided.'));
            return;
        }
        const img = new Image();
        img.onload = () => {
            sourceImg = img;
            sourceName = name;
            sourceBounds = null;
            focusPoint = { x: 0.5, y: 0.5 };
            render();
            resolve();
        };
        img.onerror = () => {
            setStatus(`${name || 'This file'} could not be read as an image. Try a PNG, JPEG or WebP.`, 'error');
            reject(new Error('Failed to load image.'));
        };
        img.src = normalizedSource;
    });
}

function loadFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => loadSourceImage(reader.result, file.name).catch(() => {});
    reader.readAsDataURL(file);
}

function getSourceBounds() {
    if (!sourceImg || !autoCropEnabled.checked) {
        return { x: 0, y: 0, w: sourceImg.width, h: sourceImg.height };
    }

    if (sourceBounds && sourceBounds.mode === autoCropMode.value) return sourceBounds.bounds;

    const bounds = calculateOpaqueBounds(sourceImg, autoCropMode.value);
    sourceBounds = { mode: autoCropMode.value, bounds };
    return bounds;
}

function calculateOpaqueBounds(img, mode = 'tight') {
    const scanCanvas = document.createElement('canvas');
    const scanCtx = scanCanvas.getContext('2d', { willReadFrequently: true });
    scanCanvas.width = img.width;
    scanCanvas.height = img.height;
    scanCtx.clearRect(0, 0, scanCanvas.width, scanCanvas.height);
    scanCtx.drawImage(img, 0, 0);

    const { data, width, height } = scanCtx.getImageData(0, 0, scanCanvas.width, scanCanvas.height);
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (data[(y * width + x) * 4 + 3] > 0) {
                minX = Math.min(minX, x);
                minY = Math.min(minY, y);
                maxX = Math.max(maxX, x);
                maxY = Math.max(maxY, y);
            }
        }
    }

    if (maxX < minX || maxY < minY) {
        return { x: 0, y: 0, w: img.width, h: img.height };
    }

    let x = minX;
    let y = minY;
    let w = maxX - minX + 1;
    let h = maxY - minY + 1;

    if (mode === 'square') {
        const side = Math.min(Math.max(w, h), Math.min(img.width, img.height));
        const centerX = x + w / 2;
        const centerY = y + h / 2;
        x = Math.round(Math.min(Math.max(centerX - side / 2, 0), img.width - side));
        y = Math.round(Math.min(Math.max(centerY - side / 2, 0), img.height - side));
        w = side;
        h = side;
    }

    return { x, y, w, h };
}

const presets = {
    unity: [{id:'u1', name:'Cover', w:1950, h:1300},{id:'u2', name:'Social', w:1200, h:630},{id:'u3', name:'Card', w:420, h:280},{id:'u4', name:'Icon', w:160, h:160}],
    steam: [{id:'s1', name:'Main', w:616, h:353},{id:'s2', name:'Header', w:460, h:215},{id:'s3', name:'Small', w:231, h:87},{id:'s4', name:'Hero', w:1920, h:620}],
    epic: [{id:'e1', name:'Landscape', w:2560, h:1440},{id:'e2', name:'Portrait', w:1200, h:1600},{id:'e3', name:'Thumb', w:400, h:400}],
    mobile: [{id:'m1', name:'Icon', w:1024, h:1024},{id:'m2', name:'Feature', w:1024, h:500},{id:'m3', name:'Screen', w:1242, h:2208}],
    social: [{id:'so1', name:'YT Thumb', w:1280, h:720},{id:'so2', name:'X Header', w:1500, h:500},{id:'so3', name:'IG Post', w:1080, h:1080}]
};

const currentSpecs = () => modeSelect.value === 'custom' ? customList : presets[modeSelect.value];
const strategyOf = id => overrides[id] || globalStrategy.value;

globalStrategy.onchange = () => { overrides = {}; render(); };
bgPicker.oninput = draw;
transparentBgEnabled.onchange = () => {
    bgPicker.disabled = transparentBgEnabled.checked;
    draw();
};
autoCropEnabled.onchange = autoCropMode.onchange = () => {
    autoCropMode.disabled = !autoCropEnabled.checked;
    sourceBounds = null;
    focusPoint = { x: 0.5, y: 0.5 };
    draw();
};
modeSelect.onchange = () => {
    $('custom-ui').hidden = modeSelect.value !== 'custom';
    render();
};
resetFocusBtn.onclick = () => {
    focusPoint = { x: 0.5, y: 0.5 };
    draw();
};

fileInput.onchange = () => {
    loadFile(fileInput.files[0]);
    fileInput.value = '';
};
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
    loadFile(event.dataTransfer.files[0]);
});
document.addEventListener('paste', event => loadFile(event.clipboardData.files[0]));

function iconButton(icon, label, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'icon';
    button.title = button.ariaLabel = label;
    button.innerHTML = `<i class="bi bi-${icon}" aria-hidden="true"></i>`;
    button.onclick = onClick;
    return button;
}

// Builds the list of sizes and one card per size, then draws them.
function render() {
    const specs = currentSpecs();
    const custom = modeSelect.value === 'custom';
    $('size-list').replaceChildren(...specs.map(spec => {
        const row = document.createElement('li');
        row.innerHTML = '<b></b><span></span>';
        row.firstChild.textContent = custom ? 'Own size' : spec.name;
        row.lastChild.textContent = `${spec.w} × ${spec.h}`;
        if (custom) {
            const remove = iconButton('x-lg', `Remove ${spec.w} × ${spec.h}`, () => removeCustom(spec.id));
            remove.classList.add('small', 'ghost');
            row.append(remove);
        }
        return row;
    }));
    const ready = Boolean(sourceImg && specs.length);
    $('empty-state').hidden = Boolean(sourceImg);
    $('empty-sizes').hidden = !sourceImg || ready;
    previews.hidden = !ready;
    dlAllBtn.disabled = !ready;
    resetFocusBtn.disabled = !ready;
    previews.replaceChildren(...(ready ? specs.map(buildCard) : []));
    if (!sourceImg) return;
    setStatus([sourceName, `${sourceImg.width} × ${sourceImg.height} px`, `${specs.length} size${specs.length === 1 ? '' : 's'}`].filter(Boolean).join(' · '));
    draw();
}

function buildCard(spec) {
    const card = document.createElement('article');
    card.className = 'asset-card';
    card.innerHTML = `
        <div class="asset-header"><strong>${modeSelect.value === 'custom' ? 'Own size' : spec.name}</strong><span>${spec.w} × ${spec.h}</span></div>
        <div class="canvas-container tool-checker"><canvas id="canvas-${spec.id}" aria-label="${spec.name}"></canvas></div>
        <div class="card-actions">
            <select class="strategy-select" aria-label="Fit for ${spec.name}">
                <option value="cover">Crop to fill</option>
                <option value="contain">Scale to fit</option>
            </select>
        </div>`;
    card.querySelector('canvas').onclick = event => setFocus(event, spec);
    const select = card.querySelector('select');
    select.value = strategyOf(spec.id);
    select.onchange = () => {
        overrides[spec.id] = select.value;
        drawCrop(spec, select.value);
    };
    card.querySelector('.card-actions').append(
        ...(modeSelect.value === 'custom' ? [iconButton('trash3', `Remove ${spec.name}`, () => removeCustom(spec.id))] : []),
        iconButton('download', `Download ${spec.name} as PNG`, () => downloadSingle(spec)));
    return card;
}

function draw() {
    if (sourceImg) currentSpecs().forEach(spec => drawCrop(spec, strategyOf(spec.id)));
}

function drawCrop(spec, strategy) {
    const canvas = $(`canvas-${spec.id}`);
    const ctx = canvas.getContext('2d');
    canvas.classList.toggle('can-focus', strategy === 'cover');
    canvas.title = strategy === 'cover' ? 'Click the spot that should stay in the middle' : '';
    canvas.width = spec.w;
    canvas.height = spec.h;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!transparentBgEnabled.checked) {
        ctx.fillStyle = bgPicker.value;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    const bounds = getSourceBounds();
    const scale = strategy === 'cover'
        ? Math.max(spec.w / bounds.w, spec.h / bounds.h)
        : Math.min(spec.w / bounds.w, spec.h / bounds.h);

    const centerX = bounds.w * focusPoint.x;
    const centerY = bounds.h * focusPoint.y;

    let drawX = (spec.w / 2) - (centerX * scale);
    let drawY = (spec.h / 2) - (centerY * scale);

    if (strategy === 'cover') {
        drawX = Math.min(0, Math.max(drawX, spec.w - bounds.w * scale));
        drawY = Math.min(0, Math.max(drawY, spec.h - bounds.h * scale));
    } else {
        drawX = (spec.w - bounds.w * scale) / 2;
        drawY = (spec.h - bounds.h * scale) / 2;
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sourceImg, bounds.x, bounds.y, bounds.w, bounds.h, drawX, drawY, bounds.w * scale, bounds.h * scale);
}

function setFocus(event, { id, w: targetW, h: targetH }) {
    if (strategyOf(id) === 'contain') return;
    const rect = event.currentTarget.getBoundingClientRect();
    const clickX = (event.clientX - rect.left) / rect.width;
    const clickY = (event.clientY - rect.top) / rect.height;
    const bounds = getSourceBounds();
    const scale = Math.max(targetW / bounds.w, targetH / bounds.h);
    const centerX = bounds.w * focusPoint.x;
    const centerY = bounds.h * focusPoint.y;
    const drawX = Math.min(0, Math.max((targetW / 2) - (centerX * scale), targetW - bounds.w * scale));
    const drawY = Math.min(0, Math.max((targetH / 2) - (centerY * scale), targetH - bounds.h * scale));
    focusPoint.x = Math.min(1, Math.max(0, (clickX * targetW - drawX) / (scale * bounds.w)));
    focusPoint.y = Math.min(1, Math.max(0, (clickY * targetH - drawY) / (scale * bounds.h)));
    draw();
}


$('custom-ui').onsubmit = event => {
    event.preventDefault();
    const w = parseInt($('custom-w').value, 10);
    const h = parseInt($('custom-h').value, 10);
    if (!(w > 0 && h > 0 && w <= MAX_SIDE && h <= MAX_SIDE)) return setStatus(`Width and height must be between 1 and ${MAX_SIDE} px.`, 'error');
    if (customList.some(item => item.w === w && item.h === h)) return setStatus(`${w} × ${h} is already in the list.`, 'error');
    customList.push({ id: 'c' + Date.now(), name: `Custom ${w}x${h}`, w, h });
    render();
};

function removeCustom(id) {
    customList = customList.filter(item => item.id !== id);
    render();
}

function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus(`Downloaded ${name}.`, 'success');
}

async function encode(spec) {
    const blob = await new Promise(resolve => $('canvas-' + spec.id).toBlob(resolve));
    if (!blob) throw new Error(`${spec.name} could not be saved. Try a smaller size.`);
    return blob;
}

async function downloadSingle(spec) {
    try {
        downloadBlob(await encode(spec), `${spec.name}.png`);
    } catch (error) {
        setStatus(error.message, 'error');
    }
}

dlAllBtn.onclick = async () => {
    dlAllBtn.disabled = true;
    try {
        const zip = new ZipWriter();
        for (const spec of currentSpecs()) zip.add(spec.name + '.png', new Uint8Array(await (await encode(spec)).arrayBuffer()));
        downloadBlob(zip.finish(), 'assets.zip');
    } catch (error) {
        setStatus(error.message, 'error');
    } finally {
        dlAllBtn.disabled = false;
    }
};

function describeCurrentAssets() {
    const descriptors = [];
    previews.querySelectorAll('canvas').forEach(canvas => {
        if (!canvas.width || !canvas.height) return;
        const card = canvas.closest('.asset-card');
        const title = card && card.querySelector('strong') ? card.querySelector('strong').textContent.trim() : 'Cropped Asset';
        const dataUrl = canvas.toDataURL('image/png');
        descriptors.push({
            kind: 'image',
            title,
            fileName: `${title || 'cropped-asset'}.png`,
            mimeType: 'image/png',
            dataUrl,
            width: canvas.width,
            height: canvas.height,
            previewKind: 'image',
            previewUrl: dataUrl,
            sourceDetail: 'Cropped/scaled image asset.',
            metadata: { sourceTool: 'image-crop-and-scale', preset: modeSelect.value }
        });
    });
    return descriptors;
}

if (typeof window.registerDashboardToolBridge === 'function') {
    window.registerDashboardToolBridge({
        onLoadAsset: payload => loadSourceImage(payload && (payload.dataUrl || payload.imageUrl || payload.previewImageUrl || payload.url), payload && (payload.imageFileName || payload.fileName)),
        onExportImage: () => {
            const first = describeCurrentAssets()[0];
            if (!first) throw new Error('Load an image first.');
            return first;
        },
        onDescribeCurrentAssets: describeCurrentAssets
    });
}


render();
