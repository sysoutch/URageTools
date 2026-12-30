// Settings of whatever is selected, or of the whole video when nothing is.
import { MIN_CLIP, TRANSITIONS } from '../engine/constants.js';
import { findAsset, findItem, frameOf, maxDuration, projectDuration, setFrame, setSpeed, trimEnd } from '../engine/project.js';
import { TEXT_STYLES } from '../engine/text-styles.js';
import { Form, button, clock, h, icon, percent, seconds } from './dom.js';
import { cardFields } from './look.js';
import { MAX_ZOOM, minZoom } from './preview.js';

const SPEEDS = [[0.25, '0.25x'], [0.5, '0.5x'], [1, '1x'], [2, '2x'], [4, '4x']];
const SPOTS = { top: 0.22, middle: 0.5, low: 0.62 };
const middlePercent = (value) => `${Math.round(value * 100)}`;

export class Inspector {
    constructor(root, title, app) {
        this.app = app;
        this.title = title;
        this.form = new Form(root);
        this.shown = null;
        this.refresh();
    }

    // Rebuilds only when something else is selected; otherwise values are updated in place.
    refresh() {
        const { app } = this;
        const found = app.selected();
        const state = found ? `${app.project.id}-${found.item.id}` : `${app.project.id}-video`;
        if (state !== this.shown) {
            this.shown = state;
            this.form.clear();
            this.form.root.scrollTop = 0;
            if (!found) this.video();
            else if (found.track === 'texts') this.text(found.item.id);
            else if (found.track === 'music') this.music(found.item.id);
            else if (found.item.kind === 'card') this.card(found.item.id);
            else this.clip(found.item.id);
        }
        this.form.refresh();
    }

    head(symbol, text) { this.title.replaceChildren(icon(symbol), h('span', {}, text)); }

    // Reads and writes one property of an item that undo may replace at any time.
    item(id) {
        const { app } = this;
        const get = () => findItem(app.project, id)?.item;
        const update = (key, change) => app.store.update((project) => { const item = get(); if (!item) return false; change(item, project); return true; }, { key: `${key}-${id}` });
        const bind = (key) => ({ get: () => get()?.[key], set: (value) => update(key, (item) => { item[key] = value; }) });
        return { get, update, bind };
    }

    video() {
        const { app, form } = this;
        this.head('sliders', 'Whole video');
        const picture = (key) => ({ get: () => app.project.picture[key], set: (value) => app.store.update((project) => { project.picture[key] = value; }, { key: `picture-${key}` }) });
        const length = h('dd');
        const clips = h('dd');
        form.watch(() => { length.textContent = clock(projectDuration(app.project), true); clips.textContent = String(app.project.clips.length); });
        form.add(
            form.section('', h('dl', { class: 'tool-stats' }, h('div', {}, h('dt', {}, 'Length'), length), h('div', {}, h('dt', {}, 'Clips'), clips)),
                h('p', { class: 'tool-hint' }, 'Select a clip, text or song on the timeline to change it.')),
            form.section('Start and end',
                form.range('Fade in from black', { ...picture('fadeIn'), min: 0, max: 3, step: 0.1, format: seconds, defaultValue: 0 }),
                form.range('Fade out to black', { ...picture('fadeOut'), min: 0, max: 3, step: 0.1, format: seconds, defaultValue: 0.5 })),
            form.section('Picture', form.color('Color behind clips', picture('background'))),
        );
    }

