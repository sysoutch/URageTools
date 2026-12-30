// The timeline: ruler with beats, text, video and music tracks. Handles
// scrubbing, moving, trimming, snapping, zoom and dropping files on a track.
import { ENVELOPE_RATE, clamp } from '../engine/constants.js';
import { findAsset, layoutClips, moveClip, packRows, projectDuration, timelineBeats, trimEnd, trimStart } from '../engine/project.js';
import { TEXT_STYLES } from '../engine/text-styles.js';
import { clock, h, icon } from './dom.js';

const MIN_SCALE = 0.05; // hours of video still fit
const MAX_SCALE = 500;
const SNAP_PIXELS = 9;
const DRAG_PIXELS = 5;
const TAIL = 120; // free room after the end, in pixels
const EDGE_SCROLL = 36;
const PAINT_MARGIN = 150;
const TICKS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600];
export const ASSET_DRAG = 'application/x-clip-maker-asset';

export class Timeline {
    constructor(root, app, player) {
        this.app = app;
        this.player = player;
        this.scroll = root.querySelector('.cm-scroll');
        this.inner = root.querySelector('.cm-inner');
        this.ruler = root.querySelector('.cm-ruler');
        this.grid = root.querySelector('.cm-grid');
        this.head = root.querySelector('.cm-playhead');
        this.marker = root.querySelector('.cm-drop-marker');
        this.lanes = Object.fromEntries([...root.querySelectorAll('.cm-lane')].map((lane) => [lane.dataset.track, lane]));
        this.scale = 20;
        this.snap = true;
        this.fitted = true;
        this.scroll.addEventListener('scroll', () => this.requestPaint());
        this.scroll.addEventListener('wheel', (event) => this.onWheel(event), { passive: false });
        this.inner.addEventListener('pointerdown', (event) => this.onPointerDown(event));
        this.inner.addEventListener('focusin', (event) => {
            const item = event.target.closest?.('.cm-item');
            if (item?.matches(':focus-visible')) this.app.store.select(item.dataset.id);
        });
        this.inner.addEventListener('keydown', (event) => {
            const item = event.target.closest?.('.cm-item');
            if (item && event.key === 'Enter') { event.preventDefault(); this.showItem(item.dataset.id); }
        });
        this.bindDrop();
        new ResizeObserver(() => { if (this.fitted) this.fit(); else this.requestPaint(); }).observe(this.scroll);
        this.render();
    }

    get project() { return this.app.project; }
    get offset() { return this.lanes.clips.offsetLeft; }
    get room() { return Math.max(100, this.scroll.clientWidth - this.offset); }
    timeAt(clientX) { return (clientX - this.lanes.clips.getBoundingClientRect().left) / this.scale; }

    // ---- Zoom ------------------------------------------------------------

    setScale(scale, anchorX = null) {
        const next = clamp(scale, MIN_SCALE, MAX_SCALE);
        const box = this.scroll.getBoundingClientRect();
        const headX = this.player.time * this.scale - this.scroll.scrollLeft;
        const x = anchorX === null ? (headX >= 0 && headX <= this.room ? headX : this.room / 2) : anchorX - box.left - this.offset;
        const time = (this.scroll.scrollLeft + x) / this.scale;
        this.scale = next;
        this.fitted = false;
        this.render();
        this.scroll.scrollLeft = time * next - x;
        this.requestPaint();
    }

    zoom(factor) { this.setScale(this.scale * factor); }

    fit() {
        const duration = Math.max(projectDuration(this.project), 5);
        this.scale = clamp((this.room - 24) / duration, MIN_SCALE, MAX_SCALE);
        this.fitted = true;
        this.render();
        this.scroll.scrollLeft = 0;
    }

    onWheel(event) {
        if (event.ctrlKey || event.metaKey) {
            event.preventDefault();
            this.setScale(this.scale * Math.exp(-clamp(event.deltaY, -100, 100) * 0.004), event.clientX);
            return;
        }
        // A plain mouse wheel moves along the video when there is nothing to scroll down to.
        const canScrollDown = this.scroll.scrollHeight > this.scroll.clientHeight + 1;
        if (!event.shiftKey && !event.deltaX && event.deltaY && !canScrollDown && this.scroll.scrollWidth > this.scroll.clientWidth) {
            event.preventDefault();
            this.scroll.scrollLeft += event.deltaY;
        }
    }

