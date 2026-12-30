// Opens the user's files and answers questions about them: size, length,
// pictures for the timeline, loudness and beats. Files are read in pieces, so
// an hour-long recording costs no more memory than a short one.
import { ALL_FORMATS, AudioBufferSink, BlobSource, CanvasSink, Input } from '../../../../shared/libs/mediabunny/mediabunny.min.mjs';
import { ENVELOPE_RATE } from './constants.js';
import { loadAnalysis, saveAnalysis } from './storage.js';

const THUMB_HEIGHT = 90;
const MAX_THUMBS = 600;
const THUMB_BATCH = 12;
const POSTER_WIDTH = 240;
const MAX_IMAGE_SIDE = 4096;
const BEAT_RATE = 11025;
const MAX_BEAT_SECONDS = 20 * 60;
const AUDIO_NAME = /\.(mp3|wav|ogg|oga|opus|m4a|aac|flac)$/i;
const IMAGE_NAME = /\.(png|jpe?g|webp|gif|avif|bmp|svg)$/i;

// `hint` says what to do about it; the same hint is shown once for several files.
export class MediaError extends Error {
    constructor(message, hint = '') { super(message); this.hint = hint; }
}

async function decodeImage(file) {
    let source;
    try {
        source = await createImageBitmap(file);
    } catch {
        // SVG files need an <img>, where their scripts never run.
        const url = URL.createObjectURL(file);
        try {
            source = new Image();
            source.src = url;
            await source.decode();
        } catch {
            throw new MediaError(`${file.name} is not an image this browser can open.`);
        } finally {
            URL.revokeObjectURL(url);
        }
    }
    const width = source.naturalWidth || source.width || 1024;
    const height = source.naturalHeight || source.height || 1024;
    const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
    source.close?.();
    return canvas;
}

function posterFrom(source, width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = POSTER_WIDTH;
    canvas.height = Math.max(1, Math.round((POSTER_WIDTH * height) / width));
    canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/webp', 0.75);
}

// Logos usually are images with a see-through background.
function hasClearCorners(image) {
    const size = 24;
    const canvas = new OffscreenCanvas(size, size);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);
    const last = size - 1;
    return [[0, 0], [last, 0], [0, last], [last, last]].filter(([x, y]) => data[(y * size + x) * 4 + 3] < 40).length >= 3;
}

export class MediaLibrary {
    constructor() {
        this.entries = new Map();
        this.thumbs = new Map();
        this.round = 0;
    }

    get(id) { return this.entries.get(id) || null; }

    // Opens a file for an asset. Returns the facts to keep in the project.
    async open(id, file) {
        const type = file.type || '';
        if (type.startsWith('image/') || (!type && IMAGE_NAME.test(file.name))) {
            const image = await decodeImage(file);
            this.entries.set(id, { file, image });
            return { kind: 'image', width: image.width, height: image.height, duration: 0, hasAudio: false, transparent: hasClearCorners(image), poster: posterFrom(image, image.width, image.height) };
        }
        const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
        let video;
        let audio;
        try {
            video = await input.getPrimaryVideoTrack();
            audio = await input.getPrimaryAudioTrack();
        } catch {
            input.dispose();
            throw new MediaError(`${file.name} can't be opened.`, 'Use MP4, MOV, MKV or WebM videos, MP3, WAV, OGG, M4A or FLAC sound, or images.');
        }
        const listensOnly = type.startsWith('audio/') || AUDIO_NAME.test(file.name);
        if (listensOnly && audio) video = null;
        if (video && !(await video.canDecode())) {
            const codec = await video.getCodec();
            input.dispose();
            throw new MediaError(`This browser can't play the ${codec ? codec.toUpperCase() : 'unknown'} video in ${file.name}.`, 'Record or convert it as H.264 and add it again.');
        }
        const audioWorks = Boolean(audio && await audio.canDecode());
        if (!video && !audioWorks) {
            input.dispose();
            throw new MediaError(`${file.name} has no picture or sound this browser can play.`);
        }
        const tracks = [video, audioWorks ? audio : null].filter(Boolean);
        const offset = Math.max(0, await input.getFirstTimestamp(tracks));
        const duration = (await input.computeDuration([video || audio])) - offset;
        if (!(duration > 0)) {
            input.dispose();
            throw new MediaError(`${file.name} is empty.`);
        }
        const entry = { file, input, video, audio: audioWorks ? audio : null, offset };
        this.entries.set(id, entry);
        const facts = { kind: video ? 'video' : 'audio', duration, hasAudio: audioWorks, silentReason: audio && !audioWorks ? 'codec' : null };
        if (video) {
            facts.width = await video.getDisplayWidth();
            facts.height = await video.getDisplayHeight();
            const sink = new CanvasSink(video, { width: POSTER_WIDTH, height: Math.max(2, Math.round((POSTER_WIDTH * facts.height) / facts.width)), fit: 'fill' });
            const frame = await sink.getCanvas(offset + Math.min(duration * 0.3, 20));
            if (frame) facts.poster = posterFrom(frame.canvas, facts.width, facts.height);
        }
        return facts;
    }

    close(id) {
        const entry = this.entries.get(id);
        entry?.input?.dispose();
        this.entries.delete(id);
        for (const key of [...this.thumbs.keys()]) if (key.startsWith(`${id}@`)) this.thumbs.delete(key);
    }

