const $ = id => document.getElementById(id);
const SVG_NS = 'http://www.w3.org/2000/svg';
const SHAPES = 'rect,circle,ellipse,path,text,image,line,polyline,polygon,use';
const GRID = 10;

const input = $('svgInput');
const canvasSide = $('canvas-side');
const paper = document.querySelector('.svg-paper');
const render = $('svg-render');
const handles = { tl: $('h-tl'), tr: $('h-tr'), bl: $('h-bl'), br: $('h-br') };
// Its own tree, so <style> and ids inside a drawing cannot touch the page.
const sheet = render.attachShadow({ mode: 'open' });

let svg = null, selectedEls = [], currentTool = 'select', zoom = 1, fitted = true;
let undoStack = [], redoStack = [], saved = input.value, typing = 0;

if (window.registerDashboardThemeSync) window.registerDashboardThemeSync();

function setStatus(text, tone) {
    $('status').textContent = text;
    if (tone) $('status').dataset.tone = tone; else delete $('status').dataset.tone;
}

// --- History ---
function saveState() {
    if (input.value === saved) return;
    undoStack.push(saved);
    if (undoStack.length > 50) undoStack.shift();
    redoStack = [];
    saved = input.value;
    showHistory();
}
function showHistory() {
    $('undoButton').disabled = !undoStack.length;
    $('redoButton').disabled = !redoStack.length;
}
function step(from, to) {
    clearTimeout(typing);
    if (input.value !== saved) saveState();
    if (!from().length) return;
    to().push(saved);
    input.value = saved = from().pop();
    updatePreview();
    showHistory();
}
function undo() { step(() => undoStack, () => redoStack); }
function redo() { step(() => redoStack, () => undoStack); }

// --- Code to picture ---
function parseSvg(code) {
    let text = code.trim();
    const open = text.match(/<svg\b[^>]*>/i)?.[0];
    if (!open) throw new Error('The code needs an <svg> element.');
    let fixed = open;
    if (!/\sxmlns\s*=/.test(open)) fixed = fixed.replace(/<svg/i, `<svg xmlns="${SVG_NS}"`);
    if (/\sxlink:/.test(text) && !/xmlns:xlink/.test(text)) fixed = fixed.replace(/<svg/i, '<svg xmlns:xlink="http://www.w3.org/1999/xlink"');
    text = text.replace(open, () => fixed);
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
    const error = doc.querySelector('parsererror');
    if (error || doc.documentElement.localName !== 'svg') {
        const line = error?.textContent.match(/line (\d+)/)?.[1];
        throw new Error(`The code has an error${line ? ` on line ${line}` : ''}. The picture shows the last working version.`);
    }
    // Opened files must not run code inside the app.
    doc.querySelectorAll('script').forEach(el => el.remove());
    for (const el of doc.querySelectorAll('*')) for (const { name, value } of [...el.attributes])
        if (/^on/i.test(name) || /^\s*javascript:/i.test(value)) el.removeAttribute(name);
    return document.importNode(doc.documentElement, true);
}

function docSize() {
    const box = svg.viewBox.baseVal, read = name => {
        const value = svg.getAttribute(name) || '';
        return value.includes('%') ? 0 : parseFloat(value);
    };
    const ratio = box?.width ? box.height / box.width : 1;
    const width = read('width') || read('height') / ratio || box?.width || 500;
    return { width, height: read('height') || width * ratio };
}

function updatePreview() {
    try {
        svg = parseSvg(input.value);
    } catch (error) {
        setStatus(error.message, 'error');
        return false;
    }
    setStatus('');
    const style = document.createElement('style');
    style.textContent = ':host>svg{position:absolute;left:0;top:0;display:block;overflow:visible;transform-origin:0 0;user-select:none}';
    sheet.replaceChildren(style, svg);
    selectedEls = [];
    if (fitted) fit(); else layout();
    showSelection();
    return true;
}

input.addEventListener('input', () => {
    clearTimeout(typing);
    typing = setTimeout(() => { if (updatePreview()) saveState(); }, 250);
});

function syncCode(save = true) {
    const view = svg.getAttribute('style');
    for (const name of ['transform', 'width', 'height']) svg.style.removeProperty(name);
    if (!svg.getAttribute('style')) svg.removeAttribute('style');
    input.value = new XMLSerializer().serializeToString(svg);
    svg.setAttribute('style', view);
    if (save) saveState();
}

