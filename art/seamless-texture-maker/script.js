const canvas = document.getElementById('main-canvas');
const ctx = canvas.getContext('2d');
const container = document.getElementById('three-container');
const shapeButtons = document.querySelectorAll('.shape-btn');
const exportButton = document.querySelector('.btn-exp');
const tileScale = document.getElementById('tile-scale');
let fullResImg = null;
let THREE;
let scene, camera, renderer, mesh, material, texture;
let selectedShape = 'plane';

if (window.registerDashboardThemeSync) window.registerDashboardThemeSync();

async function init3D() {
    try {
        THREE = await import('../../shared/libs/three-0.170.0/build/three.module.min.js');
        renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
        const status = document.getElementById('preview-status');
        status.textContent = '3D preview is unavailable. You can still edit and download your texture.';
        status.hidden = false;
        shapeButtons.forEach(button => { button.disabled = true; });
        return;
    }
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1000);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    container.appendChild(renderer.domElement);
    new ResizeObserver(([entry]) => {
        const { width, height } = entry.contentRect;
        if (!width || !height) return;
        renderer.setSize(width, height);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
    }).observe(container);

    material = new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    setShape(selectedShape);

    const light = new THREE.DirectionalLight(0xffffff, 1);
    light.position.set(5, 5, 5);
    scene.add(light);
    scene.add(new THREE.AmbientLight(0x404040, 2));
    camera.position.z = 3.5;

    function animate() {
        requestAnimationFrame(animate);
        if(mesh) mesh.rotation.y += 0.003;
        renderer.render(scene, camera);
    }
    updatePreviewTexture();
    animate();
}

function setShape(type) {
    selectedShape = type;
    shapeButtons.forEach(button => {
        const selected = button.dataset.shape === type;
        button.classList.toggle('active', selected);
        button.setAttribute('aria-pressed', String(selected));
    });
    if (!scene) return;
    if (mesh) {
        scene.remove(mesh);
        mesh.geometry.dispose();
    }
    let geo;
    if (type === 'sphere') geo = new THREE.SphereGeometry(1, 64, 64);
    else if (type === 'box') geo = new THREE.BoxGeometry(1.2, 1.2, 1.2);
    else geo = new THREE.PlaneGeometry(2.5, 2.5);
    mesh = new THREE.Mesh(geo, material);
    scene.add(mesh);
}

document.querySelectorAll('#mask-type, #softness, #jitter').forEach(el => el.addEventListener('input', update));
tileScale.addEventListener('input', () => {
    const scale = Number(tileScale.value);
    document.getElementById('tile-val').textContent = `${scale}x${scale}`;
    texture?.repeat.set(scale, scale);
});
shapeButtons.forEach(button => button.addEventListener('click', () => setShape(button.dataset.shape)));
exportButton.addEventListener('click', download);

