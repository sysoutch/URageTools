// Cuts recordings to the beat and builds whole videos from the templates.
// It works from what is measured in the files (beats and loudness), no AI.
import { ENVELOPE_RATE, MIN_CLIP, MIN_SPEED, clamp } from './constants.js';
import { createCard, createClip, createMusic, createText, findAsset, liveAssets, maxDuration, projectDuration, sourceBeats, timelineBeats } from './project.js';

const DEFAULT_BPM = 120;
const SHORTEST_SHOT = 0.4;
const SKIP_EDGES = 0.03; // recordings often start and end in a menu
const CARD_BEATS = 8;

export const BEAT_STEPS = { 1: 'Every beat', 2: 'Every 2 beats', 4: 'Every 4 beats', 8: 'Every 8 beats' };
export const LENGTHS = [15, 30, 60];

export const TEMPLATES = {
    short: { title: 'Quick Short', use: 'Fast cuts on the beat, one title, an end card', icon: 'lightning-charge', format: '9:16', length: 30 },
    trailer: { title: 'Gameplay trailer', use: 'Starts calm, gets faster, ends on your logo', icon: 'film', format: '16:9', length: 30 },
    compare: { title: 'Before and after', use: 'Two recordings take turns, with labels', icon: 'layout-split', format: '9:16', length: 15 },
};

// ---- Music ---------------------------------------------------------------

// Picks the part of a song that builds up: loud, and louder towards its end.
function bestSongStart(asset, media, length) {
    const loudness = media.get(asset.id)?.loudness;
    const beats = sourceBeats(asset);
    if (!loudness || !beats.length || asset.duration <= length + 1) return beats.find((beat) => beat.strong)?.time ?? beats[0]?.time ?? 0;
    const sums = new Float64Array(loudness.length + 1);
    for (let i = 0; i < loudness.length; i += 1) sums[i + 1] = sums[i] + loudness[i];
    const mean = (from, to) => {
        const a = clamp(Math.round(from * ENVELOPE_RATE), 0, loudness.length);
        const b = clamp(Math.round(to * ENVELOPE_RATE), a + 1, loudness.length);
        return (sums[b] - sums[a]) / Math.max(1, b - a);
    };
    let best = 0;
    let bestScore = -Infinity;
    for (const beat of beats) {
        if (!beat.strong || beat.time + length > asset.duration) continue;
        const start = beat.time;
        const score = mean(start, start + length) + 0.6 * (mean(start + length * 0.3, start + length) - mean(start, start + length * 0.25));
        if (score > bestScore) { bestScore = score; best = start; }
    }
    return best;
}

// Fills `length` seconds with the song; a short song starts again on its first beat.
export function layMusic(asset, media, length) {
    const from = bestSongStart(asset, media, length);
    const items = [createMusic(asset, { from, dur: length, fadeOut: 0 })];
    const again = sourceBeats(asset)[0]?.time ?? 0;
    let end = items[0].dur;
    while (end < length - 0.05 && items.length < 20 && asset.duration - again > 1) {
        const item = createMusic(asset, { start: end, from: again, dur: length - end, fadeOut: 0 });
        items.push(item);
        end += item.dur;
    }
    items.at(-1).fadeOut = Math.min(1.5, length / 6);
    return items;
}

// ---- Cuts ----------------------------------------------------------------

// Beat times from 0 to `length`; an even count at 120 BPM without a song.
function beatGrid(beats, length) {
    const times = beats.map((beat) => beat.time).filter((time) => time < length - 0.05);
    const step = times.length > 1 ? (times.at(-1) - times[0]) / (times.length - 1) : 60 / DEFAULT_BPM;
    const grid = times.length ? times : [0];
    while (grid[0] - step > 0.05) grid.unshift(grid[0] - step);
    if (grid[0] > 0.05) grid.unshift(0); else grid[0] = 0;
    while (grid.at(-1) + step < length + step * 0.5) grid.push(grid.at(-1) + step);
    return { grid, step };
}

