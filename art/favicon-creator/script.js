const fileInput = document.getElementById('fileInput');
const status = document.getElementById('status');
const downloadButton = document.getElementById('dlBtn');
let bundle = null;
let generation = 0;
let generatedIcons = [];
let previewUrls = [];
const $ = id => document.getElementById(id);

function setStatus(text, tone = '') {
    status.textContent = text;
    status.dataset.tone = tone;
}

if (window.registerDashboardThemeSync) window.registerDashboardThemeSync();

async function loadImageSource(source) {
    if (!source) throw new Error('No image source was provided.');
    const revision = ++generation;
    setStatus('Making the icons…');
    downloadButton.disabled = true;
    try {
        const image = new Image();
        image.src = source;
        await image.decode();
        if (revision !== generation) return;
        await processImages(image, revision);
    } catch (error) {
        if (revision !== generation) return;
        setStatus('This file could not be read as an image. Try a PNG, JPEG, WebP or SVG.', 'error');
        throw error;
    } finally {
        if (revision === generation) downloadButton.disabled = !bundle;
    }
}

function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read generated file.'));
        reader.readAsDataURL(blob);
    });
}

async function describeCurrentAssets() {
    if (!generatedIcons.length) return [];
    const descriptors = [];
    for (const item of generatedIcons) {
        if (!item || !item.blob) continue;
        const dataUrl = await blobToDataUrl(item.blob);
        descriptors.push({
            kind: 'image',
            title: item.name,
            fileName: item.name,
            mimeType: 'image/png',
            dataUrl,
            sourceUrl: dataUrl,
            previewKind: 'image',
            previewUrl: dataUrl,
            metadata: {
                inferenceSource: 'favicon-creator',
                outputType: 'icon'
            }
        });
    }
    if (bundle) {
        const zipDataUrl = await blobToDataUrl(bundle);
        descriptors.unshift({
            kind: 'file',
            title: 'urage-favicon-bundle.zip',
            fileName: 'urage-favicon-bundle.zip',
            mimeType: 'application/zip',
            dataUrl: zipDataUrl,
            sourceUrl: zipDataUrl,
            previewKind: descriptors[0]?.previewKind || 'file',
            previewUrl: descriptors[0]?.previewUrl || '',
            metadata: {
                inferenceSource: 'favicon-creator',
                outputType: 'bundle',
                iconCount: generatedIcons.length
            }
        });
    }
    return descriptors;
}

function loadFile(file) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    loadImageSource(url).catch(() => {}).finally(() => URL.revokeObjectURL(url));
}

fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    loadFile(file);
});
document.addEventListener('dragover', event => {
    event.preventDefault();
    document.body.classList.add('dragging');
});
document.addEventListener('dragleave', event => {
    if (!event.relatedTarget) document.body.classList.remove('dragging');
});
document.addEventListener('drop', event => {
    event.preventDefault();
    document.body.classList.remove('dragging');
    loadFile(event.dataTransfer.files[0]);
});
document.addEventListener('paste', event => loadFile(event.clipboardData.files[0]));

