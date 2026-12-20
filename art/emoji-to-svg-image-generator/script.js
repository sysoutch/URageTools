"use strict";
const $ = (id) => document.getElementById(id);
const state = { emoji: "", size: 128, tint: "", stroke: "", png: "", svg: "" };
const FONT = "'Segoe UI Emoji','Apple Color Emoji','Noto Color Emoji',sans-serif";

const PRESETS = ["😀","😂","🥳","😎","🤖","👻","💀","❤️","🔥","⭐","🌈","⚡","🍕","🚀","🐱","🦄"];
PRESETS.forEach((emoji) => {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = emoji;
  button.addEventListener("click", () => { $("emojiInput").value = emoji; update(); });
  $("presets").appendChild(button);
});

// Scales and centers by the drawn shape, so wide or combined emojis are not cut off.
function renderEmoji(emoji, size) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.font = `100px ${FONT}`;
  const box = ctx.measureText(emoji);
  const width = box.actualBoundingBoxLeft + box.actualBoundingBoxRight;
  const height = box.actualBoundingBoxAscent + box.actualBoundingBoxDescent;
  const scale = size * 0.92 / Math.max(width, height, 1);
  ctx.setTransform(scale, 0, 0, scale, size / 2, size / 2);
  ctx.fillText(emoji, box.actualBoundingBoxLeft - width / 2, box.actualBoundingBoxAscent - height / 2);
  return canvas.toDataURL("image/png");
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

function buildSvg(dataUrl, size) {
  const tint = state.tint;
  const stroke = state.stroke ? parseInt(state.stroke, 10) : 0;
  let defs = "";
  if (tint) {
    const [r, g, b] = hexToRgb(tint).map((v) => v.toFixed(3));
    defs += '    <filter id="tint">\n';
    defs += '      <feColorMatrix type="matrix" values="0.2126 0.7152 0.0722 0 0  0.2126 0.7152 0.0722 0 0  0.2126 0.7152 0.0722 0 0  0 0 0 1 0"/>\n';
    defs += `      <feColorMatrix type="matrix" values="${r} 0 0 0 0  0 ${g} 0 0 0  0 0 ${b} 0 0  0 0 0 1 0"/>\n`;
    defs += "    </filter>\n";
  }
  if (stroke) {
    defs += '    <filter id="outline" x="-25%" y="-25%" width="150%" height="150%">\n';
    defs += `      <feMorphology in="SourceAlpha" operator="dilate" radius="${stroke}" result="grow"/>\n`;
    defs += '      <feFlood flood-color="#111325" result="col"/>\n';
    defs += '      <feComposite in="col" in2="grow" operator="in" result="ring"/>\n';
    defs += "      <feMerge><feMergeNode in=\"ring\"/><feMergeNode in=\"SourceGraphic\"/></feMerge>\n";
    defs += "    </filter>\n";
  }
  const image = `<image href="${dataUrl}"${tint ? ' filter="url(#tint)"' : ""} x="0" y="0" width="${size}" height="${size}"/>`;
  const body = stroke ? `  <g filter="url(#outline)">\n    ${image}\n  </g>` : `  ${image}`;
  const defsBlock = defs ? "  <defs>\n" + defs + "  </defs>\n" : "";
  // The view grows by the outline, otherwise its outer edge is cut off.
  const view = `${-stroke} ${-stroke} ${size + stroke * 2} ${size + stroke * 2}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${view}">\n${defsBlock}${body}\n</svg>`;
}

function setStatus(msg, tone = "") {
  $("status").textContent = msg;
  $("status").dataset.tone = tone;
}

const svgUrl = () => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(state.svg);

function showPane() {
  const active = document.querySelector(".tab.active").dataset.pane;
  document.querySelectorAll(".pane").forEach((pane) => { pane.hidden = !state.svg || pane.id !== active; });
  $("emptyState").hidden = Boolean(state.svg);
}

function update() {
  state.emoji = $("emojiInput").value.trim();
  state.size = parseInt($("sizeSel").value, 10);
  state.tint = $("tintSel").value;
  state.stroke = $("strokeSel").value;
  state.png = state.emoji ? renderEmoji(state.emoji, state.size) : "";
  state.svg = state.emoji ? buildSvg(state.png, state.size) : "";
  ["dlSvg", "dlPng", "copySvg", "copyB64"].forEach((id) => { $(id).disabled = !state.emoji; });
  if (state.emoji) {
    $("previewImg").src = svgUrl();
    $("pngImg").src = state.png;
    $("svgOut").textContent = state.svg;
    $("b64Out").textContent = state.png;
  }
  setStatus(state.emoji ? `${state.size} × ${state.size} px` : "");
  showPane();
}

const tabs = [...document.querySelectorAll(".tab")];
function selectTab(tab) {
  tabs.forEach((other) => {
    other.classList.toggle("active", other === tab);
    other.setAttribute("aria-selected", String(other === tab));
    other.tabIndex = other === tab ? 0 : -1;
  });
  showPane();
}
tabs.forEach((tab, index) => {
  tab.addEventListener("click", () => selectTab(tab));
  tab.addEventListener("keydown", (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = tabs[(index + step + tabs.length) % tabs.length];
    selectTab(next);
    next.focus();
  });
});

function download(name, url) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

$("dlSvg").addEventListener("click", () => {
  const blobUrl = URL.createObjectURL(new Blob([state.svg], { type: "image/svg+xml" }));
  download(`emoji-${state.size}px.svg`, blobUrl);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
  setStatus("SVG downloaded.", "success");
});

$("dlPng").addEventListener("click", () => {
  download(`emoji-${state.size}px.png`, state.png);
  setStatus("PNG downloaded.", "success");
});

async function copyText(button, text, label) {
  let copied = true;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.className = "visually-hidden";
    document.body.appendChild(area);
    area.select();
    copied = document.execCommand("copy");
    area.remove();
  }
  setStatus(copied ? `${label} copied.` : "Copying failed. Open the code tab and select it by hand.", copied ? "success" : "error");
  if (!copied) return;
  const icon = button.querySelector(".bi");
  icon.className = "bi bi-check-lg";
  setTimeout(() => { icon.className = "bi bi-copy"; }, 1500);
}

$("copySvg").addEventListener("click", (event) => copyText(event.currentTarget, state.svg, "SVG"));
$("copyB64").addEventListener("click", (event) => copyText(event.currentTarget, state.png, "Base64"));

$("emojiInput").addEventListener("input", update);
["sizeSel", "tintSel", "strokeSel"].forEach((id) => $(id).addEventListener("change", update));

window.__urageToolDescribeCurrentAssets = () => {
  if (!state.svg) return [];
  const base = { kind: "image", width: state.size, height: state.size, previewKind: "image", metadata: { sourceTool: "emoji-to-svg-image-generator" } };
  return [
    { ...base, title: "Emoji PNG", fileName: `emoji-${state.size}px.png`, mimeType: "image/png", dataUrl: state.png, previewUrl: state.png },
    { ...base, kind: "file", title: "Emoji SVG", fileName: `emoji-${state.size}px.svg`, mimeType: "image/svg+xml", sourceUrl: svgUrl(), previewUrl: svgUrl() }
  ];
};
window.__urageToolDescribeCurrentAsset = () => window.__urageToolDescribeCurrentAssets()[0] || null;

selectTab(tabs[0]);
update();