// Turns "so many beats per shot" into shot lengths. `pace(p)` gives the beats at part p of the video.
function shotLengths(grid, step, until, pace) {
    const shots = [];
    let index = 0;
    while (index < grid.length - 1 && grid[index] < until - 0.05) {
        let beats = pace(grid[index] / until);
        while (beats * step < SHORTEST_SHOT) beats *= 2;
        const next = Math.min(index + beats, grid.length - 1);
        const end = Math.min(grid[next], until);
        shots.push({ start: grid[index], dur: end - grid[index], beats });
        index = next;
    }
    // A leftover too short to see joins the shot before it.
    if (shots.length > 1 && shots.at(-1).dur < SHORTEST_SHOT) { const last = shots.pop(); shots.at(-1).dur += last.dur; }
    return shots;
}

// The loudest moment between two times of a recording: where something happens.
function busiestMoment(loudness, from, to, dur) {
    const latest = to - dur;
    if (!loudness || latest <= from) return from;
    let best = from;
    let bestSum = -1;
    for (let time = from; time <= latest; time += Math.max(0.1, (latest - from) / 200)) {
        let sum = 0;
        for (let at = time; at < time + dur; at += 0.06) sum += loudness[Math.floor(at * ENVELOPE_RATE)] || 0;
        if (sum > bestSum * 1.02) { bestSum = sum; best = time; }
    }
    // A little run-up, so the shot does not start in the middle of the bang.
    return Math.max(from, best - Math.min(0.15, dur * 0.2));
}

// One clip per shot. Every recording is split into as many parts as it has
// shots, and each part gives its busiest moment, so shots stay in story order.
function fillShots(shots, sources, media) {
    const perSource = sources.map(() => []);
    shots.forEach((shot, index) => perSource[index % sources.length].push(shot));
    const clips = new Map();
    sources.forEach((asset, index) => {
        const mine = perSource[index];
        const loudness = media.get(asset.id)?.loudness;
        const edge = asset.duration * SKIP_EDGES;
        const room = asset.duration - edge * 2;
        mine.forEach((shot, turn) => {
            if (asset.kind === 'image') { clips.set(shot, createClip(asset, { duration: shot.dur })); return; }
            const from = edge + (room * turn) / mine.length;
            const to = edge + (room * (turn + 1)) / mine.length;
            const at = Math.max(0, Math.min(busiestMoment(loudness, from, Math.max(to, from + 0.01), shot.dur), asset.duration - shot.dur));
            const clip = createClip(asset, { from: at, duration: shot.dur });
            fitClip(clip, asset, shot.dur);
            clips.set(shot, clip);
        });
    });
    return shots.map((shot) => clips.get(shot));
}

// A recording shorter than its shot plays slower so there is no gap.
function fitClip(clip, asset, dur) {
    clip.dur = dur;
    const available = asset.duration - clip.in;
    if (available >= dur) return;
    clip.speed = Math.max(MIN_SPEED, available / dur);
    clip.dur = Math.max(MIN_CLIP, Math.min(dur, available / clip.speed));
}

const usedSources = (project) => {
    const ids = new Set(project.clips.filter((clip) => clip.kind !== 'card').map((clip) => clip.assetId));
    return liveAssets(project).filter((asset) => ids.has(asset.id));
};

// ---- The "Cut to the beat" button ----------------------------------------

export const canCutToBeat = (project) => project.clips.some((clip) => clip.kind !== 'card') && timelineBeats(project).length > 1;

