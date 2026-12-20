// =========================================================
// VISUALIZER - Canvas rendering & animation
// =========================================================

// Canvas setup and view controls (must load before player.js for HTML inline handlers)
const canvas = document.getElementById('visualizerCanvas');

// Enable smoothing by default (for curves), disable only for bar views
const ctx = canvas.getContext('2d', { willReadFrequently: true });
ctx.imageSmoothingEnabled = true;

// The bands that are drawn. They get wider towards the treble, so the whole width moves with the music.
const BANDS = 96;
const dataArray = new Uint8Array(BANDS);
let bins = null, timeData = null;
let peaks = new Array(BANDS).fill(0);

function readBands() {
  analyser.getByteFrequencyData(bins);
  analyser.getByteTimeDomainData(timeData);
  const top = Math.min(bins.length, Math.round(15000 / (audioCtx.sampleRate / 2) * bins.length));
  const edge = band => 2 * (top / 2) ** (band / BANDS);
  for (let i = 0; i < BANDS; i++) {
    const from = edge(i), low = Math.floor(from);
    let level = bins[low] + (bins[low + 1] - bins[low]) * (from - low);
    for (let bin = low + 1; bin < edge(i + 1); bin++) level = Math.max(level, bins[bin]);
    dataArray[i] = level;
  }
}

function clearScreen() {
  dataArray.fill(0);
  peaks.fill(0);
  timeData?.fill(128);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

// Shows a changed look at once, also while the music is paused.
function repaint() {
  if (isPlaying || !audioBuffer || !playbackTime()) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawView();
}

function initCanvas() {
  canvas.classList.toggle('pixelated', Number(document.getElementById('pixelSize').value) > 16);
  ensureCanvasSize();
}

// Ensure canvas is sized after layout settles
function ensureCanvasSize() {
  const rect = canvas.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    const scale = 16 / Number(document.getElementById('pixelSize').value);
    const newWidth = Math.max(1, Math.round(rect.width * scale));
    const newHeight = Math.max(1, Math.round(rect.height * scale));
    if (newWidth !== canvas.width || newHeight !== canvas.height) {
      canvas.width = newWidth;
      canvas.height = newHeight;
      peaks.fill(0);
      repaint();
    }
  }
}

window.addEventListener('resize', ensureCanvasSize);

function changeView() {
  currentView = document.getElementById('viewType').value;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  repaint();
}

function updateColorMode() {
  colorMode = document.getElementById('colorMode').value;
  repaint();
}

function getColor(index, max, intensity) {
  switch(colorMode) {
    case 'mono-green':
      return `rgb(0, ${Math.floor(255 * intensity)}, 65)`;
    case 'mono-cyan':
      return `rgb(0, ${Math.floor(255 * intensity)}, ${Math.floor(255 * intensity)})`;
    case 'gradient':
      const hue = 180 + (index / max) * 180;
      return `hsl(${hue}, 100%, ${45 + intensity * 25}%)`;
    case 'spectrum':
    default:
      const h = (index / max) * 360;
      return `hsl(${h}, 100%, ${45 + intensity * 25}%)`;
  }
}

function drawBars() {
  // Disable smoothing for pixel-perfect bars
  ctx.imageSmoothingEnabled = false;
  ctx.webkitImageSmoothingEnabled = false;
  
  ctx.fillStyle = 'rgba(5, 5, 5, 0.3)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const bufferLength = BANDS;
  const barWidth = canvas.width / bufferLength;
  const fillWidth = Math.max(barWidth - 1, barWidth / 2);
  let x = 0;

  for (let i = 0; i < bufferLength; i++) {
    const barHeight = (dataArray[i] / 255) * canvas.height * 0.92;
    const intensity = dataArray[i] / 255;

    ctx.fillStyle = getColor(i, bufferLength, intensity);
    const gridY = Math.floor(canvas.height - barHeight);
    ctx.fillRect(x, gridY, fillWidth, barHeight);

    if (barHeight > peaks[i]) {
      peaks[i] = barHeight;
    } else {
      peaks[i] = Math.max(0, peaks[i] - canvas.height / 500);
    }

    const cap = Math.max(1, Math.round(canvas.height / 200));
    ctx.fillStyle = '#ffffff';
    if (peaks[i] > 0) ctx.fillRect(x, canvas.height - peaks[i] - cap, fillWidth, cap);
    x += barWidth;
  }
  
  // Re-enable smoothing for next frame (curves)
  ctx.imageSmoothingEnabled = true;
  ctx.webkitImageSmoothingEnabled = true;
}