    // ---- Building the tracks ---------------------------------------------

    changed() {
        if (this.fitted && !this.drag) this.fit(); else this.render();
    }

    render() {
        const { project } = this;
        const focused = document.activeElement?.closest?.('.cm-item')?.dataset.id;
        this.duration = projectDuration(project);
        this.beats = timelineBeats(project);
        const last = [...project.texts, ...project.music].reduce((end, item) => Math.max(end, item.start + item.dur), this.duration);
        this.inner.style.width = `${Math.max(this.scroll.clientWidth, this.offset + last * this.scale + (this.fitted ? 0 : TAIL))}px`;
        this.layout = layoutClips(project);
        this.renderLane('clips', this.layout.map(({ clip, start }) => ({ item: clip, start, row: 0 })), 1);
        for (const track of ['texts', 'music']) {
            const { rows, count } = packRows(project[track]);
            this.renderLane(track, rows.map(({ item, row }) => ({ item, start: item.start, row })), count);
        }
        if (focused) this.inner.querySelector(`[data-id="${focused}"]`)?.focus({ preventScroll: true });
        this.paintNow();
        this.movePlayhead();
    }

    renderLane(track, entries, rows) {
        const lane = this.lanes[track];
        lane.style.setProperty('--rows', rows);
        const hint = lane.querySelector('.cm-lane-hint');
        hint.hidden = entries.length > 0;
        const old = new Map([...lane.querySelectorAll('.cm-item')].map((node) => [node.dataset.id, node]));
        for (const { item, start, row } of entries) {
            const node = old.get(item.id) || this.createItem(track, item);
            old.delete(item.id);
            node.style.left = `${start * this.scale}px`;
            node.style.width = `${Math.max(3, item.dur * this.scale)}px`;
            node.style.setProperty('--row', row);
            const isSelected = item.id === this.app.store.selectedId;
            node.classList.toggle('selected', isSelected);
            node.classList.toggle('narrow', item.dur * this.scale < 44);
            node.classList.toggle('late', track !== 'clips' && this.project.clips.length > 0 && start >= this.duration);
            const isMissing = this.app.missing.has(item.assetId);
            node.classList.toggle('missing', isMissing);
            const name = isMissing ? `Missing: ${this.nameOf(track, item)}` : this.nameOf(track, item);
            node.querySelector('.cm-item-name').textContent = name;
            node.querySelector('.cm-item-info').textContent = this.infoOf(track, item);
            node.setAttribute('aria-label', `${name}, ${clock(start, true)} to ${clock(start + item.dur, true)}`);
            node.setAttribute('aria-pressed', String(isSelected));
            node.title = `${name} (${Number(item.dur.toFixed(2))} s)`;
            node.item = item;
            node.start = start;
            lane.append(node);
        }
        for (const node of old.values()) node.remove();
    }

    createItem(track, item) {
        const type = track === 'clips' ? item.kind : track;
        const symbol = { image: 'image', card: 'megaphone', texts: 'type', music: 'music-note-beamed' }[type];
        return h('div', { class: `cm-item is-${type}`, role: 'button', tabindex: '0', data: { id: item.id, track } },
            h('canvas', { 'aria-hidden': 'true' }),
            h('span', { class: 'cm-item-label' }, symbol ? icon(symbol) : null, h('span', { class: 'cm-item-name' }), h('span', { class: 'cm-item-info' })),
            h('span', { class: 'cm-handle start', data: { edge: 'start' } }),
            h('span', { class: 'cm-handle end', data: { edge: 'end' } }));
    }

    nameOf(track, item) {
        if (track === 'texts') return item.text.replace(/\s+/g, ' ').trim() || TEXT_STYLES[item.style].label;
        if (item.kind === 'card') return item.card.title || 'End card';
        return findAsset(this.project, item.assetId)?.name || 'Missing file';
    }

    infoOf(track, item) {
        if (track !== 'clips') return '';
        return item.speed !== 1 ? `${Number(item.speed.toFixed(2))}x` : '';
    }

