// Reads SRT (and simple WebVTT) subtitles.
const TIME = /(?:(\d+):)?(\d{1,2}):(\d{2})[,.](\d{1,3})/;

function seconds(text) {
    const match = TIME.exec(text);
    if (!match) return null;
    return Number(match[1] || 0) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number(match[4].padEnd(3, '0')) / 1000;
}

export function parseSubtitles(source) {
    const captions = [];
    for (const block of source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n\s*\n/)) {
        const lines = block.split('\n');
        const at = lines.findIndex((line) => line.includes('-->'));
        if (at < 0) continue;
        const [start, end] = lines[at].split('-->').map(seconds);
        const text = lines.slice(at + 1).join('\n').replace(/<[^>]+>|\{\\[^}]+\}/g, '').trim();
        if (text && start !== null && end !== null && end > start) captions.push({ start, end, text });
    }
    return captions.sort((a, b) => a.start - b.start);
}
