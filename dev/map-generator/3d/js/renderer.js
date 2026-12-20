import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { cloneAssetObject, getPropModels, getTileModel } from "./model-assets.js";
import { palettes } from "./state.js";

const rendererState = {
  renderer: null,
  scene: null,
  camera: null,
  cameraKind: "",
  mapRoot: null,
  lights: null,
  canvas: null
};

function makeColor(hex) {
  return new THREE.Color(hex || "#ffffff");
}

function makeMaterial(color, roughness) {
  return new THREE.MeshStandardMaterial({
    color: makeColor(color),
    roughness: typeof roughness === "number" ? roughness : 0.72,
    metalness: 0.02
  });
}

function disposeObject(object) {
  object.traverse(child => {
    if (child.geometry) {
      child.geometry.dispose();
    }
    if (child.material) {
      if (Array.isArray(child.material)) {
        child.material.forEach(material => material.dispose());
      } else {
        child.material.dispose();
      }
    }
  });
}

function ensureRenderer(canvas) {
  if (rendererState.renderer && rendererState.canvas === canvas) {
    return rendererState;
  }
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x111827, 1.9);
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(8, 12, 7);
  key.castShadow = true;
  key.shadow.mapSize.set(1536, 1536);
  scene.add(hemi);
  scene.add(key);

  rendererState.renderer = renderer;
  rendererState.scene = scene;
  rendererState.camera = null;
  rendererState.cameraKind = "";
  rendererState.mapRoot = null;
  rendererState.lights = { hemi, key };
  rendererState.canvas = canvas;
  rendererState.controls = null;
  return rendererState;
}

function resizeRenderer(canvas) {
  const renderer = rendererState.renderer;
  const rect = canvas.getBoundingClientRect();
  // A hidden tab has no size yet; it still needs a picture for exports.
  const width = Math.floor(rect.width) || 1280;
  const height = Math.floor(rect.height) || 820;
  const needsResize = canvas.width !== Math.floor(width * renderer.getPixelRatio()) || canvas.height !== Math.floor(height * renderer.getPixelRatio());
  if (needsResize) {
    renderer.setSize(width, height, false);
  }
  return { width, height, aspect: width / Math.max(1, height) };
}

let _needsRender = false;
let _cameraMoved = false;
let _shown = null;

function ensureControls(camera) {
  if (rendererState._controlsInitialized || !rendererState.renderer || !camera) return null;
  const controls = new OrbitControls(camera, rendererState.renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.minDistance = 2;
  controls.maxDistance = 600;
  controls.target.set(0, 0, 0);
  controls.enablePan = true;
  controls.enabled = true;

  const onStart = () => { _cameraMoved = true; _needsRender = true; };
  const onEnd = () => { _needsRender = true; };
  controls.addEventListener("start", onStart);
  controls.addEventListener("end", onEnd);

  rendererState.controls = controls;
  rendererState._controlsInitialized = true;
  return controls;
}

function syncControlsToCamera(camera) {
  const controls = rendererState.controls;
  if (!controls || !camera) return;
  controls.object = camera;
  controls.update();
}

function ensureCamera(config, viewport) {
  const kind = config.projection === "perspective" ? "perspective" : "orthographic";
  if (rendererState.camera && rendererState.cameraKind === kind) {
    return rendererState.camera;
  }
  rendererState.camera = kind === "perspective"
    ? new THREE.PerspectiveCamera(45, viewport.aspect, 0.1, 1000)
    : new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 1000);
  rendererState.cameraKind = kind;
  return rendererState.camera;
}

function getMapWidth(config) {
  return Math.max(config.width, ...config.map.map(row => row.length));
}

function getMapDepth(config) {
  return Math.max(config.depth, config.map.length);
}

