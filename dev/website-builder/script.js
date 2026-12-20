const siteSettingsKey = 'urage:website-builder:settings';
const savedTemplatesKey = 'urage:website-builder:templates';
const localStyles = [
    'vendor/fontawesome-6.4.0/css/all.min.css',
    'vendor/tailwindcss-2.2.19/dist/tailwind.min.css'
];
const exportFiles = [
    ...localStyles,
    'vendor/tailwindcss-2.2.19/LICENSE',
    'vendor/fontawesome-6.4.0/LICENSE.txt',
    'vendor/fontawesome-6.4.0/webfonts/fa-brands-400.woff2',
    'vendor/fontawesome-6.4.0/webfonts/fa-regular-400.woff2',
    'vendor/fontawesome-6.4.0/webfonts/fa-solid-900.woff2',
    'vendor/fontawesome-6.4.0/webfonts/fa-v4compatibility.woff2'
];
const exportStyles = [
    'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css',
    'https://cdn.jsdelivr.net/npm/tailwindcss@2.2.19/dist/tailwind.min.css'
];
const siteConfig = {
    title: 'My Project',
    desc: 'Built with StudioHTML5',
    gaId: '',
    darkMode: false,
    javascript: '',
    ...loadLocalRecord(siteSettingsKey)
};
const savedTemplates = loadLocalRecord(savedTemplatesKey);

function loadLocalRecord(key) {
    try {
        const record = JSON.parse(localStorage.getItem(key));
        return record && typeof record === 'object' && !Array.isArray(record) ? record : {};
    } catch {
        return {};
    }
}

let statusTimer = 0;
function showStatus(message, tone = '') {
    const status = document.getElementById('builder-status');
    status.textContent = message;
    status.dataset.tone = tone;
    clearTimeout(statusTimer);
    if (tone !== 'error') statusTimer = setTimeout(() => { status.textContent = ''; }, 6000);
}

function saveLocalRecord(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
    } catch {
        showStatus('The browser blocks storage. Your changes are lost when you reload.', 'error');
        return false;
    }
}

function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
}

if (window.registerDashboardThemeSync) window.registerDashboardThemeSync();

const editor = grapesjs.init({
    container: '#gjs',
    height: '100%',
    fromElement: true,
    telemetry: false,
    cssIcons: '',
    storageManager: { type: 'local', autosave: true },
    blockManager: { appendTo: '#blocks', appendOnClick: true },
    layerManager: { appendTo: '#layers-container' },
    styleManager: { appendTo: '#styles-container' },
    traitManager: { appendTo: '#traits-container' },
    selectorManager: { componentFirst: true },
    panels: { defaults: [] },
    deviceManager: {
        devices: [
            { id: 'desktop', name: 'Desktop', width: '' },
            { id: 'tablet', name: 'Tablet', width: '768px', widthMedia: '992px' },
            { id: 'mobile-portrait', name: 'Mobile', width: '320px', widthMedia: '480px' },
            { id: 'mobile-landscape', name: 'Landscape', width: '568px', widthMedia: '768px' }
        ]
    },
    plugins: ['gjs-blocks-basic'],
    canvas: {
        styles: localStyles.map(path => new URL(path, document.baseURI).href)
    }
});

// Add JavaScript trait for elements
editor.TraitManager.addType('javascript', {
    createInput({ component }) {
        const input = document.createElement('textarea');
        input.className = 'trait-input';
        input.placeholder = 'Runs in the downloaded website';
        input.rows = 5;
        input.spellcheck = false;
        input.value = component.getAttributes()['data-js'] || '';
        return input;
    },
    onEvent({ elInput, component, trait }) {
        const value = elInput.value;
        component.addAttributes({ 'data-js': value });
    }
});

