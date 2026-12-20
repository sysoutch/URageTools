window.registerDashboardThemeSync();
const $ = id => document.getElementById(id);
const NODE_WIDTH = 280;
const EXTRA_COLORS = ["#b36ae2", "#e08e45", "#d6589f", "#5b7fe8"];

let characters = [
    { name: "Protagonist", color: "#00a3c4" },
    { name: "Antagonist", color: "#e5484d" },
    { name: "System", color: "#8b8f98" },
    { name: "Villager", color: "#3fa34d" }
];
let nodes = [];
let connections = [];
let variables = ["gold", "has_key"];
let nodeIdCounter = 1;
let selectedId = null;
let pickedLink = null;
let undoState = null;

// Zoom/Pan State
let scale = 1;
let offsetX = 0;
let offsetY = 0;

const viewport = $("viewport");
const content = $("canvas-content");
const svgLayer = $("svg-layer");
const nodeElement = id => $(`node-${id}`);
const colorOf = name => characters.find(character => character.name === name)?.color || "#8b8f98";
const nextColor = () => EXTRA_COLORS[characters.length % EXTRA_COLORS.length];

function make(tag, props = {}, ...children) {
    const element = Object.assign(document.createElement(tag), props);
    element.append(...children);
    return element;
}

function iconButton(icon, label, onclick, className = "small icon ghost") {
    const button = make("button", { type: "button", className, title: label, onclick });
    if (icon) button.append(make("i", { className: `bi bi-${icon}` }));
    button.setAttribute("aria-label", label);
    return button;
}

function setStatus(message, tone = "") {
    $("status").textContent = message;
    $("status").dataset.tone = tone;
}

/* ---------- View ---------- */

function updateTransform() {
    content.style.transform = `translate(${offsetX}px, ${offsetY}px) scale(${scale})`;
    viewport.style.backgroundPosition = `${offsetX}px ${offsetY}px`;
    const dots = 24 * scale * (scale < 0.5 ? 4 : 1);
    viewport.style.backgroundSize = `${dots}px ${dots}px`;
    $("zoomDisplay").textContent = Math.round(scale * 100) + "%";
}

function zoomTo(newScale, x = viewport.clientWidth / 2, y = viewport.clientHeight / 2) {
    newScale = Math.min(Math.max(0.2, newScale), 2);
    offsetX = x - (x - offsetX) / scale * newScale;
    offsetY = y - (y - offsetY) / scale * newScale;
    scale = newScale;
    updateTransform();
}

function showAll(smallest = 0.2) {
    if (!nodes.length) return;
    const boxes = nodes.map(node => [node.x, node.y, node.x + NODE_WIDTH, node.y + nodeElement(node.id).offsetHeight]);
    const left = Math.min(...boxes.map(box => box[0])), top = Math.min(...boxes.map(box => box[1]));
    const width = Math.max(...boxes.map(box => box[2])) - left, height = Math.max(...boxes.map(box => box[3])) - top;
    const { clientWidth, clientHeight } = viewport;
    scale = Math.max(smallest, Math.min((clientWidth - 64) / width, (clientHeight - 48) / height, 1.25));
    // What does not fit starts at the first line instead of in the middle.
    offsetX = Math.max(28, (clientWidth - width * scale) / 2) - left * scale;
    offsetY = Math.max(20, (clientHeight - height * scale) / 2) - top * scale;
    updateTransform();
}

/* ---------- Variables and characters ---------- */

function freeName(base, taken, join) {
    let name = base;
    for (let i = 2; taken.includes(name); i++) name = base + join + i;
    return name;
}

// Takes a new name from a field, or puts the old one back and says why.
function acceptName(input, old, others, what) {
    const value = input.value.trim();
    if (value && !others.includes(value)) return value;
    setStatus(value ? `There already is a ${what} called ${value}.` : `A ${what} needs a name.`, "error");
    input.value = old;
    return null;
}

function addVariable() {
    variables.push(freeName("new_variable", variables, "_"));
    renderVariables();
    $("varList").querySelector(".var-item:last-child input").select();
}

