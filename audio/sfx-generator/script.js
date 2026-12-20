let waveType = 'square';
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
const $ = id => document.getElementById(id);
const canvas = $('canvas');
const canvasCtx = canvas.getContext('2d');
const waveButtons = document.querySelectorAll('#waveSelectors [data-wave]');
const SLIDERS = {
    freq: value => `${Math.round(value)} Hz`,
    slide: value => `${value > 0 ? '+' : ''}${value} Hz`,
    duration: value => `${value.toFixed(2)} s`,
    attack: value => `${value.toFixed(2)} s`,
    decay: value => `${value.toFixed(2)} s`
};

function setStatus(text, tone) {
    $('status').textContent = text;
    if (tone) $('status').dataset.tone = tone; else delete $('status').dataset.tone;
}

/* Shows the values and redraws the sound after any change. */
function refresh() {
    for (const id in SLIDERS) $(id + 'Value').textContent = SLIDERS[id](parseFloat($(id).value));
    void drawSound();
}
for (const id in SLIDERS) $(id).addEventListener('input', refresh);

function setWave(type) {
    waveType = type;
    waveButtons.forEach(button => {
        const selected = button.dataset.wave === type;
        button.classList.toggle('active', selected);
        button.setAttribute('aria-pressed', String(selected));
        if (selected) $('waveValue').textContent = button.title;
    });
    refresh();
}

function applyPreset(type) {
    const f = document.getElementById('freq');
    const d = document.getElementById('duration');
    const s = document.getElementById('slide');
    const a = document.getElementById('attack');
    const dec = document.getElementById('decay');

    if (type === 'jump') { f.value = 150; d.value = 0.6; s.value = 600; waveType = 'square'; a.value = 0.01; dec.value = 0.1; }
    else if (type === 'explosion') { f.value = 100; d.value = 1.0; s.value = -80; waveType = 'sawtooth'; a.value = 0.01; dec.value = 0.2; }
    else if (type === 'blip') { f.value = 800; d.value = 0.1; s.value = -200; waveType = 'sine'; a.value = 0.01; dec.value = 0.05; }
    else if (type === 'laser') { f.value = 1500; d.value = 0.3; s.value = -1400; waveType = 'sawtooth'; a.value = 0.01; dec.value = 0.1; }
    else if (type === 'powerup') { f.value = 400; d.value = 0.4; s.value = 800; waveType = 'triangle'; a.value = 0.02; dec.value = 0.15; }
    else if (type === 'shoot') { f.value = 1200; d.value = 0.2; s.value = -1000; waveType = 'sine'; a.value = 0.01; dec.value = 0.05; }
    else if (type === 'hit') { f.value = 200; d.value = 0.3; s.value = -100; waveType = 'square'; a.value = 0.01; dec.value = 0.1; }
    else if (type === 'bounce') { f.value = 300; d.value = 0.5; s.value = 400; waveType = 'sawtooth'; a.value = 0.01; dec.value = 0.2; }
    
    setWave(waveType);
    playSFX();
}

function getParams() {
    return {
        startFreq: parseFloat(document.getElementById('freq').value),
        duration: parseFloat(document.getElementById('duration').value),
        slide: parseFloat(document.getElementById('slide').value),
        attack: parseFloat(document.getElementById('attack').value),
        decay: parseFloat(document.getElementById('decay').value)
    };
}

function toggleLock(btn) {
    const locked = btn.classList.toggle('locked');
    btn.setAttribute('aria-pressed', String(locked));
    
    btn.firstElementChild.className = `bi bi-${locked ? 'lock-fill' : 'unlock'}`;
}

