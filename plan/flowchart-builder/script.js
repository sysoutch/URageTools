(() => {
'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const COLORS = [['#6d5dfc', 'Indigo'], ['#2563eb', 'Blue'], ['#0ea5e9', 'Sky'], ['#16a34a', 'Green'], ['#f59e0b', 'Amber'], ['#ef4444', 'Red'], ['#64748b', 'Slate'], ['#111827', 'Ink']];
const ICONS = {
  user:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="7" r="4"/><path d="M2.5 21v-2a6.5 6.5 0 0 1 13 0v2"/><path d="M16 4.5a3.7 3.7 0 0 1 0 7M17 14.2c2.6.9 4.5 3.4 4.5 6.3"/></svg>',
  bot:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="7" width="16" height="12" rx="3"/><path d="M12 3v4M8 12h.01M16 12h.01M8 16h8"/></svg>',
  telegram:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M21.7 3.4 18.5 19c-.2 1.1-.9 1.4-1.8.9l-4.9-3.6-2.4 2.3c-.3.3-.5.5-1 .5l.4-5 9.1-8.2c.4-.4-.1-.6-.6-.2L6 12.8l-4.8-1.5c-1-.3-1.1-1 .2-1.5L20 2.6c.9-.3 1.7.2 1.7.8Z"/></svg>',
  braces:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M8 3H5v18h3M16 3h3v18h-3"/><path d="M10 15V9l2 4 2-4v6"/></svg>',
  display:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg>',
  gear:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6V21h-4v-.1a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H3v-4h.1a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.6V3h4v.1a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1H21v4h-.1a1.7 1.7 0 0 0-1.5 1Z"/></svg>',
  database:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/></svg>',
  layers:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/></svg>',
  cloud:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M17.5 19H7a5 5 0 0 1-.5-10A6.5 6.5 0 0 1 19 10.8 4.2 4.2 0 0 1 17.5 19Z"/></svg>',
  code:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m8 9-4 3 4 3M16 9l4 3-4 3M14 5l-4 14"/></svg>',
  cube:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/></svg>',
  folder:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h7l2 2h9v11H3V6Z"/></svg>',
  share:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="6" cy="12" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="18" cy="18" r="2"/><path d="m8 11 8-4M8 13l8 4"/></svg>',
  terminal:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3M12 15h5"/></svg>',
  note:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 3h14v14l-4 4H5V3Z"/><path d="M15 21v-4h4M8 8h8M8 12h6"/></svg>'
};
const TYPES = [
  ['service', 'Service', 'gear'], ['database', 'Database', 'database'], ['queue', 'Queue', 'layers'], ['bot', 'Bot', 'bot'], ['user', 'User', 'user'],
  ['cloud', 'Cloud', 'cloud'], ['api', 'API / code', 'code'], ['worker', 'Worker', 'terminal'], ['storage', 'Storage', 'folder'], ['3d', '3D / render', 'cube']
];

function demo() {
  const nodes = [
    {id:'users',x:1035,y:58,w:330,title:'Users',subtitle:'Chat / Commands / Requests',details:[], footer:'',color:'#111827',icon:'user',kind:'compact',z:12},
    {id:'discord',x:315,y:240,w:285,title:'Discord Bot',subtitle:'',details:['Slash Commands','Message Handling','Events / Interactions'], footer:'bots/discord-bot',color:'#6d5dfc',icon:'bot',kind:'service',z:12},
    {id:'telegram',x:710,y:240,w:285,title:'Telegram Bot',subtitle:'',details:['Commands','Message Handling','Events / Interactions'], footer:'bots/telegram-bot',color:'#0ea5e9',icon:'telegram',kind:'service',z:12},
    {id:'matrix',x:1105,y:240,w:285,title:'Matrix Bot',subtitle:'',details:['Commands','Message Handling','Events / Interactions'], footer:'bots/matrix-bot',color:'#16a34a',icon:'braces',kind:'service',z:12},
    {id:'dashboard',x:315,y:575,w:320,title:'Dashboard (Web UI)',subtitle:'',details:['Runtime Control','Bot Management','Theme Management','Logs & Monitoring','Settings'], footer:'dashboard/src',color:'#2563eb',icon:'display',kind:'service',z:12},
    {id:'api',x:710,y:575,w:250,title:'API Server',subtitle:'',details:['REST API','WebSocket','Auth & Roles','Runtime Control'], footer:'',color:'#2563eb',icon:'gear',kind:'service',z:12},
    {id:'db',x:1010,y:575,w:230,title:'Database',subtitle:'SQLite',details:['Settings','Users / Roles','Themes','Logs','Runtime State'], footer:'',color:'#2563eb',icon:'database',kind:'service',z:12},
    {id:'queue',x:1290,y:575,w:250,title:'Task Queue',subtitle:'BullMQ',details:['Generation Jobs','Status Tracking','Retries / Failures'], footer:'',color:'#2563eb',icon:'layers',kind:'service',z:12},
    {id:'remote',x:1665,y:250,w:300,title:'Remote Generation Workers',subtitle:'',details:['Process Generation Tasks','Scale Out Workloads'], footer:'workers/remote-worker',color:'#7c3aed',icon:'terminal',kind:'service',z:12},
    {id:'comfy',x:595,y:990,w:325,title:'ComfyUI',subtitle:'AI image, video and audio generation',details:['Workflows','Models','LoRAs / Embeddings','Outputs'], footer:'Local or Remote',color:'#16a34a',icon:'share',kind:'service',z:12},
    {id:'blender',x:1085,y:990,w:325,title:'Blender',subtitle:'3D model and animation generation',details:['Python Scripts','Scene Automation','Rendering','Outputs (GLB / FBX / Images)'], footer:'blender-scripts/',color:'#f59e0b',icon:'cube',kind:'service',z:12},
    {id:'storage',x:600,y:1325,w:805,title:'Storage & Assets',subtitle:'Generated Files · Models / Checkpoints · Textures / Materials',details:['Themes (JSON)','User Uploads','Logs'], footer:'data/',color:'#f59e0b',icon:'folder',kind:'compact',z:12}
  ];
  const groups = [
    {id:'gmsg',x:250,y:185,w:1210,h:275,title:'Messengers (Runtimes)',color:'#7c3aed',z:1},
    {id:'gback',x:250,y:515,w:1355,h:310,title:'Dashboard & Backend',color:'#2563eb',z:1},
    {id:'gremote',x:1615,y:180,w:405,h:285,title:'Remote Workers (Optional)',color:'#7c3aed',z:1},
    {id:'ggen',x:545,y:920,w:930,h:300,title:'Generation Pipeline',color:'#16a34a',z:1},
    {id:'gstore',x:545,y:1275,w:930,h:210,title:'Storage & Assets',color:'#f59e0b',z:1}
  ];
  const edges = [
    ['e1','users','discord','request','orthogonal','end',''],['e2','users','telegram','request','orthogonal','end',''],['e3','users','matrix','request','orthogonal','end',''],
    ['e4','discord','api','request','orthogonal','both',''],['e5','telegram','api','request','orthogonal','both',''],['e6','matrix','api','request','orthogonal','both',''],
    ['e7','dashboard','api','request','straight','both',''],['e8','api','db','request','straight','both',''],['e9','db','queue','request','straight','both',''],
    ['e10','queue','remote','job','orthogonal','end',''],['e11','queue','blender','job','orthogonal','end',''],['e12','comfy','blender','data','straight','both','Data / Assets Exchange'],
    ['e13','storage','comfy','generation','orthogonal','end',''],['e14','storage','blender','generation','orthogonal','end','']
  ].map(([id,from,to,style,route,arrow,label])=> ({id,from,to,style,route,arrow,label}));
  return { title: 'URage Studio system architecture', nodes, groups, edges };
}

const ICON_NAMES = { user: 'User', bot: 'Bot', telegram: 'Telegram', braces: 'Code block', display: 'Screen', gear: 'Gear', database: 'Database', layers: 'Layers', cloud: 'Cloud', code: 'Code', cube: 'Cube', folder: 'Folder', share: 'Share', terminal: 'Terminal', note: 'Note' };
const STORAGE_KEY = 'flowcraft-pro';
const GRID = 22;
const ZOOM_MIN = 0.18, ZOOM_MAX = 2.2;
// Selected items are always of one type; edges and groups are selected one at a time.
const S = { nodes: [], groups: [], edges: [], type: null, ids: [], mode: 'select', zoom: 1, panX: 0, panY: 0, snap: true, grid: true, history: [], future: [], drag: null, connect: null, z: 20, title: '' };
const heights = new Map();
const vp = $('#viewport');

const uid = prefix => prefix + '_' + Math.random().toString(36).slice(2, 9);
const icon = name => ICONS[name] || ICONS.gear;
const snap = v => S.snap ? Math.round(v / GRID) * GRID : Math.round(v);
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const esc = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const listOf = type => ({ node: S.nodes, group: S.groups, edge: S.edges }[type] || []);
const selected = () => listOf(S.type).filter(item => S.ids.includes(item.id));
const isTyping = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);

function showToast(text, tone = '') {
  const toast = $('#toast');
  toast.textContent = text;
  toast.dataset.tone = tone;
  toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove('show'), 2600);
}

