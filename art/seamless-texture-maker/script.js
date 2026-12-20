import { makeSeamless, tileAxes } from './texture.js';

const $ = id => document.getElementById(id);
const canvas = $('main-canvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
const scratch = document.createElement('canvas');
const repeatCanvas = $('repeat-canvas');
const originalCanvas = $('original-canvas');
const container = $('three-container');
const status = $('preview-status');
const shapeButtons = [...document.querySelectorAll('[data-shape]')];
const viewButtons = [...document.querySelectorAll('button[data-view]')];
const axisHelp = {
    both: 'Match left/right and top/bottom edges.',
    x: 'Match left and right edges.',
    y: 'Match top and bottom edges.'
};
const imageInfo = $('source-info');
const stage = $('stage');
const wide = matchMedia('(min-width: 1100px)');
const rotate = $('rotate-preview');
let source;
let sourceName = '';
let loadVersion = 0;
let imageFrame = 0;
let selectedView = 'output';
let selectedShape = 'plane';
let previewStarted = false;
let threeFrame = 0;
let previousTime = 0;
let spin = 0;
let THREE, scene, camera, renderer, mesh, material, texture;

window.registerDashboardThemeSync?.();

function getSettings() {
    return {
        axis: document.querySelector('[name="seam-axis"]:checked').value,
        method: $('mask-type').value,
        softness: Number($('softness').value),
        hue: Number($('jitter').value)
    };
}

function repeats() {
    const { x, y } = tileAxes[getSettings().axis];
    const count = Number($('tile-scale').value);
    return [x ? count : 1, y ? count : 1];
}

function updateControls() {
    const { axis, method, softness, hue } = getSettings();
    $('axis-help').textContent = axisHelp[axis];
    $('blend-controls').hidden = method === 'mirror';
    $('soft-val').value = softness + ' px';
    $('jit-val').value = hue + '°';
    $('tile-val').value = repeats().join(' × ');
}

function sizeCanvas(target, width, height) {
    target.width = width;
    target.height = height;
    target.style.setProperty('--aspect', width / height);
    target.classList.toggle('pixels', Math.max(width, height) <= 256);
}

function updateViews() {
    const ready = Boolean(source);
    $('preview-empty').hidden = ready;
    stage.dataset.view = selectedView;
    canvas.hidden = !ready || selectedView === 'repeat' || selectedView === 'original';
    repeatCanvas.hidden = !ready || selectedView !== 'repeat';
    originalCanvas.hidden = !ready || selectedView !== 'original';

    if (!ready) return;
    if (selectedView === 'repeat') {
        const [x, y] = repeats();
        const scale = Math.min(1, 1280 / (canvas.width * x), 960 / (canvas.height * y));
        const width = Math.max(1, Math.floor(canvas.width * scale));
        const height = Math.max(1, Math.floor(canvas.height * scale));
        if (repeatCanvas.width !== width * x || repeatCanvas.height !== height * y) {
            sizeCanvas(repeatCanvas, width * x, height * y);
        }
        const context = repeatCanvas.getContext('2d');
        context.clearRect(0, 0, repeatCanvas.width, repeatCanvas.height);
        for (let row = 0; row < y; row++) {
            for (let column = 0; column < x; column++) {
                context.drawImage(canvas, column * width, row * height, width, height);
            }
        }
    }
}

function updateOutput() {
    imageFrame = 0;
    if (!source) return;
    const width = source.naturalWidth;
    const height = source.naturalHeight;
    if (canvas.width !== width || canvas.height !== height) {
        texture?.dispose();
        texture = null;
        sizeCanvas(canvas, width, height);
    }
    makeSeamless(ctx, source, getSettings(), scratch);
    $('download-texture').disabled = false;
    if (renderer) updatePreviewTexture(true);
    updateViews();
}

function scheduleOutput() {
    updateControls();
    if (!imageFrame) imageFrame = requestAnimationFrame(updateOutput);
}

function flushOutput() {
    if (!imageFrame) return;
    cancelAnimationFrame(imageFrame);
    updateOutput();
}

function request3DFrame() {
    if (renderer && !threeFrame) threeFrame = requestAnimationFrame(draw3D);
}

function draw3D(time) {
    threeFrame = 0;
    if (rotate.checked && mesh && previousTime) {
        spin += Math.min(50, time - previousTime) * 0.00035;
        // A plane only swings, so it never shows its edge.
        mesh.rotation.y = selectedShape === 'plane' ? Math.sin(spin * 2) * 0.7 : spin;
    }
    previousTime = time;
    renderer.render(scene, camera);
    if (rotate.checked) request3DFrame();
}

async function init3D() {
    if (previewStarted) return;
    previewStarted = true;
    try {
        THREE = await import('../../shared/libs/three-0.170.0/build/three.module.min.js');
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
        status.textContent = 'The 3D preview needs WebGL, which is off here. Use Repeat instead.';
        status.hidden = false;
        shapeButtons.forEach(button => { button.disabled = true; });
        rotate.disabled = true;
        return;
    }
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.domElement.setAttribute('aria-label', '3D preview');
    container.appendChild(renderer.domElement);
    new ResizeObserver(([entry]) => {
        const { width, height } = entry.contentRect;
        if (!width || !height) return;
        renderer.setSize(width, height);
        camera.aspect = width / height;
        camera.position.z = 3.4 / Math.min(1, camera.aspect);
        camera.updateProjectionMatrix();
        request3DFrame();
    }).observe(container);
    material = new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true });
    const key = new THREE.DirectionalLight(0xffffff, 1.25);
    key.position.set(-3, 4, 5);
    scene.add(key, new THREE.AmbientLight(0xffffff, 1.35));
    setShape(selectedShape);
    updatePreviewTexture(true);
}