function updateCamera(config, viewport) {
  const camera = ensureCamera(config, viewport);
  const mode = config.renderMode || config.mode;
  const mapWidth = getMapWidth(config);
  const mapDepth = getMapDepth(config);
  const isFlatView = mode === "sidescroller" || mode === "topdown-flat";
  const yawDegrees = isFlatView ? 0 : config.yaw;
  const pitchDegrees = isFlatView ? 0 : config.pitch;
  const yaw = yawDegrees * Math.PI / 180;
  const pitch = pitchDegrees * Math.PI / 180;
  const target = isFlatView ? new THREE.Vector3(0, 0, 0) : new THREE.Vector3(0, 0.2, 0);
  // Fit the whole map into the view, whatever shape the window has.
  const cos = Math.abs(Math.cos(yaw));
  const sin = Math.abs(Math.sin(yaw));
  const seenWidth = isFlatView ? mapWidth : mapWidth * cos + mapDepth * sin;
  const seenHeight = isFlatView ? mapDepth : (mapWidth * sin + mapDepth * cos) * Math.sin(pitch) + 2;
  const zoomOut = 1.08 * 82 / config.zoom;
  const frustumHeight = Math.max(5, Math.max(seenHeight, seenWidth / viewport.aspect) * zoomOut + 1);
  const fov = 36;
  const distance = frustumHeight / 2 / Math.tan(fov * Math.PI / 360) + (isFlatView ? 0 : Math.max(mapWidth, mapDepth) * 0.45);
  camera.position.set(
    Math.sin(yaw) * Math.cos(pitch) * distance,
    Math.sin(pitch) * distance,
    Math.cos(yaw) * Math.cos(pitch) * distance
  );
  if (isFlatView) {
    camera.position.set(0, 0, distance);
    camera.up.set(0, 1, 0);
    camera.lookAt(target);
  }
  if (!isFlatView) {
    camera.up.set(0, 1, 0);
    camera.lookAt(target);
  }
  if (camera.isPerspectiveCamera) {
    camera.aspect = viewport.aspect;
    camera.fov = fov;
  } else {
    camera.left = -frustumHeight * viewport.aspect * 0.5;
    camera.right = frustumHeight * viewport.aspect * 0.5;
    camera.top = frustumHeight * 0.5;
    camera.bottom = -frustumHeight * 0.5;
  }
  camera.near = 0.05;
  camera.far = Math.max(100, distance * 8);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  return camera;
}

function createTileMesh(tile, materials, config) {
  const mode = config.renderMode || config.mode;
  const mapDepth = getMapDepth(config);
  const tileModel = getTileModel();
  if (tileModel && tile.kind !== "empty" && tile.kind !== "ground") {
    const model = cloneAssetObject(tileModel);
    if (model) {
      if (mode === "sidescroller" || mode === "topdown-flat") {
        model.position.set(tile.x + 0.5, mapDepth - tile.z - 0.5, 0.55);
      } else {
        model.position.set(tile.x + 0.5, Math.max(0.04, tile.height), tile.z + 0.5);
      }
      model.scale.multiplyScalar(tile.kind === "path" ? 0.82 : 1);
      return model;
    }
  }
  if (mode === "sidescroller" || mode === "topdown-flat") {
    const depth = mode === "sidescroller" ? 0.35 : Math.max(0.22, tile.height);
    const geometry = new THREE.BoxGeometry(0.96, 0.96, depth);
    const material = tile.kind === "path"
      ? materials.path
      : tile.kind === "ground" || tile.kind === "empty"
        ? materials.ground
        : materials.block;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(tile.x + 0.5, mapDepth - tile.z - 0.5, depth * 0.5);
    mesh.castShadow = mode !== "sidescroller";
    mesh.receiveShadow = mode !== "sidescroller";
    return mesh;
  }

  const height = Math.max(0.04, tile.height);
  const geometry = new THREE.BoxGeometry(0.96, height, 0.96);
  const material = tile.kind === "path"
    ? materials.path
    : tile.kind === "empty"
      ? materials.empty
      : tile.kind === "ground"
        ? materials.ground
        : materials.block;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(tile.x + 0.5, height * 0.5, tile.z + 0.5);
  mesh.castShadow = height > 0.08;
  mesh.receiveShadow = true;
  return mesh;
}

function shouldPlaceProp(tile, config, index) {
  if (tile.kind === "empty" || tile.kind === "ground") {
    return false;
  }
  const density = Math.max(0, Math.min(100, config.propDensity || 0));
  const hash = Math.abs(Math.sin((tile.x + 1) * 12.9898 + (tile.z + 1) * 78.233 + index * 31.17) * 43758.5453);
  return (hash - Math.floor(hash)) * 100 < density;
}

