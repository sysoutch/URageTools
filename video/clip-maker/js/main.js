// Puts the page together: panels, preview, timeline, keyboard and the
// dashboard hooks.
import { App } from './app.js';
import { FORMATS } from './engine/constants.js';
import { Player } from './engine/player.js';
import { layoutClips, projectDuration } from './engine/project.js';
import { FONTS } from './engine/text-styles.js';
import { ExportDialog, openBeatSettings, openProjects, openShortcuts } from './ui/dialogs.js';
import { clock } from './ui/dom.js';
import { Inspector } from './ui/inspector.js';
import { Panels } from './ui/panels.js';
import { Preview } from './ui/preview.js';
import { StartPage } from './ui/start-page.js';
import { Timeline } from './ui/timeline.js';

const $ = (id) => document.getElementById(id);
const FRAME = 1 / 30;
const NARROW = window.matchMedia('(max-width: 859.98px)');
const SAY_SECONDS = 6;

const app = new App();
const canvas = $('preview');
const player = new Player(canvas, app.media, () => app.project);
const preview = new Preview($('stage'), app, player);
const timeline = new Timeline($('timeline'), app, player);
const panels = new Panels($('panel'), app, player);
const inspector = new Inspector($('inspectorBody'), $('inspectorTitle'), app);
const startPage = new StartPage($('start'), app);
const exportDialog = new ExportDialog(app, player);

// ---- Status --------------------------------------------------------------

let sayTimer = 0;
app.addEventListener('say', ({ text, tone }) => {
    for (const node of document.querySelectorAll('.cm-say')) { node.textContent = text; node.dataset.tone = tone || ''; }
    clearTimeout(sayTimer);
    if (tone !== 'error') sayTimer = setTimeout(() => { for (const node of document.querySelectorAll('.cm-say')) node.textContent = ''; }, SAY_SECONDS * 1000);
});

const SAVE_TEXT = { saved: 'Saved', saving: 'Saving', failed: 'Not saved' };
function showProject() {
    $('projectName').textContent = app.project.name;
    $('saveState').textContent = SAVE_TEXT[app.saveState];
    $('saveState').dataset.tone = app.saveState === 'failed' ? 'error' : '';
    for (const button of document.querySelectorAll('[data-format]')) button.setAttribute('aria-pressed', String(button.dataset.format === app.project.format));
    $('undoButton').disabled = !app.store.undoSteps.length;
    $('redoButton').disabled = !app.store.redoSteps.length;
    $('exportButton').disabled = !projectDuration(app.project);
}

function showTime() {
    $('timeNow').textContent = clock(player.time, true);
    $('timeTotal').textContent = clock(player.scene.duration, true);
    timeline.movePlayhead();
}

function showSelection() {
    const has = Boolean(app.selected());
    for (const id of ['deleteButton', 'duplicateButton']) $(id).disabled = !has;
    $('splitButton').disabled = !projectDuration(app.project);
}

// ---- What belongs to what ------------------------------------------------

let shownFormat = null;
let updateQueued = false;
// Several changes in one frame, such as during a drag, are shown once.
function queueUpdate() {
    if (updateQueued) return;
    updateQueued = true;
    requestAnimationFrame(() => { updateQueued = false; updateAll(); });
}

function updateAll() {
    player.projectChanged();
    if (shownFormat !== app.project.format) { shownFormat = app.project.format; preview.fit(); }
    timeline.changed();
    inspector.refresh();
    if (app.started) panels.refresh(); else startPage.refresh();
    $('screenHint').hidden = projectDuration(app.project) > 0;
    showProject();
    showSelection();
    showTime();
}