function renderVariables() {
    $("varList").replaceChildren(...variables.map((name, i) => {
        const input = make("input", { type: "text", value: name, spellcheck: false });
        input.setAttribute("aria-label", `Variable ${i + 1}`);
        input.onchange = () => {
            const value = acceptName(input, variables[i], variables.filter((_, j) => j !== i), "variable");
            if (!value) return;
            variables[i] = value;
            renderVariables();
        };
        return make("div", { className: "var-item" }, input, iconButton("x-lg", `Remove ${name}`, () => {
            keepForUndo(`${name} removed.`);
            variables.splice(i, 1);
            renderVariables();
        }));
    }));
    $("varNames").replaceChildren(...variables.map(name => make("option", { value: name })));
}

function addCharacter() {
    characters.push({ name: freeName("New character", characters.map(({ name }) => name), " "), color: nextColor() });
    renderCharacters();
    renderAll();
    $("castList").querySelector(".var-item:last-child input[type=text]").select();
}

function renderCharacters() {
    $("castList").replaceChildren(...characters.map((character, i) => {
        const color = make("input", { type: "color", value: character.color });
        color.setAttribute("aria-label", `Color of ${character.name}`);
        color.oninput = () => {
            character.color = color.value;
            nodes.forEach(paintNode);
            drawLinks();
        };
        const input = make("input", { type: "text", value: character.name });
        input.setAttribute("aria-label", `Character ${i + 1}`);
        input.onchange = () => {
            const value = acceptName(input, character.name, characters.filter(other => other !== character).map(({ name }) => name), "character");
            if (!value) return;
            nodes.forEach(node => { if (node.character === character.name) node.character = value; });
            character.name = value;
            renderCharacters();
            renderAll();
        };
        const remove = iconButton("x-lg", `Remove ${character.name}`, () => {
            const lines = nodes.filter(node => node.character === character.name).length;
            if (lines) {
                setStatus(`${character.name} still speaks in ${lines === 1 ? "1 line" : lines + " lines"}. Give them to someone else first.`, "error");
                return;
            }
            keepForUndo(`${character.name} removed.`);
            characters.splice(i, 1);
            renderCharacters();
            renderAll();
        });
        remove.disabled = characters.length === 1;
        return make("div", { className: "var-item" }, color, input, remove);
    }));
}

/* ---------- Lines ---------- */

function addNode(x, y) {
    if (x === undefined) { // In the middle of what is visible, beside earlier ones.
        x = (viewport.clientWidth / 2 - offsetX) / scale - NODE_WIDTH / 2;
        y = (viewport.clientHeight / 2 - offsetY) / scale - 140;
        while (nodes.some(node => Math.abs(node.x - x) < 20 && Math.abs(node.y - y) < 20)) { x += 32; y += 32; }
    }
    const node = { id: nodeIdCounter++, x: Math.round(x), y: Math.round(y), type: "speech", character: characters[0].name, text: "", condition: "", action: "" };
    nodes.push(node);
    renderNode(node);
    return node;
}

function renderNode(node) {
    const header = make("div", { className: "node-header" }, make("span", { textContent: `Line ${node.id}` }),
        iconButton("copy", `Duplicate line ${node.id}`, () => duplicateNode(node.id)),
        iconButton("trash", `Delete line ${node.id}`, () => removeNode(node.id)));

    const field = (tag, key, label, props = {}, ...children) => {
        const element = make(tag, props, ...children);
        element.value = node[key];
        element.setAttribute("aria-label", label);
        element.oninput = () => updateNode(node.id, key, element.value);
        return element;
    };
    const logic = (key, label, title, placeholder) => {
        const input = field("input", key, title, { type: "text", className: "logic-field", placeholder, title, spellcheck: false, id: `${key}-${node.id}` });
        input.setAttribute("list", "varNames");
        return [make("label", { textContent: label, title, htmlFor: input.id }), input];
    };
    const body = make("div", { className: "node-content" },
        make("div", { className: "node-who" },
            field("select", "type", "Type", {}, make("option", { value: "speech", textContent: "Speech" }), make("option", { value: "choice", textContent: "Choice" })),
            field("select", "character", "Character", {}, ...characters.map(({ name }) => make("option", { value: name, textContent: name })))),
        field("textarea", "text", "Text", { placeholder: "What is said" }),
        make("div", { className: "logic" },
            ...logic("condition", "If", "Only shown when this is true", "Always"),
            ...logic("action", "Set", "Changes this when it is shown", "Nothing")));

    const outDot = iconButton("", `Connect line ${node.id}: drag to another line`, null, "dot out-dot");
    outDot.onpointerdown = event => initLink(event, node.id);

    const div = make("div", { className: "node", id: `node-${node.id}` }, header, body, make("span", { className: "dot in-dot" }), outDot);
    div.onpointerdown = event => startDrag(event, node);
    div.addEventListener("focusin", () => select(node.id));
    content.append(div);
    paintNode(node);
    $("emptyTree").hidden = true;
}