// Add transition trait with cubic-bezier, delay and behavior
editor.TraitManager.addType('transition', {
    createInput({ trait }) {
        const container = document.createElement('div');
        container.className = 'trait-transition';
        
        // Timing function dropdown
        const timingSelect = document.createElement('select');
        timingSelect.className = 'trait-input';
        timingSelect.innerHTML = `
            <option value="ease">Ease</option>
            <option value="linear">Linear</option>
            <option value="ease-in">Ease-in</option>
            <option value="ease-out">Ease-out</option>
            <option value="ease-in-out">Ease-in-out</option>
            <option value="cubic-bezier">Cubic Bezier</option>
        `;
        
        // Delay input
        const delayInput = document.createElement('input');
        delayInput.type = 'text';
        delayInput.className = 'trait-input';
        delayInput.placeholder = 'Transition delay (e.g., 0s, 0.5s)';
        
        // Behavior input
        const behaviorSelect = document.createElement('select');
        behaviorSelect.className = 'trait-input';
        behaviorSelect.innerHTML = `
            <option value="normal">Normal</option>
            <option value="allow-discrete">Allow Discrete</option>
            <option value="forwards">Forwards</option>
            <option value="backwards">Backwards</option>
            <option value="both">Both</option>
        `;
        
        container.appendChild(timingSelect);
        container.appendChild(delayInput);
        container.appendChild(behaviorSelect);
        
        return container;
    },
    onEvent({ elInput, component, trait }) {
        const timingSelect = elInput.querySelector('select');
        const delayInput = elInput.querySelector('input[type="text"]');
        const behaviorSelect = elInput.querySelectorAll('select')[1];
        
        const timing = timingSelect.value;
        const delay = delayInput.value || '0s';
        const behavior = behaviorSelect.value;
        
        // Set CSS transition properties
        const transitionValue = `${timing} ${delay} ${behavior}`;
        component.addStyle({ transition: transitionValue });
    }
});

// Make JavaScript trait available for all components
editor.on('component:add', (component) => {
    // Add JavaScript trait to all newly added components
    if (!component.getTrait('javascript')) {
        component.addTrait({
            type: 'javascript',
            name: 'javascript',
            label: 'JavaScript'
        });
    }
});

const deviceButtons = document.querySelectorAll('[data-device]');
deviceButtons.forEach(button => {
    button.addEventListener('click', () => editor.runCommand('set-device-' + button.dataset.device));
});

// Screens wider than the canvas are shown smaller instead of cut off.
function fitDevice() {
    const id = editor.Devices.getSelected()?.id || 'desktop';
    const canvas = document.querySelector('.gjs-cv-canvas');
    if (!canvas?.clientWidth) return;
    const widths = { desktop: 1200, tablet: 768, 'mobile-portrait': 320, 'mobile-landscape': 568 };
    const zoom = Math.min(1, (canvas.clientWidth - (id === 'desktop' ? 0 : 24)) / widths[id]);
    editor.Canvas.setZoom(zoom * 100);
    canvas.style.setProperty('--wb-zoom', zoom);
    canvas.dataset.device = id;
    deviceButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.device === id)));
}
editor.on('load', fitDevice);
editor.on('change:device', fitDevice);
new ResizeObserver(fitDevice).observe(document.getElementById('gjs'));

const layout = document.querySelector('.builder-layout');
function showPanel(panel) {
    const side = panel === 'blocks' || panel === 'layers' ? 'left' : 'right';
    layout.dataset[side] = layout.dataset.narrowPanel = panel;
    layout.dataset.narrow = side;
    document.querySelectorAll('[data-panel]').forEach(button => {
        const current = button.closest('.wb-narrow-tabs') ? layout.dataset.narrowPanel : layout.dataset[button.dataset.panel === 'blocks' || button.dataset.panel === 'layers' ? 'left' : 'right'];
        button.setAttribute('aria-pressed', String(button.dataset.panel === current));
    });
}
document.querySelectorAll('[data-panel]').forEach(button => button.addEventListener('click', () => {
    showPanel(button.dataset.panel);
    updateEditorState();
}));
showPanel('styles');
showPanel('blocks');

function updateEditorState() {
    const undo = editor.UndoManager;
    document.getElementById('undo-button').disabled = !undo.hasUndo();
    document.getElementById('redo-button').disabled = !undo.hasRedo();
    document.getElementById('canvas-empty').hidden = editor.getComponents().length > 0 || layout.classList.contains('is-previewing');
    const selected = editor.getSelected();
    document.getElementById('select-hint').hidden = Boolean(selected && (layout.dataset.right === 'styles' || selected.getTraits().length));
}
editor.on('load update undo redo component:selected component:deselected', () => setTimeout(updateEditorState));
editor.onReady(updateEditorState);
document.getElementById('undo-button').addEventListener('click', () => editor.UndoManager.undo());
document.getElementById('redo-button').addEventListener('click', () => editor.UndoManager.redo());

