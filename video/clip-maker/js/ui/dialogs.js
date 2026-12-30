// Export, projects, shortcuts and beat settings.
import { FORMATS } from '../engine/constants.js';
import { ExportCanceled, QUALITIES, estimateBytes, exportVideo, findContainers } from '../engine/exporter.js';
import { BEAT_STEPS, LENGTHS } from '../engine/montage.js';
import { DEFAULT_NAME, normalizeProject, projectDuration } from '../engine/project.js';
import { listProjects, loadProject } from '../engine/storage.js';
import { Form, button, clock, fileSize, h } from './dom.js';
import { projectPoster } from './start-page.js';

const SHORTCUTS = [
    ['Play or pause', 'Space'], ['One frame back or forward', 'Left, Right'], ['One second back or forward', 'Shift + Left, Right'],
    ['Previous or next cut', 'Up, Down'], ['Start or end of the video', 'Home, End'], ['Split at the playhead', 'S'],
    ['Delete', 'Delete'], ['Duplicate', 'Ctrl + D'], ['Move the selected item', 'Alt + Left, Right'],
    ['Trim start or end to the playhead', '[ and ]'], ['Cut to the beat', 'B'], ['Snapping on or off', 'N'], ['Zoom the timeline', '+ and -, Ctrl + wheel'],
    ['Fit the timeline', '0'], ['Undo', 'Ctrl + Z'], ['Redo', 'Ctrl + Y'], ['Export', 'Ctrl + E'], ['Select nothing', 'Escape'],
];

function dialog(id, title, ...children) {
    const node = h('dialog', { class: 'tool-dialog cm-dialog', id, 'aria-labelledby': `${id}-title` },
        h('div', { class: 'tool-panel-head' }, h('h2', { id: `${id}-title` }, title), button('Close', { icon: 'x-lg', only: true, kind: 'ghost small', onClick: () => node.close() })), ...children);
    node.addEventListener('click', (event) => { if (event.target === node) node.close(); });
    document.body.append(node);
    return node;
}

export function openShortcuts() {
    const node = document.getElementById('cm-shortcuts') || dialog('cm-shortcuts', 'Keyboard shortcuts',
        h('dl', { class: 'cm-shortcuts' }, SHORTCUTS.map(([what, keys]) => h('div', {}, h('dt', {}, what), h('dd', {}, h('kbd', {}, keys))))));
    node.showModal();
}

// ---- Beat settings -------------------------------------------------------

export function openBeatSettings(app) {
    document.getElementById('cm-beats')?.remove();
    const body = h('div', { class: 'tool-fields' });
    const form = new Form(body);
    const bind = (key, read = (value) => value) => ({ get: () => app.project.montage[key], set: (value) => { app.store.update((project) => { project.montage[key] = read(value); }, { key: `montage-${key}` }); form.refresh(); } });
    const hint = h('p', { class: 'tool-hint' });
    const length = h('div', { class: 'tool-field' }, h('span', {}, 'Length'), form.segments('Length', { ...bind('length', Number), options: Object.fromEntries(LENGTHS.map((value) => [value, `${value} s`])) }));
    form.watch(() => {
        const isMontage = app.project.montage.mode === 'montage';
        length.hidden = !isMontage;
        hint.textContent = isMontage
            ? 'Makes new shots from the loudest moments of your recordings, in story order. Framing, volume and effects stay.'
            : 'Keeps your clips and their order. Every cut moves to the nearest beat.';
    });
    const node = dialog('cm-beats', 'Cut to the beat', body);
    form.add(form.segments('What to cut', { ...bind('mode'), options: { montage: 'New shots', keep: 'Keep my clips' } }), hint,
        form.select('Cut', { ...bind('beats', Number), options: BEAT_STEPS }), length,
        h('div', { class: 'cm-dialog-foot' }, button('Cut to the beat', { icon: 'lightning-charge', kind: 'primary', onClick: () => { node.close(); app.cutToBeat(); } })));
    form.refresh();
    node.showModal();
}

// ---- Projects ------------------------------------------------------------

