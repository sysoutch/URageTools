const $ = id => document.getElementById(id);
const imgPreview = $('imgPreview');
const svgContainer = $('svgContainer');
const dlBtn = $('dlBtn');
const smoothSlider = $('smoothSlider');
const colorSlider = $('colorSlider');
const presetSelect = $('presetSelect');
const PRESETS = { default: [1, 16], posterized2: [0.5, 2], curvy: [3, 12] };

let currentSvgString = '';
let sourceName = '';
let traceRun = 0;

const svgName = () => (sourceName.replace(/\.[^.]+$/, '') || 'vector') + '.svg';

function setStatus(text, tone = '') {
    $('status').textContent = text;
    $('status').dataset.tone = tone;
}

async function loadImageSource(source, name = '') {
    const normalizedSource = String(source || '').trim();
    if (!normalizedSource) throw new Error('No image source was provided.');
    const image = new Image();
    image.src = normalizedSource;
    try {
        await image.decode();
    } catch {
        setStatus(`${name || 'This file'} could not be read as an image. Try a PNG, JPEG or WebP.`, 'error');
        throw new Error('Failed to load image.');
    }
    imgPreview.src = normalizedSource;
    await imgPreview.decode();
    sourceName = String(name || '');
    $('emptyState').hidden = true;
    $('compare').hidden = false;
    document.querySelectorAll('[data-view]').forEach(button => { button.disabled = false; });
    runConversion();
}

function loadFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => loadImageSource(reader.result, file.name).catch(() => {});
    reader.readAsDataURL(file);
}

$('fileInput').onchange = event => {
    loadFile(event.target.files[0]);
    event.target.value = '';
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

function showValues() {
    $('smoothVal').textContent = smoothSlider.value;
    $('colorVal').textContent = colorSlider.value;
}

for (const slider of [smoothSlider, colorSlider]) {
    slider.oninput = () => {
        showValues();
        presetSelect.value = Object.keys(PRESETS).find(name => PRESETS[name][0] === +smoothSlider.value && PRESETS[name][1] === +colorSlider.value) || 'custom';
    };
    slider.onchange = runConversion; // tracing is too slow for every step of a drag
}

presetSelect.onchange = () => {
    if (!PRESETS[presetSelect.value]) return;
    [smoothSlider.value, colorSlider.value] = PRESETS[presetSelect.value];
    showValues();
    runConversion();
};

document.querySelectorAll('button[data-view]').forEach(button => {
    button.onclick = () => {
        $('compare').dataset.view = button.dataset.view;
        document.querySelectorAll('button[data-view]').forEach(other => {
            other.classList.toggle('active', other === button);
            other.setAttribute('aria-pressed', String(other === button));
        });
    };
});

function runConversion() {
    if (!imgPreview.naturalWidth) return;
    const run = ++traceRun;
    dlBtn.disabled = true;
    svgContainer.classList.add('is-busy');
    setStatus('Tracing…');
    const options = {
        ltres: parseFloat(smoothSlider.value),
        qtres: parseFloat(smoothSlider.value),
        numberofcolors: parseInt(colorSlider.value, 10),
        pathomit: 8,
        blurradius: 0.5,
        strokewidth: 0.5,
        linefilter: true,
        viewbox: true
    };
    // Lets the page show the status first; the tracer blocks it.
    setTimeout(() => {
        if (run !== traceRun) return;
        try {
            const canvas = document.createElement('canvas');
            canvas.width = imgPreview.naturalWidth;
            canvas.height = imgPreview.naturalHeight;
            const context = canvas.getContext('2d');
            context.drawImage(imgPreview, 0, 0);
            currentSvgString = ImageTracer.imagedataToSVG(context.getImageData(0, 0, canvas.width, canvas.height), options);
            svgContainer.innerHTML = currentSvgString;
            const size = new Blob([currentSvgString]).size / 1024;
            const paths = svgContainer.querySelectorAll('path').length;
            setStatus(`${canvas.width} × ${canvas.height} px · ${paths.toLocaleString('en')} shapes · ${size < 1024 ? Math.ceil(size) + ' KB' : (size / 1024).toFixed(1) + ' MB'}`);
            dlBtn.disabled = false;
        } catch (error) {
            console.error('Tracing failed:', error);
            currentSvgString = '';
            svgContainer.replaceChildren();
            setStatus('This image could not be traced. Try a smaller one.', 'error');
        } finally {
            svgContainer.classList.remove('is-busy');
        }
    }, 50);
}

dlBtn.onclick = () => {
    const url = URL.createObjectURL(new Blob([currentSvgString], { type: 'image/svg+xml' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = svgName();
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus(`Downloaded ${svgName()}.`, 'success');
};

function describeCurrentAssets() {
    if (!currentSvgString) return [];
    const encodedSvg = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(currentSvgString)}`;
    const rasterPreview = imgPreview.src;
    return [
        {
            kind: 'file',
            title: svgName(),
            fileName: svgName(),
            mimeType: 'image/svg+xml',
            sourceUrl: encodedSvg,
            previewKind: 'image',
            previewUrl: rasterPreview || encodedSvg,
            metadata: {
                inferenceSource: 'image-to-svg-converter',
                outputType: 'svg'
            }
        },
        rasterPreview ? {
            kind: 'image',
            title: 'vectorized-preview.png',
            fileName: 'vectorized-preview.png',
            mimeType: 'image/png',
            sourceUrl: rasterPreview,
            previewKind: 'image',
            previewUrl: rasterPreview,
            metadata: {
                inferenceSource: 'image-to-svg-converter',
                outputType: 'preview'
            }
        } : null
    ].filter(Boolean);
}

if (window.registerDashboardToolBridge) {
    window.registerDashboardToolBridge({
        onLoadAsset: payload => loadImageSource(payload && (payload.dataUrl || payload.imageUrl || payload.previewImageUrl || payload.url), payload && (payload.imageFileName || payload.fileName)),
        onDescribeCurrentAssets: describeCurrentAssets,
        onExportImage: async () => {
            if (!currentSvgString) throw new Error('Convert an image first.');
            const encodedSvg = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(currentSvgString)}`;
            const image = await new Promise((resolve, reject) => {
                const node = new Image();
                node.onload = () => resolve(node);
                node.onerror = () => reject(new Error('Failed to rasterize SVG preview.'));
                node.src = encodedSvg;
            });
            const canvas = document.createElement('canvas');
            canvas.width = imgPreview.naturalWidth || image.naturalWidth || 1;
            canvas.height = imgPreview.naturalHeight || image.naturalHeight || 1;
            canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
            return {
                dataUrl: canvas.toDataURL('image/png'),
                fileName: 'vectorized-preview.png',
                width: canvas.width,
                height: canvas.height
            };
        }
    });
}
