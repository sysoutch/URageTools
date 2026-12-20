import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { TGALoader } from 'three/addons/loaders/TGALoader.js';
import { strFromU8, strToU8, unzip, zip } from 'three/addons/libs/fflate.module.js';

let missingTextures = false;
const __originalWarn = console.warn.bind(console);
console.warn = (...args) => {
  const msg = String(args[0] || '');
  if (msg.includes('FBXLoader: Image type "fbm" is not supported')) {
    missingTextures = true;
  }
  __originalWarn(...args);
};

const SKETCHFAB_API = 'https://api.sketchfab.com/v3';

const state = {
  sketchfabToken: localStorage.getItem('sketchfab_token') || '',
  selectedFiles: [],
  selectedMainFile: null,
  patchedUploadFile: null,
  selectedTextures: [],
  textureUrls: [],
  results: [],
  urlMap: new Map(),
  objectUrls: [],
  selectedLicense: 'by',
  suggestedName: ''
};

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function setStatus(message, tone = '') {
  $('status').textContent = message;
  $('status').dataset.tone = tone;
  window.parent?.postMessage({
    type: 'dashboard:model3d-share-status',
    status: String(message || '')
  }, window.location.origin);
}

function authHeaders() {
  return state.sketchfabToken ? { Authorization: `Token ${state.sketchfabToken}` } : {};
}

// Sketchfab answers errors as JSON with the reason somewhere inside.
function errorText(text, status) {
  let data;
  try { data = JSON.parse(text); } catch { return text.trim().startsWith('<') ? `Error ${status}` : text.trim().slice(0, 300) || `Error ${status}`; }
  const words = value => typeof value === 'string' ? [value]
    : value && typeof value === 'object' ? Object.entries(value).flatMap(([key, inner]) => words(inner).map(word => /^\d+$|^(detail|error|message)$/.test(key) ? word : `${key}: ${word}`)) : [];
  return words(data.detail || data.error || data.message || data).join(' ').slice(0, 300) || `Error ${status}`;
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, options);
  const text = await res.text();
  if (res.status === 401) throw new Error('Sketchfab does not accept this token. Check it under Sketchfab token.');
  if (!res.ok) throw new Error(errorText(text, res.status));
  return JSON.parse(text);
}

function isTextureFile(file) {
  return /\.(png|jpe?g|webp|bmp|gif|tga)$/i.test(file?.name || '');
}

function isPackageRecommended(file) {
  const n = file?.name?.toLowerCase() || '';
  return n.endsWith('.fbx') || n.endsWith('.obj') || n.endsWith('.dae') || n.endsWith('.blend');
}

function pickMainFile(files) {
  const priority = ['.glb', '.gltf', '.zip', '.fbx', '.obj', '.blend', '.dae', '.stl', '.ply'];
  for (const ext of priority) {
    const found = files.find(f => f.name.toLowerCase().endsWith(ext));
    if (found) return found;
  }
  return files[0] || null;
}

function pickPreviewFile(files) {
  for (const ext of ['.glb', '.gltf', '.zip', '.fbx']) {
    const found = files.find(f => f.name.toLowerCase().endsWith(ext));
    if (found) return found;
  }
  return null;
}

function clearObjectUrls() {
  state.objectUrls.forEach(URL.revokeObjectURL);
  state.objectUrls = [];
  state.textureUrls = [];
  state.urlMap = new Map();
}

