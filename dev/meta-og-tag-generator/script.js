const previewImage = document.getElementById('previewImg');
const placeholderImage = previewImage.getAttribute('src') || '';
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escapeMarkup = value => value.replace(/[&<>"]/g, character => entities[character]);

function updateMeta() {
        // Values
        const title = document.getElementById('metaTitle').value || 'Page Title Goes Here';
        const desc = document.getElementById('metaDesc').value || 'Your site description will appear here when you share your link on Discord, Slack, or Facebook. Make it catchy!';
        const url = document.getElementById('metaUrl').value || 'https://yoursite.com';
        const img = document.getElementById('metaImg').value.trim();
        const imageContent = img || 'https://yoursite.com/og-image.png';

        // Update Preview
        document.getElementById('previewTitle').textContent = title;
        document.getElementById('previewDesc').textContent = desc;
        previewImage.src = img || placeholderImage;

        // Generate Meta Tags
        const tags = `<title>${escapeMarkup(title)}</title>
<meta name="title" content="${escapeMarkup(title)}">
<meta name="description" content="${escapeMarkup(desc)}">

<meta property="og:type" content="website">
<meta property="og:url" content="${escapeMarkup(url)}">
<meta property="og:title" content="${escapeMarkup(title)}">
<meta property="og:description" content="${escapeMarkup(desc)}">
<meta property="og:image" content="${escapeMarkup(imageContent)}">

<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:url" content="${escapeMarkup(url)}">
<meta name="twitter:title" content="${escapeMarkup(title)}">
<meta name="twitter:description" content="${escapeMarkup(desc)}">
<meta name="twitter:image" content="${escapeMarkup(imageContent)}">`;

        document.getElementById('metaOutput').textContent = tags;
    }

    function copyCode() {
        const code = document.getElementById('metaOutput').textContent;
        navigator.clipboard.writeText(code).then(() => {
            const btn = document.getElementById('copyBtn');
            btn.textContent = 'Copied!';
            btn.style.background = '#43b581'; // Success Green
            setTimeout(() => {
                btn.textContent = 'Copy Code';
                btn.style.background = '#5865f2';
            }, 2000);
        });
    }

    if (window.registerDashboardThemeSync) window.registerDashboardThemeSync();

    function describeCurrentAssets() {
        const text = document.getElementById('metaOutput').textContent || '';
        return [{
            kind: 'text',
            title: 'Meta OG Tags',
            fileName: 'meta-og-tags.html',
            mimeType: 'text/html',
            textContent: text,
            previewKind: 'text',
            previewText: text,
            sourceDetail: 'Generated Open Graph and Twitter card meta tags.',
            metadata: { sourceTool: 'meta-og-tag-generator', resourceFormat: 'html-meta' }
        }];
    }

    window.__urageToolDescribeCurrentAssets = describeCurrentAssets;
    window.__urageToolDescribeCurrentAsset = () => describeCurrentAssets()[0] || null;

    // Initialize on load
    updateMeta();