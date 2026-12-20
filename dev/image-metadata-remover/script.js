(() => {
    const $ = id => document.getElementById(id);
    const dropZone = $('dropZone');
    const fileInput = $('fileInput');
    const previewArea = $('previewArea');
    const results = $('results');
    const originalPreview = $('originalPreview');
    const cleanCanvas = $('cleanCanvas');
    const metaBody = $('metaBody');
    const formatSelect = $('formatSelect');
    const qualitySlider = $('qualitySlider');
    const downloadBtn = $('downloadBtn');
    const resetBtn = $('resetBtn');

    let originalBlob = null;
    let cleanedBlob = null;
    let origFileName = '';
    let originalUrl = '';
    let loadRevision = 0;
    let encodeRevision = 0;
    let imageReady = false;

    window.registerDashboardThemeSync?.();

    for (const area of [dropZone, previewArea]) {
        area.addEventListener('dragover', event => { event.preventDefault(); area.classList.add('dragging'); });
        area.addEventListener('dragleave', () => area.classList.remove('dragging'));
        area.addEventListener('drop', event => {
            event.preventDefault();
            area.classList.remove('dragging');
            openFile(event.dataTransfer.files[0]);
        });
    }
    document.addEventListener('paste', event => {
        const file = event.clipboardData?.files[0];
        if (file) openFile(file);
    });
    fileInput.addEventListener('change', () => {
        const file = fileInput.files[0];
        fileInput.value = '';
        if (file) openFile(file);
    });

    function showQuality() { $('qualityRow').hidden = formatSelect.value === 'image/png'; }
    formatSelect.addEventListener('change', () => { showQuality(); generateCleanedBlob(); });
    qualitySlider.addEventListener('input', () => { $('qualityValue').textContent = qualitySlider.value + '%'; });
    qualitySlider.addEventListener('change', generateCleanedBlob);

    async function openFile(file) {
        if (!file?.type.startsWith('image/')) return setStatus('That is not an image. Choose a PNG, JPEG or WebP file.', 'error');
        const version = ++loadRevision;
        setStatus(`Opening ${file.name}…`);
        const url = URL.createObjectURL(file);
        const image = new Image();
        image.src = url;
        let bytes;
        try {
            await image.decode();
            bytes = new Uint8Array(await file.arrayBuffer());
        } catch {
            URL.revokeObjectURL(url);
            if (version === loadRevision) setStatus(`Could not open ${file.name}. The file is damaged or this browser cannot read its type.`, 'error');
            return;
        }
        if (version !== loadRevision) return URL.revokeObjectURL(url);

        URL.revokeObjectURL(originalUrl);
        originalUrl = url;
        originalBlob = file;
        origFileName = file.name.replace(/\.[^.]+$/, '');
        // Drawing copies only the pixels, turned the way the camera data asks for.
        cleanCanvas.width = image.naturalWidth;
        cleanCanvas.height = image.naturalHeight;
        cleanCanvas.getContext('2d').drawImage(image, 0, 0);
        originalPreview.src = url;
        if ([...formatSelect.options].some(option => option.value === file.type)) formatSelect.value = file.type;
        showQuality();
        showMetadata(findMetadata(bytes));
        results.hidden = false;
        $('emptyState').hidden = true;
        resetBtn.disabled = false;
        imageReady = true;
        generateCleanedBlob();
    }

    function generateCleanedBlob() {
        if (!imageReady) return;
        const version = ++encodeRevision;
        const format = formatSelect.value;
        downloadBtn.disabled = true;
        let source = cleanCanvas;
        if (format === 'image/jpeg') {
            // JPEG has no transparency: use white instead of the default black.
            source = document.createElement('canvas');
            source.width = cleanCanvas.width;
            source.height = cleanCanvas.height;
            const ctx = source.getContext('2d');
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, source.width, source.height);
            ctx.drawImage(cleanCanvas, 0, 0);
        }
        source.toBlob(blob => {
            if (version !== encodeRevision) return;
            if (!blob || blob.type !== format) {
                cleanedBlob = null;
                return setStatus('This browser cannot save that file type. Choose another one.', 'error');
            }
            cleanedBlob = blob;
            downloadBtn.disabled = false;
            updateStats();
            setStatus(`Clean copy ready: ${originalBlob.name}, ${cleanCanvas.width} × ${cleanCanvas.height} px`);
        }, format, Number(qualitySlider.value) / 100);
    }

    function updateStats() {
        const change = (cleanedBlob.size / originalBlob.size - 1) * 100;
        $('origSizeBadge').textContent = formatBytes(originalBlob.size);
        $('cleanSizeBadge').textContent = formatBytes(cleanedBlob.size);
        $('sizeChange').textContent = `${change > 0 ? '+' : '−'}${Math.abs(change).toFixed(Math.abs(change) < 10 ? 1 : 0)}%`;
        $('sizeChange').dataset.tone = change > 0 ? 'warning' : 'success';
        $('statsBar').hidden = false;
    }

    // What the file carries besides its pixels: name and what it can tell.
    const KINDS = {
        gps: ['Location (GPS)', 'Where the picture was taken'],
        exif: ['Camera data (EXIF)', 'Camera, date and settings'],
        xmp: ['Editing data (XMP)', 'Programs, author and history'],
        iptc: ['Caption data (IPTC)', 'Author, caption and copyright'],
        text: ['Text notes', 'Comments, prompts or program names'],
        time: ['Last change date', 'When the file was last edited'],
        icc: ['Color profile (ICC)', 'The copy uses standard sRGB colors']
    };

    function findMetadata(bytes) {
        const found = new Map();
        const view = new DataView(bytes.buffer);
        const text = (start, length) => String.fromCharCode(...bytes.subarray(start, start + length));
        const add = (kind, size) => found.set(kind, (found.get(kind) || 0) + size);
        const addExif = (start, size) => { add('exif', size); if (hasGps(view, start)) add('gps', 0); };
        try {
            if (text(1, 3) === 'PNG') {
                for (let at = 8; at + 12 <= bytes.length;) {
                    const size = view.getUint32(at);
                    const type = text(at + 4, 4);
                    if (type === 'eXIf') addExif(at + 8, size);
                    else if (type === 'iCCP') add('icc', size);
                    else if (type === 'tIME') add('time', size);
                    else if (['tEXt', 'zTXt', 'iTXt'].includes(type)) add(text(at + 8, 17) === 'XML:com.adobe.xmp' ? 'xmp' : 'text', size);
                    at += size + 12;
                }
            } else if (view.getUint16(0) === 0xffd8) {
                for (let at = 2; at + 4 <= bytes.length && bytes[at] === 0xff && bytes[at + 1] !== 0xda;) {
                    const marker = bytes[at + 1];
                    const size = view.getUint16(at + 2);
                    if (marker === 0xe1 && text(at + 4, 4) === 'Exif') addExif(at + 10, size);
                    else if (marker === 0xe1) add('xmp', size);
                    else if (marker === 0xe2 && text(at + 4, 3) === 'ICC') add('icc', size);
                    else if (marker === 0xed) add('iptc', size);
                    else if (marker === 0xfe) add('text', size);
                    at += size + 2;
                }
            } else if (text(0, 4) === 'RIFF' && text(8, 4) === 'WEBP') {
                for (let at = 12; at + 8 <= bytes.length;) {
                    const type = text(at, 4);
                    const size = view.getUint32(at + 4, true);
                    if (type === 'EXIF') addExif(at + (text(at + 8, 4) === 'Exif' ? 14 : 8), size);
                    else if (type === 'XMP ') add('xmp', size);
                    else if (type === 'ICCP') add('icc', size);
                    at += 8 + size + (size % 2);
                }
            } else return null;
        } catch { /* a cut-off block ends the list */ }
        return found;
    }

    function hasGps(view, start) {
        try {
            const little = view.getUint16(start) === 0x4949;
            const directory = start + view.getUint32(start + 4, little);
            const count = view.getUint16(directory, little);
            for (let i = 0; i < count; i++) if (view.getUint16(directory + 2 + i * 12, little) === 0x8825) return true;
        } catch { /* unreadable EXIF */ }
        return false;
    }

    function showMetadata(found) {
        const note = $('metaNote');
        if (!found) note.textContent = 'The hidden data of this file type cannot be listed. The clean copy still holds only the picture.';
        else note.textContent = found.size ? 'None of this is in the clean copy.' : 'Nothing found. This file only holds the picture.';
        metaBody.replaceChildren(...Object.keys(KINDS).filter(kind => found?.has(kind)).map(kind => {
            const item = document.createElement('li');
            item.innerHTML = '<i class="bi" aria-hidden="true"></i><span></span><span class="size"></span><small></small>';
            item.children[0].classList.add(kind === 'gps' ? 'bi-geo-alt' : kind === 'exif' ? 'bi-camera' : 'bi-tag');
            item.children[1].textContent = KINDS[kind][0];
            item.children[2].textContent = found.get(kind) ? formatBytes(found.get(kind)) : '';
            item.children[3].textContent = KINDS[kind][1];
            return item;
        }));
    }

    downloadBtn.addEventListener('click', () => {
        if (!cleanedBlob) return;
        const ext = cleanedBlob.type === 'image/jpeg' ? 'jpg' : cleanedBlob.type.split('/')[1];
        const a = document.createElement('a');
        a.href = URL.createObjectURL(cleanedBlob);
        a.download = `${origFileName}_clean.${ext}`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        setStatus(`Saved ${a.download}.`, 'success');
    });

    resetBtn.addEventListener('click', () => {
        ++loadRevision;
        ++encodeRevision;
        imageReady = false;
        originalBlob = cleanedBlob = null;
        downloadBtn.disabled = resetBtn.disabled = true;
        results.hidden = $('statsBar').hidden = true;
        $('emptyState').hidden = false;
        metaBody.replaceChildren();
        $('metaNote').textContent = 'Open an image to see what it carries.';
        originalPreview.removeAttribute('src');
        URL.revokeObjectURL(originalUrl);
        originalUrl = '';
        cleanCanvas.width = cleanCanvas.height = 0;
        setStatus('Open an image to start.');
    });

    function formatBytes(bytes) {
        if (!bytes) return '0 B';
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(1024));
        return parseFloat((bytes / 1024 ** i).toFixed(1)) + ' ' + sizes[i];
    }

    function setStatus(message, tone = '') {
        $('toast').textContent = message;
        $('toast').dataset.tone = tone;
    }
})();
