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
    download: document.getElementById("download-link"),
    time: document.getElementById("recording-time"),
    empty: document.getElementById("recorder-empty")
  };
  let clock = 0;

  function setStatus(text, tone = "") {
    els.status.textContent = text || "Ready.";
    els.status.dataset.tone = tone;
  }

  function formatTime(seconds) {
    return Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
  }

  function setRecording(recording) {
    els.start.hidden = recording;
    els.stop.hidden = !recording;
    els.stop.disabled = !recording;
    els.start.classList.toggle("primary", !state.result);
    els.start.querySelector("span").textContent = state.result ? "Record again" : "Start recording";
    for (const field of [els.videoDevice, els.includeAudio, els.refresh]) field.disabled = recording;
    els.audioDevice.disabled = recording || !els.includeAudio.checked;
    els.time.hidden = !recording;
    els.live.hidden = !recording;
    els.preview.hidden = recording || !state.result;
    els.empty.hidden = recording || Boolean(state.result);
    els.download.hidden = recording || !state.result;
    if (recording) els.preview.pause();
    window.clearInterval(clock);
    if (recording) {
      const startedAt = Date.now();
      els.time.textContent = "0:00";
      clock = window.setInterval(() => { els.time.textContent = formatTime((Date.now() - startedAt) / 1000); }, 250);
    }
  }

  function explainError(error) {
    const sound = els.includeAudio.checked;
    switch (error?.name) {
      case "NotAllowedError": return "The browser blocked the camera. Allow it in the address bar, then try again.";
      case "NotFoundError":
      case "OverconstrainedError": return sound ? "No camera or microphone was found. Connect one and refresh, or turn off sound." : "No camera was found. Connect one and refresh the devices.";
      case "NotReadableError": return "Another app is using the camera or microphone. Close it and try again.";
      default: return error?.message || "Recording failed. Try again.";
    }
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
    const selected = select.value;
    select.replaceChildren();
    if (devices.length === 0) {
      select.append(new Option(fallbackLabel, ""));
      return;
    }
    devices.forEach((device, index) => {
      select.append(new Option(device.label || fallbackLabel + " " + (index + 1), device.deviceId || ""));
    });
    if (devices.some(device => device.deviceId === selected)) select.value = selected;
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
      setStatus("This browser cannot record video. Try a current Chrome, Edge or Firefox.", "error");
      return;
    }
    if (state.recorder || state.starting || state.closing) return;
    state.starting = true;
    els.start.disabled = true;
    setStatus("Allow the camera to start…");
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
        setStatus(explainError(event.error), "error");
      });
      recorder.start();
      setRecording(true);
      setStatus("Recording");
      void refreshDevices();
    } catch (error) {
      stopStream();
      state.recorder = null;
      setRecording(false);
      setStatus(explainError(error), "error");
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
    if (!blob.size) {
      setRecording(false);
      setStatus("No video was captured. Record a little longer.", "error");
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
    setRecording(false);
    setStatus(`Recording ready, ${(blob.size / 1048576).toFixed(1)} MB`);
  }

  function stopRecording() {
    if (!state.recorder || state.recorder.state === "inactive") return;
    els.stop.disabled = true;
    setStatus("Saving the recording…");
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

  // Recorded WebM has no length until the player has seen its end.
  els.preview.addEventListener("loadedmetadata", () => {
    if (els.preview.duration !== Infinity) return;
    els.preview.addEventListener("timeupdate", () => { els.preview.currentTime = 0; }, { once: true });
    els.preview.currentTime = Number.MAX_SAFE_INTEGER;
  });
  els.includeAudio.addEventListener("change", () => { els.audioDevice.disabled = !els.includeAudio.checked; });
  navigator.mediaDevices?.addEventListener?.("devicechange", () => void refreshDevices());
  els.refresh.addEventListener("click", async () => {
    await refreshDevices();
    const count = [...els.videoDevice.options].filter(option => option.value).length;
    setStatus(count ? `Found ${count} camera${count === 1 ? "" : "s"}.` : "Device names appear after you allow the camera once.");
  });
  els.start.addEventListener("click", () => void startRecording());
  els.stop.addEventListener("click", stopRecording);
  setRecording(false);
  void refreshDevices();
})();
