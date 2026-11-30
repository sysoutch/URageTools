let currentData = { html: '', css: '', js: '', combined: '' };

if (window.registerDashboardThemeSync) window.registerDashboardThemeSync();

function switchTab(mode) {
    document.querySelectorAll('.mode-section').forEach(s => s.classList.remove('active'));
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.getElementById(mode).classList.add('active');
    document.getElementById('tab-' + (mode === 'separator' ? 'sep' : 'comb')).classList.add('active');
}

function handleFileSelect(e) {
    const file = e.target.files[0];
    if (file && /\.html?$/i.test(file.name)) {
        const reader = new FileReader();
        reader.onload = function(e) {
            document.getElementById('sepInput').value = e.target.result;
        };
        reader.readAsText(file);
    }
}

function initDragAndDrop() {
    const dropArea = document.getElementById('dropArea');
    const fileInput = document.getElementById('fileInput');

    fileInput.addEventListener('change', handleFileSelect);

    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
        dropArea.addEventListener(eventName, preventDefaults, false);
    });

    function preventDefaults(e) {
        e.preventDefault();
        e.stopPropagation();
    }

    ['dragenter', 'dragover'].forEach(eventName => {
        dropArea.addEventListener(eventName, highlight, false);
    });

    ['dragleave', 'drop'].forEach(eventName => {
        dropArea.addEventListener(eventName, unhighlight, false);
    });

    function highlight() {
        dropArea.style.backgroundColor = 'rgba(56, 189, 248, 0.1)';
        dropArea.style.borderColor = '#38bdf8';
    }

    function unhighlight() {
        dropArea.style.backgroundColor = '';
        dropArea.style.borderColor = '#38bdf8';
    }

    dropArea.addEventListener('drop', handleDrop, false);

    function handleDrop(e) {
        const dt = e.dataTransfer;
        const files = dt.files;
        if (files.length) {
            const file = files[0];
            if (/\.html?$/i.test(file.name)) {
                const reader = new FileReader();
                reader.onload = function(e) {
                    document.getElementById('sepInput').value = e.target.result;
                };
                reader.readAsText(file);
            }
        }
    }
}

window.addEventListener('load', initDragAndDrop);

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
    window.Prism?.highlightElement(output);
}

function runSeparator() {
    const input = document.getElementById('sepInput').value;
    if (!input.trim()) return;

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
}

function runCombiner() {
    let html = document.getElementById('combHtml').value || '<!DOCTYPE html>\n<html>\n<head>\n</head>\n<body>\n</body>\n</html>';
    const css = document.getElementById('combCss').value;
    const js = document.getElementById('combJs').value;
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
}

async function copy(type, btn) {
    const text = currentData[type];
    if(!text) return;
    try {
        await navigator.clipboard.writeText(text);
        const oldText = btn.innerText;
        btn.innerText = 'Copied!';
        btn.style.background = '#10b981';
        setTimeout(() => { btn.innerText = oldText; btn.style.background = '#475569'; }, 1200);
    } catch (err) {}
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
