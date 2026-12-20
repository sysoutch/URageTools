const $ = id => document.getElementById(id);
const encoder = new TextEncoder();

let mode = "encode";
let attachedFile = null;
let attachedPreviewURL = null;

let decodedBlob = null;
let decodedFileName = "decoded-file";
let decodedMime = "application/octet-stream";
let copyText = ""; // What Copy puts on the clipboard; empty for images.

const HEX_LIMIT = 65536;

/* ---------- Mode ---------- */

function setMode(newMode) {
  mode = newMode;
  const encoding = mode === "encode";
  for (const [id, on] of [["encodeTab", encoding], ["decodeTab", !encoding]]) {
    $(id).setAttribute("aria-selected", on);
    $(id).tabIndex = on ? 0 : -1;
  }
  $("encodeOptions").hidden = !encoding;
  $("inputLabel").textContent = encoding ? "Text" : "Base64 or data URL";
  $("input").placeholder = encoding ? "Type or paste text" : "Paste Base64 or a data URL such as data:image/png;base64,…";
  $("dropText").textContent = encoding ? "Choose a file or drop it here" : "Choose a text file with Base64 or drop it here";
  $("convertButton").textContent = encoding ? "Encode" : "Decode";
  $("emptyTitle").textContent = encoding ? "The Base64 appears here" : "The decoded content appears here";
  $("emptyText").textContent = encoding
    ? "Type some text or choose a file, then press Encode."
    : "Paste Base64 and press Decode. Images and text are shown, other files as bytes.";
  if (!encoding) removeFile();
  clearResult();
  clearStatus();
}

/* ---------- Base64 ---------- */

function bytesToBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function base64ToBytes(base64) {
  base64 = base64.replace(/\s/g, "").replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  const wrong = /[^A-Za-z0-9+/]/.exec(base64);
  if (wrong) throw new Error(`This is not Base64: it contains “${wrong[0]}”. Only letters, digits, +, /, - and _ are allowed.`);
  if (base64.length % 4 === 1) throw new Error("The Base64 is incomplete: at least one character is missing.");
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function parseDataURL(value) {
  const match = value.match(/^data:([^;,]*)(;[^,]*)?,([\s\S]*)$/i);
  if (!match) return null;
  if (!/;base64/i.test(match[2] || "")) throw new Error("This data URL is not Base64. It must contain “;base64,”.");
  return { mime: match[1] || "text/plain", data: match[3] };
}

function decodeText(bytes) {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return isMostlyPrintable(text) ? text : null;
  } catch {
    return null;
  }
}

function detectMime(bytes) {
  const starts = (text, at = 0) => [...text].every((char, i) => bytes[at + i] === char.charCodeAt(0));
  if (starts("\x89PNG")) return "image/png";
  if (starts("\xFF\xD8\xFF")) return "image/jpeg";
  if (starts("GIF")) return "image/gif";
  if (starts("RIFF") && starts("WEBP", 8)) return "image/webp";
  if (starts("%PDF")) return "application/pdf";
  if (starts("PK\x03\x04")) return "application/zip";
  if (/^\s*(?:<(?:\?xml|!DOCTYPE svg|!--)[\s\S]*?>\s*)*<svg[\s>]/i.test(new TextDecoder().decode(bytes.slice(0, 1000)))) return "image/svg+xml";
  if (decodeText(bytes) !== null) return "text/plain";
  if (starts("BM")) return "image/bmp";
  return "application/octet-stream";
}

/* ---------- Convert ---------- */

async function convert() {
  clearStatus();
  try {
    if (mode === "decode") decodeInput();
    else if (attachedFile) await encodeFile();
    else encodeText();
  } catch (error) {
    clearResult();
    showStatus(error.message || "The conversion failed.", "error");
  }
}

const wantsDataURL = () => document.querySelector('input[name="outputFormat"]:checked').value === "dataurl";

function encodeText() {
  const input = $("input").value;
  if (!input) throw new Error("Type some text or choose a file first.");
  const bytes = encoder.encode(input);
  showEncodedResult(bytes, "text/plain", "text", "data:text/plain;charset=utf-8;base64,");
}

async function encodeFile() {
  const file = attachedFile;
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (file !== attachedFile) return;
  const mime = file.type || "application/octet-stream";
  showEncodedResult(bytes, mime, file.name, `data:${mime};base64,`);
}

