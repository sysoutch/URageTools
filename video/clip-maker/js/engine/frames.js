// Hands out the source picture for a clip at a given time. Playback and
// export both move forward, so every clip keeps one decoder running and only
// starts over when the time jumps.
import { VideoSampleSink } from '../../../../shared/libs/mediabunny/mediabunny.min.mjs';

const JUMP_SECONDS = 1;
const SAME_FRAME = 0.0005;

class ClipStream {
    constructor(entry) {
        this.entry = entry;
        this.sink = new VideoSampleSink(entry.video);
        this.iterator = null;
        this.current = null;
        this.next = null;
        this.busy = Promise.resolve();
    }

    frameAt(time) {
        const job = this.busy.then(() => this.advance(this.entry.offset + time));
        this.busy = job.catch(() => {});
        return job;
    }

    async advance(time) {
        if (this.closed) return null;
        const isBack = time < (this.current?.timestamp ?? Infinity) - SAME_FRAME;
        const isFar = this.next && time > this.next.timestamp + JUMP_SECONDS;
        if (!this.iterator || isBack || isFar) await this.restart(time);
        while (this.next && this.next.timestamp <= time + SAME_FRAME) {
            this.current?.close();
            this.current = this.next;
            this.next = await this.pull();
        }
        return this.current;
    }

    async restart(time) {
        this.drop();
        this.iterator = this.sink.samples(Math.max(this.entry.offset, time));
        this.current = await this.pull();
        // Past the last frame there is nothing to start from: keep the last picture.
        if (!this.current) this.current = await this.sink.getSample(time);
        this.next = await this.pull();
    }

    async pull() {
        if (!this.iterator) return null;
        const { value, done } = await this.iterator.next();
        return done ? null : value;
    }

    drop() {
        this.current?.close();
        this.next?.close();
        this.current = null;
        this.next = null;
        this.iterator?.return?.();
        this.iterator = null;
    }

    close() {
        this.closed = true;
        this.busy = this.busy.then(() => this.drop());
    }
}

export class FrameServer {
    constructor(media) {
        this.media = media;
        this.streams = new Map();
    }

    // Returns { draw(ctx, x, y, width, height), width, height } or null.
    async get(clip, time) {
        const entry = this.media.get(clip.assetId);
        if (!entry) return null;
        if (entry.image) {
            const { image } = entry;
            return { width: image.width, height: image.height, draw: (ctx, x, y, w, h) => ctx.drawImage(image, x, y, w, h) };
        }
        if (!entry.video) return null;
        let stream = this.streams.get(clip.id);
        if (stream && stream.entry !== entry) { stream.close(); stream = null; }
        if (!stream) {
            stream = new ClipStream(entry);
            this.streams.set(clip.id, stream);
        }
        const sample = await stream.frameAt(time);
        if (!sample) return null;
        return { width: sample.displayWidth, height: sample.displayHeight, draw: (ctx, x, y, w, h) => sample.draw(ctx, x, y, w, h) };
    }

    // Closes decoders of clips that are not needed any more: browsers allow only a few.
    keep(ids) {
        for (const [id, stream] of this.streams) {
            if (ids.has(id)) continue;
            stream.close();
            this.streams.delete(id);
        }
    }

    close() { this.keep(new Set()); }
}
