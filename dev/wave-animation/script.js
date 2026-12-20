window.registerDashboardThemeSync();
const $ = id => document.getElementById(id);
const canvas = $('mainCanvas');
const viewport = $('viewport');
const ctx = canvas.getContext('2d');
const presetSelect = $('presetSelect');
const colorStack = $('color-stack');
const codeOut = $('code-output');

const presets = {
    lava: ['#ff4e50', '#f9d423', '#e73c7e'],
    ocean: ['#23a6d5', '#23d5ab', '#000428'],
    cyber: ['#6a11cb', '#2575fc', '#ff00ff']
};
const config = {
    mode: 'waves',
    colors: [...presets.lava],
    baseLevel: 0.65,
    intensity: 30,
    globalSpeed: 1,
    waveParticles: [],
    waveLayers: [
        { speedMult: 0.002, freq: 0.01, amp: 1.2, opacity: 1.0, glow: true },
        { speedMult: 0.001, freq: 0.015, amp: 0.8, opacity: 0.6, glow: false },
        { speedMult: 0.003, freq: 0.008, amp: 1.0, opacity: 0.3, glow: false }
    ]
};
const maxColors = 8;
let gridParticles = [];
let phase = 0;
let lastTime = 0;
const mouse = { x: -9999, y: -9999, radius: 120 };

// Every color past the third gets its own wave above and behind the others.
function layers() {
    return Array.from({ length: Math.max(3, config.colors.length) }, (_, i) => config.waveLayers[i]
        || { speedMult: 0.001 + (i % 3) * 0.0007, freq: 0.007 + (i % 4) * 0.002, amp: 1, opacity: 0.3, glow: false });
}
const layerOffset = i => i < 3 ? i * 15 : (2 - i) * 22;

function renderColorStack() {
    colorStack.replaceChildren(...config.colors.map((color, i) => {
        const row = document.createElement('div');
        row.className = 'color-item';
        row.innerHTML = `<input type="color" value="${color}" data-i="${i}" aria-label="Color ${i + 1}"><span>${color}</span>
            <button class="ghost small icon btn-remove" type="button" data-i="${i}" aria-label="Remove color ${i + 1}" title="Remove"><i class="bi bi-x-lg" aria-hidden="true"></i></button>`;
        row.querySelector('button').disabled = config.colors.length === 1;
        return row;
    }));
    $('addColor').disabled = config.colors.length >= maxColors;
    updateVisuals();
}

function gradient() {
    return `linear-gradient(-45deg, ${config.colors.join(', ')}${config.colors.length === 1 ? ', ' + config.colors[0] : ''})`;
}

function wavesCode() {
    const list = layers().map((layer, i) => [layer.speedMult * config.globalSpeed, layer.freq, Math.round(config.intensity * layer.amp), i ? layer.opacity : 1, layerOffset(i), config.colors[i % config.colors.length]]);
    return `<canvas id="waves" style="position:fixed;inset:0;width:100%;height:100%;z-index:-1;background:#050505"></canvas>
<script>
(() => {
  const canvas = document.getElementById("waves"), ctx = canvas.getContext("2d");
  const fill = ${config.baseLevel};
  // speed, frequency, height, opacity, offset, color
  const waves = [
${list.map(wave => '    ' + JSON.stringify(wave.map(value => typeof value === 'number' ? Number(value.toFixed(5)) : value))).join(',\n')}
  ];
  function draw(time) {
    if (canvas.width !== innerWidth || canvas.height !== innerHeight) { canvas.width = innerWidth; canvas.height = innerHeight; }
    const w = canvas.width, h = canvas.height, base = h * (1 - fill);
    ctx.clearRect(0, 0, w, h);
    for (let i = waves.length - 1; i >= 0; i--) {
      const [speed, frequency, height, opacity, offset, color] = waves[i];
      const paint = ctx.createLinearGradient(0, base - 50, 0, h);
      paint.addColorStop(0, color); paint.addColorStop(1, "#000");
      ctx.globalAlpha = opacity; ctx.fillStyle = paint;
      ctx.shadowBlur = i ? 0 : 15; ctx.shadowColor = color;
      ctx.beginPath(); ctx.moveTo(0, h);
      for (let x = 0; x <= w + 3; x += 3) ctx.lineTo(x, base + offset + Math.sin(x * frequency + time * speed) * height);
      ctx.lineTo(w, h); ctx.fill();
    }
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
})();
<\/script>`;
}

