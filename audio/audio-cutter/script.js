const $ = id => document.getElementById(id);
const fileInput = $('fileInput'), fileInfo = $('fileInfo'), durationInfo = $('durationInfo');
const waveWrap = $('waveWrap'), canvas = $('waveCanvas'), ctx = canvas.getContext('2d');
const selectionEl = $('selection'), leftHandle = $('leftHandle'), rightHandle = $('rightHandle'), playhead = $('playhead');
const startInput = $('startInput'), endInput = $('endInput'), lengthInput = $('lengthInput');
const playFullBtn = $('playFullBtn'), playCutBtn = $('playCutBtn'), stopBtn = $('stopBtn'), exportBtn = $('exportBtn');
const downloadLink = $('downloadLink'), audioPreview = $('audioPreview'), result = $('result');

const RULER = 28, MIN_CUT = 0.001;
let audioContext, audioBuffer = null, sourceNode = null, animationId = 0;
let startedAt = 0, playOffset = 0, currentBlobUrl = '', fileName = '';
let startTime = 0, endTime = 0, peaks = null;

function setStatus(text, tone) {
  fileInfo.textContent = fileInfo.title = text;
  if (tone) fileInfo.dataset.tone = tone; else delete fileInfo.dataset.tone;
}

function ensureAudioContext() {
  audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
  if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
  return audioContext;
}

