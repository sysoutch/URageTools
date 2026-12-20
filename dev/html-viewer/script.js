let timeout;

if (window.registerDashboardThemeSync) window.registerDashboardThemeSync();

const field = id => document.getElementById(id);

function setStatus(text, tone = '') {
    field('status').textContent = text;
    field('status').dataset.tone = tone;
}

function debouncedUpdate() {
    setStatus('Typing…');
    clearTimeout(timeout);
    timeout = setTimeout(update, 500);
}

// A new document every time, so scripts that declare the same names can run again.
// The frame is sandboxed because a shared link can hold anybody's code.
function update() {
    clearTimeout(timeout);
    const empty = !['html-code', 'css-code', 'js-code'].some(id => field(id).value.trim());
    field('emptyState').hidden = !empty;
    field('output').srcdoc = empty ? '' : buildProjectHtml();
    setStatus('Ready');
}

function buildProjectHtml() {
    const html = field('html-code').value;
    const css = field('css-code').value.replace(/<\/style/gi, '<\\/style');
    const js = field('js-code').value.replace(/<\/script/gi, '<\\/script');
    return [html, css.trim() && `<style>\n${css}\n</style>`, js.trim() && `<script>\n${js}\n<\/script>`].filter(Boolean).join('\n');
}

async function openFile(file) {
    if (!file) return;
    if (!/\.html?$/i.test(file.name) && file.type !== 'text/html') return setStatus(`${file.name} is not an HTML file.`, 'error');
    try {
        field('html-code').value = await file.text();
        update();
        setStatus(`Opened ${file.name}`);
    } catch {
        setStatus(`Could not read ${file.name}.`, 'error');
    }
}

field('fileInput').addEventListener('change', event => {
    openFile(event.target.files[0]);
    event.target.value = '';
});
document.addEventListener('dragover', event => { if (event.dataTransfer?.types.includes('Files')) event.preventDefault(); });
document.addEventListener('drop', event => {
    if (!event.dataTransfer?.files.length) return;
    event.preventDefault();
    openFile(event.dataTransfer.files[0]);
});
field('downloadButton').addEventListener('click', () => {
    const text = buildProjectHtml();
    if (!text.trim()) return setStatus('Nothing to download yet. Write some code first.', 'error');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text], { type: 'text/html' }));
    link.download = 'page.html';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    setStatus('Saved page.html.', 'success');
});

function describeCurrentAssets() {
    const text = buildProjectHtml();
    return [{
        kind: 'text',
        title: 'HTML Viewer Project',
        fileName: 'html-viewer-project.html',
        mimeType: 'text/html',
        textContent: text,
        previewKind: 'text',
        previewText: text,
        sourceDetail: 'Combined HTML/CSS/JS project from HTML Viewer.',
        metadata: { sourceTool: 'html-viewer', resourceFormat: 'html' }
    }];
}

// Helper: Compress string to Base64
async function compressData(str) {
    const stream = new Blob([str]).stream().pipeThrough(new CompressionStream('gzip'));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); // URL safe
}

// Helper: Decompress Base64 to string
async function decompressData(base64) {
    // Restore Base64 padding and characters
    const basicBase64 = base64.replace(/-/g, '+').replace(/_/g, '/');
    const str = atob(basicBase64);
    const bytes = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) bytes[i] = str.charCodeAt(i);
    
    const stream = new DecompressionStream('gzip');
    return new Response(new Blob([bytes]).stream().pipeThrough(stream)).text();
}

async function shareProject() {
    if (!buildProjectHtml().trim()) return setStatus('Nothing to share yet. Write some code first.', 'error');
    const compressed = await compressData(JSON.stringify({ h: field('html-code').value, c: field('css-code').value, j: field('js-code').value }));
    const shareUrl = `${window.location.origin}${window.location.pathname}?code=${compressed}`;
    if (navigator.share) {
        try {
            return await navigator.share({ title: 'Web Playground', url: shareUrl });
        } catch (error) {
            if (error.name === 'AbortError') return;
        }
    }
    try {
        await navigator.clipboard.writeText(shareUrl);
        setStatus('Link copied.', 'success');
    } catch {
        field('shareUrl').value = shareUrl;
        field('shareDialog').showModal();
        field('shareUrl').select();
    }
}

async function loadFromUrl() {
    const codeParam = new URLSearchParams(window.location.search).get('code');
    let failed = false;
    if (codeParam) {
        try {
            const data = JSON.parse(await decompressData(codeParam));
            field('html-code').value = data.h || '';
            field('css-code').value = data.c || '';
            field('js-code').value = data.j || '';
        } catch {
            failed = true;
        }
    }
    update();
    if (failed) setStatus('This shared link is damaged or incomplete. Ask for it again.', 'error');
}

window.onload = loadFromUrl;
window.__urageToolDescribeCurrentAssets = describeCurrentAssets;
window.__urageToolDescribeCurrentAsset = () => describeCurrentAssets()[0] || null;