// "keep": every cut moves to the nearest beat. "montage": new shots from the same recordings.
export function cutToBeat(project, media, { mode, beats, length }) {
    const cards = project.clips.filter((clip) => clip.kind === 'card');
    const cardTime = cards.reduce((sum, card) => sum + card.dur, 0);
    if (mode === 'montage') {
        const sources = usedSources(project);
        const looks = new Map(project.clips.map((clip) => [clip.assetId, clip]));
        const song = findAsset(project, project.music[0].assetId);
        project.music = layMusic(song, media, length);
        const { grid, step } = beatGrid(timelineBeats(project), length);
        const until = grid.findLast((time) => time <= length - cardTime + 0.01) || length;
        project.clips = [...fillShots(shotLengths(grid, step, cards.length ? until : length, () => beats), sources, media), ...cards];
        // Shots keep the framing, volume and effects their recording had.
        for (const clip of project.clips) {
            const look = looks.get(clip.assetId);
            if (clip.kind === 'card' || !look) continue;
            Object.assign(clip, { volume: look.volume, muted: look.muted, frames: structuredClone(look.frames), fx: { ...look.fx } });
        }
        if (cards.length) cards.at(-1).dur = Math.max(1, length - until - cards.slice(0, -1).reduce((sum, card) => sum + card.dur, 0));
        return project.clips.length;
    }
    const { grid } = beatGrid(timelineBeats(project), projectDuration(project) + 8);
    let index = 0;
    let moved = 0;
    for (const clip of project.clips) {
        if (clip.kind === 'card') continue;
        const start = grid[index];
        const limit = start + maxDuration(project, clip);
        let best = -1;
        for (let next = index + beats; next < grid.length; next += beats) {
            if (grid[next] > limit + 0.02) break;
            if (best < 0 || Math.abs(grid[next] - start - clip.dur) < Math.abs(grid[best] - start - clip.dur)) best = next;
        }
        if (best < 0) { // too short for one step: slow it down onto the next beat
            best = Math.min(index + beats, grid.length - 1);
            if (best === index) break;
            const target = grid[best] - start;
            const span = maxDuration(project, clip) * clip.speed;
            clip.speed = Math.max(MIN_SPEED, Math.min(clip.speed, span / target));
            clip.dur = Math.min(target, span / clip.speed);
        } else {
            clip.dur = grid[best] - start;
        }
        index = best;
        moved += 1;
    }
    return moved;
}

// ---- Templates -----------------------------------------------------------

export const canBuild = (project) => liveAssets(project).some((asset) => asset.kind === 'video' || asset.kind === 'image');

function addCard(project, options, start, end) {
    if (!options.hasCard) return;
    const card = createCard({ title: options.title, cta: options.cta, link: options.link, assetId: options.logoId || project.logo.assetId || null });
    card.dur = Math.max(1.5, end - start);
    project.clips.push(card);
}

function buildShort(project, options, media, beats, length) {
    const { grid, step } = beatGrid(beats, length);
    const cardStart = options.hasCard ? cardStartOn(grid, step, length) : length;
    const shots = shotLengths(grid, step, cardStart, (part) => (part < 0.12 ? 4 : part < 0.8 ? 2 : 1));
    project.clips = fillShots(shots, options.sources, media);
    project.clips.forEach((clip, index) => {
        clip.fx.punch = index ? 0.5 : 0;
        if (index % 4 === 3) clip.fx.flash = 0.6;
        if (shots[index].beats < 2) clip.fx.shake = 0.35;
    });
    if (options.title) project.texts.push(createText({ text: options.title, start: 0.15, dur: Math.min(2.6, cardStart), style: 'slam', y: 0.32 }));
    addLines(project, options.lines, shots, 0.3, 0.9, 'caption', 0.58);
    addCard(project, options, cardStart, length);
}

function buildTrailer(project, options, media, beats, length) {
    const { grid, step } = beatGrid(beats, length);
    const cardStart = options.hasCard ? cardStartOn(grid, step, length) : length;
    const phase = (part) => (part < 0.3 ? 4 : part < 0.7 ? 2 : 1);
    const shots = shotLengths(grid, step, cardStart, phase);
    project.clips = fillShots(shots, options.sources, media);
    project.clips.forEach((clip, index) => {
        const { beats: pace } = shots[index];
        const isFaster = index && pace < shots[index - 1].beats;
        if (pace >= 4) { clip.fx.drift = Math.max(clip.fx.drift, 0.35); if (index) clip.transition = { type: 'black', dur: Math.min(0.5, clip.dur / 2) }; }
        if (pace < 4) clip.fx.punch = 0.45;
        if (pace < 2) clip.fx.shake = 0.4;
        if (isFaster) { clip.fx.flash = 0.9; clip.transition = { type: 'cut', dur: 0.4 }; }
    });
    if (options.title) project.texts.push(createText({ text: options.title, start: shots[1]?.start ?? 0.4, dur: Math.min(3, shots[1]?.dur ?? 3), style: 'glitch', y: 0.5, size: 1.15 }));
    addLines(project, options.lines, shots, 0.32, 0.95, 'banner', 0.76);
    addCard(project, options, cardStart, length);
}

