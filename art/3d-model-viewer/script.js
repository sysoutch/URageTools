import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

const $ = id => document.getElementById(id);
const viewport = $('viewport');
const status = $('status');

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1000);
const sun = new THREE.DirectionalLight(0xffffff, 1.2);
const clay = new THREE.MeshStandardMaterial({ color: 0xb9b4ae, roughness: 0.75, side: THREE.DoubleSide });
let renderer, controls, grid, roomLight;
// The model sits centered inside this group, so it turns around its own middle.
let currentModel = null;
let modelHeight = 3;
let modelRadius = 2.4;
let currentDashboardAsset = null;
let displayMode = 'material';
let lightAngle = 0;
let hdrTexture = null;
let loadVersion = 0;
// null: keep what the model file says.
let metallic = null;
let roughness = null;

scene.add(new THREE.AmbientLight(0xffffff, 0.35), sun);
setupRenderer(true);
setupGrid();
setupInterface();
frameCamera();
new ResizeObserver(resize).observe(viewport);
new MutationObserver(setupGrid).observe(document.documentElement, { attributes: true, attributeFilter: ['data-dashboard-theme'] });
window.addEventListener('message', handleDashboardMessage);
animate();

function setupRenderer(antialias) {
    const old = renderer;
    renderer = new THREE.WebGLRenderer({ antialias, alpha: true, preserveDrawingBuffer: true });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = Number($('exposure').value);
    renderer.domElement.setAttribute('aria-label', '3D view: drag to turn, wheel to zoom');
    const target = controls?.target.clone();
    controls?.dispose();
    if (old) {
        old.domElement.remove();
        old.dispose();
    }
    viewport.prepend(renderer.domElement);
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    if (target) controls.target.copy(target);
    roomLight = makeRoomLight();
    if (!hdrTexture) useRoomLight();
    resize();
}

// A soft gray room with two lamps, so metal has something to reflect.
function makeRoomLight() {
    const room = new THREE.Scene();
    const panel = (color, size, position, side = THREE.FrontSide) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial({ color, side }));
        mesh.position.set(...position);
        room.add(mesh);
    };
    panel(new THREE.Color(0.45, 0.45, 0.47), [20, 12, 20], [0, 4, 0], THREE.BackSide);
    panel(new THREE.Color(7, 7, 7), [8, 0.2, 6], [2, 9.5, 1]);
    panel(new THREE.Color(4, 4, 4.4), [0.2, 5, 7], [-9.5, 4, 0]);
    const generator = new THREE.PMREMGenerator(renderer);
    const texture = generator.fromScene(room, 0.04).texture;
    generator.dispose();
    return texture;
}

function useRoomLight() {
    scene.environment = roomLight;
    scene.environmentIntensity = 0.7;
    scene.background = null;
}

function setupGrid() {
    const visible = grid ? grid.visible : true;
    if (grid) {
        scene.remove(grid);
        grid.dispose();
    }
    const light = document.documentElement.getAttribute('data-dashboard-theme') === 'light';
    grid = new THREE.GridHelper(20, 40, light ? 0x8a96a8 : 0x6b625d, light ? 0xc6cedb : 0x37302e);
    grid.material.toneMapped = false;
    grid.visible = visible;
    scene.add(grid);
}

function resize() {
    const { clientWidth: width, clientHeight: height } = viewport;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2) * Number($('resolution-slider').value) / 100);
    renderer.setSize(width, height);
    renderer.render(scene, camera);
}

function frameCamera() {
    controls.target.set(0, currentModel ? modelHeight / 2 : 0, 0);
    // Far enough that the whole model fits, also in a tall window.
    const distance = modelRadius * 1.08 / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.min(1, camera.aspect);
    camera.position.set(0.62, 0.42, 0.66).normalize().multiplyScalar(distance).add(controls.target);
    controls.update();
}

function setStatus(text, tone = '') {
    status.textContent = text;
    status.dataset.tone = tone;
}

