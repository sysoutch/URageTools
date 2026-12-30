// The animated text styles. Each one draws from the time since the text
// started and nothing else, so preview and export always look the same.
// Sizes are in frame pixels (the short side is 1080); `scale` is only needed
// for canvas shadows, which ignore the canvas transform.
import { clamp } from './constants.js';

const TITLE_FONT = '"Sora", "Inter", sans-serif';
const BODY_FONT = '"Inter", sans-serif';
const MONO_FONT = '"JetBrains Mono", monospace';
const OUT_SECONDS = 0.2;
const MAX_WIDTH = 0.86;
const DARK = '#0c0c10';

export const FONTS = ['700 40px "Sora"', '700 40px "Inter"', '600 40px "Inter"', '700 40px "JetBrains Mono"'];

const easeOut = (p) => 1 - (1 - clamp(p, 0, 1)) ** 3;
const easeBack = (p) => { const q = clamp(p, 0, 1) - 1; return 1 + 2.2 * q ** 3 + 1.2 * q ** 2; };
const noise = (seed) => { const x = Math.sin(seed * 127.1) * 43758.5453; return x - Math.floor(x); };

function splitLines(ctx, text, maxWidth) {
    const lines = [];
    for (const paragraph of text.split('\n')) {
        let line = '';
        for (const word of paragraph.split(/\s+/).filter(Boolean)) {
            const next = line ? `${line} ${word}` : word;
            if (line && ctx.measureText(next).width > maxWidth) { lines.push(line); line = word; } else line = next;
        }
        lines.push(line);
    }
    return lines;
}

// Wraps the text and shrinks it when one word is wider than the frame.
function layoutText(ctx, item, frame, { font, px, weight = 700, upper = false, lineHeight = 1.12, pad = 0 }) {
    const text = (upper ? item.text.toUpperCase() : item.text).trim() || ' ';
    const maxWidth = frame.width * MAX_WIDTH - pad * 2;
    let size = px * item.size;
    const setFont = () => { ctx.font = `${weight} ${size}px ${font}`; };
    setFont();
    const widest = Math.max(...text.split(/\s+/).map((word) => ctx.measureText(word).width));
    if (widest > maxWidth) { size *= maxWidth / widest; setFont(); }
    let lines = splitLines(ctx, text, maxWidth);
    const maxHeight = frame.height * 0.9;
    if (lines.length * size * lineHeight > maxHeight) {
        size *= maxHeight / (lines.length * size * lineHeight);
        setFont();
        lines = splitLines(ctx, text, maxWidth);
    }
    const step = size * lineHeight;
    const widths = lines.map((line) => ctx.measureText(line).width);
    const width = Math.max(...widths);
    return { lines, widths, size, step, width, height: lines.length * step, space: ctx.measureText(' ').width };
}

// Calls back for every word with its middle position.
function eachWord(ctx, layout, draw) {
    let index = 0;
    layout.lines.forEach((line, row) => {
        let x = -layout.widths[row] / 2;
        const y = (row + 0.5) * layout.step - layout.height / 2;
        for (const word of line.split(' ')) {
            const width = ctx.measureText(word).width;
            draw(word, x + width / 2, y, index, width);
            x += width + layout.space;
            index += 1;
        }
    });
    return index;
}

function outlined(ctx, text, x, y, size, fill, edge = DARK, thickness = 0.2) {
    ctx.lineJoin = 'round';
    ctx.strokeStyle = edge;
    ctx.lineWidth = size * thickness;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
}

function drawSlam(ctx, item, frame, time) {
    const layout = layoutText(ctx, item, frame, { font: TITLE_FONT, px: 132, upper: true, lineHeight: 1.08 });
    eachWord(ctx, layout, (word, x, y, index) => {
        const p = (time - index * 0.09) / 0.2;
        if (p <= 0) return;
        const land = clamp(p, 0, 1);
        const zoom = 1 + (1 - easeOut(land)) * 1.6;
        const after = Math.max(0, time - index * 0.09 - 0.2);
        const shake = Math.exp(-after * 14) * 10 * (land === 1 ? 1 : 0);
        ctx.save();
        ctx.globalAlpha *= Math.min(1, land * 2);
        ctx.translate(x + Math.sin(after * 90) * shake, y + Math.cos(after * 70) * shake);
        ctx.scale(zoom, zoom);
        outlined(ctx, word, 0, 0, layout.size, index % 3 === 2 ? item.accent : item.color);
        ctx.restore();
    });
    return layout;
}

