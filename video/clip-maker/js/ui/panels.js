// The tabs on the left: media, templates, text, sound, end card.
import { findAsset, layoutClips, liveAssets, timelineBeats } from '../engine/project.js';
import { TEXT_STYLES, drawText } from '../engine/text-styles.js';
import { Form, button, clock, fileSize, h, icon, percent } from './dom.js';
import { cardFields, imageField, templateCards, templateFields } from './look.js';
import { MEDIA_TYPES, pickFiles } from './pick-file.js';
import { ASSET_DRAG } from './timeline.js';

const KIND_ICONS = { video: 'film', image: 'image', audio: 'music-note-beamed' };
const SAMPLE = { width: 1080, height: 480 };

export class Panels {
    constructor(root, app, player) {
        this.app = app;
        this.player = player;
        this.root = root;
        this.tab = 'media';
        this.form = new Form(root);
        this.show('media');
    }

    show(tab) {
        this.tab = tab;
        this.form.clear();
        this[tab]();
    }

    refresh() { this.form.refresh(); }

    // ---- Media -----------------------------------------------------------

    media() {
        const { app, form } = this;
        const input = h('input', { type: 'file', id: 'cm-add-files', class: 'visually-hidden', multiple: true, accept: MEDIA_TYPES });
        input.addEventListener('change', async () => {
            const files = [...input.files];
            input.value = '';
            await app.importFiles(files, { place: app.project.clips.length || app.project.music.length ? null : 0 });
        });
        form.add(form.section('', h('label', { class: 'tool-drop compact', for: 'cm-add-files' }, input, icon('plus-lg'), h('strong', {}, 'Add files')),
            h('p', { class: 'tool-hint' }, 'Videos, images, songs and SRT captions. Drag a file to the timeline, or press its plus.')));
        const list = h('div', { class: 'cm-files' });
        form.add(h('section', { class: 'tool-section', 'aria-label': 'Files in this project' }, list));
        form.watch(() => this.renderFiles(list));
    }

    renderFiles(list) {
        const { app } = this;
        const assets = liveAssets(app.project);
        const state = JSON.stringify([assets.map((asset) => [asset.id, asset.name, asset.poster?.length, app.missing.has(asset.id), app.progress.has(asset.id), asset.beats?.bpm])]);
        if (list.dataset.state !== state) {
            list.dataset.state = state;
            list.replaceChildren(...(assets.length ? assets.map((asset) => this.fileRow(asset)) : [h('div', { class: 'tool-empty' }, icon('collection-play'), h('strong', {}, 'No files yet'), h('span', {}, 'Your recordings and songs show up here.'))]));
        }
        for (const asset of assets) {
            const bar = list.querySelector(`[data-asset="${asset.id}"] progress`);
            if (bar) bar.value = app.progress.get(asset.id)?.done || 0;
        }
    }

    fileRow(asset) {
        const { app } = this;
        const isMissing = app.missing.has(asset.id);
        const facts = asset.kind === 'image' ? `${asset.width} x ${asset.height}` : [clock(asset.duration), asset.kind === 'video' ? `${asset.width} x ${asset.height}` : asset.beats?.bpm ? `${Math.round(asset.beats.manual?.bpm || asset.beats.bpm)} BPM` : fileSize(asset.size)].join(', ');
        const row = h('div', { class: `cm-file${isMissing ? ' missing' : ''}`, draggable: !isMissing, data: { asset: asset.id } },
            h('span', { class: 'cm-poster' }, asset.poster ? h('img', { src: asset.poster, class: asset.transparent ? 'is-logo' : null, alt: '', draggable: false }) : icon(KIND_ICONS[asset.kind])),
            h('span', { class: 'cm-file-text' }, h('strong', { title: asset.name }, asset.name),
                h('span', {}, icon(KIND_ICONS[asset.kind]), h('span', { class: 'cm-facts' }, isMissing ? 'File missing' : facts)),
                app.progress.has(asset.id) ? h('progress', { max: '1', 'aria-label': `Listening to ${asset.name}` }) : null),
            isMissing
                ? button(`Choose ${asset.name} again`, { icon: 'folder2-open', only: true, kind: 'small', onClick: () => pickFiles(MEDIA_TYPES, ([file]) => app.relink(asset, file)) })
                : button(`Add ${asset.name} to the timeline`, { icon: 'plus-lg', only: true, kind: 'small', onClick: () => app.placeAssets([asset]) }),
            button(`Remove ${asset.name} from the project`, { icon: 'trash', only: true, kind: 'small ghost', onClick: () => app.removeAsset(asset) }));
        row.addEventListener('dragstart', (event) => {
            event.dataTransfer.setData(ASSET_DRAG, asset.id);
            event.dataTransfer.effectAllowed = 'copy';
        });
        return row;
    }

