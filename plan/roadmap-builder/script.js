const defaultMilestones = [
    { title: "Project kickoff", desc: "Aligning stakeholders and defining high-level goals." },
    { title: "UX research", desc: "User interviews and competitive analysis." },
    { title: "Visual design", desc: "Design system and high-fidelity mockups." },
    { title: "Alpha version", desc: "Internal testing of core features." },
    { title: "Beta launch", desc: "Rolling out to the first 500 early adopters." },
    { title: "Global scale", desc: "Expanding server infrastructure globally." }
];

function readMilestones() {
    try {
        const saved = JSON.parse(localStorage.getItem('myRoadmap'));
        if (Array.isArray(saved) && saved.every(m => typeof m?.title === 'string' && typeof m.desc === 'string')) {
            return saved;
        }
    } catch {
        // Keep the editor usable when the stored roadmap cannot be read.
    }
    return structuredClone(defaultMilestones);
}

const byId = id => document.getElementById(id);
const container = byId('roadmap');
const layoutButton = byId('layoutButton');
const undoButton = byId('undoButton');
let milestones = readMilestones();
let undoMilestones = null;

function store(key, value) {
    try {
        localStorage.setItem(key, value);
    } catch {
        report('The browser did not let this page save. Your changes are lost when you close it.', null, 'error');
    }
}

function save() {
    store('myRoadmap', JSON.stringify(milestones));
}

function report(text, before = null, tone = '') {
    byId('status').textContent = text;
    byId('status').dataset.tone = tone;
    undoMilestones = before;
    undoButton.hidden = !before;
}

function editableText(tag, value, label, onEdit) {
    const field = document.createElement(tag);
    field.contentEditable = 'plaintext-only';
    field.setAttribute('role', 'textbox');
    field.setAttribute('aria-label', label);
    field.textContent = value;
    field.addEventListener('input', () => {
        if (!field.innerText.trim()) field.textContent = '';
        onEdit(field.innerText);
    });
    return field;
}

function actionButton(icon, label, action, disabled = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn-icon ghost small icon';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.innerHTML = `<i class="bi ${icon}" aria-hidden="true"></i>`;
    button.disabled = disabled;
    button.addEventListener('click', action);
    return button;
}

function render() {
    const row = container.classList.contains('horizontal');
    const items = milestones.map((m, i) => {
        const item = document.createElement('div');
        item.className = 'item';
        const dot = document.createElement('div');
        dot.className = 'dot';
        dot.setAttribute('aria-hidden', 'true');
        const card = document.createElement('div');
        card.className = 'card';
        const actions = document.createElement('div');
        actions.className = 'actions';
        actions.append(
            actionButton(row ? 'bi-arrow-left' : 'bi-arrow-up', 'Move milestone earlier', () => move(i, -1), i === 0),
            actionButton(row ? 'bi-arrow-right' : 'bi-arrow-down', 'Move milestone later', () => move(i, 1), i === milestones.length - 1),
            actionButton('bi-trash', 'Delete milestone', () => remove(i))
        );
        const desc = editableText('p', m.desc, 'Milestone description', value => update(i, 'desc', value));
        const title = editableText('h3', m.title, 'Milestone title', value => update(i, 'title', value));
        title.addEventListener('keydown', event => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            desc.focus();
            getSelection().selectAllChildren(desc);
        });
        card.append(title, desc, actions);
        item.append(dot, card);
        return item;
    });
    container.replaceChildren(...items);
    container.hidden = !items.length;
    byId('emptyState').hidden = items.length > 0;
    byId('clearButton').disabled = layoutButton.disabled = !items.length;
}

function update(i, field, val) {
    milestones[i][field] = val;
    save();
    if (undoMilestones) report('');
}

function addItem() {
    milestones.push({ title: 'New milestone', desc: 'Briefly describe the objective.' });
    save();
    report('');
    render();
    const title = container.lastElementChild.querySelector('h3');
    title.scrollIntoView({ block: 'center', inline: 'center' });
    title.focus({ preventScroll: true });
    getSelection().selectAllChildren(title);
}

function remove(i) {
    const before = structuredClone(milestones);
    milestones.splice(i, 1);
    save();
    render();
    report('Milestone deleted.', before);
}

function move(i, dir) {
    const target = i + dir;
    if (target < 0 || target >= milestones.length) return;
    [milestones[i], milestones[target]] = [milestones[target], milestones[i]];
    save();
    report('');
    render();
    // Stay on the same arrow, so a milestone can be moved several steps.
    const card = container.children[target];
    const [earlier, later] = card.querySelectorAll('.actions button');
    const arrow = dir < 0 ? earlier : later;
    (arrow.disabled ? card.querySelector('h3') : arrow).focus({ preventScroll: true });
    card.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function setLayout(row) {
    container.classList.toggle('vertical', !row);
    container.classList.toggle('horizontal', row);
    layoutButton.setAttribute('aria-pressed', String(row));
    render();
}

function toggleLayout() {
    const row = !container.classList.contains('horizontal');
    store('myRoadmapLayout', row ? 'row' : 'column');
    setLayout(row);
}

function clearAll() {
    const before = milestones;
    milestones = [];
    save();
    render();
    report('All milestones cleared.', before);
}

byId('addButton').addEventListener('click', addItem);
layoutButton.addEventListener('click', toggleLayout);
byId('clearButton').addEventListener('click', clearAll);
undoButton.addEventListener('click', () => {
    milestones = undoMilestones;
    save();
    render();
    report('Undone.');
});

function describeCurrentAssets() {
    const text = JSON.stringify({ milestones }, null, 2);
    return [{
        kind: 'text',
        title: 'Roadmap JSON',
        fileName: 'roadmap.json',
        mimeType: 'application/json',
        textContent: text,
        previewKind: 'text',
        previewText: text,
        sourceDetail: 'Roadmap Builder milestone data.',
        metadata: { sourceTool: 'roadmap-builder', resourceFormat: 'roadmap-json' }
    }];
}

window.__urageToolDescribeCurrentAssets = describeCurrentAssets;
window.__urageToolDescribeCurrentAsset = () => describeCurrentAssets()[0] || null;

let savedLayout = '';
try { savedLayout = localStorage.getItem('myRoadmapLayout'); } catch { /* Start as a column. */ }
setLayout(savedLayout === 'row');
