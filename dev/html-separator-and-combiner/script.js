let currentData = { html: '', css: '', js: '', combined: '' };

if (window.registerDashboardThemeSync) window.registerDashboardThemeSync();

function switchTab(mode) {
    for (const [panel, tab] of [['separator', 'tab-sep'], ['combiner', 'tab-comb']]) {
        document.getElementById(panel).hidden = panel !== mode;
        document.getElementById(tab).setAttribute('aria-selected', String(panel === mode));
    }
}

function setStatus(id, text, tone = '') {
    const line = document.getElementById(id);
    line.textContent = text;
    line.dataset.tone = tone;
}

async function openFile(file) {
    if (!file) return;
    if (!/\.html?$/i.test(file.name)) return setStatus('sepStatus', `${file.name} is not an HTML file. Choose a .html or .htm file.`, 'error');
    try {
        document.getElementById('sepInput').value = await file.text();
        runSeparator(file.name);
    } catch {
        setStatus('sepStatus', `Could not read ${file.name}.`, 'error');
    }
}

document.getElementById('fileInput').addEventListener('change', event => {
    openFile(event.target.files[0]);
    event.target.value = '';
});
const separatorView = document.getElementById('separator');
const fileDrop = document.getElementById('dropArea');
separatorView.addEventListener('dragover', event => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    fileDrop.classList.add('dragging');
});
separatorView.addEventListener('dragleave', () => fileDrop.classList.remove('dragging'));
separatorView.addEventListener('drop', event => {
    fileDrop.classList.remove('dragging');
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    openFile(event.dataTransfer.files[0]);
});

// Keep original markup outside the elements that are actually being extracted.
const rawElements = /<!--[\s\S]*?-->|<(style|script|textarea|title|xmp)\b((?:"[^"]*"|'[^']*'|[^'">])*)>([\s\S]*?)<\/\1\s*>/gi;
const styleLinks = /<!--[\s\S]*?-->|<(script|style|textarea|title|xmp)\b(?:"[^"]*"|'[^']*'|[^'">])*?>[\s\S]*?<\/\1\s*>|<link\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi;

function attributes(tag, raw) {
    const template = document.createElement('template');
    template.innerHTML = '<' + tag + raw + '></' + tag + '>';
    return template.content.firstElementChild;
}

function renderOutput(id, source) {
    const output = document.getElementById(id);
    output.textContent = source;
    const box = output.closest('.code-box');
    box.classList.toggle('empty', !source);
    box.querySelector('pre').hidden = !source;
    box.querySelectorAll('button').forEach(button => { button.disabled = !source; });
    if (source) window.Prism?.highlightElement(output);
}

