const els = Object.fromEntries([...document.querySelectorAll('[id]')].map(e => [e.id, e]));
const inputs = ['sourceType', 'normalFormat', 'strength', 'contrast', 'softness', 'shadowColor', 'midColor', 'highlightColor', 'invert'];
let sourceImage = null;
let frame = 0;

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a * (1 - t) + b * t;
const luminance = (data, idx) => (0.2126 * data[idx] + 0.7152 * data[idx + 1] + 0.0722 * data[idx + 2]) / 255;
function hexToRgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

function blurGray(src, w, h, radius) {
    if (radius <= 0) return src;
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h), n = radius * 2 + 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let dx = -radius; dx <= radius; dx++) sum += src[y * w + clamp(x + dx, 0, w - 1)];
        tmp[y * w + x] = sum / n;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let dy = -radius; dy <= radius; dy++) sum += tmp[clamp(y + dy, 0, h - 1) * w + x];
        out[y * w + x] = sum / n;
    }
    return out;
}

function render() {
    frame = 0;
    if (!sourceImage) return;
    const { inputCanvas: inC, outputCanvas: outC } = els;
    const w = sourceImage.naturalWidth, h = sourceImage.naturalHeight;
    for (const canvas of [inC, outC]) {
        canvas.width = w;
        canvas.height = h;
        canvas.style.setProperty('--aspect', w / h);
        canvas.classList.toggle('pixels', Math.max(w, h) <= 256);
    }
    const ictx = inC.getContext('2d', { willReadFrequently: true }), octx = outC.getContext('2d');
    ictx.drawImage(sourceImage, 0, 0);
    const d = ictx.getImageData(0, 0, w, h).data;
    let shade = new Float32Array(w * h);
    const strength = Number(els.strength.value), contrast = Number(els.contrast.value);
    const inv = els.invert.checked ? -1 : 1;

    if (els.sourceType.value === 'normal') {
        const flipY = els.normalFormat.value === 'directx' ? -1 : 1;
        for (let i = 0, p = 0; i < d.length; i += 4, p++) {
            const nx = ((d[i] / 255) * 2 - 1) * inv;
            const ny = ((d[i + 1] / 255) * 2 - 1) * flipY * inv;
            const nz = (d[i + 2] / 255) * 2 - 1;
            const slope = 1 - clamp(nz * 0.5 + 0.5);
            const side = clamp((nx * 0.35 + ny * 0.25) * 0.5 + 0.5);
            shade[p] = clamp(0.55 + side * 0.25 - slope * 0.35 * strength);
        }
    } else {
        const height = new Float32Array(w * h);
        for (let i = 0, p = 0; i < d.length; i += 4, p++) height[p] = luminance(d, i);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            const xm = Math.max(0, x - 1), xp = Math.min(w - 1, x + 1), ym = Math.max(0, y - 1), yp = Math.min(h - 1, y + 1);
            const dx = height[y * w + xp] - height[y * w + xm];
            const dy = height[yp * w + x] - height[ym * w + x];
            shade[y * w + x] = clamp(0.55 + height[y * w + x] * inv * 0.25 - Math.hypot(dx, dy) * strength * 2);
        }
    }
    shade = blurGray(shade, w, h, Number(els.softness.value));

    const [shadow, middle, highlight] = [els.shadowColor, els.midColor, els.highlightColor].map(input => hexToRgb(input.value));
    const out = octx.createImageData(w, h), od = out.data;
    for (let p = 0, i = 0; p < shade.length; p++, i += 4) {
        const t = clamp((shade[p] - 0.5) * contrast + 0.5) * 2;
        const [from, to, k] = t < 1 ? [shadow, middle, t] : [middle, highlight, t - 1];
        for (let c = 0; c < 3; c++) od[i + c] = mix(from[c], to[c], k);
        od[i + 3] = 255;
    }
    octx.putImageData(out, 0, 0);
    els.download.disabled = false;
    setStatus(`${w} × ${h} px`);
}