/* ---------- Data, history, storage ---------- */
const diagram = () => ({ version: 1, title: S.title, nodes: S.nodes, groups: S.groups, edges: S.edges });
const snapshot = () => JSON.stringify(diagram());

function pushHistory(raw = snapshot()) {
  S.history.push(raw);
  if (S.history.length > 60) S.history.shift();
  S.future = [];
  updateUndo();
}

function updateUndo() {
  $('#undoBtn').disabled = !S.history.length;
  $('#redoBtn').disabled = !S.future.length;
}

// Accepts every older save and export; throws when it is not a diagram.
function clean(data) {
  if (!data || !Array.isArray(data.nodes)) throw new Error('This is not a diagram export: it has no list of nodes.');
  const number = (value, fallback) => Number.isFinite(+value) && value !== null ? +value : fallback;
  const color = value => /^#[0-9a-f]{6}$/i.test(value) ? value : '#2563eb';
  const pick = (value, options) => options.includes(value) ? value : options[0];
  const nodes = data.nodes.filter(Boolean).map(n => ({
    id: String(n.id ?? uid('n')), x: number(n.x, 0), y: number(n.y, 0), w: Math.max(120, number(n.w, 276)),
    title: String(n.title ?? ''), subtitle: String(n.subtitle ?? ''), details: Array.isArray(n.details) ? n.details.map(String) : [], footer: String(n.footer ?? ''),
    color: color(n.color), icon: ICONS[n.icon] ? n.icon : 'gear', kind: pick(n.kind, ['service', 'note', 'compact']), z: number(n.z, 10)
  }));
  const ids = new Set(nodes.map(n => n.id));
  return {
    title: String(data.title || 'Imported diagram'), nodes,
    groups: (Array.isArray(data.groups) ? data.groups : []).filter(Boolean).map(g => ({
      id: String(g.id ?? uid('g')), x: number(g.x, 0), y: number(g.y, 0), w: Math.max(180, number(g.w, 480)), h: Math.max(120, number(g.h, 280)),
      title: String(g.title ?? ''), color: color(g.color), z: number(g.z, 1)
    })),
    edges: (Array.isArray(data.edges) ? data.edges : []).filter(Boolean).map(e => ({
      id: String(e.id ?? uid('e')), from: String(e.from), to: String(e.to), style: pick(e.style, ['request', 'job', 'generation', 'data']),
      route: pick(e.route, ['orthogonal', 'curve', 'straight']), arrow: pick(e.arrow, ['end', 'both', 'none']), label: String(e.label ?? '')
    })).filter(e => ids.has(e.from) && ids.has(e.to))
  };
}

function setDiagram(data) {
  Object.assign(S, { nodes: data.nodes, groups: data.groups, edges: data.edges, title: data.title, type: null, ids: [], connect: null });
  S.z = Math.max(20, ...S.nodes.map(n => n.z || 0));
  $('#docTitle').value = S.title;
  renderAll();
}

function undo() {
  if (!S.history.length) return;
  S.future.push(snapshot());
  setDiagram(JSON.parse(S.history.pop()));
}

function redo() {
  if (!S.future.length) return;
  S.history.push(snapshot());
  setDiagram(JSON.parse(S.future.pop()));
}

function saveLocal() {
  try {
    localStorage.setItem(STORAGE_KEY, snapshot());
    showToast('Saved in this browser. It opens again next time.');
  } catch {
    showToast('The browser did not let this page save. Export the JSON instead.', 'error');
  }
}

function readLocal() {
  try { return clean(JSON.parse(localStorage.getItem(STORAGE_KEY))); } catch { return null; }
}

function loadLocal() {
  const saved = readLocal();
  if (!saved) return showToast('There is no save in this browser yet.', 'error');
  pushHistory();
  setDiagram(saved);
  fitView();
  showToast('Last save opened');
}

function importDiagram() {
  const status = $('#importStatus');
  try {
    if (!$('#importText').value.trim()) throw new Error('Open a file or paste the JSON first.');
    const data = clean(JSON.parse($('#importText').value));
    pushHistory();
    setDiagram(data);
    $('#modalback').close();
    openPanel('canvas');
    fitView();
    showToast('Diagram imported');
  } catch (error) {
    status.dataset.tone = 'error';
    if (!$('#modalback').open) showToast('This file is not a diagram.', 'error');
    status.textContent = error instanceof SyntaxError ? 'This is not valid JSON. Use a JSON export of this tool.' : error.message;
  }
}

/* ---------- Geometry ---------- */
const nodeHeight = n => heights.get(n.id) || 92 + n.details.length * 18;
const boxOf = item => ({ x: item.x, y: item.y, w: item.w, h: item.h ?? nodeHeight(item) });
const inside = g => S.nodes.filter(n => {
  const x = n.x + n.w / 2, y = n.y + nodeHeight(n) / 2;
  return x > g.x && x < g.x + g.w && y > g.y && y < g.y + g.h;
});

