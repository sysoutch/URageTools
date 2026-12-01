(function () {
  const state = {
    recorder: null,
    stream: null,
    chunks: [],
    result: null,
    starting: false,
    closing: false
  };
  const els = {
    videoDevice: document.getElementById("video-device-select"),
    audioDevice: document.getElementById("audio-device-select"),
    includeAudio: document.getElementById("include-audio-toggle"),
    refresh: document.getElementById("refresh-devices-button"),
    start: document.getElementById("start-recording-button"),
    stop: document.getElementById("stop-recording-button"),
    status: document.getElementById("status-output"),
    live: document.getElementById("live-preview"),
    title: document.getElementById("recording-title"),
    preview: document.getElementById("recording-preview"),
    download: document.getElementById("download-link")
  };

  function setStatus(text) {
    els.status.textContent = text || "Ready.";
  }

  function setRecording(recording) {
    els.start.classList.toggle("hidden", recording);
    els.stop.classList.toggle("hidden", !recording);
    els.stop.disabled = !recording;
  }

  function getPreferredMimeType() {
    const candidates = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];
    if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") return "";
    return candidates.find(type => MediaRecorder.isTypeSupported(type)) || "";
  }

  function extensionFromMimeType(mimeType) {
    return String(mimeType || "").toLowerCase().includes("mp4") ? "mp4" : "webm";
  }

  function stopStream() {
    if (state.stream) state.stream.getTracks().forEach(track => track.stop());
    state.stream = null;
    els.live.srcObject = null;
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
      reader.onerror = () => reject(reader.error || new Error("Could not read recording."));
      reader.readAsDataURL(blob);
    });
  }

  function fillSelect(select, devices, fallbackLabel) {
    select.innerHTML = "";
    if (devices.length === 0) {
      select.append(new Option(fallbackLabel, ""));
      return;
    }
    devices.forEach((device, index) => {
      select.append(new Option(device.label || fallbackLabel + " " + (index + 1), device.deviceId || ""));
    });
  }

  async function refreshDevices() {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.enumerateDevices !== "function") {
      fillSelect(els.videoDevice, [], "Default camera");
      fillSelect(els.audioDevice, [], "Default microphone");
      return;
    }
    const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
    fillSelect(els.videoDevice, devices.filter(device => device.kind === "videoinput"), "Default camera");
    fillSelect(els.audioDevice, devices.filter(device => device.kind === "audioinput"), "Default microphone");
  }

  function buildMediaConstraints() {
    const videoDeviceId = String(els.videoDevice.value || "").trim();
    const audioDeviceId = String(els.audioDevice.value || "").trim();
    return {
      video: videoDeviceId ? { deviceId: { exact: videoDeviceId } } : true,
      audio: els.includeAudio.checked ? (audioDeviceId ? { deviceId: { exact: audioDeviceId } } : true) : false
    };
  }

  async function startRecording() {
    if (!navigator.mediaDevices || typeof MediaRecorder === "undefined") {
      setStatus("Video recording is not supported in this browser.");
      return;
    }
    if (state.recorder || state.starting || state.closing) return;
    state.starting = true;
    els.start.disabled = true;
    setStatus("Waiting for camera access…");
    try {
      const stream = await navigator.mediaDevices.getUserMedia(buildMediaConstraints());
      state.stream = stream;
      if (state.closing) {
        stopStream();
        return;
      }
      const mimeType = getPreferredMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      state.recorder = recorder;
      state.chunks = [];
      els.live.srcObject = stream;
      recorder.addEventListener("dataavailable", event => {
        if (event.data && event.data.size > 0) state.chunks.push(event.data);
      });
      recorder.addEventListener("stop", () => {
        if (state.recorder === recorder) finishRecording(recorder.mimeType);
      }, { once: true });
      recorder.addEventListener("error", event => {
        if (state.recorder !== recorder) return;
        state.recorder = null;
        state.chunks = [];
        stopStream();
        setRecording(false);
        setStatus(event.error?.message || "Recording failed.");
      });
      recorder.start();
      setRecording(true);
      setStatus("Recording webcam...");
    } catch (error) {
      stopStream();
      state.recorder = null;
      setRecording(false);
      setStatus(error && error.message ? error.message : "Recording failed.");
    } finally {
      state.starting = false;
      els.start.disabled = false;
    }
  }

  function finishRecording(recordedType) {
    const mimeType = recordedType || getPreferredMimeType() || "video/webm";
    const blob = new Blob(state.chunks, { type: mimeType });
    state.recorder = null;
    state.chunks = [];
    stopStream();
    setRecording(false);
    if (!blob.size) {
      setStatus("No video was captured. Try a longer recording.");
      return;
    }
    const extension = extensionFromMimeType(mimeType);
    const fileName = "video-recording-" + new Date().toISOString().replace(/[:.]/g, "-") + "." + extension;
    const objectUrl = URL.createObjectURL(blob);
    if (state.result) URL.revokeObjectURL(state.result.objectUrl);
    state.result = { fileName, objectUrl, blob, mimeType };
    els.title.textContent = fileName;
    els.preview.src = objectUrl;
    els.download.href = objectUrl;
    els.download.download = fileName;
    els.download.classList.remove("hidden");
    setStatus("Recording ready.");
  }

  function stopRecording() {
    if (!state.recorder || state.recorder.state === "inactive") return;
    els.stop.disabled = true;
    setStatus("Finishing recording...");
    state.recorder.stop();
  }

  window.__urageToolDescribeCurrentAssets = async function () {
    const result = state.result;
    if (!result) return [];
    const dataUrl = await blobToDataUrl(result.blob);
    return [{
      kind: "video",
      resourceKind: "video",
      fileName: result.fileName,
      mimeType: result.mimeType,
      dataUrl,
      previewUrl: dataUrl,
      title: "Video Recorder output"
    }];
  };
  window.describeCurrentAssets = window.__urageToolDescribeCurrentAssets;
  window.addEventListener("pagehide", event => {
    state.closing = true;
    state.recorder = null;
    state.chunks = [];
    stopStream();
    setRecording(false);
    if (!event.persisted && state.result) URL.revokeObjectURL(state.result.objectUrl);
  });
  window.addEventListener("pageshow", event => {
    if (!event.persisted) return;
    state.closing = false;
    setStatus(state.result ? "Recording ready." : "Ready.");
  });

  els.refresh.addEventListener("click", () => void refreshDevices());
  els.start.addEventListener("click", () => void startRecording());
  els.stop.addEventListener("click", stopRecording);
  setRecording(false);
  void refreshDevices();
})();
