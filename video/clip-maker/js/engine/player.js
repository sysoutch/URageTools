// Plays the project in the preview. The sound card's clock sets the time and
// the picture follows it, so both stay together even when frames are dropped.
import { SAMPLE_RATE, clamp } from './constants.js';
import { FrameServer } from './frames.js';
import { Mixer } from './mixer.js';
import { createScene, drawFrame, loadLayers } from './renderer.js';

const PIECE = 0.25; // seconds of sound per piece
const AHEAD = 0.75; // seconds of sound kept ready
const START_DELAY = 0.08;
const PREPARE_AHEAD = 0.8;

export class Player extends EventTarget {
    constructor(canvas, media, getProject) {
        super();
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d', { alpha: false });
        this.media = media;
        this.getProject = getProject;
        this.frames = new FrameServer(media);
        this.time = 0;
        this.playing = false;
        this.run = 0;
        this.boxes = [];
        this.refreshScene();
    }

    refreshScene() {
        this.scene = createScene(this.getProject());
        this.scene.images = (id) => this.media.get(id)?.image || null;
    }

    // Call after every change of the project.
    projectChanged() {
        this.refreshScene();
        this.time = clamp(this.time, 0, this.scene.duration);
        if (this.playing) {
            clearTimeout(this.restartTimer);
            this.restartTimer = setTimeout(() => { if (this.playing) this.startSound(); }, 120);
        } else {
            this.draw();
        }
    }

    resize(width, height) {
        if (this.canvas.width === width && this.canvas.height === height) return;
        this.canvas.width = width;
        this.canvas.height = height;
        this.draw();
    }

    seek(time) {
        this.time = clamp(time, 0, this.scene.duration);
        if (this.playing) this.startSound();
        else this.draw();
        this.dispatchEvent(new Event('time'));
    }

    play() {
        if (this.playing || !this.scene.duration) return;
        if (this.time >= this.scene.duration - 0.02) this.time = 0;
        this.playing = true;
        this.dispatchEvent(new Event('state'));
        // Not awaited: it keeps feeding the sound card until the video ends.
        this.startSound();
        this.tick();
    }

    pause() {
        if (!this.playing) return;
        this.playing = false;
        this.stopSound();
        this.dispatchEvent(new Event('state'));
        this.draw();
    }

    stopSound() {
        this.run += 1;
        this.gain?.disconnect();
        this.mixer?.close();
        this.mixer = null;
        this.zero = null;
    }

    async startSound() {
        this.stopSound();
        const { run } = this;
        try {
            await this.feedSound(run);
        } catch (error) {
            if (run !== this.run) return;
            console.error('The sound could not be played.', error);
            this.pause();
        }
    }

    async feedSound(run) {
        this.audio ||= new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: 'interactive' });
        await this.audio.resume();
        if (run !== this.run) return;
        const mixer = new Mixer(this.getProject(), this.media);
        this.mixer = mixer;
        this.gain = this.audio.createGain();
        this.gain.connect(this.audio.destination);
        const total = Math.round(this.scene.duration * SAMPLE_RATE);
        const piece = Math.round(PIECE * SAMPLE_RATE);
        const first = Math.round(this.time * SAMPLE_RATE);
        let position = first;
        while (run === this.run && position < total) {
            const length = Math.min(piece, total - position);
            const { left, right } = await mixer.mix(position, length);
            if (run !== this.run) return;
            // The clock starts once the first sound is ready.
            this.zero ??= this.audio.currentTime + START_DELAY - first / SAMPLE_RATE;
            const buffer = this.audio.createBuffer(2, length, SAMPLE_RATE);
            buffer.copyToChannel(left, 0);
            buffer.copyToChannel(right, 1);
            const node = this.audio.createBufferSource();
            node.buffer = buffer;
            node.connect(this.gain);
            const at = this.zero + position / SAMPLE_RATE;
            const late = this.audio.currentTime - at;
            if (late <= 0) node.start(at);
            else if (late < length / SAMPLE_RATE) node.start(0, late);
            position += length;
            const wait = at + length / SAMPLE_RATE - AHEAD - this.audio.currentTime;
            if (wait > 0) await new Promise((resolve) => { setTimeout(resolve, wait * 1000); });
        }
    }

    tick() {
        if (!this.playing) return;
        if (this.zero !== null) {
            this.time = Math.max(this.time, this.audio.currentTime - (this.audio.outputLatency || 0) - this.zero);
            if (this.time >= this.scene.duration) {
                this.time = this.scene.duration;
                this.pause();
                this.dispatchEvent(new Event('time'));
                return;
            }
            this.draw();
            this.dispatchEvent(new Event('time'));
        }
        requestAnimationFrame(() => this.tick());
    }

    // Draws the current moment. While one drawing is running, only the newest request is kept.
    async draw() {
        if (this.drawing) { this.again = true; return; }
        this.drawing = true;
        try {
            do {
                this.again = false;
                const { scene, time } = this;
                const loaded = await loadLayers(scene, time, this.frames);
                const next = this.playing ? scene.layout.find((entry) => entry.start > time && entry.start < time + PREPARE_AHEAD) : null;
                if (next) loaded.used.add(next.clip.id);
                this.frames.keep(loaded.used);
                if (this.scene !== scene) { this.again = true; continue; }
                this.boxes = drawFrame(this.ctx, scene, time, loaded, this.canvas.width / scene.frame.width);
                this.dispatchEvent(new Event('drawn'));
                // Opens the next clip early, so the cut to it does not stutter.
                if (next && next.clip.kind === 'video') this.frames.get(next.clip, next.clip.in).catch(() => {});
            } while (this.again);
        } catch (error) {
            console.error('Preview drawing failed.', error);
        } finally {
            this.drawing = false;
        }
    }
}