function setupInterface() {
    $('file-input').onchange = event => { openFile(event.target.files[0]); event.target.value = ''; };
    $('hdr-input').onchange = event => { loadHDR(event.target.files[0]); event.target.value = ''; };

    const dragging = on => viewport.classList.toggle('dragging', on);
    for (const zone of [viewport, $('drop-zone'), $('hdr-zone')]) {
        zone.addEventListener('dragover', event => { event.preventDefault(); dragging(true); });
        zone.addEventListener('dragleave', () => dragging(false));
        zone.addEventListener('drop', event => {
            event.preventDefault();
            dragging(false);
            if (zone.id === 'hdr-zone') loadHDR(event.dataTransfer.files[0]);
            else openFile(event.dataTransfer.files[0]);
        });
    }

    const slider = (id, text, apply) => {
        $(id).oninput = () => {
            const value = Number($(id).value);
            $(id.replace('-slider', '') + '-value').textContent = text(value);
            apply(value);
        };
    };
    const two = value => value.toFixed(2);

    slider('metallic-slider', two, value => { metallic = value; updateMaterial(); });
    slider('roughness-slider', two, value => { roughness = value; updateMaterial(); });
    slider('light-angle-slider', value => value + '°', value => { lightAngle = value * Math.PI / 180; });
    slider('light-intensity-slider', two, value => { sun.intensity = value; });
    slider('exposure', two, value => { renderer.toneMappingExposure = value; });
    slider('fov-slider', value => value + '°', value => { camera.fov = value; camera.updateProjectionMatrix(); });
    slider('near-slider', two, value => { camera.near = value; camera.updateProjectionMatrix(); });
    slider('far-slider', String, value => { camera.far = value; camera.updateProjectionMatrix(); });
    slider('resolution-slider', value => value + '%', resize);

    $('flat-shading-slider').onchange = updateMaterial;
    $('aa-slider').onchange = event => setupRenderer(event.target.checked);
    $('reset-material').onclick = () => {
        metallic = roughness = null;
        $('flat-shading-slider').checked = false;
        $('metallic-value').textContent = $('roughness-value').textContent = 'From model';
        updateMaterial();
    };

    $('hdr-remove').onclick = () => {
        hdrTexture?.dispose();
        hdrTexture = null;
        useRoomLight();
        $('hdr-name').textContent = 'Open an HDR background';
        $('hdr-remove').hidden = true;
    };

    for (const mode of ['material', 'solid', 'wireframe']) {
        $(mode + '-mode').onclick = () => {
            displayMode = mode;
            for (const name of ['material', 'solid', 'wireframe']) $(name + '-mode').setAttribute('aria-pressed', String(name === mode));
            updateMaterial();
        };
    }

    const zoom = factor => { camera.position.sub(controls.target).multiplyScalar(factor).add(controls.target); };
    $('zoom-in').onclick = () => zoom(0.9);
    $('zoom-out').onclick = () => zoom(1.1);
    $('reset-cam').onclick = frameCamera;
    $('toggle-grid').onclick = () => {
        grid.visible = !grid.visible;
        $('toggle-grid').setAttribute('aria-pressed', String(grid.visible));
    };
    $('download-img').onclick = () => {
        renderer.render(scene, camera);
        const link = document.createElement('a');
        link.download = 'urage-render.png';
        link.href = renderer.domElement.toDataURL('image/png');
        link.click();
    };

    buildAxes();
    $('rotate').onclick = () => move('rotation', 'y', 15);
    $('reset-place').onclick = () => {
        currentModel.position.set(0, modelHeight / 2, 0);
        currentModel.rotation.set(0, 0, 0);
        updateAxes();
    };
}

function buildAxes() {
    const button = (kind, axis, amount) => {
        const label = `${kind === 'position' ? 'Move' : 'Turn'} ${axis.toUpperCase()} ${amount < 0 ? 'back' : 'forward'}`;
        const id = `${kind === 'position' ? 'position' : 'rotate'}-${axis}${amount < 0 ? '-back' : ''}`;
        return `<button class="small icon" type="button" id="${id}" data-kind="${kind}" data-axis="${axis}" data-amount="${amount}" aria-label="${label}" title="${label}" disabled><i class="bi bi-${amount < 0 ? 'dash' : 'plus'}-lg" aria-hidden="true"></i></button>`;
    };
    const stepper = (kind, axis, amount) => `<div class="viewer-step">${button(kind, axis, -amount)}<output id="${kind}-${axis}-value"></output>${button(kind, axis, amount)}</div>`;
    $('axes').innerHTML = '<span></span><span>Move</span><span>Turn</span>' + ['x', 'y', 'z'].map(axis =>
        `<span>${axis.toUpperCase()}</span>${stepper('position', axis, 0.5)}${stepper('rotation', axis, 15)}`).join('');
    $('axes').onclick = event => {
        const hit = event.target.closest('button');
        if (hit) move(hit.dataset.kind, hit.dataset.axis, Number(hit.dataset.amount));
    };
    updateAxes();
}

