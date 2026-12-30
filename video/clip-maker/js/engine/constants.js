// Shared numbers. Every format has a short side of 1080 px, so text and effect
// sizes given in pixels look the same in all of them.
export const FORMATS = {
    '9:16': { width: 1080, height: 1920, label: 'Vertical', use: 'Shorts, TikTok, Reels', icon: 'phone' },
    '16:9': { width: 1920, height: 1080, label: 'Wide', use: 'YouTube, store pages', icon: 'display' },
    '1:1': { width: 1080, height: 1080, label: 'Square', use: 'Feeds, Discord', icon: 'square' },
};

export const SAMPLE_RATE = 48000;
export const ENVELOPE_RATE = 50; // loudness values per second kept for every file
export const MIN_CLIP = 0.1;
export const MIN_SPEED = 0.25;
export const MAX_SPEED = 4;
export const IMAGE_DURATION = 3;
export const CARD_DURATION = 3.5;
export const TEXT_DURATION = 2.5;

export const TRANSITIONS = {
    cut: 'Cut',
    fade: 'Crossfade',
    black: 'Through black',
    wipe: 'Wipe',
};

// Where the apps draw their own buttons and captions, in parts of the frame.
export const SAFE_AREAS = {
    shorts: { label: 'YouTube Shorts', top: 0.15, right: 0.18, bottom: 0.35, left: 0.05 },
    tiktok: { label: 'TikTok', top: 0.07, right: 0.13, bottom: 0.25, left: 0.05 },
};

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const uid = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