function bounds(items = [...S.nodes, ...S.groups]) {
  const boxes = items.map(boxOf);
  const x = Math.min(...boxes.map(b => b.x)), y = Math.min(...boxes.map(b => b.y));
  return { x, y, w: Math.max(...boxes.map(b => b.x + b.w)) - x, h: Math.max(...boxes.map(b => b.y + b.h)) - y };
}

function clientToCanvas(cx, cy) {
  const r = vp.getBoundingClientRect();
  return { x: (cx - r.left - S.panX) / S.zoom, y: (cy - r.top - S.panY) / S.zoom };
}

function canvasCenter() {
  openPanel('canvas');
  const r = vp.getBoundingClientRect();
  return clientToCanvas(r.left + r.width / 2, r.top + r.height / 2);
}

function edgePath(e) {
  const a = S.nodes.find(n => n.id === e.from), b = S.nodes.find(n => n.id === e.to);
  if (!a || !b) return null;
  const A = boxOf(a), B = boxOf(b);
  const dx = B.x + B.w / 2 - A.x - A.w / 2, dy = B.y + B.h / 2 - A.y - A.h / 2;
  const sideways = Math.abs(dx) > Math.abs(dy);
  const port = (box, sign) => sideways
    ? { x: box.x + (sign > 0 ? box.w : 0), y: box.y + box.h / 2 }
    : { x: box.x + box.w / 2, y: box.y + (sign > 0 ? box.h : 0) };
  const from = port(A, sideways ? dx : dy), to = port(B, sideways ? -dx : -dy);
  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  if (e.route === 'straight') return { d: `M${from.x},${from.y} L${to.x},${to.y}`, mid };
  const c1 = sideways ? `${mid.x},${from.y}` : `${from.x},${mid.y}`;
  const c2 = sideways ? `${mid.x},${to.y}` : `${to.x},${mid.y}`;
  return { d: e.route === 'curve' ? `M${from.x},${from.y} C${c1} ${c2} ${to.x},${to.y}` : `M${from.x},${from.y} L${c1} L${c2} L${to.x},${to.y}`, mid };
}

/* ---------- Rendering ---------- */
function renderNodes() {
  $('#nodeLayer').innerHTML = S.nodes.map(n => {
    const note = n.kind === 'note';
    const list = note
      ? `<div class="node-list">${esc(n.details.join('\n'))}</div>`
      : n.details.length ? `<ul class="node-list">${n.details.map(line => `<li>${esc(line)}</li>`).join('')}</ul>` : '';
    return `<div class="node ${n.kind}" data-id="${esc(n.id)}" tabindex="0" role="button" aria-label="${esc(n.title || 'Component')}" style="left:${n.x}px;top:${n.y}px;width:${n.w}px;--c:${n.color};z-index:${n.z}">
      <div class="node-main">${note ? '' : `<div class="node-icon">${icon(n.icon)}</div>`}<div class="node-copy"><div class="node-title">${esc(n.title)}</div>${n.subtitle ? `<div class="node-sub">${esc(n.subtitle)}</div>` : ''}${list}</div></div>
      ${n.footer ? `<div class="node-footer"><span class="pill">${esc(n.footer)}</span></div>` : ''}
      ${['t', 'r', 'b', 'l'].map(p => `<div class="port ${p}"></div>`).join('')}</div>`;
  }).join('');
  // Connections end at the real edge of a card, so its height is measured. It is 0 while the canvas tab is hidden.
  $$('.node').forEach(el => { if (el.offsetHeight) heights.set(el.dataset.id, el.offsetHeight); });
}

function renderGroups() {
  $('#groupLayer').innerHTML = S.groups.map(g => `<div class="group" data-id="${esc(g.id)}" style="left:${g.x}px;top:${g.y}px;width:${g.w}px;height:${g.h}px;--c:${g.color};z-index:${g.z}"><div class="group-head">${esc(g.title)}</div><div class="group-resize"></div></div>`).join('');
}

const MARKERS = { request: 'aBlack', job: 'aViolet', generation: 'aGreen', data: 'aCyan' };
function renderEdges() {
  $('#edges').innerHTML = S.edges.map(e => {
    const path = edgePath(e);
    if (!path) return '';
    const marker = `url(#${MARKERS[e.style]})`;
    const isSelected = S.type === 'edge' && S.ids.includes(e.id);
    return `<g class="edge-group" data-edge="${esc(e.id)}"><path class="edge-hit" d="${path.d}"/><path class="edge ${e.style}${isSelected ? ' selected' : ''}" d="${path.d}"${e.arrow !== 'none' ? ` marker-end="${marker}"` : ''}${e.arrow === 'both' ? ` marker-start="${marker}"` : ''}/>${e.label ? `<text class="edge-label" x="${path.mid.x}" y="${path.mid.y - 8}" text-anchor="middle">${esc(e.label)}</text>` : ''}</g>`;
  }).join('');
}

function renderMini() {
  const r = vp.getBoundingClientRect();
  const empty = !S.nodes.length && !S.groups.length;
  $('.minimap').hidden = $('#emptyCanvas').hidden = true;
  (empty ? $('#emptyCanvas') : $('.minimap')).hidden = false;
  if (empty || !r.width) return;
  const b = bounds(), pad = 80;
  const rect = (item, opacity) => { const box = boxOf(item); return `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="12" fill="${item.color}" fill-opacity="${opacity}" stroke="${item.color}"/>`; };
  $('#miniSvg').setAttribute('viewBox', `${b.x - pad} ${b.y - pad} ${b.w + pad * 2} ${b.h + pad * 2}`);
  $('#miniSvg').innerHTML = S.groups.map(g => rect(g, .15)).join('') + S.nodes.map(n => rect(n, .5)).join('') +
    `<rect class="mini-view" x="${-S.panX / S.zoom}" y="${-S.panY / S.zoom}" width="${r.width / S.zoom}" height="${r.height / S.zoom}"/>`;
}

function applyTransform() {
  $('#canvas').style.transform = `translate(${S.panX}px,${S.panY}px) scale(${S.zoom})`;
  // Every second or fourth line when zoomed out, so the dots never turn into a gray mass.
  let grid = GRID * S.zoom;
  while (grid < 14) grid *= 2;
  vp.style.setProperty('--grid', grid + 'px');
  vp.style.setProperty('--grid-x', S.panX - grid / 2 + 'px');
  vp.style.setProperty('--grid-y', S.panY - grid / 2 + 'px');
  vp.classList.toggle('no-grid', !S.grid);
  $('#zoomLabel').textContent = Math.round(S.zoom * 100) + '%';
  $('#gridBtn').setAttribute('aria-pressed', S.grid);
  $('#snapBtn').setAttribute('aria-pressed', S.snap);
  renderMini();
}