app.store.addEventListener('change', queueUpdate);
app.store.addEventListener('select', () => {
    timeline.render();
    inspector.refresh();
    preview.showOutline();
    if (app.started && panels.tab === 'text') panels.refresh();
    if (app.store.selectedId && NARROW.matches) showTab('edit');
    if (!app.selected() && $('tabs').querySelector('[aria-selected="true"]')?.dataset.tab === 'edit' && !NARROW.matches) showTab('media');
    showSelection();
});
app.addEventListener('save', showProject);
app.addEventListener('media', () => { panels.refresh(); startPage.refresh(); timeline.requestPaint(); });
app.addEventListener('progress', () => { if (app.started && panels.tab === 'media') panels.refresh(); });
app.addEventListener('seek', ({ time }) => { player.refreshScene(); player.seek(time); });
app.addEventListener('built', () => { player.refreshScene(); player.seek(0); timeline.fit(); });
app.addEventListener('project', () => {
    app.say('');
    player.pause();
    player.refreshScene();
    player.time = 0;
    $('start').hidden = app.started;
    $('editor').hidden = !app.started;
    $('timeline').hidden = !app.started;
    for (const node of document.querySelectorAll('.cm-editor-only')) node.hidden = !app.started;
    if (!app.started) startPage.build();
    showTab('media');
    shownFormat = null;
    timeline.fitted = true;
    updateAll();
});
player.addEventListener('time', showTime);
player.addEventListener('state', () => {
    const { playing } = player;
    $('playButton').replaceChildren(Object.assign(document.createElement('i'), { className: `bi bi-${playing ? 'pause' : 'play'}-fill` }));
    $('playButton').setAttribute('aria-label', playing ? 'Pause' : 'Play');
    preview.showOutline();
});

// ---- Tabs. On narrow screens the settings of the selection are a tab too. --

function showTab(name) {
    const tabs = [...$('tabs').querySelectorAll('[data-tab]')];
    for (const tab of tabs) {
        const isActive = tab.dataset.tab === name;
        tab.setAttribute('aria-selected', String(isActive));
        tab.tabIndex = isActive ? 0 : -1;
    }
    $('editor').classList.toggle('shows-edit', name === 'edit');
    $('panel').setAttribute('aria-labelledby', `tab-${name}`);
    if (name !== 'edit' && panels.tab !== name) { panels.show(name); $('panel').scrollTop = 0; }
}
$('tabs').addEventListener('click', (event) => { const tab = event.target.closest('[data-tab]'); if (tab) showTab(tab.dataset.tab); });
$('tabs').addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    const tabs = [...$('tabs').querySelectorAll('[data-tab]')].filter((tab) => tab.offsetParent);
    const next = tabs[(tabs.indexOf(document.activeElement) + step + tabs.length) % tabs.length];
    showTab(next.dataset.tab);
    next.focus();
});
NARROW.addEventListener('change', () => { if (!NARROW.matches && $('editor').classList.contains('shows-edit')) showTab(panels.tab); });

// ---- Buttons -------------------------------------------------------------

const togglePlay = () => { if (player.playing) player.pause(); else player.play(); };
const split = () => app.split(player.time);
function toggleSnap() {
    timeline.snap = !timeline.snap;
    $('snapButton').setAttribute('aria-pressed', String(timeline.snap));
    app.say(timeline.snap ? 'Snapping is on.' : 'Snapping is off.');
}
function saveFrame() {
    if (!projectDuration(app.project)) return;
    const { width, height } = FORMATS[app.project.format];
    const link = document.createElement('a');
    const big = document.createElement('canvas');
    big.width = width;
    big.height = height;
    const oldSize = [canvas.width, canvas.height];
    player.addEventListener('drawn', () => {
        big.getContext('2d').drawImage(canvas, 0, 0);
        big.toBlob((blob) => {
            link.href = URL.createObjectURL(blob);
            link.download = `${exportDialog.fileName} ${clock(player.time, true).replace(':', '-')}.png`;
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 10000);
        }, 'image/png');
        player.resize(...oldSize);
    }, { once: true });
    player.pause();
    if (canvas.width === width) player.draw(); else player.resize(width, height);
}

