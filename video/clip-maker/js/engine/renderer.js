// Draws the video at any moment. The preview and the export call the same
// two functions, only at different sizes, which is why they match.
import { FORMATS, SAFE_AREAS, clamp } from './constants.js';
import { findAsset, frameOf, layoutClips, projectDuration, timelineBeats } from './project.js';
import { drawText, readableOn } from './text-styles.js';

const PUNCH_SECONDS = 0.38;
const SHAKE_SECONDS = 0.55;
const FLASH_SECONDS = 0.24;
const BLUR_WIDTH = 96; // the blurred backdrop is made small and stretched
const END_GAP = 0.001;
const LOGO_MARGIN = 0.05;

const easeInOut = (p) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
const easeOut = (p) => 1 - (1 - clamp(p, 0, 1)) ** 3;

// Everything that stays the same between frames of one version of the project.
export function createScene(project) {
    return { project, frame: FORMATS[project.format], layout: layoutClips(project), duration: projectDuration(project), beats: timelineBeats(project) };
}

const sourceTime = (scene, clip, since) => {
    const asset = findAsset(scene.project, clip.assetId);
    return clamp(clip.in + since * clip.speed, 0, Math.max(0, (asset?.duration || 0) - END_GAP));
};

// The clips to draw at `time`: the current one, plus the one before it during a transition.
export function layersAt(scene, time) {
    const { layout } = scene;
    if (!layout.length) return [];
    const now = clamp(time, 0, Math.max(0, scene.duration - END_GAP));
    const entry = layout.find((item) => now < item.end) || layout.at(-1);
    const since = now - entry.start;
    const layers = [{ entry, since, role: 'main' }];
    const { transition } = entry.clip;
    const previous = layout[entry.index - 1];
    const length = Math.min(transition.dur, entry.clip.dur);
    if (transition.type !== 'cut' && since < length) {
        layers[0].progress = since / length;
        if (previous) layers.unshift({ entry: previous, since: previous.clip.dur + since, role: 'previous' });
    }
    return layers;
}

// Reads the source pictures for a moment. Await this, then call drawFrame.
export async function loadLayers(scene, time, frames) {
    const layers = layersAt(scene, time);
    const used = new Set();
    await Promise.all(layers.map(async (layer) => {
        const { clip, index } = layer.entry;
        if (clip.kind !== 'card') {
            used.add(clip.id);
            layer.source = await frames.get(clip, clip.kind === 'image' ? 0 : sourceTime(scene, clip, layer.since));
            return;
        }
        if (clip.card.backdrop !== 'blur') return;
        // The clip before the card keeps running behind it, out of focus.
        const behind = scene.layout.slice(0, index).findLast((item) => item.clip.kind !== 'card');
        if (!behind) return;
        const since = layer.entry.start + layer.since - behind.start;
        used.add(behind.clip.id);
        layer.backdrop = await frames.get(behind.clip, sourceTime(scene, behind.clip, since));
    }));
    return { layers, used };
}

// ---- Clips ---------------------------------------------------------------

// Where the picture lands in the frame. Also used by the preview to turn a drag into a position.
export function placePicture(source, frame, placement) {
    const pick = placement.mode === 'fill' ? Math.max : Math.min;
    const base = pick(frame.width / source.width, frame.height / source.height) * placement.zoom;
    const width = source.width * base;
    const height = source.height * base;
    // Filled pictures never show a gap; whole ones may be moved half a frame.
    const reach = (size, room) => (placement.mode === 'fill' ? Math.max(0, (size - room) / 2) : room / 2);
    const reachX = reach(width, frame.width);
    const reachY = reach(height, frame.height);
    return { width, height, reachX, reachY, x: (frame.width - width) / 2 + placement.x * reachX, y: (frame.height - height) / 2 + placement.y * reachY };
}

let blurCanvas = null;
let softCanvas = null;
function drawBlurred(ctx, source, frame) {
    blurCanvas ||= document.createElement('canvas');
    softCanvas ||= document.createElement('canvas');
    const height = Math.round((BLUR_WIDTH * frame.height) / frame.width);
    for (const canvas of [blurCanvas, softCanvas]) {
        if (canvas.width !== BLUR_WIDTH || canvas.height !== height) { canvas.width = BLUR_WIDTH; canvas.height = height; }
    }
    const small = { width: BLUR_WIDTH, height };
    const spot = placePicture(source, small, { mode: 'fill', zoom: 1.15, x: 0, y: 0 });
    source.draw(blurCanvas.getContext('2d'), spot.x, spot.y, spot.width, spot.height);
    const soft = softCanvas.getContext('2d');
    if ('filter' in soft) {
        soft.filter = 'blur(3px)';
        soft.drawImage(blurCanvas, 0, 0);
        soft.filter = 'none';
    } else {
        // No canvas filters in Safari: shrink further instead.
        soft.imageSmoothingQuality = 'high';
        soft.drawImage(blurCanvas, 0, 0, 12, 12);
        soft.drawImage(softCanvas, 0, 0, 12, 12, 0, 0, BLUR_WIDTH, height);
    }
    ctx.imageSmoothingQuality = 'high';
    // The outermost pixels faded out in the blur, so they stay outside the frame.
    ctx.drawImage(softCanvas, 6, 6, BLUR_WIDTH - 12, height - 12, 0, 0, frame.width, frame.height);
    ctx.fillStyle = 'rgba(0,0,0,.32)';
    ctx.fillRect(0, 0, frame.width, frame.height);
}