function createPropMesh(asset, tile, config) {
  const mode = config.renderMode || config.mode;
  const mapDepth = getMapDepth(config);
  const model = cloneAssetObject(asset);
  if (!model) {
    return null;
  }
  if (mode === "sidescroller" || mode === "topdown-flat") {
    model.position.set(tile.x + 0.5, mapDepth - tile.z - 0.1, 0.96);
  } else {
    model.position.set(tile.x + 0.5, Math.max(0.1, tile.height + 0.04), tile.z + 0.5);
  }
  model.scale.multiplyScalar(0.72);
  return model;
}

const spriteTextureCache = new Map();

function createSpriteBillboard(layer, config) {
  if (!layer || !layer.src) return null;
  let texture = spriteTextureCache.get(layer.src);
  if (!texture) {
    texture = new THREE.TextureLoader().load(layer.src, () => { _needsRender = true; });
    texture.colorSpace = THREE.SRGBColorSpace;
    spriteTextureCache.set(layer.src, texture);
  }
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  const tile = config.map[layer.z] && config.map[layer.z][layer.x];
  const mode = config.renderMode || config.mode;
  if (mode === "sidescroller" || mode === "topdown-flat") {
    sprite.position.set(layer.x + 0.5, getMapDepth(config) - layer.z - 0.5, Math.max(0.35, tile && tile.height || 0) + 0.1);
  } else {
    sprite.position.set(layer.x + 0.5, Math.max(0.72, (tile && tile.height || 0) + 0.5), layer.z + 0.5);
  }
  sprite.scale.set(layer.player ? 1.15 : 0.95, layer.player ? 1.15 : 0.95, 1);
  sprite.renderOrder = 2;
  return sprite;
}
function createMapRoot(config) {
  const palette = palettes[config.palette] || palettes.ruins;
  const mode = config.renderMode || config.mode;
  const mapWidth = getMapWidth(config);
  const mapDepth = getMapDepth(config);
  const root = new THREE.Group();
  const materials = {
    ground: makeMaterial(palette.ground, 0.86),
    path: makeMaterial(palette.path, 0.72),
    block: makeMaterial(palette.top, 0.64),
    empty: makeMaterial(palette.void, 0.92),
    floor: makeMaterial(palette.ground, 0.9)
  };
  if (mode === "sidescroller" || mode === "topdown-flat") {
    const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(mapWidth + 2, mapDepth + 2), materials.floor);
    backdrop.position.set(mapWidth / 2, mapDepth / 2, -0.1);
    backdrop.receiveShadow = true;
    root.add(backdrop);
  } else {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(mapWidth + 2, mapDepth + 2), materials.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(mapWidth / 2, -0.012, mapDepth / 2);
    floor.receiveShadow = true;
    root.add(floor);
  }
  config.map.flat().filter(Boolean).forEach(tile => {
    if (tile.kind === "empty" && mode === "sidescroller") {
      return;
    }
    root.add(createTileMesh(tile, materials, config));
  });
  let spriteBillboards = 0;
  if (config.showSprites !== false && (config.spriteLayers || []).length) {
    (config.spriteLayers || []).forEach(layer => { const sprite = createSpriteBillboard(layer, config); if (sprite) { root.add(sprite); spriteBillboards++; } });
  }
  // Expose live counts so tooling can verify what the scene actually contains.
  root.userData.spriteCount = spriteBillboards;
  const propModels = getPropModels();
  if (propModels.length) {
    config.map.flat().filter(Boolean).forEach((tile, index) => {
      if (!shouldPlaceProp(tile, config, index)) {
        return;
      }
      const prop = createPropMesh(propModels[index % propModels.length], tile, config);
      if (prop) {
        root.add(prop);
      }
    });
  }
  root.position.set(-mapWidth / 2, mode === "sidescroller" || mode === "topdown-flat" ? -mapDepth / 2 : 0, mode === "sidescroller" || mode === "topdown-flat" ? 0 : -mapDepth / 2);
  return root;
}