// --- Zoom ---
function layout() {
    const { width, height } = docSize();
    paper.style.width = `${width * zoom}px`;
    paper.style.height = `${height * zoom}px`;
    paper.style.backgroundSize = `${GRID * zoom}px ${GRID * zoom}px`;
    svg.style.width = `${width}px`;
    svg.style.height = `${height}px`;
    svg.style.transform = `scale(${zoom})`;
    $('zoomFit').textContent = `${Math.round(zoom * 100)}%`;
    $('docWidth').value = round(width);
    $('docHeight').value = round(height);
    updateHandlePositions();
}
function fit() {
    const { width, height } = docSize(), pad = parseFloat(getComputedStyle(canvasSide).paddingLeft) * 2;
    zoom = Math.max(.02, Math.min(8, (canvasSide.offsetWidth - pad) / width, (canvasSide.offsetHeight - pad) / height));
    fitted = true;
    layout();
}
function zoomTo(next) {
    const box = canvasSide;
    const x = (box.scrollLeft + box.clientWidth / 2) / box.scrollWidth, y = (box.scrollTop + box.clientHeight / 2) / box.scrollHeight;
    zoom = Math.max(.02, Math.min(16, next));
    fitted = false;
    layout();
    box.scrollTo(x * box.scrollWidth - box.clientWidth / 2, y * box.scrollHeight - box.clientHeight / 2);
}
$('zoomIn').onclick = () => zoomTo(zoom * 1.25);
$('zoomOut').onclick = () => zoomTo(zoom / 1.25);
$('zoomFit').onclick = () => fit();
canvasSide.addEventListener('wheel', e => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    zoomTo(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
}, { passive: false });
new ResizeObserver(() => { if (svg) fitted ? fit() : updateHandlePositions(); }).observe(canvasSide);

for (const [id, name] of [['docWidth', 'width'], ['docHeight', 'height']]) $(id).onchange = () => {
    const value = parseFloat($(id).value);
    if (!(value >= 1 && value <= 20000)) { layout(); return; }
    // At natural size the paper grows with the number; a scaled drawing only gets a new output size.
    const box = svg.viewBox.baseVal, natural = box && Math.abs(box[name] - docSize()[name]) < .01;
    const other = name === 'width' ? 'height' : 'width', size = docSize();
    svg.setAttribute(name, value);
    svg.setAttribute(other, size[other]);
    if (natural) box[name] = value;
    syncCode();
    fitted ? fit() : layout();
};

// --- Tools ---
function setTool(tool) {
    currentTool = tool;
    document.querySelectorAll('.tool-btn').forEach(btn => {
        const active = btn.id === `tool-${tool}`;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', active);
    });
    render.classList.toggle('drawing', tool !== 'select');
    if (tool !== 'select') deselectAll();
}

const matrixPoint = (e, inverse) => new DOMPoint(e.clientX, e.clientY).matrixTransform(inverse);
const inverseOf = el => DOMMatrix.fromMatrix(el.getScreenCTM()).inverse();
const number = (el, name) => parseFloat(el.getAttribute(name)) || 0;
const round = value => Math.round(value * 100) / 100;
const snap = value => Math.round(value / GRID) * GRID;
function set(el, values) { for (const name in values) el.setAttribute(name, round(values[name])); }

function follow(e, move, done) {
    const target = e.currentTarget, abort = new AbortController(), options = { signal: abort.signal };
    e.preventDefault();
    target.setPointerCapture(e.pointerId);
    target.addEventListener('pointermove', move, options);
    for (const type of ['pointerup', 'pointercancel']) target.addEventListener(type, () => { abort.abort(); done(); }, options);
}

render.addEventListener('pointerdown', e => {
    if (!svg || e.button) return;
    document.activeElement?.blur();
    if (currentTool !== 'select') { draw(e); return; }
    const el = e.composedPath()[0].closest?.(SHAPES), multi = e.ctrlKey || e.shiftKey || e.metaKey;
    if (!el) { if (!multi) deselectAll(); return; }
    if (multi || !selectedEls.includes(el)) toggleSelection(el, multi);
    if (selectedEls.includes(el)) startMove(e);
});
render.addEventListener('dblclick', () => { if (!$('textField').hidden) { $('textInput').focus(); $('textInput').select(); } });

function startMove(e) {
    const items = selectedEls.map(mover);
    let moved = false;
    follow(e, ev => {
        if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 3) return;
        moved = true;
        items.forEach(item => {
            const a = matrixPoint(e, item.inverse), b = matrixPoint(ev, item.inverse);
            item.to(b.x - a.x, b.y - a.y, ev.ctrlKey);
        });
        updateHandlePositions();
        syncCode(false);
    }, () => { if (moved) syncCode(); });
}

