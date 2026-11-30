(() => {
    // ── Elements ──
    const dropZone      = document.getElementById('dropZone');
    const fileInput      = document.getElementById('fileInput');
    const results        = document.getElementById('results');
    const originalPreview= document.getElementById('originalPreview');
    const cleanCanvas    = document.getElementById('cleanCanvas');
    const metaBody       = document.getElementById('metaBody');
    const statsBar       = document.getElementById('statsBar');
    const formatSelect   = document.getElementById('formatSelect');
    const qualitySlider  = document.getElementById('qualitySlider');
    const qualityValue   = document.getElementById('qualityValue');
    const qualityRow     = document.getElementById('qualityRow');
    const downloadBtn    = document.getElementById('downloadBtn');
    const resetBtn       = document.getElementById('resetBtn');
    const toast          = document.getElementById('toast');

    let originalBlob  = null;
    let cleanedBlob   = null;
    let origFileName  = '';
    let loadRevision = 0;
    let encodeRevision = 0;
    let imageReady = false;
    downloadBtn.disabled = true;

    // ── Drag & Drop ──
    dropZone.addEventListener('click', () => fileInput.click());
    dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
    dropZone.addEventListener('drop', e => {
        e.preventDefault();
        dropZone.classList.remove('drag-over');
        const file = e.dataTransfer.files[0];
        if (file && file.type.startsWith('image/')) processFile(file);
        else showToast('Please drop a valid image file.');
    });
    fileInput.addEventListener('change', () => {
        if (fileInput.files[0]) processFile(fileInput.files[0]);
    });

    // ── Format / Quality toggles ──
    formatSelect.addEventListener('change', () => {
        qualityRow.style.display = formatSelect.value === 'image/png' ? 'none' : 'block';
        generateCleanedBlob();
    });
    qualitySlider.addEventListener('input', () => {
        qualityValue.textContent = qualitySlider.value + '%';
    });

    // ── Process ──
    qualitySlider.addEventListener('change', generateCleanedBlob);

    function processFile(file) {
        const version = ++loadRevision;
        ++encodeRevision;
        imageReady = false;
        downloadBtn.disabled = true;
        origFileName = file.name.replace(/\.[^.]+$/, '');
        originalBlob = file;

        const reader = new FileReader();
        reader.onload = e => {
            const img = new Image();
            img.onerror = () => { if (version === loadRevision) showToast('Could not open this image.'); };
            img.onload = () => {
                if (version !== loadRevision) return;
                imageReady = true;
                // Draw to canvas (strips metadata)
                cleanCanvas.width  = img.naturalWidth;
                cleanCanvas.height = img.naturalHeight;
                const ctx = cleanCanvas.getContext('2d');
                ctx.clearRect(0, 0, cleanCanvas.width, cleanCanvas.height);
                ctx.drawImage(img, 0, 0);

                // Show original preview
                originalPreview.src = e.target.result;

                // Update badges
                document.getElementById('origSizeBadge').textContent = formatBytes(file.size);
                document.getElementById('cleanSizeBadge').textContent = 'Processing…';

                // Build metadata table (we can't read EXIF in pure JS easily,
                // but we note what was stripped)
                buildMetaTable(img.naturalWidth, img.naturalHeight, file.type);

                // Show results
                results.classList.add('visible');
                dropZone.style.display = 'none';

                showToast('Image loaded — generating clean version…');

                // Generate cleaned blob asynchronously so UI stays responsive
                requestAnimationFrame(() => {
                    generateCleanedBlob();
                });
            };
            img.src = e.target.result;
        };
        reader.onerror = () => { if (version === loadRevision) showToast('Could not read this file.'); };
        reader.readAsDataURL(file);
    }

    function generateCleanedBlob() {
        if (!imageReady) return;
        const version = ++encodeRevision;
        const format = formatSelect.value;
        const quality = Number(qualitySlider.value) / 100;
        downloadBtn.disabled = true;
        cleanCanvas.toBlob(blob => {
            if (version !== encodeRevision) return;
            if (!blob || blob.type !== format) {
                cleanedBlob = null;
                showToast('This browser could not encode the selected format.');
                return;
            }
            cleanedBlob = blob;
            downloadBtn.disabled = false;
            document.getElementById('cleanSizeBadge').textContent = formatBytes(blob.size);
            updateStats();
            showToast('Clean image ready.');
        }, format, quality);
    }

    function buildMetaTable(width, height, mime) {
        metaBody.replaceChildren();
        const fields = [
            ['Image dimensions', width + ' x ' + height + ' px'],
            ['Source format', mime || 'Unknown'],
            ['Source metadata', 'Pixels re-encoded without copying source metadata']
        ];
        for (const [label, value] of fields) {
            const row = metaBody.insertRow();
            row.insertCell().textContent = label;
            row.insertCell().textContent = value;
        }
    }

    function updateStats() {
        const origSize = originalBlob.size;
        const cleanSize = cleanedBlob.size;
        const diff = origSize - cleanSize;
        const pct  = ((diff / origSize) * 100).toFixed(1);

        statsBar.innerHTML = `
            <div class="stat-card">
                <div class="value">${formatBytes(origSize)}</div>
                <div class="label">Original Size</div>
            </div>
            <div class="stat-card">
                <div class="value" style="color:#6ee7b7">${formatBytes(cleanSize)}</div>
                <div class="label">Cleaned Size</div>
            </div>
            <div class="stat-card">
                <div class="value" style="color:${diff >= 0 ? '#6ee7b7' : '#f87171'}">${diff >= 0 ? '−' : '+'}${formatBytes(Math.abs(diff))}</div>
                <div class="label">Size Change</div>
            </div>
            <div class="stat-card">
                <div class="value" style="color:#3b82f6">${pct}%</div>
                <div class="label">File Size Reduction</div>
            </div>
        `;
    }

    // ── Download ──
    downloadBtn.addEventListener('click', () => {
        if (!cleanedBlob) return;
        const ext = cleanedBlob.type === 'image/jpeg' ? 'jpg' : cleanedBlob.type.split('/')[1];
        const a = document.createElement('a');
        a.href = URL.createObjectURL(cleanedBlob);
        a.download = `${origFileName}_clean.${ext}`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        showToast('⬇ Download started!');
    });

    // ── Reset ──
    resetBtn.addEventListener('click', () => {
        ++loadRevision;
        ++encodeRevision;
        imageReady = false;
        downloadBtn.disabled = true;
        results.classList.remove('visible');
        dropZone.style.display = '';
        fileInput.value = '';
        originalBlob = null;
        cleanedBlob  = null;
    });

    // ── Helpers ──
    function formatBytes(bytes) {
        if (bytes === 0) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
    }

    function showToast(msg) {
        toast.textContent = msg;
        toast.classList.add('show');
        clearTimeout(toast._t);
        toast._t = setTimeout(() => toast.classList.remove('show'), 2500);
    }
})();