// Opens the file picker and hands over what was chosen.
import { h } from './dom.js';

export function pickFiles(accept, onFiles, { multiple = false } = {}) {
    const input = h('input', { type: 'file', class: 'visually-hidden', accept, multiple, tabindex: '-1', 'aria-hidden': 'true' });
    input.addEventListener('change', () => { if (input.files.length) onFiles([...input.files]); input.remove(); });
    input.addEventListener('cancel', () => input.remove());
    document.body.append(input);
    input.click();
}

export const MEDIA_TYPES = 'video/*,audio/*,image/*,.mkv,.mov,.srt,.vtt';
