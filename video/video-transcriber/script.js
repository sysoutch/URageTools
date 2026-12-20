const els = {
  serverUrl: document.getElementById("serverUrl"),
  outputNodeId: document.getElementById("outputNodeId"),
  audioInputNodeId: document.getElementById("audioInputNodeId"),
  audioInputField: document.getElementById("audioInputField"),
  workflowJson: document.getElementById("workflowJson"),
  dropzone: document.getElementById("dropzone"),
  fileInput: document.getElementById("fileInput"),
  fileLabel: document.getElementById("fileLabel"),
  extractAudioBtn: document.getElementById("extractAudioBtn"),
  transcribeBtn: document.getElementById("transcribeBtn"),
  downloadAudioBtn: document.getElementById("downloadAudioBtn"),
  copyBtn: document.getElementById("copyBtn"),
  downloadTxtBtn: document.getElementById("downloadTxtBtn"),
  progress: document.getElementById("progress"),
  log: document.getElementById("log"),
  transcript: document.getElementById("transcript"),
  fileMeta: document.getElementById("fileMeta"),
  status: document.getElementById("statusLine"),
  logPanel: document.getElementById("logPanel"),
  audioPanel: document.getElementById("audioPanel"),
  audioPreview: document.getElementById("audioPreview")
};
const settingsKey = "urage:video-transcriber:settings";
const settingFields = ["serverUrl", "outputNodeId", "audioInputNodeId", "audioInputField", "workflowJson"];

let selectedFile = null;
let extractedAudioBlob = null;
let extractedAudioName = "audio.wav";
let extractedAudioObjectUrl = "";
let busy = false;
const clientId = crypto.randomUUID();

function showStatus(message, type = "") {
  els.status.textContent = message;
  els.status.dataset.tone = type === "ok" ? "success" : type;
}

function log(message, type = "") {
  showStatus(message, type);
  els.log.textContent += (els.log.textContent ? "\n" : "") + (type === "error" ? "Error: " : "") + message;
  els.log.scrollTop = els.log.scrollHeight;
}

function resetLog(message, type = "") {
  els.log.textContent = message;
  showStatus(message, type);
}

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(settingsKey)) || {};
    for (const name of settingFields) if (typeof saved[name] === "string") els[name].value = saved[name];
  } catch {}
}

function saveSettings() {
  try {
    localStorage.setItem(settingsKey, JSON.stringify(Object.fromEntries(settingFields.map(name => [name, els[name].value]))));
  } catch {}
}

// Requests to ComfyUI, with a useful message when the server is off or blocks this page.
async function comfyFetch(path, options) {
  const server = normalizeServerUrl();
  if (!/^https?:\/\//i.test(server)) throw new Error("Enter the ComfyUI server address, starting with http:// or https://.");
  try {
    return await fetch(server + path, options);
  } catch {
    throw new Error(`ComfyUI does not answer at ${server}. Start it with --enable-cors-header and check the address.`);
  }
}

function setProgress(value) { els.progress.value = Math.max(0, Math.min(100, value)); }
function normalizeServerUrl() { return els.serverUrl.value.trim().replace(/\/$/, ""); }

function setFile(file) {
  selectedFile = file;
  extractedAudioBlob = null;
  if (extractedAudioObjectUrl) URL.revokeObjectURL(extractedAudioObjectUrl);
  extractedAudioObjectUrl = "";
  els.audioPanel.hidden = true;
  els.audioPreview.removeAttribute("src");
  els.fileLabel.textContent = file ? file.name : "Drop or choose a video";
  els.fileMeta.textContent = file ? `${formatBytes(file.size)}. Choose another to replace it.` : "MP4 or WebM with sound";
  els.extractAudioBtn.disabled = !file;
  els.transcribeBtn.disabled = !file;
  els.downloadAudioBtn.disabled = true;
  els.copyBtn.disabled = true;
  els.downloadTxtBtn.disabled = true;
  els.transcript.value = "";
  setProgress(0);
  resetLog(file ? "Ready. Extract the sound or transcribe the video." : "Choose a video to start.");
}

function formatBytes(bytes) {
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++; }
  return `${value.toFixed(value >= 10 || unit === 0 ? 0 : 1)} ${units[unit]}`;
}