function formatTime(seconds, digits = 3) {
  const total = Math.round((seconds || 0) * 10 ** digits) / 10 ** digits;
  const minutes = Math.floor(total / 60), rest = (total - minutes * 60).toFixed(digits);
  return `${minutes}:${rest.padStart(digits ? digits + 3 : 2, '0')}`;
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// --- Waveform ---
function measurePeaks(width) {
  const lanes = Math.min(2, audioBuffer.numberOfChannels), step = audioBuffer.length / width;
  return Array.from({ length: lanes }, (_, channel) => {
    const data = audioBuffer.getChannelData(channel), lane = new Float32Array(width * 2);
    for (let x = 0; x < width; x++) {
      const from = Math.floor(x * step), to = Math.min(data.length, Math.max(from + 1, Math.floor((x + 1) * step)));
      let min = 1, max = -1;
      for (let i = from; i < to; i++) { if (data[i] < min) min = data[i]; if (data[i] > max) max = data[i]; }
      lane[x * 2] = min; lane[x * 2 + 1] = max;
    }
    return lane;
  });
}

function color(name) {
  const probe = document.createElement('i');
  probe.style.color = `var(${name})`;
  document.body.append(probe);
  const value = getComputedStyle(probe).color;
  probe.remove();
  return value;
}
let colors;
function readColors() { colors = { wave: color('--ui-accent-text'), rest: color('--ui-line-strong'), text: color('--ui-muted'), line: color('--ui-line') }; }

function drawWaveform() {
  const dpr = window.devicePixelRatio || 1, width = waveWrap.clientWidth, height = waveWrap.clientHeight;
  const pixelWidth = Math.max(1, Math.round(width * dpr));
  if (canvas.width !== pixelWidth) { canvas.width = pixelWidth; peaks = null; }
  canvas.height = Math.max(1, Math.round(height * dpr));
  if (!audioBuffer) return;
  peaks ||= measurePeaks(pixelWidth);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  drawRuler(width, height);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const top = RULER * dpr, lane = (canvas.height - top) / peaks.length;
  const from = startTime / audioBuffer.duration * pixelWidth, to = endTime / audioBuffer.duration * pixelWidth;
  peaks.forEach((values, index) => {
    const middle = top + lane * (index + .5), amp = lane * .46;
    for (const inside of [false, true]) {
      ctx.fillStyle = inside ? colors.wave : colors.rest;
      for (let x = 0; x < pixelWidth; x++) {
        if ((x >= from && x < to) !== inside) continue;
        const y = middle - values[x * 2 + 1] * amp;
        ctx.fillRect(x, y, 1, Math.max(1, (values[x * 2 + 1] - values[x * 2]) * amp));
      }
    }
  });
}

function drawRuler(width, height) {
  const duration = audioBuffer.duration, rough = duration / Math.max(2, width / 90);
  const step = [.001, .002, .005, .01, .02, .05, .1, .2, .5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600].find(s => s >= rough) || 7200;
  const digits = step >= 1 ? 0 : step >= .1 ? 1 : step >= .01 ? 2 : 3;
  ctx.font = `12px ${getComputedStyle(document.body).fontFamily}`;
  ctx.textBaseline = 'middle';
  for (let i = 0; i * step <= duration; i++) {
    const x = Math.round(i * step / duration * width) + .5, label = formatTime(i * step, digits);
    ctx.fillStyle = colors.line;
    ctx.fillRect(x - .5, 20, 1, height - 20);
    ctx.fillStyle = colors.text;
    const half = ctx.measureText(label).width / 2;
    if (x + half > width && i) continue;
    ctx.textAlign = i ? 'center' : 'left';
    ctx.fillText(label, x, 11);
  }
}

const timeToX = time => time / audioBuffer.duration * waveWrap.clientWidth;
const eventTime = e => clamp((e.clientX - waveWrap.getBoundingClientRect().left) / waveWrap.clientWidth, 0, 1) * audioBuffer.duration;

function updateSelectionUi() {
  const ready = !!audioBuffer;
  for (const el of [selectionEl, leftHandle, rightHandle, durationInfo]) el.hidden = !ready;
  if (!ready) return;
  const left = timeToX(startTime), right = timeToX(endTime);
  selectionEl.style.left = leftHandle.style.left = `${left}px`;
  selectionEl.style.width = `${right - left}px`;
  rightHandle.style.left = `${right}px`;
  startInput.value = startTime.toFixed(3);
  endInput.value = endTime.toFixed(3);
  lengthInput.value = (endTime - startTime).toFixed(3);
  for (const [handle, value] of [[leftHandle, startTime], [rightHandle, endTime]]) {
    handle.setAttribute('aria-valuemin', 0);
    handle.setAttribute('aria-valuemax', audioBuffer.duration.toFixed(3));
    handle.setAttribute('aria-valuenow', value.toFixed(3));
    handle.setAttribute('aria-valuetext', formatTime(value));
  }
  durationInfo.textContent = formatTime(audioBuffer.duration);
  durationInfo.title = 'Length of the file';
  drawWaveform();
}

function setRange(start, end) {
  const duration = audioBuffer.duration, gap = Math.min(MIN_CUT, duration);
  startTime = clamp(start, 0, duration - gap);
  endTime = clamp(end, startTime + gap, duration);
  updateSelectionUi();
}

// --- File ---
async function openFile(file) {
  if (!file) return;
  stopPlayback();
  setStatus(`Opening ${file.name}…`);
  try {
    const decoded = await ensureAudioContext().decodeAudioData(await file.arrayBuffer());
    audioBuffer = decoded;
  } catch (error) {
    setStatus(`${file.name} could not be opened. Try an MP3, WAV, OGG or M4A file.`, 'error');
    return;
  }
  fileName = file.name.replace(/\.[^.]+$/, '') || 'audio';
  peaks = null;
  result.hidden = true;
  audioPreview.removeAttribute('src');
  $('emptyState').hidden = true;
  waveWrap.classList.add('ready');
  for (const el of [startInput, endInput, lengthInput]) { el.disabled = false; el.max = audioBuffer.duration.toFixed(3); }
  for (const el of [playFullBtn, playCutBtn, exportBtn]) el.disabled = false;
  const channels = { 1: 'mono', 2: 'stereo' }[audioBuffer.numberOfChannels] || `${audioBuffer.numberOfChannels} channels`;
  setStatus(`${file.name}, ${(file.size / 1048576).toFixed(2)} MB, ${channels}`);
  setRange(0, audioBuffer.duration);
}
fileInput.addEventListener('change', event => { openFile(event.target.files[0]); if (event.isTrusted) event.target.value = ''; });
window.addEventListener('dragover', e => { e.preventDefault(); waveWrap.classList.add('dragging'); });
window.addEventListener('dragleave', e => { if (!e.relatedTarget) waveWrap.classList.remove('dragging'); });
window.addEventListener('drop', e => { e.preventDefault(); waveWrap.classList.remove('dragging'); openFile(e.dataTransfer.files[0]); });

// --- Playing ---
function stopPlayback() {
  if (sourceNode) {
    sourceNode.onended = null;
    try { sourceNode.stop(); } catch (_) {}
    sourceNode.disconnect();
    sourceNode = null;
  }
  cancelAnimationFrame(animationId);
  playhead.hidden = true;
  stopBtn.disabled = true;
}

function playRegion(start, duration) {
  if (!audioBuffer) return;
  stopPlayback();
  audioPreview.pause();
  const context = ensureAudioContext();
  sourceNode = context.createBufferSource();
  sourceNode.buffer = audioBuffer;
  sourceNode.connect(context.destination);
  sourceNode.onended = stopPlayback;
  sourceNode.start(0, start, duration);
  startedAt = context.currentTime;
  playOffset = start;
  stopBtn.disabled = false;
  updatePlayhead();
}
function updatePlayhead() {
  playhead.hidden = false;
  playhead.style.left = `${timeToX(Math.min(audioBuffer.duration, playOffset + audioContext.currentTime - startedAt))}px`;
  animationId = requestAnimationFrame(updatePlayhead);
}
const playCut = () => playRegion(startTime, endTime - startTime);
playFullBtn.addEventListener('click', () => playRegion(0, audioBuffer.duration));
playCutBtn.addEventListener('click', playCut);
stopBtn.addEventListener('click', stopPlayback);
audioPreview.addEventListener('play', stopPlayback);
window.addEventListener('keydown', e => {
  if (e.code !== 'Space' || !audioBuffer || e.target.matches('button, a, input, audio')) return;
  e.preventDefault();
  sourceNode ? stopPlayback() : playCut();
});

// --- Choosing the part ---
waveWrap.addEventListener('pointerdown', e => {
  if (!audioBuffer || e.button) return;
  const handle = e.target.closest('.handle'), from = eventTime(e), x = e.clientX;
  const abort = new AbortController(), options = { signal: abort.signal };
  const anchor = handle === leftHandle ? endTime : handle === rightHandle ? startTime : from;
  let moved = false;
  waveWrap.setPointerCapture(e.pointerId);
  waveWrap.addEventListener('pointermove', ev => {
    if (!moved && Math.abs(ev.clientX - x) < (handle ? 1 : 4)) return;
    moved = true;
    const time = eventTime(ev);
    setRange(Math.min(anchor, time), Math.max(anchor, time));
  }, options);
  waveWrap.addEventListener('pointerup', () => {
    abort.abort();
    if (moved || handle) return;
    // A click moves the nearer edge.
    if (Math.abs(from - startTime) < Math.abs(from - endTime)) setRange(from, endTime); else setRange(startTime, from);
  }, options);
  waveWrap.addEventListener('pointercancel', () => abort.abort(), options);
});
for (const handle of [leftHandle, rightHandle]) handle.addEventListener('keydown', e => {
  const direction = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
  if (!direction) return;
  e.preventDefault();
  const by = direction * (e.shiftKey ? .1 : .01);
  if (handle === leftHandle) setRange(Math.min(startTime + by, endTime - MIN_CUT), endTime); else setRange(startTime, endTime + by);
});

function validateInputs() {
  let start = parseFloat(startInput.value) || 0, end = parseFloat(endInput.value) || 0;
  if (end < start) [start, end] = [end, start];
  setRange(start, end);
}
startInput.addEventListener('change', validateInputs);
endInput.addEventListener('change', validateInputs);
lengthInput.addEventListener('change', () => setRange(startTime, startTime + (parseFloat(lengthInput.value) || 0)));

// --- Export ---
function cutBuffer(buffer, start, end) {
  const from = Math.floor(start * buffer.sampleRate), to = Math.max(from + 1, Math.round(end * buffer.sampleRate));
  const channels = [];
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) channels.push(buffer.getChannelData(ch).subarray(from, to));
  return { channels, length: channels[0].length, sampleRate: buffer.sampleRate };
}

