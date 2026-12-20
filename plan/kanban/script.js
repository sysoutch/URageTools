const storageKey = 'flowstate_v4';
const priorityNames = { low: 'Low', med: 'Medium', high: 'High' };
let state = {
    activeBoard: 0,
    boards: [{
        name: 'Main project',
        columns: [
            { id: 'col1', title: 'To do', cards: [{ id: 1, title: 'Fix layout', priority: 'high', tag: 'UI', date: '2026-02-01' }] },
            { id: 'col2', title: 'In progress', cards: [] },
            { id: 'col3', title: 'Done', cards: [{ id: 2, title: 'Set up repo', priority: 'low', tag: 'Dev', date: '2026-01-20' }] }
        ]
    }]
};

const byId = id => document.getElementById(id);
const canvas = byId('canvas');
const taskDialog = byId('task-dialog');
const nameDialog = byId('name-dialog');
const currentBoard = () => state.boards[state.activeBoard];
const newId = () => Date.now() + Math.random().toString(36).slice(2, 6);

// What the open dialog edits: { col, card } for a card (card is null for a new one); see editName for names.
let editingRef = null;
let naming = null;

let dragType = null; // 'card' or 'column'
let draggingCardId = null;

function readState() {
    try {
        const saved = JSON.parse(localStorage.getItem(storageKey));
        if (!Array.isArray(saved?.boards) || !saved.boards.every(board => Array.isArray(board?.columns))) return;
        for (const board of saved.boards) {
            for (const column of board.columns) if (!Array.isArray(column.cards)) column.cards = [];
        }
        state = saved;
        if (!state.boards[state.activeBoard]) state.activeBoard = 0;
    } catch {
        // Start with the example when the stored boards cannot be read.
    }
}

function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
}

function iconText(className, icon, text) {
    const node = element('span', className);
    node.innerHTML = `<i class="bi ${icon}" aria-hidden="true"></i>`;
    node.append(text);
    return node;
}

function button(className, icon, label, action, showText = false) {
    const node = element('button', className);
    node.type = 'button';
    node.innerHTML = `<i class="bi ${icon}" aria-hidden="true"></i>`;
    if (showText) node.append(label);
    else {
        node.title = label;
        node.setAttribute('aria-label', label);
    }
    node.addEventListener('click', action);
    return node;
}

function render() {
    renderSidebar();
    renderBoard();
    try {
        localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
        byId('status').textContent = 'The browser did not let this page save.';
    }
}

function renderSidebar() {
    byId('sidebar-list').replaceChildren(...state.boards.map((board, index) => {
        const tab = element('button', '', board.name);
        tab.type = 'button';
        tab.title = board.name;
        tab.setAttribute('aria-pressed', String(index === state.activeBoard));
        tab.addEventListener('click', () => switchBoard(index));
        return tab;
    }));
    byId('sidebar-list').hidden = byId('edit-board').hidden = !state.boards.length;
    byId('add-column').disabled = !currentBoard();
    byId('add-card').disabled = !currentBoard()?.columns.length;
}

function switchBoard(index) {
    state.activeBoard = index;
    render();
    canvas.scrollLeft = 0;
    byId('sidebar-list').children[index]?.focus();
    showActiveBoard();
}