function drawCircular() {
  // Enable smoothing for curved shapes
  ctx.imageSmoothingEnabled = true;
  ctx.webkitImageSmoothingEnabled = true;
  
  ctx.fillStyle = 'rgba(5, 5, 5, 0.2)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const bufferLength = BANDS;
  const centerX = canvas.width / 2;
  const centerY = canvas.height / 2;
  const radius = Math.min(centerX, centerY) * 0.6;
  const line = Math.max(1, radius / 70);

  // Outer ring
  ctx.beginPath();
  for (let i = 0; i < bufferLength; i++) {
    const angle = (i / bufferLength) * Math.PI * 2 - Math.PI / 2;
    const barHeight = (dataArray[i] / 255) * radius * 0.5;
    const x = centerX + Math.cos(angle) * (radius + barHeight);
    const y = centerY + Math.sin(angle) * (radius + barHeight);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.strokeStyle = getColor(0, bufferLength, 1);
  ctx.lineWidth = line;
  ctx.stroke();

  // Inner circle
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = line / 2;
  ctx.stroke();

  // Bars on circle
  for (let i = 0; i < bufferLength; i++) {
    const angle = (i / bufferLength) * Math.PI * 2 - Math.PI / 2;
    const barHeight = (dataArray[i] / 255) * radius * 0.6;
    const intensity = dataArray[i] / 255;
    const x1 = centerX + Math.cos(angle) * radius;
    const y1 = centerY + Math.sin(angle) * radius;
    const x2 = centerX + Math.cos(angle) * (radius + barHeight);
    const y2 = centerY + Math.sin(angle) * (radius + barHeight);
    ctx.strokeStyle = getColor(i, bufferLength, intensity);
    ctx.lineWidth = line;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
}

function drawWaveform() {
  // Enable smoothing for curved shapes
  ctx.imageSmoothingEnabled = true;
  ctx.webkitImageSmoothingEnabled = true;
  
  ctx.fillStyle = 'rgba(5, 5, 5, 0.4)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const centerY = canvas.height / 2;
  const pointSpacing = canvas.width / (timeData.length - 1);
  ctx.beginPath();
  for (let i = 0; i < timeData.length; i++) {
    const y = timeData[i] / 128 * centerY;
    const x = i * pointSpacing;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = getColor(0, timeData.length, 0.8);
  ctx.lineWidth = Math.max(2, canvas.height / 160);
  ctx.stroke();

  // Center line
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, centerY);
  ctx.lineTo(canvas.width, centerY);
  ctx.stroke();
}

function drawSpectrum() {
  // Disable smoothing for pixel-perfect bars
  ctx.imageSmoothingEnabled = false;
  ctx.webkitImageSmoothingEnabled = false;
  
  ctx.fillStyle = 'rgba(5, 5, 5, 0.3)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const bufferLength = BANDS;
  const barWidth = canvas.width / bufferLength;

  for (let i = 0; i < bufferLength; i++) {
    const barHeight = (dataArray[i] / 255) * canvas.height * 0.92;
    const intensity = dataArray[i] / 255;
    const gradient = ctx.createLinearGradient(0, canvas.height, 0, canvas.height - barHeight);
    gradient.addColorStop(0, getColor(i, bufferLength, intensity * 0.5));
    gradient.addColorStop(1, getColor(i, bufferLength, intensity));
    ctx.fillStyle = gradient;
    ctx.fillRect(i * barWidth, canvas.height - barHeight, Math.max(barWidth - 1, barWidth / 2), barHeight);
  }
  
  // Re-enable smoothing for next frame (curves)
  ctx.imageSmoothingEnabled = true;
  ctx.webkitImageSmoothingEnabled = true;
}

function drawOrbs() {
  // Enable smoothing for curved shapes
  ctx.imageSmoothingEnabled = true;
  ctx.webkitImageSmoothingEnabled = true;
  
  ctx.fillStyle = 'rgba(5, 5, 5, 0.1)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const bufferLength = BANDS;
  const numOrbs = Math.max(6, Math.min(16, Math.round(canvas.width / canvas.height * 7)));
  const orbSpacing = canvas.width / numOrbs;
  const centerY = canvas.height / 2;

  for (let i = 0; i < numOrbs; i++) {
    const dataIndex = Math.floor((i / numOrbs) * bufferLength);
    const orbSize = orbSpacing * (0.1 + (dataArray[dataIndex] / 255) * 0.42);
    const glow = orbSize * 1.35;
    const intensity = dataArray[dataIndex] / 255;
    const x = orbSpacing * i + orbSpacing / 2;
    const y = centerY + Math.sin(Date.now() * 0.001 + i) * canvas.height * 0.12;

    // Outer glow
    const glowGradient = ctx.createRadialGradient(x, y, 0, x, y, glow);
    glowGradient.addColorStop(0, getColor(i, numOrbs, intensity));
    glowGradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glowGradient;
    ctx.beginPath();
    ctx.arc(x, y, glow, 0, Math.PI * 2);
    ctx.fill();

    // Main orb
    ctx.fillStyle = getColor(i, numOrbs, intensity);
    ctx.beginPath();
    ctx.arc(x, y, orbSize, 0, Math.PI * 2);
    ctx.fill();

    // Inner highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.beginPath();
    ctx.arc(x - orbSize / 3, y - orbSize / 3, orbSize / 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

let animationFrame = null;

function startDrawing() {
  if (animationFrame === null) animationFrame = requestAnimationFrame(draw);
}

function stopDrawing() {
  if (animationFrame !== null) cancelAnimationFrame(animationFrame);
  animationFrame = null;
}

function draw() {
  animationFrame = null;
  if (!isPlaying) return;
  readBands();
  updateProgress();
  drawView();
  startDrawing();
}

function drawView() {
  switch(currentView) {
    case 'bars': drawBars(); break;
    case 'circular': drawCircular(); break;
    case 'waveform': drawWaveform(); break;
    case 'spectrum': drawSpectrum(); break;
    case 'orbs': drawOrbs(); break;
    default: drawBars();
  }
}