// Moves one element: by its own position when it has one, otherwise by a transform.
function mover(el) {
    const inverse = inverseOf(el.parentNode), transform = el.getAttribute('transform') || '';
    const [x, y] = /^(circle|ellipse)$/.test(el.localName) ? ['cx', 'cy'] : ['x', 'y'];
    const own = !transform && /^(circle|ellipse|rect|image|text|use)$/.test(el.localName) && !el.querySelector('tspan');
    const startX = own ? number(el, x) : 0, startY = own ? number(el, y) : 0;
    return { inverse, to(dx, dy, snapped) {
        let nx = startX + dx, ny = startY + dy;
        if (snapped) { nx = snap(nx); ny = snap(ny); }
        if (own) set(el, { [x]: nx, [y]: ny });
        else el.setAttribute('transform', `translate(${round(nx)} ${round(ny)}) ${transform}`.trim());
    } };
}

Object.entries(handles).forEach(([key, handle]) => handle.addEventListener('pointerdown', e => {
    if (selectedEls.length !== 1) return;
    const el = selectedEls[0], inverse = inverseOf(el), box = el.getBBox(), transform = el.getAttribute('transform') || '';
    const start = { font: parseFloat(getComputedStyle(el).fontSize), x: number(el, 'x'), y: number(el, 'y') };
    const left = key[1] === 'l', top = key[0] === 't';
    // The opposite corner stays where it is.
    const ax = left ? box.x + box.width : box.x, ay = top ? box.y + box.height : box.y;
    follow(e, ev => {
        const p = matrixPoint(ev, inverse);
        if (ev.ctrlKey) { p.x = snap(p.x); p.y = snap(p.y); }
        const width = Math.max(1, left ? ax - p.x : p.x - ax), height = Math.max(1, top ? ay - p.y : p.y - ay);
        const cx = left ? ax - width / 2 : ax + width / 2, cy = top ? ay - height / 2 : ay + height / 2;
        if (/^(rect|image)$/.test(el.localName)) set(el, { x: left ? ax - width : ax, y: top ? ay - height : ay, width, height });
        else if (el.localName === 'circle') {
            const r = Math.max(width, height) / 2;
            set(el, { r, cx: left ? ax - r : ax + r, cy: top ? ay - r : ay + r });
        } else if (el.localName === 'ellipse') set(el, { rx: width / 2, ry: height / 2, cx, cy });
        else if (el.localName === 'text' && !el.children.length) {
            const k = Math.max(4 / start.font, height / box.height);
            el.style.removeProperty('font-size');
            set(el, { 'font-size': start.font * k, x: ax + (start.x - ax) * k, y: ay + (start.y - ay) * k });
        } else {
            const sx = box.width ? width / box.width : 1, sy = box.height ? height / box.height : 1;
            el.setAttribute('transform', `${transform} translate(${round(ax)} ${round(ay)}) scale(${+sx.toFixed(4)} ${+sy.toFixed(4)}) translate(${round(-ax)} ${round(-ay)})`.trim());
        }
        updateHandlePositions();
        syncCode(false);
    }, () => syncCode());
}));

function draw(e) {
    const inverse = inverseOf(svg), from = matrixPoint(e, inverse), tool = currentTool, el = document.createElementNS(SVG_NS, tool);
    if (e.ctrlKey) { from.x = snap(from.x); from.y = snap(from.y); }
    el.setAttribute('fill', tool === 'text' ? '#222222' : '#007acc');
    const place = (cx, cy, w, h) => {
        if (tool === 'rect') set(el, { x: cx - w / 2, y: cy - h / 2, width: w, height: h });
        else if (tool === 'circle') set(el, { cx, cy, r: w / 2 });
        else set(el, { cx, cy, rx: w / 2, ry: h / 2 });
    };
    if (tool === 'text') {
        set(el, { x: from.x, y: from.y, 'font-size': 24 });
        el.setAttribute('font-family', 'Arial, sans-serif');
        el.textContent = 'Text';
    } else place(from.x, from.y, tool === 'ellipse' ? 70 : 50, tool === 'ellipse' ? 40 : 50);
    if (svg.lastChild?.nodeType === 3 && !svg.lastChild.data.trim()) svg.lastChild.remove();
    svg.append('\n  ', el, '\n');
    follow(e, ev => {
        if (tool === 'text' || Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 4) return;
        const to = matrixPoint(ev, inverse);
        if (ev.ctrlKey) { to.x = snap(to.x); to.y = snap(to.y); }
        let w = Math.max(1, Math.abs(to.x - from.x)), h = Math.max(1, Math.abs(to.y - from.y));
        if (tool === 'circle') w = h = Math.max(w, h);
        place(from.x + (to.x < from.x ? -w : w) / 2, from.y + (to.y < from.y ? -h : h) / 2, w, h);
    }, () => {
        syncCode();
        setTool('select');
        toggleSelection(el, false);
        if (tool === 'text') { $('textInput').focus(); $('textInput').select(); }
    });
}

