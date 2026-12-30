// Small helpers to build controls from the shared design system.
let ids = 0;

export function h(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props || {})) {
        if (value === undefined || value === null || value === false) continue;
        if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
        else if (key === 'class') node.className = value;
        else if (key === 'style') Object.assign(node.style, value);
        else if (key === 'data') Object.assign(node.dataset, value);
        else if (key in node && typeof value !== 'string' && key !== 'list') node[key] = value;
        else node.setAttribute(key, value === true ? '' : value);
    }
    node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
    return node;
}

export const icon = (name) => h('i', { class: `bi bi-${name}`, 'aria-hidden': 'true' });

export function button(label, { icon: name, onClick, kind = '', title, only = false, ...rest } = {}) {
    return h('button', { type: 'button', class: `${kind}${only ? ' icon' : ''}`.trim(), title: title || (only ? label : undefined), 'aria-label': only ? label : undefined, onClick, ...rest }, name ? icon(name) : null, only ? null : label);
}

// A panel whose fields read their values again on refresh(), without being
// rebuilt, so a slider that is being dragged is never replaced.
export class Form {
    constructor(root) {
        this.root = root;
        this.readers = [];
    }

    clear() {
        this.readers = [];
        this.root.replaceChildren();
    }

    refresh() { for (const read of this.readers) read(); }
    add(...nodes) { this.root.append(...nodes.flat().filter(Boolean)); }
    watch(read) { this.readers.push(read); read(); }

    section(title, ...children) {
        const id = `cm-section-${ids += 1}`;
        const head = title ? (title instanceof Node ? title : h('h2', { id }, title)) : null;
        return h('section', { class: 'tool-section', 'aria-labelledby': title && !(title instanceof Node) ? id : undefined }, head, ...children);
    }

    range(label, { min, max, step = 1, get, set, done, format = String, hint, defaultValue }) {
        const id = `cm-field-${ids += 1}`;
        const output = h('output', { for: id });
        const input = h('input', { type: 'range', id, min: String(min), max: String(max), step: String(step) });
        input.addEventListener('input', () => { set(Number(input.value)); output.textContent = format(Number(input.value)); });
        if (done) input.addEventListener('change', done);
        if (defaultValue !== undefined) {
            input.title = 'Double-click to reset';
            input.addEventListener('dblclick', () => { set(defaultValue); done?.(); this.refresh(); });
        }
        this.watch(() => {
            const value = get();
            if (value === undefined) return;
            if (document.activeElement !== input || Number(input.value) !== value) input.value = value;
            output.textContent = format(value);
        });
        return h('label', { class: 'tool-field', for: id }, h('span', {}, `${label} `, output), input, hint ? h('small', { class: 'tool-hint' }, hint) : null);
    }

    text(label, { get, set, placeholder, rows, hint, maxLength = 300 }) {
        const id = `cm-field-${ids += 1}`;
        const input = rows ? h('textarea', { id, rows: String(rows), placeholder, maxLength }) : h('input', { type: 'text', id, placeholder, maxLength });
        input.addEventListener('input', () => set(input.value));
        this.watch(() => { const value = get(); if (value !== undefined && input.value !== value) input.value = value; });
        return h('label', { class: 'tool-field', for: id }, h('span', {}, label), input, hint ? h('small', { class: 'tool-hint' }, hint) : null);
    }

    // The typed number counts when the field is left or Enter is pressed.
    number(label, { get, set, min = 0, max = 36000, step = 0.1, unit = 's', digits = 2 }) {
        const id = `cm-field-${ids += 1}`;
        const input = h('input', { type: 'number', id, min: String(min), max: String(max), step: String(step), inputmode: 'decimal' });
        input.addEventListener('change', () => {
            const value = Number(input.value);
            if (input.value !== '' && Number.isFinite(value)) set(Math.min(max, Math.max(min, value)));
            this.refresh();
            input.value = Number(get()?.toFixed(digits));
        });
        this.watch(() => { const value = get(); if (value !== undefined && document.activeElement !== input) input.value = Number(value.toFixed(digits)); });
        return h('label', { class: 'tool-field', for: id }, h('span', {}, `${label} `, unit ? h('span', { class: 'value' }, unit) : null), input);
    }

    color(label, { get, set }) {
        const id = `cm-field-${ids += 1}`;
        const input = h('input', { type: 'color', id });
        input.addEventListener('input', () => set(input.value));
        this.watch(() => { const value = get(); if (value) input.value = value; });
        return h('label', { class: 'tool-field', for: id }, h('span', {}, label), input);
    }

    select(label, { options, get, set }) {
        const id = `cm-field-${ids += 1}`;
        const input = h('select', { id }, Object.entries(options).map(([value, text]) => h('option', { value }, text)));
        input.addEventListener('change', () => set(input.value));
        this.watch(() => { const value = get(); if (value !== undefined) input.value = value; });
        return h('label', { class: 'tool-field', for: id }, h('span', {}, label), input);
    }

    toggle(label, { get, set }) {
        const input = h('input', { type: 'checkbox' });
        input.addEventListener('change', () => set(input.checked));
        this.watch(() => { input.checked = Boolean(get()); });
        return h('label', { class: 'tool-switch' }, label, input);
    }

    segments(label, { options, get, set }) {
        // Pairs keep their order; object keys such as "1" would be sorted first.
        const pairs = Array.isArray(options) ? options : Object.entries(options);
        const buttons = pairs.map(([value, text]) => h('button', { type: 'button', onClick: () => { set(value); this.refresh(); } }, text));
        this.watch(() => { const value = String(get()); buttons.forEach((node, index) => node.setAttribute('aria-pressed', String(String(pairs[index][0]) === value))); });
        return h('div', { class: 'tool-segments', role: 'group', 'aria-label': label }, buttons);
    }
}

export const percent = (value) => `${Math.round(value * 100)}%`;
export const seconds = (value) => `${Number(value.toFixed(2))} s`;

export function clock(time, precise = false) {
    const total = precise ? Math.floor(time * 10 + 1e-6) / 10 : Math.floor(time + 1e-6);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const rest = precise ? (total % 60).toFixed(1).padStart(4, '0') : String(Math.floor(total % 60)).padStart(2, '0');
    return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

export function fileSize(bytes) {
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    const mb = bytes / 1024 / 1024;
    return mb < 1024 ? `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB` : `${(mb / 1024).toFixed(1)} GB`;
}