function showActiveBoard() {
    byId('sidebar-list').children[state.activeBoard]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function dateText(value) {
    const date = new Date(value + 'T00:00');
    if (isNaN(date)) return value;
    const sameYear = date.getFullYear() === new Date().getFullYear();
    return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric' });
}

function cardNode(card, colIdx, cardIdx, isDone) {
    const node = element('div', 'card');
    node.id = 'c-' + card.id;
    node.dataset.id = card.id;
    node.draggable = true;
    node.tabIndex = 0;
    node.role = 'button';
    const priority = priorityNames[card.priority] ? card.priority : 'low';
    const meta = element('div', 'card-meta');
    meta.append(iconText('priority-' + priority, 'bi-flag-fill', priorityNames[priority]));
    if (card.tag) meta.append(element('span', 'tag', card.tag));
    if (card.date) {
        const late = !isDone && card.date < new Date().toLocaleDateString('en-CA');
        const date = iconText('card-date' + (late ? ' late' : ''), 'bi-calendar3', dateText(card.date));
        date.title = late ? 'Overdue' : 'Due date';
        meta.append(date);
    }
    node.append(element('div', 'card-title', card.title), meta);
    node.addEventListener('click', () => openModal(colIdx, cardIdx));
    node.addEventListener('keydown', event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        openModal(colIdx, cardIdx);
    });
    node.addEventListener('dragstart', event => {
        event.stopPropagation(); // Otherwise the column is dragged too.
        event.dataTransfer.setData('text/plain', card.title);
        dragType = 'card';
        draggingCardId = String(card.id);
        node.classList.add('dragging');
    });
    node.addEventListener('dragend', event => {
        event.stopPropagation();
        if (dragType !== 'card') return;
        dragType = null;
        render(); // Dropped outside a column: put the card back.
    });
    return node;
}

function renderBoard() {
    const board = currentBoard();
    const scrolled = canvas.scrollLeft;
    if (!board?.columns.length) {
        const empty = element('div', 'tool-empty');
        empty.innerHTML = '<i class="bi bi-kanban" aria-hidden="true"></i>';
        empty.append(
            element('strong', '', board ? 'This board has no columns' : 'No boards yet'),
            board ? button('primary', 'bi-plus-lg', 'Add column', addColumn, true) : button('primary', 'bi-plus-lg', 'New board', addBoard, true)
        );
        canvas.replaceChildren(empty);
        return;
    }
    canvas.replaceChildren(...board.columns.map((col, colIdx) => {
        const node = element('section', 'column');
        node.dataset.colIdx = colIdx;
        node.draggable = true;
        node.setAttribute('aria-label', col.title);
        node.addEventListener('dragstart', event => {
            event.dataTransfer.setData('text/plain', col.title);
            dragType = 'column';
            node.classList.add('dragging');
        });
        node.addEventListener('dragend', handleColumnDragEnd);
        node.addEventListener('dragover', event => handleCardDragOver(event, node));
        node.addEventListener('dragleave', event => {
            if (!node.contains(event.relatedTarget)) node.classList.remove('drag-active');
        });
        node.addEventListener('drop', event => handleCardDrop(event, node));

        const header = element('div', 'column-header');
        header.append(
            element('h2', '', col.title),
            element('span', 'tool-badge', col.cards.length),
            button('ghost small icon', 'bi-pencil', 'Edit column ' + col.title, () => editColumn(colIdx))
        );
        const list = element('div', 'card-list');
        const isDone = colIdx === board.columns.length - 1 || /\b(done|finished|completed?|archived?)\b/i.test(col.title);
        list.append(...col.cards.map((card, cardIdx) => cardNode(card, colIdx, cardIdx, isDone)), element('p', 'kan-none'));
        node.append(header, list, button('ghost kan-add', 'bi-plus-lg', 'Add card', () => addTask(colIdx), true));
        return node;
    }));
    canvas.scrollLeft = scrolled;
    filterCards();
}

/* --- Dragging --- */
function elementAfter(container, selector, position, start, size) {
    return [...container.querySelectorAll(selector)].find(child => {
        const box = child.getBoundingClientRect();
        return position < box[start] + box[size] / 2;
    });
}

function handleCanvasDragOver(event) {
    if (dragType !== 'column') return;
    event.preventDefault();
    const after = elementAfter(canvas, '.column:not(.dragging)', event.clientX, 'left', 'width');
    canvas.insertBefore(canvas.querySelector('.column.dragging'), after || null);
}

function handleColumnDragEnd() {
    if (dragType !== 'column') return;
    dragType = null;
    const board = currentBoard();
    board.columns = [...canvas.querySelectorAll('.column')].map(node => board.columns[node.dataset.colIdx]);
    render();
}