async function extractAudio(file) {
  if (extractedAudioBlob) {
    log("Using the sound extracted before.");
    return extractedAudioBlob;
  }

  if (!window.AudioContext && !window.webkitAudioContext) {
    throw new Error("This browser cannot read sound from videos. Use a current Chrome, Edge, Firefox or Safari.");
  }

  setProgress(8);
  log("Reading the video…");
  const arrayBuffer = await file.arrayBuffer();

  setProgress(22);
  log("Decoding the sound…");
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  const audioContext = new AudioContextClass();
  let decodedBuffer;
  try {
    decodedBuffer = await audioContext.decodeAudioData(arrayBuffer);
  } catch {
    throw new Error("No sound could be read from this video. Try another MP4 or WebM that has an audio track.");
  } finally {
    await audioContext.close().catch(() => {});
  }

  setProgress(55);
  log("Converting to mono 16 kHz WAV…");
  const wavBuffer = audioBufferToMonoWav(decodedBuffer, 16000);
  extractedAudioName = safeFileName(file.name || "input.mp4").replace(/\.[^.]+$/, "") + ".wav";
  extractedAudioBlob = new Blob([wavBuffer], { type: "audio/wav" });
  extractedAudioObjectUrl = URL.createObjectURL(extractedAudioBlob);
  els.downloadAudioBtn.disabled = false;
  els.audioPreview.src = extractedAudioObjectUrl;
  els.audioPanel.hidden = false;
  log(`Sound extracted: ${extractedAudioName}, ${formatBytes(extractedAudioBlob.size)}`, "ok");
  return extractedAudioBlob;
}

function audioBufferToMonoWav(audioBuffer, targetSampleRate = 16000) {
  const numberOfChannels = audioBuffer.numberOfChannels;
  const sourceSampleRate = audioBuffer.sampleRate;
  const sourceLength = audioBuffer.length;
  const targetLength = Math.max(1, Math.round(sourceLength * targetSampleRate / sourceSampleRate));
  const mono = new Float32Array(targetLength);

  for (let i = 0; i < targetLength; i++) {
    const sourcePos = i * sourceSampleRate / targetSampleRate;
    const i0 = Math.floor(sourcePos);
    const i1 = Math.min(i0 + 1, sourceLength - 1);
    const frac = sourcePos - i0;
    let sample = 0;

    for (let ch = 0; ch < numberOfChannels; ch++) {
      const data = audioBuffer.getChannelData(ch);
      sample += data[i0] * (1 - frac) + data[i1] * frac;
    }
    mono[i] = sample / numberOfChannels;
  }

  return encodeWavPCM16(mono, targetSampleRate);
}

function encodeWavPCM16(samples, sampleRate) {
  const bytesPerSample = 2;
  const channels = 1;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeString(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, "WAVE");
  writeString(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * bytesPerSample, true);
  view.setUint16(32, channels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (const sample of samples) {
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }
  return buffer;
}

function writeString(view, offset, string) {
  for (let i = 0; i < string.length; i++) view.setUint8(offset + i, string.charCodeAt(i));
}

function safeFileName(name) { return name.replace(/[^a-z0-9._-]+/gi, "_"); }

async function uploadAudioToComfy(audioBlob) {
  const form = new FormData();
  form.append("image", audioBlob, extractedAudioName);
  form.append("type", "input");
  form.append("overwrite", "true");

  setProgress(62);
  log("Sending the sound to ComfyUI…");
  const res = await comfyFetch("/upload/image", { method: "POST", body: form });
  if (!res.ok) throw new Error(`ComfyUI refused the sound file (error ${res.status}). ${await res.text()}`);
  const json = await res.json();
  const uploadedName = json.name || extractedAudioName;
  setProgress(72);
  log(`Uploaded as ${uploadedName}.`);
  return uploadedName;
}

function readWorkflow() {
  let workflow;
  try { workflow = JSON.parse(els.workflowJson.value); }
  catch (err) { throw new Error(`The workflow is not valid JSON: ${err.message}`); }

  const nodeId = els.audioInputNodeId.value.trim();
  const field = els.audioInputField.value.trim();
  if (!workflow || !Object.hasOwn(workflow, nodeId) || typeof workflow[nodeId] !== "object" || !workflow[nodeId] || !field) {
    throw new Error(`The workflow has no node ${nodeId || "(empty)"}, or the audio field is empty. Check the ComfyUI connection.`);
  }
  return { workflow, nodeId, field };
}

function buildPrompt({ workflow, nodeId, field }, audioName) {
  workflow[nodeId].inputs = { ...workflow[nodeId].inputs, [field]: audioName };
  return JSON.parse(JSON.stringify(workflow), (key, value) => {
    return typeof value === "string" ? value.replaceAll("__AUDIO_FILENAME__", () => audioName) : value;
  });
}

async function queuePrompt(prompt) {
  log("Starting the workflow…");
  const res = await comfyFetch("/prompt", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt, client_id: clientId })
  });
  if (!res.ok) throw new Error(`ComfyUI refused the workflow (error ${res.status}). ${await res.text()}`);
  const json = await res.json();
  if (!json.prompt_id) throw new Error("ComfyUI did not accept the workflow. Check it in ComfyUI.");
  setProgress(80);
  log(`Workflow queued as ${json.prompt_id}.`);
  return json.prompt_id;
}

