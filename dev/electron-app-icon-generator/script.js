window.registerDashboardThemeSync();
    const fileInput = document.getElementById('fileInput');
    const dropArea = document.getElementById('dropArea');
    const previewSection = document.getElementById('previewSection');
    let sourceImg = null;

    const DPI_SCALES = [
        { suffix: '', scale: 1 },
        { suffix: '@1.25x', scale: 1.25 },
        { suffix: '@1.33x', scale: 1.33 },
        { suffix: '@1.5x', scale: 1.5 },
        { suffix: '@2x', scale: 2 },
        { suffix: '@3x', scale: 3 },
        { suffix: '@4x', scale: 4 },
        { suffix: '@5x', scale: 5 }
    ];

    const PREVIEW_SIZES = [256, 128, 64, 48, 32, 16];
    const previewArea = document.getElementById('previewArea');
    const emptyState = document.getElementById('emptyState');
    const statusLine = document.getElementById('status');
    const downloadButtons = [document.getElementById('dlIcons'), document.getElementById('dlAssets')];

    function setStatus(text, tone = '') {
        statusLine.textContent = text;
        statusLine.dataset.tone = tone;
    }

    document.getElementById('scaleList').replaceChildren(...DPI_SCALES.map(({ suffix, scale }) => {
        const item = document.createElement('li');
        const name = document.createElement('code');
        const size = document.createElement('span');
        name.textContent = 'icon' + suffix + '.png';
        size.textContent = Math.round(32 * scale) + ' px';
        item.append(name, size);
        return item;
    }));

    fileInput.onchange = () => {
        const file = fileInput.files[0];
        fileInput.value = '';
        loadFile(file);
    };
    for (const area of [dropArea, previewArea]) {
        area.addEventListener('dragover', event => { event.preventDefault(); area.classList.add('dragging'); });
        area.addEventListener('dragleave', () => area.classList.remove('dragging'));
        area.addEventListener('drop', event => {
            event.preventDefault();
            area.classList.remove('dragging');
            loadFile(event.dataTransfer.files[0]);
        });
    }
    document.addEventListener('paste', event => loadFile([...(event.clipboardData?.files || [])].find(file => file.type.startsWith('image/'))));

    document.querySelectorAll('[data-backdrop]').forEach(button => button.addEventListener('click', () => {
        document.querySelectorAll('[data-backdrop]').forEach(other => other.classList.toggle('active', other === button));
        previewSection.className = 'icon-sizes backdrop-' + button.dataset.backdrop;
    }));

    let loadVersion = 0;
    async function loadFile(file) {
        if (!file) return;
        const version = ++loadVersion;
        const url = URL.createObjectURL(file);
        const image = new Image();
        image.src = url;
        setStatus('Opening ' + file.name + '…');
        try {
            await image.decode();
            if (version !== loadVersion) return;
            const { naturalWidth: width, naturalHeight: height } = image;
            if (!width || !height) throw new Error('No size');
            sourceImg = image;
            document.getElementById('dropLabel').textContent = 'Open another image';
            const notes = [];
            if (width !== height) notes.push('The picture is not square, so its middle is used.');
            if (Math.min(width, height) < 1024) notes.push('It is smaller than 1024 px, so the largest icons will look soft.');
            document.getElementById('sourceNote').textContent = notes.join(' ') || 'Square and large enough for every size.';
            renderPreviews(image);
            downloadButtons.forEach(button => { button.disabled = false; });
            setStatus(`${file.name}, ${width} × ${height} px`);
        } catch {
            if (version === loadVersion) setStatus('Could not open ' + file.name + '. Choose a PNG, JPEG or WebP picture.', 'error');
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    function renderPreviews(image) {
        previewSection.replaceChildren(...PREVIEW_SIZES.map(size => {
            const figure = document.createElement('figure');
            const caption = document.createElement('figcaption');
            figure.dataset.size = size;
            caption.textContent = size + ' px';
            figure.append(drawIcon(size, image), caption);
            return figure;
        }));
        previewSection.hidden = false;
        emptyState.hidden = true;
    }

    function drawIcon(size, image) {
        const canvas = document.createElement('canvas');
        canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        const edge = Math.min(image.naturalWidth, image.naturalHeight);
        ctx.drawImage(image, (image.naturalWidth - edge) / 2, (image.naturalHeight - edge) / 2, edge, edge, 0, 0, size, size);
        return canvas;
    }

    function resize(size, image = sourceImg) {
        return new Promise(res => drawIcon(size, image).toBlob(res, 'image/png'));
    }

    // Binary ICO and ICNS logic (same as previous optimized version)
    async function createICO(image) {
        const sizes = [16, 32, 48, 64, 128, 256];
        const blobs = await Promise.all(sizes.map(s => resize(s, image)));
        const buffers = await Promise.all(blobs.map(b => b.arrayBuffer()));
        const header = new Uint8Array([0, 0, 1, 0, blobs.length, 0]);
        const directory = new Uint8Array(blobs.length * 16);
        let offset = 6 + (blobs.length * 16);
        for (let i = 0; i < blobs.length; i++) {
            const s = sizes[i] === 256 ? 0 : sizes[i];
            directory.set([s, s, 0, 0, 1, 0, 32, 0], i * 16);
            new DataView(directory.buffer).setUint32(i * 16 + 8, buffers[i].byteLength, true);
            new DataView(directory.buffer).setUint32(i * 16 + 12, offset, true);
            offset += buffers[i].byteLength;
        }
        return new Blob([header, directory, ...buffers]);
    }

    async function createICNS(image) {
        const mappings = [{id:'icp4',s:16},{id:'icp5',s:32},{id:'icp6',s:64},{id:'ic07',s:128},{id:'ic08',s:256},{id:'ic09',s:512},{id:'ic10',s:1024}];
        const frames = await Promise.all(mappings.map(async m => ({id:m.id, buf: await (await resize(m.s, image)).arrayBuffer()})));
        let total = 8 + frames.reduce((a, b) => a + b.buf.byteLength + 8, 0);
        const out = new Uint8Array(total);
        out.set([105, 99, 110, 115]);
        new DataView(out.buffer).setUint32(4, total);
        let off = 8;
        frames.forEach(f => {
            out.set(f.id.split('').map(c=>c.charCodeAt(0)), off);
            new DataView(out.buffer).setUint32(off+4, f.buf.byteLength+8);
            out.set(new Uint8Array(f.buf), off+8);
            off += f.buf.byteLength + 8;
        });
        return new Blob([out]);
    }

    async function generateBundle(type) {
        const image = sourceImg;
        const button = document.getElementById(type === 'icons' ? 'dlIcons' : 'dlAssets');
        if (!image || button.disabled) return;
        button.disabled = true;
        const zip = new ZipWriter();
        async function add(name, blob) {
            zip.add(name, new Uint8Array(await blob.arrayBuffer()));
        }
        try {
            if (type === 'icons') {
                await add('icon.ico', await createICO(image));
                await add('icon.icns', await createICNS(image));
                await add('icon.png', await resize(512, image));
            } else {
                for (const {suffix, scale} of DPI_SCALES) {
                    await add('icon' + suffix + '.png', await resize(Math.round(32 * scale), image));
                }
            }
            const url = URL.createObjectURL(zip.finish());
            const link = document.createElement('a');
            link.href = url;
            link.download = type === 'icons' ? 'forge_app_icons.zip' : 'high_dpi_assets.zip';
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            setStatus('Saved ' + link.download + '.', 'success');
        } catch {
            setStatus('Could not make the icons. Try another image.', 'error');
        } finally {
            button.disabled = false;
        }
    }

    function blobToDataUrl(blob) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('Failed to read generated icon asset.'));
            reader.readAsDataURL(blob);
        });
    }

    async function describeCurrentAssets() {
        if (!sourceImg) return [];
        const iconPng = await resize(512);
        return [{
            kind: 'image',
            title: 'Electron App Icon PNG',
            fileName: 'icon.png',
            mimeType: 'image/png',
            dataUrl: await blobToDataUrl(iconPng),
            width: 512,
            height: 512,
            previewKind: 'image',
            sourceDetail: 'Generated 512px Electron app icon.',
            metadata: { sourceTool: 'electron-app-icon-generator', resourceFormat: 'png-icon' }
        }];
    }

    window.__urageToolDescribeCurrentAssets = describeCurrentAssets;
    window.__urageToolDescribeCurrentAsset = async () => (await describeCurrentAssets())[0] || null;
