'use strict';

const root = document.querySelector('.background-tool');
const byId = id => document.getElementById(id);
const preview = byId('preview-box');
const cssOutput = byId('css-output');
const status = byId('copy-status');
const presets = root.querySelectorAll('[data-colors]');
const previewRules = document.createElement('style');
document.head.append(previewRules);

const keyframes = {
  pulse: '0%, 100% { transform: scale(1); }\n  50% { transform: scale(1.06); }',
  bounce: '0%, 100% { transform: translateY(0); }\n  50% { transform: translateY(-18px); }',
  rotate: 'from { transform: rotate(0deg); }\n  to { transform: rotate(360deg); }',
  slide: '0%, 100% { transform: translateX(0); }\n  50% { transform: translateX(12%); }'
};
const value = id => byId(id).value;

function buildGradient() {
  const glass = byId('glass-enabled').checked;
  const tint = color => glass ? 'color-mix(in srgb, ' + color + ' ' + Math.round(Number(value('opacity')) * 100) + '%, transparent)' : color;
  const colors = tint(value('color1')) + ', ' + tint(value('color2'));
  const angle = value('angle') + 'deg';
  const type = value('gradient-type');
  if (type === 'radial') return 'radial-gradient(circle at ' + value('position') + ', ' + colors + ')';
  if (type === 'conic') return 'conic-gradient(from ' + angle + ', ' + colors + ')';
  return 'linear-gradient(' + angle + ', ' + colors + ')';
}

function render() {
  const motion = value('animation-type');
  const type = value('gradient-type');
  const glass = byId('glass-enabled').checked;
  byId('angle-control').hidden = type === 'radial';
  byId('position-control').hidden = type !== 'radial';
  byId('motion-controls').hidden = motion === 'none';
  byId('glass-controls').hidden = !glass;
  byId('angle-value').value = value('angle') + '°';
  byId('duration-value').value = value('duration') + 's';
  byId('delay-value').value = value('delay') + 's';
  byId('blur-value').value = value('blur') + 'px';
  byId('opacity-value').value = Math.round(Number(value('opacity')) * 100) + '%';

  byId('preview-stage').classList.toggle('glass', glass);
  presets.forEach(button => button.setAttribute('aria-pressed', button.dataset.colors === value('color1') + ' ' + value('color2')));

  const rules = ['  background: ' + buildGradient() + ';'];
  const animationName = 'background-' + motion;
  if (glass) rules.push('  backdrop-filter: blur(' + value('blur') + 'px);');
  if (keyframes[motion]) {
    rules.push('  animation: ' + [animationName, value('duration') + 's', value('timing'), value('delay') + 's', value('iteration')].join(' ') + ';');
  }
  let css = '.generated-background {\n' + rules.join('\n') + '\n}';
  if (keyframes[motion]) {
    css += '\n\n@keyframes ' + animationName + ' {\n  ' + keyframes[motion] + '\n}';
    css += '\n\n@media (prefers-reduced-motion: reduce) {\n  .generated-background { animation: none; }\n}';
  }
  if (cssOutput.textContent === css) return;
  previewRules.textContent = css;
  cssOutput.textContent = css;
  status.textContent = '';
}

function setColors(start, end) {
  byId('color1').value = start;
  byId('color2').value = end;
  render();
}

root.addEventListener('input', render);
presets.forEach(button => {
  const colors = button.dataset.colors.split(' ');
  button.style.background = 'linear-gradient(90deg, ' + colors.join(', ') + ')';
  button.addEventListener('click', () => setColors(...colors));
});
byId('swap-colors').addEventListener('click', () => setColors(value('color2'), value('color1')));

byId('animate-btn').addEventListener('click', () => {
  preview.getAnimations().forEach(animation => {
    animation.currentTime = 0;
    animation.play();
  });
});
byId('reset-btn').addEventListener('click', () => {
  for (const id of ['animation-type', 'timing', 'iteration']) byId(id).selectedIndex = 0;
  for (const id of ['duration', 'delay']) byId(id).value = byId(id).defaultValue;
  render();
});

function copyStatus(message) {
  status.textContent = message;
}

byId('copy-code').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(cssOutput.textContent);
    copyStatus('CSS copied.');
  } catch {
    cssOutput.focus();
    const range = document.createRange();
    range.selectNodeContents(cssOutput);
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    copyStatus(document.execCommand('copy') ? 'CSS copied.' : 'CSS selected. Use your browser’s Copy command or download the file.');
  }
});

byId('download-code').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([cssOutput.textContent], { type: 'text/css' }));
  const link = document.createElement('a');
  link.download = 'generated-background.css';
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

window.__urageToolDescribeCurrentAssets = () => [{
  kind: 'text',
  title: 'Generated CSS Background',
  fileName: 'generated-background.css',
  mimeType: 'text/css',
  textContent: cssOutput.textContent,
  previewKind: 'text',
  previewText: cssOutput.textContent,
  sourceDetail: 'Generated CSS background style.',
  metadata: { sourceTool: 'css-background-generator', resourceFormat: 'css' }
}];
window.__urageToolDescribeCurrentAsset = () => window.__urageToolDescribeCurrentAssets()[0];
render();
