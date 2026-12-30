// Finds the beats of a song. Runs in a worker, so the page stays smooth.
// 1. Onset curve: how much louder each frequency band gets from frame to frame.
// 2. Tempo: the distance at which the onset curve best matches itself.
// 3. Beats: the chain of onsets that is both strong and evenly spaced.
const FFT_SIZE = 512;
const HOP = 128;
const BASS_HZ = 160;
const MIN_BPM = 70;
const MAX_BPM = 180;
const TIGHTNESS = 120;
const STEADY_SECONDS = 0.03; // beats this close to an even grid are put on it
// An onset shows most when it is a bit before the middle of the window.
const ONSET_POSITION = 0.62;

function createFft(size) {
    const cos = Float32Array.from({ length: size / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / size));
    const sin = Float32Array.from({ length: size / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / size));
    const bits = Math.log2(size);
    const reversed = Uint16Array.from({ length: size }, (_, i) => {
        let out = 0;
        for (let bit = 0; bit < bits; bit += 1) if (i & (1 << bit)) out |= 1 << (bits - 1 - bit);
        return out;
    });
    return (re, im) => {
        for (let i = 0; i < size; i += 1) {
            const j = reversed[i];
            if (j > i) { const swap = re[i]; re[i] = re[j]; re[j] = swap; }
        }
        im.fill(0);
        for (let length = 2; length <= size; length *= 2) {
            const half = length / 2;
            const step = size / length;
            for (let start = 0; start < size; start += length) {
                for (let k = 0; k < half; k += 1) {
                    const a = start + k;
                    const b = a + half;
                    const wr = cos[k * step];
                    const wi = -sin[k * step];
                    const tr = re[b] * wr - im[b] * wi;
                    const ti = re[b] * wi + im[b] * wr;
                    re[b] = re[a] - tr; im[b] = im[a] - ti;
                    re[a] += tr; im[a] += ti;
                }
            }
        }
    };
}

function onsetCurves(samples, rate) {
    const count = Math.max(0, Math.floor((samples.length - FFT_SIZE) / HOP));
    const onset = new Float32Array(count);
    const bass = new Float32Array(count);
    const fft = createFft(FFT_SIZE);
    const window = Float32Array.from({ length: FFT_SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FFT_SIZE));
    const re = new Float32Array(FFT_SIZE);
    const im = new Float32Array(FFT_SIZE);
    const bins = FFT_SIZE / 2;
    const bassBins = Math.max(2, Math.round((BASS_HZ * FFT_SIZE) / rate));
    let previous = new Float32Array(bins);
    let current = new Float32Array(bins);
    for (let frame = 0; frame < count; frame += 1) {
        const at = frame * HOP;
        for (let i = 0; i < FFT_SIZE; i += 1) re[i] = samples[at + i] * window[i];
        fft(re, im);
        let all = 0;
        let low = 0;
        for (let bin = 1; bin < bins; bin += 1) {
            current[bin] = Math.log1p(20 * Math.hypot(re[bin], im[bin]));
            const rise = current[bin] - previous[bin];
            if (rise <= 0) continue;
            all += rise / Math.sqrt(bin);
            if (bin <= bassBins) low += rise;
        }
        if (frame) { onset[frame] = all; bass[frame] = low; }
        [previous, current] = [current, previous];
    }
    return { onset: flatten(onset, rate / HOP), bass };
}

// Takes the local average away, so quiet and loud parts count the same.
function flatten(curve, fps) {
    const reach = Math.round(fps * 0.5);
    const sums = new Float64Array(curve.length + 1);
    for (let i = 0; i < curve.length; i += 1) sums[i + 1] = sums[i] + curve[i];
    const out = new Float32Array(curve.length);
    let squares = 0;
    for (let i = 0; i < curve.length; i += 1) {
        const from = Math.max(0, i - reach);
        const to = Math.min(curve.length, i + reach + 1);
        out[i] = Math.max(0, curve[i] - (sums[to] - sums[from]) / (to - from));
        squares += out[i] * out[i];
    }
    const scale = 1 / (Math.sqrt(squares / Math.max(1, curve.length)) || 1);
    return out.map((value) => value * scale);
}