// Seconds since the last thing that sets off the clip's effects.
function sinceTrigger(scene, layer) {
    const { clip, start } = layer.entry;
    if (!clip.fx.onBeat) return layer.since;
    const now = start + layer.since;
    const beat = scene.beats.findLast((item) => item.time <= now + 0.0005 && item.time >= start - 0.02);
    return beat ? Math.max(0, now - beat.time) : layer.since;
}

function drawClip(ctx, scene, layer) {
    const { frame, project } = scene;
    const { clip, start } = layer.entry;
    if (clip.kind === 'card') { drawCard(ctx, scene, layer); return; }
    const { source } = layer;
    if (!source) return;
    const { fx } = clip;
    const since = sinceTrigger(scene, layer);
    let zoom = 1 + fx.drift * 0.24 * clamp(layer.since / clip.dur, 0, 1.2);
    let dx = 0;
    let dy = 0;
    if (fx.punch) zoom *= 1 + fx.punch * 0.34 * (1 - easeOut(since / PUNCH_SECONDS));
    if (fx.shake && since < SHAKE_SECONDS) {
        const force = fx.shake * 46 * (1 - since / SHAKE_SECONDS) ** 1.5;
        const at = start + layer.since;
        dx = force * (Math.sin(at * 71) * 0.6 + Math.sin(at * 113 + 1) * 0.4);
        dy = force * (Math.sin(at * 83 + 2) * 0.6 + Math.sin(at * 131) * 0.4);
        zoom *= 1 + (2 * force) / Math.min(frame.width, frame.height); // hides the edges
    }
    const placement = frameOf(project, clip);
    if (placement.mode === 'whole') drawBlurred(ctx, source, frame);
    const spot = placePicture(source, frame, placement);
    ctx.save();
    ctx.translate(frame.width / 2 + dx, frame.height / 2 + dy);
    ctx.scale(zoom, zoom);
    ctx.translate(-frame.width / 2, -frame.height / 2);
    source.draw(ctx, spot.x, spot.y, spot.width, spot.height);
    ctx.restore();
    if (fx.flash && since < FLASH_SECONDS) {
        ctx.fillStyle = `rgba(255,255,255,${fx.flash * (1 - since / FLASH_SECONDS) ** 1.6})`;
        ctx.fillRect(0, 0, frame.width, frame.height);
    }
}

// ---- End card ------------------------------------------------------------

function drawCard(ctx, scene, layer) {
    const { frame } = scene;
    const { clip } = layer.entry;
    const { card } = clip;
    ctx.fillStyle = card.color;
    ctx.fillRect(0, 0, frame.width, frame.height);
    if (layer.backdrop) {
        drawBlurred(ctx, layer.backdrop, frame);
        ctx.fillStyle = 'rgba(0,0,0,.3)';
        ctx.fillRect(0, 0, frame.width, frame.height);
    }
    const time = layer.since;
    const image = clip.assetId ? scene.images?.(clip.assetId) : null;
    const textWidth = frame.width * 0.84;
    const wide = frame.width > frame.height;
    const parts = [];
    if (image) {
        const fit = Math.min((frame.width * (wide ? 0.42 : 0.7)) / image.width, (frame.height * (wide ? 0.4 : 0.3)) / image.height);
        parts.push({ kind: 'image', width: image.width * fit, height: image.height * fit, gap: 56 });
    }
    const addText = (text, px, font, gap) => {
        if (!text.trim()) return;
        ctx.font = `700 ${px}px ${font}`;
        const size = Math.min(px, (px * textWidth) / ctx.measureText(text).width);
        parts.push({ kind: 'text', text, font: `700 ${size}px ${font}`, height: size * 1.2, gap });
    };
    addText(card.title, 108, '"Sora", sans-serif', 52);
    if (card.cta.trim()) {
        ctx.font = '700 60px "Inter", sans-serif';
        const size = Math.min(60, (60 * (textWidth - 120)) / ctx.measureText(card.cta).width);
        ctx.font = `700 ${size}px "Inter", sans-serif`;
        parts.push({ kind: 'button', text: card.cta, font: ctx.font, width: ctx.measureText(card.cta).width + size * 1.8, height: size * 2.1, gap: 44 });
    }
    addText(card.link, 46, '"Inter", sans-serif', 0);
    const total = parts.reduce((sum, part, index) => sum + part.height + (index < parts.length - 1 ? part.gap : 0), 0);
    let y = (frame.height - total) / 2;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    parts.forEach((part, index) => {
        const p = easeOut((time - 0.12 - index * 0.13) / 0.45);
        ctx.save();
        ctx.globalAlpha = p;
        ctx.translate(frame.width / 2, y + part.height / 2 + (1 - p) * 60);
        if (part.kind === 'image') ctx.drawImage(image, -part.width / 2, -part.height / 2, part.width, part.height);
        if (part.kind === 'button') {
            const pulse = 1 + 0.025 * Math.sin(Math.max(0, time - 0.8) * 5);
            ctx.scale(pulse, pulse);
            ctx.fillStyle = card.accent;
            ctx.beginPath();
            ctx.roundRect(-part.width / 2, -part.height / 2, part.width, part.height, part.height * 0.28);
            ctx.fill();
        }
        if (part.text) {
            ctx.font = part.font;
            const behind = part.kind === 'button' ? card.accent : layer.backdrop ? '#101014' : card.color;
            ctx.fillStyle = readableOn(behind, '#ffffff');
            ctx.fillText(part.text, 0, 0);
        }
        ctx.restore();
        y += part.height + part.gap;
    });
    ctx.restore();
}

