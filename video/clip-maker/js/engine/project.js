// The project: plain data plus the edits that can be made to it. No DOM.
import { CARD_DURATION, IMAGE_DURATION, MAX_SPEED, MIN_CLIP, MIN_SPEED, TEXT_DURATION, clamp, uid } from './constants.js';

const NO_EFFECTS = { punch: 0, shake: 0, flash: 0, drift: 0, onBeat: false };

export const DEFAULT_NAME = 'My video';

export function createProject(name = DEFAULT_NAME) {
    return {
        version: 1,
        id: uid('project'),
        name,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        format: '9:16',
        assets: [],
        clips: [],
        texts: [],
        music: [],
        sound: { game: 1, music: 0.8, duck: true, duckAmount: 0.6 },
        logo: { assetId: null, corner: 'top-left', size: 0.16, opacity: 0.9 },
        picture: { background: '#101014', fadeIn: 0, fadeOut: 0.5 },
        montage: { mode: 'montage', beats: 2, length: 30 },
        template: { id: 'short', title: '', lines: '', cta: '', link: '', length: 30, format: '9:16' },
    };
}

export const findAsset = (project, id) => project.assets.find((asset) => asset.id === id) || null;
export const liveAssets = (project, kind) => project.assets.filter((asset) => !asset.removed && (!kind || asset.kind === kind));

// ---- Clips ---------------------------------------------------------------

export function createClip(asset, { from = 0, duration } = {}) {
    const isImage = asset.kind === 'image';
    const available = isImage ? Infinity : Math.max(MIN_CLIP, asset.duration - from);
    return {
        id: uid('clip'),
        kind: asset.kind,
        assetId: asset.id,
        in: isImage ? 0 : from,
        dur: Math.max(MIN_CLIP, Math.min(available, duration ?? (isImage ? IMAGE_DURATION : available))),
        speed: 1,
        volume: 1,
        muted: false,
        frames: {},
        transition: { type: 'cut', dur: 0.4 },
        fx: { ...NO_EFFECTS, drift: isImage ? 0.5 : 0 },
    };
}

export function createCard({ title = '', cta = '', link = '', assetId = null } = {}) {
    return {
        id: uid('clip'),
        kind: 'card',
        assetId,
        in: 0,
        dur: CARD_DURATION,
        speed: 1,
        volume: 1,
        muted: true,
        frames: {},
        transition: { type: 'fade', dur: 0.4 },
        fx: { ...NO_EFFECTS },
        card: { title, cta, link, backdrop: 'blur', color: '#16161d', accent: '#ff8a4d' },
    };
}

export const DEFAULT_FRAME = { mode: 'fill', zoom: 1, x: 0, y: 0 };
export const frameOf = (project, clip) => clip.frames[project.format] || DEFAULT_FRAME;
export const setFrame = (project, clip, patch) => { clip.frames[project.format] = { ...frameOf(project, clip), ...patch }; };

export function layoutClips(project) {
    let start = 0;
    return project.clips.map((clip, index) => {
        const entry = { clip, index, start, end: start + clip.dur };
        start = entry.end;
        return entry;
    });
}

// The clips decide how long the video is. Without clips, the other tracks do.
export function projectDuration(project) {
    if (project.clips.length) return project.clips.reduce((sum, clip) => sum + clip.dur, 0);
    return [...project.texts, ...project.music].reduce((end, item) => Math.max(end, item.start + item.dur), 0);
}

export function clipAt(project, time) {
    const layout = layoutClips(project);
    return layout.find((entry) => time < entry.end) || layout.at(-1) || null;
}

export function findItem(project, id) {
    for (const track of ['clips', 'texts', 'music']) {
        const item = project[track].find((entry) => entry.id === id);
        if (item) return { track, item };
    }
    return null;
}

export const itemStart = (project, track, item) => (track === 'clips' ? layoutClips(project).find((entry) => entry.clip.id === item.id)?.start ?? 0 : item.start);

// How much of the source is left after the clip's start, in timeline seconds.
export function maxDuration(project, item) {
    const asset = findAsset(project, item.assetId);
    if (!asset || item.kind === 'image' || item.kind === 'card' || !asset.duration) return Infinity;
    return (asset.duration - item.in) / (item.speed || 1);
}

export function trimEnd(project, item, duration) {
    item.dur = clamp(duration, MIN_CLIP, Math.max(MIN_CLIP, maxDuration(project, item)));
}

// Moves the start by `delta` timeline seconds and keeps the end where it is.
export function trimStart(project, track, item, delta) {
    const speed = item.speed || 1;
    const hasSource = item.assetId && item.kind !== 'image' && item.kind !== 'card';
    let low = hasSource ? -item.in / speed : -Infinity;
    if (track !== 'clips') low = Math.max(low, -item.start);
    const change = clamp(delta, low, item.dur - MIN_CLIP);
    if (hasSource) item.in = Math.max(0, item.in + change * speed);
    if (track !== 'clips') item.start = Math.max(0, item.start + change);
    item.dur -= change;
}