// --- Selection ---
function toggleSelection(el, multi) {
    if (!multi) selectedEls = [el];
    else if (selectedEls.includes(el)) selectedEls = selectedEls.filter(e => e !== el);
    else selectedEls.push(el);
    showSelection();
}
function deselectAll() { selectedEls = []; showSelection(); }

const probe = document.createElement('canvas').getContext('2d');
function hex(color) {
    probe.fillStyle = '#000000';
    probe.fillStyle = color;
    const value = probe.fillStyle;
    if (value[0] === '#') return value;
    return '#' + value.match(/[\d.]+/g).slice(0, 3).map(n => Math.round(n).toString(16).padStart(2, '0')).join('');
}

function showSelection() {
    const count = selectedEls.length, target = selectedEls[0];
    $('sel-count').textContent = `${count} selected`;
    $('controls').hidden = !count;
    $('noSelection').hidden = !!count;
    const editable = count === 1 && target.localName === 'text' && !target.children.length;
    $('textField').hidden = !editable;
    if (count) {
        const style = getComputedStyle(target);
        for (const name of ['fill', 'stroke']) {
            const on = style[name] !== 'none';
            $(`${name}On`).checked = on;
            $(`${name}Picker`).disabled = !on;
            if (on) $(`${name}Picker`).value = hex(style[name]);
        }
        $('strokeWidth').value = parseFloat(style.strokeWidth);
        $('strokeWidth').disabled = style.stroke === 'none';
        $('strokeWidthValue').textContent = parseFloat(style.strokeWidth);
        if (editable) $('textInput').value = target.textContent;
    }
    updateHandlePositions();
}

function updateHandlePositions() {
    const origin = paper.getBoundingClientRect();
    $('selection').replaceChildren(...selectedEls.map(el => {
        const box = el.getBoundingClientRect(), mark = document.createElement('i');
        mark.style.cssText = `left:${box.left - origin.left}px;top:${box.top - origin.top}px;width:${box.width}px;height:${box.height}px`;
        return mark;
    }));
    const single = selectedEls.length === 1;
    const box = single && selectedEls[0].getBBox(), matrix = single && DOMMatrix.fromMatrix(selectedEls[0].getScreenCTM());
    for (const key in handles) {
        handles[key].hidden = !single;
        if (!single) continue;
        const p = new DOMPoint(box.x + (key[1] === 'r' ? box.width : 0), box.y + (key[0] === 'b' ? box.height : 0)).matrixTransform(matrix);
        handles[key].style.left = `${p.x - origin.left}px`;
        handles[key].style.top = `${p.y - origin.top}px`;
    }
}

function paint(name, value) {
    selectedEls.forEach(el => {
        el.style.removeProperty(name);
        el.setAttribute(name, value);
        // Rules in the drawing's own <style> are stronger than an attribute.
        if (svg.querySelector('style')) el.style.setProperty(name, value);
        if (!el.getAttribute('style')) el.removeAttribute('style');
    });
    syncCode(false);
    updateHandlePositions();
}
for (const name of ['fill', 'stroke']) {
    $(`${name}Picker`).oninput = e => paint(name, e.target.value);
    $(`${name}Picker`).onchange = () => saveState();
    $(`${name}On`).onchange = e => { paint(name, e.target.checked ? $(`${name}Picker`).value : 'none'); saveState(); showSelection(); };
}
$('strokeWidth').oninput = e => { paint('stroke-width', e.target.value); $('strokeWidthValue').textContent = e.target.value; };
$('strokeWidth').onchange = () => saveState();
$('textInput').oninput = e => {
    if (selectedEls[0]?.localName !== 'text') return;
    selectedEls[0].textContent = e.target.value;
    updateHandlePositions();
    syncCode(false);
};
$('textInput').onchange = () => saveState();

function moveLayer(dir) {
    if (!selectedEls.length) return;
    for (const el of dir === 'front' ? selectedEls : [...selectedEls].reverse()) {
        const parent = el.parentNode, indent = el.previousSibling;
        const nodes = indent?.nodeType === 3 && !indent.data.trim() ? [indent, el] : [el];
        const last = parent.lastChild;
        if (dir === 'back') parent.prepend(...nodes);
        else if (last?.nodeType === 3 && last !== indent && !last.data.trim()) last.before(...nodes);
        else parent.append(...nodes);
    }
    syncCode();
}
function removeSelected() {
    if (!selectedEls.length) return;
    selectedEls.forEach(el => el.remove());
    deselectAll();
    syncCode();
}
$('deleteButton').onclick = removeSelected;

