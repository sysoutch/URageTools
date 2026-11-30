window.registerDashboardThemeSync();
let processedFiles = {};
let activeFile = '';
let currentVars = []; // Array of { id: '$name', val: 'value', type: 'color|size' }

function cssChunks(css, visit) {
    const tokens = /\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\\[\s\S]|[()[\]{};]/g;
    let parens = 0;
    let brackets = 0;
    for (const match of css.matchAll(tokens)) {
        const token = match[0];
        if (token === '(') parens++;
        if (token === ')') parens--;
        if (token === '[') brackets++;
        if (token === ']') brackets--;
        if (parens === 0 && brackets === 0 && (token === '{' || token === '}' || token === ';')) {
            visit(token, match.index);
        }
    }
}

function cssRules(css) {
    const rules = [];
    let start = 0, depth = 0;
    cssChunks(css, (token, index) => {
        if (token === '{') depth++;
        if (token === '}') depth--;
        if (depth === 0 && token !== '{') {
            rules.push(css.slice(start, index + 1));
            start = index + 1;
        }
    });
    if (css.slice(start).trim()) rules.push(css.slice(start));
    return rules;
}

function rewriteDeclarations(css, rewrite) {
    const edits = [];
    let start = 0, depth = 0;
    cssChunks(css, (token, index) => {
        if (token !== '{' && depth > 0) {
            const chunk = css.slice(start, index);
            const match = /^(?:(?:\s|\/\*[\s\S]*?\*\/)*)([a-z][\w-]*|-[a-z][\w-]*)\s*:/i.exec(chunk);
            if (match) edits.push([start + match[0].length, index, rewrite(chunk.slice(match[0].length))]);
        }
        if (token === '{') depth++;
        if (token === '}') depth--;
        start = index + 1;
    });
    for (const [from, to, value] of edits.reverse()) css = css.slice(0, from) + value + css.slice(to);
    return css;
}