    // ---- Painting --------------------------------------------------------

    requestPaint() {
        if (this.paintQueued) return;
        this.paintQueued = true;
        requestAnimationFrame(() => { this.paintQueued = false; this.paintNow(); });
    }

    // Only what is in view is painted, so zooming in on a long video stays quick.
    paintNow() {
        const style = getComputedStyle(this.inner);
        this.colors = Object.fromEntries(['accent', 'accent-text', 'muted', 'line', 'line-strong', 'text', 'success'].map((name) => [name, style.getPropertyValue(`--ui-${name}`).trim()]));
        this.ratio = window.devicePixelRatio || 1;
        const left = this.scroll.scrollLeft;
        const width = this.room;
        this.app.media.startThumbRound();
        this.paintRuler(left, width);
        this.paintGrid(left, width);
        for (const node of this.inner.querySelectorAll('.cm-item')) this.paintItem(node, left, left + width);
    }

    canvasFor(canvas, x, width, height) {
        canvas.style.left = `${x}px`;
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        canvas.width = Math.round(width * this.ratio);
        canvas.height = Math.round(height * this.ratio);
        const ctx = canvas.getContext('2d');
        ctx.scale(this.ratio, this.ratio);
        // CSS functions such as color-mix() work as canvas colors, var() does not.
        return ctx;
    }