export function setSpeed(project, clip, speed) {
    const span = clip.dur * clip.speed;
    clip.speed = clamp(speed, MIN_SPEED, MAX_SPEED);
    clip.dur = Math.max(MIN_CLIP, span / clip.speed);
    trimEnd(project, clip, clip.dur);
}

export function splitItem(project, track, item, time) {
    const offset = time - itemStart(project, track, item);
    if (offset < MIN_CLIP || item.dur - offset < MIN_CLIP) return null;
    const rest = structuredClone(item);
    rest.id = uid(track === 'clips' ? 'clip' : track === 'texts' ? 'text' : 'music');
    rest.dur = item.dur - offset;
    if (rest.assetId && rest.kind !== 'image' && rest.kind !== 'card') rest.in = item.in + offset * (item.speed || 1);
    if (track === 'clips') {
        rest.transition = { type: 'cut', dur: 0.4 };
        if (!rest.fx.onBeat) rest.fx = { ...rest.fx, punch: 0, shake: 0, flash: 0 };
    } else {
        rest.start = time;
    }
    if (track === 'music') {
        rest.fadeIn = 0;
        item.fadeOut = 0;
    }
    item.dur = offset;
    project[track].splice(project[track].indexOf(item) + 1, 0, rest);
    return rest;
}

export function duplicateItem(project, track, item) {
    const copy = structuredClone(item);
    copy.id = uid(track === 'clips' ? 'clip' : track === 'texts' ? 'text' : 'music');
    if (track !== 'clips') copy.start = item.start + item.dur;
    project[track].splice(project[track].indexOf(item) + 1, 0, copy);
    return copy;
}

export function removeItem(project, track, item) {
    project[track].splice(project[track].indexOf(item), 1);
}

// `index` is the gap the clip is dropped into, counted before it is lifted out.
export function moveClip(project, clip, index) {
    const from = project.clips.indexOf(clip);
    const to = index > from ? index - 1 : index;
    if (from === to) return false;
    project.clips.splice(from, 1);
    project.clips.splice(to, 0, clip);
    return true;
}

// ---- Text and music ------------------------------------------------------

export function createText({ text = 'Your text', start = 0, dur = TEXT_DURATION, style = 'slam', x = 0.5, y = 0.4, size = 1, color = '#ffffff', accent = '#ff8a4d' } = {}) {
    return { id: uid('text'), text, start, dur, style, x, y, size, color, accent };
}

export function createMusic(asset, { start = 0, from = 0, dur, fadeIn = 0, fadeOut = 1.5 } = {}) {
    return { id: uid('music'), assetId: asset.id, start, in: from, dur: Math.min(asset.duration - from, dur ?? Infinity), volume: 1, fadeIn, fadeOut };
}

// Puts overlapping items on their own rows: [{item, row}] and the row count.
export function packRows(items) {
    const ends = [];
    const rows = [...items].sort((a, b) => a.start - b.start).map((item) => {
        let row = ends.findIndex((end) => end <= item.start + 0.001);
        if (row < 0) row = ends.length;
        ends[row] = item.start + item.dur;
        return { item, row };
    });
    return { rows, count: Math.max(1, ends.length) };
}

// ---- Beats on the timeline -----------------------------------------------

export function sourceBeats(asset) {
    const beats = asset?.beats;
    if (!beats) return [];
    if (!beats.manual) return beats.times.map((time, index) => ({ time, strong: (index - beats.first) % 4 === 0 }));
    const step = 60 / beats.manual.bpm;
    const list = [];
    for (let index = 0, time = beats.manual.offset; time < asset.duration; index += 1, time = beats.manual.offset + index * step) list.push({ time, strong: index % 4 === 0 });
    return list;
}

export function timelineBeats(project) {
    const beats = [];
    for (const item of project.music) {
        for (const beat of sourceBeats(findAsset(project, item.assetId))) {
            const time = beat.time - item.in + item.start;
            if (time >= item.start - 0.001 && time < item.start + item.dur) beats.push({ time: Math.max(0, time), strong: beat.strong });
        }
    }
    return beats.sort((a, b) => a.time - b.time);
}

// ---- Saved projects ------------------------------------------------------

// Fills in anything an older save or a damaged one is missing.
export function normalizeProject(saved) {
    const base = createProject();
    const project = { ...base, ...saved };
    for (const key of ['sound', 'logo', 'picture', 'montage', 'template']) project[key] = { ...base[key], ...(saved[key] || {}) };
    for (const key of ['assets', 'clips', 'texts', 'music']) project[key] = Array.isArray(saved[key]) ? saved[key] : [];
    const known = new Set(project.assets.map((asset) => asset.id));
    project.clips = project.clips.filter((clip) => clip.kind === 'card' || known.has(clip.assetId));
    project.music = project.music.filter((item) => known.has(item.assetId));
    return project;
}