export async function openProjects(app) {
    document.getElementById('cm-projects')?.remove();
    const name = h('input', { type: 'text', id: 'cm-project-name', maxLength: 80 });
    name.value = app.project.name;
    name.addEventListener('input', () => app.store.update((project) => { project.name = name.value.trim() || DEFAULT_NAME; }, { key: 'name' }));
    const list = h('div', { class: 'cm-projects' });
    const usage = h('p', { class: 'tool-hint' });
    const node = dialog('cm-projects', 'Projects',
        h('label', { class: 'tool-field', for: 'cm-project-name' }, h('span', {}, 'Name of this project'), name),
        h('div', { class: 'cm-project-new' }, button('New project', { icon: 'plus-lg', onClick: async () => { node.close(); await app.newProject(); } })), list, usage);
    const fill = async () => {
        await app.flush();
        const projects = (await listProjects().catch(() => [])).filter((project) => project.id !== app.project.id);
        list.replaceChildren(...(projects.length ? projects.map((project) => row(project)) : [h('p', { class: 'tool-hint' }, 'Your other projects show up here. Everything saves by itself in this browser.')]));
        const { usage: used = 0 } = await navigator.storage?.estimate?.().catch(() => ({})) || {};
        usage.textContent = used ? `Projects and copies of their files use ${fileSize(used)} in this browser.` : '';
    };
    const row = (project) => {
        const remove = button(`Delete ${project.name}`, { icon: 'trash', only: true, kind: 'small ghost' });
        // The first press asks, the second one deletes.
        remove.addEventListener('click', async () => {
            if (!remove.dataset.sure) {
                remove.dataset.sure = 'yes';
                remove.className = 'small danger';
                remove.replaceChildren('Delete for good');
                remove.setAttribute('aria-label', `Delete ${project.name} for good`);
                setTimeout(() => { if (remove.isConnected) fill(); }, 4000);
                return;
            }
            await app.deleteProject(project);
            fill();
        });
        return h('div', { class: 'cm-project' },
            h('button', { type: 'button', class: 'cm-recent-item', onClick: async () => { node.close(); await app.openProject(await loadProject(project.id)); } }, projectPoster(project),
                h('span', { class: 'cm-file-text' }, h('strong', {}, project.name), h('span', {}, `${clock(projectDuration(normalizeProject(project)))}, ${new Date(project.updatedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`))), remove);
    };
    node.showModal();
    await fill();
}


// ---- Export --------------------------------------------------------------

export class ExportDialog {
    constructor(app, player) {
        this.app = app;
        this.player = player;
        this.settings = { container: null, fps: 30, quality: 'good' };
        this.result = null;
        this.node = dialog('cm-export', 'Export video', this.body = h('div', { class: 'cm-export' }));
        // While a video is being written, only Cancel ends it.
        this.node.addEventListener('cancel', (event) => { if (this.abort) event.preventDefault(); });
        this.node.querySelector('.tool-panel-head button').addEventListener('click', () => this.abort?.abort());
        this.node.addEventListener('close', () => this.abort?.abort());
    }

    get fileName() {
        const name = this.app.project.name.replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ').trim() || 'video';
        return `${name} ${this.app.project.format.replace(':', 'x')}`;
    }

    async open() {
        if (this.abort) { this.node.showModal(); return; }
        if (!projectDuration(this.app.project)) { this.app.say('Put a clip on the timeline first.', 'error'); return; }
        this.player.pause();
        this.node.showModal();
        await this.showSettings();
    }

    async showSettings() {
        const { app, settings } = this;
        this.body.replaceChildren(h('p', { class: 'tool-hint' }, 'Checking what this browser can write.'));
        const found = await findContainers(app.project.format, settings);
        if (!found.length) {
            this.body.replaceChildren(h('p', { class: 'tool-status', 'data-tone': 'error' }, 'This browser can\'t write videos. Open Clip Maker in a current version of Edge, Chrome or Firefox.'));
            return;
        }
        if (!found.some((entry) => entry.id === settings.container)) settings.container = found[0].id;
        const { width, height } = FORMATS[app.project.format];
        const duration = projectDuration(app.project);
        this.body.replaceChildren();
        const form = new Form(this.body);
        const bind = (key, read = (value) => value) => ({ get: () => settings[key], set: (value) => { settings[key] = read(value); form.refresh(); } });
        const chosen = () => found.find((entry) => entry.id === settings.container);
        const size = h('dd');
        const notes = h('p', { class: 'tool-hint' });
        form.watch(() => {
            size.textContent = `About ${fileSize(estimateBytes(app.project, settings))}`;
            const lines = [];
            if (settings.container === 'webm' && !found.some((entry) => entry.id === 'mp4')) lines.push('This browser can\'t write MP4, so the video is saved as WebM. YouTube takes both.');
            if (!chosen().audio) lines.push('This browser can\'t write sound, so the video will be silent.');
            if (app.missing.size) lines.push('Some files are missing. Their clips stay empty until you choose the files again in Media.');
            notes.textContent = lines.join(' ');
            notes.hidden = !lines.length;
        });
        form.add(
            h('dl', { class: 'tool-stats' }, h('div', {}, h('dt', {}, 'Size'), h('dd', {}, `${width} x ${height}`)), h('div', {}, h('dt', {}, 'Length'), h('dd', {}, clock(duration, true))), h('div', {}, h('dt', {}, 'File'), size)),
            h('div', { class: 'tool-field' }, h('span', {}, 'Frames per second'), form.segments('Frames per second', { ...bind('fps', Number), options: { 30: '30 fps', 60: '60 fps' } })),
            h('div', { class: 'tool-field' }, h('span', {}, 'Quality'), form.segments('Quality', { ...bind('quality'), options: Object.fromEntries(Object.entries(QUALITIES).map(([id, entry]) => [id, entry.label])) })),
            found.length > 1 ? h('div', { class: 'tool-field' }, h('span', {}, 'File type'), form.segments('File type', { ...bind('container'), options: Object.fromEntries(found.map((entry) => [entry.id, entry.label])) })) : null,
            notes,
            h('div', { class: 'cm-dialog-foot' }, button('Export', { icon: 'download', kind: 'primary', id: 'cm-export-start', onClick: () => this.run(chosen()) })),
        );
        this.body.querySelector('#cm-export-start').focus();
    }