    closeAll() { for (const id of [...this.entries.keys()]) this.close(id); }

    // The timeline calls this before it paints. Pictures asked for since then are
    // the ones in view; older requests are dropped.
    startThumbRound() { this.round += 1; }

    // A small picture for the timeline, or null while it is being read.
    thumb(id, time, onReady) {
        const key = `${id}@${time.toFixed(2)}`;
        const known = this.thumbs.get(key);
        if (known) {
            this.thumbs.delete(key); // move to the end: it was just used
            this.thumbs.set(key, known);
            return known;
        }
        const entry = this.entries.get(id);
        if (!entry?.video) return null;
        entry.wanted ||= new Map();
        entry.wanted.set(key, { time, round: this.round });
        if (!entry.readsThumbs) this.readThumbs(id, entry, onReady);
        return null;
    }

    // Reads in time order, so frames between two pictures are decoded only once.
    async readThumbs(id, entry, onReady) {
        entry.readsThumbs = true;
        await Promise.resolve(); // lets the paint finish asking
        try {
            while (this.entries.get(id) === entry) {
                const batch = [...entry.wanted].filter(([, wish]) => wish.round >= this.round).sort((a, b) => a[1].time - b[1].time).slice(0, THUMB_BATCH);
                if (!batch.length) break;
                entry.thumbSink ||= new CanvasSink(entry.video, { height: THUMB_HEIGHT });
                let index = 0;
                for await (const picture of entry.thumbSink.canvasesAtTimestamps(batch.map(([, wish]) => entry.offset + wish.time))) {
                    const [key] = batch[index];
                    index += 1;
                    entry.wanted.delete(key);
                    this.thumbs.set(key, picture?.canvas || null);
                    onReady();
                }
                // Gives the timeline time to repaint and say what is in view now.
                await new Promise((resolve) => { setTimeout(resolve, 40); });
            }
        } catch (error) {
            if (this.entries.get(id) === entry) console.warn('Timeline pictures could not be read.', error);
        } finally {
            entry.wanted.clear();
            entry.readsThumbs = false;
        }
        while (this.thumbs.size > MAX_THUMBS) this.thumbs.delete(this.thumbs.keys().next().value);
    }

    // Loudness over time (0 to 255 per step) and, for songs, the beats.
    async analyse(asset, onProgress = () => {}) {
        const entry = this.entries.get(asset.id);
        if (!entry?.audio) return null;
        const saved = await loadAnalysis(asset.id).catch(() => null);
        if (saved?.peaks) {
            Object.assign(entry, saved);
            return saved;
        }
        const wantsBeats = asset.kind === 'audio';
        const steps = Math.ceil(asset.duration * ENVELOPE_RATE) + 1;
        const peaks = new Uint8Array(steps);
        const squares = new Float32Array(steps);
        const counts = new Uint32Array(steps);
        const rate = await entry.audio.getSampleRate();
        const factor = Math.max(1, Math.round(rate / BEAT_RATE));
        const mono = wantsBeats ? new Float32Array(Math.ceil((Math.min(asset.duration, MAX_BEAT_SECONDS) * rate) / factor) + 1) : null;
        let shown = 0;
        for await (const { buffer, timestamp } of new AudioBufferSink(entry.audio).buffers()) {
            const start = timestamp - entry.offset;
            const channels = Math.min(2, buffer.numberOfChannels);
            const left = buffer.getChannelData(0);
            const right = channels > 1 ? buffer.getChannelData(1) : left;
            const base = Math.round(start * buffer.sampleRate);
            for (let i = 0; i < left.length; i += 1) {
                const at = base + i;
                if (at < 0) continue;
                const value = (left[i] + right[i]) / 2;
                const step = Math.floor((at / buffer.sampleRate) * ENVELOPE_RATE);
                if (step >= steps) break;
                const loud = Math.min(255, Math.max(Math.abs(left[i]), Math.abs(right[i])) * 255);
                if (loud > peaks[step]) peaks[step] = loud;
                squares[step] += value * value;
                counts[step] += 1;
                if (mono) {
                    const slot = Math.floor(at / factor);
                    if (slot < mono.length) mono[slot] += value / factor;
                }
            }
            if (start - shown > 5) { shown = start; onProgress(Math.min(1, start / asset.duration)); }
        }
        const loudness = Uint8Array.from(squares, (sum, i) => Math.min(255, Math.sqrt(sum / (counts[i] || 1)) * 255));
        const analysis = { peaks, loudness, beats: mono ? await findBeats(mono, rate / factor, asset.duration) : null };
        Object.assign(entry, analysis);
        await saveAnalysis(asset.id, analysis).catch(() => {});
        return analysis;
    }
}

function findBeats(samples, rate, duration) {
    return new Promise((resolve) => {
        const worker = new Worker(new URL('./beats-worker.js', import.meta.url));
        worker.onmessage = ({ data }) => { worker.terminate(); resolve(data); };
        worker.onerror = () => { worker.terminate(); resolve({ bpm: 120, times: [], first: 0 }); };
        worker.postMessage({ samples, rate, duration }, [samples.buffer]);
    });
}