function updateStatus() {
  const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  $('#status').textContent = S.connect ? 'Click the component to connect to. Esc cancels.'
    : S.mode === 'connect' ? 'Click the component to start from.'
    : S.mode === 'pan' ? 'Drag to move the canvas.'
    : `${count(S.nodes.length, 'component')}, ${count(S.edges.length, 'connection')}`;
}

function markSelection() {
  $$('.node').forEach(el => {
    el.classList.toggle('selected', S.type === 'node' && S.ids.includes(el.dataset.id));
    el.classList.toggle('connect-source', S.connect?.from === el.dataset.id);
  });
  $$('.group').forEach(el => el.classList.toggle('selected', S.type === 'group' && S.ids.includes(el.dataset.id)));
  renderEdges();
  renderInspector();
}

function renderAll() {
  renderGroups();
  renderNodes();
  markSelection();
  applyTransform();
  updateStatus();
  updateUndo();
}

function select(type, ids) {
  S.type = ids.length ? type : null;
  S.ids = ids;
  markSelection();
}
const clearSelection = () => select(null, []);

const FIELDS = {
  node: { '#nodeTitleInput': 'title', '#nodeSubInput': 'subtitle', '#nodeDetailsInput': 'details', '#nodeFooterInput': 'footer', '#nodeColorInput': 'color', '#nodeIconInput': 'icon', '#nodeWInput': 'w', '#nodeKindInput': 'kind' },
  edge: { '#edgeLabelInput': 'label', '#edgeStyleInput': 'style', '#edgeRouteInput': 'route', '#edgeArrowInput': 'arrow' },
  group: { '#groupTitleInput': 'title', '#groupColorInput': 'color', '#groupWInput': 'w', '#groupHInput': 'h' }
};
const LIMITS = { '#nodeWInput': [120, 900], '#groupWInput': [180, 3000], '#groupHInput': [120, 3000] };

function renderInspector() {
  const items = selected(), one = items.length === 1;
  $('.workspace').dataset.selected = S.type || 'none';
  $('#inspectorTitle').textContent = !items.length ? 'Inspector' : one ? { node: 'Component', edge: 'Connection', group: 'Group' }[S.type] : `${items.length} components`;
  $('#emptyInspector').hidden = items.length > 0;
  $('#nodeInspector').hidden = !(S.type === 'node' && one);
  $('#edgeInspector').hidden = S.type !== 'edge';
  $('#groupInspector').hidden = S.type !== 'group';
  $('#arrangeInspector').hidden = !(S.type === 'node' || S.type === 'group');
  if (!one) return;
  for (const [field, key] of Object.entries(FIELDS[S.type])) {
    const value = key === 'details' ? items[0].details.join('\n') : items[0][key];
    if (document.activeElement !== $(field)) $(field).value = value;
  }
}

function bindFields() {
  for (const type in FIELDS) for (const [field, key] of Object.entries(FIELDS[type])) {
    const input = $(field);
    let before = null; // One undo step for everything typed into a field.
    const endStep = () => { before = null; };
    input.addEventListener('input', () => {
      const [item] = selected();
      if (S.type !== type || !item) return;
      if (before !== item.id) pushHistory();
      before = item.id;
      if (key === 'details') item.details = item.kind === 'note' ? input.value.split('\n') : input.value.split('\n').filter(Boolean);
      else item[key] = LIMITS[field] ? clamp(+input.value || 0, ...LIMITS[field]) : input.value;
      renderGroups();
      renderNodes();
      markSelection();
      renderMini();
    });
    input.addEventListener('change', endStep);
    input.addEventListener('blur', () => { endStep(); renderInspector(); });
  }
}