function updateSceneTheme(config) {
  const palette = palettes[config.palette] || palettes.ruins;
  const background = makeColor(getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() || palette.void);
  rendererState.scene.background = background;
  rendererState.renderer.setClearColor(background, 1);
  if (rendererState.lights) {
    // The shadow has to cover the whole map, not just its middle.
    const key = rendererState.lights.key;
    const reach = Math.hypot(getMapWidth(config), getMapDepth(config)) / 2 + 2;
    const flat = config.mode !== "isometric";
    key.position.set(...(flat ? [-0.35, 0.45, 1] : [0.55, 1, 0.35]).map(value => value * reach * 1.5));
    Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: reach * 4 });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.normalBias = 0.04;
    rendererState.lights.hemi.color = makeColor(palette.top);
    rendererState.lights.key.color = makeColor("#ffffff");
  }
}


function startRenderLoop() {
  if (rendererState._loopStarted) return;
  rendererState._loopStarted = true;

  function loop() {
    requestAnimationFrame(loop);
    const controls = rendererState.controls;
    // Draw only when the camera or the map changed, so a still map costs nothing.
    const moved = controls && controls.enabled && controls.update();
    if (moved || _needsRender) {
      _needsRender = false;
      rendererState.renderer.render(rendererState.scene, rendererState.camera);
    }
  }
  requestAnimationFrame(loop);
}

export function renderMap(canvas, config) {
  const renderConfig = config.mode === "topdown" ? { ...config, renderMode: "topdown-flat" } : config;
  _shown = renderConfig;
  _cameraMoved = false;
  ensureRenderer(canvas);
  startRenderLoop();
  const viewport = resizeRenderer(canvas);
  const camera = updateCamera(renderConfig, viewport);

  if (!rendererState.controls || rendererState.controls.object !== camera) {
    ensureControls(camera);
  }
  syncControlsToCamera(camera);

  const controls = rendererState.controls;
  if (controls) {
    controls.enabled = false;
    controls.enableDamping = false;
  }

  updateSceneTheme(renderConfig);
  if (rendererState.mapRoot) {
    rendererState.scene.remove(rendererState.mapRoot);
    disposeObject(rendererState.mapRoot);
  }
  rendererState.mapRoot = createMapRoot(renderConfig);
  rendererState.scene.add(rendererState.mapRoot);
  rendererState.renderer.shadowMap.needsUpdate = true;
  rendererState.scene.updateMatrixWorld(true);

  if (controls) {
    controls.update();
  }
  rendererState.renderer.render(rendererState.scene, camera);


  requestAnimationFrame(() => {
    if (controls) {
      controls.enabled = true;
      controls.enableDamping = true;
      controls.object = camera;
      controls.update();
    }
    _needsRender = true;
  });
}

// Live contents of the current map scene (used by debug/verification tooling).
export function getSceneStats() {
  const root = rendererState.mapRoot;
  return root ? { sprites: root.userData.spriteCount || 0, nodes: root.children.length } : null;
}

export function setupScrollZoom(canvas) {
  canvas.style.pointerEvents = "auto";
  canvas.tabIndex = 0;
}

// Shows the current scene at a new size and leaves a camera the person has moved alone.
export function resizeView(canvas) {
  const camera = rendererState.camera;
  if (!rendererState.renderer || !camera || !canvas.getBoundingClientRect().width) return;
  const viewport = resizeRenderer(canvas);
  const { aspect } = viewport;
  if (!_cameraMoved && _shown) {
    updateCamera(_shown, viewport);
  } else if (camera.isPerspectiveCamera) {
    camera.aspect = aspect;
  } else {
    const halfHeight = (camera.top - camera.bottom) / 2;
    camera.left = -halfHeight * aspect;
    camera.right = halfHeight * aspect;
  }
  camera.updateProjectionMatrix();
  rendererState.renderer.render(rendererState.scene, camera);
}

export function rerenderMap(config) {
  if (!rendererState.renderer || !rendererState.canvas) {
    return;
  }
  renderMap(rendererState.canvas, config);
}

export function exportRendererPng() {
  if (!rendererState.renderer) {
    return "";
  }
  rendererState.renderer.render(rendererState.scene, rendererState.camera);
  return rendererState.renderer.domElement.toDataURL("image/png");
}