editor.Commands.add('set-device-desktop', { run: ed => ed.setDevice('desktop') });
editor.Commands.add('set-device-tablet', { run: ed => ed.setDevice('tablet') });
editor.Commands.add('set-device-mobile-portrait', { run: ed => ed.setDevice('mobile-portrait') });
editor.Commands.add('set-device-mobile-landscape', { run: ed => ed.setDevice('mobile-landscape') });

const bm = editor.BlockManager;

bm.add('button', {
    label: '<i aria-hidden="true" class="fa fa-mouse-pointer"></i><div>Button</div>',
    category: 'Basic',
    content: `<button class="bg-blue-600 text-white px-6 py-3 rounded-lg font-bold">Click Me</button>`
});

bm.add('canvas', {
    label: '<i aria-hidden="true" class="fa fa-th"></i><div>Canvas</div>',
    category: 'Basic',
    content: `<div class="w-full h-64 bg-gray-100 border-2 border-dashed border-gray-300 rounded-lg flex items-center justify-center">
        <span class="text-gray-500">Canvas Area</span>
    </div>`
});

bm.add('hero-modern', {
    label: '<i aria-hidden="true" class="fa fa-star"></i><div>Hero Section</div>',
    category: 'Layout',
    content: `<section class="py-24 bg-white text-center">
        <div class="max-w-4xl mx-auto px-6">
            <h1 class="text-6xl font-extrabold text-gray-900 leading-tight">Create something <span class="text-indigo-600">Legendary.</span></h1>
            <p class="mt-6 text-xl text-gray-600">The most powerful way to build and export production-ready HTML5 sites.</p>
            <div class="mt-10 flex justify-center gap-4">
                <button class="bg-indigo-600 text-white px-8 py-4 rounded-xl font-bold">Get Started</button>
                <button class="border border-gray-200 px-8 py-4 rounded-xl font-bold">Live Demo</button>
            </div>
        </div>
    </section>`
});

bm.add('nav-sticky', {
    label: '<i aria-hidden="true" class="fa fa-window-maximize"></i><div>Sticky Nav</div>',
    category: 'Navigation',
    content: `<nav class="sticky top-0 z-50 flex items-center justify-between px-8 py-4 bg-white shadow-md">
        <div class="text-xl font-bold text-blue-600">LOGO</div>
        <div class="hidden md:flex space-x-6 text-gray-600 font-medium">
            <a href="#" class="hover:text-blue-600">Home</a><a href="#" class="hover:text-blue-600">Services</a>
        </div>
        <button class="bg-blue-600 text-white px-5 py-2 rounded-lg">Action</button>
    </nav>`
});

bm.add('nav-float', {
    label: '<i aria-hidden="true" class="fa fa-ellipsis-h"></i><div>Floating Nav</div>',
    category: 'Navigation',
    content: `<div class="fixed top-4 left-1/2 transform -translate-x-1/2 z-50 w-11/12 max-w-4xl">
        <nav class="bg-white bg-opacity-80 backdrop-filter backdrop-blur-lg border border-gray-200 rounded-2xl px-6 py-3 flex justify-between items-center shadow-xl">
            <span class="font-bold">STUDIO.</span>
            <div class="space-x-4 text-xs font-bold uppercase"><a href="#">Work</a><a href="#">About</a></div>
        </nav></div>`
});

bm.add('footer-modern', {
    label: '<i aria-hidden="true" class="fa fa-arrow-down"></i><div>Footer</div>',
    category: 'Navigation',
    content: `<footer class="bg-gray-900 text-gray-300 py-12 px-8 text-center text-xs fixed bottom-0 left-0 w-full">© 2026 StudioHTML5.</footer>`
});

// GrapesJS keeps replaced dialog content in the page, with the same ids.
function dropOldModalContent() {
    document.querySelectorAll('.gjs-mdl-collector').forEach(collector => collector.replaceChildren());
}
editor.on('modal:open', dropOldModalContent);
document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && editor.Modal.isOpen() && !document.querySelector('dialog[open]')) editor.Modal.close();
});