function findPeriod(onset, fps) {
    const shortest = Math.floor((60 / MAX_BPM) * fps);
    const longest = Math.ceil((60 / MIN_BPM) * fps);
    const match = (lag) => {
        let sum = 0;
        for (let i = lag; i < onset.length; i += 1) sum += onset[i] * onset[i - lag];
        return sum / Math.max(1, onset.length - lag);
    };
    const curve = new Float32Array(longest * 4 + 2);
    for (let lag = shortest - 1; lag < curve.length; lag += 1) curve[lag] = match(lag);
    let best = shortest;
    let bestScore = -1;
    for (let lag = shortest; lag <= longest; lag += 1) {
        const around = (at) => Math.max(curve[at - 1] || 0, curve[at], curve[at + 1] || 0);
        const taste = Math.exp(-0.5 * (Math.log2((60 * fps) / lag / 125) / 0.8) ** 2); // most songs sit near 125 BPM
        const score = (curve[lag] + 0.5 * around(lag * 2) + 0.25 * around(lag * 4)) * taste;
        if (score > bestScore) { bestScore = score; best = lag; }
    }
    return best;
}

function trackBeats(onset, period) {
    const total = new Float32Array(onset.length);
    const from = new Int32Array(onset.length).fill(-1);
    for (let i = 0; i < onset.length; i += 1) {
        let best = 0;
        for (let j = Math.max(0, i - Math.round(period * 2)); j <= i - Math.round(period / 2); j += 1) {
            const score = total[j] - TIGHTNESS * Math.log((i - j) / period) ** 2;
            if (score > best) { best = score; from[i] = j; }
        }
        total[i] = onset[i] + best;
    }
    let end = Math.max(0, onset.length - 1);
    for (let i = Math.max(0, onset.length - Math.round(period * 1.5)); i < onset.length; i += 1) if (total[i] > total[end]) end = i;
    const beats = [];
    for (let i = end; i >= 0; i = from[i]) beats.push(i);
    return beats.reverse();
}

// Electronic music is perfectly even: a straight line through the beats is
// more exact than the single onsets. Live music keeps its own beats.
function straighten(times, duration) {
    const n = times.length;
    if (n < 8) return { times, step: n > 1 ? (times[n - 1] - times[0]) / (n - 1) : 0.5 };
    const middle = (n - 1) / 2;
    const mean = times.reduce((sum, time) => sum + time, 0) / n;
    let up = 0;
    let down = 0;
    times.forEach((time, i) => { up += (i - middle) * (time - mean); down += (i - middle) ** 2; });
    const step = up / down;
    const offs = times.map((time, i) => Math.abs(time - (mean + (i - middle) * step))).sort((a, b) => a - b);
    if (offs[Math.floor(n * 0.8)] > STEADY_SECONDS) return { times, step };
    let first = mean - middle * step;
    first -= Math.floor(first / step) * step;
    const even = [];
    for (let i = 0; first + i * step < duration; i += 1) even.push(first + i * step);
    return { times: even, step };
}

function findFirstStrong(times, bass, fps, shift) {
    const sums = [0, 0, 0, 0];
    times.forEach((time, i) => {
        const at = Math.round((time - shift) * fps);
        for (let j = at - 2; j <= at + 2; j += 1) sums[i % 4] += bass[j] || 0;
    });
    return sums.indexOf(Math.max(...sums));
}

self.onmessage = ({ data }) => {
    const { samples, rate, duration } = data;
    const fps = rate / HOP;
    const { onset, bass } = onsetCurves(samples, rate);
    if (onset.length < fps * 2) {
        self.postMessage({ bpm: 120, times: [], first: 0 });
        return;
    }
    const shift = (FFT_SIZE * ONSET_POSITION) / rate;
    const found = trackBeats(onset, findPeriod(onset, fps)).map((frame) => frame / fps + shift);
    const { times, step } = straighten(found, duration);
    self.postMessage({ bpm: Math.round((60 / step) * 100) / 100, times: times.map((time) => Math.round(time * 1000) / 1000), first: findFirstStrong(times, bass, fps, shift) });
};