const CLICKS = {
    projectButton: () => openProjects(app),
    undoButton: () => app.undo(),
    redoButton: () => app.redo(),
    shortcutsButton: openShortcuts,
    exportButton: () => exportDialog.open(),
    toStartButton: () => player.seek(0),
    playButton: togglePlay,
    toEndButton: () => player.seek(player.scene.duration),
    frameButton: saveFrame,
    splitButton: split,
    duplicateButton: () => app.duplicate(),
    deleteButton: () => app.remove(),
    beatButton: () => app.cutToBeat(),
    beatSettingsButton: () => openBeatSettings(app),
    snapButton: toggleSnap,
    zoomOutButton: () => timeline.zoom(1 / 1.5),
    zoomInButton: () => timeline.zoom(1.5),
    fitButton: () => timeline.fit(),
    addMusicHint: () => { showTab('sound'); $('panel').scrollTo?.({ top: 0 }); },
    addTextHint: () => showTab('text'),
};
for (const [id, run] of Object.entries(CLICKS)) $(id).addEventListener('click', run);
for (const button of document.querySelectorAll('[data-format]')) button.addEventListener('click', () => app.store.update((project) => { project.format = button.dataset.format; }));
$('safeSelect').addEventListener('change', (event) => preview.showSafe(event.target.value));

// ---- Keyboard ------------------------------------------------------------

function jumpToCut(direction) {
    const cuts = [0, ...layoutClips(app.project).map((entry) => entry.end)];
    const next = direction > 0 ? cuts.find((time) => time > player.time + 0.01) : cuts.findLast((time) => time < player.time - 0.01);
    if (next !== undefined) { player.seek(next); timeline.reveal(next); }
}
function stepTime(seconds) {
    player.pause();
    player.seek(Math.round((player.time + seconds) / FRAME) * FRAME);
    timeline.reveal(player.time);
}

const KEYS = {
    ' ': togglePlay, s: split, Delete: () => app.remove(), Backspace: () => app.remove(), b: () => app.cutToBeat(), n: toggleSnap,
    '+': () => timeline.zoom(1.5), '=': () => timeline.zoom(1.5), '-': () => timeline.zoom(1 / 1.5), 0: () => timeline.fit(),
    '[': () => app.trimTo('start', player.time), ']': () => app.trimTo('end', player.time), '?': openShortcuts,
    ArrowLeft: () => stepTime(-FRAME), ArrowRight: () => stepTime(FRAME), ArrowUp: () => jumpToCut(-1), ArrowDown: () => jumpToCut(1),
    Home: () => player.seek(0), End: () => player.seek(player.scene.duration), Escape: () => app.store.select(null),
};
const CTRL_KEYS = { z: () => app.undo(), y: () => app.redo(), d: () => app.duplicate(), e: () => exportDialog.open() };

function isTyping(node) {
    return node.matches?.('textarea, select, input:not([type="range"], [type="checkbox"], [type="file"], [type="color"])') || node.isContentEditable;
}

document.addEventListener('keydown', (event) => {
    if (!app.started || event.defaultPrevented || document.querySelector('dialog[open]')) return;
    const { target } = event;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (isTyping(target)) return;
    let run = null;
    if (event.ctrlKey || event.metaKey) run = key === 'z' && event.shiftKey ? () => app.redo() : event.altKey ? null : CTRL_KEYS[key];
    else if (event.altKey) run = { ArrowLeft: () => app.nudge(-1, 0.1), ArrowRight: () => app.nudge(1, 0.1) }[key];
    else {
        // Sliders keep their arrow keys, and a button reached with Tab keeps Space.
        if (target.matches('input[type="range"]') && /^(Arrow|Home|End)/.test(key)) return;
        if (key === ' ' && target.matches('button:focus-visible, input[type="checkbox"], summary, a')) return;
        run = event.shiftKey && key.startsWith('Arrow') ? { ArrowLeft: () => stepTime(-1), ArrowRight: () => stepTime(1) }[key] : KEYS[key];
    }
    if (!run) return;
    event.preventDefault();
    run();
});

// ---- Files dropped or pasted anywhere ------------------------------------