    clip(id) {
        const { app, form } = this;
        const { get, update, bind } = this.item(id);
        const asset = findAsset(app.project, get().assetId);
        this.head(asset?.kind === 'image' ? 'image' : 'film', asset?.name || 'Missing file');
        const place = () => (get() ? frameOf(app.project, get()) : { mode: 'fill', zoom: 1, x: 0, y: 0 });
        const placed = (key) => ({ get: () => place()[key], set: (value) => update(`frame-${key}`, (item, project) => setFrame(project, item, { [key]: value })) });
        const fx = (key) => ({ get: () => get()?.fx[key], set: (value) => update(`fx-${key}`, (item) => { item.fx[key] = value; }) });
        const forAll = (text, change) => button(text, { icon: 'check-all', kind: 'small', onClick: () => {
            app.store.update((project) => { const source = structuredClone(get()); for (const clip of project.clips) if (clip.kind !== 'card' && clip.id !== id) change(clip, source, project); });
            app.say('Used for all clips.', 'success');
        } });
        const zoom = form.range('Zoom', { ...placed('zoom'), min: 1, max: MAX_ZOOM, step: 0.01, format: percent, defaultValue: 1 });
        form.watch(() => { zoom.querySelector('input').min = String(minZoom(place())); });
        form.add(form.section('Framing',
            form.segments('Framing', { options: { fill: 'Fill', whole: 'Whole, blurred back' }, get: () => place().mode, set: (mode) => update('mode', (item, project) => setFrame(project, item, { mode, zoom: 1, x: 0, y: 0 })) }),
            zoom,
            form.range('Left and right', { ...placed('x'), min: -1, max: 1, step: 0.01, format: middlePercent, defaultValue: 0 }),
            form.range('Up and down', { ...placed('y'), min: -1, max: 1, step: 0.01, format: middlePercent, defaultValue: 0 }),
            h('p', { class: 'tool-hint' }, 'You can also drag and scroll on the preview.'),
            forAll('Frame all clips like this', (clip, source, project) => setFrame(project, clip, frameOf(project, source)))));

        const timing = [form.number('Length', { min: MIN_CLIP, get: () => get()?.dur, set: (value) => update('length', (item, project) => trimEnd(project, item, value)) })];
        if (asset?.kind === 'video') {
            timing.unshift(form.number('Starts at', { max: asset.duration, get: () => get()?.in, set: (value) => update('in', (item, project) => {
                item.in = Math.min(value, asset.duration - MIN_CLIP * item.speed);
                item.dur = Math.min(item.dur, maxDuration(project, item));
            }) }));
            form.add(form.section('Speed',
                form.segments('Speed', { options: SPEEDS, get: () => get()?.speed, set: (value) => update('speed-step', (item, project) => setSpeed(project, item, Number(value))) }),
                form.range('Fine speed', { min: -2, max: 2, step: 0.05, defaultValue: 0, get: () => (get() ? Math.log2(get().speed) : undefined), set: (value) => update('speed', (item, project) => setSpeed(project, item, 2 ** value)), format: (value) => `${Number((2 ** value).toFixed(2))}x` })));
        }
        form.add(form.section('Timing', h('div', { class: 'tool-grid' }, timing)));

        if (asset?.hasAudio) {
            form.add(form.section('Sound',
                form.range('Volume', { ...bind('volume'), min: 0, max: 2, step: 0.05, format: percent, defaultValue: 1 }),
                form.toggle('Mute this clip', bind('muted')),
                forAll('Same volume for all clips', (clip, source) => { clip.volume = source.volume; clip.muted = source.muted; })));
        }

        const strength = { min: 0, max: 1, step: 0.05, format: percent, defaultValue: 0 };
        form.add(form.section('Effects',
            form.range('Zoom punch', { ...fx('punch'), ...strength }),
            form.range('Shake', { ...fx('shake'), ...strength }),
            form.range('Flash', { ...fx('flash'), ...strength }),
            form.range('Slow zoom', { ...fx('drift'), ...strength }),
            form.toggle('Repeat on every beat', fx('onBeat')),
            forAll('Same effects for all clips', (clip, source) => { clip.fx = { ...source.fx }; })));

        const transition = (key) => ({ get: () => get()?.transition[key], set: (value) => update(`transition-${key}`, (item) => { item.transition[key] = value; }) });
        const length = h('div', {}, form.range('Length', { ...transition('dur'), min: 0.1, max: 1.5, step: 0.05, format: seconds, defaultValue: 0.4 }));
        form.watch(() => { length.hidden = get()?.transition.type === 'cut'; });
        form.add(form.section('Transition into this clip', form.select('Kind', { ...transition('type'), options: TRANSITIONS }), length));
    }