function drawGlitch(ctx, item, frame, time) {
    const layout = layoutText(ctx, item, frame, { font: TITLE_FONT, px: 124, upper: true });
    const tick = Math.floor(time * 24);
    const burst = time < 0.35 || (time % 1.4) < 0.12;
    const amount = burst ? 0.09 * layout.size : 0.018 * layout.size;
    layout.lines.forEach((line, row) => {
        const y = (row + 0.5) * layout.step - layout.height / 2;
        const jump = burst ? (noise(tick + row * 7) - 0.5) * amount * 2 : 0;
        ctx.save();
        ctx.lineJoin = 'round';
        ctx.lineWidth = layout.size * 0.16;
        ctx.strokeStyle = DARK;
        ctx.strokeText(line, jump, y);
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = '#ff2d55';
        ctx.fillText(line, jump - amount, y);
        ctx.fillStyle = '#22e6ff';
        ctx.fillText(line, jump + amount, y);
        ctx.restore();
        ctx.fillStyle = item.color;
        ctx.fillText(line, jump, y);
        if (!burst) return;
        // A slice of the line slips sideways.
        const band = layout.size * 0.2;
        const top = y - layout.size * 0.45 + noise(tick * 3 + row) * layout.size * 0.7;
        ctx.save();
        ctx.beginPath();
        ctx.rect(-layout.width, top, layout.width * 2, band);
        ctx.clip();
        ctx.fillStyle = item.accent;
        ctx.fillText(line, jump + (noise(tick + 11) - 0.5) * layout.size * 0.7, y);
        ctx.restore();
    });
    return layout;
}

function drawBanner(ctx, item, frame, time, scale) {
    const pad = 34 * item.size;
    const layout = layoutText(ctx, item, frame, { font: TITLE_FONT, px: 84, upper: true, lineHeight: 1.42, pad });
    layout.lines.forEach((line, row) => {
        const p = easeBack((time - row * 0.08) / 0.32);
        if (time - row * 0.08 <= 0) return;
        const y = (row + 0.5) * layout.step - layout.height / 2;
        const half = layout.widths[row] / 2 + pad;
        const tall = layout.size * 0.64;
        const lean = tall * 0.24;
        ctx.save();
        ctx.translate((p - 1) * frame.width, 0);
        ctx.shadowColor = 'rgba(0,0,0,.45)';
        ctx.shadowBlur = 24 * scale;
        ctx.shadowOffsetY = 8 * scale;
        ctx.fillStyle = item.accent;
        ctx.beginPath();
        ctx.moveTo(-half + lean, y - tall);
        ctx.lineTo(half + lean, y - tall);
        ctx.lineTo(half - lean, y + tall);
        ctx.lineTo(-half - lean, y + tall);
        ctx.closePath();
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = readableOn(item.accent, item.color);
        ctx.fillText(line, 0, y + layout.size * 0.03);
        ctx.restore();
    });
    return { ...layout, width: layout.width + pad * 2 };
}

function drawNeon(ctx, item, frame, time, scale) {
    const layout = layoutText(ctx, item, frame, { font: TITLE_FONT, px: 116 });
    const tick = Math.floor(time * 30);
    const on = time > 0.55 || noise(tick + 3) < time * 1.6;
    ctx.save();
    ctx.globalAlpha *= on ? 1 : 0.18;
    layout.lines.forEach((line, row) => {
        const y = (row + 0.5) * layout.step - layout.height / 2;
        ctx.shadowColor = item.accent;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = item.accent;
        ctx.lineWidth = layout.size * 0.09;
        for (const blur of [70, 30]) {
            ctx.shadowBlur = (on ? blur : 0) * item.size * scale;
            ctx.strokeText(line, 0, y);
        }
        ctx.shadowBlur = 0;
        ctx.fillStyle = item.color;
        ctx.fillText(line, 0, y);
    });
    ctx.restore();
    return layout;
}