function setShape(shape) {
    selectedShape = shape;
    shapeButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.shape === shape)));
    if (!scene) return;
    if (mesh) {
        scene.remove(mesh);
        mesh.geometry.dispose();
    }
    let geometry;
    if (shape === 'sphere') geometry = new THREE.SphereGeometry(1, 48, 36);
    else if (shape === 'box') geometry = new THREE.BoxGeometry(1.4, 1.4, 1.4);
    else geometry = new THREE.PlaneGeometry(2.3, 2.3);
    mesh = new THREE.Mesh(geometry, material);
    if (shape === 'box') mesh.rotation.x = 0.25;
    scene.add(mesh);
    updatePreviewTexture();
}

function updatePreviewTexture(updatePixels = false) {
    if (!material || !source) return;
    if (!texture) {
        texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        material.map = texture;
        material.needsUpdate = true;
    }
    const { x, y } = tileAxes[getSettings().axis];
    const wrapS = x ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    const wrapT = y ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    if (updatePixels || texture.wrapS !== wrapS || texture.wrapT !== wrapT) texture.needsUpdate = true;
    texture.wrapS = wrapS;
    texture.wrapT = wrapT;
    const [across, down] = repeats();
    texture.repeat.set(across, down);
    if (mesh && selectedShape === 'plane') {
        const aspect = canvas.width * across / (canvas.height * down);
        mesh.scale.set(Math.min(1, aspect), Math.min(1, 1 / aspect), 1);
    }
    request3DFrame();
}

function setInfo(text, tone = '') {
    imageInfo.textContent = text;
    imageInfo.dataset.tone = tone;
}

