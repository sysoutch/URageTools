// Fields shared by several panels: choosing an image, the end card, template picking.
import { TEMPLATES } from '../engine/montage.js';
import { findAsset, liveAssets } from '../engine/project.js';
import { button, h, icon } from './dom.js';
import { pickFiles } from './pick-file.js';

// A row with the chosen image, a list of the project's images and a file button.
export function imageField(form, app, label, { get, set }) {
    const picture = h('span', { class: 'cm-image-pick' });
    const list = h('select', { 'aria-label': label });
    list.addEventListener('change', () => set(list.value || null));
    form.watch(() => {
        const images = liveAssets(app.project, 'image');
        const chosen = findAsset(app.project, get());
        list.replaceChildren(h('option', { value: '' }, 'No image'), ...images.map((asset) => h('option', { value: asset.id }, asset.name)));
        list.value = chosen?.id || '';
        picture.replaceChildren(chosen?.poster ? h('img', { src: chosen.poster, alt: '' }) : icon('image'));
    });
    const add = button('Choose an image file', {
        icon: 'folder2-open',
        only: true,
        onClick: () => pickFiles('image/*', async (files) => {
            const [asset] = await app.importFiles(files);
            if (asset?.kind === 'image') set(asset.id);
        }),
    });
    return h('div', { class: 'tool-field' }, h('span', {}, label), h('div', { class: 'cm-image-row' }, picture, list, add));
}

export function cardFields(form, app, getCard) {
    const change = (key, apply) => app.store.update(() => { const card = getCard(); if (!card) return false; apply(card); return true; }, { key: `card-${key}` });
    const bind = (key) => ({ get: () => getCard()?.card[key], set: (value) => change(key, (clip) => { clip.card[key] = value; }) });
    const color = h('div', {}, form.color('Background color', bind('color')));
    form.watch(() => { color.hidden = getCard()?.card.backdrop !== 'color'; });
    return [
        form.text('Title', { ...bind('title'), placeholder: 'Name of your game', maxLength: 80 }),
        form.text('Call to action', { ...bind('cta'), placeholder: 'Play free now', maxLength: 60 }),
        form.text('Link', { ...bind('link'), placeholder: 'yourgame.com', maxLength: 80 }),
        imageField(form, app, 'Logo or picture', { get: () => getCard()?.assetId, set: (id) => change('image', (clip) => { clip.assetId = id; }) }),
        form.segments('End card background', { ...bind('backdrop'), options: { blur: 'Last clip, blurred', color: 'Color' } }),
        color,
        form.color('Button color', bind('accent')),
    ];
}

// Little bars that show how fast each template cuts.
const RHYTHM = { short: [4, 2, 2, 2, 2, 2, 1, 1, 1, 1, 5], trailer: [5, 5, 3, 3, 3, 1, 1, 1, 1, 1, 5], compare: [4, 4, 4, 4, 2, 2, 5] };

export function templateCards(form, app) {
    const cards = Object.entries(TEMPLATES).map(([id, template]) => h('button', {
        type: 'button',
        class: 'cm-template',
        data: { template: id },
        onClick: () => {
            app.store.update((project) => { Object.assign(project.template, { id, format: template.format, length: template.length }); });
            form.refresh();
        },
    }, h('span', { class: `cm-rhythm is-${id}`, 'aria-hidden': 'true' }, RHYTHM[id].map((beats) => h('i', { style: { flexGrow: String(beats) } }))),
    h('strong', {}, icon(template.icon), template.title), h('span', { class: 'cm-template-use' }, template.use)));
    form.watch(() => { for (const card of cards) card.setAttribute('aria-pressed', String(card.dataset.template === app.project.template.id)); });
    return h('div', { class: 'cm-templates', role: 'group', 'aria-label': 'Template' }, cards);
}

export function templateFields(form, app) {
    const bind = (key) => ({ get: () => app.project.template[key], set: (value) => app.store.update((project) => { project.template[key] = value; }, { key: `template-${key}` }) });
    const length = bind('length');
    return {
        shape: [
            form.segments('Format', { ...bind('format'), options: { '9:16': '9:16 vertical', '16:9': '16:9 wide', '1:1': '1:1 square' } }),
            form.segments('Length', { get: length.get, set: (value) => length.set(Number(value)), options: { 15: '15 s', 30: '30 s', 60: '60 s' } }),
        ],
        words: [
            form.text('Title', { ...bind('title'), placeholder: 'Name of your game', maxLength: 80 }),
            form.text('Lines to show, one per row', { ...bind('lines'), placeholder: 'Every player is a drink\nFree in your browser', rows: 3, maxLength: 400 }),
            form.text('Call to action', { ...bind('cta'), placeholder: 'Play free now', maxLength: 60 }),
            form.text('Link', { ...bind('link'), placeholder: 'yourgame.com', maxLength: 80 }),
        ],
    };
}
