// Writes the finished video, frame by frame, with the preview's own drawing
// and mixing code.
import {
    AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, Quality, StreamTarget, WebMOutputFormat,
    canEncodeAudio, canEncodeVideo,
} from '../../../../shared/libs/mediabunny/mediabunny.min.mjs';
import { FORMATS, SAMPLE_RATE } from './constants.js';
import { FrameServer } from './frames.js';
import { Mixer } from './mixer.js';
import { projectDuration } from './project.js';
import { createScene, drawFrame, loadLayers } from './renderer.js';
import { openExportFile } from './storage.js';

const AUDIO_BITRATE = 192_000;
const KEY_FRAME_SECONDS = 2;

export const QUALITIES = {
    small: { label: 'Small', rate: 6_000_000 },
    good: { label: 'Good', rate: 10_000_000 },
    best: { label: 'Best', rate: 16_000_000 },
};

const CONTAINERS = {
    mp4: { label: 'MP4', type: 'video/mp4', video: ['avc'], audio: ['aac', 'opus'], create: () => new Mp4OutputFormat({ fastStart: 'reserve' }) },
    webm: { label: 'WebM', type: 'video/webm', video: ['vp9', 'av1', 'vp8'], audio: ['opus', 'vorbis'], create: () => new WebMOutputFormat() },
};

export const videoBitrate = (quality, fps) => QUALITIES[quality].rate * (fps > 30 ? 1.5 : 1);
export const estimateBytes = (project, { quality, fps }) => ((videoBitrate(quality, fps) + AUDIO_BITRATE) / 8) * projectDuration(project);

// Which file types this browser can write at this size, best first.
export async function findContainers(format, { fps, quality }) {
    const { width, height } = FORMATS[format];
    const found = [];
    if (typeof VideoEncoder === 'undefined') return found;
    for (const [id, container] of Object.entries(CONTAINERS)) {
        const options = { width, height, quality: new Quality({ bitrate: videoBitrate(quality, fps) }) };
        let video = null;
        for (const codec of container.video) if (!video && await canEncodeVideo(codec, options)) video = codec;
        let audio = null;
        for (const codec of container.audio) if (!audio && await canEncodeAudio(codec, { numberOfChannels: 2, sampleRate: SAMPLE_RATE, quality: new Quality({ bitrate: AUDIO_BITRATE }) })) audio = codec;
        if (video) found.push({ id, label: container.label, video, audio });
    }
    return found;
}

export class ExportCanceled extends Error {}

export async function exportVideo(project, media, { container, fps, quality, name, signal, onProgress = () => {} }) {
    const { width, height } = FORMATS[project.format];
    const kind = CONTAINERS[container.id];
    const scene = createScene(project);
    scene.images = (id) => media.get(id)?.image || null;
    const total = Math.max(1, Math.round(scene.duration * fps));
    const samples = Math.round((total / fps) * SAMPLE_RATE);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    const file = await openExportFile(name);
    const target = file ? new StreamTarget(file.writable, { chunked: true }) : new BufferTarget();
    const output = new Output({ format: kind.create(), target });
    const picture = new CanvasSource(canvas, { codec: container.video, quality: new Quality({ bitrate: videoBitrate(quality, fps) }), keyFrameInterval: KEY_FRAME_SECONDS });
    output.addVideoTrack(picture, { frameRate: fps, maximumPacketCount: total + 8 });
    let sound = null;
    if (container.audio) {
        sound = new AudioBufferSource({ codec: container.audio, quality: new Quality({ bitrate: AUDIO_BITRATE }) });
        output.addAudioTrack(sound, { maximumPacketCount: Math.ceil(samples / 480) + 32 });
    }
    const frames = new FrameServer(media);
    const mixer = new Mixer(project, media);
    const started = performance.now();
    try {
        await output.start();
        for (let index = 0; index < total; index += 1) {
            if (signal?.aborted) throw new ExportCanceled();
            if (sound && index % fps === 0) {
                const from = (index / fps) * SAMPLE_RATE;
                const length = Math.min(SAMPLE_RATE, samples - from);
                const { left, right } = await mixer.mix(from, length);
                const buffer = new AudioBuffer({ length, numberOfChannels: 2, sampleRate: SAMPLE_RATE });
                buffer.copyToChannel(left, 0);
                buffer.copyToChannel(right, 1);
                await sound.add(buffer);
            }
            const time = index / fps;
            const loaded = await loadLayers(scene, time, frames);
            frames.keep(loaded.used);
            drawFrame(ctx, scene, time, loaded, 1);
            await picture.add(time, 1 / fps);
            if (index % 5 === 0) {
                const done = (index + 1) / total;
                const spent = (performance.now() - started) / 1000;
                onProgress({ done, secondsLeft: spent > 1 ? (spent / done) * (1 - done) : null, canvas });
                await new Promise((resolve) => { setTimeout(resolve, 0); }); // lets Cancel and the page react
            }
        }
        onProgress({ done: 1, secondsLeft: 0, canvas });
        await output.finalize();
    } catch (error) {
        if (output.state !== 'finalized') await output.cancel().catch(() => {});
        throw signal?.aborted ? new ExportCanceled() : error;
    } finally {
        frames.close();
        mixer.close();
    }
    const blob = file ? await file.read() : new Blob([target.buffer]);
    return new File([blob], name, { type: kind.type });
}