    card(id) {
        const { form } = this;
        const { get, update } = this.item(id);
        this.head('megaphone', 'End card');
        const transition = { get: () => get()?.transition.type, set: (type) => update('transition', (item) => { item.transition.type = type; }) };
        form.add(form.section('Content', ...cardFields(form, this.app, get)),
            form.section('Timing', form.number('Length', { min: 0.5, max: 60, get: () => get()?.dur, set: (value) => update('length', (item) => { item.dur = value; }) }), form.select('Transition into the card', { ...transition, options: TRANSITIONS })));
    }

    text(id) {
        const { app, form } = this;
        const { get, bind, update } = this.item(id);
        this.head('type', 'Text');
        form.add(form.section('Words', form.text('Text', { ...bind('text'), rows: 2, placeholder: 'Your text', maxLength: 500 }),
            form.select('Style', { ...bind('style'), options: Object.fromEntries(Object.entries(TEXT_STYLES).map(([key, style]) => [key, style.label])) }),
            form.range('Size', { ...bind('size'), min: 0.3, max: 3, step: 0.05, format: percent, defaultValue: 1 }),
            h('div', { class: 'tool-grid' }, form.color('Text color', bind('color')), form.color('Second color', bind('accent'))),
            button('Apply to all in this style', { icon: 'check-all', kind: 'small', onClick: () => {
                app.store.update((project) => { const source = get(); for (const text of project.texts) if (text.style === source.style) Object.assign(text, { size: source.size, color: source.color, accent: source.accent, x: source.x, y: source.y }); });
                app.say(`All ${TEXT_STYLES[get().style].label} texts look like this one now.`, 'success');
            } })));
        form.add(form.section('Position',
            form.segments('Position', { options: { top: 'Top', middle: 'Middle', low: 'Low' }, get: () => Object.keys(SPOTS).find((key) => get() && Math.abs(SPOTS[key] - get().y) < 0.01 && get().x === 0.5), set: (spot) => update('spot', (item) => { item.x = 0.5; item.y = SPOTS[spot]; }) }),
            form.range('Left and right', { ...bind('x'), min: 0, max: 1, step: 0.01, format: percent, defaultValue: 0.5 }),
            form.range('Up and down', { ...bind('y'), min: 0, max: 1, step: 0.01, format: percent, defaultValue: 0.5 })));
        form.add(form.section('Timing', h('div', { class: 'tool-grid' }, form.number('Starts at', bind('start')), form.number('Length', { ...bind('dur'), min: MIN_CLIP, max: 600 }))));
    }

    music(id) {
        const { app, form } = this;
        const { get, bind, update } = this.item(id);
        const asset = findAsset(app.project, get().assetId);
        this.head('music-note-beamed', asset?.name || 'Missing file');
        form.add(form.section('Sound',
            form.range('Volume', { ...bind('volume'), min: 0, max: 2, step: 0.05, format: percent, defaultValue: 1 }),
            form.range('Fade in', { ...bind('fadeIn'), min: 0, max: 10, step: 0.1, format: seconds, defaultValue: 0 }),
            form.range('Fade out', { ...bind('fadeOut'), min: 0, max: 10, step: 0.1, format: seconds, defaultValue: 1.5 })));
        form.add(form.section('Timing', h('div', { class: 'tool-grid' },
            form.number('Starts at', bind('start')),
            form.number('Skip in song', { max: Math.max(0, (asset?.duration || 0) - MIN_CLIP), get: () => get()?.in, set: (value) => update('in', (item, project) => { item.in = value; trimEnd(project, item, item.dur); }) }),
            form.number('Length', { min: MIN_CLIP, get: () => get()?.dur, set: (value) => update('length', (item, project) => trimEnd(project, item, value)) }))));
    }
}
