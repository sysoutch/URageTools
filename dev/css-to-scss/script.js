window.registerDashboardThemeSync();
const $ = id => document.getElementById(id);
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
    const css = $('cssInput').value;
    if (!css.trim()) {
        setStatus('Paste some CSS first.', 'error');
        return;
    }
    if (!css.includes('{')) {
        setStatus('This is not CSS: there is no rule like “a { color: red; }” in it.', 'error');
        return;
    }
    const oldNames = new Map(currentVars.map(({id, val}) => [val, id])); // Keep names the user chose.
    currentVars = [];
    const seen = new Set();
    const counters = { color: 0, size: 0 };
    const useSizes = $('autoVarToggle').checked;
    rewriteDeclarations(css, value => value.replace(valueTokens, (token, color, size) => {
        if ((color && color.startsWith('#') && ![4, 5, 7, 9].includes(color.length))
            || (!color && (!size || !useSizes || /^(?:0\D|1px$)/.test(size))) || seen.has(token)) return token;
        const type = color ? 'color' : 'size';
        seen.add(token);
        currentVars.push({ id: '$' + type + '-' + ++counters[type], val: token, type });
        return token;
    }));
    const taken = new Set(currentVars.map(({val}) => oldNames.get(val)));
    currentVars.forEach(variable => {
        const kept = oldNames.get(variable.val);
        while (!kept && taken.has(variable.id)) variable.id = '$' + variable.type + '-' + ++counters[variable.type];
        variable.id = kept || variable.id;
    });
    applyRefactor();
    const files = Object.keys(processedFiles).length;
    setStatus(files + ' files and ' + currentVars.length + (currentVars.length === 1 ? ' variable' : ' variables') + ' are ready.', 'success');
    if (innerWidth < 860) $('preview-col').scrollIntoView({ behavior: 'smooth' });
}

function applyRefactor() {
    const css = $('cssInput').value;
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
    $('dlBtn').disabled = false;
    selectFile(activeFile in processedFiles ? activeFile : 'main.scss');
}

function setStatus(message, tone = '') {
    $('status').textContent = message;
    $('status').dataset.tone = tone;
}

function renderUI() {
    $('varCount').hidden = !currentVars.length;
    $('varCount').textContent = currentVars.length;
    $('varExplorer').replaceChildren(...currentVars.map((variable, index) => {
        const row = document.createElement('div');
        row.className = 'var-edit-row';
        const sign = document.createElement(variable.type === 'color' ? 'span' : 'i');
        sign.className = variable.type === 'color' ? 'var-swatch' : 'bi bi-rulers';
        if (variable.type === 'color') sign.style.background = variable.val;
        const input = document.createElement('input');
        input.type = 'text';
        input.value = variable.id;
        input.spellcheck = false;
        input.setAttribute('aria-label', 'Rename ' + variable.id);
        input.addEventListener('change', () => renameVar(index, input.value));
        const value = document.createElement('span');
        value.className = 'var-val';
        value.textContent = value.title = variable.val;
        row.append(sign, input, value);
        return row;
    }));
    if (!currentVars.length) {
        const hint = document.createElement('p');
        hint.className = 'tool-hint';
        hint.textContent = $('dlBtn').disabled ? 'Colors and sizes found in your CSS are listed here, and you can rename them.' : 'This CSS has no colors or sizes to turn into variables.';
        $('varExplorer').append(hint);
    }

    const names = Object.keys(processedFiles);
    $('fileExplorer').hidden = $('filePreview').hidden = !names.length;
    $('emptyPreview').hidden = names.length > 0;
    $('copyBtn').disabled = !names.length;
    $('fileExplorer').replaceChildren(...names.map(name => {
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('role', 'tab');
        button.setAttribute('aria-selected', activeFile === name);
        button.textContent = name;
        button.onclick = () => selectFile(name);
        return button;
    }));
    generateScript();
}

function renameVar(index, newName) {
    newName = '$' + newName.trim().replace(/^\$/, '');
    const same = name => name.replaceAll('_', '-') === newName.replaceAll('_', '-');
    const valid = /^\$[a-z_][\w-]*$/i.test(newName);
    if (!valid) setStatus('“' + newName + '” cannot be a variable name. Start with a letter and use letters, digits, - and _.', 'error');
    else if (currentVars.some((variable, i) => i !== index && same(variable.id))) setStatus(newName + ' is already used by another variable.', 'error');
    else {
        setStatus(currentVars[index].id + ' is now ' + newName + '.', 'success');
        currentVars[index].id = newName;
    }
    applyRefactor(); // Re-run categorization with new names
}

function selectFile(name) {
    const focused = document.activeElement?.parentElement === $('fileExplorer');
    activeFile = name;
    $('currentFileName').textContent = name;
    $('filePreview').textContent = processedFiles[name];
    $('filePreview').scrollTop = 0;
    renderUI();
    if (focused) $('fileExplorer').querySelector('[aria-selected="true"]').focus();
}

function generateScript() {
    const lang = $('langSelect').value;
    const isMinify = $('minifyToggle').checked;
    const style = isMinify ? "--style=compressed" : "--style=expanded";
    const scripts = {
        npm: `"build": "sass scss/main.scss dist/style.css ${style}"`,
        bash: `sass scss/main.scss:dist/style.css ${style} --watch`,
        python: `sass.compile(filename='scss/main.scss', output_style='${isMinify ? 'compressed' : 'expanded'}')`
    };
    $('scriptOutput').textContent = scripts[lang];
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

async function copy(text, done) {
    try {
        await navigator.clipboard.writeText(text);
        setStatus(done, 'success');
    } catch {
        setStatus('The browser blocked copying. Select the text and press Ctrl + C.', 'error');
    }
}

async function openFile(file) {
    if (!file) return;
    $('cssInput').value = await file.text();
    processCSS();
}

$('analyzeBtn').onclick = processCSS;
$('dlBtn').onclick = downloadZip;
$('copyBtn').onclick = () => copy(processedFiles[activeFile], activeFile + ' copied.');
$('copyScript').onclick = () => copy($('scriptOutput').textContent, 'Command copied.');
$('langSelect').onchange = $('minifyToggle').onchange = generateScript;
$('autoVarToggle').onchange = () => $('dlBtn').disabled || processCSS();
$('cssFile').onchange = event => {
    openFile(event.target.files[0]);
    event.target.value = '';
};
for (const type of ['dragover', 'dragleave', 'drop']) {
    $('cssInput').addEventListener(type, event => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        $('cssInput').classList.toggle('dragging', type === 'dragover');
        if (type === 'drop') openFile(event.dataTransfer.files[0]);
    });
}
document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') processCSS();
});
renderUI();