function buildCompare(project, options, media, beats, length) {
    const { grid, step } = beatGrid(beats, length);
    const cardStart = options.hasCard ? cardStartOn(grid, step, length) : length;
    const shots = shotLengths(grid, step, cardStart, (part) => (part < 0.6 ? 4 : 2));
    if (shots.length % 2 && shots.length > 1) { const last = shots.pop(); shots.at(-1).dur += last.dur; }
    const [before, after] = options.sources;
    if (after) {
        project.clips = fillShots(shots, [before, after], media);
    } else {
        // One recording: its first half is "before", its second half "after".
        project.clips = shots.map((shot, index) => {
            if (before.kind === 'image') return createClip(before, { duration: shot.dur });
            const half = before.duration / 2;
            const turns = Math.ceil(shots.length / 2);
            const from = (index % 2) * half + (Math.floor(index / 2) * half) / turns;
            const clip = createClip(before, { from: Math.max(0, Math.min(from, before.duration - shot.dur)), duration: shot.dur });
            fitClip(clip, before, shot.dur);
            return clip;
        });
    }
    let start = 0;
    project.clips.forEach((clip, index) => {
        const isAfter = index % 2 === 1;
        if (isAfter) clip.transition = { type: 'wipe', dur: Math.min(0.4, clip.dur / 2) };
        else if (index) clip.fx.flash = 0.5;
        project.texts.push(createText({ text: isAfter ? 'After' : 'Before', start, dur: clip.dur, style: 'banner', y: 0.24, accent: isAfter ? '#3ddc84' : '#ff6b6b', color: '#ffffff' }));
        start += clip.dur;
    });
    if (options.title) project.texts.push(createText({ text: options.title, start: 0.1, dur: Math.min(3, cardStart), style: 'clean', y: 0.6, size: 1.4 }));
    addLines(project, options.lines, shots, 0.35, 0.95, 'caption', 0.6);
    addCard(project, options, cardStart, length);
}

// The end card starts on a beat, about eight beats or 3.5 seconds before the end.
function cardStartOn(grid, step, length) {
    const wanted = length - clamp(step * CARD_BEATS, 2.5, Math.min(4, length / 3));
    return grid.reduce((best, time) => (Math.abs(time - wanted) < Math.abs(best - wanted) ? time : best), grid[0]) || wanted;
}

// Spreads the user's lines over part of the video, each starting on a cut.
function addLines(project, lines, shots, from, to, style, y) {
    if (!lines.length || !shots.length) return;
    const end = shots.at(-1).start + shots.at(-1).dur;
    const room = (end * (to - from)) / lines.length;
    lines.forEach((text, index) => {
        const wanted = end * from + room * index;
        const { start } = shots.reduce((best, shot) => (Math.abs(shot.start - wanted) < Math.abs(best.start - wanted) ? shot : best));
        project.texts.push(createText({ text, start, dur: Math.max(0.8, Math.min(room * 0.85, 2.8, end - start)), style, y }));
    });
}

const BUILDERS = { short: buildShort, trailer: buildTrailer, compare: buildCompare };

// Replaces clips, texts and music with a finished first version.
export function buildTemplate(project, media) {
    const settings = project.template;
    const videos = liveAssets(project, 'video');
    const logoId = project.logo.assetId || project.clips.find((clip) => clip.kind === 'card')?.assetId
        || liveAssets(project, 'image').find((asset) => asset.transparent)?.id || null; // a see-through image is a logo, not a shot
    const pictures = liveAssets(project, 'image').filter((asset) => asset.id !== logoId && !asset.transparent);
    const shots = [...videos, ...pictures];
    const sources = shots.length ? shots : liveAssets(project, 'image');
    if (!sources.length) return false;
    const song = findAsset(project, project.music[0]?.assetId) || liveAssets(project, 'audio')[0] || null;
    project.format = settings.format;
    project.texts = [];
    project.clips = [];
    project.picture = { ...project.picture, fadeIn: 0, fadeOut: 0.5 };
    project.music = song ? layMusic(song, media, settings.length) : [];
    const options = {
        title: settings.title.trim(),
        lines: settings.lines.split('\n').map((line) => line.trim()).filter(Boolean),
        cta: settings.cta.trim(),
        link: settings.link.trim(),
        logoId,
        sources,
    };
    // Nothing to say and no logo: the shots run to the end instead of an empty card.
    options.hasCard = Boolean(options.title || options.cta || options.link || logoId);
    BUILDERS[settings.id](project, options, media, timelineBeats(project), settings.length);
    return true;
}
