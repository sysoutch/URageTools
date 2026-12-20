const states = ["empty", "ok", "bad", "maybe"];
const symbols = { empty: "", ok: "✓", bad: "✕", maybe: "?" };
const answerNames = { empty: "not answered", ok: "yes", bad: "no", maybe: "depends" };
const answerIcons = { empty: "bi-dash", ok: "bi-check-lg", bad: "bi-x-lg", maybe: "bi-question-lg" };
const questions = [
  ["made", "You made it?"],
  ["licensed", "Licensed / permission?"],
  ["copies", "Copies protected expression?"],
  ["transformative", "Transformative?"],
  ["disclosed", "Disclosed?"]
];
const storageKey = "aiLegitMatrixRows";

const starterRows = [
  {
    action: "Generate text from image",
    source: "Described text itself, like OCR or alt text",
    made: "maybe", licensed: "maybe", copies: "bad", transformative: "ok", disclosed: "maybe",
    notes: "Usually OK when used for description, accessibility, search, notes, or personal reference.",
  },
  {
    action: "Generate text from image",
    source: "Described text itself, but it includes licensed things",
    made: "bad", licensed: "bad", copies: "maybe", transformative: "maybe", disclosed: "maybe",
    notes: "Probably problematic if it reproduces or markets around licensed characters, brands, artwork, or protected creative expression.",
  },
  {
    action: "Generate text from image",
    source: "Text from an image you made",
    made: "ok", licensed: "ok", copies: "bad", transformative: "ok", disclosed: "maybe",
    notes: "Usually OK. You control the source, assuming it does not contain someone else’s protected material.",
  },
  {
    action: "Generate text from image",
    source: "Text from an image you did not make",
    made: "bad", licensed: "maybe", copies: "maybe", transformative: "maybe", disclosed: "maybe",
    notes: "Maybe problematic. Safer for personal notes or accessibility; riskier for publication, commercial use, or copying protected text.",
  },
  {
    action: "Generate 3D/model/asset from image",
    source: "Image you made or own",
    made: "ok", licensed: "ok", copies: "bad", transformative: "ok", disclosed: "maybe",
    notes: "Often OK when you own the image and the output is not copying someone else’s protected design.",
  },
  {
    action: "Generate 3D/model/asset from image",
    source: "Image made by someone else",
    made: "bad", licensed: "bad", copies: "maybe", transformative: "maybe", disclosed: "bad",
    notes: "Higher risk. This can become derivative work or asset cloning, especially for art, products, characters, logos, or paid content.",
  },
  {
    action: "Train or fine-tune model",
    source: "Dataset you created or have rights to use",
    made: "ok", licensed: "ok", copies: "bad", transformative: "ok", disclosed: "ok",
    notes: "Usually the cleanest route, provided privacy, consent, data protection, and contract terms are handled.",
  },
  {
    action: "Train or fine-tune model",
    source: "Scraped copyrighted or licensed material",
    made: "bad", licensed: "bad", copies: "maybe", transformative: "maybe", disclosed: "bad",
    notes: "Legally and ethically messy. Also a fine way to collect lawsuits like trading cards.",
  }
];

const byId = id => document.getElementById(id);
const tbody = document.querySelector("#matrix tbody");
const jsonOut = byId("jsonOut");
const undoButton = byId("undoButton");
let undoRows = null;

function report(text, rowsBefore = null, tone = "") {
  byId("status").textContent = text;
  byId("status").dataset.tone = tone;
  undoRows = rowsBefore;
  undoButton.hidden = !rowsBefore;
}

// "No" is the good answer to "Copies protected expression?", so color follows the effect, not the answer.
function effectOf(key, state) {
  if (state === "empty" || state === "maybe") return state;
  return (state === "ok") === (key !== "copies") ? "good" : "bad";
}

