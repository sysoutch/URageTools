import { createZipBlob } from '../../shared/libs/zip.js';

const frameLimit = 480;
const pixelLimit = 120_000_000;

function waitForVideo(video, event) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error('The browser could not read a video frame.')), 12_000);
    const ready = () => finish();
    const failed = () => finish(new DOMException('This video format is unavailable in the browser.', 'NotSupportedError'));
    function finish(error) {
      clearTimeout(timer);
      video.removeEventListener(event, ready);
      video.removeEventListener('error', failed);
      if (error) reject(error);
      else resolve();
    }
    video.addEventListener(event, ready, { once: true });
    video.addEventListener('error', failed, { once: true });
  });
}

async function seekVideo(video, seconds) {
  if (Math.abs(video.currentTime - seconds) < 0.0001) return;
  const ready = waitForVideo(video, 'seeked');
  video.currentTime = seconds;
  await ready;
}

async function readVideo(blob, step, writeFrame) {
  const video = document.createElement('video');
  const url = URL.createObjectURL(blob);
  video.preload = 'auto';
  video.muted = true;
  video.playsInline = true;
  try {
    const ready = waitForVideo(video, 'loadeddata');
    video.src = url;
    await ready;
    if (video.duration === Infinity) await seekVideo(video, Number.MAX_SAFE_INTEGER);
    const duration = video.duration * 1000;
    if (!Number.isFinite(duration) || duration <= 0) {
      throw new DOMException('The browser could not determine the clip length.', 'NotSupportedError');
    }
    const count = Math.ceil(duration / step);
    if (count > frameLimit) throw new Error('This clip has too many frames for the browser. Lower the frames per second or use a shorter clip.');
    for (let frame = 0; frame < count; frame++) {
      const ms = frame * step;
      await seekVideo(video, ms / 1000);
      await writeFrame(video, video.videoWidth, video.videoHeight, Math.min(step, duration - ms));
    }
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

async function readGif(blob, step, writeFrame) {
  if (!window.ImageDecoder || !await ImageDecoder.isTypeSupported('image/gif')) {
    throw new DOMException('This browser cannot decode animated GIFs.', 'NotSupportedError');
  }
  const decoder = new ImageDecoder({ type: 'image/gif', data: await blob.arrayBuffer() });
  try {
    await decoder.tracks.ready;
    const frameCount = decoder.tracks.selectedTrack.frameCount;
    let frameEnd = 0;
    let samples = 0;
    for (let index = 0; index < frameCount; index++) {
      const { image } = await decoder.decode({ frameIndex: index });
      try {
        frameEnd += image.duration > 0 ? image.duration / 1000 : step;
        while (samples * step < frameEnd) {
          await writeFrame(image, image.displayWidth, image.displayHeight, step);
          samples++;
        }
      } finally {
        image.close();
      }
    }
  } finally {
    decoder.close();
  }
}

function toPng(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not encode a PNG frame.')), 'image/png');
  });
}

export async function convertInBrowser(blob, { mode, sourceFileName, fps, width, onProgress }) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const isGif = mode === 'video-to-gif';
  if (isGif && !window.gifenc) await import('../../art/image-to-ascii/gifenc.js');
  const encoder = isGif ? window.gifenc.GIFEncoder() : null;
  const pngs = [];
  const step = 1000 / fps;
  let frames = 0;
  let sampledPixels = 0;

  async function writeFrame(image, sourceWidth, sourceHeight, delay) {
    const height = Math.max(1, Math.round(sourceHeight * width / sourceWidth));
    sampledPixels += width * height;
    if (frames >= frameLimit || sampledPixels > pixelLimit || height > 4096) {
      throw new Error('This conversion is too large for the browser. Lower the frames per second or the width, or use a shorter clip.');
    }
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    context.clearRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    if (encoder) {
      const rgba = context.getImageData(0, 0, width, height).data;
      const palette = window.gifenc.quantize(rgba, 256, { format: 'rgba4444', oneBitAlpha: true });
      const indexed = window.gifenc.applyPalette(rgba, palette, 'rgba4444');
      const transparentIndex = palette.findIndex(color => color[3] === 0);
      encoder.writeFrame(indexed, width, height, { palette, delay, transparent: transparentIndex >= 0, transparentIndex, dispose: 2 });
      if (frames % 4 === 0) await new Promise(resolve => setTimeout(resolve, 0));
    } else {
      pngs.push(await toPng(canvas));
    }
    frames++;
    onProgress(frames);
  }

  if (blob.type === 'image/gif' || /\.gif$/i.test(sourceFileName)) await readGif(blob, step, writeFrame);
  else await readVideo(blob, step, writeFrame);
  if (!frames) throw new Error('No frames could be read from the source.');
  const name = sourceFileName.replace(/\.[^.]+$/, '') || 'converted';
  if (encoder) {
    encoder.finish();
    const resultUrl = URL.createObjectURL(new Blob([encoder.bytes()], { type: 'image/gif' }));
    return { mode, sourceFileName, resultUrl, resultFileName: name + '.gif', localUrls: [resultUrl] };
  }

  const entries = Object.fromEntries(pngs.map((png, index) => [
    'frame-' + String(index + 1).padStart(4, '0') + '.png', png
  ]));
  const archiveUrl = URL.createObjectURL(await createZipBlob(entries));
  const frameUrls = pngs.map(png => URL.createObjectURL(png));
  return { mode, sourceFileName, frameUrls, archiveUrl, archiveFileName: name + '-frames.zip', localUrls: [archiveUrl, ...frameUrls] };
}
