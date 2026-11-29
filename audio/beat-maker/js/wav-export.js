// Render the selected pattern or A/B chain locally with the sequencer's synth.
async function renderBeatWav(project, loops) {
  const sampleRate = 44100;
  const channelCount = 2;
  const OfflineContext = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OfflineContext) throw new Error('This browser cannot render WAV audio.');
  if (!Number.isInteger(loops) || loops < 1 || loops > 8) {
    throw new Error('Choose between one and eight loops to export.');
  }

  // BeatEngine counts party bars per pattern object. A fresh snapshot starts a new phrase
  // and keeps each pattern's arrangement independent of any live playback.
  const patterns = JSON.parse(JSON.stringify(project.patterns));
  const sequence = [];
  let name = project.activePattern;
  let duration = 0;
  for (let pass = 0; pass < loops; pass++) {
    const pattern = patterns[name];
    const stepTime = BeatEngine.secondsPerStep(pattern);
    sequence.push({ pattern, stepTime, start: duration });
    duration += pattern.steps * stepTime;
    if (project.chainMode) name = name === 'A' ? 'B' : 'A';
  }

  const frames = Math.round(duration * sampleRate);
  const context = new OfflineContext(channelCount, frames, sampleRate);
  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -18;
  compressor.knee.value = 8;
  compressor.ratio.value = 3;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.2;

  // Keep exact musical length and ease out any voice tail at the loop boundary.
  const output = context.createGain();
  const end = frames / sampleRate;
  output.gain.setValueAtTime(1, Math.max(0, end - 0.004));
  output.gain.linearRampToValueAtTime(0, end);
  compressor.connect(output);
  output.connect(context.destination);

  for (const { pattern, stepTime, start } of sequence) {
    for (let step = 0; step < pattern.steps; step++) {
      const time = start + step * stepTime + BeatEngine.swingDelay(pattern, step);
      BeatEngine.playStep(context, compressor, pattern, step, time);
    }
  }

  return encodeBeatWav(await context.startRendering());
}

function encodeBeatWav(buffer) {
  const bytesPerSample = 2;
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, channel) => buffer.getChannelData(channel));
  const bytesPerFrame = channels.length * bytesPerSample;
  const dataLength = buffer.length * bytesPerFrame;
  const headerLength = 44;
  const data = new ArrayBuffer(headerLength + dataLength);
  const view = new DataView(data);
  const writeTag = (offset, tag) => {
    for (let i = 0; i < tag.length; i++) view.setUint8(offset + i, tag.charCodeAt(i));
  };

  writeTag(0, 'RIFF');
  view.setUint32(4, data.byteLength - 8, true);
  writeTag(8, 'WAVE');
  writeTag(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // Linear PCM.
  view.setUint16(22, channels.length, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * bytesPerFrame, true);
  view.setUint16(32, bytesPerFrame, true);
  view.setUint16(34, bytesPerSample * 8, true);
  writeTag(36, 'data');
  view.setUint32(40, dataLength, true);

  let offset = headerLength;
  for (let frame = 0; frame < buffer.length; frame++) {
    for (const channel of channels) {
      const sample = Math.max(-1, Math.min(1, channel[frame]));
      view.setInt16(offset, sample * (sample < 0 ? 0x8000 : 0x7fff), true);
      offset += bytesPerSample;
    }
  }
  return new Blob([data], { type: 'audio/wav' });
}
