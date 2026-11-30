window.registerDashboardThemeSync();
let extractedFiles = [];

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
    const code = document.getElementById('inputCode').value;
    const output = document.getElementById('output');
    const status = document.getElementById('status');
    output.replaceChildren();
    extractedFiles = [];
    if (!code.trim()) {
        status.textContent = 'Please paste some code first.';
        return;
    }

    const masked = maskCsharp(code);
    const directive = /^[ \t]*(?:global\s+)?using\s+(?:static\s+)?(?:@?\w+\s*=\s*)?[@\w]+(?:\s*(?:\.|::)\s*[@\w]+)*\s*;/gm;
    const usings = [...masked.matchAll(directive)].map(match => code.slice(match.index, match.index + match[0].length).trim());
    const namespaces = [...masked.matchAll(/\bnamespace\s+([\w.]+)\s*([;{])/g)].map(match => {
        const start = match.index + match[0].length;
        return { name: match[1], start, end: match[2] === ';' ? masked.length : endOfScope(masked, start - 1) };
    });
    const declaration = /(?:\[[^\]\r\n]*\]\s*)*(?:(?:public|internal|private|protected|static|partial|abstract|sealed|readonly|ref|unsafe|file|new)\s+)*\b(?:class|struct|enum)\s+(@?[A-Za-z_]\w*)/g;
    const used = new Set();
    let match;
    while ((match = declaration.exec(masked)) !== null) {
        const brace = masked.indexOf('{', declaration.lastIndex);
        const semicolon = masked.indexOf(';', declaration.lastIndex);
        if (brace < 0 || (semicolon >= 0 && semicolon < brace)) continue;
        const end = endOfScope(masked, brace);
        if (end < 0) continue;
        declaration.lastIndex = end; // Keep nested declarations in their containing type.
        const namespace = namespaces.filter(({start, end: limit}) => match.index >= start && end <= limit).map(({name}) => name).join('.');
        const body = code.slice(match.index, end);
        const typeName = match[1].replace(/^@/, '');
        let name = typeName + '.cs';
        for (let suffix = 2; used.has(name.toLowerCase()); suffix++) name = typeName + '-' + suffix + '.cs';
        used.add(name.toLowerCase());
        const content = [...new Set(usings)].join('\n') + (usings.length ? '\n\n' : '')
            + (namespace ? 'namespace ' + namespace + '\n{\n' + body + '\n}' : body);
        extractedFiles.push({ name, content });
        displayFile(name, content);
    }
    status.textContent = 'Found ' + extractedFiles.length + ' items.';
}

function displayFile(filename, content) {
    const container = document.createElement('div');
    container.className = 'output-item';
    const title = document.createElement('div');
    title.className = 'filename';
    title.textContent = filename;
    const source = document.createElement('pre');
    source.textContent = content;
    container.append(title, source);
    document.getElementById('output').appendChild(container);
}

function downloadZip() {
    if (extractedFiles.length === 0) {
        document.getElementById('status').textContent = 'Extract some classes first.';
        return;
    }
    const zip = new ZipWriter();
    const encoder = new TextEncoder();
    for (const {name, content} of extractedFiles) zip.add(name, encoder.encode(content));
    const url = URL.createObjectURL(zip.finish());
    const link = document.createElement('a');
    link.href = url;
    link.download = 'UnityScripts.zip';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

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