async function processImages(img, revision) {
    const icons = [];
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const sizes = [
        { n: 'favicon-16x16.png', s: 16, preview: '.p16' },
        { n: 'favicon-32x32.png', s: 32, preview: '#p32' },
        { n: 'apple-touch-icon.png', s: 180, preview: '#p180' },
        { n: 'android-chrome-192x192.png', s: 192, preview: '#p192' },
        { n: 'android-chrome-512x512.png', s: 512, preview: '#p512' }
    ];

    for (const item of sizes) {
        canvas.width = item.s;
        canvas.height = item.s;
        ctx.clearRect(0, 0, item.s, item.s);

        // Use high quality image rendering
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        // Calculate crop area to center the image
        const imgSize = Math.min(img.width, img.height);
        const startX = (img.width - imgSize) / 2;
        const startY = (img.height - imgSize) / 2;

        // For small sizes, we'll use a 4x larger canvas for rendering to improve quality
        if (item.s <= 32) {
            // Create a high-resolution canvas for small favicons
            const scale = 4;
            const highResCanvas = document.createElement('canvas');
            const highResCtx = highResCanvas.getContext('2d');
            highResCanvas.width = item.s * scale;
            highResCanvas.height = item.s * scale;

            // Set high quality rendering for the high-res canvas
            highResCtx.imageSmoothingEnabled = true;
            highResCtx.imageSmoothingQuality = 'high';

            // Draw the cropped image to the high-res canvas
            highResCtx.drawImage(img, startX, startY, imgSize, imgSize, 0, 0, highResCanvas.width, highResCanvas.height);

            // Draw the high-res image to the low-res canvas with high quality
            ctx.drawImage(highResCanvas, 0, 0, highResCanvas.width, highResCanvas.height, 0, 0, item.s, item.s);
        } else {
            // For larger sizes, maintain aspect ratio and center the image
            ctx.drawImage(img, startX, startY, imgSize, imgSize, 0, 0, item.s, item.s);
        }

        // Convert canvas to blob
        const blob = await new Promise(res => canvas.toBlob(res, 'image/png', 1.0));
        if (!blob) throw new Error('PNG encoding failed.');
        icons.push({ name: item.n, blob, preview: item.preview });
    }

    if (revision !== generation) return;
    generatedIcons = icons;
    await buildBundle();
    previewUrls.forEach(url => URL.revokeObjectURL(url));
    previewUrls = icons.map(({ preview, blob }) => {
        const url = URL.createObjectURL(blob);
        document.querySelectorAll(preview).forEach(node => { node.src = url; });
        return url;
    });
    $('emptyState').hidden = true;
    $('previewGrid').hidden = false;
    const cropped = img.width === img.height ? '' : ' The icons use the middle square of your picture.';
    const small = Math.min(img.width, img.height) < 512 ? ` It is only ${img.width} × ${img.height} px, so the big icons may look soft.` : '';
    setStatus(`The icons are ready.${cropped}${small}`, 'success');
}

async function buildBundle() {
    const icons = generatedIcons;
    const zip = new ZipWriter();
    for (const { name, blob } of icons) zip.add('icons/' + name, new Uint8Array(await blob.arrayBuffer()));
    const name = $('siteName').value.trim() || 'My site';
    const manifest = {
        name,
        short_name: $('siteShortName').value.trim() || name,
        icons: [192, 512].map(size => ({ src: `icons/android-chrome-${size}x${size}.png`, sizes: `${size}x${size}`, type: 'image/png' })),
        theme_color: $('themeColor').value,
        background_color: $('backgroundColor').value,
        display: 'standalone'
    };
    zip.add('site.webmanifest', new TextEncoder().encode(JSON.stringify(manifest, null, 2)));
    if (icons === generatedIcons) bundle = zip.finish();
}

['siteName', 'siteShortName', 'themeColor', 'backgroundColor'].forEach(id => $(id).addEventListener('input', () => {
    document.querySelectorAll('.fav-site').forEach(node => { node.textContent = $('siteName').value.trim() || 'My site'; });
    if (generatedIcons.length) buildBundle();
}));

async function downloadBundle() {
    if (!generatedIcons.length) return;
    await buildBundle();
    const link = document.createElement('a');
    const url = URL.createObjectURL(bundle);
    link.href = url;
    link.download = 'urage-favicon-bundle.zip';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus('Downloaded. Put the contents of the ZIP in the main folder of your website.', 'success');
}
downloadButton.addEventListener('click', downloadBundle);

$('copyCode').addEventListener('click', async () => {
    const code = $('codeSnippet');
    try {
        await navigator.clipboard.writeText(code.textContent);
    } catch {
        getSelection().selectAllChildren(code);
        if (!document.execCommand('copy')) return setStatus('Copying failed. The code is selected, press Ctrl+C.', 'error');
    }
    setStatus('The HTML is copied.', 'success');
});

if (typeof window.registerDashboardToolBridge === 'function') {
    window.registerDashboardToolBridge({
        onLoadAsset: payload => loadImageSource(payload && (payload.dataUrl || payload.imageUrl || payload.previewImageUrl || payload.url)),
        onDescribeCurrentAssets: describeCurrentAssets,
        onExportImage: async () => {
            const first = generatedIcons[0];
            if (!first || !first.blob) throw new Error('Generate icons first.');
            const dataUrl = await blobToDataUrl(first.blob);
            return {
                dataUrl,
                fileName: first.name,
                width: 16,
                height: 16
            };
        }
    });
}