function buildFileMaps(files) {
  clearObjectUrls();
  state.selectedTextures = files.filter(isTextureFile);

  for (const file of files) {
    const url = URL.createObjectURL(file);
    state.objectUrls.push(url);

    if (isTextureFile(file)) {
      state.textureUrls.push({ file, url, stem: file.name.replace(/\.[^.]+$/, '').toLowerCase() });
    }

    const rel = (file.webkitRelativePath || file.name).replaceAll('\\', '/');
    const base = rel.split('/').pop();
    const parentless = rel.replace(/^.*?\.fbm\//i, '');
    const stem = base.replace(/\.[^.]+$/, '').toLowerCase();

    const keys = new Set([
      rel, rel.toLowerCase(),
      file.name, file.name.toLowerCase(),
      base, base.toLowerCase(),
      parentless, parentless.toLowerCase(),
      stem
    ]);

    const fbmIndex = rel.toLowerCase().indexOf('.fbm/');
    if (fbmIndex !== -1) {
      const fbmSuffix = rel.slice(fbmIndex + 5);
      keys.add(fbmSuffix);
      keys.add(fbmSuffix.toLowerCase());
    }

    for (const key of keys) state.urlMap.set(key, url);
  }

  renderTextureList();
}

function renderTextureList() {
  const el = $('textureList');
  el.innerHTML = state.selectedTextures.map((file, index) => `
    <label class="tool-check">
      <input type="radio" name="primaryTexture" value="${index}" ${index === 0 ? 'checked' : ''}>
      <span>${esc(file.webkitRelativePath || file.name)}</span>
    </label>
  `).join('') || '<p class="tool-hint">No texture files chosen. Choose them together with the FBX, or choose its folder.</p>';
  $('applyTexturesBtn').disabled = !state.selectedTextures.length;
  if (state.selectedTextures.length && /\.fbx$/i.test(state.selectedMainFile?.name || '')) $('textureSection').open = true;
}

function getPrimaryTextureIndex() {
  const checked = document.querySelector('input[name="primaryTexture"]:checked');
  return checked ? Number(checked.value) : 0;
}

function normalizeAssetPath(value) {
  return decodeURIComponent(String(value || ''))
    .replace(/^file:\/\//i, '')
    .replace(/^https?:\/\/[^/]+\//i, '')
    .replace(/^blob:null\//i, '')
    .replace(/^blob:[^/]+\/?/i, '')
    .replace(/^null\//i, '')
    .replaceAll('\\', '/')
    .replace(/^\.?\//, '')
    .trim();
}

function resolveLocalAssetURL(raw) {
  const clean = normalizeAssetPath(raw);
  const base = clean.split('/').pop();
  const noQueryBase = base?.split('?')[0]?.split('#')[0];
  const cleanNoQuery = clean.split('?')[0].split('#')[0];

  const candidates = [
    clean,
    cleanNoQuery,
    clean.toLowerCase(),
    cleanNoQuery.toLowerCase(),
    base,
    noQueryBase,
    base?.toLowerCase(),
    noQueryBase?.toLowerCase(),
    clean.replace(/^.*?\.fbm\//i, ''),
    cleanNoQuery.replace(/^.*?\.fbm\//i, ''),
    clean.replace(/^.*?\//, ''),
    cleanNoQuery.replace(/^.*?\//, '')
  ].filter(Boolean);

  for (const c of candidates) {
    if (state.urlMap.has(c)) return state.urlMap.get(c);
  }

  return raw;
}

async function getFilesFromDataTransfer(dataTransfer) {
  const directFiles = [...(dataTransfer?.files || [])];
  const items = [...(dataTransfer?.items || [])];
  const entries = items.map(item => item.webkitGetAsEntry?.()).filter(Boolean);

  if (!entries.length) return directFiles;

  async function readEntry(entry, path = '') {
    if (entry.isFile) {
      return new Promise(resolve => {
        entry.file(file => {
          Object.defineProperty(file, 'webkitRelativePath', { value: path + file.name, configurable: true });
          resolve([file]);
        }, () => resolve([]));
      });
    }

    if (entry.isDirectory) {
      const reader = entry.createReader();
      const children = [];

      async function readBatch() {
        const batch = await new Promise(resolve => reader.readEntries(resolve));
        if (!batch.length) return;
        children.push(...batch);
        await readBatch();
      }

      await readBatch();
      const nested = await Promise.all(children.map(child => readEntry(child, path + entry.name + '/')));
      return nested.flat();
    }

    return [];
  }

  const nested = await Promise.all(entries.map(entry => readEntry(entry)));
  const files = nested.flat();
  return files.length ? files : directFiles;
}

async function makeUploadFile() {
  if (!state.selectedFiles.length) return null;

  const originalMain = state.selectedMainFile || pickMainFile(state.selectedFiles);
  if (!originalMain) return null;

  const patchedMain = await makePatchedFbxFileIfNeeded(originalMain);
  const shouldZip = state.selectedFiles.length > 1 || isPackageRecommended(originalMain);

  // Single packed FBX: upload the same patched FBX that made the preview work.
  if (!shouldZip) return patchedMain;

  // Multi-file upload: zip everything, replacing the main FBX with the patched copy.
  const entries = Object.create(null);

  for (const file of state.selectedFiles) {
    const isMain = file === originalMain;
    const fileToAdd = isMain ? patchedMain : file;
    const originalPath = file.webkitRelativePath || file.name;
    const path = isMain ? originalPath.replace(/[^/\\]+$/, patchedMain.name) : originalPath;
    entries[path.replaceAll('\\', '/')] = new Uint8Array(await fileToAdd.arrayBuffer());
  }

  if (patchedMain !== originalMain) {
    entries['README_TEXTURE_PATCH.txt'] = strToU8(
      `This upload includes a patched FBX because the original embedded texture references ended in .fbm.\n` +
      `Patch target extension: ${getEmbeddedTextureExtensionHint()}\n` +
      `Original FBX: ${originalMain.name}\n` +
      `Patched FBX: ${patchedMain.name}\n`
    );
  }

  const base = originalMain.name.replace(/\.[^.]+$/, '');
  const bytes = await new Promise((resolve, reject) => {
    zip(entries, { level: 0 }, (error, result) => error ? reject(error) : resolve(result));
  });
  return new File([bytes], `${base}_with_textures.zip`, { type: 'application/zip' });
}

async function selectModelFiles(files, options = {}) {
  files = [...files].filter(Boolean);
  if (!files.length) return;

  const main = pickMainFile(files);
  const preview = pickPreviewFile(files);

  state.selectedFiles = files;
  state.selectedMainFile = main;
  state.patchedUploadFile = null;
  $('postUploadActions').hidden = true;
  buildFileMaps(files);
  selectTab('files');

  $('selectedModelName').textContent = files.length > 1
    ? `${main.name} and ${files.length - 1} more ${files.length === 2 ? 'file' : 'files'}`
    : main.name;
  $('selectedModelName').classList.add('chosen');
  $('clearModelBtn').disabled = false;

  // Follows the model until somebody types a name.
  if (!$('uploadName').value || $('uploadName').value === state.suggestedName) {
    $('uploadName').value = state.suggestedName = main.name.replace(/\.[^.]+$/, '');
  }

  if (options.preview === false) {
    setStatus(`${main.name} selected for background upload.`);
    return;
  }
  await previewFile(preview || main, Boolean(preview));
}

async function previewFile(file, supported = true) {
  if (!supported) {
    viewer.clear();
    showEmpty('No preview for this file', 'Only GLB, glTF, ZIP and FBX can be shown. You can still upload it.');
    setStatus(`${file.name} is ready to upload.`, 'success');
    return;
  }
  setStatus(`Opening ${file.name}…`);
  showEmpty('Opening the model…', file.name);
  try {
    const note = await viewer.loadLocalFile(file);
    setStatus(note || `${file.name} is open.`, 'success');
  } catch (err) {
    viewer.clear();
    showEmpty('This model could not be shown', 'Check that all its files were chosen together.');
    setStatus(`${file.name} could not be opened: ${/JSON|RangeError|offset|FBXLoader/i.test(String(err)) ? 'it is damaged or not a 3D model.' : err.message}`, 'error');
  }
}

function showEmpty(title = 'No model yet', text = 'Drop a GLB, glTF, ZIP or FBX file here, or find one on Sketchfab.') {
  $('emptyTitle').textContent = title;
  $('emptyText').textContent = text;
  $('viewerEmpty').hidden = false;
}


function extractSketchfabModelUid(uploadResponseText) {
  try {
    const data = JSON.parse(uploadResponseText);

    const candidates = [
      data.uid,
      data.id,
      data.modelId,
      data.model_id,
      data.uri,
      data.url,
      data.viewerUrl,
      data.model?.uid,
      data.model?.id,
      data.model?.uri,
      data.model?.url
    ].filter(Boolean).map(String);

    for (const value of candidates) {
      const uidMatch = value.match(/[a-f0-9]{32}/i);
      if (uidMatch) return uidMatch[0];
    }
  } catch {}

  const match = String(uploadResponseText || '').match(/[a-f0-9]{32}/i);
  return match ? match[0] : '';
}

function showPostUploadLinks(uid) {
  const box = $('postUploadActions');
  const view = $('openModelLink');
  const props = $('openPropertiesLink');
  if (!box || !view || !props || !uid) return;

  const modelUrl = `https://sketchfab.com/3d-models/${uid}`;
  const propertiesUrl = `${modelUrl}/properties`;

  view.href = modelUrl;
  props.href = propertiesUrl;
  box.hidden = false;

  if ($('aiReminderUsed')?.checked) {
    setStatus('Uploaded. Now tell Sketchfab that AI was used.', 'success');

    // Open automatically after upload if AI checkbox enabled.
    setTimeout(() => {
      openAiNoticeModal(propertiesUrl);
    }, 350);
  }
}



const LICENSE_LABELS = {
  'by': 'CC Attribution',
  'by-sa': 'CC Attribution, share alike',
  'by-nd': 'CC Attribution, no derivatives',
  'by-nc': 'CC Attribution, non-commercial',
  'by-nc-sa': 'CC Attribution, non-commercial, share alike',
  'by-nc-nd': 'CC Attribution, non-commercial, no derivatives',
  'cc0': 'CC0',
  'free-st': 'Free Standard',
  'st': 'Standard',
  'ed': 'Editorial'
};

function setDownloadMode(mode) {
  const normalized = ['no', 'free', 'store'].includes(mode) ? mode : 'no';
  $('downloadMode').value = normalized;

  document.querySelectorAll('[data-download-mode]').forEach(btn => {
    btn.setAttribute('aria-pressed', btn.dataset.downloadMode === normalized);
  });

  $('freeLicensePanel').hidden = normalized !== 'free';
  $('storeHint').hidden = normalized !== 'store';
}

function currentModalLicenseSlug() {
  if ($('licenseFreeStandard')?.checked) return 'free-st';

  const nc = $('licenseNonCommercial')?.checked;
  const nd = $('licenseNoDerivatives')?.checked;
  const sa = $('licenseShareAlike')?.checked;

  if (nc && nd) return 'by-nc-nd';
  if (nc && sa) return 'by-nc-sa';
  if (nc) return 'by-nc';
  if (nd) return 'by-nd';
  if (sa) return 'by-sa';
  return 'by';
}

function syncLicenseModalFromState() {
  const slug = state.selectedLicense || 'by';

  if ($('licenseFreeStandard')) $('licenseFreeStandard').checked = slug === 'free-st';
  if ($('licenseNonCommercial')) $('licenseNonCommercial').checked = slug.includes('-nc');
  if ($('licenseNoDerivatives')) $('licenseNoDerivatives').checked = slug.includes('-nd');
  if ($('licenseShareAlike')) $('licenseShareAlike').checked = slug.includes('-sa');

  previewLicense();
}

function previewLicense() {
  $('licenseAttribution').checked = !$('licenseFreeStandard').checked;
  $('licensePreview').textContent = LICENSE_LABELS[currentModalLicenseSlug()];
}

function updateLicenseLabel() {
  const label = LICENSE_LABELS[state.selectedLicense] || LICENSE_LABELS.by;
  if ($('selectedLicenseLabel')) $('selectedLicenseLabel').textContent = label;
}

function openLicenseModal() {
  syncLicenseModalFromState();
  $('licenseModalBackdrop').showModal();
}

function closeLicenseModal() {
  $('licenseModalBackdrop').close();
}

function selectLicenseFromModal() {
  state.selectedLicense = currentModalLicenseSlug();
  updateLicenseLabel();
  closeLicenseModal();
}

function setupLicenseControls() {
  document.querySelectorAll('[data-download-mode]').forEach(btn => {
    btn.onclick = () => setDownloadMode(btn.dataset.downloadMode);
  });

  $('changeLicenseBtn').onclick = openLicenseModal;
  $('closeLicenseModalBtn').onclick = closeLicenseModal;
  $('cancelLicenseBtn').onclick = closeLicenseModal;
  $('selectLicenseBtn').onclick = selectLicenseFromModal;

  $('licenseModalBackdrop').addEventListener('click', event => {
    if (event.target === $('licenseModalBackdrop')) closeLicenseModal();
  });

  $('licenseFreeStandard').addEventListener('change', () => {
    if ($('licenseFreeStandard').checked) {
      $('licenseNonCommercial').checked = false;
      $('licenseNoDerivatives').checked = false;
      $('licenseShareAlike').checked = false;
    }
    previewLicense();
  });

  ['licenseNonCommercial', 'licenseNoDerivatives', 'licenseShareAlike'].forEach(id => {
    $(id).addEventListener('change', () => {
      $('licenseFreeStandard').checked = false;
      if (id === 'licenseNoDerivatives' && $('licenseNoDerivatives').checked) {
        $('licenseShareAlike').checked = false;
      }
      if (id === 'licenseShareAlike' && $('licenseShareAlike').checked) {
        $('licenseNoDerivatives').checked = false;
      }
      previewLicense();
    });
  });

  updateLicenseLabel();
  setDownloadMode($('downloadMode')?.value || 'no');
}


function needToken(action) {
  $('tokenSection').open = true;
  $('sketchfabToken').focus();
  const status = `${action} needs your Sketchfab token. Paste it under Sketchfab token and save it.`;
  setStatus(status, 'error');
  return { ok: false, status };
}

async function uploadToSketchfab() {
  if ($('uploadSketchfabBtn').disabled) return { ok: false, status: 'Another upload is still running.' };
  if (!state.sketchfabToken) return needToken('Uploading');
  setUploading(true);
  try {
    return await sendToSketchfab();
  } finally {
    setUploading(false);
  }
}

function setUploading(busy) {
  $('uploadSketchfabBtn').disabled = busy;
  $('uploadSketchfabBtn').lastElementChild.textContent = busy ? 'Uploading…' : 'Upload to Sketchfab';
}

async function sendToSketchfab() {
  let file;
  try {
    file = await makeUploadFile();
  } catch (error) {
    const status = `The files could not be packed: ${error.message}`;
    setStatus(status, 'error');
    return { ok: false, status };
  }
  if (!file) {
    const status = 'Choose a model first.';
    setStatus(status, 'error');
    return { ok: false, status };
  }

  const form = new FormData();
  form.set('modelFile', file);
  form.set('name', $('uploadName').value || file.name.replace(/\.[^.]+$/, ''));
  form.set('description', $('uploadDescription').value || '');
  form.set('tags', $('uploadTags').value || '');
  const categories = selectedCategories();
  if (categories.length) {
    form.set('categories', categories.join(','));
    form.set('category', categories[0]);
  }

  const visibility = $('visibilitySelect')?.value || 'public';
  form.set('private', visibility === 'private' ? '1' : '0');

  const publishNow = $('uploadDraft')?.checked ?? true;
  form.set('isPublished', publishNow ? '1' : '0');

  const downloadMode = $('downloadMode')?.value || 'no';

  // UI only has No / Free / Store.
  // Free uses the selected license. Default is CC Attribution => "by".
  // Store is not exposed by the public upload API and must be configured manually.
  if (downloadMode === 'free') {
    form.set('license', state.selectedLicense || 'by');
  }

  if ($('allowTextureInspection')?.checked) {
    form.set('isInspectable', '1');
  } else {
    form.set('isInspectable', '0');
  }

  if ($('ageRestricted')?.checked) {
    form.set('isAgeRestricted', '1');
  }

  // Website-only toggles:
  // - Allow comments
  // - Promotional content
  // - Created with generative AI tools
  // They are not documented upload API fields. Do not send fake fields.
  form.set('source', '3d-model-sharer');

  setStatus(`Uploading ${file.name}…`);
  try {
    const res = await fetch(`${SKETCHFAB_API}/models`, { method: 'POST', headers: authHeaders(), body: form });
    const text = await res.text();
    if (!res.ok) throw new Error(res.status === 401 ? 'Sketchfab does not accept this token.' : errorText(text, res.status));

    const uid = extractSketchfabModelUid(text);
    if (uid) {
      showPostUploadLinks(uid);
      const modelUrl = `https://sketchfab.com/3d-models/${uid}`;
      if (!$('aiReminderUsed')?.checked) {
        setStatus('Uploaded. Sketchfab needs a moment to prepare the model.', 'success');
      }
      return { ok: true, uid, modelUrl, status: $('status').textContent || 'Upload accepted by Sketchfab.' };
    } else {
      setStatus('Uploaded. Find the model on your Sketchfab profile.', 'success');
      return { ok: true, status: $('status').textContent || 'Upload accepted by Sketchfab.' };
    }
  } catch (err) {
    setStatus(`The upload failed: ${err.message}`, 'error');
    return { ok: false, status: $('status').textContent || `Upload failed: ${err.message}` };
  }
}

async function fetchDashboardModelFile(modelUrl, fileName) {
  const res = await fetch(modelUrl);
  if (!res.ok) throw new Error(`Failed to fetch model from dashboard (${res.status}).`);
  const blob = await res.blob();
  return new File([blob], fileName || 'dashboard-model.glb', { type: blob.type || 'model/gltf-binary' });
}

async function shareDashboardModelToTarget(payload) {
  const target = String(payload?.target || 'sketchfab').toLowerCase();
  if (target !== 'sketchfab') throw new Error('Only Sketchfab sharing is available right now.');
  const file = await fetchDashboardModelFile(payload.modelUrl, payload.fileName);
  await selectModelFiles([file], { preview: false });
  if (payload.name) $('uploadName').value = payload.name;
  if (payload.description) $('uploadDescription').value = payload.description;
  return await uploadToSketchfab();
}

window.addEventListener('message', async event => {
  const payload = event.data || {};
  if (!payload || payload.type !== 'dashboard:model3d-share') return;
  const requestId = payload.requestId || '';
  try {
    const result = await shareDashboardModelToTarget(payload);
    event.source?.postMessage({
      type: 'dashboard:model3d-share-result',
      requestId,
      ...result
    }, event.origin || window.location.origin);
  } catch (err) {
    event.source?.postMessage({
      type: 'dashboard:model3d-share-result',
      requestId,
      ok: false,
      status: err?.message || '3D model share failed.'
    }, event.origin || window.location.origin);
  }
});

async function searchSketchfab() {
  const params = new URLSearchParams({
    type: 'models',
    q: $('queryInput').value.trim() || 'model',
    sort_by: $('sortInput').value,
    count: '12'
  });
  if ($('downloadableInput').checked) params.set('downloadable', 'true');

  $('searchBtn').disabled = true;
  setStatus('Searching Sketchfab…');
  try {
    const data = await fetchJson(`${SKETCHFAB_API}/search?${params}`);
    state.results = data.results || [];
    renderResults();
    setStatus(state.results.length ? `${state.results.length} models found.` : 'Nothing found. Try another word or allow models without a download.');
  } catch (err) {
    setStatus(`The search failed: ${err.message}`, 'error');
  } finally {
    $('searchBtn').disabled = false;
  }
}

// The smallest picture that is still sharp in the list.
function thumbnailOf(model) {
  const images = [...(model.thumbnails?.images || [])].sort((a, b) => (a.width || 0) - (b.width || 0));
  return (images.find(image => image.width >= 200) || images.at(-1))?.url || '';
}

function renderResults() {
  $('results').innerHTML = state.results.length ? state.results.map(model => `
    <article class="share-result">
      <img ${thumbnailOf(model) ? `src="${esc(thumbnailOf(model))}"` : ''} alt="" loading="lazy">
      <div>
        <strong>${esc(model.name)}</strong>
        <small>${esc(model.user?.displayName || model.user?.username || 'Unknown')}</small>
        <div class="tool-row">
          <button type="button" class="small" data-import="${esc(model.uid)}" ${model.isDownloadable ? 'title="Show it in the preview"' : 'disabled title="Its maker does not allow downloads"'}>Import</button>
          <button type="button" class="small ghost" data-open="${esc(model.viewerUrl || `https://sketchfab.com/3d-models/${model.uid}`)}" title="Open it on Sketchfab">Open<i class="bi bi-box-arrow-up-right" aria-hidden="true"></i></button>
        </div>
      </div>
    </article>
  `).join('') : '<p class="tool-hint">Nothing found.</p>';

  document.querySelectorAll('[data-import]').forEach(btn => {
    btn.onclick = () => importSketchfab(btn.dataset.import);
  });
  document.querySelectorAll('[data-open]').forEach(btn => {
    btn.onclick = () => window.open(btn.dataset.open, '_blank', 'noopener');
  });
}

async function importSketchfab(uid) {
  if (!state.sketchfabToken) return needToken('Importing');
  const model = state.results.find(r => r.uid === uid);
  setStatus(`Getting ${model?.name || 'the model'} from Sketchfab…`);

  try {
    const info = await fetchJson(`${SKETCHFAB_API}/models/${uid}/download`, { headers: authHeaders() });
    const item = info.glb || info.gltf;
    if (!item?.url) throw new Error('Sketchfab has no GLB or glTF version of this model.');
    await viewer.loadFromSketchfabDownload(item.url, Boolean(info.gltf && !info.glb), model?.name || uid);
    setStatus(`${model?.name || 'The model'} is open.`, 'success');
  } catch (err) {
    viewer.clear();
    showEmpty();
    setStatus(`The import failed: ${err.message}`, 'error');
  }
}

const FALLBACK_CATEGORIES = [
  { name: 'Animals & Pets', slug: 'animals-pets' },
  { name: 'Architecture', slug: 'architecture' },
  { name: 'Art & Abstract', slug: 'art-abstract' },
  { name: 'Cars & Vehicles', slug: 'cars-vehicles' },
  { name: 'Characters & Creatures', slug: 'characters-creatures' },
  { name: 'Cultural Heritage & History', slug: 'cultural-heritage-history' },
  { name: 'Electronics & Gadgets', slug: 'electronics-gadgets' },
  { name: 'Fashion & Style', slug: 'fashion-style' },
  { name: 'Food & Drink', slug: 'food-drink' },
  { name: 'Furniture & Home', slug: 'furniture-home' },
  { name: 'Music', slug: 'music' },
  { name: 'Nature & Plants', slug: 'nature-plants' },
  { name: 'News & Politics', slug: 'news-politics' },
  { name: 'People', slug: 'people' },
  { name: 'Places & Travel', slug: 'places-travel' },
  { name: 'Science & Technology', slug: 'science-technology' },
  { name: 'Sports & Fitness', slug: 'sports-fitness' },
  { name: 'Weapons & Military', slug: 'weapons-military' }
];

function normalizeCategory(raw) {
  return {
    name: raw.name || raw.label || raw.displayName || raw.slug || raw.uid || 'Category',
    slug: raw.slug || raw.uid || raw.id || raw.name
  };
}

function renderCategories(categories = FALLBACK_CATEGORIES) {
  const el = $('categoryList');
  if (!el) return;
  const chosen = new Set(selectedCategories());
  el.innerHTML = categories.map(cat => `
    <label class="tool-check">
      <input type="checkbox" name="category" value="${esc(cat.slug)}" ${chosen.has(String(cat.slug)) ? 'checked' : ''}>
      <span>${esc(cat.name)}</span>
    </label>
  `).join('');
  countCategories();
}

async function fetchSketchfabCategories() {
  const status = $('categoryStatus');
  try {
    if (status) status.textContent = 'Loading…';
    const res = await fetch(`${SKETCHFAB_API}/categories`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || data.error || 'Category fetch failed');

    const raw = data.results || data.categories || data;
    const categories = Array.isArray(raw) ? raw.map(normalizeCategory) : FALLBACK_CATEGORIES;
    renderCategories(categories);
    if (status) status.textContent = `${categories.length} from Sketchfab`;
  } catch (err) {
    renderCategories(FALLBACK_CATEGORIES);
    if (status) status.textContent = 'Sketchfab does not answer, so this is the built-in list.';
  }
}

function selectedCategories() {
  return [...document.querySelectorAll('input[name="category"]:checked')].map(el => el.value);
}

function countCategories() {
  const count = selectedCategories().length;
  $('categoryCount').hidden = !count;
  $('categoryCount').textContent = count;
}

function selectTab(name) {
  for (const [tab, button, panel] of [['files', 'filesTabBtn', 'tabFiles'], ['sketchfab', 'sketchfabTabBtn', 'tabSketchfab']]) {
    $(button).setAttribute('aria-selected', tab === name);
    $(button).tabIndex = tab === name ? 0 : -1;
    $(panel).hidden = tab !== name;
  }
}

function showTokenState() {
  $('tokenState').textContent = state.sketchfabToken ? 'Saved' : 'Missing';
  $('tokenState').dataset.tone = state.sketchfabToken ? 'success' : '';
  $('clearKeys').disabled = !state.sketchfabToken;
}



function setupUI() {
  $('sketchfabToken').value = state.sketchfabToken;
  setupLicenseControls();

  showTokenState();
  $('tokenSection').open = !state.sketchfabToken;
  renderTextureList();

  // Sketchfab is only asked once somebody wants to see the categories.
  renderCategories();
  $('categorySection').addEventListener('toggle', fetchSketchfabCategories, { once: true });
  $('refreshCategoriesBtn').onclick = fetchSketchfabCategories;
  $('categoryList').addEventListener('change', countCategories);

  $('filesTabBtn').onclick = () => selectTab('files');
  $('sketchfabTabBtn').onclick = () => selectTab('sketchfab');
  $('filesTabBtn').parentElement.addEventListener('keydown', e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const next = $('tabFiles').hidden ? 'files' : 'sketchfab';
    selectTab(next);
    $(next + 'TabBtn').focus();
  });

  $('closeAiNoticeBtn').onclick = closeAiNoticeModal;
  $('aiNoticeModal').onclose = () => clearInterval(aiCountdown);
  $('continueToPropertiesBtn').onclick = openPendingProperties;

  $('chooseModelBtn').onclick = () => $('modelFileInput').click();
  $('chooseFolderBtn').onclick = () => $('modelFolderInput').click();
  for (const id of ['modelFileInput', 'modelFolderInput']) {
    $(id).onchange = async e => {
      const files = [...e.target.files];
      e.target.value = ''; // So the same file can be chosen again.
      await selectModelFiles(files);
    };
  }

  for (const [dz, marker] of [[$('dropzone'), 'dragover'], [$('viewer'), 'dragging']]) {
    for (const type of ['dragenter', 'dragover', 'dragleave', 'drop']) {
      dz.addEventListener(type, e => {
        e.preventDefault();
        dz.classList.toggle(marker, type === 'dragenter' || type === 'dragover');
      });
    }
    dz.addEventListener('drop', async e => selectModelFiles(await getFilesFromDataTransfer(e.dataTransfer)));
  }

  $('clearModelBtn').onclick = () => {
    state.selectedFiles = [];
    state.selectedMainFile = null;
    state.patchedUploadFile = null;
    state.selectedTextures = [];
    clearObjectUrls();
    $('selectedModelName').textContent = 'No model chosen';
    $('selectedModelName').classList.remove('chosen');
    $('clearModelBtn').disabled = true;
    if ($('uploadName').value === state.suggestedName) $('uploadName').value = '';
    $('postUploadActions').hidden = true;
    renderTextureList();
    viewer.clear();
    showEmpty();
    setStatus('Choose a model to start.');
  };

  $('applyTexturesBtn').onclick = () => viewer.applySelectedTextures();
  $('embeddedTextureExt').onchange = () => {
    state.patchedUploadFile = null; // Was made for the other texture type.
    const file = pickPreviewFile(state.selectedFiles);
    if (file?.name.toLowerCase().endsWith('.fbx')) previewFile(file);
  };

  $('saveKeys').onclick = () => {
    const token = $('sketchfabToken').value.trim();
    if (!token) return setStatus('Paste your Sketchfab token first.', 'error');
    state.sketchfabToken = token;
    localStorage.setItem('sketchfab_token', token);
    showTokenState();
    setStatus('Token saved in this browser.', 'success');
  };

  $('clearKeys').onclick = () => {
    state.sketchfabToken = '';
    $('sketchfabToken').value = '';
    localStorage.removeItem('sketchfab_token');
    showTokenState();
    setStatus('Token removed from this browser.');
  };

  $('searchBtn').onclick = searchSketchfab;
  $('queryInput').onkeydown = e => { if (e.key === 'Enter') searchSketchfab(); };
  $('uploadSketchfabBtn').onclick = uploadToSketchfab;
  $('frameBtn').onclick = () => viewer.frame();
  $('wireBtn').onclick = () => $('wireBtn').setAttribute('aria-pressed', viewer.toggleWireframe());
  $('gridBtn').onclick = () => $('gridBtn').setAttribute('aria-pressed', viewer.toggleGrid());

  $('aiReminderUsed').onchange = () => { $('aiWarningBox').hidden = !$('aiReminderUsed').checked; };
  $('openAiPropertiesBtn').onclick = () => window.open('https://sketchfab.com/settings/properties', '_blank', 'noopener');
}


function getEmbeddedTextureExtensionHint() {
  const el = $('embeddedTextureExt');
  return (el?.value || 'png').toLowerCase();
}

function extensionToFourChars(ext) {
  // FBX binary string properties include fixed lengths, so replacement must stay 4 chars.
  // .png, .jpg, .tga, .bmp are 4 chars. .webp is 5, so use .png as a parser-safe fallback.
  if (ext === 'jpg' || ext === 'jpeg') return '.jpg';
  if (ext === 'tga') return '.tga';
  if (ext === 'bmp') return '.bmp';
  return '.png';
}

function patchFbxFbmTextureReferences(arrayBuffer, extHint = 'png') {
  const replacement = extensionToFourChars(extHint);
  const input = new Uint8Array(arrayBuffer);
  const output = new Uint8Array(input);
  const repl = replacement.split('').map(ch => ch.charCodeAt(0));
  const patterns = [
    [46, 102, 98, 109], // .fbm
    [46, 70, 66, 77],   // .FBM
    [46, 70, 98, 109],  // .Fbm
  ];
  let replacements = 0;

  for (let i = 0; i <= output.length - 4; i++) {
    for (const p of patterns) {
      if (output[i] === p[0] && output[i + 1] === p[1] && output[i + 2] === p[2] && output[i + 3] === p[3]) {
        output[i] = repl[0];
        output[i + 1] = repl[1];
        output[i + 2] = repl[2];
        output[i + 3] = repl[3];
        replacements++;
        break;
      }
    }
  }

  return { buffer: output.buffer, replacements, replacement };
}

async function makePatchedFbxFileIfNeeded(file) {
  if (!file || !file.name.toLowerCase().endsWith('.fbx')) return file;

  if (state.patchedUploadFile && state.patchedUploadFile.name.toLowerCase().endsWith('.fbx')) {
    return state.patchedUploadFile;
  }

  const originalBuffer = await file.arrayBuffer();
  const patch = patchFbxFbmTextureReferences(originalBuffer, getEmbeddedTextureExtensionHint());

  if (!patch.replacements) return file;

  const patchedName = file.name.replace(/\.fbx$/i, `_patched_${patch.replacement.slice(1)}.fbx`);
  const patched = new File([patch.buffer], patchedName, {
    type: file.type || 'application/octet-stream',
    lastModified: file.lastModified
  });

  state.patchedUploadFile = patched;
  return patched;
}

let pendingPropertiesUrl = '';

let aiCountdown = 0;

function closeAiNoticeModal() {
  $('aiNoticeModal').close();
}

function openPendingProperties() {
  closeAiNoticeModal();
  window.open(pendingPropertiesUrl, '_blank', 'noopener');
}

// Opens the page by itself after a moment, unless the dialog is closed first.
function openAiNoticeModal(propertiesUrl) {
  pendingPropertiesUrl = propertiesUrl;
  const dialog = $('aiNoticeModal');
  if (!dialog.open) dialog.showModal();
  let countdown = 5;
  const show = () => { $('aiCountdownInline').textContent = `(${countdown})`; };
  show();
  clearInterval(aiCountdown);
  aiCountdown = setInterval(() => {
    countdown--;
    show();
    if (!countdown) openPendingProperties();
  }, 1000);
}

function createViewer() {
  const canvas = $('sketchfab-viewer');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); // The page shows through as background.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(52, 1, 0.01, 5000);
  camera.position.set(3.2, 2.2, 4.4);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;

  scene.add(new THREE.HemisphereLight(0xffffff, 0x172033, 2.5));
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(4, 7, 4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x8fb6ff, 1.2);
  rim.position.set(-4, 3, -5);
  scene.add(rim);

  const grid = new THREE.GridHelper(12, 24, 0xffffff, 0xffffff);
  Object.assign(grid.material, { transparent: true, opacity: 0.16, depthWrite: false });
  scene.add(grid);
  window.registerDashboardThemeSync((theme, tokens) => {
    try { grid.material.color.set(tokens.text); } catch { /* Keeps the color it has. */ }
  });

  let currentModel = null;
  let wireframe = false;
  let modelUrls = [];
  let materialIndex = 0;

  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    renderer.setSize(rect.width, rect.height, false);
    camera.aspect = rect.width / rect.height;
    camera.updateProjectionMatrix();
  }

  function disposeModel() {
    if (!currentModel) return;
    scene.remove(currentModel);
    currentModel.traverse(obj => {
      obj.geometry?.dispose?.();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material].filter(Boolean);
      mats.forEach(mat => {
        if (mat.map) mat.map.dispose?.();
        mat?.dispose?.();
      });
    });
    currentModel = null;
    materialIndex = 0;
  }

  function showModel(model, name) {
    disposeModel();
    currentModel = model;
    scene.add(model);
    setWire(model, wireframe);
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    // The grid lies under the model and grows with it.
    grid.scale.setScalar(Math.max(size.x, size.y, size.z) / 4 || 1);
    grid.position.y = Number.isFinite(box.min.y) ? box.min.y : 0;
    frame();
    inspect(name);
    $('viewerEmpty').hidden = true;
    $('frameBtn').disabled = false;
  }

  function clear() {
    disposeModel();
    modelUrls.forEach(url => URL.revokeObjectURL(url));
    modelUrls = [];
    inspect('None');
    controls.target.set(0, 0, 0);
    camera.position.set(3.2, 2.2, 4.4);
    grid.scale.setScalar(1);
    grid.position.y = 0;
    $('frameBtn').disabled = true;
  }

  function frame() {
    if (!currentModel) return;
    const box = new THREE.Box3().setFromObject(currentModel);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z) || 1;
    const distance = maxDim / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov * .5))) * 1.6;
    camera.position.copy(center).addScaledVector(new THREE.Vector3(1.1, .72, 1).normalize(), distance);
    camera.near = Math.max(distance / 1000, .001);
    camera.far = distance * 1000;
    camera.updateProjectionMatrix();
    controls.target.copy(center);
    controls.update();
  }

  function setWire(root, enabled) {
    root?.traverse(obj => {
      if (!obj.isMesh) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach(m => { if (m) m.wireframe = enabled; });
    });
  }

  function inspect(name) {
    let meshes = 0, tris = 0, mats = new Set();
    currentModel?.traverse(obj => {
      if (!obj.isMesh) return;
      meshes++;
      if (obj.geometry?.index) tris += obj.geometry.index.count / 3;
      else if (obj.geometry?.attributes?.position) tris += obj.geometry.attributes.position.count / 3;
      const matList = Array.isArray(obj.material) ? obj.material : [obj.material];
      matList.filter(Boolean).forEach(m => mats.add(m.uuid));
    });
    $('meshCount').textContent = meshes;
    $('triCount').textContent = Math.round(tris).toLocaleString();
    $('matCount').textContent = mats.size;
    $('sourceName').textContent = $('sourceName').title = name;
  }

  function makeLocalManager() {
    const manager = new THREE.LoadingManager();
    manager.setURLModifier(resolveLocalAssetURL);
    manager.addHandler(/\.tga$/i, new TGALoader(manager));
    return manager;
  }

  function scoreTextureForTarget(textureInfo, targetName) {
    const target = String(targetName || '').toLowerCase();
    if (!target) return 0;

    let score = 0;
    if (textureInfo.stem === target) score += 100;
    if (textureInfo.stem.includes(target)) score += 40;
    if (target.includes(textureInfo.stem)) score += 40;
    if (textureInfo.stem.includes('diffuse') || textureInfo.stem.includes('albedo') || textureInfo.stem.includes('basecolor') || textureInfo.stem.includes('base_color')) score += 15;
    return score;
  }

  function chooseTextureForMaterial(mat, meshName, index) {
    if (!state.textureUrls.length) return null;

    const mode = $('textureMode').value;
    if (mode === 'none') return null;

    if (mode === 'force') {
      return state.textureUrls[getPrimaryTextureIndex()] || state.textureUrls[0];
    }

    if (mode === 'cycle') {
      return state.textureUrls[index % state.textureUrls.length];
    }

    let best = null;
    let bestScore = -1;
    for (const tex of state.textureUrls) {
      const score =
        scoreTextureForTarget(tex, mat?.name) +
        scoreTextureForTarget(tex, meshName);

      if (score > bestScore) {
        best = tex;
        bestScore = score;
      }
    }

    return best || state.textureUrls[getPrimaryTextureIndex()] || state.textureUrls[0];
  }

  function loadTextureFromInfo(info, manager) {
    const ext = info.file.name.toLowerCase().split('.').pop();
    const loader = ext === 'tga' ? new TGALoader(manager) : new THREE.TextureLoader(manager);
    const texture = loader.load(info.url);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = true;
    return texture;
  }

  function applySelectedTextures() {
    if (!currentModel) {
      setStatus('Open a model first.', 'error');
      return;
    }

    if (!state.textureUrls.length) {
      setStatus('Choose the texture files together with the FBX.', 'error');
      return;
    }

    const manager = makeLocalManager();
    let applied = 0;
    let index = 0;

    currentModel.traverse(obj => {
      if (!obj.isMesh || !obj.material) return;

      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];

      for (const mat of materials) {
        const chosen = chooseTextureForMaterial(mat, obj.name, index++);
        if (!chosen) continue;

        try {
          if (mat.map) mat.map.dispose?.();

          const tex = loadTextureFromInfo(chosen, manager);
          mat.map = tex;

          if (mat.color) mat.color.set(0xffffff);
          if ('roughness' in mat) mat.roughness = 0.75;
          if ('metalness' in mat) mat.metalness = 0.0;

          mat.needsUpdate = true;
          applied++;
        } catch (err) {
          console.warn('Could not apply texture', chosen.file.name, err);
        }
      }
    });

    setStatus(applied ? `Textures put on ${applied} ${applied === 1 ? 'material' : 'materials'}.` : 'No material was changed.', applied ? 'success' : '');
  }

  async function loadGltfUrl(url, name = 'Model', manager = undefined) {
    const loader = new GLTFLoader(manager);
    await new Promise((resolve, reject) => {
      loader.load(url, gltf => {
        showModel(gltf.scene || gltf.scenes[0], name);
        resolve();
      }, undefined, reject);
    });
  }

  async function loadFbxFile(file, name = 'FBX Model', manager = undefined) {
    const loader = new FBXLoader(manager);
    const originalBuffer = await file.arrayBuffer();

    // Some packed FBX files expose embedded texture names as "something.fbm".
    // FBXLoader treats the extension as the image type and refuses to decode it.
    // Patch the binary before parsing so embedded images are attempted as PNG/JPG/etc.
    const patch = patchFbxFbmTextureReferences(originalBuffer, getEmbeddedTextureExtensionHint());
    const bufferToParse = patch.replacements ? patch.buffer : originalBuffer;

    if (patch.replacements) {
      state.patchedUploadFile = new File(
        [patch.buffer],
        file.name.replace(/\.fbx$/i, `_patched_${patch.replacement.slice(1)}.fbx`),
        { type: file.type || 'application/octet-stream', lastModified: file.lastModified }
      );
    }

    missingTextures = false;
    showModel(loader.parse(bufferToParse, ''), name);
    if (missingTextures && !state.selectedTextures.length) return 'Some packed textures did not load. Try another type under FBX textures.';
    if (state.selectedTextures.length) applySelectedTextures();
    if (patch.replacements) return `${name} is open. ${patch.replacements} packed texture names were changed to ${patch.replacement}.`;
  }

  async function loadZipFromBlob(blob, name) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const archive = await new Promise((resolve, reject) => {
      unzip(bytes, { filter: entry => !entry.name.endsWith('/') }, (error, result) => error ? reject(error) : resolve(result));
    });
    const files = Object.keys(archive);
    const glb = files.find(file => file.toLowerCase().endsWith('.glb'));
    const gltf = files.find(file => file.toLowerCase().endsWith('.gltf'));

    if (glb) {
      const url = URL.createObjectURL(new Blob([archive[glb]]));
      modelUrls.push(url);
      return loadGltfUrl(url, name);
    }
    if (!gltf) throw new Error('there is no GLB or glTF in this ZIP. It can still be uploaded.');

    const map = new Map();
    for (const entry of files) {
      const url = URL.createObjectURL(new Blob([archive[entry]]));
      modelUrls.push(url);
      const path = entry.replaceAll('\\', '/');
      map.set(path, url);
      map.set(path.split('/').pop(), url);
    }

    const path = gltf.replaceAll('\\', '/');
    const base = path.slice(0, path.lastIndexOf('/') + 1);
    const manager = new THREE.LoadingManager();
    manager.setURLModifier(raw => {
      const clean = normalizeAssetPath(raw);
      return map.get(base + clean) || map.get(clean) || map.get(clean.split('/').pop()) || raw;
    });

    const loader = new GLTFLoader(manager);
    const text = strFromU8(archive[gltf]);
    await new Promise((resolve, reject) => {
      loader.parse(text, '', parsed => {
        showModel(parsed.scene || parsed.scenes[0], name);
        resolve();
      }, reject);
    });
  }

  async function loadLocalFile(file) {
    clear();
    const n = file.name.toLowerCase();
    const manager = makeLocalManager();

    if (n.endsWith('.zip')) return loadZipFromBlob(file, file.name);
    if (n.endsWith('.fbx')) return loadFbxFile(file, file.name, manager);

    const url = URL.createObjectURL(file);
    modelUrls.push(url);
    return loadGltfUrl(url, file.name, manager);
  }

  async function loadFromSketchfabDownload(url, zipped, name) {
    clear();
    if (!zipped) return loadGltfUrl(url, name);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Error ${res.status}`);
    return loadZipFromBlob(await res.blob(), name);
  }

  const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  resizeObserver?.observe(canvas.parentElement);
  addEventListener('resize', resize);
  resize();

  function animate() {
    controls.update();
    renderer.render(scene, camera);
    requestAnimationFrame(animate);
  }
  animate();

  return {
    loadLocalFile,
    loadUrl: loadGltfUrl,
    loadFromSketchfabDownload,
    clear,
    frame,
    applySelectedTextures,
    toggleGrid: () => (grid.visible = !grid.visible),
    toggleWireframe: () => {
      wireframe = !wireframe;
      setWire(currentModel, wireframe);
      return wireframe;
    },
  };
}

const viewer = createViewer();
setupUI();