async function pollHistory(promptId) {
  log("Waiting for ComfyUI to finish…");
  const startedAt = Date.now();
  const timeoutMs = 30 * 60 * 1000;

  while (Date.now() - startedAt < timeoutMs) {
    const res = await comfyFetch(`/history/${promptId}`);
    if (!res.ok) throw new Error(`ComfyUI stopped answering (error ${res.status}).`);
    const history = await res.json();
    if (history[promptId]) {
      setProgress(94);
      if (history[promptId].status?.status_str === "error") throw new Error("The workflow failed in ComfyUI. Its console shows the reason.");
      log("ComfyUI is done.");
      return history[promptId];
    }
    await sleep(1500);
  }
  throw new Error("ComfyUI did not finish within 30 minutes.");
}

async function extractTranscriptFromHistory(item) {
  const outputNodeId = els.outputNodeId.value.trim();
  const outputs = item.outputs || {};
  const output = outputs[outputNodeId];
  if (!output) {
    const available = Object.keys(outputs).join(", ") || "none";
    throw new Error(`Node ${outputNodeId || "(empty)"} has no output. Nodes with output: ${available}.`);
  }

  const directText = findTextDeep(output);
  if (directText) return directText;

  const fileRef = findTextFileRef(output);
  if (fileRef) return await fetchComfyTextFile(fileRef);

  throw new Error(`Node ${outputNodeId} returned no text.`);
}

function findTextDeep(value) {
  if (typeof value === "string" && value.trim()) return value;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findTextDeep(item);
      if (found) return found;
    }
  }
  if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if (["text", "transcript", "result", "caption", "output"].includes(key.toLowerCase())) {
        const found = findTextDeep(item);
        if (found) return found;
      }
    }
  }
  return "";
}

function findTextFileRef(value) {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findTextFileRef(item);
      if (found) return found;
    }
  }
  if (value && typeof value === "object") {
    const filename = value.filename || value.name;
    if (filename && /\.(txt|json|srt|vtt)$/i.test(filename)) {
      return { filename, subfolder: value.subfolder || "", type: value.type || "output" };
    }
    for (const item of Object.values(value)) {
      const found = findTextFileRef(item);
      if (found) return found;
    }
  }
  return null;
}

async function fetchComfyTextFile(fileRef) {
  const params = new URLSearchParams({
    filename: fileRef.filename,
    subfolder: fileRef.subfolder || "",
    type: fileRef.type || "output"
  });
  const res = await comfyFetch(`/view?${params}`);
  if (!res.ok) throw new Error(`The transcript file could not be loaded (error ${res.status}).`);
  return await res.text();
}

function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

els.fileInput.addEventListener("change", event => {
  const file = event.target.files?.[0];
  if (file) validateAndSetFile(file);
  event.target.value = "";
});

["dragenter", "dragover"].forEach(name => {
  els.dropzone.addEventListener(name, event => {
    event.preventDefault();
    els.dropzone.classList.add("dragover");
  });
});

["dragleave", "drop"].forEach(name => {
  els.dropzone.addEventListener(name, event => {
    event.preventDefault();
    els.dropzone.classList.remove("dragover");
  });
});