function update() {
    els.strengthOut.textContent = Number(els.strength.value).toFixed(2);
    els.contrastOut.textContent = Number(els.contrast.value).toFixed(2);
    els.softnessOut.textContent = els.softness.value + ' px';
    els.normalFormatField.hidden = els.sourceType.value !== 'normal';
    els.ramp.style.setProperty('--shadow', els.shadowColor.value);
    els.ramp.style.setProperty('--middle', els.midColor.value);
    els.ramp.style.setProperty('--highlight', els.highlightColor.value);
    if (sourceImage && !frame) frame = requestAnimationFrame(render);
}

function setStatus(text, tone = '') {
    els.status.textContent = text;
    els.status.dataset.tone = tone;
}

// A gray picture is a height map, a mostly blue one a normal map.
function guessType() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(sourceImage, 0, 0, 32, 32);
    const d = ctx.getImageData(0, 0, 32, 32).data;
    let gray = 0, blue = 0;
    for (let i = 0; i < d.length; i += 4) {
        if (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) < 12) gray++;
        if (d[i + 2] > d[i] + 20 && d[i + 2] > d[i + 1] + 20) blue++;
    }
    if (gray > 970) els.sourceType.value = 'height';
    else if (blue > 700) els.sourceType.value = 'normal';
}

function openFile(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) return setStatus(`${file.name} is not an image.`, 'error');
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
        sourceImage = img;
        els.empty.hidden = true;
        setStatus('Working…');
        guessType();
        update();
        URL.revokeObjectURL(url);
    };
    img.onerror = () => {
        URL.revokeObjectURL(url);
        setStatus(`Could not open ${file.name}. Try a PNG, JPEG or WebP.`, 'error');
    };
    img.src = url;
}

inputs.forEach(id => els[id].addEventListener('input', update));
els.reset.addEventListener('click', () => {
    inputs.forEach(id => {
        const input = els[id];
        if (input.type === 'checkbox') input.checked = input.defaultChecked;
        else if (input.options) input.selectedIndex = 0;
        else input.value = input.defaultValue;
    });
    update();
});
els.file.addEventListener('change', event => {
    openFile(event.target.files[0]);
    event.target.value = '';
});
els.panes.addEventListener('dragover', event => {
    event.preventDefault();
    els.panes.classList.add('dragging');
});
els.panes.addEventListener('dragleave', () => els.panes.classList.remove('dragging'));
els.panes.addEventListener('drop', event => {
    event.preventDefault();
    els.panes.classList.remove('dragging');
    openFile(event.dataTransfer.files[0]);
});
window.addEventListener('paste', event => {
    const item = [...(event.clipboardData?.items || [])].find(entry => entry.type.startsWith('image/'));
    if (item) openFile(item.getAsFile());
});
document.querySelectorAll('button[data-view]').forEach((button, _, buttons) => {
    button.addEventListener('click', () => {
        els.panes.dataset.view = button.dataset.view;
        buttons.forEach(other => other.setAttribute('aria-pressed', String(other === button)));
    });
});
els.download.addEventListener('click', () => {
    if (frame) {
        cancelAnimationFrame(frame);
        render();
    }
    const a = document.createElement('a');
    a.download = 'generated_albedo.png';
    a.href = els.outputCanvas.toDataURL('image/png');
    a.click();
});
update();

function describeCurrentAssets() {
    if (!sourceImage || !els.outputCanvas.width || !els.outputCanvas.height) return [];
    return [{
        kind: 'image',
        title: 'Generated pseudo albedo',
        fileName: 'generated_albedo.png',
        mimeType: 'image/png',
        dataUrl: els.outputCanvas.toDataURL('image/png'),
        metadata: { sourceTool: 'albedo-tools', resourceFormat: 'pseudo-albedo' }
    }];
}
window.describeCurrentAssets = describeCurrentAssets;
window.__urageToolDescribeCurrentAssets = describeCurrentAssets;
window.__urageToolDescribeCurrentAsset = () => describeCurrentAssets()[0] || null;
