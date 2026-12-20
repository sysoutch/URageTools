// =========================================================
// CONFIGURATION & CONSTANTS
// =========================================================

const MAX_STEPS = 32;
const STORAGE_KEY = 'mini-studio-offline-v3';
const MEMORY_KEY = 'mini-studio-memory-v3';

const laneMeta = [
  { key: 'kick', label: 'Kick', icon: 'fa-drum', hint: 'foundation', colorClass: 'kick' },
  { key: 'snare', label: 'Snare', icon: 'fa-bullseye', hint: 'backbeat', colorClass: 'snare' },
  { key: 'hats', label: 'Hi-Hat', icon: 'fa-compact-disc', hint: 'rhythm sparkle', colorClass: 'hats' },
  { key: 'clap', label: 'Clap', icon: 'fa-hand-paper', hint: 'extra snap', colorClass: 'clap' },
  { key: 'bass', label: 'Bass', icon: 'fa-guitar', hint: 'low groove', colorClass: 'bass' },
  { key: 'chord', label: 'Chord', icon: 'fa-music', hint: 'harmony layer', colorClass: 'chord' },
  { key: 'perc', label: 'Perc', icon: 'fa-drum-steelpan', hint: 'fill motion', colorClass: 'perc' },
  { key: 'fx', label: 'FX', icon: 'fa-wind', hint: 'air & accents', colorClass: 'fx' }
];

const AUTO_KEY = 'mini-studio-auto-v1';

// Icon markup: instruments come from Font Awesome (fa-), everything else from Bootstrap Icons (bi-).
const icon = (name) => '<i class="' + (name.startsWith('fa-') ? 'fas ' : 'bi ') + name + '" aria-hidden="true"></i>';

// Helper functions needed before PRESETS IIFE evaluation
const makeSteps = (active = [], length = MAX_STEPS) => Array.from({ length }, (_, i) => active.includes(i));
const defaultLaneState = () => Object.fromEntries(laneMeta.map(l => [l.key, { steps: makeSteps([], MAX_STEPS), volume: 0.8, mute: false, solo: false }]));
const freshPattern = () => ({ bpm: 112, swing: 12, volume: 80, steps: 16, lanes: defaultLaneState() });

// The presets come from beat-engine.js (shared with Bottlefield), as full patterns.
const PRESETS = BeatEngine.presets(MAX_STEPS);