els.dropzone.addEventListener("drop", event => {
  const file = event.dataTransfer.files?.[0];
  if (file) validateAndSetFile(file);
});

function validateAndSetFile(file) {
  if (busy) return;
  if (!/^video\/(?:mp4|webm)$/i.test(file.type) && !/\.(mp4|webm)$/i.test(file.name)) {
    showStatus(`${file.name} is not an MP4 or WebM video.`, "error");
    return;
  }
  setFile(file);
}

function setBusy(nextBusy) {
  busy = nextBusy;
  for (const field of [els.fileInput, els.serverUrl, els.outputNodeId, els.audioInputNodeId, els.audioInputField, els.workflowJson]) {
    field.disabled = busy;
  }
  els.extractAudioBtn.disabled = busy || !selectedFile;
  els.transcribeBtn.disabled = busy || !selectedFile;
}

function updateTextButtons() {
  els.copyBtn.disabled = els.downloadTxtBtn.disabled = !els.transcript.value.trim();
}

els.extractAudioBtn.addEventListener("click", async () => {
  if (!selectedFile || busy) return;
  setBusy(true);
  resetLog("Reading the video…");
  setProgress(1);
  try {
    await extractAudio(selectedFile);
    setProgress(100);
  } catch (err) {
    setProgress(0);
    log(err.message || String(err), "error");
    els.status.scrollIntoView({ block: "nearest" });
  } finally {
    setBusy(false);
  }
});

els.transcribeBtn.addEventListener("click", async () => {
  if (!selectedFile || busy) return;
  setBusy(true);
  els.copyBtn.disabled = true;
  els.downloadTxtBtn.disabled = true;
  els.transcript.value = "";
  resetLog("Starting…");
  setProgress(1);

  try {
    const workflow = readWorkflow();
    const audio = await extractAudio(selectedFile);
    const uploadedAudioName = await uploadAudioToComfy(audio);
    const prompt = buildPrompt(workflow, uploadedAudioName);
    const promptId = await queuePrompt(prompt);
    const historyItem = await pollHistory(promptId);
    const transcript = await extractTranscriptFromHistory(historyItem);

    els.transcript.value = transcript.trim();
    updateTextButtons();
    setProgress(100);
    log("The transcript is ready.", "ok");
    document.querySelector(".tool-stage").scrollIntoView({ block: "nearest" });
  } catch (err) {
    setProgress(0);
    log(err.message || String(err), "error");
    els.status.scrollIntoView({ block: "nearest" });
  } finally {
    setBusy(false);
  }
});

els.downloadAudioBtn.addEventListener("click", () => {
  if (extractedAudioBlob) downloadBlob(extractedAudioBlob, extractedAudioName);
});

els.transcript.addEventListener("input", updateTextButtons);
for (const name of settingFields) els[name].addEventListener("change", saveSettings);
loadSettings();

els.copyBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(els.transcript.value);
    log("Transcript copied.", "ok");
  } catch {
    els.transcript.focus();
    els.transcript.select();
    log("The browser blocked copying. The text is selected, press Ctrl+C.");
  }
});

els.downloadTxtBtn.addEventListener("click", () => {
  const blob = new Blob([els.transcript.value], { type: "text/plain;charset=utf-8" });
  downloadBlob(blob, "transcript.txt");
});

function describeCurrentAssets() {
  const assets = [];
  if (els.transcript.value.trim()) {
    assets.push({
      kind: "text",
      title: "Video transcript",
      fileName: "transcript.txt",
      mimeType: "text/plain",
      textContent: els.transcript.value.trim(),
      metadata: { sourceTool: "video-transcriber", resourceFormat: "transcript" }
    });
  }
  if (extractedAudioBlob) {
    assets.push({
      kind: "audio",
      title: "Extracted mono audio",
      fileName: extractedAudioName,
      mimeType: "audio/wav",
      sourceUrl: extractedAudioObjectUrl,
      metadata: { sourceTool: "video-transcriber", resourceFormat: "wav-16khz-mono" }
    });
  }
  return assets;
}

window.describeCurrentAssets = describeCurrentAssets;
window.__urageToolDescribeCurrentAssets = describeCurrentAssets;
window.__urageToolDescribeCurrentAsset = () => describeCurrentAssets()[0] || null;