function randomize() {
    // Only change if NOT locked
    const freq = document.getElementById('freq');
    const duration = document.getElementById('duration');
    const slide = document.getElementById('slide');
    const attack = document.getElementById('attack');
    const decay = document.getElementById('decay');
    
    if (!document.getElementById('lock-freq').classList.contains('locked')) {
        freq.value = Math.random() * 1000 + 50;
    }
    if (!document.getElementById('lock-duration').classList.contains('locked')) {
        duration.value = Math.random() * 1.5 + 0.1;
    }
    if (!document.getElementById('lock-slide').classList.contains('locked')) {
        slide.value = Math.random() * 2000 - 1000;
    }
    if (!document.getElementById('lock-attack').classList.contains('locked')) {
        attack.value = Math.random() * 0.5;
    }
    if (!document.getElementById('lock-decay').classList.contains('locked')) {
        decay.value = Math.random() * 0.5;
    }
    
    // Only change waveform if NOT locked
    if (!document.getElementById('lock-wave').classList.contains('locked')) {
        const randomWave = waveButtons[Math.floor(Math.random() * waveButtons.length)].dataset.wave;
        setWave(randomWave);
    }
    refresh();

    playSFX();
}

function readPresets() {
    try {
        const presets = JSON.parse(localStorage.getItem('sfxPresets') || '[]');
        return Array.isArray(presets) ? presets.filter(preset => preset && preset.params) : [];
    } catch (_) {
        return [];
    }
}

function writePresets(presets) {
    try {
        localStorage.setItem('sfxPresets', JSON.stringify(presets));
    } catch (_) {
        setStatus('The sound could not be saved: the browser storage is full or blocked.', 'error');
    }
    updatePresetDisplay();
}

function savePreset() {
    const { attack, decay, ...params } = getParams();
    const presets = readPresets();
    const name = $('presetName').value.trim() || `Sound ${presets.length + 1}`;
    presets.push({ name, params, wave: waveType, attack, decay, timestamp: new Date().toISOString() });
    $('presetName').value = '';
    $('undoRow').hidden = true;
    writePresets(presets);
}
$('saveForm').addEventListener('submit', event => { event.preventDefault(); savePreset(); });

function loadPresets() {
    updatePresetDisplay();
    $('savedPresetsHeading').focus();
}

function updatePresetDisplay() {
    const presets = readPresets();
    const list = $('presets-container');
    if (!presets.length) {
        const hint = document.createElement('p');
        hint.className = 'tool-hint';
        hint.textContent = 'Nothing saved yet. Saved sounds stay in this browser.';
        list.replaceChildren(hint);
        return;
    }
    list.replaceChildren(...presets.map((preset, index) => {
        const row = document.createElement('div'), load = document.createElement('button'), remove = document.createElement('button');
        row.className = 'preset-item';
        load.type = remove.type = 'button';
        load.className = 'btn-load-preset';
        load.textContent = preset.name;
        load.title = `${preset.name}, saved ${new Date(preset.timestamp).toLocaleDateString()}`;
        load.onclick = () => loadPresetFromObject(index);
        remove.className = 'btn-delete-preset icon ghost';
        remove.title = `Delete ${preset.name}`;
        remove.setAttribute('aria-label', remove.title);
        remove.innerHTML = '<i class="bi bi-trash" aria-hidden="true"></i>';
        remove.onclick = () => deletePreset(index);
        row.append(load, remove);
        return row;
    }));
}

function loadPresetFromObject(index) {
    const preset = readPresets()[index];
    if (!preset) return;
    $('freq').value = preset.params.startFreq;
    $('duration').value = preset.params.duration;
    $('slide').value = preset.params.slide;
    $('attack').value = preset.attack;
    $('decay').value = preset.decay;
    setWave(preset.wave);
    playSFX();
}

let deleted = null;
function deletePreset(index) {
    const presets = readPresets();
    deleted = { index, preset: presets.splice(index, 1)[0] };
    $('undoRow').firstElementChild.textContent = `Deleted ${deleted.preset.name}.`;
    $('undoRow').hidden = false;
    writePresets(presets);
}
$('undoDelete').addEventListener('click', () => {
    const presets = readPresets();
    presets.splice(deleted.index, 0, deleted.preset);
    $('undoRow').hidden = true;
    writePresets(presets);
});