function handleCardDragOver(event, column) {
    if (dragType !== 'card') return;
    event.preventDefault();
    canvas.querySelectorAll('.drag-active').forEach(node => node !== column && node.classList.remove('drag-active'));
    column.classList.add('drag-active');
    const list = column.querySelector('.card-list');
    const after = elementAfter(list, '.card:not(.dragging):not([hidden])', event.clientY, 'top', 'height');
    list.insertBefore(canvas.querySelector('.card.dragging'), after || list.querySelector('.kan-none'));
}

function handleCardDrop(event, column) {
    if (dragType !== 'card') return;
    event.preventDefault();
    const { columns } = currentBoard();
    const from = columns.find(col => col.cards.some(card => String(card.id) === draggingCardId));
    if (!from) return;
    const index = [...column.querySelectorAll('.card')].findIndex(node => node.dataset.id === draggingCardId);
    const [card] = from.cards.splice(from.cards.findIndex(item => String(item.id) === draggingCardId), 1);
    columns[column.dataset.colIdx].cards.splice(index, 0, card);
    dragType = null;
    render();
}

canvas.addEventListener('dragover', handleCanvasDragOver);

/* --- Search --- */
function filterCards() {
    const query = byId('searchBar').value.trim().toLowerCase();
    let found = 0;
    canvas.querySelectorAll('.column').forEach(column => {
        const cards = [...column.querySelectorAll('.card')];
        cards.forEach(card => { card.hidden = !card.textContent.toLowerCase().includes(query); });
        const shown = cards.filter(card => !card.hidden).length;
        found += shown;
        column.querySelector('.tool-badge').textContent = query ? `${shown} of ${cards.length}` : cards.length;
        column.querySelector('.kan-none').textContent = query && cards.length ? 'No match' : 'No cards yet';
    });
    byId('status').textContent = query ? `${found} cards found` : '';
}

/* --- Cards --- */
function addTask(colIdx) {
    openModal(colIdx, null);
}

function openModal(col, card) {
    editingRef = { col, card };
    const { columns } = currentBoard();
    const data = card === null ? { title: '', priority: 'low', tag: '', date: '' } : columns[col].cards[card];
    byId('task-dialog-title').textContent = card === null ? 'New card' : 'Edit card';
    byId('m-column').replaceChildren(...columns.map((column, index) => new Option(column.title, index, false, index === col)));
    byId('m-title').value = data.title;
    byId('m-priority').value = priorityNames[data.priority] ? data.priority : 'low';
    byId('m-tag').value = data.tag || '';
    byId('m-date').value = data.date || '';
    byId('m-delete').hidden = card === null;
    taskDialog.showModal();
}

function closeModal() {
    taskDialog.close();
}