function gridCode() {
    return `<canvas id="dots"></canvas>
<style>
#dots { position: fixed; inset: 0; width: 100%; height: 100%; z-index: -1; background: ${gradient()} 0 50% / 400% 400%; animation: drift 15s ease infinite; }
@keyframes drift { 50% { background-position: 100% 50%; } }
</style>
<script>
(() => {
  const canvas = document.getElementById("dots"), ctx = canvas.getContext("2d");
  let dots = [], mouse = { x: -9999, y: -9999 };
  function size() {
    canvas.width = innerWidth; canvas.height = innerHeight; dots = [];
    for (let y = 12; y < innerHeight; y += 25) for (let x = 12; x < innerWidth; x += 25)
      dots.push({ x, y, homeX: x, homeY: y, size: Math.random() * 3 + 1, push: Math.random() * 25 + 1 });
  }
  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "rgba(255,255,255,.8)";
    for (const dot of dots) {
      const dx = mouse.x - dot.x, dy = mouse.y - dot.y, distance = Math.hypot(dx, dy) || 1;
      if (distance < 120) { const force = (120 - distance) / 120 * dot.push / distance; dot.x -= dx * force; dot.y -= dy * force; }
      else { dot.x += (dot.homeX - dot.x) / 10; dot.y += (dot.homeY - dot.y) / 10; }
      ctx.beginPath(); ctx.arc(dot.x, dot.y, dot.size, 0, Math.PI * 2); ctx.fill();
    }
    requestAnimationFrame(draw);
  }
  addEventListener("resize", size);
  addEventListener("pointermove", event => { mouse = event; });
  size(); draw();
})();
<\/script>`;
}

function updateVisuals() {
    const particles = config.mode === 'particles';
    viewport.style.setProperty('--wave-color', config.colors[0]);
    viewport.classList.toggle('particles', particles);
    viewport.style.backgroundImage = particles ? gradient() : '';
    $('stageHint').textContent = particles ? 'Move over the dots to push them' : 'Click the water to splash';
    codeOut.textContent = particles ? gridCode() : wavesCode();
}

function spawnWaveParticles(x, y, count, force, gravity) {
    for (let i = 0; i < count; i++) {
        config.waveParticles.push({
            x, y, vx: (Math.random() - 0.5) * force, vy: (Math.random() - 0.5) * force,
            size: Math.random() * 4 + 2, life: 1, gravity: gravity ? 0.2 : 0.05,
            color: config.colors[Math.floor(Math.random() * config.colors.length)]
        });
    }
}

function waveHeight(layer, i, x) {
    return canvas.height * (1 - config.baseLevel) + layerOffset(i) + Math.sin(x * layer.freq + phase * layer.speedMult) * config.intensity * layer.amp;
}

function drawWaves() {
    const list = layers();
    const baseY = canvas.height * (1 - config.baseLevel);
    for (let i = list.length - 1; i >= 0; i--) {
        const color = config.colors[i % config.colors.length];
        const fill = ctx.createLinearGradient(0, baseY - 50, 0, canvas.height);
        fill.addColorStop(0, color);
        fill.addColorStop(1, '#000000');
        ctx.globalAlpha = i === 0 ? 1 : list[i].opacity;
        ctx.shadowBlur = i === 0 ? 15 : 0;
        ctx.shadowColor = color;
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.moveTo(0, canvas.height);
        for (let x = 0; x <= canvas.width + 3; x += 3) ctx.lineTo(x, waveHeight(list[i], i, x));
        ctx.lineTo(canvas.width, canvas.height);
        ctx.fill();
    }
    ctx.shadowBlur = 0;
    config.waveParticles = config.waveParticles.filter(p => {
        p.x += p.vx; p.y += p.vy; p.vy += p.gravity; p.life -= 0.015;
        if (p.life <= 0) return false;
        ctx.globalAlpha = p.life;
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
        return true;
    });
    ctx.globalAlpha = 1;
}

