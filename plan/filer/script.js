'use strict';

const textExtensions = new Set('js mjs cjs ts html css scss txt md json jsonl py php c cpp h hpp cs java kt jsx tsx vue rb go rs sql sh ps1 yaml yml toml xml svg glsl'.split(' '));
const ignoredFolders = new Set(['node_modules', 'dist']);
const maxTextBytes = 5_000_000;
const chartLimit = 12;
const pageSize = 1000;
const byPath = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

const lookup = id => document.getElementById(id);
const folderInput = lookup('folderInput');
const status = lookup('statStatus');
const progress = lookup('scanProgress');
const resultsBody = lookup('resultsBody');
const chart = lookup('typeChart');
const search = lookup('searchInput');
const grouping = lookup('groupBySelect');
const exportButton = lookup('exportBtn');
const app = document.querySelector('.filer');
const sortButtons = [...document.querySelectorAll('[data-sort]')];
let allData = [];
let scanned = false;
let scanVersion = 0;
let rowLimit = pageSize;
let currentSort = { column: 'lines', direction: 'desc' };

lookup('scanBtn').addEventListener('click', () => folderInput.click());
lookup('startPanel').addEventListener('click', () => folderInput.click());
folderInput.addEventListener('change', () => {
  const files = [...folderInput.files];
  folderInput.value = '';
  if (files.length) scan(files.map(file => ({ file, path: file.webkitRelativePath || file.name })));
});

addEventListener('dragover', event => {
  event.preventDefault();
  app.classList.add('dragging');
});
addEventListener('dragleave', event => {
  if (!event.relatedTarget) app.classList.remove('dragging');
});
addEventListener('drop', async event => {
  event.preventDefault();
  app.classList.remove('dragging');
  const entries = [...event.dataTransfer.items].map(item => item.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.length) return;
  showStatus('Reading the folder…');
  const files = [];
  try {
    for (const entry of entries) await collect(entry, entry.name, files);
  } catch {
    showStatus('The dropped folder could not be read. Use Select folder instead.', 'error');
    return;
  }
  if (files.length) scan(files);
  else showStatus('There are no files in what you dropped.', 'error');
});

async function collect(entry, path, files) {
  if (entry.isFile) {
    files.push({ file: await new Promise((resolve, reject) => entry.file(resolve, reject)), path });
    return;
  }
  const reader = entry.createReader();
  let batch;
  do {
    batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
    for (const child of batch) {
      if (child.isDirectory && (ignoredFolders.has(child.name) || child.name.startsWith('.'))) continue;
      await collect(child, path + '/' + child.name, files);
    }
  } while (batch.length);
}

function showStatus(text, tone = '') {
  status.textContent = text;
  status.dataset.tone = tone;
}

function refresh() {
  rowLimit = pageSize;
  renderView();
  lookup('resultsBody').closest('.filer-table-scroll').scrollTop = 0;
}

search.addEventListener('input', refresh);
grouping.addEventListener('change', refresh);
exportButton.addEventListener('click', exportCsv);

sortButtons.forEach(button => {
  button.addEventListener('click', () => {
    const column = button.dataset.sort;
    const first = column === 'lines' || column === 'size' ? 'desc' : 'asc';
    const other = first === 'asc' ? 'desc' : 'asc';
    currentSort = { column, direction: currentSort.column === column && currentSort.direction === first ? other : first };
    refresh();
  });
});

function countLines(text) {
  if (!text) return 0;
  let lines = 0;
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (character === '\n' || (character === '\r' && text[index + 1] !== '\n')) lines++;
  }
  return lines + Number(!/[\r\n]$/.test(text));
}

