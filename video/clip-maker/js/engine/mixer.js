// Mixes game sound and music into 48 kHz stereo, a piece at a time. The
// preview plays the same samples the export writes.
import { AudioBufferSink } from '../../../../shared/libs/mediabunny/mediabunny.min.mjs';
import { ENVELOPE_RATE, SAMPLE_RATE, clamp } from './constants.js';
import { findAsset, layoutClips, projectDuration } from './project.js';

const EDGE_FADE = 0.008; // hides the click of a hard cut
const ATTACK = 0.12;
const RELEASE = 0.6;
const LOOK_AHEAD = 0.12; // music steps back just before the shot is heard
const SOFT_LIMIT = 0.8;

// Reads a file's sound forward and keeps only the part in use.
class SoundReader {
    constructor(entry) {
        this.entry = entry;
        this.sink = new AudioBufferSink(entry.audio);
        this.blocks = [];
        this.iterator = null;
        this.end = 0;
        this.done = false;
    }

    async load(from, to) {
        const { offset } = this.entry;
        if (!this.iterator || from < this.start - 0.5 || from > this.end + 1) {
            this.close();
            this.start = Math.max(0, from);
            this.end = this.start;
            this.done = false;
            this.nextIndex = null;
            this.iterator = this.sink.buffers(this.start + offset);
        }
        while (!this.done && this.end < to) {
            const { value, done } = await this.iterator.next();
            if (done) { this.done = true; break; }
            const { buffer, timestamp } = value;
            this.rate = buffer.sampleRate;
            let index = Math.round((timestamp - offset) * this.rate);
            // Rounded timestamps would leave one-sample holes between blocks.
            if (this.nextIndex !== null && Math.abs(index - this.nextIndex) < this.rate * 0.003) index = this.nextIndex;
            this.nextIndex = index + buffer.length;
            const left = buffer.getChannelData(0);
            this.blocks.push({ index, left, right: buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left });
            this.end = this.nextIndex / this.rate;
        }
        while (this.blocks.length && (this.blocks[0].index + this.blocks[0].left.length) / this.rate < from - 0.1) this.blocks.shift();
    }

    copy(first, length, left, right) {
        for (const block of this.blocks) {
            const from = Math.max(first, block.index);
            const to = Math.min(first + length, block.index + block.left.length);
            if (from >= to) continue;
            left.set(block.left.subarray(from - block.index, to - block.index), from - first);
            right.set(block.right.subarray(from - block.index, to - block.index), from - first);
        }
    }

    close() {
        this.iterator?.return?.();
        this.iterator = null;
        this.blocks = [];
    }
}

const smooth = (value, low, high) => { const p = clamp((value - low) / (high - low), 0, 1); return p * p * (3 - 2 * p); };

function middleLoudness(entry) {
    if (entry.middle === undefined) {
        const sorted = Uint8Array.from(entry.loudness || []).sort();
        entry.middle = (sorted[Math.floor(sorted.length / 2)] || 0) / 255;
    }
    return entry.middle;
}

// How far the music steps back, 0 to 1, at ENVELOPE_RATE steps per second.
// Sound counts as loud compared with the rest of its own recording, so steady
// background noise does not hold the music down.
export function duckCurve(project, media) {
    const steps = Math.ceil(projectDuration(project) * ENVELOPE_RATE) + 2;
    const wanted = new Float32Array(steps);
    for (const { clip, start } of layoutClips(project)) {
        const entry = media.get(clip.assetId);
        const gain = clip.muted ? 0 : clip.volume * project.sound.game;
        if (!entry?.loudness || !gain || clip.kind !== 'video') continue;
        const middle = middleLoudness(entry);
        const low = Math.max(0.015, middle * 0.7);
        const high = Math.max(0.06, middle * 1.5);
        const from = Math.max(0, Math.round((start - LOOK_AHEAD) * ENVELOPE_RATE));
        const to = Math.min(steps, Math.round((start + clip.dur) * ENVELOPE_RATE));
        for (let step = from; step < to; step += 1) {
            const since = Math.max(0, step / ENVELOPE_RATE + LOOK_AHEAD - start);
            if (since > clip.dur) continue;
            const loud = (entry.loudness[Math.floor((clip.in + since * clip.speed) * ENVELOPE_RATE)] || 0) / 255;
            wanted[step] = Math.max(wanted[step], smooth(loud, low, high) * Math.min(1, gain * 1.5));
        }
    }
    const up = 1 - Math.exp(-1 / (ATTACK * ENVELOPE_RATE));
    const down = 1 - Math.exp(-1 / (RELEASE * ENVELOPE_RATE));
    let level = 0;
    return wanted.map((target) => { level += (target - level) * (target > level ? up : down); return level; });
}