function showEncodedResult(bytes, mime, name, prefix) {
  const dataURL = wantsDataURL();
  const result = (dataURL ? prefix : "") + bytesToBase64(bytes);
  showResult("Base64", mime, dataURL ? "Data URL" : "Base64", `${formatBytes(bytes.length)} → ${formatBytes(result.length)}`, "resultText");
  $("sizeLabel").textContent = "Size before → after";
  $("resultTextarea").value = copyText = result;
  decodedBlob = new Blob([result], { type: "text/plain" });
  decodedFileName = name + ".base64.txt";
  updateActions();
  showStatus("Encoded.", "success");
}

function decodeInput() {
  const input = $("input").value.trim();
  if (!input) throw new Error("Paste Base64 or a data URL first.");
  const dataURL = parseDataURL(input);
  const bytes = base64ToBytes(dataURL ? dataURL.data : input);
  if (!bytes.length) throw new Error("There is no data after the comma.");
  decodedMime = dataURL?.mime || detectMime(bytes);
  decodedBlob = new Blob([bytes], { type: decodedMime });
  decodedFileName = getFileName(decodedMime);
  showDecodedResult(bytes, decodedMime);
}

function showDecodedResult(bytes, mime) {
  const image = mime.startsWith("image/");
  const text = image ? null : decodeText(bytes);
  const title = image ? "Decoded image" : text !== null ? "Decoded text" : "Decoded bytes";
  showResult(title, mime, formatName(mime), formatBytes(bytes.length), image ? "imagePreview" : text !== null ? "textPreview" : "hexPreview");
  $("sizeLabel").textContent = "Size";
  copyText = "";
  let message = "Decoded.";
  if (image) showImagePreview();
  else if (text !== null) $("textPreview").textContent = copyText = text;
  else {
    $("hexPreview").textContent = copyText = bytesToHex(bytes.subarray(0, HEX_LIMIT));
    message = bytes.length > HEX_LIMIT
      ? `Not text or an image. The first ${formatBytes(HEX_LIMIT)} are shown, Download saves everything.`
      : "Not text or an image, so the bytes are shown. Download saves the file.";
  }
  updateActions();
  showStatus(message, "success");
}

function showImagePreview() {
  const img = $("previewImage");
  const url = URL.createObjectURL(decodedBlob);
  img.onload = () => {
    $("dimensionsItem").hidden = false;
    $("metaDimensions").textContent = `${img.naturalWidth} × ${img.naturalHeight}`;
    URL.revokeObjectURL(url);
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    $("imagePreview").hidden = true;
    showStatus("The data was decoded, but it is not a working image. Download still saves it.", "error");
  };
  img.src = url;
}

/* ---------- File ---------- */

async function handleFile(file) {
  if (!file) return;
  if (mode === "decode") {
    const text = file.type.startsWith("image/") ? "" : (await file.text()).trim();
    if (/^data:|^[\w+/=\s-]+$/.test(text)) {
      $("input").value = text;
      return convert();
    }
    setMode("encode"); // Not Base64, so encoding it is the only thing that makes sense.
  }
  attachedFile = file;
  $("input").value = "";
  showAttachment(file);
  await convert();
}

function showAttachment(file) {
  $("attachmentName").textContent = file.name;
  $("attachmentMeta").textContent = `${file.type || "Unknown type"}, ${formatBytes(file.size)}`;
  if (attachedPreviewURL) URL.revokeObjectURL(attachedPreviewURL);
  attachedPreviewURL = null;
  const image = file.type.startsWith("image/");
  const icon = document.createElement(image ? "img" : "i");
  if (image) {
    icon.src = attachedPreviewURL = URL.createObjectURL(file);
    icon.alt = "";
  } else {
    icon.className = "bi bi-file-earmark";
    icon.setAttribute("aria-hidden", "true");
  }
  $("attachmentPreview").replaceChildren(icon);
  $("attachment").hidden = false;
  $("input").hidden = true;
  $("inputLabel").textContent = "File";
}

function removeFile() {
  attachedFile = null;
  if (attachedPreviewURL) URL.revokeObjectURL(attachedPreviewURL);
  attachedPreviewURL = null;
  $("attachment").hidden = true;
  $("input").hidden = false;
  if (mode === "encode") $("inputLabel").textContent = "Text";
  $("fileInput").value = "";
}

/* ---------- Result actions ---------- */