    paintRuler(left, width) {
        const height = this.ruler.clientHeight;
        const ctx = this.canvasFor(this.ruler.querySelector('canvas'), left, width, height);
        const step = TICKS.find((tick) => tick * this.scale >= 64) || 3600;
        ctx.font = '12px "Inter", sans-serif';
        ctx.textBaseline = 'middle';
        for (let time = Math.floor(left / this.scale / step) * step; time * this.scale < left + width; time += step) {
            const x = Math.round(time * this.scale - left) + 0.5;
            ctx.fillStyle = this.resolve('line-strong');
            ctx.fillRect(x, 0, 1, 7);
            ctx.fillStyle = this.resolve('muted');
            const label = clock(time, step < 1);
            if (x + 5 + ctx.measureText(label).width < width) ctx.fillText(label, x + 5, 9);
        }
        ctx.fillStyle = this.resolve('accent-text');
        const gap = this.beats.length > 1 ? (this.beats[1].time - this.beats[0].time) * this.scale : 0;
        for (const beat of this.beats) {
            const x = beat.time * this.scale - left;
            if (x < -4 || x > width + 4 || (!beat.strong && gap < 7)) continue;
            ctx.beginPath();
            ctx.arc(x, height - 6, beat.strong ? 3 : 1.7, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    paintGrid(left, width) {
        const height = this.inner.clientHeight - this.ruler.clientHeight;
        const ctx = this.canvasFor(this.grid, left + this.offset, width, Math.max(1, height));
        const gap = this.beats.length > 1 ? (this.beats[1].time - this.beats[0].time) * this.scale : 0;
        for (const beat of this.beats) {
            const x = Math.round(beat.time * this.scale - left);
            if (x < 0 || x > width || (!beat.strong && gap < 14)) continue;
            ctx.fillStyle = this.resolve(beat.strong ? 'line-strong' : 'line');
            ctx.fillRect(x, 0, 1, height);
        }
    }

    // Canvas needs a finished color, so the browser works out color-mix() once per theme.
    resolve(name) {
        const source = this.colors[name];
        this.resolved ||= new Map();
        if (!this.resolved.has(source)) {
            this.probe ||= this.inner.appendChild(h('span', { hidden: true }));
            this.probe.style.color = source;
            this.resolved.set(source, getComputedStyle(this.probe).color);
        }
        return this.resolved.get(source);
    }

    paintItem(node, viewLeft, viewRight) {
        const { item, start } = node;
        const track = node.dataset.track;
        const canvas = node.querySelector('canvas');
        const left = start * this.scale;
        const width = item.dur * this.scale;
        const from = Math.max(0, viewLeft - PAINT_MARGIN - left);
        const to = Math.min(width, viewRight + PAINT_MARGIN - left);
        if (to <= from || track === 'texts' || item.kind === 'card') { canvas.width = 0; return; }
        const height = node.clientHeight;
        const ctx = this.canvasFor(canvas, from, to - from, height);
        const asset = findAsset(this.project, item.assetId);
        const entry = this.app.media.get(item.assetId);
        if (!asset) return;
        if (!entry) { if (track === 'clips') this.paintThumbs(ctx, item, asset, {}, from, to, height); return; }
        if (track === 'music') {
            this.paintWave(ctx, item, asset, entry, from, to, 18, height - 20, item.volume * this.project.sound.music);
            this.paintFades(ctx, item, from, height);
            return;
        }
        const hasSound = asset.hasAudio && height > 50;
        const soundHeight = hasSound ? Math.round(height * 0.3) : 0;
        this.paintThumbs(ctx, item, asset, entry, from, to, height - soundHeight);
        ctx.globalAlpha = 1;
        if (hasSound && !item.muted) this.paintWave(ctx, item, asset, entry, from, to, height - soundHeight + 1, soundHeight - 2, item.volume * this.project.sound.game);
    }

    paintThumbs(ctx, item, asset, entry, from, to, height) {
        const width = Math.max(24, (height * asset.width) / asset.height);
        for (let index = Math.floor(from / width); index * width < to; index += 1) {
            let picture = entry.image;
            if (!picture) {
                // Times are rounded so that trimming does not ask for new pictures all the time.
                const time = clamp(item.in + ((index + 0.5) * width * item.speed) / this.scale, 0, Math.max(0, asset.duration - 0.05));
                const step = Math.max(0.2, (width * item.speed) / this.scale / 2);
                picture = this.app.media.thumb(item.assetId, Math.min(asset.duration - 0.02, Math.round(time / step) * step), () => this.requestPaint());
            }
            ctx.globalAlpha = picture ? 1 : 0.35;
            picture ||= this.posterOf(asset); // stands in until the real picture is read
            if (picture) ctx.drawImage(picture, index * width - from, 0, width + 0.5, height);
        }
    }

    posterOf(asset) {
        this.posters ||= new Map();
        if (!asset.poster) return null;
        if (!this.posters.has(asset.id)) {
            const image = new Image();
            image.onload = () => this.requestPaint();
            image.src = asset.poster;
            this.posters.set(asset.id, image);
        }
        const image = this.posters.get(asset.id);
        return image.complete && image.naturalWidth ? image : null;
    }

    paintWave(ctx, item, asset, entry, from, to, top, height, gain) {
        if (!entry.peaks) return;
        ctx.fillStyle = this.resolve(item.kind === 'video' ? 'success' : 'accent-text');
        const perPixel = ((item.speed || 1) * ENVELOPE_RATE) / this.scale;
        const middle = top + height / 2;
        for (let x = Math.floor(from / 2) * 2; x < to; x += 2) {
            const first = Math.floor(item.in * ENVELOPE_RATE + x * perPixel);
            const last = Math.max(first + 1, Math.floor(item.in * ENVELOPE_RATE + (x + 2) * perPixel));
            let peak = 0;
            for (let step = first; step < last; step += 1) if (entry.peaks[step] > peak) peak = entry.peaks[step];
            const size = Math.max(1, Math.min(1, (peak / 255) * Math.sqrt(gain)) * height);
            ctx.fillRect(x - from, middle - size / 2, 1.4, size);
        }
    }

    paintFades(ctx, item, from, height) {
        ctx.strokeStyle = this.resolve('text');
        ctx.lineWidth = 1.5;
        const line = (a, b, c, d) => { ctx.beginPath(); ctx.moveTo(a - from, b); ctx.lineTo(c - from, d); ctx.stroke(); };
        const end = Math.min(item.dur, this.duration - item.start || item.dur) * this.scale;
        if (item.fadeIn) line(0, height, item.fadeIn * this.scale, 1);
        if (item.fadeOut) line(end - item.fadeOut * this.scale, 1, end, height);
    }

    movePlayhead() {
        const x = this.player.time * this.scale;
        this.head.style.transform = `translateX(${this.offset + x}px)`;
        if (!this.player.playing || this.drag) return;
        // Turns the page when the playhead leaves the view.
        if (x > this.scroll.scrollLeft + this.room - 20 || x < this.scroll.scrollLeft) this.scroll.scrollLeft = x - 40;
    }

    reveal(time) {
        const x = time * this.scale;
        if (x < this.scroll.scrollLeft || x > this.scroll.scrollLeft + this.room - 20) this.scroll.scrollLeft = x - this.room / 3;
    }

    showItem(id) {
        const node = this.inner.querySelector(`[data-id="${id}"]`);
        if (!node) return;
        const { time } = this.player;
        if (time < node.start || time >= node.start + node.item.dur) this.player.seek(node.start + Math.min(0.3, node.item.dur / 2));
    }

    // ---- Pointer ---------------------------------------------------------

    // Times worth snapping to: clip edges, beats, other items and the playhead.
    snapPoints(exceptId, withHead = true) {
        const points = [0, ...this.layout.flatMap((entry) => (entry.clip.id === exceptId ? [entry.start] : [entry.start, entry.end])), ...this.beats.map((beat) => beat.time)];
        for (const item of [...this.project.texts, ...this.project.music]) if (item.id !== exceptId) points.push(item.start, item.start + item.dur);
        if (withHead) points.push(this.player.time);
        return points;
    }

    // Returns the snapped time for the first of `times` that is close to a point.
    snapShift(times, points) {
        if (!this.snap) return 0;
        let best = null;
        for (const time of times) for (const point of points) if (best === null || Math.abs(point - time) < Math.abs(best)) best = point - time;
        return best !== null && Math.abs(best) * this.scale <= SNAP_PIXELS ? best : 0;
    }

    onPointerDown(event) {
        if (event.button !== 0 || this.drag) return;
        const node = event.target.closest('.cm-item');
        if (event.target.closest('.cm-lane-name') || event.target.closest('.cm-lane-hint button')) return;
        if (!node) {
            this.app.store.select(null);
            this.startDrag(event, { move: (point) => this.scrub(point), scrub: true });
            this.scrub(event);
            return;
        }
        const { track, id } = node.dataset;
        const wasSelected = this.app.store.selectedId === id;
        this.app.store.select(id);
        const edge = event.target.dataset.edge;
        const { item, start } = node;
        // On a touch screen the first touch selects and scrolls, the next one drags.
        if (event.pointerType === 'touch' && !wasSelected) { this.showItem(id); return; }
        this.app.store.settle();
        const grab = this.timeAt(event.clientX);
        const before = { start, dur: item.dur };
        const points = this.snapPoints(id);
        const key = `drag-${id}-${Date.now()}`;
        const update = (change) => this.app.store.update(change, { key });
        const live = () => this.project[track].find((entry) => entry.id === id);
        if (edge) {
            this.startDrag(event, {
                cursor: 'ew-resize',
                move: (point) => {
                    const time = this.timeAt(point.clientX) + (edge === 'end' ? before.start + before.dur : before.start) - grab;
                    const snapped = time + this.snapShift([time], points);
                    update((project) => {
                        const current = live();
                        if (edge === 'end') { trimEnd(project, current, snapped - before.start); return; }
                        // A clip's start stays in place on screen, so the length tells how far it was trimmed.
                        const done = track === 'clips' ? before.dur - current.dur : current.start - before.start;
                        trimStart(project, track, current, snapped - before.start - done);
                    });
                    this.app.say(`${Number(live().dur.toFixed(2))} s long`);
                },
            });
            return;
        }
        this.startDrag(event, {
            cursor: 'grabbing',
            threshold: true,
            click: () => this.showItem(id),
            move: (point) => {
                if (track === 'clips') { this.showDrop(point, node); return; }
                const time = Math.max(0, before.start + this.timeAt(point.clientX) - grab);
                const snapped = Math.max(0, time + this.snapShift([time, time + before.dur], points));
                update(() => { live().start = snapped; });
            },
            drop: () => {
                const index = this.dropIndex;
                this.hideDrop(node);
                if (track === 'clips' && index !== null) this.app.store.update((project) => moveClip(project, live(), index));
            },
            cancel: () => { this.hideDrop(node); if (track !== 'clips') this.app.undo(); },
        });
    }

    startDrag(event, handlers) {
        const origin = { x: event.clientX, y: event.clientY };
        let started = !handlers.threshold;
        let last = event;
        this.drag = handlers;
        if (event.pointerType !== 'touch') event.preventDefault();
        event.target.closest('.cm-item')?.focus({ preventScroll: true });
        const cleanUp = () => {
            clearInterval(edgeTimer);
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            window.removeEventListener('pointercancel', stop);
            window.removeEventListener('keydown', escape, true);
            document.documentElement.style.cursor = '';
            this.inner.classList.remove('dragging');
            this.drag = null;
            this.app.store.settle();
        };
        const move = (point) => {
            if (point.pointerId !== event.pointerId) return;
            last = point;
            if (!started && Math.hypot(point.clientX - origin.x, point.clientY - origin.y) < DRAG_PIXELS) return;
            started = true;
            document.documentElement.style.cursor = handlers.cursor || '';
            this.inner.classList.add('dragging');
            handlers.move(point);
        };
        const up = (point) => {
            if (point.pointerId !== event.pointerId) return;
            cleanUp();
            if (started) handlers.drop?.(); else handlers.click?.();
            this.changed();
        };
        const stop = () => { cleanUp(); if (started) handlers.cancel?.(); this.changed(); };
        const escape = (key) => { if (key.key === 'Escape') { key.preventDefault(); key.stopPropagation(); stop(); } };
        // Holding the pointer at the side scrolls on.
        const edgeTimer = setInterval(() => {
            if (!started) return;
            const box = this.scroll.getBoundingClientRect();
            const before = this.scroll.scrollLeft;
            if (last.clientX > box.right - EDGE_SCROLL) this.scroll.scrollLeft += 14;
            else if (last.clientX < box.left + this.offset + EDGE_SCROLL / 2) this.scroll.scrollLeft -= 14;
            if (this.scroll.scrollLeft !== before) handlers.move(last);
        }, 30);
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', stop);
        window.addEventListener('keydown', escape, true);
    }

    scrub(event) {
        const time = clamp(this.timeAt(event.clientX), 0, this.duration);
        this.player.seek(clamp(time + this.snapShift([time], this.snapPoints(null, false)), 0, this.duration));
    }

    // ---- Dropping --------------------------------------------------------

    indexAt(clientX) {
        const time = this.timeAt(clientX);
        const at = this.layout.findIndex((entry) => time < (entry.start + entry.end) / 2);
        return at < 0 ? this.layout.length : at;
    }

    showDrop(event, node = null) {
        this.dropIndex = this.indexAt(event.clientX);
        const x = (this.layout[this.dropIndex]?.start ?? this.layout.at(-1)?.end ?? 0) * this.scale;
        this.marker.hidden = false;
        this.marker.style.transform = `translateX(${x}px)`;
        node?.classList.add('lifted');
    }

    hideDrop(node = null) {
        this.marker.hidden = true;
        this.dropIndex = null;
        node?.classList.remove('lifted');
    }

    bindDrop() {
        const accepts = (event) => event.dataTransfer.types.includes(ASSET_DRAG) || event.dataTransfer.types.includes('Files');
        this.scroll.addEventListener('dragover', (event) => {
            if (!accepts(event)) return;
            event.preventDefault();
            event.stopPropagation();
            event.dataTransfer.dropEffect = 'copy';
            this.showDrop(event);
        });
        this.scroll.addEventListener('dragleave', (event) => { if (!this.scroll.contains(event.relatedTarget)) this.hideDrop(); });
        this.scroll.addEventListener('drop', (event) => {
            if (!accepts(event)) return;
            event.preventDefault();
            event.stopPropagation();
            const index = this.dropIndex;
            const time = Math.max(0, this.timeAt(event.clientX));
            this.hideDrop();
            const id = event.dataTransfer.getData(ASSET_DRAG);
            if (!id) { this.app.importFiles(event.dataTransfer.files, { place: index }); return; }
            const asset = findAsset(this.project, id);
            if (asset?.kind === 'audio') this.app.addMusicAt(asset, time + this.snapShift([time], this.snapPoints(null)));
            else if (asset) this.app.placeAssets([asset], index);
        });
    }
}