function drawTyped(ctx, item, frame, time) {
    const pad = 30 * item.size;
    const layout = layoutText(ctx, item, frame, { font: MONO_FONT, px: 64, lineHeight: 1.4, pad });
    const total = layout.lines.reduce((sum, line) => sum + line.length, 0);
    const speed = Math.max(24, total / Math.max(0.4, item.dur * 0.6));
    let left = Math.floor(time * speed);
    const width = layout.width + pad * 2;
    const height = layout.height + pad;
    ctx.fillStyle = 'rgba(12,12,16,.82)';
    ctx.beginPath();
    ctx.roundRect(-width / 2, -height / 2, width, height, 14);
    ctx.fill();
    ctx.textAlign = 'left';
    layout.lines.forEach((line, row) => {
        const y = (row + 0.5) * layout.step - layout.height / 2;
        const shown = line.slice(0, Math.max(0, left));
        ctx.fillStyle = item.color;
        ctx.fillText(shown, -layout.width / 2, y);
        const typing = left >= 0 && (left < line.length || (row === layout.lines.length - 1 && Math.floor(time * 2.5) % 2 === 0));
        if (typing) {
            ctx.fillStyle = item.accent;
            ctx.fillRect(-layout.width / 2 + ctx.measureText(shown).width + 4, y - layout.size * 0.5, layout.size * 0.12, layout.size);
        }
        left -= line.length;
    });
    ctx.textAlign = 'center';
    return { ...layout, width, height };
}

function drawCaption(ctx, item, frame, time) {
    const layout = layoutText(ctx, item, frame, { font: BODY_FONT, px: 76, lineHeight: 1.24 });
    const words = item.text.trim().split(/\s+/).length;
    const active = Math.min(words - 1, Math.floor((time / Math.max(0.1, item.dur - OUT_SECONDS)) * words));
    eachWord(ctx, layout, (word, x, y, index) => {
        const isActive = index === active;
        const since = time - (active / words) * (item.dur - OUT_SECONDS);
        const zoom = isActive ? 1 + 0.1 * (1 - clamp(since / 0.15, 0, 1)) : 1;
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(zoom, zoom);
        outlined(ctx, word, 0, 0, layout.size, isActive ? item.accent : item.color, DARK, 0.22);
        ctx.restore();
    });
    return layout;
}

function drawClean(ctx, item, frame, time, scale) {
    const layout = layoutText(ctx, item, frame, { font: BODY_FONT, px: 76, weight: 600, lineHeight: 1.25 });
    const p = easeOut(time / 0.45);
    ctx.save();
    ctx.globalAlpha *= p;
    ctx.translate(0, (1 - p) * 36);
    ctx.shadowColor = 'rgba(0,0,0,.75)';
    ctx.shadowBlur = 22 * scale;
    ctx.shadowOffsetY = 4 * scale;
    ctx.fillStyle = item.color;
    layout.lines.forEach((line, row) => ctx.fillText(line, 0, (row + 0.5) * layout.step - layout.height / 2));
    ctx.restore();
    return layout;
}

export const TEXT_STYLES = {
    slam: { label: 'Slam', use: 'Words crash in one by one', draw: drawSlam },
    banner: { label: 'Banner', use: 'Slides in on a slanted plate', draw: drawBanner },
    glitch: { label: 'Glitch', use: 'Broken signal, split colors', draw: drawGlitch },
    neon: { label: 'Neon', use: 'Flickers on and glows', draw: drawNeon },
    typed: { label: 'Terminal', use: 'Types itself out', draw: drawTyped },
    caption: { label: 'Caption', use: 'Marks each word as it is said', draw: drawCaption },
    clean: { label: 'Clean', use: 'Rises softly, no outline', draw: drawClean },
};

// Black or white, whichever reads better on the plate, unless the chosen color does.
function luminance(hex) {
    const value = parseInt(hex.slice(1), 16);
    const part = (shift) => { const c = ((value >> shift) & 255) / 255; return c <= 0.04 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * part(16) + 0.7152 * part(8) + 0.0722 * part(0);
}
export function readableOn(background, wanted) {
    const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const base = luminance(background);
    if (contrast(base, luminance(wanted)) >= 3) return wanted;
    return contrast(base, luminance(DARK)) > contrast(base, 1) ? DARK : '#ffffff';
}

// Draws a text at `time` seconds after its start. Returns its box in frame pixels.
export function drawText(ctx, item, frame, time, scale = 1) {
    const style = TEXT_STYLES[item.style] || TEXT_STYLES.slam;
    const leaving = clamp((item.dur - time) / OUT_SECONDS, 0, 1);
    ctx.save();
    ctx.translate(item.x * frame.width, item.y * frame.height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = leaving;
    const { width, height } = style.draw(ctx, item, frame, time, scale);
    ctx.restore();
    return { x: item.x * frame.width - width / 2, y: item.y * frame.height - height / 2, width, height };
}