    async run(container) {
        const { app, settings } = this;
        const controller = new AbortController();
        this.abort = controller;
        const picture = h('canvas', { class: 'cm-export-picture', 'aria-hidden': 'true' });
        const { width, height } = FORMATS[app.project.format];
        const scale = 360 / Math.max(width, height);
        picture.width = Math.round(width * scale);
        picture.height = Math.round(height * scale);
        const bar = h('progress', { max: '1', 'aria-label': 'Export progress' });
        bar.value = 0;
        const label = h('p', { class: 'tool-status', role: 'status' }, 'Getting ready');
        this.body.replaceChildren(picture, bar, label, h('div', { class: 'cm-dialog-foot' }, button('Cancel export', { icon: 'x-lg', id: 'cm-export-cancel', onClick: () => controller.abort() })));
        try {
            // Music ducking needs to know how loud every recording is.
            await app.measured();
            const project = structuredClone(app.project);
            const name = `${this.fileName}.${container.id}`;
            const started = performance.now();
            const file = await exportVideo(project, app.media, {
                container, fps: settings.fps, quality: settings.quality, name, signal: controller.signal,
                onProgress: ({ done, secondsLeft, canvas }) => {
                    bar.value = done;
                    label.textContent = `${Math.floor(done * 100)}%${secondsLeft === null ? '' : done < 1 ? `, about ${clock(Math.ceil(secondsLeft))} left` : ', finishing the file'}`;
                    picture.getContext('2d').drawImage(canvas, 0, 0, picture.width, picture.height);
                },
            });
            this.abort = null;
            this.showResult(file, (performance.now() - started) / 1000);
        } catch (error) {
            this.abort = null;
            if (error instanceof ExportCanceled) {
                app.say('Export canceled. Nothing was saved.');
                if (this.node.open) this.node.close();
                return;
            }
            console.error('Export failed.', error);
            const isFull = error?.name === 'QuotaExceededError';
            this.body.replaceChildren(h('p', { class: 'tool-status', 'data-tone': 'error' }, isFull ? 'There is not enough free space to write the video. Delete old projects or free up disk space, then try again.' : `The export stopped: ${error?.message || error}. Try the Small quality or 30 fps.`),
                h('div', { class: 'cm-dialog-foot' }, button('Back to the settings', { onClick: () => this.showSettings() })));
            if (!this.node.open) app.say('The export failed. Open Export to see why.', 'error');
        }
    }

    showResult(file, spent) {
        if (this.result) URL.revokeObjectURL(this.result.url);
        const url = URL.createObjectURL(file);
        this.result = { file, url };
        const video = h('video', { class: 'cm-export-picture', controls: true, playsInline: true, src: url });
        this.body.replaceChildren(video, h('p', { class: 'tool-status', role: 'status', 'data-tone': 'success' }, `Done in ${clock(spent)}. ${file.name}, ${fileSize(file.size)}.`),
            h('div', { class: 'cm-dialog-foot' }, button('Change settings', { onClick: () => { video.pause(); this.showSettings(); } }), h('a', { class: 'btn primary', href: url, download: file.name, id: 'cm-export-save' }, h('i', { class: 'bi bi-download', 'aria-hidden': 'true' }), 'Save video')));
        this.app.say(`Exported ${file.name}.`, 'success');
    }
}
