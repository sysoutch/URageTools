// Markdown to safe HTML: headings, lists, tables, quotes, code, images, links and simple inline HTML.
let markdownBaseUrl = "";

function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function resolveMarkdownUrl(value) {
    const source = String(value || "").trim();
    if (!source || source.startsWith("#")) return source;
    try {
        const url = new URL(source, new URL(markdownBaseUrl || ".", window.location.href));
        return /^(https?|mailto|tel|blob):$/.test(url.protocol) || /^data:image\//i.test(source) ? url.href : "";
    } catch {
        return "";
    }
}

function inlineMarkdown(text) {
    const kept = [];
    const keep = html => `\u0000${kept.push(html) - 1}\u0000`;
    const link = (label, href, title) => `<a href="${escapeHtml(href)}"${title ? ` title="${escapeHtml(title)}"` : ""}>${label}</a>`;
    const html = text
        .replace(/(`+)(.+?)\1/gs, (_, ticks, code) => keep(`<code>${escapeHtml(code.trim())}</code>`))
        .replace(/\\([\\`*_{}[\]()#+\-.!|~<>])/g, (_, character) => keep(escapeHtml(character)))
        .replace(/!\[([^\]]*)\]\(\s*<?([^\s)>]+)>?(?:\s+"([^"]*)")?\s*\)/g, (_, alt, src) => keep(`<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}">`))
        .replace(/\[((?:[^[\]]|\[[^\]]*\])+)\]\(\s*<?([^\s)>]+)>?(?:\s+"([^"]*)")?\s*\)/g, (_, label, href, title) => keep(link(inlineMarkdown(label).replace(/\u0000(\d+)\u0000/g, (_, i) => kept[i]), href, title)))
        .replace(/<((?:https?:\/\/|mailto:)[^\s>]+)>/g, (_, href) => keep(link(escapeHtml(href), href)))
        .replace(/<\/?[a-z][^<>]*>|<!--.*?-->/gis, tag => keep(tag))
        .replace(/&(?!#?\w+;)/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
        .replace(/(^|[\s(])(https?:\/\/[^\s<]*[^\s<.,:;!?)])/g, (_, before, href) => before + keep(link(href, href.replace(/&amp;/g, "&"))))
        .replace(/\*\*(?=\S)(.+?)\*\*/gs, "<strong>$1</strong>").replace(/(^|\W)__(?=\S)(.+?)__(?!\w)/gs, "$1<strong>$2</strong>")
        .replace(/\*(?=[^\s*])(.+?)\*/gs, "<em>$1</em>").replace(/(^|\W)_(?=[^\s_])(.+?)_(?!\w)/gs, "$1<em>$2</em>")
        .replace(/~~(.+?)~~/gs, "<del>$1</del>")
        .replace(/ {2,}\n/g, "<br>\n");
    return html.replace(/\u0000(\d+)\u0000/g, (_, i) => kept[i]);
}

function tableCells(line) {
    return line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map(cell => cell.trim().replace(/\\\|/g, "|"));
}

const listItem = /^( *)([-*+]|\d+[.)])\s+(.*)$/;
const blockStart = /^ {0,3}(#{1,6}\s|>|```|~~~|([-*_])(\s*\2){2,}\s*$|<\/?[a-z!])/i;

function blocksToHtml(lines) {
    let html = "";
    for (let i = 0; i < lines.length;) {
        const line = lines[i];
        let match;
        if (!line.trim()) { i++; continue; }
        if ((match = line.match(/^ {0,3}(```+|~~~+)\s*([\w+#.-]*)/))) {
            const code = [];
            for (i++; i < lines.length && !lines[i].trim().startsWith(match[1]); i++) code.push(lines[i]);
            i++;
            html += `<pre><code${match[2] ? ` class="language-${escapeHtml(match[2])}"` : ""}>${escapeHtml(code.join("\n"))}</code></pre>`;
        } else if ((match = line.match(/^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/))) {
            html += `<h${match[1].length}>${inlineMarkdown(match[2])}</h${match[1].length}>`; i++;
        } else if (/^ {0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) {
            html += "<hr>"; i++;
        } else if (/^ {0,3}>/.test(line)) {
            const quote = [];
            while (i < lines.length && lines[i].trim() && (/^ {0,3}>/.test(lines[i]) || !blockStart.test(lines[i]))) quote.push(lines[i++].replace(/^ {0,3}> ?/, ""));
            html += `<blockquote>${blocksToHtml(quote)}</blockquote>`;
        } else if ((match = line.match(listItem))) {
            const base = match[1].length, ordered = /\d/.test(match[2]), items = [];
            while (i < lines.length) {
                const next = lines[i].match(listItem);
                if (next && next[1].length <= base + 1) {
                    if (next[1].length < base || /\d/.test(next[2]) !== ordered) break;
                    items.push([next[3]]); i++;
                } else if (!lines[i].trim()) {
                    const after = lines[i + 1] || "";
                    if (!after.startsWith(" ".repeat(base + 2)) && !(after.match(listItem)?.[1].length >= base)) break;
                    items.at(-1).push(""); i++;
                } else if (/^ {2,}/.test(lines[i].slice(base)) || !blockStart.test(lines[i])) {
                    items.at(-1).push(lines[i].replace(new RegExp(`^ {0,${base + (ordered ? 3 : 2)}}`), "")); i++;
                } else break;
            }
            const start = ordered ? Number.parseInt(match[2], 10) : 1;
            html += `<${ordered ? "ol" : "ul"}${start !== 1 ? ` start="${start}"` : ""}>` + items.map(item => {
                const task = item[0].match(/^\[([ x])\]\s+/i);
                if (task) item[0] = item[0].slice(task[0].length);
                const box = task ? `<input type="checkbox" disabled${task[1] === " " ? "" : " checked"}> ` : "";
                return `<li${task ? ' class="task"' : ""}>${box}${blocksToHtml(item).replace(/^<p>(.*?)<\/p>/s, "$1")}</li>`;
            }).join("") + (ordered ? "</ol>" : "</ul>");
        } else if (line.includes("|") && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1] || "")) {
            const aligns = tableCells(lines[i + 1]).map(cell => cell.endsWith(":") ? (cell.startsWith(":") ? "center" : "right") : "");
            const row = (text, tag) => `<tr>${tableCells(text).map((cell, n) => `<${tag}${aligns[n] ? ` align="${aligns[n]}"` : ""}>${inlineMarkdown(cell)}</${tag}>`).join("")}</tr>`;
            html += `<div class="mdv-table"><table><thead>${row(line, "th")}</thead><tbody>`;
            for (i += 2; i < lines.length && lines[i].includes("|"); i++) html += row(lines[i], "td");
            html += "</tbody></table></div>";
        } else if (/^ {0,3}<\/?[a-z!]/i.test(line) && !/^ {0,3}<(https?:|mailto:)/i.test(line)) {
            const raw = [];
            while (i < lines.length && lines[i].trim()) raw.push(lines[i++]);
            html += raw.join("\n");
        } else if (/^ {4}/.test(line)) {
            const code = [];
            while (i < lines.length && (/^ {4}/.test(lines[i]) || !lines[i].trim())) code.push(lines[i++].slice(4));
            html += `<pre><code>${escapeHtml(code.join("\n").trimEnd())}</code></pre>`;
        } else {
            const text = [line]; i++;
            while (i < lines.length && lines[i].trim() && !blockStart.test(lines[i]) && !listItem.test(lines[i])) {
                const underline = lines[i].match(/^ {0,3}(=+|-+)\s*$/);
                if (underline) break;
                text.push(lines[i++]);
            }
            const level = /^ {0,3}=+\s*$/.test(lines[i] || "") ? 1 : /^ {0,3}-+\s*$/.test(lines[i] || "") ? 2 : 0;
            if (level) i++;
            html += level ? `<h${level}>${inlineMarkdown(text.join(" "))}</h${level}>` : `<p>${inlineMarkdown(text.join("\n"))}</p>`;
        }
    }
    return html;
}

const safeTags = new Set("A B BLOCKQUOTE BR CENTER CODE DD DEL DETAILS DIV DL DT EM H1 H2 H3 H4 H5 H6 HR I IMG INPUT KBD LI MARK OL P PICTURE PRE S SAMP SMALL SPAN STRONG SUB SUMMARY SUP TABLE TBODY TD TFOOT TH THEAD TR U UL VAR".split(" "));
const safeAttributes = new Set(["href", "src", "alt", "title", "align", "width", "height", "start", "class", "colspan", "rowspan", "open", "checked", "disabled", "type"]);

// Files can contain any HTML, so only known harmless tags and attributes stay.
function cleanHtml(html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const ids = new Map();
    for (const node of [...doc.body.querySelectorAll("*")]) {
        if (!safeTags.has(node.tagName) || (node.tagName === "INPUT" && node.type !== "checkbox")) {
            if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|TEMPLATE|SVG|MATH|NOSCRIPT|TEXTAREA|SELECT|TITLE)$/i.test(node.tagName)) node.remove();
            else node.replaceWith(...node.childNodes);
            continue;
        }
        for (const { name } of [...node.attributes]) if (!safeAttributes.has(name)) node.removeAttribute(name);
        for (const name of ["href", "src"]) if (node.hasAttribute(name)) node.setAttribute(name, resolveMarkdownUrl(node.getAttribute(name)));
        if (node.tagName === "A" && !node.getAttribute("href")?.startsWith("#")) { node.target = "_blank"; node.rel = "noopener"; }
        if (node.tagName === "IMG") node.loading = "lazy";
        if (/^H[1-6]$/.test(node.tagName)) {
            const slug = node.textContent.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-") || "section";
            const count = ids.get(slug) || 0;
            ids.set(slug, count + 1);
            node.id = "md-" + slug + (count ? "-" + count : "");
        }
    }
    return doc.body.innerHTML;
}

function markdownToHtml(markdown) {
    const text = String(markdown || "").replace(/\r\n?/g, "\n").replace(/\t/g, "    ").replace(/^\uFEFF/, "").replace(/\u0000/g, "");
    return cleanHtml(blocksToHtml(text.split("\n")));
}
