// =========================================================
// MAIN - State initialization & app startup
// =========================================================

const state = {
  patterns: starterPatterns('Neon Bounce'),
  activePattern: 'A',
  chainMode: false,
  // Track mode by default: the two patterns play as a whole song (beat-track.js), the next one follows by itself.
  playMode: window.BeatTrack ? 'track' : 'party',
  track: window.BeatTrack ? BeatTrack.plan('club') : null,
  nonstop: true,
  nextGenre: 'any',
  currentStep: 0,
  isPlaying: false,
  audio: null,
  masterGain: null,
  memory: Array.from({ length: 4 }, () => null)
};

function initApp() {
  initStudioPanels();
  buildPresetCards();
  loadLocal();
  updateControls();
  renderLanes();
  renderMemoryGrid();
  attachEventHandlers();
  initProjectControls();
  // The auto-random lane picks and per-lane density were only drawn after the scope changed, so they started empty.
  renderAutoRandomLaneSelector();
  renderLaneIntensitySliders();
  initDeck();
}

initApp();