function paintNode(node) {
    const element = nodeElement(node.id);
    element.className = `node node-type-${node.type}${node.id === selectedId ? " selected" : ""}`;
    element.style.left = node.x + "px";
    element.style.top = node.y + "px";
    element.style.setProperty("--who", colorOf(node.character));
}

function renderAll() {
    content.querySelectorAll(".node").forEach(element => element.remove());
    nodes.forEach(renderNode);
    $("emptyTree").hidden = nodes.length > 0;
    drawLinks();
}

function updateNode(id, field, value) {
    const node = nodes.find(n => n.id === id);
    node[field] = value;
    if (field === "type" || field === "character") {
        paintNode(node);
        drawLinks();
    }
}

function select(id) {
    if (id === selectedId) return;
    selectedId = id;
    nodes.forEach(paintNode);
}

function removeNode(id) {
    keepForUndo(`Line ${id} deleted.`);
    nodes = nodes.filter(n => n.id !== id);
    connections = connections.filter(c => c.from !== id && c.to !== id);
    selectedId = null;
    renderAll();
}

function duplicateNode(id) {
    const node = { ...nodes.find(n => n.id === id), id: nodeIdCounter++ };
    node.x += 40;
    node.y += 40;
    nodes.push(node);
    renderNode(node);
    select(node.id);
}

/* ---------- Undo for everything that deletes ---------- */

function keepForUndo(message) {
    undoState = JSON.stringify({ variables, nodes, connections, characters });
    $("undo").hidden = false;
    setStatus(message);
}

function undo() {
    if (!undoState) return;
    ({ variables, nodes, connections, characters } = JSON.parse(undoState));
    nodeIdCounter = Math.max(nodeIdCounter, ...nodes.map(node => node.id + 1));
    undoState = pickedLink = null;
    $("undo").hidden = true;
    renderVariables();
    renderCharacters();
    renderAll();
    setStatus("Undone.", "success");
}

/* ---------- Pointer: move lines, connect them, move the view ---------- */

function track(event, onMove, onEnd) {
    const move = next => { if (next.pointerId === event.pointerId) onMove(next); };
    const end = next => {
        if (next.pointerId !== event.pointerId) return;
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", end);
        window.removeEventListener("pointercancel", end);
        onEnd?.(next);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
}

function startDrag(event, node) {
    if (event.button === 1) return; // The middle button moves the view.
    event.stopPropagation();
    select(node.id);
    if (event.target.closest("button, select, textarea, input, label")) return;
    event.preventDefault();
    document.activeElement?.blur();
    const start = { x: node.x - event.clientX / scale, y: node.y - event.clientY / scale };
    track(event, next => {
        node.x = Math.round(start.x + next.clientX / scale);
        node.y = Math.round(start.y + next.clientY / scale);
        paintNode(node);
        drawLinks();
    });
}

function initLink(event, fromId) {
    event.stopPropagation();
    event.preventDefault();
    event.target.releasePointerCapture?.(event.pointerId); // Touch holds on to the dot otherwise.
    const lineAt = next => document.elementFromPoint(next.clientX, next.clientY)?.closest(".node");
    const draft = document.createElementNS("http://www.w3.org/2000/svg", "path");
    draft.setAttribute("stroke", colorOf(nodes.find(n => n.id === fromId).character));
    draft.setAttribute("stroke-dasharray", "6 6");
    svgLayer.append(draft);
    track(event, next => {
        const rect = viewport.getBoundingClientRect();
        draft.setAttribute("d", curve(...exitOf(fromId), (next.clientX - rect.left - offsetX) / scale, (next.clientY - rect.top - offsetY) / scale));
        const target = lineAt(next);
        content.querySelectorAll(".node").forEach(element => element.classList.toggle("target", element === target && target !== nodeElement(fromId)));
    }, next => {
        const target = lineAt(next);
        nodes.forEach(paintNode);
        const to = nodes.find(n => nodeElement(n.id) === target);
        if (to && to.id !== fromId) connect(fromId, to.id);
        else drawLinks();
    });
}

function connect(from, to) {
    if (connections.some(c => c.from === from && c.to === to)) setStatus(`Line ${from} already leads to line ${to}.`);
    else {
        connections.push({ from, to });
        setStatus(`Line ${from} leads to line ${to}.`, "success");
    }
    drawLinks();
}

/* ---------- Connections ---------- */

const curve = (x1, y1, x2, y2) => {
    const bend = Math.max(50, Math.abs(x2 - x1) / 2);
    return `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`;
};

function exitOf(id) {
    const element = nodeElement(id);
    return [element.offsetLeft + element.offsetWidth, element.offsetTop + element.offsetHeight / 2];
}

function drawPath(link, d, className) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    path.setAttribute("class", className);
    path.setAttribute("stroke", colorOf(nodes.find(n => n.id === link.from).character));
    svgLayer.append(path);
    return path;
}