const hasFiles = (event) => event.dataTransfer?.types.includes('Files');
let dragDepth = 0;
document.addEventListener('dragenter', (event) => { if (hasFiles(event)) { dragDepth += 1; document.body.classList.add('dragging-files'); } });
document.addEventListener('dragleave', (event) => { if (hasFiles(event)) { dragDepth -= 1; if (dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragging-files'); } } });
document.addEventListener('dragover', (event) => { if (hasFiles(event)) event.preventDefault(); });
// The timeline takes its own drops, so this first listener only clears the highlight.
document.addEventListener('drop', () => { dragDepth = 0; document.body.classList.remove('dragging-files'); }, true);
document.addEventListener('drop', (event) => {
    if (!hasFiles(event) || event.defaultPrevented) return;
    event.preventDefault();
    addFiles(event.dataTransfer.files);
});
document.addEventListener('paste', (event) => { if (event.clipboardData?.files.length) addFiles(event.clipboardData.files); });

// The first files of an empty timeline go straight onto it.
function addFiles(files) {
    const isEmpty = app.started && !app.project.clips.length && !app.project.music.length;
    return app.importFiles(files, { place: isEmpty ? 0 : null });
}

window.addEventListener('beforeunload', (event) => { if (app.busy || exportDialog.abort) event.preventDefault(); });
window.addEventListener('pagehide', () => app.flush());
document.addEventListener('visibilitychange', () => { if (document.hidden) app.flush(); });

// ---- URage dashboard hooks -----------------------------------------------

async function describeCurrentAsset() {
    if (exportDialog.result) {
        const { file, url } = exportDialog.result;
        return { kind: 'video', title: file.name, fileName: file.name, mimeType: file.type, sourceUrl: url };
    }
    if (!app.started || !projectDuration(app.project)) return null;
    return { kind: 'image', title: 'Current frame', fileName: `${exportDialog.fileName}.png`, dataUrl: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height };
}

const EXTENSIONS = { 'video/mp4': '.mp4', 'video/webm': '.webm', 'audio/mpeg': '.mp3', 'audio/wav': '.wav', 'audio/ogg': '.ogg', 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif' };

async function loadAsset(payload = {}) {
    await ready;
    const name = payload.fileName || payload.videoFileName || payload.audioFileName || payload.imageFileName || payload.title || payload.kind || 'file';
    let file;
    if (payload.textContent && !payload.dataUrl && !payload.url) {
        file = new File([payload.textContent], /\.(srt|vtt)$/i.test(name) ? name : `${name}.srt`, { type: 'text/plain' });
    } else {
        const source = payload.dataUrl || payload.sourceUrl || payload.url || payload.videoUrl || payload.audioUrl || payload.imageUrl;
        if (!source) return { accepted: false, reason: 'There is no video, sound or image in this resource.' };
        try {
            const response = await fetch(source);
            if (!response.ok) throw new Error(`the file could not be read (${response.status})`);
            const blob = await response.blob();
            const type = payload.mimeType || blob.type;
            file = new File([blob], /\.\w{2,5}$/.test(name) ? name : name + (EXTENSIONS[type] || ''), { type });
        } catch (error) {
            app.say(`${name} did not arrive: ${error.message}.`, 'error');
            return { accepted: false, reason: String(error.message || error) };
        }
    }
    const added = await addFiles([file]);
    return { accepted: added.length > 0 || /\.(srt|vtt)$/i.test(file.name) };
}

window.registerDashboardToolBridge({ onLoadAsset: loadAsset, onDescribeCurrentAsset: describeCurrentAsset });
window.registerDashboardThemeSync(() => { timeline.resolved = null; timeline.requestPaint(); });

// ---- Start ---------------------------------------------------------------

const ready = (async () => {
    await Promise.all(FONTS.map((font) => document.fonts.load(font).catch(() => {})));
    await app.restore().catch((error) => { console.error('The last project could not be opened.', error); });
    if (!app.started) app.emit('project');
    panels.show(panels.tab);
    document.documentElement.dataset.ready = 'yes';
})();

// Lets the tests look inside.
window.clipMaker = { app, player, timeline, exportDialog, ready };