async function scan(files) {
  const version = ++scanVersion;
  const rows = [];
  let skippedText = 0;
  showStatus('Scanning ' + files.length.toLocaleString() + ' files…');
  progress.value = 0;
  progress.hidden = false;
  exportButton.disabled = true;
  resultsBody.setAttribute('aria-busy', 'true');

  for (const [index, { file, path }] of files.entries()) {
    if (index % 50 === 0) {
      progress.value = index / files.length * 100;
      await new Promise(resolve => setTimeout(resolve, 0));
      if (version !== scanVersion) return;
    }
    const parts = path.split('/');
    if (parts.slice(1).some(part => part.startsWith('.')) || parts.slice(1, -1).some(part => ignoredFolders.has(part))) continue;
    const dot = file.name.lastIndexOf('.');
    const ext = dot > 0 && dot < file.name.length - 1 ? file.name.slice(dot + 1).toLowerCase() : 'unknown';
    let lines = 0;
    if (textExtensions.has(ext)) {
      try {
        if (file.size >= maxTextBytes) skippedText++;
        else lines = countLines(await file.text());
      } catch {
        skippedText++;
      }
      if (version !== scanVersion) return;
    }
    rows.push({ name: file.name, path, folder: parts.length > 2 ? parts[1] : 'Root', ext, lines, size: file.size });
  }

  allData = rows;
  scanned = true;
  progress.hidden = true;
  resultsBody.removeAttribute('aria-busy');
  app.dataset.state = 'ready';
  lookup('scanLabel').textContent = 'Select another folder';
  showStatus(rows.length.toLocaleString() + ' files scanned' +
    (skippedText ? ' · ' + skippedText.toLocaleString() + ' large or unreadable text files have no line count' : ''), 'success');
  updateSummary();
  refresh();
}

function formatBytes(bytes) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let index = 0;
  while (bytes >= 1024 && index < units.length - 1) {
    bytes /= 1024;
    index++;
  }
  return bytes.toLocaleString(undefined, { maximumFractionDigits: 1 }) + ' ' + units[index];
}

function updateSummary() {
  let lines = 0;
  let size = 0;
  const byType = new Map();
  for (const file of allData) {
    lines += file.lines;
    size += file.size;
    if (file.lines) byType.set(file.ext, (byType.get(file.ext) || 0) + file.lines);
  }
  lookup('statFiles').textContent = allData.length.toLocaleString();
  lookup('statLines').textContent = lines.toLocaleString();
  lookup('statSize').textContent = formatBytes(size);

  const types = [...byType].sort((a, b) => b[1] - a[1] || byPath.compare(a[0], b[0]));
  const rest = types.splice(chartLimit);
  if (rest.length) types.push([rest.length + ' other types', rest.reduce((sum, type) => sum + type[1], 0)]);
  chart.replaceChildren(...types.map(([ext, value]) => {
    const item = document.createElement('li');
    const label = document.createElement('span');
    label.textContent = ext;
    const count = document.createElement('span');
    count.textContent = value.toLocaleString() + ' · ' + (value / lines * 100).toFixed(value / lines < .1 ? 1 : 0) + '%';
    const bar = document.createElement('i');
    bar.style.setProperty('--share', value / lines * 100 + '%');
    item.append(label, count, bar);
    return item;
  }));
  lookup('emptyChart').hidden = types.length > 0;
}

function getVisibleGroups() {
  const query = search.value.trim().toLowerCase();
  const column = currentSort.column === 'name' ? 'path' : currentSort.column;
  const direction = currentSort.direction === 'asc' ? 1 : -1;
  const rows = allData.filter(row => !query || row.path.toLowerCase().includes(query) || row.ext.includes(query));
  rows.sort((a, b) => {
    const comparison = typeof a[column] === 'number' ? a[column] - b[column] : byPath.compare(a[column], b[column]);
    return comparison * direction || byPath.compare(a.path, b.path);
  });

  const key = grouping.value;
  if (key === 'none') return new Map([['', rows]]);
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row[key])) groups.set(row[key], []);
    groups.get(row[key]).push(row);
  }
  return groups;
}

