(function () {
  const $ = id => document.getElementById(id);
  const state = { recorder: null, stream: null, sourceStreams: [], chunks: [], result: null, recordings: [], startedAt: 0, meter: null };
  const els = {
    source: $("audio-source-select"), device: $("audio-device-select"), refresh: $("refresh-devices-button"),
    start: $("start-recording-button"), stop: $("stop-recording-button"), status: $("status-output"),
    title: $("recording-title"), preview: $("recording-preview"), download: $("download-link"),
    time: $("recording-time"), list: $("recording-list"), canvas: $("level-canvas")
  };

  function setStatus(text, tone) {
    els.status.textContent = text || "Ready.";
    if (tone) els.status.dataset.tone = tone; else delete els.status.dataset.tone;
  }

  function showSource() {
    const source = els.source.value;
    $("device-field").hidden = source === "system";
    $("source-hint").hidden = source === "mic";
  }

  function setRecording(recording) {
    els.start.hidden = recording;
    els.stop.hidden = !recording;
    els.start.disabled = els.stop.disabled = false;
    for (const el of [els.source, els.device, els.refresh]) el.disabled = recording;
  }

  function formatTime(seconds) {
    const total = Math.floor(seconds), hours = Math.floor(total / 3600), two = value => String(value).padStart(2, "0");
    return (hours ? hours + ":" + two(Math.floor(total / 60) % 60) : Math.floor(total / 60)) + ":" + two(total % 60);
  }

  function getPreferredMimeType() {
    const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
    if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") return "";
    return candidates.find(type => MediaRecorder.isTypeSupported(type)) || "";
  }

  function extensionFromMimeType(mimeType) {
    const normalized = String(mimeType || "").toLowerCase();
    if (normalized.includes("ogg")) return "ogg";
    if (normalized.includes("mp4")) return "m4a";
    return "webm";
  }

  function stopStream() {
    [state.stream, ...state.sourceStreams].forEach(stream => stream?.getTracks().forEach(track => track.stop()));
    state.stream = null;
    state.sourceStreams = [];
    if (state.meter) state.meter.context.close().catch(() => {});
    state.meter = null;
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
      reader.onerror = () => reject(reader.error || new Error("Could not read recording."));
      reader.readAsDataURL(blob);
    });
  }

  async function refreshDevices() {
    const chosen = els.device.value;
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.enumerateDevices !== "function") {
      els.device.replaceChildren(new Option("Default microphone", ""));
      return;
    }
    const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
    const microphones = devices.filter(device => device.kind === "audioinput");
    els.device.replaceChildren(...microphones.map((device, index) => new Option(device.label || "Microphone " + (index + 1), device.deviceId || "")));
    if (!microphones.length) els.device.append(new Option("Default microphone", ""));
    if (microphones.some(device => device.deviceId === chosen)) els.device.value = chosen;
  }

  // Every opened stream goes into sourceStreams at once, so a cancelled second prompt still closes the first.
  async function getMicrophoneStream() {
    const deviceId = String(els.device.value || "").trim();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: deviceId ? { deviceId: { exact: deviceId } } : true, video: false });
    state.sourceStreams.push(stream);
    return stream;
  }

  async function getSystemAudioStream() {
    if (!navigator.mediaDevices.getDisplayMedia) throw new Error("This browser cannot record computer sound. Use Chrome or Edge on a computer.");
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    state.sourceStreams.push(stream);
    stream.getVideoTracks().forEach(track => track.stop());
    if (stream.getAudioTracks().length === 0) throw new Error('No sound was shared. Try again and turn on "Share audio".');
    return new MediaStream(stream.getAudioTracks());
  }

  function mixStreams(micStream, systemStream) {
    const audioContext = new AudioContext();
    const destination = audioContext.createMediaStreamDestination();
    audioContext.createMediaStreamSource(micStream).connect(destination);
    audioContext.createMediaStreamSource(systemStream).connect(destination);
    destination.stream.addEventListener("inactive", () => audioContext.close().catch(() => {}), { once: true });
    return destination.stream;
  }

  async function createRecordingStream() {
    const source = els.source.value;
    if (source === "system") return getSystemAudioStream();
    const mic = await getMicrophoneStream();
    return source === "mixed" ? mixStreams(mic, await getSystemAudioStream()) : mic;
  }

  function explain(error) {
    const name = error && error.name;
    if (name === "NotAllowedError") return els.source.value === "mic"
      ? "The microphone is blocked. Allow it in the browser's address bar, then try again."
      : "Nothing was shared. Try again and allow the request.";
    if (name === "NotFoundError" || name === "OverconstrainedError") return "No microphone found. Plug one in and press the refresh button.";
    if (name === "NotReadableError") return "The microphone is used by another program. Close it, then try again.";
    return error && error.message ? error.message : "Recording failed.";
  }

  async function startRecording() {
    if (!navigator.mediaDevices || typeof MediaRecorder === "undefined") {
      setStatus("Recording is not supported in this browser.", "error");
      return;
    }
    if (state.recorder) return;
    els.start.disabled = true;
    els.preview.pause();
    setStatus("Waiting for permission…");
    try {
      const stream = await createRecordingStream();
      const mimeType = getPreferredMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      state.stream = stream;
      state.recorder = recorder;
      state.chunks = [];
      recorder.addEventListener("dataavailable", event => {
        if (event.data && event.data.size > 0) state.chunks.push(event.data);
      });
      recorder.addEventListener("stop", () => void finishRecording(), { once: true });
      recorder.start();
      state.startedAt = performance.now();
      startMeter(stream);
      setRecording(true);
      els.stop.focus();
      setStatus("Recording");
      void refreshDevices();
    } catch (error) {
      stopStream();
      state.recorder = null;
      setRecording(false);
      setStatus(explain(error), "error");
    }
  }

  async function finishRecording() {
    const seconds = (performance.now() - state.startedAt) / 1000;
    const mimeType = state.recorder?.mimeType || getPreferredMimeType() || "audio/webm";
    const blob = new Blob(state.chunks, { type: mimeType });
    const fileName = "audio-recording-" + new Date().toISOString().replace(/[:.]/g, "-") + "." + extensionFromMimeType(mimeType);
    state.recorder = null;
    state.chunks = [];
    stopStream();
    setRecording(false);
    if (!blob.size) { setStatus("Nothing was recorded. Check the input and try again.", "error"); return; }
    const recording = { fileName, blob, mimeType, seconds, url: URL.createObjectURL(blob), dataUrl: await blobToDataUrl(blob) };
    state.recordings.unshift(recording);
    showRecording(recording);
    setStatus("Recording ready.", "success");
  }

  function showRecording(recording) {
    state.result = recording;
    const index = state.recordings.length - state.recordings.indexOf(recording);
    els.title.textContent = "Recording " + index;
    els.title.title = recording.fileName;
    els.preview.src = els.download.href = recording.url;
    els.download.download = recording.fileName;
    $("recording-result").hidden = false;
    $("list-empty").hidden = true;
    els.list.replaceChildren(...state.recordings.map((item, position) => {
      const button = document.createElement("button"), time = document.createElement("span");
      button.type = "button";
      button.setAttribute("aria-pressed", item === recording);
      time.textContent = formatTime(item.seconds);
      button.append("Recording " + (state.recordings.length - position), time);
      button.addEventListener("click", () => showRecording(item));
      return button;
    }));
    if (!state.recorder) els.time.textContent = formatTime(recording.seconds);
  }

  // Recorded files carry no length; a jump to the end makes the player find it.
  els.preview.addEventListener("loadedmetadata", () => {
    if (els.preview.duration !== Infinity) return;
    els.preview.addEventListener("durationchange", () => { els.preview.currentTime = 0; }, { once: true });
    els.preview.currentTime = 1e7;
  });

  function stopRecording() {
    if (!state.recorder) return;
    els.stop.disabled = true;
    setStatus("Finishing recording…");
    state.recorder.stop();
  }

  // --- Live level ---
  function startMeter(stream) {
    const context = new AudioContext(), analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    context.createMediaStreamSource(stream).connect(analyser);
    state.meter = { context, analyser, data: new Float32Array(analyser.fftSize), levels: [], last: 0 };
    requestAnimationFrame(drawMeter);
  }

  function drawMeter(now) {
    const meter = state.meter, canvas = els.canvas, ctx = canvas.getContext("2d");
    const ratio = devicePixelRatio || 1, width = canvas.width = Math.round(canvas.clientWidth * ratio), height = canvas.height = Math.round(canvas.clientHeight * ratio);
    if (!meter) return;
    requestAnimationFrame(drawMeter);
    els.time.textContent = formatTime((performance.now() - state.startedAt) / 1000);
    const step = 7 * ratio;
    if (now - meter.last > 45) {
      meter.last = now;
      meter.analyser.getFloatTimeDomainData(meter.data);
      let sum = 0;
      for (const value of meter.data) sum += value * value;
      meter.levels.unshift(Math.min(1, Math.sqrt(sum / meter.data.length) * 3.2));
      meter.levels.length = Math.min(meter.levels.length, Math.ceil(width / step / 2) + 1);
    }
    // New sound starts in the middle and moves out to both sides.
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--tool-accent") || "#ff8a4d";
    meter.levels.forEach((level, index) => {
      const size = Math.max(3 * ratio, level * height * .8), x = index * step;
      ctx.globalAlpha = .75 * (1 - x / width * 1.6);
      for (const side of index ? [-1, 1] : [1]) ctx.fillRect(width / 2 + side * x - 2 * ratio, (height - size) / 2, 4 * ratio, size);
    });
  }

  window.describeCurrentAssets = window.__urageToolDescribeCurrentAssets = function () {
    if (!state.result) return [];
    return [{
      kind: "audio",
      resourceKind: "audio",
      fileName: state.result.fileName,
      mimeType: state.result.mimeType,
      dataUrl: state.result.dataUrl,
      previewUrl: state.result.dataUrl,
      title: "Audio Recorder output"
    }];
  };
  window.__urageToolDescribeCurrentAsset = () => window.describeCurrentAssets()[0] || null;

  els.source.addEventListener("change", showSource);
  els.refresh.addEventListener("click", () => void refreshDevices());
  els.start.addEventListener("click", () => void startRecording());
  els.stop.addEventListener("click", stopRecording);
  navigator.mediaDevices?.addEventListener?.("devicechange", () => void refreshDevices());
  showSource();
  setRecording(false);
  void refreshDevices();
})();