async function loadImage(url, name, isObjectUrl = false) {
    const version = ++loadVersion;
    setInfo('Loading…');
    try {
        const image = new Image();
        image.crossOrigin = 'anonymous';
        image.src = url;
        await image.decode();
        if (version !== loadVersion) return;
        source = image;
        sourceName = name || '';
        setInfo(image.naturalWidth + ' × ' + image.naturalHeight + ' px');
        imageInfo.title = sourceName;
        const scale = Math.min(1, 1280 / image.naturalWidth, 960 / image.naturalHeight);
        sizeCanvas(originalCanvas, Math.max(1, Math.round(image.naturalWidth * scale)), Math.max(1, Math.round(image.naturalHeight * scale)));
        originalCanvas.getContext('2d').drawImage(image, 0, 0, originalCanvas.width, originalCanvas.height);
        scheduleOutput();
        void init3D();
    } catch {
        if (version === loadVersion) setInfo('Could not open this image. Try a PNG, JPEG or WebP.', 'error');
    } finally {
        if (isObjectUrl) URL.revokeObjectURL(url);
    }
}

function loadFile(file) {
    if (!file) return;
    void loadImage(URL.createObjectURL(file), file.name, true);
}

function fileName() {
    const base = sourceName.replace(/\.[^.]+$/, '').trim();
    const { axis } = getSettings();
    return (base ? base + '-' : '') + 'seamless' + (axis === 'both' ? '' : '-' + axis) + '.png';
}

function download() {
    if (!source) return;
    flushOutput();
    const name = fileName();
    canvas.toBlob(blob => {
        if (!blob) {
            setInfo('Could not create the PNG.', 'error');
            return;
        }
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.download = name;
        link.href = url;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
}

function describeCurrentAsset() {
    if (!source) return null;
    flushOutput();
    const dataUrl = canvas.toDataURL('image/png');
    const { axis, method } = getSettings();
    return {
        kind: 'image',
        title: 'Seamless texture',
        fileName: fileName(),
        mimeType: 'image/png',
        dataUrl,
        width: canvas.width,
        height: canvas.height,
        previewKind: 'image',
        previewUrl: dataUrl,
        sourceDetail: axisHelp[axis],
        metadata: { sourceTool: 'seamless-texture-maker', axis, method }
    };
}

document.querySelectorAll('[name="seam-axis"], #mask-type, #softness, #jitter').forEach(input => {
    input.addEventListener('input', scheduleOutput);
});
$('tile-scale').addEventListener('input', () => {
    updateControls();
    updateViews();
    updatePreviewTexture();
});
shapeButtons.forEach(button => button.addEventListener('click', () => setShape(button.dataset.shape)));
function showView(view) {
    selectedView = view;
    viewButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.view === view)));
    flushOutput();
    updateViews();
}
viewButtons.forEach(button => button.addEventListener('click', () => showView(button.dataset.view)));
// Wide windows always show the 3D view, so its own tab is only there on small ones.
wide.addEventListener('change', () => { if (wide.matches && selectedView === '3d') showView('output'); });
rotate.checked = !matchMedia('(prefers-reduced-motion: reduce)').matches;
rotate.addEventListener('change', () => {
    previousTime = 0;
    request3DFrame();
});
$('download-texture').addEventListener('click', download);
$('img-upload').addEventListener('change', event => {
    loadFile(event.currentTarget.files[0]);
    event.currentTarget.value = '';
});
stage.addEventListener('dragover', event => {
    event.preventDefault();
    stage.classList.add('dragging');
});
stage.addEventListener('dragleave', () => stage.classList.remove('dragging'));
stage.addEventListener('drop', event => {
    event.preventDefault();
    stage.classList.remove('dragging');
    loadFile(event.dataTransfer.files[0]);
});
window.addEventListener('paste', event => {
    loadFile([...(event.clipboardData?.files || [])].find(file => file.type.startsWith('image/')));
});

window.__urageToolDescribeCurrentAsset = describeCurrentAsset;
window.__urageToolDescribeCurrentAssets = () => {
    const descriptor = describeCurrentAsset();
    return descriptor ? [descriptor] : [];
};

window.addEventListener('message', event => {
    const message = event.data;
    if (message?.source !== 'urage-dashboard' || message.type !== 'tool:load-asset') return;
    const payload = message.payload || {};
    const url = String(payload.dataUrl || payload.imageUrl || payload.previewImageUrl || '').trim();
    if (url) void loadImage(url, payload.fileName || '');
});

updateControls();