let playing = null, startedAt = 0;

function playSFX() {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    if (playing) { playing.onended = null; playing.stop(); }
    const source = scheduleSfx(audioCtx, audioCtx.destination, getParams(), audioCtx.currentTime);
    playing = source;
    startedAt = audioCtx.currentTime;
    source.onended = () => { if (playing === source) playing = null; };
    requestAnimationFrame(animate);
}
window.addEventListener('keydown', event => {
    if (event.code !== 'Space' || event.target.matches('button, input')) return;
    event.preventDefault();
    playSFX();
});

async function downloadSFX() {
    const blob = await renderSfxBlob();
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = `sfx-${Date.now()}.wav`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus(`Saved ${link.download}.`, 'success');
}

function scheduleSfx(context, destination, p, start) {
    const osc = context.createOscillator();
    const gain = context.createGain();
    const end = start + p.duration + p.attack + p.decay;

    osc.type = waveType;
    osc.frequency.setValueAtTime(p.startFreq, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, p.startFreq + p.slide), start + p.duration);
    if (p.attack > 0) {
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(0.3, start + p.attack);
    } else {
        gain.gain.setValueAtTime(0.3, start);
    }
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    osc.connect(gain);
    gain.connect(destination);
    osc.start(start);
    osc.stop(end);
    return osc;
}

async function renderSfx() {
    const p = getParams();
    const sampleRate = 44100;
    const frameCount = Math.round(sampleRate * (p.duration + p.attack + p.decay));
    const offlineCtx = new OfflineAudioContext(1, frameCount, sampleRate);
    scheduleSfx(offlineCtx, offlineCtx.destination, p, 0);
    return offlineCtx.startRendering();
}

async function renderSfxBlob() {
    const buffer = await renderSfx();
    return bufferToWave(buffer, buffer.length);
}

function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read SFX WAV.'));
        reader.readAsDataURL(blob);
    });
}

async function describeCurrentAsset() {
    const blob = await renderSfxBlob();
    const dataUrl = await blobToDataUrl(blob);
    const params = { ...getParams(), waveType };
    return {
        kind: 'audio',
        title: 'Generated SFX WAV',
        fileName: `sfx-${waveType}-${Math.round(params.startFreq)}hz.wav`,
        mimeType: 'audio/wav',
        dataUrl,
        previewKind: 'audio',
        previewUrl: dataUrl,
        sourceDetail: 'Generated WAV sound effect from SFX Generator.',
        metadata: { sourceTool: 'sfx-generator', params }
    };
}

function bufferToWave(abuffer, len) {
    let numOfChan = abuffer.numberOfChannels,
        length = len * numOfChan * 2 + 44,
        buffer = new ArrayBuffer(length),
        view = new DataView(buffer),
        channels = [], i, sample, offset = 0, pos = 0;

    const setUint16 = d => { view.setUint16(pos, d, true); pos += 2; };
    const setUint32 = d => { view.setUint32(pos, d, true); pos += 4; };

    setUint32(0x46464952); setUint32(length - 8); setUint32(0x45564157);
    setUint32(0x20746d66); setUint32(16); setUint16(1); setUint16(numOfChan);
    setUint32(abuffer.sampleRate); setUint32(abuffer.sampleRate * 2 * numOfChan);
    setUint16(numOfChan * 2); setUint16(16); setUint32(0x61746164); setUint32(length - pos - 4);

    for(i = 0; i < numOfChan; i++) channels.push(abuffer.getChannelData(i));
    while(pos < length) {
        for(i = 0; i < numOfChan; i++) {
            sample = Math.max(-1, Math.min(1, channels[i][offset]));
            view.setInt16(pos, (sample < 0 ? sample * 0x8000 : sample * 0x7FFF), true);
            pos += 2;
        }
        offset++;
    }
    return new Blob([buffer], {type: "audio/wav"});
}

/* ---------- Picture of the sound ---------- */
let shown = null, request = 0, colors = {};