    // ---- Templates -------------------------------------------------------

    templates() {
        const { app, form } = this;
        const { shape, words } = templateFields(form, app);
        const build = button('Build video', { icon: 'stars', kind: 'primary', onClick: () => app.build() });
        form.watch(() => { build.disabled = !app.canBuild(); });
        form.add(
            form.section('Template', templateCards(form, app), ...shape),
            form.section('Words', ...words),
            h('section', { class: 'tool-section cm-stick' }, build, h('p', { class: 'tool-hint' }, 'Replaces the timeline. Undo brings it back.')),
        );
    }

    // ---- Text ------------------------------------------------------------

    text() {
        const { app, form } = this;
        const styles = Object.entries(TEXT_STYLES).map(([id, style]) => {
            const canvas = h('canvas', { width: '270', height: '120', 'aria-hidden': 'true' });
            const time = { slam: 1, glitch: 1.44, typed: 1.5, caption: 0.9 }[id] ?? 1.2;
            const accent = '#ff8a4d';
            const ctx = canvas.getContext('2d');
            ctx.setTransform(0.25, 0, 0, 0.25, 0, 0);
            drawText(ctx, { text: id === 'caption' ? 'Every word' : style.label, dur: 3, style: id, x: 0.5, y: 0.5, size: 1.5, color: '#ffffff', accent }, SAMPLE, time, 0.25);
            return h('button', { type: 'button', class: 'cm-text-style', 'aria-label': `Add ${style.label} text`, title: style.use, onClick: () => app.addText(id, this.player.time >= this.player.scene.duration - 0.2 ? 0 : this.player.time) }, canvas, h('span', {}, style.label));
        });
        form.add(form.section('Add text at the playhead', h('div', { class: 'cm-text-styles' }, styles)));
        form.add(form.section('Captions', button('Import SRT file', { icon: 'file-earmark-text', onClick: () => pickFiles('.srt,.vtt,application/x-subrip,text/vtt', (files) => app.importFiles(files)) })));
        const list = h('div', { class: 'cm-text-list' });
        form.add(form.section('Texts in this video', list));
        form.watch(() => {
            const texts = [...app.project.texts].sort((a, b) => a.start - b.start);
            list.replaceChildren(...(texts.length ? texts.map((text) => h('button', {
                type: 'button', class: 'cm-text-row ghost', 'aria-pressed': String(text.id === app.store.selectedId),
                onClick: () => { app.store.select(text.id); this.player.seek(text.start + Math.min(0.6, text.dur / 2)); },
            }, h('span', { class: 'value' }, clock(text.start, true)), h('span', { class: 'cm-text-row-name' }, text.text || TEXT_STYLES[text.style].label))) : [h('p', { class: 'tool-hint' }, 'None yet. Press a style above to add one.')]));
        });
    }

    // ---- Sound -----------------------------------------------------------

    sound() {
        const { app, form } = this;
        const set = (key, value) => app.store.update((project) => { project.sound[key] = value; }, { key: `sound-${key}` });
        const get = (key) => () => app.project.sound[key];
        const amount = h('div', {}, form.range('How much quieter', { min: 0.1, max: 1, step: 0.05, format: percent, get: get('duckAmount'), set: (value) => set('duckAmount', value) }));
        form.watch(() => { amount.hidden = !app.project.sound.duck; });
        form.add(form.section('Volume',
            form.range('Game sound', { min: 0, max: 2, step: 0.05, defaultValue: 1, format: percent, get: get('game'), set: (value) => set('game', value) }),
            form.range('Music', { min: 0, max: 2, step: 0.05, defaultValue: 0.8, format: percent, get: get('music'), set: (value) => set('music', value) }),
            form.toggle('Quieter music when the game is loud', { get: get('duck'), set: (value) => set('duck', value) }), amount));

        const beats = h('div', { class: 'tool-fields' });
        form.add(form.section('Song and beats', beats));
        let shown = null;
        let inner = null;
        form.watch(() => {
            const song = findAsset(app.project, app.project.music[0]?.assetId);
            const state = song ? `${song.id}-${Boolean(song.beats)}-${app.progress.has(song.id)}` : 'none';
            if (state !== shown) {
                shown = state;
                inner = new Form(beats);
                inner.clear();
                this.beatFields(inner, song);
            }
            inner.refresh();
        });
    }

