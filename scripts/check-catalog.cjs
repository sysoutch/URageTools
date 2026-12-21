// Checks the catalog before installed apps may get it: the "stable" branch
// only moves to a commit that passes. Run: node scripts/check-catalog.cjs
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const problems = [];
const semver = /^\d+\.\d+\.\d+$/;
const ignoredDirs = new Set(['shared', 'categories', 'scripts', '.git', '.github', 'node_modules', 'bak', 'dist']);

function readJson(file) {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
        problems.push(`${path.relative(root, file)} is not valid JSON: ${error.message}`);
        return null;
    }
}

const catalog = readJson(path.join(root, 'catalog.json')) || { tools: [], categories: [] };
if (!Array.isArray(catalog.tools) || !catalog.tools.length) problems.push('catalog.json lists no tools.');

const ids = new Set();
const listed = new Set();
for (const tool of catalog.tools || []) {
    const where = `catalog.json ${tool.id || '(no id)'}`;
    if (!tool.id || !tool.category || !tool.slug || !tool.title) problems.push(`${where}: needs id, category, slug and title.`);
    if (ids.has(tool.id)) problems.push(`${where}: the id is used twice.`);
    ids.add(tool.id);
    if (tool.href !== `/${tool.category}/${tool.slug}/`) problems.push(`${where}: href should be /${tool.category}/${tool.slug}/.`);
    if (!fs.existsSync(path.join(root, tool.category, tool.slug, 'index.html'))) problems.push(`${where}: ${tool.category}/${tool.slug}/index.html is missing.`);
    if (tool.minAppVersion !== undefined && !semver.test(String(tool.minAppVersion))) problems.push(`${where}: minAppVersion must look like 0.1.6.`);
    listed.add(`${tool.category}/${tool.slug}`);
}

for (const category of fs.readdirSync(root, { withFileTypes: true })) {
    if (!category.isDirectory() || ignoredDirs.has(category.name) || category.name.startsWith('.')) continue;
    for (const tool of fs.readdirSync(path.join(root, category.name), { withFileTypes: true })) {
        const dir = path.join(root, category.name, tool.name);
        if (!tool.isDirectory() || !fs.existsSync(path.join(dir, 'index.html'))) continue;
        const key = `${category.name}/${tool.name}`;
        if (!listed.has(key)) problems.push(`${key} has an index.html but is not in catalog.json.`);
        const manifestFile = path.join(dir, 'tool.json');
        if (!fs.existsSync(manifestFile)) continue;
        const manifest = readJson(manifestFile);
        if (!manifest || manifest.minAppVersion === undefined) continue;
        if (!semver.test(String(manifest.minAppVersion))) problems.push(`${key}/tool.json: minAppVersion must look like 0.1.6.`);
        const entry = (catalog.tools || []).find(item => `${item.category}/${item.slug}` === key);
        if (entry && entry.minAppVersion !== manifest.minAppVersion) problems.push(`${key}: catalog.json needs "minAppVersion": "${manifest.minAppVersion}" like tool.json.`);
    }
}

for (const file of fs.readdirSync(path.join(root, 'categories')).filter(name => name.endsWith('.json'))) {
    readJson(path.join(root, 'categories', file));
}

if (problems.length) {
    console.error(`The catalog has ${problems.length} problem(s):\n- ${problems.join('\n- ')}`);
    process.exit(1);
}
console.log(`Catalog checks passed for ${catalog.tools.length} tools.`);