function drawGrid() {
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    gridParticles.forEach(p => {
        const dx = mouse.x - p.x, dy = mouse.y - p.y;
        const distance = Math.hypot(dx, dy) || 1;
        if (distance < mouse.radius) {
            const force = (mouse.radius - distance) / mouse.radius * p.den / distance;
            p.x -= dx * force; p.y -= dy * force;
        } else {
            p.x -= (p.x - p.bx) / 10; p.y -= (p.y - p.by) / 10;
        }
        ctx.beginPath(); ctx.arc(p.x, p.y, p.sz, 0, Math.PI * 2); ctx.fill();
    });
}

function animate(time) {
    phase += Math.min(100, time - lastTime) * config.globalSpeed;
    lastTime = time;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (config.mode === 'waves') drawWaves();
    else drawGrid();
    requestAnimationFrame(animate);
}

function initGrid() {
    gridParticles = [];
    for (let y = 12; y < canvas.height; y += 25) for (let x = 12; x < canvas.width; x += 25) {
        gridParticles.push({ x, y, bx: x, by: y, sz: Math.random() * 3 + 1, den: Math.random() * 25 + 1 });
    }
}

function fitCanvas() {
    if (!viewport.clientWidth || !viewport.clientHeight) return;
    canvas.width = viewport.clientWidth;
    canvas.height = viewport.clientHeight;
    if (config.mode === 'particles') initGrid();
}

// One frame with its background, which the page itself draws in CSS.
function frameCanvas() {
    const frame = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height });
    const context = frame.getContext('2d');
    context.fillStyle = '#050505';
    if (config.mode === 'particles') {
        const fill = context.createLinearGradient(frame.width, frame.height, 0, 0);
        config.colors.forEach((color, i) => fill.addColorStop(config.colors.length === 1 ? 0 : i / (config.colors.length - 1), color));
        context.fillStyle = fill;
    }
    context.fillRect(0, 0, frame.width, frame.height);
    context.drawImage(canvas, 0, 0);
    return frame;
}

function showStatus(text, tone) {
    $('waveStatus').textContent = text;
    $('waveStatus').dataset.tone = tone;
    $('waveStatus').hidden = false;
    clearTimeout(showStatus.timer);
    showStatus.timer = setTimeout(() => { $('waveStatus').hidden = true; }, 4000);
}

colorStack.addEventListener('input', event => {
    config.colors[event.target.dataset.i] = event.target.value;
    event.target.nextElementSibling.textContent = event.target.value;
    presetSelect.value = 'custom';
    updateVisuals();
});
colorStack.addEventListener('click', event => {
    const button = event.target.closest('.btn-remove');
    if (!button || config.colors.length === 1) return;
    config.colors.splice(button.dataset.i, 1);
    presetSelect.value = 'custom';
    renderColorStack();
});
$('addColor').addEventListener('click', () => {
    config.colors.push('#ffffff');
    presetSelect.value = 'custom';
    renderColorStack();
});
presetSelect.addEventListener('change', () => {
    if (!presets[presetSelect.value]) return;
    config.colors = [...presets[presetSelect.value]];
    renderColorStack();
});
$('engineMode').addEventListener('click', event => {
    const button = event.target.closest('[data-mode]');
    if (!button) return;
    config.mode = button.dataset.mode;
    $('engineMode').querySelectorAll('button').forEach(other => other.setAttribute('aria-pressed', String(other === button)));
    $('wave-only-ui').hidden = config.mode !== 'waves';
    $('stageHint').classList.remove('seen');
    if (config.mode === 'particles') initGrid();
    updateVisuals();
});
[['waveSpeed', '%', value => { config.globalSpeed = value / 50; }],
 ['baseRange', '%', value => { config.baseLevel = value / 100; }],
 ['waveIntensity', ' px', value => { config.intensity = value; }]].forEach(([id, unit, apply]) => {
    $(id).addEventListener('input', event => {
        apply(Number(event.target.value));
        event.target.closest('label').querySelector('output').textContent = event.target.value + unit;
        updateVisuals();
    });
});