    beatFields(form, song) {
        const { app } = this;
        if (!song) {
            form.add(h('p', { class: 'tool-hint' }, 'Put a song on the music track to see its beats and cut to them.'),
                button('Add a song', { icon: 'music-note-beamed', onClick: () => pickFiles('audio/*,.mp3,.wav,.ogg,.m4a,.flac', async (files) => {
                    const added = await app.importFiles(files);
                    if (added.length) app.placeAssets(added.filter((asset) => asset.kind === 'audio'));
                }) }));
            return;
        }
        if (app.progress.has(song.id) || !song.beats) {
            form.add(h('p', { class: 'tool-hint' }, app.progress.has(song.id) ? `Listening to ${song.name} for beats.` : `No beats known for ${song.name}.`));
            return;
        }
        const live = () => findAsset(app.project, song.id);
        const first = () => live().beats.manual?.offset ?? live().beats.times[0] ?? 0;
        const bpm = () => live().beats.manual?.bpm ?? live().beats.bpm;
        const change = (patch) => app.store.patchAsset(song.id, { beats: { ...live().beats, manual: patch && { bpm: bpm(), offset: first(), ...patch } } });
        const facts = h('p', { class: 'tool-hint' });
        form.watch(() => { facts.textContent = `${song.name}: ${timelineBeats(app.project).length} beats on the timeline.`; });
        const auto = button('Use the found beats', { icon: 'arrow-counterclockwise', kind: 'small', onClick: () => change(null) });
        form.watch(() => { auto.disabled = !live().beats.manual; });
        form.add(facts,
            h('div', { class: 'tool-grid' },
                form.number('Tempo', { min: 40, max: 240, step: 0.5, unit: 'BPM', get: bpm, set: (value) => change({ bpm: value }) }),
                form.number('First beat', { min: 0, max: song.duration, step: 0.01, get: first, set: (value) => change({ offset: value }) })),
            h('div', { class: 'tool-row' },
                button('Half', { kind: 'small', title: 'Half the tempo', onClick: () => change({ bpm: Math.max(40, bpm() / 2) }) }),
                button('Double', { kind: 'small', title: 'Double the tempo', onClick: () => change({ bpm: Math.min(240, bpm() * 2) }) }), auto));
    }

    // ---- End card and logo -----------------------------------------------

    ending() {
        const { app, form } = this;
        const holder = h('div', { class: 'tool-fields' });
        form.add(form.section('End card', holder));
        let shown = null;
        let inner = null;
        form.watch(() => {
            const id = app.card()?.id || 'none';
            if (id !== shown) {
                shown = id;
                inner = new Form(holder);
                inner.clear();
                if (id === 'none') {
                    inner.add(h('p', { class: 'tool-hint' }, 'A last picture with your logo and what to do next.'), button('Add an end card', { icon: 'megaphone', onClick: () => app.addCard() }));
                } else {
                    inner.add(...cardFields(inner, app, () => app.card()),
                        button('Show it in the preview', { icon: 'eye', onClick: () => { const card = app.card(); app.store.select(card.id); this.player.seek(layoutClips(app.project).find((entry) => entry.clip === card).start + Math.min(1.2, card.dur * 0.7)); } }));
                }
            }
            inner.refresh();
        });

        const logo = (key) => ({ get: () => app.project.logo[key], set: (value) => app.store.update((project) => { project.logo[key] = value; }, { key: `logo-${key}` }) });
        const more = h('div', { class: 'tool-fields' },
            form.segments('Logo at the top', { ...logo('corner'), options: { 'top-left': 'Top left', 'top-right': 'Top right' } }),
            form.segments('Logo at the bottom', { ...logo('corner'), options: { 'bottom-left': 'Bottom left', 'bottom-right': 'Bottom right' } }),
            form.range('Size', { ...logo('size'), min: 0.06, max: 0.5, step: 0.01, format: percent, defaultValue: 0.16 }),
            form.range('Opacity', { ...logo('opacity'), min: 0.1, max: 1, step: 0.05, format: percent, defaultValue: 0.9 }));
        form.watch(() => { more.hidden = !app.project.logo.assetId; });
        form.add(form.section('Logo in the corner', imageField(form, app, 'Picture', logo('assetId')), more));
    }
}