function move(kind, axis, amount) {
    if (!currentModel) return;
    currentModel[kind][axis] += kind === 'rotation' ? THREE.MathUtils.degToRad(amount) : amount;
    updateAxes();
}

function updateAxes() {
    for (const axis of ['x', 'y', 'z']) {
        const offset = currentModel ? currentModel.position[axis] - (axis === 'y' ? modelHeight / 2 : 0) : 0;
        const degrees = currentModel ? Math.round(THREE.MathUtils.radToDeg(currentModel.rotation[axis])) % 360 : 0;
        $(`position-${axis}-value`).textContent = (Math.round(offset * 10) / 10 || 0).toFixed(1);
        $(`rotation-${axis}-value`).textContent = (degrees || 0) + '°';
    }
    document.querySelectorAll('#axes button, #rotate, #reset-place, #download-img').forEach(button => { button.disabled = !currentModel; });
}

function toStandard(material) {
    if (!material.isMeshPhongMaterial && !material.isMeshLambertMaterial) return material;
    const { name, color, map, normalMap, transparent, opacity, vertexColors } = material;
    return new THREE.MeshStandardMaterial({ name, color, map, normalMap, transparent, opacity, vertexColors, side: THREE.DoubleSide, metalness: 0, roughness: 0.7 });
}

function updateMaterial() {
    const flat = $('flat-shading-slider').checked;
    $('reset-material').disabled = metallic === null && roughness === null && !flat;
    const apply = (material, own) => {
        material.flatShading = flat || own.flatShading;
        material.wireframe = displayMode === 'wireframe' || own.wireframe;
        if ('metalness' in material) material.metalness = metallic ?? own.metalness;
        if ('roughness' in material) material.roughness = roughness ?? own.roughness;
        material.needsUpdate = true;
    };
    apply(clay, { metalness: 0, roughness: 0.75, flatShading: false, wireframe: false });
    currentModel?.traverse(child => {
        if (!child.isMesh) return;
        const own = child.userData.material;
        [].concat(own).forEach(material => apply(material, material.userData.own));
        child.material = displayMode !== 'solid' ? own : Array.isArray(own) ? own.map(() => clay) : clay;
    });
}

function openFile(file) {
    if (!file) return;
    if (/\.hdr$/i.test(file.name)) return loadHDR(file);
    loadModel(file, () => setCurrentDashboardAsset(null));
}

async function loadModel(file, onLoaded) {
    const version = ++loadVersion;
    const ext = file.name.split('.').pop().toLowerCase();
    if (!['glb', 'gltf', 'obj'].includes(ext)) {
        $('loading').hidden = true;
        setStatus(`${file.name} is not a GLB, GLTF or OBJ model.`, 'error');
        return;
    }
    $('loading').hidden = false;
    const url = URL.createObjectURL(file);
    try {
        const result = await (ext === 'obj' ? new OBJLoader() : new GLTFLoader()).loadAsync(url);
        if (version !== loadVersion) return;
        showModel(result.scene || result, file.name);
        onLoaded?.();
    } catch (error) {
        console.warn(error);
        if (version === loadVersion) {
            setStatus(ext === 'gltf'
                ? `Could not open ${file.name}. If it needs other files, save the model as GLB first.`
                : `Could not open ${file.name}. The file may be damaged.`, 'error');
        }
    } finally {
        URL.revokeObjectURL(url);
        if (version === loadVersion) $('loading').hidden = true;
    }
}

