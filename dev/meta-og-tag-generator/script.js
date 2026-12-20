const $ = id => document.getElementById(id);
const fields = { title: $('metaTitle'), desc: $('metaDesc'), url: $('metaUrl'), img: $('metaImg') };
const previewImage = $('previewImg');
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escapeMarkup = value => value.replace(/[&<>"]/g, character => entities[character]);
const sample = { title: 'Your page title', desc: 'Your description shows here when someone shares the link.', url: 'https://yoursite.com', img: 'https://yoursite.com/og-image.png' };

function webAddress(value) {
    try {
        const url = new URL(value);
        return /^https?:$/.test(url.protocol) ? url : null;
    } catch {
        return null;
    }
}

function setFieldError(input, errorNode, text) {
    errorNode.textContent = text;
    errorNode.hidden = !text;
    input.setAttribute('aria-invalid', String(Boolean(text)));
}

function setCount(node, length, limit) {
    node.textContent = `${length} of ${limit}`;
    node.classList.toggle('over', length > limit);
    node.title = length > limit ? 'Search results cut longer text off.' : '';
}

function buildTags({ title, desc, url, img }) {
    const tag = (attribute, name, value) => value ? `<meta ${attribute}="${name}" content="${escapeMarkup(value)}">\n` : '';
    return [
        (title ? `<title>${escapeMarkup(title)}</title>\n` : '') + tag('name', 'title', title) + tag('name', 'description', desc)
            + (url ? `<link rel="canonical" href="${escapeMarkup(url)}">\n` : ''),
        tag('property', 'og:type', 'website') + tag('property', 'og:url', url) + tag('property', 'og:title', title) + tag('property', 'og:description', desc) + tag('property', 'og:image', img),
        tag('name', 'twitter:card', 'summary_large_image') + tag('name', 'twitter:url', url) + tag('name', 'twitter:title', title) + tag('name', 'twitter:description', desc) + tag('name', 'twitter:image', img)
    ].filter(Boolean).join('\n').trimEnd();
}

function updateMeta() {
    const values = Object.fromEntries(Object.entries(fields).map(([name, input]) => [name, input.value.trim()]));
    const filled = Object.values(values).some(Boolean);
    const url = webAddress(values.url);

    setCount($('titleCount'), values.title.length, 60);
    setCount($('descCount'), values.desc.length, 160);
    setFieldError(fields.url, $('urlError'), values.url && !url ? 'Use a full address starting with https://' : '');
    setFieldError(fields.img, $('imgError'), values.img && !webAddress(values.img) ? 'Use a full address starting with https://' : '');

    $('previewTitle').textContent = document.querySelector('[data-preview-title]').textContent = values.title || sample.title;
    $('previewDesc').textContent = document.querySelector('[data-preview-desc]').textContent = values.desc || sample.desc;
    document.querySelectorAll('[data-preview-host]').forEach(node => { node.textContent = url ? url.host : 'yoursite.com'; });
    const image = webAddress(values.img)?.href || '';
    if (previewImage.dataset.address !== image) {
        previewImage.dataset.address = image;
        previewImage.hidden = true;
        $('previewImgEmpty').hidden = false;
        if (image) previewImage.src = image;
        else previewImage.removeAttribute('src');
    }

    const names = { title: 'title', desc: 'description', url: 'page address', img: 'image address' };
    const missing = Object.keys(names).filter(name => !values[name]).map(name => names[name]);
    $('metaStatus').textContent = !filled ? 'Example tags. Fill in your page to get your own.'
        : missing.length ? `Still missing: ${missing.join(', ')}.` : 'Paste these into the <head> of your page.';
    $('metaOutput').textContent = buildTags(filled ? values : sample);
    $('metaOutput').classList.toggle('sample', !filled);
    $('copyBtn').disabled = !filled;
}

let copyTimer = 0;
async function copyCode() {
    const label = $('copyBtn').querySelector('span');
    const icon = $('copyBtn').querySelector('.bi');
    try {
        await navigator.clipboard.writeText($('metaOutput').textContent);
        label.textContent = 'Copied';
        icon.className = 'bi bi-check2';
    } catch {
        getSelection().selectAllChildren($('metaOutput'));
        label.textContent = 'Press Ctrl+C';
    }
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
        label.textContent = 'Copy tags';
        icon.className = 'bi bi-copy';
    }, 2000);
}

Object.values(fields).forEach(input => input.addEventListener('input', updateMeta));
$('copyBtn').addEventListener('click', copyCode);
previewImage.addEventListener('load', () => {
    previewImage.hidden = false;
    $('previewImgEmpty').hidden = true;
});
previewImage.addEventListener('error', () => {
    if (previewImage.dataset.address) setFieldError(fields.img, $('imgError'), 'No image loads from this address. Check that it is public.');
});

if (window.registerDashboardThemeSync) window.registerDashboardThemeSync();

function describeCurrentAssets() {
    const text = $('metaOutput').textContent || '';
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

updateMeta();