function createFileRow(file) {
  const row = document.createElement('tr');
  const nameCell = row.insertCell();
  const folder = document.createElement('small');
  folder.textContent = file.path.slice(0, -file.name.length).replace(/\/$/, '');
  nameCell.append(file.name);
  if (folder.textContent) nameCell.append(folder);
  row.insertCell().textContent = file.ext === 'unknown' ? '—' : file.ext;
  row.insertCell().textContent = file.lines.toLocaleString();
  row.insertCell().textContent = formatBytes(file.size);
  return row;
}

function renderView() {
  for (const button of sortButtons) {
    const sorted = button.dataset.sort === currentSort.column;
    const ascending = currentSort.direction === 'asc';
    button.parentElement.setAttribute('aria-sort', sorted ? (ascending ? 'ascending' : 'descending') : 'none');
    button.querySelector('i').className = 'sort-direction bi' + (sorted ? (ascending ? ' bi-arrow-up' : ' bi-arrow-down') : '');
  }
  const content = document.createDocumentFragment();
  let total = 0;
  for (const [group, files] of getVisibleGroups()) {
    if (group && total < rowLimit) {
      const row = document.createElement('tr');
      row.className = 'filer-group';
      const cell = row.insertCell();
      cell.colSpan = 4;
      cell.textContent = (group === 'unknown' ? 'No file type' : group) + ' · ' + files.length.toLocaleString() + (files.length === 1 ? ' file' : ' files');
      content.append(row);
    }
    for (const file of files.slice(0, Math.max(0, rowLimit - total))) content.append(createFileRow(file));
    total += files.length;
  }
  if (total > rowLimit) {
    const more = document.createElement('button');
    more.type = 'button';
    more.textContent = 'Show ' + Math.min(pageSize, total - rowLimit).toLocaleString() + ' more files';
    more.addEventListener('click', () => { rowLimit += pageSize; renderView(); });
    const row = document.createElement('tr');
    const cell = row.insertCell();
    cell.colSpan = 4;
    cell.className = 'filer-empty';
    cell.append(more);
    content.append(row);
  }
  lookup('resultCount').textContent = search.value.trim() ? total.toLocaleString() + ' of ' + allData.length.toLocaleString() + ' files' : '';
  if (!total) {
    const row = document.createElement('tr');
    const cell = row.insertCell();
    cell.colSpan = 4;
    cell.className = 'filer-empty';
    cell.textContent = allData.length ? 'No files match your search.' : 'This folder only has hidden files or folders that are left out.';
    content.append(row);
  }
  resultsBody.replaceChildren(content);
  exportButton.disabled = !total || resultsBody.hasAttribute('aria-busy');
}

function csvCell(text) {
  const safeText = /^[\s]*[=+\-@]/.test(text) ? "'" + text : text;
  return '"' + safeText.replaceAll('"', '""') + '"';
}

function exportCsv() {
  const rows = [...getVisibleGroups().values()].flat();
  if (!rows.length) return;
  const csv = [
    'Path,Type,Lines,Bytes',
    ...rows.map(file => [csvCell(file.path), csvCell(file.ext), file.lines, file.size].join(','))
  ].join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff', csv, '\r\n'], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'file-analysis.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function describeCurrentAssets() {
  if (!scanned || resultsBody.hasAttribute('aria-busy')) return [];
  const text = JSON.stringify({ files: allData, sort: currentSort }, null, 2);
  return [{
    kind: 'text',
    title: 'File Analysis JSON',
    fileName: 'file-analysis.json',
    mimeType: 'application/json',
    textContent: text,
    previewKind: 'text',
    previewText: text,
    sourceDetail: 'Workspace file analysis data.',
    metadata: { sourceTool: 'filer', resourceFormat: 'file-analysis-json' }
  }];
}

window.__urageToolDescribeCurrentAssets = describeCurrentAssets;
window.__urageToolDescribeCurrentAsset = () => describeCurrentAssets()[0] || null;
renderView();