// ---- The whole picture ---------------------------------------------------

function drawLogo(ctx, scene) {
    const { logo } = scene.project;
    const image = logo.assetId ? scene.images?.(logo.assetId) : null;
    if (!image) return;
    const { frame } = scene;
    const short = Math.min(frame.width, frame.height);
    const width = short * logo.size;
    const height = (width * image.height) / image.width;
    const margin = short * LOGO_MARGIN;
    const [vertical, horizontal] = logo.corner.split('-');
    ctx.save();
    ctx.globalAlpha = logo.opacity;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, horizontal === 'left' ? margin : frame.width - margin - width, vertical === 'top' ? margin : frame.height - margin - height, width, height);
    ctx.restore();
}

// Draws one moment. `scale` is the canvas size divided by the video size.
export function drawFrame(ctx, scene, time, { layers }, scale = 1) {
    const { project, frame } = scene;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = true;
    ctx.fillStyle = project.picture.background;
    ctx.fillRect(0, 0, frame.width, frame.height);

    const main = layers.at(-1);
    if (main) {
        const previous = layers.length > 1 ? layers[0] : null;
        const type = main.progress === undefined ? 'cut' : main.entry.clip.transition.type;
        const p = main.progress ?? 1;
        ctx.save();
        if (type === 'fade') {
            if (previous) drawClip(ctx, scene, previous);
            drawFaded(ctx, scene, main, p, scale);
        } else if (type === 'black') {
            const half = previous ? p * 2 - 1 : p;
            drawClip(ctx, scene, half < 0 ? previous : main);
            ctx.fillStyle = `rgba(0,0,0,${1 - Math.abs(half)})`;
            ctx.fillRect(0, 0, frame.width, frame.height);
        } else if (type === 'wipe') {
            if (previous) drawClip(ctx, scene, previous);
            const edge = frame.width * easeInOut(p);
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, edge, frame.height);
            ctx.clip();
            drawClip(ctx, scene, main);
            ctx.restore();
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(edge - 5, 0, 10, frame.height);
        } else {
            drawClip(ctx, scene, main);
        }
        ctx.restore();
    }

    const onCard = main?.entry.clip.kind === 'card';
    if (!onCard) drawLogo(ctx, scene);
    const boxes = [];
    for (const text of project.texts) {
        const since = time - text.start;
        if (since < 0 || since >= text.dur) continue;
        boxes.push({ id: text.id, ...drawText(ctx, text, frame, since, scale) });
    }

    const { fadeIn, fadeOut } = project.picture;
    const dark = Math.max(fadeIn ? 1 - time / fadeIn : 0, fadeOut ? 1 - (scene.duration - time) / fadeOut : 0);
    if (dark > 0 && scene.duration) {
        ctx.fillStyle = `rgba(0,0,0,${clamp(dark, 0, 1)})`;
        ctx.fillRect(0, 0, frame.width, frame.height);
    }
    return boxes;
}

// A clip is made of several drawings, so it is faded as one finished picture.
let fadeCanvas = null;
function drawFaded(ctx, scene, layer, alpha, scale) {
    const { frame } = scene;
    fadeCanvas ||= document.createElement('canvas');
    const width = Math.round(frame.width * scale);
    const height = Math.round(frame.height * scale);
    if (fadeCanvas.width !== width || fadeCanvas.height !== height) { fadeCanvas.width = width; fadeCanvas.height = height; }
    const inner = fadeCanvas.getContext('2d');
    inner.setTransform(scale, 0, 0, scale, 0, 0);
    inner.globalAlpha = 1;
    inner.fillStyle = scene.project.picture.background;
    inner.fillRect(0, 0, frame.width, frame.height);
    drawClip(inner, scene, layer);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(fadeCanvas, 0, 0, frame.width, frame.height);
    ctx.restore();
}

export const safeArea = (id) => SAFE_AREAS[id] || null;