const tpls = {
    startup: {
        label: 'SaaS Growth', category: 'Landing', icon: 'fa-rocket',
        html: `
            <nav class="flex items-center justify-between px-12 py-6 bg-white border-b border-gray-100">
                <div class="text-2xl font-black text-indigo-600">FLOW.</div>
                <div class="space-x-8 font-medium text-gray-600"><a>Product</a><a>Pricing</a><a>Docs</a></div>
                <button class="bg-indigo-600 text-white px-6 py-2 rounded-full font-bold shadow-lg shadow-indigo-200">Get Started</button>
            </nav>
            <section class="py-28 bg-white text-center">
                <div class="max-w-4xl mx-auto px-6">
                    <span class="bg-indigo-50 text-indigo-600 px-4 py-2 rounded-full text-sm font-bold uppercase tracking-wider">v2.0 is live</span>
                    <h1 class="text-7xl font-black text-gray-900 mt-8 mb-6 tracking-tight">Everything you need to <span class="text-transparent bg-clip-text bg-gradient-to-r from-indigo-600 to-purple-600">scale faster.</span></h1>
                    <p class="text-xl text-gray-500 mb-10 max-w-2xl mx-auto">Stop managing infrastructure and start building features. The all-in-one platform for modern developers.</p>
                    <div class="flex justify-center gap-4">
                        <div class="p-4 border border-gray-100 rounded-2xl shadow-sm bg-gray-50 w-40 text-left">
                            <div class="text-indigo-600 font-bold text-2xl">99.9%</div><div class="text-xs text-gray-400 font-bold uppercase">Uptime</div>
                        </div>
                        <div class="p-4 border border-gray-100 rounded-2xl shadow-sm bg-gray-50 w-40 text-left">
                            <div class="text-indigo-600 font-bold text-2xl">24/7</div><div class="text-xs text-gray-400 font-bold uppercase">Support</div>
                        </div>
                    </div>
                </div>
            </section>`,
        css: 'body{margin:0; font-family: sans-serif;}'
    },
    agency: {
        label: 'Creative Agency', category: 'Portfolio', icon: 'fa-wand-magic-sparkles',
        html: `
            <section class="bg-gray-900 text-white min-h-screen">
                <div class="grid grid-cols-1 md:grid-cols-2">
                    <div class="h-screen flex flex-col justify-center px-20 border-r border-gray-800">
                        <h2 class="text-indigo-500 font-mono mb-4">// Who we are</h2>
                        <h1 class="text-8xl font-black mb-8 leading-none">WE BUILD<br>DIGITAL<br>RECORDS.</h1>
                        <p class="text-gray-400 text-lg max-w-sm">Award-winning agency specializing in high-end web experiences and brand identity.</p>
                    </div>
                    <div class="grid grid-cols-2 grid-rows-2 h-screen">
                        <div class="bg-gray-800 flex items-center justify-center border-b border-gray-700 font-black text-4xl text-gray-700">WORK_01</div>
                        <div class="bg-gray-700 flex items-center justify-center border-b border-l border-gray-600 font-black text-4xl text-gray-600">WORK_02</div>
                        <div class="bg-gray-600 flex items-center justify-center font-black text-4xl text-gray-500">WORK_03</div>
                        <div class="bg-gray-500 flex items-center justify-center border-l border-gray-400 font-black text-4xl text-gray-400">WORK_04</div>
                    </div>
                </div>
            </section>`,
        css: 'body{margin:0; font-family: sans-serif;}'
    },
    service: {
        label: 'Legal/Pro Service', category: 'Business', icon: 'fa-scale-balanced',
        html: `
            <div class="bg-gray-900 py-2 px-12 text-center text-xs text-gray-400 border-b border-gray-800">
                Call for a free consultation: 1-800-STUDIO-HTML
            </div>
            <nav class="bg-white py-6 px-12 flex justify-between items-center sticky top-0 z-50 shadow-sm">
                <div class="font-serif text-2xl italic font-bold">L&W Partners</div>
                <div class="flex gap-8 text-sm font-bold uppercase tracking-widest"><a>Practice Areas</a><a>Attorneys</a><a>Contact</a></div>
            </nav>
            <section class="relative py-32 bg-gray-100 flex items-center px-20">
                <div class="max-w-2xl">
                    <h1 class="text-6xl font-serif font-bold text-gray-900 mb-6">Expert Legal Counsel for Complex Matters.</h1>
                    <p class="text-lg text-gray-600 mb-8">With over 40 years of experience, we provide dedicated advocacy for our clients in and out of the courtroom.</p>
                    <button class="bg-gray-900 text-white px-10 py-4 font-bold uppercase tracking-widest">Our Expertise</button>
                </div>
            </section>`,
        css: 'body{margin:0; font-family: sans-serif;}'
    }
};