const valueTokens = /\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\burl\([^)]*\)|(?<color>#[0-9a-f]{3,8}(?![\w-])|\b(?:rgba?|hsla?)\([^()]*\))|(?<size>(?<![\w.-])(?:\d*\.)?\d+(?:px|rem|em|vh|vw)(?![\w-]))/gi;

function processCSS() {
    const css = document.getElementById('cssInput').value;
    if (!css.trim()) return;
    currentVars = [];
    const seen = new Set();
    const counters = { color: 0, size: 0 };
    const useSizes = document.getElementById('autoVarToggle').checked;
    rewriteDeclarations(css, value => value.replace(valueTokens, (token, color, size) => {
        if ((color && color.startsWith('#') && ![4, 5, 7, 9].includes(color.length))
            || (!color && (!size || !useSizes || /^(?:0\D|1px$)/.test(size))) || seen.has(token)) return token;
        const type = color ? 'color' : 'size';
        seen.add(token);
        currentVars.push({ id: '$' + type + '-' + ++counters[type], val: token, type });
        return token;
    }));
    applyRefactor();
}

function applyRefactor() {
    const css = document.getElementById('cssInput').value;
    const variables = new Map(currentVars.map(({id, val}) => [val, id]));
    processedFiles = {};
    if (variables.size) {
        processedFiles['_variables.scss'] = currentVars.map(({id, val}) => id + ': ' + val + ';').join('\n') + '\n';
    }
    const runs = {};
    let previous = '', destination = '';
    for (const rule of cssRules(css)) {
        const selector = rule.trim().replace(/^(?:\/\*[\s\S]*?\*\/\s*)+/, '');
        const category = /^(?:html\b|body\b|\*)/.test(selector) ? 'reset'
            : /^(?:h[1-6]|p|a|span|blockquote|li|ul|ol)(?![\w-])/.test(selector) ? 'typography'
            : /^(?:\.(?:container|grid|row|col)|header\b|footer\b|nav\b)/.test(selector) ? 'layout' : 'components';
        // A separate partial for each run preserves the original cascade order.
        if (category !== previous) {
            const run = runs[category] = (runs[category] || 0) + 1;
            destination = '_' + category + (run > 1 ? '-' + run : '') + '.scss';
            processedFiles[destination] = '';
            previous = category;
        }
        processedFiles[destination] += rewriteDeclarations(rule.trim(), value => value.replace(valueTokens, token => variables.get(token) || token)) + '\n\n';
    }
    processedFiles['main.scss'] = Object.keys(processedFiles).map(name => "@import '" + name.slice(1, -5) + "';").join('\n') + '\n';
    document.getElementById('dlBtn').disabled = false;
    selectFile(activeFile in processedFiles ? activeFile : 'main.scss');
}

function renderUI() {
    // Render Variables Explorer
    const varExplorer = document.getElementById('varExplorer');
    varExplorer.innerHTML = "";
    currentVars.forEach((v, index) => {
        const row = document.createElement('div');
        row.className = "var-edit-row";
        const input = document.createElement('input');
        input.type = 'text';
        input.value = v.id;
        input.setAttribute('aria-label', 'Rename ' + v.id);
        input.addEventListener('change', () => renameVar(index, input.value));
        const value = document.createElement('div');
        value.className = 'var-val';
        value.textContent = v.val;
        row.append(input, value);
        varExplorer.appendChild(row);
    });

    // Render File Explorer
    const explorer = document.getElementById('fileExplorer');
    explorer.innerHTML = "";
    Object.keys(processedFiles).forEach(name => {

        const div = document.createElement('div');
        div.className = `file-tab ${activeFile === name ? 'active' : ''}`;
        div.innerText = name;
        div.onclick = () => selectFile(name);
        explorer.appendChild(div);
    });
    generateScript();
}

function renameVar(index, newName) {
    newName = '$' + newName.trim().replace(/^\$/, '');
    if (/^\$[a-z_][\w-]*$/i.test(newName) && !currentVars.some((variable, i) => i !== index && variable.id.replaceAll('_', '-') === newName.replaceAll('_', '-'))) currentVars[index].id = newName;
    applyRefactor(); // Re-run categorization with new names
}

function selectFile(name) {
    activeFile = name;
    document.getElementById('currentFileName').innerText = name;
    document.getElementById('filePreview').innerText = processedFiles[name];
    renderUI();
}

function generateScript() {
    const lang = document.getElementById('langSelect').value;
    const isMinify = document.getElementById('minifyToggle').checked;
    const style = isMinify ? "--style=compressed" : "--style=expanded";
    const scripts = {
        npm: `"build": "sass scss/main.scss dist/style.css ${style}"`,
        bash: `sass scss/main.scss:dist/style.css ${style} --watch`,
        python: `sass.compile(filename='scss/main.scss', output_style='${isMinify ? 'compressed' : 'expanded'}')`
    };
    document.getElementById('scriptOutput').innerText = scripts[lang] || "";
}

function downloadZip() {
    const zip = new ZipWriter();
    const encode = new TextEncoder();
    for (const [name, content] of Object.entries(processedFiles)) zip.add('scss/' + name, encode.encode(content));
    const link = document.createElement('a');
    const url = URL.createObjectURL(zip.finish());
    link.href = url;
    link.download = 'refactored-scss.zip';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function describeCurrentAssets() {
    return Object.entries(processedFiles)
        .filter(([, content]) => String(content || '').trim())
        .map(([name, content]) => ({
            kind: 'text',
            title: name,
            fileName: name,
            mimeType: 'text/x-scss',
            textContent: content,
            previewKind: 'text',
            previewText: content,
            sourceDetail: 'Refactored SCSS output.',
            metadata: { sourceTool: 'css-to-scss', resourceFormat: 'scss' }
        }));
}

window.__urageToolDescribeCurrentAssets = describeCurrentAssets;
window.__urageToolDescribeCurrentAsset = () => describeCurrentAssets()[0] || null;