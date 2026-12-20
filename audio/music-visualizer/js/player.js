const audioUpload = document.getElementById('audioUpload');
const statusText = document.getElementById('status');
const playBtn = document.getElementById('playBtn');
const stopBtn = document.getElementById('stopBtn');
const currentTimeEl = document.getElementById('currentTime');
const durationEl = document.getElementById('duration');
const positionControl = document.getElementById('positionControl');
const volumeControl = document.getElementById('volumeControl');
const muteBtn = document.getElementById('muteBtn');
const screenBox = document.getElementById('visualizer-container');
const emptyState = document.getElementById('emptyState');
const bigPlay = document.getElementById('bigPlay');
const fullscreenBtn = document.getElementById('fullscreenBtn');
const volumeValue = document.getElementById('volumeValueDisplay');

let audioCtx, analyser, source, gainNode;
let currentView = 'bars';
let colorMode = 'spectrum';
let isPlaying = false;
let audioBuffer = null;
let offset = 0;
let startedAt = 0;
let loadVersion = 0;
let playVersion = 0;
let muted = false;
let songName = '';

function initializeAudio() {
  if (audioCtx) return;
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  analyser = audioCtx.createAnalyser();
  analyser.fftSize = 2048;
  bins = new Uint8Array(analyser.frequencyBinCount);
  timeData = new Uint8Array(analyser.fftSize);
  gainNode = audioCtx.createGain();
  gainNode.connect(analyser);
  analyser.connect(audioCtx.destination);
  setVolume();
}

function releaseSource() {
  if (source) {
    source.onended = null;
    source.stop();
    source.disconnect();
    source = null;
  }
  isPlaying = false;
  stopDrawing();
}

function playbackTime() {
  return Math.min(audioBuffer?.duration || 0, offset + (isPlaying ? audioCtx.currentTime - startedAt : 0));
}

function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remainder = String(Math.floor(seconds % 60)).padStart(2, '0');
  return minutes + ':' + remainder;
}

function updateProgress() {
  const time = playbackTime();
  positionControl.value = time;
  currentTimeEl.textContent = formatTime(time);
  positionControl.setAttribute('aria-valuetext', formatTime(time) + ' of ' + formatTime(audioBuffer?.duration || 0));
}

function updateTransport(status, tone) {
  const label = isPlaying ? 'Pause' : 'Play';
  playBtn.innerHTML = `<i class="bi bi-${label.toLowerCase()}-fill" aria-hidden="true"></i><span class="wide-only">${label}</span>`;
  playBtn.setAttribute('aria-label', label);
  playBtn.title = label + ' (Space)';
  emptyState.hidden = !!audioBuffer;
  bigPlay.hidden = !audioBuffer || isPlaying;
  playBtn.disabled = !audioBuffer;
  stopBtn.disabled = !audioBuffer;
  positionControl.disabled = !audioBuffer;
  durationEl.textContent = formatTime(audioBuffer?.duration || 0);
  positionControl.max = audioBuffer?.duration || 0;
  statusText.textContent = statusText.title = status;
  if (tone) statusText.dataset.tone = tone; else delete statusText.dataset.tone;
  updateProgress();
}

async function loadAudio(file) {
  const version = ++loadVersion;
  ++playVersion;
  releaseSource();
  audioBuffer = null;
  offset = 0;
  updateTransport('Opening ' + file.name + '…');
  try {
    initializeAudio();
    const decoded = await audioCtx.decodeAudioData(await file.arrayBuffer());
    if (version !== loadVersion) return;
    audioBuffer = decoded;
    songName = file.name;
    clearScreen();
    updateTransport(songName);
  } catch {
    if (version === loadVersion) updateTransport(file.name + ' could not be opened. Try an MP3, WAV, OGG or FLAC file.', 'error');
  }
}

function playFrom(position) {
  releaseSource();
  const next = audioCtx.createBufferSource();
  next.buffer = audioBuffer;
  next.connect(gainNode);
  next.onended = () => {
    if (source !== next) return;
    next.disconnect();
    source = null;
    isPlaying = false;
    offset = audioBuffer.duration;
    stopDrawing();
    updateTransport(songName);
  };
  source = next;
  offset = position;
  startedAt = audioCtx.currentTime;
  next.start(startedAt, position);
  isPlaying = true;
  updateTransport(songName);
  startDrawing();
}