function runSeparator(fileName = '') {
    const input = document.getElementById('sepInput').value;
    if (!input.trim()) return setStatus('sepStatus', 'Paste a page or open an HTML file first.', 'error');

    const cssParts = [];
    const jsParts = [];
    let previousStyleEnd = 0;
    let styleGroupEnded = false;
    let scriptType = '';
    let scriptGroupEnded = false;
    let previousScriptEnd = 0;

    currentData.html = input.replace(rawElements, (original, tag, raw, contents, index) => {
        if (!tag) return original;
        const kind = tag.toLowerCase();
        if (kind === 'style') {
            if (styleGroupEnded) return original;
            const style = attributes(kind, raw);
            const type = (style.getAttribute('type') || '').toLowerCase();
            const media = style.getAttribute('media');
            const orderSensitive = /@(?:charset|namespace|import)\b/i.test(contents);
            const plain = (!type || type === 'text/css') && style.getAttributeNames().every(name => ['media', 'type'].includes(name));
            if (!plain || (orderSensitive && (media || cssParts.length)) || (cssParts.length && input.slice(previousStyleEnd, index).trim())) {
                styleGroupEnded = cssParts.length > 0;
                return original;
            }
            previousStyleEnd = index + original.length;
            cssParts.push(media ? '@media ' + media + ' {\n' + contents + '\n}' : contents.trim());
            return cssParts.length === 1 ? '<link rel="stylesheet" href="style.css">' : '';
        }
        if (kind !== 'script' || scriptGroupEnded) return original;
        const script = attributes(kind, raw);
        const type = (script.getAttribute('type') || '').trim().toLowerCase();
        const runnable = ['','module','text/javascript','application/javascript'].includes(type);
        const plain = script.getAttributeNames().every(name => name === 'type');
        const entryType = type === 'module' ? 'module' : 'classic';
        const strict = /^\s*(['"])use strict\1/.test(contents) || /^\s*(['"])use strict\1/.test(jsParts[0] || '');
        if (jsParts.length && (!plain || !runnable || strict || entryType === 'module' || entryType !== scriptType || input.slice(previousScriptEnd, index).trim())) {
            scriptGroupEnded = true;
            return original;
        }
        if (!plain || !runnable || !contents.trim()) return original;
        scriptType = entryType;
        previousScriptEnd = index + original.length;
        jsParts.push(contents.trim());
        if (jsParts.length > 1) return '';
        return scriptType === 'module' ? '<script type="module" src="script.js"></script>' : '<script src="script.js"></script>';
    }).trim();
    currentData.css = cssParts.join('\n\n');
    currentData.js = jsParts.join('\n;\n');
    renderOutput('outHtml', currentData.html);
    renderOutput('outCss', currentData.css);
    renderOutput('outJs', currentData.js);
    document.getElementById('sepEmpty').hidden = true;
    document.getElementById('sepOutput').hidden = false;
    const missing = [!currentData.css && 'styles', !currentData.js && 'scripts'].filter(Boolean).join(' or ');
    setStatus('sepStatus', `${fileName ? fileName + ' is split.' : 'The page is split.'}${missing ? ` There were no ${missing} to move.` : ''}`, 'success');
}

function runCombiner() {
    let html = document.getElementById('combHtml').value || '<!DOCTYPE html>\n<html>\n<head>\n</head>\n<body>\n</body>\n</html>';
    const css = document.getElementById('combCss').value;
    const js = document.getElementById('combJs').value;
    if (![document.getElementById('combHtml').value, css, js].some(text => text.trim())) {
        return setStatus('combStatus', 'Paste some code first.', 'error');
    }
    let insertedCss = false;
    let insertedJs = false;
    const matchesLocalFile = (src, name) => src === name || src === './' + name;
    const cssTag = '<style>\n' + css.replace(/<\/style/gi, match => '<\\' + match.slice(1)) + '\n</style>';
    const jsTag = type => '<script' + (type === 'module' ? ' type="module"' : '') + '>\n'
        + js.replace(/<\/script/gi, match => '<\\' + match.slice(1)) + '\n</script>';

    if (css.trim()) {
        html = html.replace(styleLinks, (original, _rawElement, raw) => {
            if (raw === undefined || insertedCss) return original;
            const link = attributes('link', raw);
            if (!matchesLocalFile(link.getAttribute('href'), 'style.css') || !link.relList.contains('stylesheet')) return original;
            insertedCss = true;
            return cssTag;
        });
        if (!insertedCss) html = /<\/head\s*>/i.test(html)
            ? html.replace(/<\/head\s*>/i, close => cssTag + '\n' + close)
            : cssTag + '\n' + html;
    }
    if (js.trim()) {
        html = html.replace(rawElements, (original, tag, raw) => {
            if (tag?.toLowerCase() !== 'script' || insertedJs) return original;
            const script = attributes('script', raw);
            if (!matchesLocalFile(script.getAttribute('src'), 'script.js')) return original;
            insertedJs = true;
            return jsTag(script.getAttribute('type')?.toLowerCase());
        });
        if (!insertedJs) html = /<\/body\s*>/i.test(html)
            ? html.replace(/<\/body\s*>/i, close => jsTag() + '\n' + close)
            : html + '\n' + jsTag();
    }

    currentData.combined = html;
    renderOutput('outCombined', html);
    document.getElementById('combEmpty').hidden = true;
    document.getElementById('combOutput').hidden = false;
    setStatus('combStatus', 'Combined.', 'success');
}

async function copy(type, btn) {
    const text = currentData[type];
    if (!text) return;
    const label = btn.querySelector('span');
    const icon = btn.querySelector('.bi');
    const statusId = type === 'combined' ? 'combStatus' : 'sepStatus';
    try {
        await navigator.clipboard.writeText(text);
        label.textContent = 'Copied';
        icon.className = 'bi bi-check-lg';
        clearTimeout(btn.resetTimer);
        btn.resetTimer = setTimeout(() => { label.textContent = 'Copy'; icon.className = 'bi bi-copy'; }, 1500);
    } catch {
        getSelection().selectAllChildren(btn.closest('.code-box').querySelector('code'));
        setStatus(statusId, 'The browser blocked copying. The code is selected, press Ctrl+C.', 'error');
    }
}

function download(type) {
    const content = currentData[type];
    if(!content) return;
    const names = { html: 'index.html', css: 'style.css', js: 'script.js', combined: 'project-single.html' };
    const blob = new Blob([content], {type: 'text/plain'});
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = names[type];
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function describeCurrentAssets() {
    const names = { html: 'index.html', css: 'style.css', js: 'script.js', combined: 'project-single.html' };
    const mimeTypes = { html: 'text/html', css: 'text/css', js: 'text/javascript', combined: 'text/html' };
    return Object.entries(currentData)
        .filter(([, content]) => String(content || '').trim())
        .map(([type, content]) => ({
            kind: 'text',
            title: type === 'combined' ? 'Combined HTML' : type.toUpperCase() + ' Output',
            fileName: names[type] || `${type}.txt`,
            mimeType: mimeTypes[type] || 'text/plain',
            textContent: content,
            previewKind: 'text',
            previewText: content,
            sourceDetail: 'HTML separator/combiner output.',
            metadata: { sourceTool: 'html-separator-and-combiner', resourceFormat: type }
        }));
}

window.__urageToolDescribeCurrentAssets = describeCurrentAssets;
window.__urageToolDescribeCurrentAsset = () => describeCurrentAssets()[0] || null;
