window.registerDashboardThemeSync();
const $ = id => document.getElementById(id);
let extractedFiles = [];
let activeFile = 0;

// Mask comments and literals without moving any source positions.
function maskCsharp(code) {
    const literals = /\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|\$*("{3,})[\s\S]*?\1|(?:\$@|@\$|@)"(?:""|[^"])*"|\$?"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'/g;
    return code.replace(literals, token => token.replace(/[^\r\n]/g, ' '));
}

function endOfScope(masked, firstBrace) {
    let depth = 0;
    for (let index = firstBrace; index < masked.length; index++) {
        if (masked[index] === '{') depth++;
        if (masked[index] === '}' && --depth === 0) return index + 1;
    }
    return -1;
}

function extractClasses() {
    const code = $('inputCode').value;
    extractedFiles = [];
    if (!code.trim()) {
        renderFiles();
        setStatus('Paste a C# script first.', 'error');
        return;
    }

    const masked = maskCsharp(code);
    const directive = /^[ \t]*(?:global\s+)?using\s+(?:static\s+)?(?:@?\w+\s*=\s*)?[@\w]+(?:\s*(?:\.|::)\s*[@\w]+)*\s*;/gm;
    const usings = [...masked.matchAll(directive)].map(match => code.slice(match.index, match.index + match[0].length).trim());
    const namespaces = [...masked.matchAll(/\bnamespace\s+([\w.]+)\s*([;{])/g)].map(match => {
        const start = match.index + match[0].length;
        return { name: match[1], start, end: match[2] === ';' ? masked.length : endOfScope(masked, start - 1) };
    });
    const declaration = /(?:\[[^\]\r\n]*\]\s*)*(?:(?:public|internal|private|protected|static|partial|abstract|sealed|readonly|ref|unsafe|file|new)\s+)*\b(?:record\s+class|record\s+struct|class|struct|enum|interface|record)\s+(@?[A-Za-z_]\w*)/g;
    const used = new Set();
    const unclosed = [];
    let match;
    while ((match = declaration.exec(masked)) !== null) {
        const brace = masked.indexOf('{', declaration.lastIndex);
        const semicolon = masked.indexOf(';', declaration.lastIndex);
        const bodyless = semicolon >= 0 && (brace < 0 || semicolon < brace); // record Point(int X, int Y);
        if (!bodyless && brace < 0) continue;
        const end = bodyless ? semicolon + 1 : endOfScope(masked, brace);
        if (end < 0) {
            unclosed.push(match[1]);
            continue;
        }
        declaration.lastIndex = end; // Keep nested declarations in their containing type.
        const namespace = namespaces.filter(({start, end: limit}) => match.index >= start && end <= limit).map(({name}) => name).join('.');
        const comments = /(?:[ \t]*\/\/[^\n]*\n)*[ \t]*$/.exec(code.slice(0, match.index))[0]; // Keep the /// summary.
        const body = code.slice(match.index - comments.length, end);
        const typeName = match[1].replace(/^@/, '');
        let name = typeName + '.cs';
        for (let suffix = 2; used.has(name.toLowerCase()); suffix++) name = typeName + '-' + suffix + '.cs';
        used.add(name.toLowerCase());
        const content = [...new Set(usings)].join('\n') + (usings.length ? '\n\n' : '')
            + (namespace ? 'namespace ' + namespace + '\n{\n' + body + '\n}' : body);
        extractedFiles.push({ name, content });
    }
    activeFile = 0;
    renderFiles();
    if (unclosed.length) setStatus('A closing } is missing in ' + unclosed.join(', ') + ', so it was left out.', 'error');
    else if (!extractedFiles.length) setStatus('No class, struct, interface, record or enum found in this script.', 'error');
    else setStatus(extractedFiles.length === 1 ? '1 file is ready.' : extractedFiles.length + ' files are ready.', 'success');
    if (extractedFiles.length && innerWidth < 860) $('filesTitle').scrollIntoView({ behavior: 'smooth' });
}

function setStatus(message, tone = '') {
    $('status').textContent = message;
    $('status').dataset.tone = tone;
}

function renderFiles() {
    const count = extractedFiles.length;
    $('emptyFiles').hidden = count > 0;
    $('output').hidden = $('fileCount').hidden = !count;
    $('fileCount').textContent = count;
    $('zipButton').disabled = !count;
    $('fileList').replaceChildren(...extractedFiles.map((file, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.title = file.name;
        button.setAttribute('role', 'option');
        button.innerHTML = '<i class="bi bi-file-earmark-code" aria-hidden="true"></i><span></span>';
        button.lastChild.textContent = file.name;
        button.onclick = () => displayFile(index);
        return button;
    }));
    if (count) displayFile(activeFile);
}

function displayFile(index) {
    activeFile = index;
    $('previewName').textContent = extractedFiles[index].name;
    $('previewCode').textContent = extractedFiles[index].content;
    $('previewCode').scrollTop = 0;
    [...$('fileList').children].forEach((button, i) => {
        button.setAttribute('aria-selected', i === index);
        button.tabIndex = i === index ? 0 : -1;
        if (i === index) $('fileList').scrollTop = Math.max(0, button.offsetTop - $('fileList').offsetTop - 80);
    });
}

function save(blob, name) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadZip() {
    const zip = new ZipWriter();
    const encoder = new TextEncoder();
    for (const {name, content} of extractedFiles) zip.add(name, encoder.encode(content));
    save(zip.finish(), 'UnityScripts.zip');
}

async function openFile(file) {
    if (!file) return;
    $('inputCode').value = await file.text();
    extractClasses();
}

$('extractButton').onclick = extractClasses;
$('zipButton').onclick = downloadZip;
$('saveFile').onclick = () => save(new Blob([extractedFiles[activeFile].content], { type: 'text/x-csharp' }), extractedFiles[activeFile].name);
$('copyFile').onclick = async () => {
    try {
        await navigator.clipboard.writeText(extractedFiles[activeFile].content);
        setStatus(extractedFiles[activeFile].name + ' copied.', 'success');
    } catch {
        setStatus('The browser blocked copying. Select the code and press Ctrl + C.', 'error');
    }
};
$('clearCode').onclick = () => {
    $('inputCode').value = '';
    extractedFiles = [];
    renderFiles();
    setStatus('');
    $('inputCode').focus();
};
$('codeFile').onchange = event => {
    openFile(event.target.files[0]);
    event.target.value = '';
};
$('fileList').addEventListener('keydown', event => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    const next = $('fileList').children[activeFile + step];
    if (!next) return;
    event.preventDefault();
    next.click();
    next.focus();
});
for (const type of ['dragover', 'dragleave', 'drop']) {
    $('inputCode').addEventListener(type, event => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        $('inputCode').classList.toggle('dragging', type === 'dragover');
        if (type === 'drop') openFile(event.dataTransfer.files[0]);
    });
}
document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') extractClasses();
});

function describeCurrentAssets() {
    return extractedFiles.map(file => ({
        kind: 'text',
        title: file.name,
        fileName: file.name,
        mimeType: 'text/x-csharp',
        textContent: file.content,
        previewKind: 'text',
        previewText: file.content,
        sourceDetail: 'Extracted C# script file.',
        metadata: { sourceTool: 'csharp-class-extractor', resourceFormat: 'csharp' }
    }));
}

window.__urageToolDescribeCurrentAssets = describeCurrentAssets;
window.__urageToolDescribeCurrentAsset = () => describeCurrentAssets()[0] || null;