async function drawSound() {
    const id = ++request, buffer = await renderSfx();
    if (id !== request) return; // a newer change is on its way
    shown = { buffer, params: getParams() };
    draw();
}

function animate() {
    draw();
    if (playing) requestAnimationFrame(animate);
}

function draw() {
    const ratio = window.devicePixelRatio || 1, width = canvas.clientWidth, height = canvas.clientHeight;
    if (!shown || !width || !height) return;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    canvasCtx.scale(ratio, ratio);
    const { buffer, params } = shown, data = buffer.getChannelData(0), total = buffer.duration;
    const top = 44, bottom = height - 34, middle = (top + bottom) / 2, amp = (bottom - top) / 2 / .3;
    const progress = playing ? (audioCtx.currentTime - startedAt) / total : 0;

    canvasCtx.font = `12.5px ${getComputedStyle(document.body).fontFamily}`;
    const step = [.05, .1, .2, .5, 1].find(value => value / total * width > 64) || 1;
    for (let t = 0; t <= total; t += step) {
        const x = Math.round(t / total * width);
        canvasCtx.fillStyle = colors.line;
        canvasCtx.fillRect(x, top, 1, bottom - top);
        canvasCtx.fillStyle = colors.muted;
        if (x < width - 40) canvasCtx.fillText(`${+t.toFixed(2)} s`, x + (x ? 0 : 8), height - 12);
    }

    for (let x = 0; x < width; x++) {
        let peak = 0;
        const from = Math.floor(x / width * data.length), to = Math.min(data.length, Math.ceil((x + 1) / width * data.length));
        for (let i = from; i < to; i++) peak = Math.max(peak, Math.abs(data[i]));
        const size = Math.max(1, peak * amp);
        canvasCtx.globalAlpha = x / width < progress ? 1 : .5;
        canvasCtx.fillStyle = colors.accent;
        canvasCtx.fillRect(x, middle - size, 1, size * 2);
    }
    canvasCtx.globalAlpha = 1;

    const low = params.startFreq, high = Math.max(1, params.startFreq + params.slide);
    const pitchY = hz => bottom - Math.log2(Math.max(1, hz / 20)) / Math.log2(150) * (bottom - top);
    const pitchAt = t => low * (high / low) ** Math.min(1, t / params.duration);
    canvasCtx.strokeStyle = colors.text;
    canvasCtx.lineWidth = 2.5;
    canvasCtx.beginPath();
    for (let x = 0; x <= width; x += 4) canvasCtx.lineTo(x, pitchY(pitchAt(x / width * total)));
    canvasCtx.stroke();
    canvasCtx.fillStyle = colors.text;
    const label = (hz, align, x) => {
        canvasCtx.textAlign = align;
        canvasCtx.fillText(`${Math.round(hz)} Hz`, x, pitchY(hz) < top + 22 ? pitchY(hz) + 20 : pitchY(hz) - 10);
    };
    label(low, 'left', 8);
    label(high, 'right', width - 8);
    canvasCtx.textAlign = 'left';
    if (playing) canvasCtx.fillRect(Math.min(1, progress) * width - 1, top, 2, bottom - top);
}

function readColors() {
    const probe = document.createElement('i');
    document.body.append(probe);
    for (const [name, value] of [['accent', '--ui-tick'], ['text', '--ui-text'], ['muted', '--ui-muted'], ['line', '--ui-line']]) {
        probe.style.color = `var(${value})`;
        colors[name] = getComputedStyle(probe).color;
    }
    probe.remove();
    draw();
}
new MutationObserver(readColors).observe(document.documentElement, { attributes: true, attributeFilter: ['data-dashboard-theme', 'style'] });
new ResizeObserver(draw).observe(canvas);
readColors();
updatePresetDisplay();
refresh();

window.__urageToolDescribeCurrentAsset = describeCurrentAsset;
window.__urageToolDescribeCurrentAssets = async () => [await describeCurrentAsset()];
