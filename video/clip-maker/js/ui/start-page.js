// The first thing a new project shows: pick a template, add files, build.
import { liveAssets } from '../engine/project.js';
import { listProjects, loadProject } from '../engine/storage.js';
import { Form, button, clock, h, icon } from './dom.js';
import { templateCards, templateFields } from './look.js';
import { MEDIA_TYPES } from './pick-file.js';

const KIND_ICONS = { video: 'film', image: 'image', audio: 'music-note-beamed' };
const RECENT = 4;

export class StartPage {
    constructor(root, app) {
        this.app = app;
        this.root = root;
        this.form = new Form(root);
        app.addEventListener('building', ({ active }) => { this.isBuilding = active; this.refresh(); });
    }

    build() {
        const { app, form } = this;
        form.clear();
        const { shape, words } = templateFields(form, app);
        const input = h('input', { type: 'file', id: 'cm-start-files', class: 'visually-hidden', multiple: true, accept: MEDIA_TYPES });
        input.addEventListener('change', async () => { const files = [...input.files]; input.value = ''; await app.importFiles(files); });
        const drop = h('label', { class: 'tool-drop cm-big-drop', for: 'cm-start-files' }, input, icon('collection-play'),
            h('strong', {}, 'Drop your recordings and a song here'), h('span', {}, 'Or click to choose them. Nothing is uploaded.'));
        const files = h('div', { class: 'cm-start-list' });
        const note = h('p', { class: 'tool-hint' });
        const go = button('Build video', { icon: 'stars', kind: 'primary', onClick: () => app.build() });
        form.watch(() => {
            const assets = liveAssets(app.project);
            files.hidden = !assets.length;
            files.replaceChildren(...assets.map((asset) => h('div', { class: 'cm-start-file' },
                h('span', { class: 'cm-poster' }, asset.poster ? h('img', { src: asset.poster, class: asset.transparent ? 'is-logo' : null, alt: '' }) : icon(KIND_ICONS[asset.kind])),
                h('span', { class: 'cm-file-text' }, h('strong', { title: asset.name }, asset.name), h('span', {}, asset.kind === 'image' ? 'Image' : clock(asset.duration))),
                button(`Remove ${asset.name}`, { icon: 'x-lg', only: true, kind: 'small ghost', onClick: () => app.removeAsset(asset) }))));
            drop.classList.toggle('has-files', assets.length > 0);
            const hasSong = assets.some((asset) => asset.kind === 'audio');
            note.textContent = this.isBuilding ? 'Listening for beats and loud moments. Long recordings take a little longer.'
                : !app.canBuild() ? (hasSong ? 'Add at least one recording or image too.' : 'Add at least one recording or image. A song makes the cuts follow its beat.')
                    : hasSong ? 'Ready. You can change everything afterwards.' : 'Ready. Without a song the cuts follow an even count.';
            go.disabled = !app.canBuild() || this.isBuilding;
        });
        const recent = h('section', { class: 'cm-start-block cm-recent', hidden: true, 'aria-label': 'Your projects' });
        form.add(h('div', { class: 'cm-start-inner' },
            h('div', { class: 'cm-start-main' },
                h('section', { class: 'cm-start-block', 'aria-labelledby': 'cm-start-files-title' }, h('h2', { id: 'cm-start-files-title' }, 'Your files'), drop, files),
                h('section', { class: 'cm-start-block', 'aria-labelledby': 'cm-start-template' }, h('h2', { id: 'cm-start-template' }, 'What to make'), templateCards(form, app), h('div', { class: 'cm-start-shape' }, shape))),
            h('div', { class: 'cm-start-side' },
                h('section', { class: 'cm-start-block', 'aria-labelledby': 'cm-start-words' }, h('h2', { id: 'cm-start-words' }, 'Words in the video'), ...words),
                h('div', { class: 'cm-start-go' }, note, go, button('Start with an empty timeline', { kind: 'ghost', onClick: () => app.setStarted(true) })),
                recent)));
        this.showRecent(recent);
    }

    async showRecent(root) {
        const projects = (await listProjects().catch(() => [])).filter((project) => project.id !== this.app.project.id && project.started).slice(0, RECENT);
        root.hidden = !projects.length;
        root.replaceChildren(h('h2', {}, 'Go on with'), ...projects.map((project) => h('button', { type: 'button', class: 'cm-recent-item', onClick: async () => this.app.openProject(await loadProject(project.id)) },
            projectPoster(project), h('span', { class: 'cm-file-text' }, h('strong', {}, project.name), h('span', {}, new Date(project.updatedAt).toLocaleDateString())))));
    }

    refresh() { this.form.refresh(); }
}

export function projectPoster(project) {
    const asset = project.assets.find((entry) => entry.poster && !entry.removed);
    return h('span', { class: 'cm-poster' }, asset ? h('img', { src: asset.poster, class: asset.transparent ? 'is-logo' : null, alt: '' }) : icon('film'));
}
