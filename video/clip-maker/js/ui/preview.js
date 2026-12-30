// The picture in the middle: keeps it as large as fits, shows the safe areas,
// and lets clips be reframed and texts be moved right on the picture.
import { FORMATS, SAFE_AREAS, clamp } from '../engine/constants.js';
import { clipAt, frameOf, setFrame } from '../engine/project.js';
import { placePicture } from '../engine/renderer.js';
import { h } from './dom.js';

export const MAX_ZOOM = 4;
export const minZoom = (placement) => (placement.mode === 'whole' ? 0.4 : 1);
const CENTER_SNAP = 0.012;

export class Preview {
    constructor(stage, app, player) {
        this.app = app;
        this.player = player;
        this.stage = stage;
        this.box = stage.querySelector('.cm-screen');
        this.overlay = stage.querySelector('.cm-overlay');
        this.safe = 'off';
        this.outline = h('div', { class: 'cm-outline', hidden: true });
        this.guideX = h('div', { class: 'cm-guide is-x', hidden: true });
        this.guideY = h('div', { class: 'cm-guide is-y', hidden: true });
        this.area = h('div', { class: 'cm-safe', hidden: true });
        this.overlay.append(this.area, this.outline, this.guideX, this.guideY);
        new ResizeObserver(() => this.fit()).observe(stage);
        player.addEventListener('drawn', () => this.showOutline());
        this.overlay.addEventListener('pointerdown', (event) => this.onPointerDown(event));
        this.overlay.addEventListener('pointermove', (event) => this.onHover(event));
        this.overlay.addEventListener('wheel', (event) => this.onWheel(event), { passive: false });
    }

    get frame() { return FORMATS[this.app.project.format]; }

    fit() {
        const style = getComputedStyle(this.stage);
        const roomX = this.stage.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        const roomY = this.stage.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
        if (roomX <= 0 || roomY <= 0) return;
        const { width, height } = this.frame;
        const scale = Math.min(roomX / width, roomY / height);
        this.scale = scale;
        this.box.style.width = `${Math.round(width * scale)}px`;
        this.box.style.height = `${Math.round(height * scale)}px`;
        const pixels = Math.min(1, scale * (window.devicePixelRatio || 1));
        this.player.resize(Math.round(width * pixels), Math.round(height * pixels));
        this.showSafe(this.safe);
        this.showOutline();
    }

    showSafe(id) {
        this.safe = id;
        const area = SAFE_AREAS[id];
        this.area.hidden = !area;
        if (!area) return;
        Object.assign(this.area.style, { top: `${area.top * 100}%`, right: `${area.right * 100}%`, bottom: `${area.bottom * 100}%`, left: `${area.left * 100}%` });
        this.area.dataset.label = `Safe on ${area.label}`;
    }

    showOutline() {
        const box = this.player.boxes.find((entry) => entry.id === this.app.store.selectedId);
        this.outline.hidden = !box || this.player.playing;
        if (!box) return;
        const { width, height } = this.frame;
        Object.assign(this.outline.style, { left: `${(box.x / width) * 100}%`, top: `${(box.y / height) * 100}%`, width: `${(box.width / width) * 100}%`, height: `${(box.height / height) * 100}%` });
    }

    pointIn(event) {
        const box = this.overlay.getBoundingClientRect();
        return { x: (event.clientX - box.left) / this.scale, y: (event.clientY - box.top) / this.scale };
    }

    textAt(point) {
        return this.player.boxes.findLast((box) => point.x >= box.x && point.x <= box.x + box.width && point.y >= box.y && point.y <= box.y + box.height) || null;
    }

    clipHere() {
        const entry = clipAt(this.app.project, Math.min(this.player.time, this.player.scene.duration - 0.001));
        return entry && entry.clip.kind !== 'card' ? entry.clip : null;
    }

    onHover(event) {
        if (event.buttons) return;
        this.overlay.style.cursor = this.textAt(this.pointIn(event)) ? 'move' : this.clipHere() ? 'grab' : 'default';
    }

    onPointerDown(event) {
        if (event.button !== 0) return;
        const start = this.pointIn(event);
        const text = this.textAt(start);
        const clip = text ? null : this.clipHere();
        const id = text?.id || clip?.id || clipAt(this.app.project, this.player.time)?.clip.id || null;
        this.app.store.select(id);
        this.app.store.settle();
        if (!text && !clip) return;
        event.preventDefault();
        this.overlay.setPointerCapture(event.pointerId);
        const key = `place-${id}-${Date.now()}`;
        const { width, height } = this.frame;
        const item = this.app.project[text ? 'texts' : 'clips'].find((entry) => entry.id === id);
        const from = text ? { x: item.x, y: item.y } : { ...frameOf(this.app.project, item) };
        const move = (point) => {
            const now = this.pointIn(point);
            const dx = now.x - start.x;
            const dy = now.y - start.y;
            if (Math.hypot(dx, dy) * this.scale < 3 && !this.moved) return;
            this.moved = true;
            this.app.store.update((project) => {
                if (text) {
                    item.x = this.snapMiddle(clamp(from.x + dx / width, 0, 1), this.guideX);
                    item.y = this.snapMiddle(clamp(from.y + dy / height, 0, 1), this.guideY);
                    return;
                }
                const spot = this.spotOf(item, from);
                if (!spot) return;
                setFrame(project, item, { x: spot.reachX ? clamp(from.x + dx / spot.reachX, -1, 1) : 0, y: spot.reachY ? clamp(from.y + dy / spot.reachY, -1, 1) : 0 });
            }, { key });
        };
        const end = () => {
            this.moved = false;
            this.guideX.hidden = true;
            this.guideY.hidden = true;
            this.overlay.removeEventListener('pointermove', move);
            this.overlay.removeEventListener('pointerup', end);
            this.overlay.removeEventListener('pointercancel', end);
            this.app.store.settle();
        };
        this.overlay.addEventListener('pointermove', move);
        this.overlay.addEventListener('pointerup', end);
        this.overlay.addEventListener('pointercancel', end);
    }

    spotOf(clip, placement) {
        const asset = this.app.project.assets.find((entry) => entry.id === clip.assetId);
        return asset ? placePicture(asset, this.frame, placement) : null;
    }

    snapMiddle(value, guide) {
        const isMiddle = Math.abs(value - 0.5) < CENTER_SNAP;
        guide.hidden = !isMiddle;
        return isMiddle ? 0.5 : value;
    }

    onWheel(event) {
        const clip = this.clipHere();
        if (!clip) return;
        event.preventDefault();
        this.app.store.select(clip.id);
        const placement = frameOf(this.app.project, clip);
        this.app.store.update((project) => setFrame(project, clip, { zoom: clamp(placement.zoom * Math.exp(-clamp(event.deltaY, -100, 100) * 0.0015), minZoom(placement), MAX_ZOOM) }), { key: `zoom-${clip.id}` });
    }
}