function setMark(el, state) {
  const [key, label] = questions.find(question => question[0] === el.dataset.key);
  el.dataset.state = state;
  el.className = "mark " + effectOf(key, state);
  el.innerHTML = `<i class="bi ${answerIcons[state]}" aria-hidden="true"></i>`;
  el.title = answerNames[state][0].toUpperCase() + answerNames[state].slice(1);
  el.setAttribute("aria-label", `${label} ${answerNames[state]}`);
}

function makeMark(key, state) {
  const el = document.createElement("button");
  el.type = "button";
  el.dataset.key = key;
  setMark(el, states.includes(state) ? state : "empty");
  el.addEventListener("click", () => {
    setMark(el, states[(states.indexOf(el.dataset.state) + 1) % states.length]);
    updateVerdict(el.closest("tr"));
    edited();
  });
  return el;
}

function editable(text, label) {
  const div = document.createElement("div");
  div.className = "editable";
  div.contentEditable = "plaintext-only";
  div.role = "textbox";
  div.ariaMultiLine = "true";
  div.ariaLabel = label;
  div.dataset.placeholder = label;
  div.textContent = text || "";
  div.addEventListener("input", () => {
    if (!div.textContent.trim()) div.textContent = "";
    edited();
  });
  return div;
}

function verdictFor(row) {
  const marks = [...row.querySelectorAll(".mark")].map(m => m.dataset.state);
  const [made, licensed, copies, transformative, disclosed] = marks;
  if (marks.every(state => state === "empty")) return { label: "Not answered yet", cls: "empty" };
  let score = 0;
  if (made === "ok") score += 2;
  if (licensed === "ok") score += 2;
  if (copies === "bad") score += 2;
  if (transformative === "ok") score += 1;
  if (disclosed === "ok") score += 1;
  if (made === "bad") score -= 2;
  if (licensed === "bad") score -= 3;
  if (copies === "ok" || copies === "maybe") score -= 2;
  if (transformative === "bad") score -= 1;
  if (disclosed === "bad") score -= 1;
  if (marks.includes("maybe")) score -= 0.5;

  if (score >= 3) return { label: "Usually OK", cls: "good" };
  if (score <= -2) return { label: "Risky / probably not", cls: "bad" };
  return { label: "Depends", cls: "maybe" };
}

function updateVerdict(row) {
  const { label, cls } = verdictFor(row);
  row.querySelector(".verdict-cell").innerHTML = `<span class="verdict ${cls}">${label}</span>`;
}

function addRow(data = {}) {
  const tr = document.createElement("tr");
  const cell = (className, child, label) => {
    const td = tr.insertCell();
    td.className = className;
    if (child) td.append(child);
    if (label) td.dataset.label = label;
  };
  cell("action", editable(data.action, "AI action"));
  cell("source", editable(data.source, "Input / source"));
  questions.forEach(([key, label]) => cell("answer", makeMark(key, data[key]), label));
  cell("verdict-cell");
  cell("notes", editable(data.notes, "Notes"));
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "delete-row ghost icon";
  remove.title = "Remove this use case";
  remove.setAttribute("aria-label", remove.title);
  remove.innerHTML = '<i class="bi bi-trash" aria-hidden="true"></i>';
  remove.addEventListener("click", () => {
    const before = getRows();
    tr.remove();
    save();
    report("Use case removed.", before);
  });
  cell("remove", remove);
  tbody.append(tr);
  updateVerdict(tr);
  return tr;
}

function getRows() {
  return [...tbody.rows].map(row => {
    const [action, source, notes] = [...row.querySelectorAll(".editable")].map(el => el.textContent.trim());
    const answers = Object.fromEntries([...row.querySelectorAll(".mark")].map(m => [m.dataset.key, m.dataset.state]));
    return { action, source, ...answers, verdict: row.querySelector(".verdict").textContent.trim(), notes };
  });
}

function save() {
  byId("emptyState").hidden = tbody.rows.length > 0;
  byId("matrix").hidden = !tbody.rows.length;
  for (const id of ["copyMarkdown", "exportJson", "clearRows"]) byId(id).disabled = !tbody.rows.length;
  try {
    localStorage.setItem(storageKey, JSON.stringify(getRows()));
  } catch {
    report("The browser did not let this page save. Export the JSON to keep your changes.", null, "error");
  }
}