function saveTask() {
    if (!editingRef) return;
    const { columns } = currentBoard();
    const { col, card } = editingRef;
    const data = card === null ? { id: newId() } : columns[col].cards[card];
    data.title = byId('m-title').value.trim() || 'New card';
    data.priority = byId('m-priority').value;
    data.tag = byId('m-tag').value.trim();
    data.date = byId('m-date').value;
    const target = Number(byId('m-column').value);
    if (card === null) columns[target].cards.push(data);
    else if (target !== col) {
        columns[col].cards.splice(card, 1);
        columns[target].cards.push(data);
    }
    closeModal();
    render();
    byId('c-' + data.id)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function deleteTask() {
    if (!editingRef) return;
    currentBoard().columns[editingRef.col].cards.splice(editingRef.card, 1);
    closeModal();
    render();
}

/* --- Names of boards and columns --- */
function editName({ title, value = '', save, remove, warning = '', column = null }) {
    naming = { save, remove, warning, column };
    byId('name-dialog-title').textContent = title;
    byId('n-name').value = value;
    byId('n-delete').hidden = !remove;
    byId('n-delete').querySelector('span').textContent = 'Delete';
    byId('n-warning').textContent = '';
    byId('n-move').hidden = column === null;
    updateMoveButtons();
    nameDialog.showModal();
    byId('n-name').select();
}

function updateMoveButtons() {
    if (naming.column === null) return;
    byId('n-left').disabled = naming.column === 0;
    byId('n-right').disabled = naming.column === currentBoard().columns.length - 1;
}

function moveColumn(step) {
    const { columns } = currentBoard();
    const from = naming.column;
    columns.splice(from + step, 0, columns.splice(from, 1)[0]);
    naming.column += step;
    updateMoveButtons();
    render();
    canvas.children[naming.column].scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function cardCount(count) {
    return count ? ' and its ' + (count === 1 ? 'card' : count + ' cards') : '';
}

function addBoard() {
    editName({
        title: 'New board',
        save: name => {
            state.boards.push({ name, columns: [{ id: newId(), title: 'To do', cards: [] }, { id: newId(), title: 'Done', cards: [] }] });
            state.activeBoard = state.boards.length - 1;
        }
    });
}

function editBoard() {
    const board = currentBoard();
    const count = board.columns.reduce((sum, column) => sum + column.cards.length, 0);
    editName({
        title: 'Edit board',
        value: board.name,
        save: name => { board.name = name; },
        remove: () => {
            state.boards.splice(state.activeBoard, 1);
            state.activeBoard = Math.max(0, state.activeBoard - 1);
        },
        warning: `This deletes the board${cardCount(count)}. It cannot be undone.`
    });
}

function addColumn() {
    editName({
        title: 'New column',
        save: title => { currentBoard().columns.push({ id: newId(), title, cards: [] }); }
    });
}

function editColumn(index) {
    const column = currentBoard().columns[index];
    editName({
        title: 'Edit column',
        value: column.title,
        column: index,
        save: title => { column.title = title; },
        remove: () => { currentBoard().columns.splice(currentBoard().columns.indexOf(column), 1); },
        warning: column.cards.length ? `This deletes the column${cardCount(column.cards.length)}. It cannot be undone.` : ''
    });
}

byId('name-form').addEventListener('submit', event => {
    event.preventDefault();
    const name = byId('n-name').value.trim();
    if (!name) {
        byId('n-warning').textContent = 'Type a name first.';
        return;
    }
    const isNew = !naming.remove;
    naming.save(name);
    nameDialog.close();
    render();
    if (isNew) canvas.lastElementChild.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    showActiveBoard();
});

// Deleting cards with it takes a second click on the same button.
byId('n-delete').addEventListener('click', () => {
    const warning = byId('n-warning');
    if (naming.warning && warning.textContent !== naming.warning) {
        warning.textContent = naming.warning;
        byId('n-delete').querySelector('span').textContent = 'Delete anyway';
        return;
    }
    naming.remove();
    nameDialog.close();
    render();
});

byId('n-left').addEventListener('click', () => moveColumn(-1));
byId('n-right').addEventListener('click', () => moveColumn(1));
byId('n-cancel').addEventListener('click', () => nameDialog.close());
byId('m-cancel').addEventListener('click', closeModal);
byId('m-delete').addEventListener('click', deleteTask);
byId('add-board').addEventListener('click', addBoard);
byId('edit-board').addEventListener('click', editBoard);
byId('add-column').addEventListener('click', addColumn);
byId('add-card').addEventListener('click', () => addTask(0));
byId('searchBar').addEventListener('input', filterCards);
byId('task-form').addEventListener('submit', event => {
    event.preventDefault();
    saveTask();
});
taskDialog.addEventListener('close', () => { editingRef = null; });
for (const dialog of [taskDialog, nameDialog]) {
    // Only a press that starts on the backdrop closes it, not a text selection that ends there.
    dialog.addEventListener('pointerdown', event => {
        const box = dialog.getBoundingClientRect();
        const outside = event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
        if (event.target === dialog && outside) dialog.close();
    });
}

function describeCurrentAssets() {
    const text = JSON.stringify(state, null, 2);
    return [{
        kind: 'text',
        title: 'Kanban Board JSON',
        fileName: 'kanban-board.json',
        mimeType: 'application/json',
        textContent: text,
        previewKind: 'text',
        previewText: text,
        sourceDetail: 'Kanban board state data.',
        metadata: { sourceTool: 'kanban', resourceFormat: 'kanban-json' }
    }];
}

window.__urageToolDescribeCurrentAssets = describeCurrentAssets;
window.__urageToolDescribeCurrentAsset = () => describeCurrentAssets()[0] || null;

readState();
render();