window.addEventListener('keydown', e => {
    const isCtrl = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
    if (isCtrl && (key === 'z' || key === 'y')) {
        e.preventDefault();
        key === 'y' || e.shiftKey ? redo() : undo();
        return;
    }
    if (e.target.matches?.('textarea, input:not([type="checkbox"])') || isCtrl || e.altKey) return;
    const tool = { v: 'select', r: 'rect', c: 'circle', e: 'ellipse', t: 'text' }[key];
    if (tool) { e.preventDefault(); setTool(tool); return; }
    if (key === 'escape') { setTool('select'); deselectAll(); return; }
    if (!selectedEls.length) return;
    if (key === 'delete' || key === 'backspace') { e.preventDefault(); removeSelected(); return; }
    const arrow = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[key];
    if (arrow) {
        e.preventDefault();
        const by = e.shiftKey ? 10 : 1;
        selectedEls.map(mover).forEach(item => item.to(arrow[0] * by, arrow[1] * by));
        syncCode();
        updateHandlePositions();
    }
});

// --- Files ---
function openCode(code) {
    const before = input.value;
    input.value = code;
    fitted = true;
    if (updatePreview()) { saveState(); return true; }
    input.value = before;
    return false;
}
function openImage(url, name = 'The image') {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
        const width = img.naturalWidth || 512, height = img.naturalHeight || 512;
        openCode(`<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="${SVG_NS}">\n  <image href="${url.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}" width="${width}" height="${height}"/>\n</svg>`);
    };
    img.onerror = () => setStatus(`${name} could not be opened. Use an SVG, PNG, JPEG or WebP file.`, 'error');
    img.src = url;
}
async function openFile(file) {
    if (!file) return;
    if (/svg|xml/.test(file.type) || /\.svg$/i.test(file.name)) {
        if (!openCode(await file.text())) setStatus(`${file.name} is not a working SVG file.`, 'error');
        return;
    }
    const reader = new FileReader();
    reader.onload = () => openImage(reader.result, file.name);
    reader.readAsDataURL(file);
}
$('svgFile').onchange = e => { openFile(e.target.files[0]); e.target.value = ''; };
window.addEventListener('dragover', e => { e.preventDefault(); canvasSide.classList.add('drag-over'); });
window.addEventListener('dragleave', e => { if (!e.relatedTarget) canvasSide.classList.remove('drag-over'); });
window.addEventListener('drop', e => { e.preventDefault(); canvasSide.classList.remove('drag-over'); openFile(e.dataTransfer.files[0]); });

$('downloadSvg').onclick = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([input.value], { type: 'image/svg+xml' }));
    link.download = 'edited-vector.svg';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    setStatus('Saved edited-vector.svg.', 'success');
};
$('copyCode').onclick = async () => {
    try { await navigator.clipboard.writeText(input.value); }
    catch { input.select(); document.execCommand('copy'); }
    setStatus('Code copied.', 'success');
};

// --- Dashboard ---
async function loadDashboardImagePayload(payload) {
    const text = String(payload?.textContent || '');
    if (/<svg\b/i.test(text)) {
        if (!openCode(text)) throw new Error('The SVG code has an error.');
        return;
    }
    const url = String(payload?.dataUrl || payload?.imageUrl || payload?.previewImageUrl || payload?.url || '').trim();
    if (!url) return;
    if (/^data:image\/svg/i.test(url) || /\.svg(\?|$)/i.test(url)) {
        if (openCode(await (await fetch(url)).text())) return;
    }
    openImage(url);
}

function describeCurrentAssets() {
    const svgText = input.value || '';
    return [{
        kind: 'text',
        title: 'Edited SVG',
        fileName: 'edited-vector.svg',
        mimeType: 'image/svg+xml',
        textContent: svgText,
        previewKind: 'text',
        previewText: svgText,
        sourceDetail: 'Current SVG document from SVG Editor.',
        metadata: { sourceTool: 'svg-editor', resourceFormat: 'svg' }
    }];
}

if (window.registerDashboardToolBridge) window.registerDashboardToolBridge({ onLoadAsset: loadDashboardImagePayload });
window.__urageToolDescribeCurrentAssets = describeCurrentAssets;
window.__urageToolDescribeCurrentAsset = () => describeCurrentAssets()[0] || null;

updatePreview();