viewport.addEventListener('pointermove', event => {
    mouse.x = event.offsetX;
    mouse.y = event.offsetY;
    if (config.mode === 'particles') $('stageHint').classList.add('seen');
    if (config.mode === 'waves' && Math.random() > 0.8) {
        const ripple = document.createElement('div');
        ripple.className = 'ripple';
        ripple.style.left = mouse.x + 'px';
        ripple.style.top = mouse.y + 'px';
        viewport.appendChild(ripple);
        setTimeout(() => ripple.remove(), 1000);
    }
});
viewport.addEventListener('pointerleave', () => { mouse.x = mouse.y = -9999; });
viewport.addEventListener('pointerdown', event => {
    mouse.x = event.offsetX;
    mouse.y = event.offsetY;
    mouse.radius = 250;
    setTimeout(() => { mouse.radius = 120; }, 200);
    $('stageHint').classList.add('seen');
    if (config.mode === 'waves') spawnWaveParticles(mouse.x, mouse.y, 35, 10, mouse.y < waveHeight(config.waveLayers[0], 0, mouse.x));
});

$('copyCode').addEventListener('click', async () => {
    try {
        await navigator.clipboard.writeText(codeOut.textContent);
        showStatus('Code copied. Paste it before </body> in your page.', 'success');
    } catch {
        codeOut.closest('details').open = true;
        getSelection().selectAllChildren(codeOut);
        showStatus('The browser blocked copying. The code is selected, press Ctrl+C.', 'error');
    }
});
codeOut.closest('details').addEventListener('toggle', event => { if (event.target.open) event.target.scrollIntoView({ block: 'nearest' }); });
$('savePicture').addEventListener('click', () => {
    const link = document.createElement('a');
    link.href = frameCanvas().toDataURL('image/png');
    link.download = 'wave-animation-frame.png';
    link.click();
    showStatus('Saved wave-animation-frame.png.', 'success');
});

new ResizeObserver(fitCanvas).observe(viewport);
fitCanvas();
renderColorStack();
requestAnimationFrame(animate);

function describeCurrentAssets() {
    const dataUrl = frameCanvas().toDataURL('image/png');
    const { waveParticles, ...settings } = config;
    const configText = JSON.stringify(settings, null, 2);
    return [
        {
            kind: 'image',
            title: 'Wave Animation Frame',
            fileName: 'wave-animation-frame.png',
            mimeType: 'image/png',
            dataUrl,
            width: canvas.width,
            height: canvas.height,
            previewKind: 'image',
            previewUrl: dataUrl,
            sourceDetail: 'Current rendered wave animation frame.',
            metadata: { sourceTool: 'wave-animation', mode: config.mode }
        },
        {
            kind: 'text',
            title: 'Wave Animation Config',
            fileName: 'wave-animation-config.json',
            mimeType: 'application/json',
            textContent: configText,
            previewKind: 'text',
            previewText: configText,
            sourceDetail: 'Wave animation configuration.',
            metadata: { sourceTool: 'wave-animation', resourceFormat: 'config-json' }
        }
    ];
}

window.__urageToolDescribeCurrentAssets = describeCurrentAssets;
window.__urageToolDescribeCurrentAsset = () => describeCurrentAssets()[0] || null;
