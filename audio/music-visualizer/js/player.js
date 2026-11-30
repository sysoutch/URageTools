const audioUpload = document.getElementById('audioUpload');
const statusText = document.getElementById('status');
const playBtn = document.getElementById('playBtn');
const stopBtn = document.getElementById('stopBtn');
const currentTimeEl = document.getElementById('currentTime');
const durationEl = document.getElementById('duration');
const positionControl = document.getElementById('positionControl');
const volumeControl = document.getElementById('volumeControl');
const muteBtn = document.getElementById('muteBtn');
const volumeToggle = document.getElementById('volumeToggleBtn');
const volumePanel = document.getElementById('volumePanelMain');
const volumeValue = document.getElementById('volumeValueDisplay');

let audioCtx, analyser, source, dataArray, timeData, gainNode;
let peaks = [];
let currentView = 'bars';
let colorMode = 'spectrum';
let isPlaying = false;
let audioBuffer = null;
let offset = 0;
let startedAt = 0;
let loadVersion = 0;
let playVersion = 0;
let muted = false;

function initializeAudio() {
  if (audioCtx) return;
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  analyser = audioCtx.createAnalyser();
  analyser.fftSize = 256;
  dataArray = new Uint8Array(analyser.frequencyBinCount);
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

function updateTransport(status) {
  playBtn.textContent = isPlaying ? '⏸ Pause' : '▶ Play';
  playBtn.disabled = !audioBuffer;
  stopBtn.disabled = !audioBuffer;
  positionControl.disabled = !audioBuffer;
  durationEl.textContent = formatTime(audioBuffer?.duration || 0);
  positionControl.max = audioBuffer?.duration || 0;
  statusText.textContent = status;
  updateProgress();
}

async function loadAudio(file) {
  const version = ++loadVersion;
  ++playVersion;
  releaseSource();
  audioBuffer = null;
  offset = 0;
  updateTransport('Loading ' + file.name + '…');
  try {
    initializeAudio();
    const decoded = await audioCtx.decodeAudioData(await file.arrayBuffer());
    if (version !== loadVersion) return;
    audioBuffer = decoded;
    updateTransport('Loaded: ' + file.name);
  } catch {
    if (version === loadVersion) updateTransport('Could not read this audio file. Choose another file.');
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
    updateTransport('Finished');
  };
  source = next;
  offset = position;
  startedAt = audioCtx.currentTime;
  next.start(startedAt, position);
  isPlaying = true;
  updateTransport('Playing');
  startDrawing();
}

async function togglePlayPause() {
  if (!audioBuffer) return;
  const version = ++playVersion;
  if (isPlaying) {
    offset = playbackTime();
    releaseSource();
    updateTransport('Paused');
    return;
  }
  try {
    await audioCtx.resume();
    if (version !== playVersion) return;
    playFrom(offset >= audioBuffer.duration ? 0 : offset);
  } catch {
    if (version === playVersion) updateTransport('Audio could not start in this browser.');
  }
}

function stopPlayback() {
  ++playVersion;
  releaseSource();
  offset = 0;
  updateTransport('Stopped');
}

positionControl.addEventListener('input', () => {
  if (!audioBuffer) return;
  const position = Number(positionControl.value);
  if (isPlaying && position < audioBuffer.duration) playFrom(position);
  else {
    releaseSource();
    offset = position;
    if (position >= audioBuffer.duration) updateTransport('Finished');
    else updateProgress();
  }
});

function setVolume() {
  if (gainNode) gainNode.gain.value = muted ? 0 : Number(volumeControl.value) / 100;
  volumeValue.textContent = muted ? 'Muted' : volumeControl.value + '%';
  muteBtn.textContent = muted ? '🔇' : '🔊';
  muteBtn.classList.toggle('muted', muted);
  muteBtn.setAttribute('aria-pressed', muted);
}

document.getElementById('openAudio').addEventListener('click', () => audioUpload.click());
audioUpload.addEventListener('change', () => {
  const file = audioUpload.files[0];
  audioUpload.value = '';
  if (file) loadAudio(file);
});
volumeToggle.addEventListener('click', () => {
  volumeToggle.setAttribute('aria-expanded', volumePanel.classList.toggle('visible'));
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