// Undo would throw away edits made after it, so an edit ends it.
function edited() {
  save();
  if (undoRows) report("Saved in this browser.");
}

function setRows(rows) {
  tbody.replaceChildren();
  rows.forEach(addRow);
  byId("outputSection").hidden = true;
  save();
}

function load() {
  let rows = null;
  try { rows = JSON.parse(localStorage.getItem(storageKey)); } catch { /* Unreadable: start with the examples. */ }
  setRows(Array.isArray(rows) ? rows.filter(Boolean) : starterRows);
}

function toMarkdown(rows) {
  const header = "| AI action | Input / source | You made it? | Licensed? | Copies protected expression? | Transformative? | Disclosed? | Verdict | Notes |";
  const sep = "|---|---|---|---|---|---|---|---|---|";
  const mark = s => symbols[s] || "";
  const clean = s => String(s).replaceAll("|", "\\|").replace(/\n/g, " ");
  const body = rows.map(r => `| ${clean(r.action)} | ${clean(r.source)} | ${mark(r.made)} | ${mark(r.licensed)} | ${mark(r.copies)} | ${mark(r.transformative)} | ${mark(r.disclosed)} | ${clean(r.verdict)} | ${clean(r.notes)} |`).join("\n");
  return [header, sep, body].join("\n");
}

function showOutput(title, text) {
  byId("outputTitle").textContent = title;
  jsonOut.value = text;
  byId("outputSection").hidden = false;
}

function describeCurrentAssets() {
  const rows = getRows();
  return [
    {
      kind: "text",
      title: "AI legitimacy matrix",
      fileName: "ai-legitimacy-matrix.json",
      mimeType: "application/json",
      textContent: JSON.stringify(rows, null, 2),
      metadata: { sourceTool: "ai-legit-matrix", resourceFormat: "matrix-json" }
    },
    {
      kind: "text",
      title: "AI legitimacy matrix Markdown",
      fileName: "ai-legitimacy-matrix.md",
      mimeType: "text/markdown",
      textContent: toMarkdown(rows),
      metadata: { sourceTool: "ai-legit-matrix", resourceFormat: "matrix-markdown" }
    }
  ];
}

window.describeCurrentAssets = describeCurrentAssets;
window.__urageToolDescribeCurrentAssets = describeCurrentAssets;
window.__urageToolDescribeCurrentAsset = () => describeCurrentAssets()[0] || null;

byId("addRow").addEventListener("click", () => {
  const row = addRow();
  save();
  report("Use case added. Describe it and answer the five questions.");
  row.scrollIntoView({ block: "center" });
  row.querySelector(".editable").focus({ preventScroll: true });
});

byId("resetRows").addEventListener("click", () => {
  const before = getRows();
  setRows(starterRows);
  report("Examples restored.", before);
});

byId("clearRows").addEventListener("click", () => {
  const before = getRows();
  setRows([]);
  report("All use cases cleared.", before);
});

undoButton.addEventListener("click", () => {
  setRows(undoRows);
  report("Undone.");
});

byId("exportJson").addEventListener("click", () => {
  const text = JSON.stringify(getRows(), null, 2);
  showOutput("Exported JSON", text);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  link.download = "ai-legitimacy-matrix.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  report("JSON downloaded. The text is below the table too.", null, "success");
});

byId("copyMarkdown").addEventListener("click", async () => {
  const text = toMarkdown(getRows());
  showOutput("Markdown table", text);
  try {
    await navigator.clipboard.writeText(text);
    report("Markdown copied. The text is below the table too.", null, "success");
  } catch {
    jsonOut.scrollIntoView({ block: "center" });
    jsonOut.focus();
    jsonOut.select();
    report("Copying was blocked. The text is selected: press Ctrl+C.", null, "error");
  }
});

load();