function showModel(model, name) {
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const longest = Math.max(size.x, size.y, size.z);
    if (!(longest > 0) || !Number.isFinite(longest)) throw new Error('The model is empty.');

    let triangles = 0;
    model.traverse(child => {
        if (!child.isMesh) return;
        child.material = Array.isArray(child.material) ? child.material.map(toStandard) : toStandard(child.material);
        child.userData.material = child.material;
        for (const material of [].concat(child.material)) {
            const { metalness, roughness: rough, flatShading, wireframe } = material;
            material.userData.own ??= { metalness, roughness: rough, flatShading, wireframe };
        }
        triangles += (child.geometry.index || child.geometry.attributes.position).count / 3;
    });

    if (currentModel) {
        scene.remove(currentModel);
        currentModel.traverse(child => {
            child.geometry?.dispose();
            [].concat(child.userData.material || []).forEach(material => material.dispose());
        });
    }
    const scale = 3 / longest;
    model.scale.multiplyScalar(scale);
    model.position.sub(box.getCenter(new THREE.Vector3())).multiplyScalar(scale);
    modelHeight = size.y * scale;
    modelRadius = size.length() * scale / 2;
    currentModel = new THREE.Group();
    currentModel.add(model);
    currentModel.position.y = modelHeight / 2; // Stand on the floor.
    scene.add(currentModel);

    $('empty').hidden = true;
    updateMaterial();
    updateAxes();
    frameCamera();
    setStatus(`${Math.round(triangles).toLocaleString('en')} triangles, ${name}`);
    status.title = name;
}

function loadModelFromUrl(modelUrl, fileName) {
    $('loading').hidden = false;
    fetch(modelUrl, { cache: 'no-store' })
        .then(response => {
            if (!response.ok) throw new Error(`Failed to fetch model (${response.status}).`);
            return response.blob();
        })
        .then(blob => loadModel(new File([blob], fileName, { type: blob.type || 'application/octet-stream' })))
        .catch(error => {
            console.warn(error);
            $('loading').hidden = true;
            setStatus('Could not load the model from the dashboard. Send it again.', 'error');
        });
}

function setCurrentDashboardAsset(payload) {
    const modelUrl = String(payload?.modelUrl || payload?.url || '').trim();
    currentDashboardAsset = modelUrl ? {
        kind: 'model3d',
        modelUrl,
        modelFileName: String(payload.modelFileName || payload.fileName || '').trim() || 'dashboard-model.glb',
        previewImageUrl: String(payload.previewImageUrl || '').trim(),
        previewFileName: String(payload.previewFileName || '').trim(),
        prompt: String(payload.prompt || '').trim(),
        metadata: payload.metadata && typeof payload.metadata === 'object' ? payload.metadata : {}
    } : null;
    window.__urageThreeModelViewerCurrentAsset = currentDashboardAsset && { ...currentDashboardAsset };
}

function loadAssetPayload(payload) {
    if (!String(payload?.modelUrl || payload?.url || '').trim()) return;
    setCurrentDashboardAsset(payload);
    loadModelFromUrl(currentDashboardAsset.modelUrl, currentDashboardAsset.modelFileName);
}

function handleDashboardMessage(event) {
    const message = event?.data;
    if (message?.source !== 'urage-dashboard') return;
    if (message.type === 'tool:theme') window.applyDashboardThemeVars?.(message.payload?.theme || 'fire');
    if (message.type === 'tool:load-asset' && String(message.payload?.kind || '').trim() === 'model3d') loadAssetPayload(message.payload);
}

window.__threeModelViewerLoadAssetPayload = loadAssetPayload;
window.__urageToolDescribeCurrentAsset = () => currentDashboardAsset ? { ...currentDashboardAsset } : null;

async function loadHDR(file) {
    if (!file) return;
    if (!/\.hdr$/i.test(file.name)) {
        setStatus(`${file.name} is not an HDR file. Choose a file that ends in .hdr.`, 'error');
        return;
    }
    $('loading').hidden = false;
    const url = URL.createObjectURL(file);
    try {
        const texture = await new RGBELoader().loadAsync(url);
        texture.mapping = THREE.EquirectangularReflectionMapping;
        hdrTexture?.dispose();
        hdrTexture = texture;
        scene.environment = scene.background = texture;
        scene.environmentIntensity = 1;
        $('hdr-name').textContent = $('hdr-zone').title = file.name;
        $('hdr-remove').hidden = false;
        setStatus(`Background: ${file.name}`);
    } catch (error) {
        console.warn(error);
        setStatus(`Could not open ${file.name}. The file may be damaged.`, 'error');
    } finally {
        URL.revokeObjectURL(url);
        $('loading').hidden = true;
    }
}

function animate() {
    requestAnimationFrame(animate);
    controls.update();
    sun.position.set(Math.sin(lightAngle) * 10, 10, Math.cos(lightAngle) * 10);
    renderer.render(scene, camera);
}
