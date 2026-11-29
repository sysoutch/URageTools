// =========================================================
// MAIN - State initialization & app startup
// =========================================================

const state = {
  patterns: { A: presetPattern('Neon Bounce'), B: presetPattern('Lo-Fi Night') },
  activePattern: 'A',
  chainMode: false,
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