function drawLinks() {
    svgLayer.replaceChildren();
    content.querySelector(".cut-link")?.remove();
    for (const link of connections) {
        const target = nodeElement(link.to);
        const [x1, y1] = exitOf(link.from);
        const x2 = target.offsetLeft, y2 = target.offsetTop + target.offsetHeight / 2;
        const d = curve(x1, y1, x2, y2);
        drawPath(link, d, link === pickedLink ? "picked" : "line");
        drawPath(link, d, "hit").onpointerdown = event => { // A wide invisible copy that is easy to click.
            if (event.button) return;
            event.stopPropagation();
            select(null);
            pickedLink = link;
            drawLinks();
        };
        if (link !== pickedLink) continue;
        const cut = iconButton("x-lg", `Remove the connection from line ${link.from} to line ${link.to}`, removePickedLink, "cut-link");
        cut.style.left = (x1 + x2) / 2 + "px";
        cut.style.top = (y1 + y2) / 2 + "px";
        cut.onpointerdown = event => event.stopPropagation();
        content.append(cut);
    }
}

function removePickedLink() {
    keepForUndo("Connection removed.");
    connections = connections.filter(link => link !== pickedLink);
    pickedLink = null;
    drawLinks();
}

/* ---------- File ---------- */

const treeText = () => JSON.stringify({ variables, nodes, connections }, null, 2);