/* ---------- Actions ---------- */
function openPanel(name) {
  $('.workspace').dataset.panel = name;
  $$('[data-panel-button]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.panelButton === name)));
  if (name === 'canvas') renderAll();
}

function addNode(data, x, y) {
  pushHistory();
  const node = { id: uid('n'), x: snap(x), y: snap(y), w: 276, title: '', subtitle: '', details: [], footer: '', color: '#2563eb', icon: 'gear', kind: 'service', ...data, z: ++S.z };
  S.nodes.push(node);
  S.type = 'node';
  S.ids = [node.id];
  renderAll();
}

function addComponent(type, iconName, x, y) {
  const title = { database: 'Database', queue: 'Task queue', bot: 'Bot', user: 'Users', cloud: 'Cloud service', api: 'API service', worker: 'Worker', storage: 'Storage', '3d': '3D render' }[type] || 'New service';
  addNode({ title, icon: iconName, details: ['First point', 'Second point'], kind: type === 'user' ? 'compact' : 'service' }, x, y);
}

function duplicateSelected() {
  if (!S.ids.length || S.type === 'edge') return;
  pushHistory();
  const items = selected(), names = new Map();
  const copies = items.map(item => {
    const copy = { ...structuredClone(item), id: uid(S.type[0]), x: item.x + GRID * 2, y: item.y + GRID * 2, title: items.length > 1 ? item.title : item.title + ' copy' };
    if (S.type === 'node') copy.z = ++S.z;
    names.set(item.id, copy.id);
    return copy;
  });
  listOf(S.type).push(...copies);
  S.edges.push(...S.edges.filter(e => names.has(e.from) && names.has(e.to)).map(e => ({ ...e, id: uid('e'), from: names.get(e.from), to: names.get(e.to) })));
  S.ids = copies.map(copy => copy.id);
  renderAll();
}

function deleteSelected() {
  if (!S.ids.length) return;
  pushHistory();
  const keep = item => !S.ids.includes(item.id);
  if (S.type === 'node') {
    S.nodes = S.nodes.filter(keep);
    S.edges = S.edges.filter(e => !S.ids.includes(e.from) && !S.ids.includes(e.to));
  } else if (S.type === 'edge') S.edges = S.edges.filter(keep);
  else S.groups = S.groups.filter(keep);
  S.type = null;
  S.ids = [];
  renderAll();
}

function zMove(dir) {
  if (!S.ids.length || S.type === 'edge') return;
  pushHistory();
  const others = listOf(S.type).filter(item => !S.ids.includes(item.id)).map(item => item.z || 1);
  const z = dir > 0 ? Math.max(0, ...others) + 1 : Math.max(0, Math.min(1, ...others) - 1);
  if (dir < 0) listOf(S.type).forEach(item => { item.z = (item.z || 1) + 1; });
  selected().forEach(item => { item.z = z; });
  S.z = Math.max(S.z, z);
  renderAll();
}

function moveSelected(dx, dy) {
  if (!S.ids.length || S.type === 'edge') return;
  pushHistory();
  const items = selected();
  if (S.type === 'group') items.push(...inside(items[0]));
  items.forEach(item => { item.x += dx; item.y += dy; });
  renderAll();
}

function fitGroup() {
  const [g] = selected();
  if (S.type !== 'group') return;
  const nodes = inside(g);
  if (!nodes.length) return showToast('This group has no components inside.', 'error');
  pushHistory();
  const b = bounds(nodes);
  Object.assign(g, { x: b.x - 40, y: b.y - 55, w: b.w + 80, h: b.h + 95 });
  renderAll();
}

function fitView() {
  const r = vp.getBoundingClientRect();
  if (!r.width) return;
  if (!S.nodes.length && !S.groups.length) Object.assign(S, { zoom: 1, panX: 20, panY: 20 });
  else {
    const b = bounds(), pad = r.width < 600 ? 24 : 64;
    S.zoom = clamp(Math.min((r.width - pad) / b.w, (r.height - pad) / b.h), ZOOM_MIN, 1.15);
    S.panX = (r.width - b.w * S.zoom) / 2 - b.x * S.zoom;
    S.panY = (r.height - b.h * S.zoom) / 2 - b.y * S.zoom;
  }
  applyTransform();
}

function zoomBy(factor, cx, cy) {
  const r = vp.getBoundingClientRect();
  const x = cx === undefined ? r.width / 2 : cx - r.left, y = cy === undefined ? r.height / 2 : cy - r.top;
  const zoom = clamp(S.zoom * factor, ZOOM_MIN, ZOOM_MAX);
  S.panX = x - (x - S.panX) * (zoom / S.zoom);
  S.panY = y - (y - S.panY) * (zoom / S.zoom);
  S.zoom = zoom;
  applyTransform();
}

/* ---------- Connecting ---------- */
function setMode(mode) {
  S.mode = mode;
  if (mode !== 'connect') endConnect();
  $$('#modeSeg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
  document.body.classList.toggle('connect-mode', mode === 'connect');
  vp.classList.toggle('pan-mode', mode === 'pan');
  updateStatus();
}

function endConnect() {
  S.connect = null;
  $('#draftEdge').setAttribute('d', '');
  $$('.connect-source').forEach(el => el.classList.remove('connect-source'));
}

function startConnect(id) {
  setMode('connect');
  S.connect = { from: id };
  S.type = null;
  S.ids = [];
  markSelection();
  updateStatus();
}

function finishConnect(to) {
  if (to === S.connect.from) return;
  pushHistory();
  const edge = { id: uid('e'), from: S.connect.from, to, style: 'request', route: 'orthogonal', arrow: 'end', label: '' };
  S.edges.push(edge);
  S.type = 'edge';
  S.ids = [edge.id];
  setMode('select');
  renderAll();
}

function updateDraft(cx, cy) {
  const n = S.nodes.find(node => node.id === S.connect?.from);
  if (!n) return;
  const p = clientToCanvas(cx, cy), b = boxOf(n);
  $('#draftEdge').setAttribute('d', `M${b.x + b.w / 2},${b.y + b.h / 2} L${p.x},${p.y}`);
}

/* ---------- Mouse, touch and pen ---------- */
const touches = new Map();
let revealTimer;
let spaceDown = false;
const nodeAt = e => document.elementFromPoint(e.clientX, e.clientY)?.closest('.node')?.dataset.id;

vp.addEventListener('pointerdown', e => {
  clearTimeout(revealTimer);
  if (e.button > 1) return;
  vp.setPointerCapture(e.pointerId);
  if (e.pointerType === 'touch') {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2) { S.drag = { kind: 'pinch' }; $('#marquee').hidden = true; return; }
  }
  const nodeId = e.target.closest('.node')?.dataset.id, groupId = e.target.closest('.group')?.dataset.id, edgeId = e.target.closest('[data-edge]')?.dataset.edge;
  const start = clientToCanvas(e.clientX, e.clientY);
  const hit = nodeId || groupId || edgeId;
  if (S.mode === 'pan' || spaceDown || e.altKey || e.button === 1 || (e.pointerType === 'touch' && !hit && S.mode === 'select')) {
    S.drag = { kind: 'pan', x: e.clientX, y: e.clientY, panX: S.panX, panY: S.panY, tap: !hit };
    vp.classList.add('panning');
  } else if (nodeId && (S.mode === 'connect' || e.target.closest('.port'))) {
    if (S.connect) finishConnect(nodeId);
    else {
      startConnect(nodeId);
      S.drag = { kind: 'connect', x: e.clientX, y: e.clientY };
    }
  } else if (nodeId && e.shiftKey) {
    const ids = S.type === 'node' ? S.ids : [];
    select('node', ids.includes(nodeId) ? ids.filter(id => id !== nodeId) : [...ids, nodeId]);
  } else if (nodeId) {
    if (S.type !== 'node' || !S.ids.includes(nodeId)) select('node', [nodeId]);
    startMove(S.nodes.find(n => n.id === nodeId), selected(), start);
  } else if (edgeId) select('edge', [edgeId]);
  else if (groupId && S.mode === 'select') {
    select('group', [groupId]);
    const [g] = selected();
    if (e.target.closest('.group-resize')) S.drag = { kind: 'resize', g, start, w: g.w, h: g.h, before: snapshot() };
    else startMove(g, [g, ...inside(g)], start);
  } else if (S.mode === 'select') {
    clearSelection();
    S.drag = { kind: 'marquee', start };
  }
});

// On narrower windows the inspector opens over the canvas and may cover what was clicked.
function reveal() {
  const panel = $('#inspectorPanel'), el = $('.node.selected, .group.selected');
  if (!el || getComputedStyle(panel).position !== 'absolute') return;
  const item = el.getBoundingClientRect(), view = vp.getBoundingClientRect();
  const shift = Math.min(item.right + 24 - panel.getBoundingClientRect().left, item.left - view.left - 12);
  if (shift <= 0) return;
  S.panX -= shift;
  applyTransform();
}

function startMove(main, items, start) {
  S.drag = { kind: 'move', main, start, before: snapshot(), items: items.map(item => ({ item, x: item.x, y: item.y, el: $$('.node, .group').find(el => el.dataset.id === item.id) })) };
}

vp.addEventListener('pointermove', e => {
  if (touches.has(e.pointerId)) {
    const before = [...touches.values()];
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (S.drag?.kind === 'pinch' && touches.size === 2) {
      const after = [...touches.values()];
      const middle = ([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), gap = ([a, b]) => Math.hypot(a.x - b.x, a.y - b.y) || 1;
      S.panX += middle(after).x - middle(before).x;
      S.panY += middle(after).y - middle(before).y;
      zoomBy(gap(after) / gap(before), middle(after).x, middle(after).y);
      return;
    }
  }
  if (S.connect) updateDraft(e.clientX, e.clientY);
  const drag = S.drag;
  if (!drag) return;
  const p = clientToCanvas(e.clientX, e.clientY);
  if (drag.kind === 'pan') {
    S.panX = drag.panX + e.clientX - drag.x;
    S.panY = drag.panY + e.clientY - drag.y;
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5) drag.tap = false;
    applyTransform();
  } else if (drag.kind === 'move') {
    const from = drag.items.find(entry => entry.item === drag.main);
    const dx = p.x - drag.start.x, dy = p.y - drag.start.y;
    if (!drag.moved && Math.hypot(dx, dy) * S.zoom < 4) return;
    drag.moved = true;
    const stepX = snap(from.x + dx) - from.x, stepY = snap(from.y + dy) - from.y;
    for (const entry of drag.items) {
      entry.item.x = entry.x + stepX;
      entry.item.y = entry.y + stepY;
      entry.el.style.left = entry.item.x + 'px';
      entry.el.style.top = entry.item.y + 'px';
    }
    renderEdges();
    renderMini();
  } else if (drag.kind === 'resize') {
    drag.moved = true;
    drag.g.w = Math.max(180, snap(drag.w + p.x - drag.start.x));
    drag.g.h = Math.max(120, snap(drag.h + p.y - drag.start.y));
    renderGroups();
    markSelection();
    renderMini();
  } else if (drag.kind === 'marquee') {
    drag.box = { x: Math.min(p.x, drag.start.x), y: Math.min(p.y, drag.start.y), w: Math.abs(p.x - drag.start.x), h: Math.abs(p.y - drag.start.y) };
    const { x, y, w, h } = drag.box;
    $('#marquee').hidden = false;
    $('#marquee').style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
  }
});

function endDrag(e) {
  touches.delete(e.pointerId);
  const drag = S.drag;
  if (drag?.kind === 'pinch' && touches.size) return;
  S.drag = null;
  vp.classList.remove('panning');
  $('#marquee').hidden = true;
  if (!drag) return;
  if (drag.moved) pushHistory(drag.before);
  else if (drag.kind === 'move') revealTimer = setTimeout(reveal, 350); // Not in the middle of a double click.
  if (drag.kind === 'pan' && drag.tap && S.mode === 'select' && e.type === 'pointerup') clearSelection();
  if (drag.kind === 'marquee' && drag.box) {
    const m = drag.box;
    select('node', S.nodes.filter(n => { const b = boxOf(n); return b.x < m.x + m.w && b.x + b.w > m.x && b.y < m.y + m.h && b.y + b.h > m.y; }).map(n => n.id));
  }
  // Dragged from a dot: let go on a component to connect. A plain click waits for the second click.
  if (drag.kind === 'connect' && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) {
    const target = nodeAt(e);
    if (target && target !== S.connect?.from) finishConnect(target);
    else { setMode('select'); markSelection(); }
  }
}
vp.addEventListener('pointerup', endDrag);
vp.addEventListener('pointercancel', endDrag);

vp.addEventListener('dblclick', e => {
  if (!nodeAt(e) && S.type !== 'group') return;
  openPanel('inspector');
  const input = $(S.type === 'group' ? '#groupTitleInput' : '#nodeTitleInput');
  input.focus();
  input.select();
});

vp.addEventListener('contextmenu', e => {
  e.preventDefault();
  const nodeId = e.target.closest('.node')?.dataset.id, groupId = e.target.closest('.group')?.dataset.id, edgeId = e.target.closest('[data-edge]')?.dataset.edge;
  if (nodeId && !(S.type === 'node' && S.ids.includes(nodeId))) select('node', [nodeId]);
  else if (edgeId) select('edge', [edgeId]);
  else if (groupId && !nodeId) select('group', [groupId]);
  if (!nodeId && !edgeId && !groupId) return;
  for (const act of ['duplicate', 'front', 'back']) $(`#context [data-act="${act}"]`).hidden = S.type === 'edge';
  $('#context [data-act="connect"]').hidden = !(S.type === 'node' && S.ids.length === 1);
  showMenu($('#context'), e.clientX, e.clientY);
});

// The wheel moves the canvas, with Ctrl it zooms.
vp.addEventListener('wheel', e => {
  e.preventDefault();
  const step = e.deltaMode === 1 ? 32 : 1;
  if (e.ctrlKey || e.metaKey) return zoomBy(clamp(Math.exp(-e.deltaY * step / 600), .8, 1.25), e.clientX, e.clientY);
  S.panX -= (e.shiftKey ? e.deltaY : e.deltaX) * step;
  S.panY -= (e.shiftKey ? 0 : e.deltaY) * step;
  applyTransform();
}, { passive: false });

vp.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
vp.addEventListener('drop', e => {
  e.preventDefault();
  const raw = e.dataTransfer.getData('text/flowcraft');
  if (!raw) return;
  const { type, icon: iconName } = JSON.parse(raw), p = clientToCanvas(e.clientX, e.clientY);
  addComponent(type, iconName, p.x - 138, p.y - 55);
});

function miniMove(e) {
  if (!e.buttons) return;
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform($('#miniSvg').getScreenCTM().inverse()), r = vp.getBoundingClientRect();
  S.panX = r.width / 2 - p.x * S.zoom;
  S.panY = r.height / 2 - p.y * S.zoom;
  applyTransform();
}
$('.minimap').addEventListener('pointerdown', e => { e.currentTarget.setPointerCapture(e.pointerId); miniMove(e); });
$('.minimap').addEventListener('pointermove', miniMove);

/* ---------- Menus ---------- */
function showMenu(menu, x, y) {
  hideMenus();
  menu.hidden = false;
  menu.style.left = clamp(x, 8, innerWidth - menu.offsetWidth - 8) + 'px';
  menu.style.top = clamp(y, 8, innerHeight - menu.offsetHeight - 8) + 'px';
  menu.querySelector('button:not([hidden])').focus({ preventScroll: true });
}

function hideMenus() {
  $$('.context').forEach(menu => { menu.hidden = true; });
  $('#exportBtn').setAttribute('aria-expanded', 'false');
}

$$('.context').forEach(menu => menu.addEventListener('keydown', e => {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const items = [...menu.querySelectorAll('button:not([hidden])')];
  items[(items.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
}));

/* ---------- Export ---------- */
const slug = text => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'flowchart';

function download(extension, blob) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = slug(S.title) + '.' + extension;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  showToast(extension.toUpperCase() + ' downloaded');
}

const measure = document.createElement('canvas').getContext('2d');
function wrap(text, width, font) {
  measure.font = font + ' Arial';
  const lines = [];
  for (const paragraph of String(text).split('\n')) {
    let line = '';
    for (let word of paragraph.split(' ')) {
      const longer = line ? line + ' ' + word : word;
      if (measure.measureText(longer).width <= width) { line = longer; continue; }
      if (line) lines.push(line);
      while (measure.measureText(word).width > width && word.length > 1) {
        let cut = word.length;
        while (cut > 1 && measure.measureText(word.slice(0, cut)).width > width) cut--;
        lines.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      line = word;
    }
    lines.push(line);
  }
  return lines;
}

// Drawn on light paper whatever the theme is, with the same spacing as the cards in style.css.
function svgMarkup() {
  const b = S.nodes.length || S.groups.length ? bounds() : { x: 0, y: 0, w: 800, h: 500 }, pad = 40;
  const w = b.w + pad * 2, h = b.h + pad * 2, colors = { request: '#172033', job: '#7c3aed', generation: '#16a34a', data: '#0284c7' };
  const text = (x, y, size, weight, fill, content, extra = '') => `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}"${extra}>${esc(content)}</text>`;
  let out = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${b.x - pad} ${b.y - pad} ${w} ${h}" font-family="Inter, Arial, sans-serif"><defs>` +
    Object.entries(colors).map(([name, color]) => `<marker id="m-${name}" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto-start-reverse"><path d="M0 0L8 4L0 8Z" fill="${color}"/></marker>`).join('') +
    `</defs><rect x="${b.x - pad}" y="${b.y - pad}" width="${w}" height="${h}" fill="#f7f9fc"/>`;
  const byZ = list => [...list].sort((a, c) => (a.z || 1) - (c.z || 1));
  for (const g of byZ(S.groups)) out += `<rect x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" rx="14" fill="${g.color}" fill-opacity=".06" stroke="${g.color}" stroke-width="1.5"/>` + text(g.x + 15, g.y + 25, 13.5, 600, g.color, g.title);
  for (const e of S.edges) {
    const path = edgePath(e);
    if (path) out += `<path d="${path.d}" fill="none" stroke="${colors[e.style]}" stroke-width="1.7"${e.style === 'job' ? ' stroke-dasharray="8 6"' : ''}${e.arrow !== 'none' ? ` marker-end="url(#m-${e.style})"` : ''}${e.arrow === 'both' ? ` marker-start="url(#m-${e.style})"` : ''}/>`;
  }
  for (const n of byZ(S.nodes)) {
    const note = n.kind === 'note', height = nodeHeight(n), x = n.x + (note ? 16 : 72), width = n.w - (note ? 32 : 88);
    let y = n.y + 15;
    out += `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${height}" rx="12" fill="${note ? '#fffbeb' : '#ffffff'}" stroke="${n.color}" stroke-width="1.5"/>`;
    if (!note) out += `<rect x="${n.x + 16}" y="${n.y + 15}" width="44" height="44" rx="10" fill="${n.color}" fill-opacity=".12"/>` + icon(n.icon).replace('<svg ', `<svg x="${n.x + 25}" y="${n.y + 24}" width="26" height="26" color="${n.color}" `);
    for (const line of wrap(n.title, width, '600 14px')) { out += text(x, y + 14, 14, 600, '#111827', line); y += 18; }
    if (n.subtitle) { y += 2; for (const line of wrap(n.subtitle, width, '12px')) { out += text(x, y + 13, 12, 400, '#475569', line); y += 17; } }
    y += 4;
    for (const point of n.details) {
      if (!note) out += `<circle cx="${x + 4}" cy="${y + 9}" r="2" fill="#1f2937"/>`;
      for (const line of wrap(point, width - (note ? 0 : 14), '12px')) { out += text(x + (note ? 0 : 14), y + 13, 12, 400, '#1f2937', line); y += 18; }
    }
    if (n.footer) {
      measure.font = '500 12px Arial';
      const pill = Math.min(n.w - 24, measure.measureText(n.footer).width + 22);
      out += `<rect x="${n.x + n.w - 13 - pill}" y="${n.y + height - 33}" width="${pill}" height="22" rx="5" fill="${n.color}" fill-opacity=".12"/>` + text(n.x + n.w - 13 - pill / 2, n.y + height - 18, 12, 500, n.color, n.footer, ' text-anchor="middle"');
    }
  }
  for (const e of S.edges) {
    const path = e.label && edgePath(e);
    if (path) out += text(path.mid.x, path.mid.y - 8, 12, 500, '#334155', e.label, ' text-anchor="middle" stroke="#f7f9fc" stroke-width="5" stroke-linejoin="round" paint-order="stroke"');
  }
  return out + '</svg>';
}

function exportPNG() {
  const url = URL.createObjectURL(new Blob([svgMarkup()], { type: 'image/svg+xml' })), img = new Image();
  const fail = () => showToast('The PNG could not be made. Download the SVG instead.', 'error');
  img.onerror = fail;
  img.onload = () => {
    const scale = Math.min(2, 8000 / img.width, 8000 / img.height), canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(blob => blob ? download('png', blob) : fail(), 'image/png');
    URL.revokeObjectURL(url);
  };
  img.src = url;
}

async function exportAs(kind) {
  const json = JSON.stringify(diagram(), null, 2);
  if (kind === 'png') exportPNG();
  if (kind === 'svg') download('svg', new Blob([svgMarkup()], { type: 'image/svg+xml' }));
  if (kind === 'json') download('json', new Blob([json], { type: 'application/json' }));
  if (kind !== 'copy') return;
  try {
    await navigator.clipboard.writeText(json);
    showToast('JSON copied');
  } catch {
    showToast('Copying was blocked. Download the JSON instead.', 'error');
  }
}

/* ---------- Wiring ---------- */
$('#palette').innerHTML = TYPES.map(([type, label, iconName]) => `<button type="button" class="palette-item" draggable="true" data-type="${type}" data-icon="${iconName}">${icon(iconName)}<span>${label}</span></button>`).join('');
$$('.palette-item').forEach(button => {
  button.addEventListener('dragstart', e => {
    e.dataTransfer.setData('text/flowcraft', JSON.stringify({ type: button.dataset.type, icon: button.dataset.icon }));
    e.dataTransfer.effectAllowed = 'copy';
  });
  button.addEventListener('click', () => {
    const p = freeSpot();
    addComponent(button.dataset.type, button.dataset.icon, p.x, p.y);
  });
});
// Click after click would stack new cards on the same spot.
function freeSpot(w = 276) {
  const p = canvasCenter();
  let x = snap(p.x - w / 2), y = snap(p.y - 55);
  while (S.nodes.some(n => Math.abs(n.x - x) < 20 && Math.abs(n.y - y) < 20)) { x += GRID * 2; y += GRID * 2; }
  return { x, y };
}

$('#swatches').innerHTML = COLORS.map(([color, name]) => `<button type="button" class="swatch" style="--c:${color}" data-color="${color}" title="${name}" aria-label="${name}"></button>`).join('');
$$('.swatch').forEach(button => button.addEventListener('click', () => {
  pushHistory();
  selected().forEach(item => { item.color = button.dataset.color; });
  renderAll();
}));
$('#nodeIconInput').append(...Object.keys(ICONS).map(name => new Option(ICON_NAMES[name] || name, name)));
$$('[data-panel-button]').forEach(button => button.addEventListener('click', () => openPanel(button.dataset.panelButton)));
bindFields();

const onClick = (selector, action) => $(selector).addEventListener('click', action);
$$('#modeSeg button').forEach(button => button.addEventListener('click', () => setMode(button.dataset.mode)));
onClick('#gridBtn', () => { S.grid = !S.grid; applyTransform(); });
onClick('#snapBtn', () => { S.snap = !S.snap; applyTransform(); });
onClick('#zoomInBtn', () => zoomBy(1.2));
onClick('#zoomOutBtn', () => zoomBy(1 / 1.2));
onClick('#fitBtn', fitView);
onClick('#undoBtn', undo);
onClick('#redoBtn', redo);
onClick('#saveBtn', saveLocal);
onClick('#loadBtn', loadLocal);
onClick('#resetBtn', () => {
  pushHistory();
  setDiagram(demo());
  openPanel('canvas');
  fitView();
  showToast('Example opened. Undo brings your diagram back.');
});
onClick('#clearBtn', () => {
  pushHistory();
  setDiagram({ title: S.title, nodes: [], groups: [], edges: [] });
  openPanel('canvas');
  fitView();
  showToast('Canvas cleared. Undo brings it back.');
});
onClick('#themeBtn', () => {
  window.parent?.postMessage({ source: 'urage-tool', type: 'tool:theme-request' }, '*');
  showToast(window.parent === window ? 'This page has no app around it to take a theme from.' : 'Asked the app for its theme');
});
onClick('#addGroupBtn', () => {
  const p = canvasCenter();
  pushHistory();
  const group = { id: uid('g'), x: snap(p.x - 240), y: snap(p.y - 140), w: 484, h: 286, title: 'New group', color: '#7c3aed', z: 1 };
  S.groups.push(group);
  S.type = 'group';
  S.ids = [group.id];
  renderAll();
});
onClick('#addNoteBtn', () => { const p = freeSpot(); addNode({ title: 'Note', details: ['Double-click to edit this note.'], kind: 'note', icon: 'note', color: '#f59e0b' }, p.x, p.y); });
onClick('#addTextBtn', () => { const p = freeSpot(); addNode({ title: 'Section label', kind: 'compact', icon: 'note', color: '#64748b' }, p.x, p.y); });
onClick('#frontBtn', () => zMove(1));
onClick('#backBtn', () => zMove(-1));
onClick('#dupBtn', duplicateSelected);
onClick('#delBtn', deleteSelected);
onClick('#delEdgeBtn', deleteSelected);
onClick('#groupFitBtn', fitGroup);
onClick('#closeInspector', clearSelection);
onClick('#reverseBtn', () => {
  const [edge] = selected();
  pushHistory();
  [edge.from, edge.to] = [edge.to, edge.from];
  renderAll();
});
$('#docTitle').addEventListener('change', () => { pushHistory(); S.title = $('#docTitle').value.trim(); });

onClick('#exportBtn', e => {
  if (!$('#exportMenu').hidden) return hideMenus();
  const r = e.currentTarget.getBoundingClientRect();
  showMenu($('#exportMenu'), r.right - 190, r.bottom + 6);
  $('#exportBtn').setAttribute('aria-expanded', 'true');
});
$$('#exportMenu button').forEach(button => button.addEventListener('click', () => { hideMenus(); exportAs(button.dataset.exp); }));
$$('#context button').forEach(button => button.addEventListener('click', () => {
  hideMenus();
  ({ duplicate: duplicateSelected, delete: deleteSelected, front: () => zMove(1), back: () => zMove(-1), connect: () => startConnect(S.ids[0]) })[button.dataset.act]();
}));
document.addEventListener('pointerdown', e => { if (!e.target.closest('.context, #exportBtn')) hideMenus(); });

onClick('#importBtn', () => {
  $('#importStatus').dataset.tone = '';
  $('#importStatus').textContent = 'It replaces the current diagram. Undo brings that back.';
  $('#modalback').showModal();
});
onClick('#cancelImport', () => $('#modalback').close());
$('#importForm').addEventListener('submit', e => { e.preventDefault(); importDiagram(); });
$('#importFile').addEventListener('change', async e => {
  const [file] = e.target.files;
  e.target.value = '';
  if (!file) return;
  $('#importText').value = await file.text();
  importDiagram();
});

// A diagram sent from the app is written into the text field without the dialog.
$('#importText').addEventListener('change', () => { if (!$('#modalback').open) importDiagram(); });

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (!$('#context').hidden || !$('#exportMenu').hidden) return hideMenus();
    if (isTyping()) return document.activeElement.blur();
    setMode('select');
    return clearSelection();
  }
  if (isTyping() || $('#modalback').open) return;
  const key = e.key.toLowerCase(), control = e.ctrlKey || e.metaKey;
  const arrow = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[key];
  const onButton = document.activeElement.matches('button, summary');
  if (e.code === 'Space' && !onButton) { spaceDown = true; e.preventDefault(); }
  else if (control && key === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if (control && key === 'y') { e.preventDefault(); redo(); }
  else if (control && key === 'd') { e.preventDefault(); duplicateSelected(); }
  else if (control && key === 'a') { e.preventDefault(); select('node', S.nodes.map(n => n.id)); }
  else if (control || e.altKey) return;
  else if (key === 'delete' || key === 'backspace') { e.preventDefault(); deleteSelected(); }
  else if (key === 'c') setMode('connect');
  else if (key === 'f') fitView();
  else if (arrow && S.ids.length && !document.activeElement.closest('.context')) { e.preventDefault(); const step = S.snap ? GRID : 1; moveSelected(arrow[0] * step, arrow[1] * step); }
  else if (key === 'enter' && document.activeElement.matches('.node')) {
    e.preventDefault();
    const id = document.activeElement.dataset.id;
    if (S.connect) return finishConnect(id);
    if (S.mode === 'connect') return startConnect(id);
    select('node', [id]);
    openPanel('inspector');
    $('#nodeTitleInput').focus();
  }
});
document.addEventListener('keyup', e => { if (e.code === 'Space') spaceDown = false; });
addEventListener('blur', () => { spaceDown = false; });

// Opening the tab bar's canvas on a phone, or resizing the window, keeps the middle of the view in place.
let size = vp.getBoundingClientRect();
new ResizeObserver(() => {
  const r = vp.getBoundingClientRect();
  if (!r.width) return;
  if (size.width) {
    S.panX += (r.width - size.width) / 2;
    S.panY += (r.height - size.height) / 2;
  }
  size = r;
  applyTransform();
}).observe(vp);

setMode('select');
setDiagram(readLocal() || demo());
fitView();
// Card heights change once the fonts are in.
document.fonts.ready.then(() => { renderAll(); fitView(); });

/* ---------- Dashboard ---------- */
window.parent?.postMessage({ source: 'urage-tool', type: 'tool:theme-request' }, '*');

function describeCurrentAssets() {
  const json = JSON.stringify(diagram(), null, 2), metadata = { sourceTool: 'flowchart-builder' };
  return [
    { kind: 'text', title: S.title || 'Flowchart', fileName: slug(S.title) + '.json', mimeType: 'application/json', textContent: json, previewKind: 'text', previewText: json, metadata: { ...metadata, resourceFormat: 'flowchart-json' } },
    { kind: 'image', title: S.title || 'Flowchart', fileName: slug(S.title) + '.svg', mimeType: 'image/svg+xml', dataUrl: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgMarkup()), previewKind: 'image', metadata: { ...metadata, resourceFormat: 'flowchart-svg' } }
  ];
}
// Set after the shared bridge scripts below this one have run, because they reset these hooks.
document.addEventListener('DOMContentLoaded', () => {
  window.__urageToolDescribeCurrentAssets = describeCurrentAssets;
  window.__urageToolDescribeCurrentAsset = () => describeCurrentAssets()[0];
});
})();