function listVoices(project, media) {
    const voices = [];
    const layout = layoutClips(project);
    const total = projectDuration(project);
    layout.forEach(({ clip, start, end }, index) => {
        const entry = media.get(clip.assetId);
        if (!entry?.audio || clip.kind !== 'video' || clip.muted) return;
        const { transition } = clip;
        const next = layout[index + 1]?.clip;
        const overlaps = (value) => value && (value.transition.type === 'fade' || value.transition.type === 'wipe');
        const fadeIn = index && overlaps(clip) ? Math.min(transition.dur, clip.dur) : EDGE_FADE;
        const tail = overlaps(next) ? Math.min(next.transition.dur, next.dur) : 0;
        voices.push({ id: clip.id, entry, start, end: end + tail, from: clip.in, speed: clip.speed, gain: clip.volume * project.sound.game, fadeIn, fadeOut: tail || EDGE_FADE });
    });
    for (const item of project.music) {
        const entry = media.get(item.assetId);
        if (!entry?.audio || item.start >= total) continue;
        const end = Math.min(item.start + item.dur, total);
        voices.push({ id: item.id, entry, start: item.start, end, from: item.in, speed: 1, gain: item.volume * project.sound.music, fadeIn: Math.max(EDGE_FADE, item.fadeIn), fadeOut: Math.max(EDGE_FADE, Math.min(item.fadeOut, end - item.start)), music: true });
    }
    return voices;
}

const limit = (x) => {
    const size = Math.abs(x);
    return size <= SOFT_LIMIT ? x : Math.sign(x) * (SOFT_LIMIT + (1 - SOFT_LIMIT) * Math.tanh((size - SOFT_LIMIT) / (1 - SOFT_LIMIT)));
};

export class Mixer {
    constructor(project, media) {
        this.voices = listVoices(project, media);
        this.duck = project.sound.duck ? duckCurve(project, media) : null;
        this.duckAmount = project.sound.duckAmount;
        this.readers = new Map();
    }

    async mix(startSample, length) {
        const left = new Float32Array(length);
        const right = new Float32Array(length);
        const from = startSample / SAMPLE_RATE;
        const to = from + length / SAMPLE_RATE;
        for (const voice of this.voices) {
            if (voice.end <= from || voice.start >= to) {
                if (voice.end <= from) { this.readers.get(voice.id)?.close(); this.readers.delete(voice.id); }
                continue;
            }
            await this.add(voice, startSample, length, left, right);
        }
        for (let i = 0; i < length; i += 1) { left[i] = limit(left[i]); right[i] = limit(right[i]); }
        return { left, right };
    }

    async add(voice, startSample, length, left, right) {
        let reader = this.readers.get(voice.id);
        if (!reader) { reader = new SoundReader(voice.entry); this.readers.set(voice.id, reader); }
        const first = Math.max(0, Math.ceil(voice.start * SAMPLE_RATE) - startSample);
        const last = Math.min(length, Math.ceil(voice.end * SAMPLE_RATE) - startSample);
        if (last <= first) return;
        const sourceAt = (i) => voice.from + ((startSample + i) / SAMPLE_RATE - voice.start) * voice.speed;
        await reader.load(Math.max(0, sourceAt(first) - 0.01), sourceAt(last) + 0.02);
        if (!reader.rate) return;
        const { rate } = reader;
        const step = (rate / SAMPLE_RATE) * voice.speed;
        const base = Math.floor(sourceAt(first) * rate) - 2;
        const count = Math.ceil((last - first) * step) + 8 + Math.ceil(step);
        const inLeft = new Float32Array(count);
        const inRight = new Float32Array(count);
        reader.copy(base, count, inLeft, inRight);
        const origin = sourceAt(first) * rate - base;
        const wide = Math.max(1, Math.round(step)); // fast clips: average instead of skipping samples
        for (let i = first; i < last; i += 1) {
            const at = origin + (i - first) * step;
            const time = (startSample + i) / SAMPLE_RATE;
            let gain = voice.gain * Math.min(1, (time - voice.start) / voice.fadeIn, (voice.end - time) / voice.fadeOut);
            if (voice.music && this.duck) {
                const spot = time * ENVELOPE_RATE;
                const low = Math.floor(spot);
                const now = this.duck[low] || 0;
                gain *= 1 - this.duckAmount * (now + ((this.duck[low + 1] ?? now) - now) * (spot - low));
            }
            if (wide > 1) {
                const index = Math.floor(at);
                let l = 0;
                let r = 0;
                for (let k = 0; k < wide; k += 1) { l += inLeft[index + k] || 0; r += inRight[index + k] || 0; }
                left[i] += (l / wide) * gain;
                right[i] += (r / wide) * gain;
            } else {
                left[i] += cubic(inLeft, at) * gain;
                right[i] += cubic(inRight, at) * gain;
            }
        }
    }

    close() {
        for (const reader of this.readers.values()) reader.close();
        this.readers.clear();
    }
}

function cubic(data, at) {
    const i = Math.floor(at);
    const p = at - i;
    const b = data[i] || 0;
    if (p < 1e-6) return b;
    const a = data[i - 1] || 0;
    const c = data[i + 1] || 0;
    const d = data[i + 2] || 0;
    return b + 0.5 * p * (c - a + p * (2 * a - 5 * b + 4 * c - d + p * (3 * (b - c) + d - a)));
}