async function togglePlayPause() {
  if (!audioBuffer) return;
  const version = ++playVersion;
  if (isPlaying) {
    offset = playbackTime();
    releaseSource();
    updateTransport(songName);
    return;
  }
  try {
    await audioCtx.resume();
    if (version !== playVersion) return;
    playFrom(offset >= audioBuffer.duration ? 0 : offset);
  } catch {
    if (version === playVersion) updateTransport('Audio could not start in this browser.', 'error');
  }
}

function stopPlayback() {
  ++playVersion;
  releaseSource();
  offset = 0;
  clearScreen();
  updateTransport(songName);
}

positionControl.addEventListener('input', () => {
  if (!audioBuffer) return;
  const position = Number(positionControl.value);
  if (isPlaying && position < audioBuffer.duration) playFrom(position);
  else {
    releaseSource();
    offset = position;
    if (position >= audioBuffer.duration) updateTransport(songName);
    else updateProgress();
  }
});

function setVolume() {
  if (gainNode) gainNode.gain.value = muted ? 0 : Number(volumeControl.value) / 100;
  volumeValue.textContent = muted ? 'Muted' : volumeControl.value + '%';
  muteBtn.firstElementChild.className = 'bi bi-volume-' + (muted || volumeControl.value === '0' ? 'mute' : Number(volumeControl.value) < 50 ? 'down' : 'up');
  muteBtn.setAttribute('aria-pressed', muted);
}

for (const button of [document.getElementById('openAudio'), emptyState]) button.addEventListener('click', () => audioUpload.click());
bigPlay.addEventListener('click', togglePlayPause);
audioUpload.addEventListener('change', () => {
  const file = audioUpload.files[0];
  audioUpload.value = '';
  if (file) loadAudio(file);
});
window.addEventListener('dragover', event => { event.preventDefault(); screenBox.classList.add('dragging'); });
window.addEventListener('dragleave', event => { if (!event.relatedTarget) screenBox.classList.remove('dragging'); });
window.addEventListener('drop', event => {
  event.preventDefault();
  screenBox.classList.remove('dragging');
  if (event.dataTransfer.files[0]) loadAudio(event.dataTransfer.files[0]);
});
window.addEventListener('keydown', event => {
  if (event.code !== 'Space' || event.target.matches('button, select')) return;
  event.preventDefault();
  togglePlayPause();
});
fullscreenBtn.hidden = !document.fullscreenEnabled;
fullscreenBtn.addEventListener('click', () => {
  const change = document.fullscreenElement ? document.exitFullscreen() : document.getElementById('vizMain').requestFullscreen();
  change.catch(() => updateTransport('Full screen is blocked here.', 'error'));
});
document.addEventListener('fullscreenchange', () => {
  const on = !!document.fullscreenElement, label = on ? 'Leave full screen' : 'Full screen';
  fullscreenBtn.firstElementChild.className = 'bi bi-fullscreen' + (on ? '-exit' : '');
  fullscreenBtn.title = label;
  fullscreenBtn.setAttribute('aria-label', label);
});
muteBtn.addEventListener('click', () => {
  muted = !muted;
  setVolume();
});
volumeControl.addEventListener('input', () => {
  muted = false;
  setVolume();
});

initCanvas();
if (typeof ResizeObserver === 'function') new ResizeObserver(ensureCanvasSize).observe(canvas);

window.__urageToolDescribeCurrentAsset = function() {
  if (!canvas || !canvas.width || !canvas.height) return null;
  const dataUrl = canvas.toDataURL('image/png');
  return {
    kind: 'image',
    title: 'Music Visualizer Frame',
    fileName: 'music-visualizer-frame.png',
    mimeType: 'image/png',
    dataUrl,
    width: canvas.width,
    height: canvas.height,
    previewKind: 'image',
    previewUrl: dataUrl,
    metadata: {
      sourceTool: 'music-visualizer',
      viewType: currentView,
      colorMode,
      hasAudio: Boolean(audioBuffer),
      playing: Boolean(isPlaying)
    }
  };
};

window.__urageToolDescribeCurrentAssets = function() {
  const descriptor = window.__urageToolDescribeCurrentAsset();
  return descriptor ? [descriptor] : [];
};
