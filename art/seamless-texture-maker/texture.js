export const tileAxes = {
    both: { x: true, y: true },
    x: { x: true, y: false },
    y: { x: false, y: true }
};

function mirrorAxis(ctx, axis, scratch) {
    const { width, height } = ctx.canvas;
    const horizontal = axis === 'x';
    scratch.width = horizontal ? Math.ceil(width / 2) : width;
    scratch.height = horizontal ? height : Math.ceil(height / 2);
    scratch.getContext('2d').drawImage(ctx.canvas, 0, 0, scratch.width, scratch.height);

    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(scratch, 0, 0);
    const copyWidth = horizontal ? width - scratch.width : width;
    const copyHeight = horizontal ? height : height - scratch.height;
    ctx.save();
    ctx.translate(horizontal ? width : 0, horizontal ? 0 : height);
    ctx.scale(horizontal ? -1 : 1, horizontal ? 1 : -1);
    ctx.drawImage(scratch, 0, 0, copyWidth, copyHeight, 0, 0, copyWidth, copyHeight);
    ctx.restore();
}

function hueMatrix(degrees) {
    const angle = degrees * Math.PI / 180;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    // Use the same luminance coefficients as the CSS hue-rotate filter.
    return [
        0.213 + 0.787 * c - 0.213 * s, 0.715 - 0.715 * c - 0.715 * s, 0.072 - 0.072 * c + 0.928 * s,
        0.213 - 0.213 * c + 0.143 * s, 0.715 + 0.285 * c + 0.140 * s, 0.072 - 0.072 * c - 0.283 * s,
        0.213 - 0.213 * c - 0.787 * s, 0.715 - 0.715 * c + 0.715 * s, 0.072 + 0.928 * c + 0.072 * s
    ];
}

function blendPair(first, last, a, b, weight, tint) {
    const firstAlpha = first[a + 3];
    const lastAlpha = last[b + 3];
    const sum = firstAlpha + lastAlpha;
    if (sum === 0) return;
    const seamAlpha = sum * 0.5;
    const keep = 1 - weight;
    const outA = firstAlpha * keep + seamAlpha * weight;
    const outB = lastAlpha * keep + seamAlpha * weight;
    const r = (first[a] * firstAlpha + last[b] * lastAlpha) / sum;
    const g = (first[a + 1] * firstAlpha + last[b + 1] * lastAlpha) / sum;
    const blue = (first[a + 2] * firstAlpha + last[b + 2] * lastAlpha) / sum;

    for (let channel = 0; channel < 3; channel++) {
        const row = channel * 3;
        const color = tint
            ? Math.max(0, Math.min(255, tint[row] * r + tint[row + 1] * g + tint[row + 2] * blue))
            : (channel === 0 ? r : channel === 1 ? g : blue);
        const seam = color * seamAlpha * weight;
        first[a + channel] = (first[a + channel] * firstAlpha * keep + seam) / outA;
        last[b + channel] = (last[b + channel] * lastAlpha * keep + seam) / outB;
    }
    first[a + 3] = outA;
    last[b + 3] = outB;
}

function blendAxis(ctx, axis, softness, organic, tint) {
    const horizontal = axis === 'x';
    const { width, height } = ctx.canvas;
    const size = horizontal ? width : height;
    const lines = horizontal ? height : width;
    const radius = Math.min(Math.max(1, softness), Math.floor(size / 2));
    const bandWidth = horizontal ? radius : width;
    const bandHeight = horizontal ? height : radius;
    const lastX = horizontal ? width - radius : 0;
    const lastY = horizontal ? 0 : height - radius;
    const first = ctx.getImageData(0, 0, bandWidth, bandHeight);
    const last = ctx.getImageData(lastX, lastY, bandWidth, bandHeight);

    for (let line = 0; line < lines; line++) {
        // Match variation at both ends of the perpendicular axis so a second pass preserves the first seam.
        const position = line === lines - 1 ? 0 : line / Math.max(1, lines - 1);
        const variation = organic ? 0.78 + 0.13 * Math.sin(37.7 * position) + 0.09 * Math.cos(106.8 * position) : 1;
        const reach = Math.max(1, Math.round(radius * variation));
        for (let depth = 0; depth < reach; depth++) {
            const t = 1 - depth / reach;
            const weight = t * t * (3 - 2 * t);
            const near = horizontal ? line * bandWidth + depth : depth * width + line;
            const farDepth = radius - 1 - depth;
            const far = horizontal ? line * bandWidth + farDepth : farDepth * width + line;
            blendPair(first.data, last.data, near * 4, far * 4, weight, tint);
        }
    }
    ctx.putImageData(first, 0, 0);
    ctx.putImageData(last, lastX, lastY);
}

export function makeSeamless(ctx, source, { axis, method, softness, hue }, scratch) {
    const { width, height } = ctx.canvas;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(source, 0, 0);
    const tint = hue && method !== 'mirror' ? hueMatrix(hue) : null;
    const axes = tileAxes[axis];
    for (const direction of ['x', 'y']) {
        const size = direction === 'x' ? width : height;
        if (!axes[direction] || size < 2) continue;
        if (method === 'mirror') mirrorAxis(ctx, direction, scratch);
        else blendAxis(ctx, direction, softness, method === 'noise', tint);
    }
}