function loadImageFile(file) {
    if (!file || !String(file.type || '').startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => { fullResImg = img; update(); };
        img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
}

function updatePreviewTexture() {
    if (!material || !fullResImg) return;
    if (!texture) {
        texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.setScalar(Number(tileScale.value));
        material.map = texture;
        material.needsUpdate = true;
    }
    texture.needsUpdate = true;
}

function update() {
    const maskType = document.getElementById('mask-type').value;
    const soft = parseInt(document.getElementById('softness').value);
    const jit = parseInt(document.getElementById('jitter').value);

    document.getElementById('soft-val').innerText = soft + 'px';
    document.getElementById('jit-val').innerText = jit + '%';

    if (!fullResImg) return;
    exportButton.disabled = false;
    const w = fullResImg.width;
    const h = fullResImg.height;
    if (canvas.width !== w || canvas.height !== h) {
        texture?.dispose();
        texture = null;
        canvas.width = w;
        canvas.height = h;
    }

    ctx.clearRect(0, 0, w, h);

    if (maskType === 'mirror') {
        ctx.save();
        ctx.scale(0.5, 0.5);
        ctx.drawImage(fullResImg, 0, 0);
        ctx.scale(-1, 1); ctx.drawImage(fullResImg, -2*w, 0);
        ctx.scale(1, -1); ctx.drawImage(fullResImg, -2*w, -2*h);
        ctx.scale(-1, 1); ctx.drawImage(fullResImg, 0, -2*h);
        ctx.restore();
    } else {
        // Quad Stitch
        ctx.drawImage(fullResImg, w/2, h/2, w/2, h/2, 0, 0, w/2, h/2);
        ctx.drawImage(fullResImg, 0, h/2, w/2, h/2, w/2, 0, w/2, h/2);
        ctx.drawImage(fullResImg, w/2, 0, w/2, h/2, 0, h/2, w/2, h/2);
        ctx.drawImage(fullResImg, 0, 0, w/2, h/2, w/2, h/2, w/2, h/2);

        if (soft === 0) {
            updatePreviewTexture();
            return;
        }
        const mask = document.createElement('canvas');
        mask.width = w; mask.height = h;
        const mCtx = mask.getContext('2d');

        if (maskType === 'noise') {
            // Generate Organic Noise Mask
            for(let i=0; i< (soft * 10); i++) {
                mCtx.fillStyle = `rgba(0,0,0,${Math.random() * 0.15})`;
                const x = (w/2 - soft) + Math.random() * (soft * 2);
                const y = Math.random() * h;
                mCtx.beginPath(); mCtx.arc(x, y, Math.random() * 20, 0, Math.PI*2); mCtx.fill();
                
                const x2 = Math.random() * w;
                const y2 = (h/2 - soft) + Math.random() * (soft * 2);
                mCtx.beginPath(); mCtx.arc(x2, y2, Math.random() * 20, 0, Math.PI*2); mCtx.fill();
            }
        } else {
            const gV = mCtx.createLinearGradient(w/2 - soft, 0, w/2 + soft, 0);
            gV.addColorStop(0, 'transparent'); gV.addColorStop(0.5, 'black'); gV.addColorStop(1, 'transparent');
            mCtx.fillStyle = gV; mCtx.fillRect(0,0,w,h);
            const gH = mCtx.createLinearGradient(0, h/2 - soft, 0, h/2 + soft);
            gH.addColorStop(0, 'transparent'); gH.addColorStop(0.5, 'black'); gH.addColorStop(1, 'transparent');
            mCtx.globalCompositeOperation = 'screen';
            mCtx.fillStyle = gH; mCtx.fillRect(0,0,w,h);
        }

        const temp = document.createElement('canvas');
        temp.width = w; temp.height = h;
        const tCtx = temp.getContext('2d');
        
        // Apply Jitter to the center patch
        if (jit > 0) tCtx.filter = `hue-rotate(${jit}deg) saturate(${100+jit}%)`;
        tCtx.drawImage(fullResImg, 0, 0);
        tCtx.globalCompositeOperation = 'destination-in';
        tCtx.drawImage(mask, 0, 0);

        ctx.drawImage(temp, 0, 0);
    }

    updatePreviewTexture();
}

function download() {
    if(!fullResImg) return;
    const link = document.createElement('a');
    link.download = 'seamless_v8_organic.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
}

function describeCurrentAsset() {
    if (!fullResImg || !canvas.width || !canvas.height) return null;
    const dataUrl = canvas.toDataURL('image/png');
    return {
        kind: 'image',
        title: 'Seamless Texture',
        fileName: 'seamless-texture.png',
        mimeType: 'image/png',
        dataUrl,
        width: canvas.width,
        height: canvas.height,
        previewKind: 'image',
        previewUrl: dataUrl,
        sourceDetail: 'Processed seamless texture tile.',
        metadata: { sourceTool: 'seamless-texture-maker' }
    };
}

window.__urageToolDescribeCurrentAsset = describeCurrentAsset;
window.__urageToolDescribeCurrentAssets = () => {
    const descriptor = describeCurrentAsset();
    return descriptor ? [descriptor] : [];
};

window.addEventListener('message', event => {
    const message = event && event.data ? event.data : null;
    if (!message || message.source !== 'urage-dashboard') return;
    if (message.type === 'tool:theme' && window.registerDashboardThemeSync) return;
    if (message.type !== 'tool:load-asset') return;
    const payload = message.payload || {};
    const source = String(payload.dataUrl || payload.imageUrl || payload.previewImageUrl || '').trim();
    if (!source) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => { fullResImg = img; update(); };
    img.src = source;
});

document.getElementById('img-upload').onchange = (e) => loadImageFile(e.target.files[0]);
init3D();