function audioBufferToWav({ channels, length, sampleRate }) {
  const blockAlign = channels.length * 2, dataLength = length * blockAlign;
  const view = new DataView(new ArrayBuffer(44 + dataLength));
  const text = (offset, value) => [...value].forEach((char, i) => view.setUint8(offset + i, char.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + dataLength, true); text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, channels.length, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, dataLength, true);
  let offset = 44;
  for (let i = 0; i < length; i++) for (const data of channels) {
    const sample = clamp(data[i], -1, 1);
    view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    offset += 2;
  }
  return new Blob([view], { type: 'audio/wav' });
}

exportBtn.addEventListener('click', () => {
  if (!audioBuffer) return;
  stopPlayback();
  if (currentBlobUrl) URL.revokeObjectURL(currentBlobUrl);
  currentBlobUrl = URL.createObjectURL(audioBufferToWav(cutBuffer(audioBuffer, startTime, endTime)));
  const name = `${fileName}-${startTime.toFixed(2)}-${endTime.toFixed(2)}.wav`;
  downloadLink.href = audioPreview.src = currentBlobUrl;
  downloadLink.download = $('resultName').textContent = $('resultName').title = name;
  result.hidden = false;
  downloadLink.click();
});

new ResizeObserver(() => { if (audioBuffer) updateSelectionUi(); }).observe(waveWrap);
new MutationObserver(() => { readColors(); drawWaveform(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-dashboard-theme', 'style'] });
readColors();