function downloadResult() {
  const url = URL.createObjectURL(decodedBlob);
  const link = document.createElement("a");
  link.href = url;
  link.download = decodedFileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyResult() {
  try {
    await navigator.clipboard.writeText(copyText);
    showStatus("Copied.", "success");
  } catch {
    showStatus("The browser blocked copying. Select the result and press Ctrl + C.", "error");
  }
}

function swap() {
  const text = copyText, blob = decodedBlob, name = decodedFileName;
  const isBytes = mode === "decode" && $("textPreview").hidden;
  removeFile();
  setMode(mode === "encode" ? "decode" : "encode");
  if (isBytes) return handleFile(new File([blob], name, { type: blob.type }));
  $("input").value = text;
  convert();
}

function clearAll() {
  $("input").value = "";
  removeFile();
  clearResult();
  clearStatus();
  $("input").focus();
}

/* ---------- Helpers ---------- */

function formatName(mime) {
  return { "image/png": "PNG", "image/jpeg": "JPEG", "image/gif": "GIF", "image/webp": "WebP", "image/bmp": "BMP", "image/svg+xml": "SVG", "text/plain": "Text", "application/json": "JSON", "application/pdf": "PDF", "application/zip": "ZIP", "application/octet-stream": "Binary" }[mime] || mime;
}

function formatBytes(bytes) {
  const index = bytes ? Math.floor(Math.log(bytes) / Math.log(1024)) : 0;
  return `${(bytes / 1024 ** index).toFixed(index ? 2 : 0)} ${["bytes", "KB", "MB", "GB"][index]}`;
}

function getFileName(mime) {
  const extensions = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp", "image/bmp": "bmp", "image/svg+xml": "svg", "text/plain": "txt", "text/html": "html", "text/css": "css", "application/json": "json", "application/pdf": "pdf", "application/zip": "zip" };
  return "decoded-file." + (extensions[mime] || "bin");
}

function isMostlyPrintable(text) {
  const control = text.match(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g)?.length || 0;
  return control <= text.length * .15;
}

function bytesToHex(bytes) {
  const lines = [];
  for (let i = 0; i < bytes.length; i += 16) {
    const hex = Array.from(bytes.subarray(i, i + 16), byte => byte.toString(16).padStart(2, "0")).join(" ");
    lines.push(`${i.toString(16).padStart(8, "0")}  ${hex}`.toUpperCase());
  }
  return lines.join("\n");
}

function showResult(title, type, format, size, view) {
  $("resultTitle").textContent = title;
  $("metaType").textContent = type;
  $("metaFormat").textContent = format;
  $("metaSize").textContent = size;
  $("dimensionsItem").hidden = true;
  $("emptyResult").hidden = true;
  $("resultCard").hidden = false;
  if (innerWidth < 860) $("resultTitle").scrollIntoView({ behavior: "smooth" });
  for (const id of ["resultText", "imagePreview", "textPreview", "hexPreview"]) $(id).hidden = id !== view;
}

function clearResult() {
  $("resultTitle").textContent = "Result";
  $("resultTextarea").value = copyText = "";
  $("resultCard").hidden = true;
  $("emptyResult").hidden = false;
  decodedBlob = null;
  updateActions();
}

function updateActions() {
  $("downloadButton").disabled = $("swapButton").disabled = !decodedBlob;
  $("copyButton").disabled = !copyText;
}

function showStatus(message, tone) {
  $("status").textContent = message;
  $("status").dataset.tone = tone || "";
}

function clearStatus() {
  showStatus("Base64 is an encoding, not encryption.");
}

/* ---------- Events ---------- */

$("encodeTab").onclick = () => mode !== "encode" && setMode("encode");
$("decodeTab").onclick = () => mode !== "decode" && setMode("decode");
$("encodeTab").parentElement.addEventListener("keydown", event => {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  setMode(mode === "encode" ? "decode" : "encode");
  $(mode + "Tab").focus();
});
$("convertButton").onclick = convert;
$("copyButton").onclick = copyResult;
$("downloadButton").onclick = downloadResult;
$("swapButton").onclick = swap;
$("clearButton").onclick = clearAll;
$("removeFile").onclick = () => { removeFile(); clearResult(); clearStatus(); };
$("fileInput").onchange = event => handleFile(event.target.files[0]);
$("input").addEventListener("input", () => {
  if (attachedFile && $("input").value) removeFile(); // Text sent over from another tool.
  if (decodedBlob) showStatus(`The input changed. Press ${mode === "encode" ? "Encode" : "Decode"} to update the result.`);
});
document.querySelectorAll('input[name="outputFormat"]').forEach(radio => radio.addEventListener("change", () => decodedBlob && convert()));

const panel = $("inputPanel");
for (const type of ["dragover", "dragleave", "drop"]) {
  panel.addEventListener(type, event => {
    event.preventDefault();
    $("dropZone").classList.toggle("dragover", type === "dragover");
  });
}
panel.addEventListener("drop", event => handleFile(event.dataTransfer.files[0]));

document.addEventListener("keydown", event => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault();
    convert();
  }
});
setMode("encode");
