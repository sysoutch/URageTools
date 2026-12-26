// Runs in the page around a framed tool (scripts/tool-page.js). The menu, theme picker and search are the
// website's own (js/theme-init.js and js/site-chrome.js); this only connects them to the tool in the frame.
(() => {
    const root = document.documentElement;
    const frame = document.getElementById('tool-frame');
    // Preserve shareable tool settings when entering through the framed URL.
    const standalone = new URL('./tool.html', location.href);
    standalone.search = location.search;
    standalone.hash = location.hash;
    document.getElementById('tool-open-window').href = standalone.href;
    if (location.search || location.hash) frame.src = standalone.href;
    function syncTheme() {
        const css = getComputedStyle(root);
        const value = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
        const payload = { theme: root.dataset.theme || 'modern-dark', tokens: {
            accent: value('--accent', '#ff8a4d'), accentStrong: value('--accent-hover', value('--accent', '#ff6136')),
            bg: value('--bg', '#120d0d'), surface: value('--card-bg', '#180e0e'),
            surfaceStrong: value('--card-bg', '#120d0d'), line: value('--border', '#48332b'),
            lineStrong: value('--border', '#48332b'), text: value('--text-main', '#f6f1ee'), muted: value('--text-dim', '#c8b6ae')
        } };
        // Read by a tool that is opened in its own window.
        try { localStorage.setItem('urage-tool-website-theme', JSON.stringify(payload)); } catch {}
        frame.contentWindow?.postMessage({ source: 'urage-dashboard', type: 'tool:theme', payload }, location.origin);
    }
    window.addEventListener('urage:themechange', () => requestAnimationFrame(syncTheme));
    frame.addEventListener('load', syncTheme);
    window.addEventListener('message', event => {
        if (event.origin === location.origin && event.source === frame.contentWindow && event.data?.type === 'tool:ready') syncTheme();
    });
    window.scrollToTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });
    syncTheme();
})();
