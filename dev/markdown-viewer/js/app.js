const app = document.querySelector(".mdv");
const readmeContent = document.getElementById("readmeContent");
const source = document.getElementById("markdownSource");
const readScroll = document.getElementById("readScroll");
const outline = document.getElementById("outline");
const statusLine = document.getElementById("viewerStatus");

function setStatus(text, tone = "") {
    statusLine.textContent = text;
    statusLine.dataset.tone = tone;
}

function setView(view) {
    app.dataset.view = view === "read" && !source.value.trim() ? "empty" : view;
    document.querySelectorAll("[data-view-button]").forEach(button => {
        button.setAttribute("aria-pressed", String(button.dataset.viewButton === app.dataset.view));
        button.disabled = button.dataset.viewButton === "read" && !source.value.trim();
    });
    if (app.dataset.view === "edit") source.focus();
    markSection();
}

function renderOutline() {
    const headings = [...readmeContent.querySelectorAll("h1, h2, h3")];
    const top = Math.min(...headings.map(heading => Number(heading.tagName[1])));
    outline.hidden = headings.length < 3;
    outline.replaceChildren(...headings.map(heading => {
        const link = document.createElement("a");
        link.href = "#" + heading.id;
        link.textContent = heading.textContent;
        link.dataset.depth = Number(heading.tagName[1]) - top;
        return link;
    }));
    markSection();
}

function markSection() {
    if (outline.hidden) return;
    const edge = readScroll.getBoundingClientRect().top + 80;
    const atEnd = readScroll.scrollTop > 0 && readScroll.scrollTop + readScroll.clientHeight >= readScroll.scrollHeight - 2;
    const passed = [...readmeContent.querySelectorAll("h1, h2, h3")].filter(heading => heading.getBoundingClientRect().top <= edge).length - 1;
    const current = atEnd ? outline.children.length - 1 : Math.max(0, passed);
    [...outline.children].forEach((link, index) => link.toggleAttribute("aria-current", index === current));
}

function render(title) {
    const markdown = source.value;
    readmeContent.innerHTML = markdownToHtml(markdown);
    document.querySelectorAll(".mdv-output button").forEach(button => { button.disabled = !markdown.trim(); });
    document.querySelector('[data-view-button="read"]').disabled = !markdown.trim();
    const current = window.__urageMarkdownViewerCurrent;
    window.__urageMarkdownViewerCurrent = {
        markdown,
        html: readmeContent.innerHTML,
        title: String(title || current?.title || "Markdown").trim() || "Markdown"
    };
    renderOutline();
}

function showMarkdownContent(markdown, title) {
    if (title) document.title = title;
    source.value = String(markdown || "");
    source.setSelectionRange(0, 0);
    source.scrollTop = 0;
    render(title);
    setStatus(title || "");
    setView("read");
    readScroll.scrollTop = 0;
}

async function loadReadmeFromQuery() {
    const params = new URLSearchParams(window.location.search);
    const src = String(params.get("src") || "").trim();
    if (!src) return;
    markdownBaseUrl = String(params.get("base") || src.replace(/[^/]+$/, "") || "").trim();
    const response = await fetch(src);
    if (!response.ok) throw new Error(`The file could not be loaded (error ${response.status}).`);
    showMarkdownContent(await response.text(), String(params.get("title") || "README").trim());
}

async function loadFile(file = document.getElementById("fileInput").files[0]) {
    if (!file) return;
    if (!/\.(md|markdown|mdown|txt)$/i.test(file.name)) {
        setStatus(`${file.name} is not a Markdown or text file.`, "error");
        return;
    }
    try {
        const text = await file.text();
        markdownBaseUrl = "";
        showMarkdownContent(text, file.name);
        if (!text.trim()) setStatus(`${file.name} is empty.`, "error");
    } catch {
        setStatus(`${file.name} could not be read. Try opening it again.`, "error");
    }
}

function baseName() {
    const title = window.__urageMarkdownViewerCurrent?.title || "markdown";
    return title.toLowerCase().replace(/\.(md|markdown|mdown|txt)$/, "").replace(/[^\w.\-]+/g, "-").replace(/^-+|-+$/g, "") || "readme";
}

function download(name, text, type) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type }));
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    setStatus(`Saved ${name}.`, "success");
}

document.getElementById("fileInput").addEventListener("change", event => {
    void loadFile(event.target.files[0]);
    event.target.value = "";
});
document.addEventListener("dragover", event => {
    event.preventDefault();
    document.querySelector(".file-input").classList.add("dragging");
});
document.addEventListener("dragleave", event => {
    if (!event.relatedTarget) document.querySelector(".file-input").classList.remove("dragging");
});
document.addEventListener("drop", event => {
    event.preventDefault();
    document.querySelector(".file-input").classList.remove("dragging");
    if (event.dataTransfer.files.length) void loadFile(event.dataTransfer.files[0]);
});
document.querySelectorAll("[data-view-button]").forEach(button => {
    button.addEventListener("click", () => setView(button.dataset.viewButton));
});
let renderTimer = 0;
source.addEventListener("input", () => {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(() => render(), 120);
});
source.addEventListener("scroll", () => {
    const range = source.scrollHeight - source.clientHeight;
    if (range > 0) readScroll.scrollTop = source.scrollTop / range * (readScroll.scrollHeight - readScroll.clientHeight);
});
readScroll.addEventListener("scroll", markSection, { passive: true });
document.addEventListener("click", event => {
    const link = event.target.closest('.mdv-work a[href^="#"]');
    if (!link) return;
    event.preventDefault();
    const id = decodeURIComponent(link.getAttribute("href").slice(1));
    (document.getElementById(id) || document.getElementById("md-" + id.toLowerCase()))?.scrollIntoView();
});
document.getElementById("copyHtml").addEventListener("click", async () => {
    try {
        await navigator.clipboard.writeText(window.__urageMarkdownViewerCurrent.html);
        setStatus("HTML copied.", "success");
    } catch {
        setStatus("The browser blocked copying. Download the HTML instead.", "error");
    }
});
document.getElementById("saveMarkdown").addEventListener("click", () => download(baseName() + ".md", source.value, "text/markdown"));
document.getElementById("saveHtml").addEventListener("click", () => {
    const { title, html } = window.__urageMarkdownViewerCurrent;
    download(baseName() + ".html", `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>${escapeHtml(title)}</title>\n</head>\n<body>\n${html}\n</body>\n</html>\n`, "text/html");
});

setView("read");
loadReadmeFromQuery().catch(error => setStatus(error?.message || "The file could not be loaded.", "error"));

function describeCurrentMarkdownAssets() {
    const current = window.__urageMarkdownViewerCurrent || null;
    if (!current || !current.markdown) return [];
    return [
        {
            kind: "text",
            title: current.title,
            fileName: `${baseName()}.md`,
            mimeType: "text/markdown",
            textContent: current.markdown,
            previewKind: "text",
            previewText: current.markdown,
            metadata: { sourceTool: "markdown-viewer", format: "markdown" }
        },
        {
            kind: "text",
            title: `${current.title} HTML`,
            fileName: `${baseName()}.html`,
            mimeType: "text/html",
            textContent: current.html,
            previewKind: "text",
            previewText: current.html,
            metadata: { sourceTool: "markdown-viewer", format: "html" }
        }
    ];
}

window.__urageToolDescribeCurrentAssets = describeCurrentMarkdownAssets;
window.__urageToolDescribeCurrentAsset = () => describeCurrentMarkdownAssets()[0] || null;