editor.Commands.add('open-templates', {
    run: (ed) => {
        const categories = ['All', 'Landing', 'Portfolio', 'Business', 'Custom'];
        
        const render = (filter = 'All') => {
            const templates = { ...tpls, ...savedTemplates };
            let keys = Object.keys(templates).filter(key => /^[a-z0-9_-]+$/i.test(key));
            if(filter !== 'All') keys = keys.filter(k => templates[k].category === filter);

            const tabs = categories.map(c => `<button type="button" aria-pressed="${filter === c}" onclick="window.updateTplFilter('${c}')">${c}</button>`).join('');
            const cards = keys.map(k => `
                <article class="tpl-card">
                    <div class="tpl-thumb"><iframe data-template="${k}" title="" tabindex="-1" aria-hidden="true" sandbox="" loading="lazy"></iframe></div>
                    <div class="tpl-info">
                        <strong class="tpl-name">${escapeHtml(templates[k].label)}</strong>
                        <span class="tool-badge">${escapeHtml(templates[k].category)}</span>
                    </div>
                    <div class="tool-row fill">
                        <button type="button" onclick="showQuickPreview('${k}')">Preview</button>
                        <button class="primary" type="button" onclick="applyTpl('${k}')">Use</button>
                        ${savedTemplates[k] ? `<button class="danger icon" type="button" onclick="deleteTpl('${k}', this)" aria-label="Delete ${escapeHtml(templates[k].label)}" title="Delete"><i class="bi bi-trash" aria-hidden="true"></i></button>` : ''}
                    </div>
                </article>
            `).join('') || `<div class="tool-empty"><i class="bi bi-bookmark" aria-hidden="true"></i><strong>No templates here yet</strong><span>Pick Save as template to keep your own pages.</span></div>`;

            return `<div class="tool-segments" role="group" aria-label="Category">${tabs}</div><div class="tpl-grid">${cards}</div>`;
        };

        const show = filter => {
            ed.Modal.setContent(`<div class="tpl-library">${render(filter)}</div>`);
            dropOldModalContent();
            document.querySelectorAll('[data-template]').forEach(frame => {
                frame.srcdoc = templateHtml(savedTemplates[frame.dataset.template] || tpls[frame.dataset.template]);
            });
        };
        window.updateTplFilter = show;
        ed.Modal.open({ title: 'Templates', content: '', attributes: { class: 'wb-modal-wide' } });
        show('All');
        ed.Modal.onceClose(() => ed.stopCommand('open-templates'));
    }
});

function templateHtml(template) {
    return `<!DOCTYPE html><html><head><base href="${escapeHtml(document.baseURI)}">${stylesheetLinks(localStyles)}<style>${template.css}</style></head><body>${template.html}</body></html>`;
}

window.deleteTpl = (key, button) => {
    if (!button.classList.contains('confirm')) {
        button.classList.add('confirm');
        button.textContent = 'Delete for good?';
        return;
    }
    delete savedTemplates[key];
    saveLocalRecord(savedTemplatesKey, savedTemplates);
    const filter = document.querySelector('.tpl-library [aria-pressed="true"]').textContent;
    window.updateTplFilter(filter);
};

window.applyTpl = (key) => {
    const template = savedTemplates[key] || tpls[key];
    if (!template) return;
    editor.setComponents(template.html);
    editor.setStyle(template.css);
    siteConfig.javascript = template.javascript || '';
    saveLocalRecord(siteSettingsKey, siteConfig);
    editor.Modal.close();
    showStatus(`${template.label} is on the page.`, 'success');
};

window.showQuickPreview = (key) => {
    const tpl = savedTemplates[key] || tpls[key];
    if (!tpl) return;
    const frame = document.getElementById('preview-frame');
    const overlay = document.getElementById('tpl-full-preview');
    
    document.getElementById('preview-title').textContent = tpl.label;
    frame.srcdoc = templateHtml(tpl);
    document.getElementById('preview-apply-btn').onclick = () => {
        overlay.close();
        applyTpl(key);
    };
    overlay.showModal();
};