function exportData() {
    const url = URL.createObjectURL(new Blob([treeText()], { type: "application/json" }));
    make("a", { href: url, download: "urage_engine_data.json" }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus("urage_engine_data.json saved.", "success");
}

async function openTree(file) {
    if (!file) return;
    let data;
    try {
        data = JSON.parse(await file.text());
        if (!data.nodes.every(node => node && typeof node === "object")) throw new Error();
    } catch {
        setStatus(`${file.name} is not a dialogue tree. Open a JSON file exported here.`, "error");
        return;
    }
    keepForUndo(`${file.name} opened.`);
    const list = value => Array.isArray(value) ? value : [];
    const text = value => value === undefined || value === null ? "" : String(value);
    // Keep number ids; words used as ids by other programs become numbers.
    const plain = data.nodes.every(node => Number.isInteger(node.id) && node.id > 0) && new Set(data.nodes.map(node => node.id)).size === data.nodes.length;
    const ids = new Map(data.nodes.map((node, index) => [String(node.id), plain ? node.id : index + 1]));
    nodes = data.nodes.map((node, index) => ({
        id: plain ? node.id : index + 1,
        x: Number(node.x) || 0,
        y: Number(node.y) || 0,
        type: node.type === "choice" ? "choice" : "speech",
        character: text(node.character) || characters[0].name,
        text: text(node.text),
        condition: text(node.condition),
        action: text(node.action)
    }));
    connections = list(data.connections)
        .map(link => ({ from: ids.get(String(link?.from)), to: ids.get(String(link?.to)) }))
        .filter(({ from, to }) => from && to);
    variables = [...new Set(list(data.variables).map(String))];
    for (const { character } of nodes) {
        if (!characters.some(({ name }) => name === character)) characters.push({ name: character, color: nextColor() });
    }
    nodeIdCounter = Math.max(0, ...nodes.map(node => node.id)) + 1;
    selectedId = pickedLink = null;
    renderVariables();
    renderCharacters();
    renderAll();
    showAll();
}

function describeCurrentAssets() {
    const text = treeText();
    return [{
        kind: "text",
        title: "Dialogue Tree Engine Data",
        fileName: "urage_engine_data.json",
        mimeType: "application/json",
        textContent: text,
        previewKind: "text",
        previewText: text,
        sourceDetail: "Dialogue tree graph data for engine import.",
        metadata: { sourceTool: "dialogue-tree-visualizer", resourceFormat: "dialogue-tree-json" }
    }];
}

window.__urageToolDescribeCurrentAssets = describeCurrentAssets;
window.__urageToolDescribeCurrentAsset = () => describeCurrentAssets()[0] || null;

/* ---------- Start ---------- */

function init() {
    renderVariables();
    renderCharacters();
    // A small example, so the first look shows what a tree is.
    const sample = [
        [0, 170, "speech", "Villager", "Hello there! What brings you to this village?", "", ""],
        [380, 0, "choice", "Protagonist", "I'm looking for the ancient ruins.", "", ""],
        [380, 340, "choice", "Protagonist", "I have the key. Let me through.", "has_key", ""],
        [760, 170, "speech", "Villager", "They hold great treasures, but also great dangers.", "", "gold = 5"]
    ];
    nodes = sample.map(([x, y, type, character, text, condition, action]) => ({ id: nodeIdCounter++, x, y, type, character, text, condition, action }));
    connections = [[1, 2], [1, 3], [2, 4], [3, 4]].map(([from, to]) => ({ from, to }));
    renderAll();
    showAll(innerWidth < 860 ? 1 : 0.6);
}

$("addVariable").onclick = addVariable;
$("addCharacter").onclick = addCharacter;
$("addNode").onclick = () => {
    const node = addNode();
    nodeElement(node.id).querySelector("textarea").focus({ preventScroll: true });
};
$("exportData").onclick = exportData;
$("undo").onclick = undo;
$("zoomIn").onclick = () => zoomTo(scale * 1.25);
$("zoomOut").onclick = () => zoomTo(scale / 1.25);
$("zoomFit").onclick = () => showAll();
$("openFile").onchange = event => {
    openTree(event.target.files[0]);
    event.target.value = "";
};

viewport.addEventListener("wheel", event => {
    event.preventDefault();
    const rect = viewport.getBoundingClientRect();
    zoomTo(scale * (event.deltaY > 0 ? 0.9 : 1.1), event.clientX - rect.left, event.clientY - rect.top);
}, { passive: false });
// Focusing a field outside the view would scroll it there and shift everything.
viewport.addEventListener("scroll", () => viewport.scrollTo(0, 0));

const fingers = new Map();
viewport.addEventListener("pointerdown", event => {
    if (event.button === 2) return;
    event.preventDefault();
    document.activeElement?.blur();
    select(null);
    pickedLink = null;
    drawLinks();
    viewport.classList.add("panning");
    fingers.set(event.pointerId, event);
    track(event, next => {
        const last = fingers.get(event.pointerId);
        const other = [...fingers.values()].find(finger => finger.pointerId !== event.pointerId);
        fingers.set(event.pointerId, next);
        offsetX += (next.clientX - last.clientX) / fingers.size;
        offsetY += (next.clientY - last.clientY) / fingers.size;
        if (other) { // Two fingers zoom.
            const rect = viewport.getBoundingClientRect();
            const gap = point => Math.hypot(point.clientX - other.clientX, point.clientY - other.clientY) || 1;
            zoomTo(scale * gap(next) / gap(last), (next.clientX + other.clientX) / 2 - rect.left, (next.clientY + other.clientY) / 2 - rect.top);
        } else updateTransform();
    }, () => {
        fingers.delete(event.pointerId);
        if (!fingers.size) viewport.classList.remove("panning");
    });
});

document.addEventListener("keydown", event => {
    if (event.target.closest("input, textarea, select")) return;
    if ((event.ctrlKey || event.metaKey) && event.key === "z") undo();
    else if (event.key !== "Delete" && event.key !== "Backspace") return;
    else if (pickedLink) removePickedLink();
    else if (selectedId !== null) removeNode(selectedId);
    event.preventDefault();
});
for (const type of ["dragover", "drop"]) {
    viewport.addEventListener(type, event => {
        event.preventDefault();
        if (type === "drop") openTree(event.dataTransfer.files[0]);
    });
}

init();
