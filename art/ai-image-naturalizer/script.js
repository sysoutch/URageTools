(() => {
    const $ = id => document.getElementById(id);
    const originalCanvas = $('originalCanvas');
    const processedCanvas = $('processedCanvas');
    const originalCtx = originalCanvas.getContext('2d', { willReadFrequently: true });
    const processedCtx = processedCanvas.getContext('2d', { willReadFrequently: true });
    const comparison = $('comparison');
    const comparisonSlider = $('comparisonSlider');
    const canvasWrap = $('canvasWrap');
    const status = $('status');

    const sliders = ['grain', 'color', 'chroma', 'texture', 'soft', 'blend'];
    const controls = Object.fromEntries([...sliders, 'localColor', 'edgeProtect', 'monochrome', 'seed'].map(id => [id, $(id)]));
    const defaults = { grain: 12, color: 7, chroma: 3, texture: 8, soft: 35, blend: 65 };
    const presets = {
        subtle: { grain: 7, color: 3, chroma: 1, texture: 5, soft: 45, blend: 45 },
        photo: { grain: 14, color: 5, chroma: 4, texture: 12, soft: 35, blend: 65 },
        strong: { grain: 22, color: 12, chroma: 7, texture: 18, soft: 30, blend: 75 }
    };

    let original = null;
    let processed = null;
    let fileName = 'image';
    let frame = 0;

    /* ---------- Noise and color ---------- */

    function mulberry32(seed) {
        return () => {
            let t = seed += 0x6D2B79F5;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function gaussian(random) {
        let u = 0, v = 0;
        while (u === 0) u = random();
        while (v === 0) v = random();
        return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    }

    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    const smooth = t => t * t * (3 - 2 * t);

    function rgbToHsl(r, g, b) {
        r /= 255; g /= 255; b /= 255;
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        const l = (max + min) / 2;
        if (max === min) return [0, 0, l];
        const d = max - min;
        const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
        return [h / 6, s, l];
    }

    function hueToRgb(p, q, t) {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 1 / 2) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
        return p;
    }

    function hslToRgb(h, s, l) {
        if (s === 0) return [l, l, l].map(value => Math.round(value * 255));
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;
        return [h + 1 / 3, h, h - 1 / 3].map(t => Math.round(hueToRgb(p, q, t) * 255));
    }

    function makeNoiseGrid(width, height, scale, random) {
        const gw = Math.ceil(width / scale) + 2;
        const gh = Math.ceil(height / scale) + 2;
        return { grid: Float32Array.from({ length: gw * gh }, () => gaussian(random)), gw, gh, scale };
    }

    function sampleNoise({ grid, gw, gh, scale }, x, y) {
        const fx = x / scale, fy = y / scale;
        const x0 = Math.floor(fx), y0 = Math.floor(fy);
        const tx = smooth(fx - x0), ty = smooth(fy - y0);
        const ix = clamp(x0, 0, gw - 1), iy = clamp(y0, 0, gh - 1);
        const ix1 = Math.min(gw - 1, ix + 1), iy1 = Math.min(gh - 1, iy + 1);
        const a = grid[iy * gw + ix], b = grid[iy * gw + ix1];
        const c = grid[iy1 * gw + ix], d = grid[iy1 * gw + ix1];
        const top = a + (b - a) * tx;
        return top + (c + (d - c) * tx - top) * ty;
    }

    /* ---------- The effect ---------- */

    function process() {
        frame = 0;
        if (!original) return;
        const { width: w, height: h, data: source } = original;
        const output = new Uint8ClampedArray(source);
        const random = mulberry32(Number(controls.seed.value) || 1);
        const [grainAmount, colorAmount, chromaAmount, textureAmount, softness, blend] = sliders.map(id => Number(controls[id].value) / 100);
        const protect = controls.edgeProtect.checked;
        const localColor = controls.localColor.checked;
        const gray = controls.monochrome.checked;

        // Fine: film grain. Medium: material. Large: broad variation.
        const fineNoise = makeNoiseGrid(w, h, Math.max(3, 8 - softness * 4), random);
        const mediumNoise = makeNoiseGrid(w, h, 25 + softness * 25, random);
        const largeNoise = makeNoiseGrid(w, h, 80 + softness * 100, random);

        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const i = (y * w + x) * 4;
                const r0 = source[i], g0 = source[i + 1], b0 = source[i + 2];
                let r = r0, g = g0, b = b0;

                let protection = 1;
                if (protect) {
                    const right = (y * w + Math.min(w - 1, x + 1)) * 4;
                    const down = (Math.min(h - 1, y + 1) * w + x) * 4;
                    const change = Math.abs(source[right] - r0) + Math.abs(source[right + 1] - g0) + Math.abs(source[right + 2] - b0)
                        + Math.abs(source[down] - r0) + Math.abs(source[down + 1] - g0) + Math.abs(source[down + 2] - b0);
                    protection = 1 - Math.min(1, change / 180) * 0.8;
                }

                const fine = sampleNoise(fineNoise, x, y) * grainAmount * 16;
                const organic = (sampleNoise(mediumNoise, x, y) * 0.7 + sampleNoise(largeNoise, x, y) * 0.3) * textureAmount * 9;
                const luminanceNoise = (fine + organic) * protection;

                if (localColor) {
                    let [hue, saturation, lightness] = rgbToHsl(r, g, b);
                    lightness = clamp(lightness + luminanceNoise / 255, 0, 1);
                    if (colorAmount > 0) {
                        hue += sampleNoise(mediumNoise, x + 37, y + 71) * colorAmount * 0.008 * protection;
                        saturation += sampleNoise(fineNoise, x + 91, y + 19) * colorAmount * 0.025 * protection;
                        hue = (hue % 1 + 1) % 1;
                        saturation = clamp(saturation, 0, 1);
                    }
                    [r, g, b] = hslToRgb(hue, saturation, lightness);
                } else {
                    r += luminanceNoise; g += luminanceNoise; b += luminanceNoise;
                }

                if (chromaAmount > 0) {
                    const speck = () => gaussian(random) * chromaAmount * 2 * protection;
                    const first = speck();
                    r += first;
                    g += gray ? first : speck();
                    b += gray ? first : speck();
                }

                output[i] = r0 + (r - r0) * blend;
                output[i + 1] = g0 + (g - g0) * blend;
                output[i + 2] = b0 + (b - b0) * blend;
            }
        }

        processed = new ImageData(output, w, h);
        processedCtx.putImageData(processed, 0, 0);
        $('download').disabled = false;
        setStatus(`${w.toLocaleString('en')} × ${h.toLocaleString('en')} px`);
    }

    function update() {
        for (const id of sliders) $(id + 'Val').textContent = controls[id].value;
        document.querySelectorAll('[data-preset]').forEach(button => {
            const preset = presets[button.dataset.preset];
            button.setAttribute('aria-pressed', String(sliders.every(id => Number(controls[id].value) === preset[id])));
        });
        if (original && !frame) frame = requestAnimationFrame(process);
    }

    function setStatus(text, tone = '') {
        status.textContent = text;
        status.dataset.tone = tone;
    }

    function updateComparison() {
        comparison.style.setProperty('--split', comparisonSlider.value + '%');
        comparison.classList.toggle('off', !$('preview').checked);
    }

    /* ---------- Open, drop, paste ---------- */

    function loadImageFile(file) {
        if (!file) return;
        if (!file.type.startsWith('image/')) return setStatus(`${file.name} is not an image.`, 'error');
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            const { naturalWidth: w, naturalHeight: h } = img;
            originalCanvas.width = processedCanvas.width = w;
            originalCanvas.height = processedCanvas.height = h;
            originalCtx.drawImage(img, 0, 0);
            original = originalCtx.getImageData(0, 0, w, h);
            fileName = file.name.replace(/\.[^.]+$/, '') || 'image';
            comparison.style.setProperty('--aspect', w / h);
            comparison.hidden = false;
            $('empty').hidden = true;
            URL.revokeObjectURL(url);
            setStatus('Working…');
            update();
        };
        img.onerror = () => {
            URL.revokeObjectURL(url);
            setStatus(`Could not open ${file.name}. Try a PNG, JPEG or WebP.`, 'error');
        };
        img.src = url;
    }

    $('file').addEventListener('change', event => {
        loadImageFile(event.target.files[0]);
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
        loadImageFile(event.dataTransfer.files[0]);
    });
    window.addEventListener('paste', event => {
        const item = [...(event.clipboardData?.items || [])].find(entry => entry.type.startsWith('image/'));
        if (item) loadImageFile(item.getAsFile());
    });

    /* ---------- Controls ---------- */

    Object.values(controls).forEach(input => input.addEventListener('input', update));
    comparisonSlider.addEventListener('input', updateComparison);
    $('preview').addEventListener('change', updateComparison);

    function applyValues(values) {
        for (const [id, value] of Object.entries(values)) controls[id].value = value;
        update();
    }

    document.querySelectorAll('[data-preset]').forEach(button => {
        button.addEventListener('click', () => applyValues(presets[button.dataset.preset]));
    });
    $('randomSeed').addEventListener('click', () => applyValues({ seed: Math.floor(Math.random() * 999999999) }));
    $('reset').addEventListener('click', () => {
        controls.localColor.checked = controls.edgeProtect.checked = $('preview').checked = true;
        controls.monochrome.checked = false;
        comparisonSlider.value = 50;
        applyValues({ ...defaults, seed: 48291 });
        updateComparison();
    });

    $('download').addEventListener('click', () => {
        if (frame) {
            cancelAnimationFrame(frame);
            process();
        }
        processedCanvas.toBlob(blob => {
            if (!blob) return setStatus('Could not create the PNG.', 'error');
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = fileName === 'image' ? 'naturalized-image.png' : `${fileName}-naturalized.png`;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        }, 'image/png');
    });

    update();
})();