editor.Commands.add('save-to-library', {
    run: (ed) => {
        ed.Modal.open({
            title: 'Save as template',
            attributes: { class: 'wb-modal-small' },
            content: `
            <form class="wb-form" onsubmit="event.preventDefault(); processSaveTemplate()">
                <label class="tool-field" for="new-tpl-name"><span>Name</span><input id="new-tpl-name" placeholder="My landing page" maxlength="80"></label>
                <label class="tool-field" for="new-tpl-cat"><span>Category</span>
                    <select id="new-tpl-cat">
                        <option value="Custom">Custom</option>
                        <option value="Landing">Landing</option>
                        <option value="Portfolio">Portfolio</option>
                        <option value="Business">Business</option>
                    </select>
                </label>
                <div class="tool-row wb-dialog-foot"><button type="submit" class="primary">Save template</button></div>
            </form>`
        });
        ed.Modal.onceClose(() => ed.stopCommand('save-to-library'));
        document.getElementById('new-tpl-name').focus();
    }
});

window.processSaveTemplate = () => {
    const name = document.getElementById('new-tpl-name').value.trim() || 'Untitled page';
    const cat = document.getElementById('new-tpl-cat').value;
    const id = 'custom_' + Date.now();

    savedTemplates[id] = {
        label: name,
        category: cat,
        icon: 'fa-floppy-disk',
        html: editor.getHtml(),
        css: editor.getCss(),
        javascript: siteConfig.javascript
    };

    if (saveLocalRecord(savedTemplatesKey, savedTemplates)) showStatus(`Saved ${name} as a template.`, 'success');
    editor.Modal.close();
};

document.getElementById('global-settings-trigger').onclick = () => {
    editor.Modal.open({
        title: 'Site settings',
        attributes: { class: 'wb-modal-small' },
        content: `
        <form class="wb-form" onsubmit="event.preventDefault(); saveAllSettings()">
            <label class="tool-field" for="set-title"><span>Site title</span><input id="set-title" value="${escapeHtml(siteConfig.title)}"></label>
            <label class="tool-field" for="set-desc"><span>Description</span><textarea id="set-desc" rows="2">${escapeHtml(siteConfig.desc)}</textarea></label>
            <label class="tool-field" for="set-ga"><span>Google Analytics ID</span><input id="set-ga" value="${escapeHtml(siteConfig.gaId)}" placeholder="G-XXXXX" aria-describedby="settings-error"></label>
            <p class="tool-status" id="settings-error" data-tone="error" role="alert" hidden></p>
            <label class="tool-field" for="set-js"><span>JavaScript</span><textarea class="wb-code" id="set-js" rows="5" spellcheck="false" placeholder="Runs in the downloaded website">${escapeHtml(siteConfig.javascript)}</textarea></label>
            <label class="tool-switch" for="set-dark">Dark page background in the download<input type="checkbox" id="set-dark" ${siteConfig.darkMode ? 'checked' : ''}></label>
            <div class="tool-row wb-dialog-foot"><button type="submit" class="primary">Save settings</button></div>
        </form>`
    });
};

window.saveAllSettings = () => {
    const gaId = document.getElementById('set-ga').value.trim().toUpperCase();
    if (gaId && !/^G-[A-Z0-9]+$/.test(gaId)) {
        const error = document.getElementById('settings-error');
        error.textContent = 'Enter an ID such as G-XXXXX or leave the field empty.';
        error.hidden = false;
        return;
    }
    siteConfig.title = document.getElementById('set-title').value;
    siteConfig.desc = document.getElementById('set-desc').value;
    siteConfig.gaId = gaId;
    siteConfig.javascript = document.getElementById('set-js').value;
    siteConfig.darkMode = document.getElementById('set-dark').checked;
    if (saveLocalRecord(siteSettingsKey, siteConfig)) showStatus('Site settings saved.', 'success');
    editor.Modal.close();
};

editor.Commands.add('publish-site', {
    run: async (ed) => {
        const button = document.getElementById('download-site');
        button.disabled = true;
        showStatus('Preparing ZIP…');
        try {
            const zip = new ZipWriter();
            zip.add('index.html', new TextEncoder().encode(buildExportHtml(ed, localStyles)));
            for (const path of exportFiles) {
                const response = await fetch(path);
                if (!response.ok) throw new Error('Could not include ' + path);
                zip.add(path, new Uint8Array(await response.arrayBuffer()));
            }
            const url = URL.createObjectURL(zip.finish());
            const link = document.createElement('a');
            link.href = url;
            link.download = 'project.zip';
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            showStatus('Saved project.zip.', 'success');
        } catch (error) {
            showStatus(`The ZIP could not be made. ${error.message}.`, 'error');
        } finally {
            button.disabled = false;
            ed.stopCommand('publish-site');
        }
    }
});

