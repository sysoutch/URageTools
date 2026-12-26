const fs = require('fs');
const path = require('path');

function escape(value) {
    return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function metadata(html, tool, baseUrl = 'https://urage.net', prefix = '/tools') {
    const url = new URL(`${prefix}/${tool.category}/${tool.slug}/`, baseUrl).href;
    const image = new URL(`${prefix}${tool.thumbnail || '/shared/tool-cover.png'}`, baseUrl).href;
    const title = `${tool.title} | URage Tools`;
    const tags = [
        `<title>${escape(title)}</title>`,
        `<link rel="canonical" href="${escape(url)}">`,
        ...[['name', 'description', tool.description], ['property', 'og:type', 'website'],
            ['property', 'og:site_name', 'URage Tools'], ['property', 'og:url', url],
            ['property', 'og:title', title], ['property', 'og:description', tool.description],
            ['property', 'og:image', image], ['property', 'og:image:alt', `${tool.title} preview`],
            ['name', 'twitter:card', 'summary_large_image'], ['name', 'twitter:title', title],
            ['name', 'twitter:description', tool.description], ['name', 'twitter:image', image]]
            .map(([attr, key, value]) => `<meta ${attr}="${key}" content="${escape(value)}">`)
    ].join('\n');
    return html.replace(/<head\b[^>]*>[\s\S]*?<\/head>/i, head => head
        .replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, '')
        .replace(/<meta\b[^>]*>/gi, tag => /(?:name|property)\s*=\s*["'](?:description|og:[^"']*|twitter:[^"']*)["']/i.test(tag) ? '' : tag)
        .replace(/<link\b[^>]*\brel\s*=\s*["']canonical["'][^>]*>/gi, '')
        .replace(/\s*<\/head>/i, `\n${tags}\n</head>`)
        .replace(/^[ \t]+(?=\r?$)/gm, '')
        .replace(/\n[ \t]*\n(?:[ \t]*\n)+/g, '\n\n'));
}

function workspaceShell(header, footer, title, frame) {
    const stylesheet = header.match(/<link\b[^>]*\bhref=["']\/css\/style(?:\.min)?\.css(?:\?[^"']*)?["'][^>]*>/i)?.[0]
        || '<link rel="stylesheet" href="/css/style.css">';
    const themeSelect = header.match(/<select\b[^>]*\bid=["']themeSelect["'][^>]*>[\s\S]*?<\/select>/i)?.[0]
        .replace(/\n[ \t]*(?=<\/?opt)/g, '\n                    ')
        .replace(/\n[ \t]*(?=<\/select>)/g, '\n                ') || '';
    // The site's own scripts: theme-init picks the theme before the page paints, site-chrome runs the picker.
    const themeScript = header.match(/<script\b[^>]*\bsrc=["']\/js\/theme-init[^>]*><\/script>/i)?.[0] || '<script src="/js/theme-init.js"></script>';
    const chromeScript = footer.match(/<script\b[^>]*\bsrc=["']\/js\/site-chrome[^>]*><\/script>/i)?.[0] || '<script src="/js/site-chrome.js" defer></script>';
    return `<!DOCTYPE html>
<html lang="en" data-theme="modern-dark">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
    ${themeScript}
    <link rel="icon" type="image/png" href="/images/urage-logo.png">
    ${stylesheet}
</head>
<body class="tool-workspace">
    <main class="tool-workspace-main" aria-label="${title}">
        <nav class="tool-workspace-toolbar" aria-label="Workspace navigation">
            <a class="tool-workspace-home" href="/" aria-label="URage homepage"><img src="/images/urage-logo.png" alt="" width="28" height="28"></a>
            <a class="tool-workspace-action" href="/tools/">All tools</a>
            <h1 class="tool-workspace-title">${title}</h1>
            <div class="tool-workspace-actions">
                ${themeSelect}
                <a class="tool-workspace-action" id="tool-open-window" href="./tool.html" target="_blank" rel="noopener noreferrer" aria-label="Open in new window" title="Open in new window"><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M9 2.5h4.5V7M13.5 2.5 7.5 8.5M11.5 9.5v4h-9v-9h4"/></svg><span>New window</span></a>
            </div>
        </nav>
        ${frame}
    </main>
    ${chromeScript}
</body>
</html>
`;
}

function publishToolPages({ sourceDir, targetDir, shell, baseUrl }) {
    const catalog = JSON.parse(fs.readFileSync(path.join(sourceDir, 'catalog.json'), 'utf8'));
    const start = shell.indexOf('<main');
    const end = shell.lastIndexOf('</main>');
    if (start < 0 || end < start) throw new Error('Website shell requires a main element');
    const header = shell.slice(0, start).replace('data-initial-view="home"', 'data-initial-view="tools"');
    const footer = shell.slice(end + 7).replace(/<script\b[^>]*src=["']\/js\/script(?:\.min)?\.js[^"']*["'][^>]*><\/script>/gi, '');
    for (const tool of catalog.tools) {
        const dir = path.join(targetDir, tool.category, tool.slug);
        const sourceToolDir = path.join(sourceDir, tool.category, tool.slug);
        const manifestPath = path.join(sourceToolDir, 'tool.json');
        const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : {};
        let raw;
        if (manifest.publishEntry) {
            const entry = path.resolve(sourceToolDir, manifest.publishEntry);
            if (!entry.startsWith(path.resolve(sourceToolDir) + path.sep)) throw new Error('Tool publishEntry must stay inside its directory');
            raw = fs.readFileSync(entry, 'utf8');
            // Vite's bundled build is required for TypeScript tools. Keep its
            // assets beside tool.html and rebase root /assets references.
            for (const item of fs.readdirSync(path.dirname(entry))) {
                if (['index.html', 'node_modules', '.git'].includes(item)) continue;
                fs.cpSync(path.join(path.dirname(entry), item), path.join(dir, item), { recursive: true });
            }
            raw = raw.replace(/(["'])\/assets\//g, '$1./assets/');
            raw = raw.replace(/(["'])\.\.\/\.\.\/\.\.\/shared\//g, '$1../../shared/');
        } else {
            raw = fs.readFileSync(path.join(sourceToolDir, 'index.html'), 'utf8');
        }
        if (!raw.includes('dashboard-theme.js')) raw = raw.replace(/<head\b[^>]*>/i, '$&\n<script src="../../shared/dashboard-theme.js"></script>');
        fs.writeFileSync(path.join(dir, 'tool.html'), metadata(raw, tool, baseUrl));
        const title = escape(tool.title);
        const frame = `<iframe id="tool-frame" src="./tool.html" title="${title}" allow="fullscreen; clipboard-read; clipboard-write; autoplay" allowfullscreen></iframe>`;
        const workspace = manifest.workspace === true;
        const body = workspace ? workspaceShell(header, footer, title, frame) : `${header}<main class="tool-page" id="view-tools">
<section class="tool-page-heading"><div><a class="catalog-detail-back" href="/tools/">All tools</a>
<h1>${title}</h1><p>${escape(tool.summary || tool.description)}</p></div>
<a class="chip" id="tool-open-window" href="./tool.html" target="_blank" rel="noopener noreferrer">Open in new window</a></section>
${frame}
</main>${footer}`;
        let page = metadata(body, tool, baseUrl);
        const stylesheet = 'tool-page.css?v=4';
        page = page.replace('</head>', `<link rel="stylesheet" href="/tools/shared/${stylesheet}">\n</head>`)
            .replace('</body>', '<script src="/tools/shared/tool-page.js?v=2"></script>\n</body>');
        fs.writeFileSync(path.join(dir, 'index.html'), page);
    }
    return catalog.tools.length;
}

module.exports = { metadata, publishToolPages };