function stylesheetLinks(paths) {
    return paths.map(path => `<link rel="stylesheet" href="${escapeHtml(path)}">`).join('\n');
}

function buildExportHtml(ed = editor, styles = exportStyles) {
    const darkStyle = siteConfig.darkMode ? 'body{background:#121212; color:#fff;}' : '';
    let gaPart = '';
    if (/^G-[A-Z0-9]+$/.test(siteConfig.gaId)) {
        gaPart = `<script async src="https://www.googletagmanager.com/gtag/js?id=${siteConfig.gaId}"><\/script>
                  <script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${siteConfig.gaId}');<\/script>`;
    }
    const scripts = [siteConfig.javascript];
    ed.getWrapper().onAll(component => {
        const js = component.getAttributes()['data-js'];
        if (js) scripts.push(js);
    });
    const jsContent = scripts.filter(Boolean).join('\n').replace(/<\/script/gi, '<\\/script');
    return `<!DOCTYPE html><html lang="en"><head>
        <meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>${escapeHtml(siteConfig.title)}</title>
        <meta name="description" content="${escapeHtml(siteConfig.desc)}">
        ${stylesheetLinks(styles)}
        ${gaPart}<style>${ed.getCss()}${darkStyle}</style>
    </head><body>${ed.getHtml()}<script>${jsContent}</script></body></html>`;
}

function describeCurrentAssets() {
    const text = buildExportHtml(editor);
    return [{
        kind: 'text',
        title: 'Website Builder Export',
        fileName: 'index.html',
        mimeType: 'text/html',
        textContent: text,
        previewKind: 'text',
        previewText: text,
        sourceDetail: 'Published website HTML from Website Builder.',
        metadata: { sourceTool: 'website-builder', resourceFormat: 'html' }
    }];
}

window.__urageToolDescribeCurrentAssets = describeCurrentAssets;
window.__urageToolDescribeCurrentAsset = () => describeCurrentAssets()[0] || null;

function setPreviewMode(active) {
    document.getElementById('back-to-editor').hidden = !active;
    layout.classList.toggle('is-previewing', active);
    updateEditorState();
}

editor.on('command:run:preview', () => setPreviewMode(true));
editor.on('command:stop:preview', () => setPreviewMode(false));

function toggleImportHtmlPanel() {
    const dialog = document.getElementById('import-html-div');
    if (dialog.open) {
        dialog.close();
        return;
    }
    document.getElementById('html-file-input').value = '';
    showImportFile();
    dialog.showModal();
}

function showImportFile() {
    const file = document.getElementById('html-file-input').files[0];
    document.getElementById('html-file-name').textContent = file ? file.name : 'Choose an HTML file';
    document.getElementById('import-error').hidden = true;
}
document.getElementById('html-file-input').addEventListener('change', showImportFile);

function showImportError(text) {
    const error = document.getElementById('import-error');
    error.textContent = text;
    error.hidden = false;
}

async function importHtmlFile() {
    const input = document.getElementById('html-file-input');
    const file = input.files[0];
    if (!file) {
        showImportError('Choose an HTML file first.');
        return;
    }
    try {
        const doc = new DOMParser().parseFromString(await file.text(), 'text/html');
        const styles = [...doc.querySelectorAll('style')].map(style => {
            const css = style.textContent;
            style.remove();
            return css;
        });
        const scripts = [...doc.querySelectorAll('script')];
        const inlineScripts = [];
        for (const script of scripts) {
            if (!script.hasAttribute('src') && /^(?:text\/javascript|application\/javascript)?$/i.test(script.type)) {
                inlineScripts.push(script.textContent);
            }
            script.remove();
        }

        editor.setStyle('');
        editor.setComponents(doc.body.innerHTML);
        editor.addStyle(styles.join('\n'));
        if (doc.querySelector('title')) siteConfig.title = doc.title;
        const description = doc.querySelector('meta[name="description"]');
        if (description) siteConfig.desc = description.content;
        siteConfig.javascript = inlineScripts.join('\n');
        toggleImportHtmlPanel();
        const omitted = scripts.length - inlineScripts.length;
        if (saveLocalRecord(siteSettingsKey, siteConfig)) {
            showStatus(omitted ? 'Page imported. Linked and module scripts were left out.' : 'Page imported.', 'success');
        }
    } catch {
        showImportError('This file could not be read. Try another HTML file.');
    }
}
