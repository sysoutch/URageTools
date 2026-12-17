// =========================================================
// UI - DOM rendering & event handlers
// =========================================================

const ui = {
  lanes: document.getElementById('lanes'), presetGrid: document.getElementById('presetGrid'), memoryGrid: document.getElementById('memoryGrid'),
  playBtn: document.getElementById('playBtn'), stopBtn: document.getElementById('stopBtn'), clearBtn: document.getElementById('clearBtn'), randomBtn: document.getElementById('randomBtn'),
  autoRandomBtn: document.getElementById('autoRandomBtn'), duplicateBtn: document.getElementById('duplicateBtn'), chainBtn: document.getElementById('chainBtn'), patternLabel: document.getElementById('patternLabel'),
  stepLabel: document.getElementById('stepLabel'), lengthLabel: document.getElementById('lengthLabel'), led: document.getElementById('led'),
  bpm: document.getElementById('bpm'), swing: document.getElementById('swing'), volume: document.getElementById('volume'), steps: document.getElementById('steps'),
  bpmValue: document.getElementById('bpmValue'), swingValue: document.getElementById('swingValue'), volumeValue: document.getElementById('volumeValue'), stepsValue: document.getElementById('stepsValue'),
  exportBtn: document.getElementById('exportBtn'), importBtn: document.getElementById('importBtn'), saveLocalBtn: document.getElementById('saveLocalBtn'), loadLocalBtn: document.getElementById('loadLocalBtn'), ioBox: document.getElementById('ioBox'),
  // Auto Random DOM refs
  autoRandomPanel: document.getElementById('autoRandomPanel'),
  autoRandomStatus: document.getElementById('autoRandomStatus'),
  arLoops: document.getElementById('arLoops'), arLoopsValue: document.getElementById('arLoopsValue'),
  arVarietyMode: document.getElementById('arVarietyMode'),
  arIntensity: document.getElementById('arIntensity'), arIntensityValue: document.getElementById('arIntensityValue'),
  arStop: document.getElementById('arStop'), arStopValue: document.getElementById('arStopValue'),
  arScope: document.getElementById('arScope'),
  laneIntensitySliders: document.getElementById('laneIntensitySliders'),
  arLoopCount: document.getElementById('arLoopCount'),
  arLastChanged: document.getElementById('arLastChanged'),
  arLaneSelector: document.getElementById('arLaneSelector'),
  // NEW DOM refs for additional auto-random options
  arSwingVar: document.getElementById('arSwingVar'), arSwingRange: document.getElementById('arSwingRange'), arSwingRangeValue: document.getElementById('arSwingRangeValue'),
  arStepVar: document.getElementById('arStepVar'), arStepVaryAmount: document.getElementById('arStepVaryAmount'), arStepVaryAmountValue: document.getElementById('arStepVaryAmountValue'),
  arProbMode: document.getElementById('arProbMode'),
  arRandomizeOnStop: document.getElementById('arRandomizeOnStop'),
  arPatternTransition: document.getElementById('arPatternTransition'), arTransitionDuration: document.getElementById('arTransitionDuration'), arTransitionDurationValue: document.getElementById('arTransitionDurationValue'),
  arAccentChance: document.getElementById('arAccentChance'), arAccentChanceValue: document.getElementById('arAccentChanceValue'),
  arBassPulse: document.getElementById('arBassPulse'),
  arChordStab: document.getElementById('arChordStab'),
  // NEW: After X loops scheduling controls
  arFillEvery: document.getElementById('arFillEvery'), arFillEveryValue: document.getElementById('arFillEveryValue'),
  arBreakdownEvery: document.getElementById('arBreakdownEvery'), arBreakdownEveryValue: document.getElementById('arBreakdownEveryValue'),
  arBuildupEvery: document.getElementById('arBuildupEvery'), arBuildupEveryValue: document.getElementById('arBuildupEveryValue'),
  arBpmDriftStep: document.getElementById('arBpmDriftStep'), arBpmDriftStepValue: document.getElementById('arBpmDriftStepValue'),
  // NEW: Variety & mode controls
  arFillChance: document.getElementById('arFillChance'), arFillChanceValue: document.getElementById('arFillChanceValue'),
  // NEW: Breakdown & buildup controls
  arBreakdownMode: document.getElementById('arBreakdownMode'), arBreakdownRate: document.getElementById('arBreakdownRate'), arBreakdownRateValue: document.getElementById('arBreakdownRateValue'), arBreakdownMin: document.getElementById('arBreakdownMin'), arBreakdownMinValue: document.getElementById('arBreakdownMinValue'),
  arBuildupMode: document.getElementById('arBuildupMode'), arBuildupRate: document.getElementById('arBuildupRate'), arBuildupRateValue: document.getElementById('arBuildupRateValue'), arBuildupMax: document.getElementById('arBuildupMax'), arBuildupMaxValue: document.getElementById('arBuildupMaxValue'),
  // NEW: Groove & feel controls
  arHumanize: document.getElementById('arHumanize'), arHumanizeValue: document.getElementById('arHumanizeValue'),
  arRandomBPM: document.getElementById('arRandomBPM'), arBpmDriftRange: document.getElementById('arBpmDriftRange'), arBpmDriftRangeValue: document.getElementById('arBpmDriftRangeValue'),
  // NEW: Active modes display
  arActiveModes: document.getElementById('arActiveModes')
};

function updateControls() {
  const p = currentPattern();
  ui.bpm.value = p.bpm; ui.swing.value = p.swing; ui.volume.value = p.volume; ui.steps.value = p.steps;
  ui.bpmValue.textContent = p.bpm; ui.swingValue.textContent = p.swing; ui.volumeValue.textContent = p.volume; ui.stepsValue.textContent = p.steps;
  ui.patternLabel.textContent = state.activePattern; ui.lengthLabel.textContent = p.steps;
  ui.chainBtn.classList.toggle('active', state.chainMode);
  ui.chainBtn.setAttribute('aria-pressed', state.chainMode);
  markPresets();
  updateSoundControls();
  if (typeof updateDeck === 'function') updateDeck();
}

// A preset as a fresh pattern, with the kit that fits its style (beat-sounds.js).
function presetPattern(name) {
  const pattern = clone(PRESETS[name]);
  pattern.name = name;
  if (window.BeatSounds) BeatSounds.applyKit(pattern, BeatSounds.PRESET_KITS[name] || 'Classic');
  if (window.BeatGrooves && BeatGrooves.PRESET_GENRES[name]) pattern.genre = BeatGrooves.PRESET_GENRES[name];
  return pattern;
}

function applyPreset(name) {
  rememberEdit();
  state.patterns[state.activePattern] = presetPattern(name);
  updateControls(); renderLanes(); persistLocal();
}

function clearPattern() {
  const p = currentPattern();
  if (!laneMeta.some(lane => p.lanes[lane.key].steps.some(Boolean))) return;
  rememberEdit();
  laneMeta.forEach(l => p.lanes[l.key].steps = makeSteps([], MAX_STEPS));
  renderLanes(); persistLocal();
  projectStatus('Pattern ' + state.activePattern + ' cleared');
}

function setTempo(value, group) {
  const p = currentPattern();
  const bpm = bounded(Math.round(value), TEMPO_MIN, TEMPO_MAX);
  if (p.bpm === bpm) return;
  rememberEdit(group);
  p.bpm = bpm;
  updateControls(); persistLocal();
}

const tempoTaps = [];
function tapTempo() {
  const now = performance.now();
  if (now - tempoTaps.at(-1) > 2000) tempoTaps.length = 0;
  tempoTaps.push(now);
  if (tempoTaps.length > 5) tempoTaps.shift();
  if (tempoTaps.length < 2) {
    finishEdit();
    projectStatus('Keep tapping to set tempo');
    return;
  }
  setTempo(60000 * (tempoTaps.length - 1) / (now - tempoTaps[0]), 'tap-tempo');
  projectStatus('Tempo set to ' + currentPattern().bpm + ' BPM');
}

// =========================================================
// AUTO RANDOM - Core randomization logic
// =========================================================

function getLaneIntensity(laneKey) {
  const override = laneIntensityOverrides[laneKey];
  if (override !== null && override !== undefined) return override;
  // Default densities per lane for realistic beats
  const defaults = { kick: 0.25, snare: 0.18, hats: 0.6, clap: 0.15, bass: 0.35, chord: 0.18, perc: 0.2, fx: 0.1 };
  return defaults[laneKey] || 0.2;
}

function shouldRandomizeLane(laneKey) {
  if (autoRandomState.scope === 'all') return true;
  if (autoRandomState.scope === 'single') return laneKey === autoRandomState.singleLane;
  if (autoRandomState.scope === 'selected') return autoRandomState.selectedLanes.includes(laneKey);
  return true;
}

function isLaneLocked(laneKey) {
  return autoRandomState.lockedLanes.includes(laneKey);
}

// Full random: re-roll every step based on intensity
function stepProbability(step) {
  if (autoRandomState.probMode === 'beat') return step % 4 === 0 ? 1.35 : 0.9;
  if (autoRandomState.probMode === 'syncopate') return step % 4 === 0 ? 0.65 : 1.15;
  return 1;
}

function fullRandomize(p) {
  const baseIntensity = autoRandomState.intensity / 100;
  laneMeta.forEach((lane) => {
    if (!shouldRandomizeLane(lane.key)) return;
    if (isLaneLocked(lane.key)) return;
    const density = getLaneIntensity(lane.key) * (baseIntensity / 0.5); // normalize around 50%
    p.lanes[lane.key].steps = p.lanes[lane.key].steps.map((active, i) => i < p.steps ? Math.random() < density * stepProbability(i) : active);
  });
}

// Genre grooves: a fresh groove of the pattern's genre (beat-grooves.js), on the lanes auto random may change.
function genreRandomize(p) {
  if (!window.BeatGrooves) { fullRandomize(p); return; }
  const genreId = currentGenre(p);
  const skip = laneMeta.map(lane => lane.key).filter(key => !shouldRandomizeLane(key) || isLaneLocked(key));
  BeatGrooves.applyVariation(p, genreId, BeatGrooves.generate(genreId, { previous: p }), skip);
}

// Evolution: mutate a percentage of existing steps
function evolvePattern(p, mutationRate) {
  laneMeta.forEach((lane) => {
    if (!shouldRandomizeLane(lane.key)) return;
    if (isLaneLocked(lane.key)) return;
    const density = getLaneIntensity(lane.key);
    p.lanes[lane.key].steps.forEach((active, i) => {
      if (i >= p.steps) return;
      // 30-60% chance to mutate this step
      if (Math.random() < mutationRate) {
        p.lanes[lane.key].steps[i] = Math.random() < density * stepProbability(i);
      }
    });
    // Also add new random steps at low probability
    p.lanes[lane.key].steps.forEach((_, i) => {
      if (i >= p.steps) return;
      if (!p.lanes[lane.key].steps[i] && Math.random() < 0.05) {
        p.lanes[lane.key].steps[i] = true;
      }
    });
  });
}

// Drift: shift only 1-2 steps per loop for subtle changes
function driftPattern(p) {
  laneMeta.forEach((lane) => {
    if (!shouldRandomizeLane(lane.key)) return;
    if (isLaneLocked(lane.key)) return;
    // Pick 1-2 random steps to flip
    const shifts = 1 + Math.floor(Math.random() * 2);
    for (let s = 0; s < shifts; s++) {
      const idx = Math.floor(Math.random() * p.steps);
      p.lanes[lane.key].steps[idx] = !p.lanes[lane.key].steps[idx];
    }
  });
}

// =========================================================
// AUTO RANDOM - Breakdown / Buildup / Fill helpers
// =========================================================

function shiftDensity(p, add) {
  const { buildupRate, breakdownRate, buildupMaxDensity, breakdownMinDensity } = autoRandomState;
  for (const { key } of laneMeta) {
    if (!shouldRandomizeLane(key) || isLaneLocked(key)) continue;
    const steps = p.lanes[key].steps;
    const candidates = [];
    let activeCount = 0;
    for (let step = 0; step < p.steps; step++) {
      if (steps[step]) activeCount++;
      if (steps[step] !== add) candidates.push(step);
    }
    const available = add ? Math.floor(p.steps * buildupMaxDensity) - activeCount : activeCount - Math.ceil(p.steps * breakdownMinDensity);
    const count = Math.max(0, Math.min(add ? buildupRate : breakdownRate, available));
    shuffle(candidates);
    for (const step of candidates.slice(0, count)) steps[step] = add;
  }
}

function applyFill(p) {
  const fillChance = (autoRandomState.fillChance || 30) / 100;
  
  laneMeta.forEach((lane) => {
    if (!shouldRandomizeLane(lane.key)) return;
    if (isLaneLocked(lane.key)) return;
    
    const steps = p.lanes[lane.key].steps;
    const density = getLaneIntensity(lane.key);
    
    steps.forEach((_, i) => {
      if (i < p.steps && i % 16 >= 12 && !steps[i] && Math.random() < fillChance * density) {
        steps[i] = true;
      }
    });
  });
  
}

function applyBpmDrift(p) {
  const driftRange = autoRandomState.bpmDriftRange || 5; // BPM variation range
  const drift = Math.floor(Math.random() * (driftRange * 2 + 1)) - driftRange;
  p.bpm = bounded(p.bpm + drift, TEMPO_MIN, TEMPO_MAX);
}

function applyHumanize(p) {
  const amount = (autoRandomState.humanizeAmount || 30) / 100;
  
  // Slightly randomize step patterns to add "human feel"
  laneMeta.forEach((lane) => {
    if (!shouldRandomizeLane(lane.key)) return;
    if (isLaneLocked(lane.key)) return;
    
    const steps = p.lanes[lane.key].steps;
    steps.forEach((active, i) => {
      if (i >= p.steps) return;
      if (active && Math.random() < amount * 0.1) {
        // Occasionally drop a hit for human feel
        steps[i] = false;
      } else if (!active && Math.random() < amount * 0.05) {
        // Occasionally add an off-grid hit
        steps[i] = true;
      }
    });
  });
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

// =========================================================
// AUTO RANDOM - Main randomization with scheduling modes
// =========================================================

// Evolve the next pass of the pattern. Tempo and length change only when their variation is enabled.
function autoRandomize(p) {
  const mode = autoRandomState.varietyMode;
  if (mode === 'full') {
    fullRandomize(p);
  } else if (mode === 'evolution') {
    // Mutation rate: 30-60% based on intensity
    const mutationRate = 0.3 + (autoRandomState.intensity / 100) * 0.3;
    evolvePattern(p, mutationRate);
  } else if (mode === 'drift') {
    driftPattern(p);
  } else if (mode === 'genre') {
    genreRandomize(p);
  }
  
  // NEW: Swing variation — adjust swing slightly each cycle
  if (autoRandomState.swingVariation) {
    const swingDelta = Math.floor(Math.random() * (autoRandomState.swingRange * 2 + 1)) - autoRandomState.swingRange;
    p.swing = bounded(p.swing + swingDelta, 0, 45);
  }
  
  // NEW: Step variation — slightly adjust step count within bounds
  if (autoRandomState.stepVariation) {
    const varyAmt = autoRandomState.stepVaryAmount;
    const delta = Math.floor(Math.random() * (varyAmt * 2 + 1)) - varyAmt;
    p.steps = Math.max(8, Math.min(MAX_STEPS, p.steps + delta));
  }
  
  // NEW: Bass pulse — sync bass to kick pattern for stronger low-end groove
  if (autoRandomState.bassPulse && shouldRandomizeLane('bass') && !isLaneLocked('bass')) {
    const kickSteps = p.lanes.kick.steps;
    const bassSteps = p.lanes.bass.steps;
    for (let i = 0; i < p.steps; i++) {
      // If kick hits, boost bass probability significantly
      if (kickSteps[i]) {
        bassSteps[i] = Math.random() > 0.3 ? true : false;
      } else {
        // Reduce bass on non-kick steps for punchier feel
        if (Math.random() < 0.25) bassSteps[i] = false;
      }
    }
  }
  
  // NEW: Chord stabs — add chord accents on beat boundaries (steps 0, 8, 16, 24)
  if (autoRandomState.chordStab && shouldRandomizeLane('chord') && !isLaneLocked('chord')) {
    const beatBoundaries = [0, 8, 16, 24];
    beatBoundaries.forEach(step => {
      if (step < p.steps && Math.random() > 0.5) {
        p.lanes.chord.steps[step] = true;
      }
    });
  }
  
  // NEW: Accent chance — extra probability for percussion/fx lanes
  if (autoRandomState.accentChance > 0) {
    const accentLanes = ['perc', 'fx'];
    accentLanes.forEach(laneKey => {
      if (!shouldRandomizeLane(laneKey)) return;
      if (isLaneLocked(laneKey)) return;
      p.lanes[laneKey].steps.forEach((_, i) => {
        if (i < p.steps && Math.random() < autoRandomState.accentChance / 100) {
          p.lanes[laneKey].steps[i] = true;
        }
      });
    });
  }
  
  // NEW: Humanize — add slight randomization for human feel
  if (autoRandomState.humanize) {
    applyHumanize(p);
  }
  autoRandomState.lastRandomizeTime = Date.now();
}

// Manual random button — SAFEGUARD: never changes bpm, swing, volume, or steps
function randomizePattern() {
  rememberEdit();
  // Preserve core transport settings — random NEVER changes these
  const p = currentPattern();
  const preservedTransport = { bpm: p.bpm, swing: p.swing, volume: p.volume, steps: p.steps };
  
  // Reset auto-random state on manual random
  autoRandomState.loopCount = 0;
  // With the genre grooves loaded (beat-grooves.js), roll a new groove of the pattern's genre in a new key, clearly
  // different from the one playing. Without them, the plain dice below.
  if (window.BeatGrooves) {
    const genreId = currentGenre();
    const variation = BeatGrooves.generate(genreId, { previous: p });
    BeatGrooves.applyVariation(p, genreId, variation);
    p.name = BeatGrooves.GENRES[genreId].label + ': ' + variation.grooveName;
    updateControls(); renderLanes(); persistLocal();
    projectStatus('New ' + BeatGrooves.GENRES[genreId].label + ' groove: ' + variation.grooveName + ' in ' + variation.keyName + ', ' + variation.voicing);
    return;
  }
  laneMeta.forEach(l => p.lanes[l.key].steps = makeSteps([], MAX_STEPS));
  p.lanes.kick.steps = Array.from({length:MAX_STEPS}, (_,i)=> (i % 4 === 0 && i < p.steps) || (Math.random()>0.9 && i < p.steps));
  p.lanes.snare.steps = Array.from({length:MAX_STEPS}, (_,i)=> [4,12,20,28].includes(i) && i < p.steps);
  p.lanes.hats.steps = Array.from({length:MAX_STEPS}, (_,i)=> i < p.steps ? (i % 2 === 0 ? Math.random()>0.15 : Math.random()>0.7) : false);
  p.lanes.clap.steps = Array.from({length:MAX_STEPS}, (_,i)=> i < p.steps ? Math.random()>0.88 : false);
  p.lanes.bass.steps = Array.from({length:MAX_STEPS}, (_,i)=> i < p.steps ? Math.random()>0.58 : false);
  p.lanes.chord.steps = Array.from({length:MAX_STEPS}, (_,i)=> i < p.steps ? (i % 8 === 0 && Math.random()>0.1) : false);
  p.lanes.perc.steps = Array.from({length:MAX_STEPS}, (_,i)=> i < p.steps ? Math.random()>0.82 : false);
  p.lanes.fx.steps = Array.from({length:MAX_STEPS}, (_,i)=> i < p.steps ? Math.random()>0.93 : false);
  
  // Restore preserved transport settings (safety net)
  p.bpm = preservedTransport.bpm;
  p.swing = preservedTransport.swing;
  p.volume = preservedTransport.volume;
  p.steps = preservedTransport.steps;
  
  renderLanes(); persistLocal();
  projectStatus('Pattern ' + state.activePattern + ' randomized');
}

function toggleAutoRandom() {
  autoRandomState.enabled = !autoRandomState.enabled;
  if (autoRandomState.enabled) {
    // Start: do an initial randomization
    rememberEdit();
    autoRandomize(currentPattern());
    updateControls(); renderLanes(); persistLocal();
    ui.autoRandomBtn.classList.add('active');
    ui.autoRandomStatus.textContent = 'On: evolves every ' + autoRandomState.loopsUntilRandom + ' loops';
    ui.autoRandomPanel.classList.add('is-on');
  } else {
    autoRandomState.loopCount = 0;
    ui.autoRandomBtn.classList.remove('active');
    ui.autoRandomStatus.textContent = 'Off';
    ui.autoRandomPanel.classList.remove('is-on');
    updateAutoRandomUI();
  }
  ui.autoRandomBtn.setAttribute('aria-pressed', autoRandomState.enabled);
  updateAutoRandomUI();
}

function checkLoopCompletion(pattern) {
  const s = autoRandomState;
  if (!s.enabled) return false;
  s.loopCount++;
  const due = interval => interval > 0 && s.loopCount % interval === 0;
  const changes = [
    [due(s.loopsUntilRandom), autoRandomize], [due(s.fillEveryXLoops), applyFill],
    [s.breakdownMode && due(s.breakdownInterval), p => shiftDensity(p, false)],
    [s.buildupMode && due(s.buildupInterval), p => shiftDensity(p, true)],
    [s.randomBPM && due(s.bpmDriftStep), applyBpmDrift]
  ].filter(([enabled]) => enabled);
  if (changes.length) {
    rememberEdit();
    changes.forEach(([, apply]) => apply(pattern));
    s.lastRandomizeTime = Date.now();
    persistLocal();
  }
  if (s.autoStopAfterLoops > 0 && s.loopCount >= s.autoStopAfterLoops) {
    s.enabled = false;
    ui.autoRandomBtn.classList.remove('active');
    ui.autoRandomBtn.setAttribute('aria-pressed', 'false');
    ui.autoRandomStatus.textContent = 'Stopped after ' + s.loopCount + (s.loopCount === 1 ? ' loop' : ' loops');
    ui.autoRandomPanel.classList.remove('is-on');
  }
  updateAutoRandomUI();
  return changes.length > 0;
}

function updateAutoRandomUI() {
  const s = autoRandomState;
  ui.arLoopCount.textContent = s.loopCount;
  if (s.lastRandomizeTime > 0) {
    const ago = Math.round((Date.now() - s.lastRandomizeTime) / 1000);
    ui.arLastChanged.textContent = ago < 5 ? 'just now' : ago + 's ago';
  }
  // Update stop display
  ui.arStopValue.textContent = s.autoStopAfterLoops === 0 ? '∞' : String(s.autoStopAfterLoops);
}

function duplicateAtoB() {
  rememberEdit();
  state.patterns.B = clone(state.patterns.A);
  if (state.activePattern === 'B') { updateControls(); renderLanes(); }
  persistLocal();
  projectStatus('Pattern A copied to B');
}

function togglePattern(name) {
  if (state.activePattern === name) return;
  const playing = state.isPlaying;
  stopPlayback({ randomize: false });
  state.activePattern = name;
  updateControls(); renderLanes(); persistLocal();
  if (playing) startPlayback();
}

const studioTabs = [...document.querySelectorAll('[data-studio-tab]')];
const studioPanels = [...document.querySelectorAll('[data-studio-panel]')];

function showStudioPanel(name, focusTab = false) {
  for (const tab of studioTabs) {
    const selected = tab.dataset.studioTab === name;
    tab.setAttribute('aria-selected', selected);
    tab.tabIndex = selected ? 0 : -1;
    if (selected && focusTab) tab.focus();
  }
  for (const panel of studioPanels) panel.hidden = panel.dataset.studioPanel !== name;
}

function initStudioPanels() {
  studioTabs.forEach((tab, index) => {
    tab.addEventListener('click', () => showStudioPanel(tab.dataset.studioTab));
    tab.addEventListener('keydown', event => {
      const moves = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: studioTabs.length - 1 };
      if (!Object.hasOwn(moves, event.key)) return;
      event.preventDefault();
      const target = studioTabs[(moves[event.key] + studioTabs.length) % studioTabs.length];
      showStudioPanel(target.dataset.studioTab, true);
    });
  });
}

const presetSearchKey = text => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function buildPresetCards() {
  const search = document.getElementById('presetSearch');
  const count = document.getElementById('presetCount');
  const cards = Object.entries(PRESETS).map(([name, preset]) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'preset-card';
    card.dataset.preset = name;
    const style = PRESET_STYLE[name] || 'Beat';
    card.innerHTML = '<strong>' + name + '</strong><small><em>' + style + '</em> · ' + preset.bpm + ' BPM</small>';
    card.addEventListener('click', () => {
      applyPreset(name);
      showStudioPanel('sequencer', true);
    });
    return { card, searchKey: presetSearchKey(name + ' ' + style + ' ' + preset.bpm + ' bpm') };
  });
  ui.presetGrid.replaceChildren(...cards.map(({ card }) => card));
  const filter = () => {
    const terms = presetSearchKey(search.value).split(' ').filter(Boolean);
    let visible = 0;
    for (const { card, searchKey } of cards) {
      card.hidden = !terms.every(term => searchKey.includes(term) || searchKey.replaceAll(' ', '').includes(term));
      if (!card.hidden) visible++;
    }
    count.textContent = visible === cards.length ? visible + ' presets' : visible + ' of ' + cards.length + ' presets';
  };
  search.addEventListener('input', filter);
  filter();
  markPresets();
}

function markPresets() {
  const name = currentPattern().name;
  ui.presetGrid.querySelectorAll('.preset-card').forEach(card => {
    const selected = card.dataset.preset === name;
    card.classList.toggle('active', selected);
    card.setAttribute('aria-pressed', selected);
  });
}

// =========================================================
// AUTO RANDOM - UI Rendering
// =========================================================

function renderAutoRandomLaneSelector() {
  const focus = ui.arLaneSelector.contains(document.activeElement) ? document.activeElement.dataset.lane : null;
  ui.arLaneSelector.innerHTML = '';
  
  laneMeta.forEach((lane) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tiny-btn lane-chip';
    btn.dataset.lane = lane.key;
    btn.setAttribute('aria-label', lane.label);
    
    if (autoRandomState.scope === 'all') {
      // Lock/Unlock button
      const isLocked = isLaneLocked(lane.key);
      btn.innerHTML = icon(lane.icon) + icon(isLocked ? 'fa-lock' : 'fa-lock-open');
      btn.title = isLocked ? 'Unlock ' + lane.label + ' from auto-random' : 'Lock ' + lane.label + ' out of auto-random';
      if (isLocked) btn.classList.add('active');
      btn.setAttribute('aria-pressed', isLocked);
      btn.addEventListener('click', () => {
        if (isLocked) {
          autoRandomState.lockedLanes = autoRandomState.lockedLanes.filter(k => k !== lane.key);
        } else {
          autoRandomState.lockedLanes.push(lane.key);
        }
        renderAutoRandomLaneSelector();
      });
    } else if (autoRandomState.scope === 'selected') {
      // Select/Deselect button
      const isSelected = autoRandomState.selectedLanes.includes(lane.key);
      btn.innerHTML = icon(lane.icon) + icon(isSelected ? 'fa-check' : 'fa-plus');
      btn.title = isSelected ? 'Deselect ' + lane.label : 'Select ' + lane.label;
      if (isSelected) btn.classList.add('active');
      btn.setAttribute('aria-pressed', isSelected);
      btn.addEventListener('click', () => {
        if (isSelected) {
          autoRandomState.selectedLanes = autoRandomState.selectedLanes.filter(k => k !== lane.key);
        } else {
          autoRandomState.selectedLanes.push(lane.key);
        }
        renderAutoRandomLaneSelector();
      });
    } else if (autoRandomState.scope === 'single') {
      // Single lane selector
      const isSelected = autoRandomState.singleLane === lane.key;
      btn.innerHTML = icon(lane.icon) + icon(isSelected ? 'fa-dot-circle' : 'fa-circle');
      btn.title = 'Select ' + lane.label + ' for single-lane mode';
      if (isSelected) btn.classList.add('active');
      btn.setAttribute('aria-pressed', isSelected);
      btn.addEventListener('click', () => {
        autoRandomState.singleLane = lane.key;
        renderAutoRandomLaneSelector();
      });
    }
    
    ui.arLaneSelector.appendChild(btn);
    if (focus === lane.key) btn.focus({ preventScroll: true });
  });
}

function renderLaneIntensitySliders() {
  ui.laneIntensitySliders.innerHTML = '';
  
  laneMeta.forEach((lane) => {
    const row = document.createElement('div');
    row.className = 'density-row';
    
    const label = document.createElement('span');
    label.className = 'density-label';
    label.innerHTML = icon(lane.icon) + '<strong>' + lane.label + '</strong>';
    
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '100';
    slider.step = '5';
    slider.setAttribute('aria-label', lane.label + ' density');
    
    const override = laneIntensityOverrides[lane.key];
    if (override !== null && override !== undefined) {
      slider.value = String(Math.round(override * 100));
    } else {
      // Show default as dash
      slider.value = '50';
    }
    
    const valLabel = document.createElement('span');
    valLabel.className = 'density-value';
    valLabel.textContent = override !== null && override !== undefined ? Math.round(override * 100) + '%' : 'Auto';
    
    slider.addEventListener('input', (e) => {
      const val = Number(e.target.value) / 100;
      laneIntensityOverrides[lane.key] = val;
      valLabel.textContent = Math.round(val * 100) + '%';
      resetBtn.disabled = false;
      persistLocal();
    });
    
    // Reset button
    const resetBtn = document.createElement('button');
    resetBtn.className = 'tiny-btn';
    resetBtn.innerHTML = icon('fa-undo');
    resetBtn.title = 'Reset ' + lane.label + ' to the auto-random intensity';
    resetBtn.setAttribute('aria-label', resetBtn.title);
    resetBtn.disabled = override === null || override === undefined;
    resetBtn.addEventListener('click', () => {
      laneIntensityOverrides[lane.key] = null;
      slider.value = '50';
      valLabel.textContent = 'Auto';
      renderLaneIntensitySliders();
      persistLocal();
    });
    
    row.appendChild(label);
    row.appendChild(slider);
    row.appendChild(valLabel);
    row.appendChild(resetBtn);
    ui.laneIntensitySliders.appendChild(row);
  });
}

function renderMemoryGrid() {
  ui.memoryGrid.innerHTML = '';
  state.memory.forEach((slot, index) => {
    const wrap = document.createElement('div');
    wrap.className = 'memory-slot';
    const name = slot && slot.label ? slot.label : 'Slot ' + (index + 1);
    const genreId = slot && window.BeatGrooves ? BeatGrooves.genreOf(slot.pattern) : null;
    const details = slot ? ((genreId ? BeatGrooves.GENRES[genreId].label + ' · ' : '') + slot.pattern.bpm + ' BPM · ' + slot.pattern.steps + ' steps') : 'Empty';
    wrap.innerHTML = '<strong></strong><div class="mini-row"><button class="tiny-btn">Load</button><button class="tiny-btn">Save</button></div><div class="footer-note"></div>';
    wrap.querySelector('strong').textContent = name;
    wrap.querySelector('.footer-note').textContent = details;
    const buttons = wrap.querySelectorAll('button');
    buttons[0].disabled = !slot;
    buttons[0].setAttribute('aria-label', 'Load ' + name);
    buttons[1].setAttribute('aria-label', 'Save to ' + name);
    buttons[0].addEventListener('click', () => recallMemory(index));
    buttons[1].addEventListener('click', () => { storeMemory(index); ui.memoryGrid.children[index].querySelectorAll('button')[1].focus(); });
    ui.memoryGrid.appendChild(wrap);
  });
}

function recallMemory(index) {
  if (!state.memory[index]) return;
  rememberEdit();
  state.patterns[state.activePattern] = clone(state.memory[index].pattern);
  updateControls(); renderLanes(); persistLocal();
  projectStatus('Loaded slot ' + (index + 1) + ' into pattern ' + state.activePattern);
}

function storeMemory(index) {
  rememberEdit();
  state.memory[index] = { label: 'Slot ' + (index + 1), pattern: clone(currentPattern()) };
  const saved = persistMemory();
  renderMemoryGrid();
  projectStatus('Pattern saved to slot ' + (index + 1) + (saved ? '' : ' · browser storage unavailable'));
}

const stepColumns = count => 'var(--track-width) repeat(' + count + ', minmax(var(--step-min), 1fr))';

function updateMixerStates() {
  const p = currentPattern();
  const soloed = laneMeta.some(lane => p.lanes[lane.key].solo);
  ui.lanes.querySelectorAll('.lane').forEach(row => {
    const laneState = p.lanes[row.dataset.lane];
    row.classList.toggle('muted', laneState.mute || (soloed && !laneState.solo));
    row.classList.toggle('soloed', laneState.solo);
    for (const key of ['mute', 'solo']) {
      const button = row.querySelector('[data-action="' + key + '"]');
      button.classList.toggle('active', laneState[key]);
      button.setAttribute('aria-pressed', laneState[key]);
    }
  });
}

// The grid, built again when the pattern changes. While it plays only the playhead moves (markPlayhead): building
// all of it on every step (up to 256 buttons, 16 times a second) made it stutter.
function renderLanes(highlightStep) {
  const p = currentPattern();
  const activeHighlight = typeof highlightStep === 'number' ? highlightStep : state.currentStep;
  const restoreFocus = ui.lanes.contains(document.activeElement) && document.activeElement.matches('.step');
  const focus = ui.focusedStep || { lane: 0, step: 0 };
  focus.step = Math.min(focus.step, p.steps - 1);
  ui.lanes.replaceChildren();
  ui.columns = Array.from({ length: p.steps }, () => []);
  ui.pendingHold = null;
  // Held notes stay tidy whatever changed the steps (beat-sounds.js fitHolds).
  if (window.BeatSounds) laneMeta.forEach(lane => BeatSounds.fitHolds(p.lanes[lane.key], lane.key, MAX_STEPS));
  ui.playhead = state.isPlaying ? activeHighlight : -1;
  if (typeof renderRuler === 'function') renderRuler();
  laneMeta.forEach((lane, laneIndex) => {
    const row = document.createElement('div');
    row.className = 'lane ' + lane.colorClass;
    row.dataset.lane = lane.key;
    row.style.gridTemplateColumns = stepColumns(p.steps);
    row.classList.toggle('long', p.steps > 16);
    const laneState = p.lanes[lane.key];
    const holds = heldCells(laneState);
    row.classList.toggle('can-hold', canHold(lane.key));
    const info = document.createElement('div');
    info.className = 'lane-info';
    info.innerHTML = '<div class="lane-head"><button type="button" class="emoji lane-icon preview-btn" aria-label="Preview ' + lane.label + '" title="Preview ' + lane.label + '">' + icon(lane.icon) + '</button><div class="lane-name"><strong>' + lane.label + '</strong>' + soundPicker(lane, p) + '</div></div><div class="lane-tools"><button type="button" class="tiny-btn" data-action="mute" aria-label="Mute ' + lane.label + '" title="Mute ' + lane.label + '">M</button><button type="button" class="tiny-btn" data-action="solo" aria-label="Solo ' + lane.label + '" title="Solo ' + lane.label + '">S</button><input type="range" min="0" max="1" step="0.01" value="' + laneState.volume + '" data-action="vol" aria-label="' + lane.label + ' volume" /></div>';
    info.querySelector('.preview-btn').addEventListener('click', () => previewLane(lane.key));
    for (const key of ['mute', 'solo']) {
      info.querySelector('[data-action="' + key + '"]').addEventListener('click', () => {
        rememberEdit();
        laneState[key] = !laneState[key];
        if (laneState[key]) laneState[key === 'mute' ? 'solo' : 'mute'] = false;
        updateMixerStates(); persistLocal();
      });
    }
    const volume = info.querySelector('[data-action="vol"]');
    volume.addEventListener('input', (e) => {
      rememberEdit('volume-' + state.activePattern + '-' + lane.key);
      laneState.volume = Number(e.target.value);
      persistLocal();
    });
    volume.addEventListener('change', finishEdit);
    info.querySelector('[data-action="sound"]').addEventListener('change', (e) => { setLaneSound(lane.key, e.target.value); });
    row.appendChild(info);
    for (let step = 0; step < p.steps; step++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'step ' + lane.colorClass + (laneState.steps[step] ? ' on' : '') + ((activeHighlight === step && state.isPlaying) ? ' current' : '') + (step % 4 === 0 ? ' bar' : '');
      btn.classList.toggle('measure', step % 16 === 0);
      btn.dataset.step = step;
      btn.dataset.laneIndex = laneIndex;
      btn.tabIndex = focus.lane === laneIndex && focus.step === step ? 0 : -1;
      const length = laneState.lengths ? laneState.lengths[step] : 0;
      const from = holds[step];
      if (length > 1) btn.classList.add('hold-start');
      if (from != null) {
        btn.classList.add('held');
        btn.dataset.holdFrom = from;
        if (step === from + laneState.lengths[from] - 1) btn.classList.add('hold-end');
      }
      btn.setAttribute('aria-label', lane.label + ' step ' + (step + 1) + (length > 1 ? ', note held ' + length + ' steps' : from != null ? ', held from step ' + (from + 1) : ''));
      btn.setAttribute('aria-pressed', laneState.steps[step] || from != null);
      ui.columns[step].push(btn);
      row.appendChild(btn);
    }
    ui.lanes.appendChild(row);
  });
  updateMixerStates();
  if (restoreFocus) ui.columns[focus.step][focus.lane].focus({ preventScroll: true });
  ui.arrangedBar = null;
  if (state.isPlaying) showArrangement(activeHighlight - (activeHighlight % 16));
}

// Party mode changes what plays from bar to bar (beat-engine.js arrangement): the breakdown drops kick, bass and most
// hats, the build-up adds a snare roll, fills add toms. The grid shows the bar playing now: hits that are silenced
// dim, extra hits light up as outlines. `fromStep` is the first step of that bar; null clears it.
function showArrangement(fromStep) {
  if (!ui.columns) return;
  const p = currentPattern();
  const party = state.isPlaying && fromStep !== null && p.party !== false;
  const bar = party ? transport.renderedBar : null;
  const key = party ? state.activePattern + ':' + bar + ':' + fromStep : null;
  if (key === ui.arrangedBar) return;
  ui.arrangedBar = key;
  ui.columns.forEach((column, step) => {
    const inBar = party && step >= fromStep && step < fromStep + 16;
    const plan = inBar ? BeatEngine.arrangement(p, bar, step) : null;
    column.forEach((btn, laneIndex) => {
      const lane = laneMeta[laneIndex].key;
      btn.classList.toggle('silenced', !!plan && p.lanes[lane].steps[step] && plan.silent.includes(lane));
      btn.classList.toggle('extra', !!plan && !p.lanes[lane].steps[step] && plan.extras.some((hit) => hit.lane === lane));
    });
  });
}

// The playing step's column lit, the last one put out.
function markPlayhead(step) {
  if (!ui.columns) return;
  if (ui.playhead >= 0 && ui.columns[ui.playhead]) ui.columns[ui.playhead].forEach((b) => b.classList.remove('current'));
  if (ui.columns[step]) ui.columns[step].forEach((b) => b.classList.add('current'));
  ui.playhead = step;
}

function writeStep(button, value) {
  const { step, laneIndex, holdFrom } = button.dataset;
  const lane = currentPattern().lanes[laneMeta[laneIndex].key];
  lane.steps[step] = value;
  // Off on any step of a held note takes the whole note away; the grid is drawn again when the edit ends.
  if (!value && holdFrom != null) lane.steps[holdFrom] = false;
  if (!value && lane.lengths) lane.lengths[step] = 0;
  if (holdFrom != null || (lane.lengths && lane.lengths.some(Boolean))) ui.holdsChanged = true;
  button.classList.toggle('on', value);
  button.setAttribute('aria-pressed', value);
  if (state.isPlaying) {
    ui.arrangedBar = null;
    showArrangement(state.currentStep - state.currentStep % 16);
  }
}

// =========================================================
// HELD NOTES - one note over several steps on Bass, Chord and FX
// =========================================================

const laneKeyOf = (button) => laneMeta[button.dataset.laneIndex].key;
const canHold = (key) => !!window.BeatSounds && BeatSounds.HOLD_LANES.includes(key);
// Long notes are drawn in Hold mode, or with Shift held down.
const holdDrawing = (event) => ui.holdMode || !!(event && event.shiftKey);

// For each step a held note covers after its first, the step the note starts on.
function heldCells(lane) {
  const cells = [];
  (lane.lengths || []).forEach((length, start) => {
    for (let step = start + 1; step < start + length; step++) cells[step] = start;
  });
  return cells;
}

function previewHold(from, to) {
  const lane = Number(from.dataset.laneIndex);
  const [a, b] = [Number(from.dataset.step), Number(to.dataset.step)].sort((x, y) => x - y);
  ui.columns.forEach((column, step) => column[lane].classList.toggle('preview', step >= a && step <= b));
}

function clearPendingHold() {
  if (ui.pendingHold) ui.pendingHold.classList.remove('pending');
  ui.pendingHold = null;
}

// One note on lane `laneIndex` from step `a` to step `b` (either order), replacing whatever was there.
function drawHold(laneIndex, a, b) {
  clearPendingHold();
  const key = laneMeta[laneIndex].key;
  const [start, end] = [a, b].sort((x, y) => x - y);
  const lane = currentPattern().lanes[key];
  rememberEdit();
  if (!lane.lengths) lane.lengths = Array(MAX_STEPS).fill(0);
  for (let step = start; step <= end; step++) { lane.steps[step] = false; lane.lengths[step] = 0; }
  lane.steps[start] = true;
  lane.lengths[start] = end - start + 1;
  renderLanes(); persistLocal();
  const steps = end - start + 1;
  projectStatus(laneMeta[laneIndex].label + (steps > 1 ? ' note held for ' + steps + ' steps' : ' note on step ' + (start + 1)));
}

function setHoldMode(on) {
  ui.holdMode = on;
  clearPendingHold();
  const button = document.getElementById('holdBtn');
  if (button) { button.classList.toggle('active', on); button.setAttribute('aria-pressed', on); }
  ui.lanes.classList.toggle('hold-mode', on);
  projectStatus(on ? 'Hold: drag along Bass, Chord or FX, or tap where a note starts and then where it ends' : 'Hold off: steps are single hits again');
}

function initGridEditing() {
  let gesture = null;
  let suppressClick = false;
  ui.lanes.addEventListener('pointerdown', event => {
    const button = event.target.closest('.step');
    suppressClick = false;
    if (button && event.pointerType === 'mouse' && event.button === 0) {
      // In Hold mode (or with Shift), a drag along a Bass, Chord or FX lane draws one long note.
      const hold = holdDrawing(event) && canHold(laneKeyOf(button)) && !button.classList.contains('on') && !button.classList.contains('held');
      gesture = { button, pattern: currentPattern(), value: button.getAttribute('aria-pressed') !== 'true', painted: false, hold };
    }
  });
  ui.lanes.addEventListener('pointerover', event => {
    const button = event.target.closest('.step');
    if (!gesture || !button || !(event.buttons & 1) || !gesture.button.isConnected
        || gesture.pattern !== currentPattern() || gesture.button === button) return;
    if (gesture.hold) {
      if (button.dataset.laneIndex !== gesture.button.dataset.laneIndex) return;
      gesture.end = button;
      gesture.painted = true;
      previewHold(gesture.button, button);
      return;
    }
    if (!gesture.painted) {
      rememberEdit();
      writeStep(gesture.button, gesture.value);
      gesture.painted = true;
    }
    writeStep(button, gesture.value);
  });
  const endGesture = () => {
    suppressClick = gesture?.painted === true;
    if (gesture?.hold && gesture.end && gesture.button.isConnected) {
      const lane = Number(gesture.button.dataset.laneIndex);
      drawHold(lane, Number(gesture.button.dataset.step), Number(gesture.end.dataset.step));
    } else if (suppressClick) {
      persistLocal();
      if (ui.holdsChanged) renderLanes();
    }
    ui.holdsChanged = false;
    gesture = null;
  };
  window.addEventListener('pointerup', endGesture);
  window.addEventListener('pointercancel', endGesture);
  window.addEventListener('blur', endGesture);

  ui.lanes.addEventListener('click', event => {
    const button = event.target.closest('.step');
    if (!button || (suppressClick && event.detail)) return;
    // Hold mode by taps: an empty step marks where a long note starts, the next tap on its lane where it ends.
    const pending = ui.pendingHold;
    if (pending && pending.isConnected && pending.dataset.laneIndex === button.dataset.laneIndex) {
      drawHold(Number(button.dataset.laneIndex), Number(pending.dataset.step), Number(button.dataset.step));
      return;
    }
    clearPendingHold();
    const empty = button.getAttribute('aria-pressed') !== 'true';
    if (holdDrawing(event) && canHold(laneKeyOf(button)) && empty) {
      ui.pendingHold = button;
      button.classList.add('pending');
      projectStatus('Now tap where the ' + laneMeta[button.dataset.laneIndex].label.toLowerCase() + ' note ends');
      return;
    }
    rememberEdit();
    writeStep(button, empty);
    persistLocal();
    if (ui.holdsChanged) { ui.holdsChanged = false; renderLanes(); }
  });
  ui.lanes.addEventListener('focusin', event => {
    if (!event.target.matches('.step')) return;
    ui.lanes.querySelector('.step[tabindex="0"]')?.setAttribute('tabindex', '-1');
    event.target.tabIndex = 0;
    ui.focusedStep = { lane: Number(event.target.dataset.laneIndex), step: Number(event.target.dataset.step) };
  });
  ui.lanes.addEventListener('keydown', event => {
    if (!event.target.matches('.step')) return;
    const moves = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };
    if (!Object.hasOwn(moves, event.key)) return;
    event.preventDefault();
    const [horizontal, vertical] = moves[event.key];
    const { step, lane } = ui.focusedStep;
    ui.columns[bounded(step + horizontal, 0, ui.columns.length - 1)][bounded(lane + vertical, 0, laneMeta.length - 1)].focus();
  });
}

function exportJSON() {
  ui.ioBox.value = projectText();
  projectStatus('Project JSON ready to copy');
}

function describeCurrentAssets() {
  const text = projectText();
  return [{
    kind: 'text',
    title: 'Beat Maker Pattern JSON',
    fileName: 'beat-maker-patterns.json',
    mimeType: 'application/json',
    textContent: text,
    previewKind: 'text',
    previewText: text,
    sourceDetail: 'Beat Maker sequencer pattern data.',
    metadata: { sourceTool: 'beat-maker', resourceFormat: 'beat-pattern-json' }
  }];
}

function importJSON() {
  applyProjectText(ui.ioBox.value);
}

function writeLocal(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    return false;
  }
}

function persistLocal() {
  return writeLocal(STORAGE_KEY, { patterns: state.patterns, activePattern: state.activePattern, chainMode: state.chainMode });
}

function persistMemory() { return writeLocal(MEMORY_KEY, state.memory); }
function saveAllLocal() {
  const projectSaved = persistLocal();
  return persistMemory() && projectSaved;
}

function loadLocal(manual = false) {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    const mem = JSON.parse(localStorage.getItem(MEMORY_KEY) || 'null');
    if (!saved && !mem) {
      if (manual) projectStatus('No project saved in this browser yet');
      return;
    }
    const project = normalizeProject({ ...(saved || projectSnapshot()), memory: mem || state.memory });
    if (manual) {
      rememberEdit();
      restoreProject(project);
      projectStatus('Browser project loaded');
    } else {
      Object.assign(state, project);
    }
  } catch (error) {
    projectStatus(manual ? 'Could not load the browser project' : 'Saved project unavailable · opened the starter beat');
  }
}

function attachEventHandlers() {
  initSoundControls();
  initGridEditing();
  ui.playBtn.addEventListener('click', startPlayback);
  ui.stopBtn.addEventListener('click', stopPlayback);
  ui.clearBtn.addEventListener('click', clearPattern);
  ui.randomBtn.addEventListener('click', randomizePattern);
  document.getElementById('newSoundsBtn').addEventListener('click', newSounds);
  document.getElementById('holdBtn').addEventListener('click', () => setHoldMode(!ui.holdMode));
  ui.autoRandomBtn.addEventListener('click', toggleAutoRandom);
  ui.duplicateBtn.addEventListener('click', duplicateAtoB);
  ui.chainBtn.addEventListener('click', () => {
    rememberEdit();
    state.chainMode = !state.chainMode;
    updateControls(); persistLocal();
  });
  ui.bpm.addEventListener('input', () => setTempo(Number(ui.bpm.value), 'bpm'));
  ui.bpm.addEventListener('change', finishEdit);
  for (const key of ['swing', 'volume', 'steps']) {
    ui[key].addEventListener('input', () => {
      rememberEdit(key);
      currentPattern()[key] = Number(ui[key].value);
      updateControls();
      if (key === 'steps') renderLanes();
      persistLocal();
    });
    ui[key].addEventListener('change', finishEdit);
  }

  // Auto Random controls
  ui.arLoops.addEventListener('input', (e) => {
    autoRandomState.loopsUntilRandom = Number(e.target.value);
    ui.arLoopsValue.textContent = e.target.value;
    persistLocal();
  });
  // NEW: After X loops scheduling controls
  ui.arFillEvery?.addEventListener('input', (e) => {
    autoRandomState.fillEveryXLoops = Number(e.target.value);
    ui.arFillEveryValue.textContent = e.target.value;
    persistLocal();
  });
  ui.arBreakdownEvery?.addEventListener('input', (e) => {
    autoRandomState.breakdownInterval = Number(e.target.value);
    ui.arBreakdownEveryValue.textContent = e.target.value;
    persistLocal();
  });
  ui.arBuildupEvery?.addEventListener('input', (e) => {
    autoRandomState.buildupInterval = Number(e.target.value);
    ui.arBuildupEveryValue.textContent = e.target.value;
    persistLocal();
  });
  ui.arBpmDriftStep?.addEventListener('input', (e) => {
    autoRandomState.bpmDriftStep = Number(e.target.value);
    ui.arBpmDriftStepValue.textContent = e.target.value;
    persistLocal();
  });

  // NEW: Variety & mode controls
  ui.arVarietyMode?.addEventListener('change', () => {
    autoRandomState.varietyMode = ui.arVarietyMode.value;
    persistLocal();
  });
  ui.arIntensity?.addEventListener('input', (e) => {
    autoRandomState.intensity = Number(e.target.value);
    ui.arIntensityValue.textContent = e.target.value + '%';
    persistLocal();
  });
  ui.arScope?.addEventListener('change', () => {
    autoRandomState.scope = ui.arScope.value;
    renderAutoRandomLaneSelector();
    persistLocal();
  });
  ui.arFillChance?.addEventListener('input', (e) => {
    autoRandomState.fillChance = Number(e.target.value);
    ui.arFillChanceValue.textContent = e.target.value + '%';
    persistLocal();
  });

  // NEW: Breakdown & buildup controls
  ui.arBreakdownMode?.addEventListener('change', () => {
    autoRandomState.breakdownMode = ui.arBreakdownMode.checked;
    ui.arBreakdownRate.disabled = !ui.arBreakdownMode.checked;
    ui.arBreakdownMin.disabled = !ui.arBreakdownMode.checked;
    persistLocal();
  });
  ui.arBreakdownRate?.addEventListener('input', (e) => {
    autoRandomState.breakdownRate = Number(e.target.value);
    ui.arBreakdownRateValue.textContent = e.target.value;
    persistLocal();
  });
  ui.arBreakdownMin?.addEventListener('input', (e) => {
    autoRandomState.breakdownMinDensity = Number(e.target.value) / 100;
    ui.arBreakdownMinValue.textContent = e.target.value + '%';
    persistLocal();
  });
  ui.arBuildupMode?.addEventListener('change', () => {
    autoRandomState.buildupMode = ui.arBuildupMode.checked;
    ui.arBuildupRate.disabled = !ui.arBuildupMode.checked;
    ui.arBuildupMax.disabled = !ui.arBuildupMode.checked;
    persistLocal();
  });
  ui.arBuildupRate?.addEventListener('input', (e) => {
    autoRandomState.buildupRate = Number(e.target.value);
    ui.arBuildupRateValue.textContent = e.target.value;
    persistLocal();
  });
  ui.arBuildupMax?.addEventListener('input', (e) => {
    autoRandomState.buildupMaxDensity = Number(e.target.value) / 100;
    ui.arBuildupMaxValue.textContent = e.target.value + '%';
    persistLocal();
  });

  // NEW: Groove & feel controls
  ui.arHumanize?.addEventListener('change', () => {
    autoRandomState.humanize = ui.arHumanize.checked;
    const slider = document.getElementById('arHumanizeAmount');
    if (slider) slider.disabled = !ui.arHumanize.checked;
    persistLocal();
  });
  // Note: arHumanizeValue is updated via the range input below in HTML
  ui.arRandomBPM?.addEventListener('change', () => {
    autoRandomState.randomBPM = ui.arRandomBPM.checked;
    ui.arBpmDriftRange.disabled = !ui.arRandomBPM.checked;
    persistLocal();
  });
  ui.arBpmDriftRange?.addEventListener('input', (e) => {
    autoRandomState.bpmDriftRange = Number(e.target.value);
    ui.arBpmDriftRangeValue.textContent = e.target.value + ' BPM';
    persistLocal();
  });
  ui.arStop.addEventListener('input', (e) => {
    autoRandomState.autoStopAfterLoops = Number(e.target.value);
    ui.arStopValue.textContent = Number(e.target.value) === 0 ? '∞' : e.target.value;
    persistLocal();
  });

  // NEW: Swing variation controls
  ui.arSwingVar?.addEventListener('change', () => {
    autoRandomState.swingVariation = ui.arSwingVar.checked;
    ui.arSwingRange.disabled = !ui.arSwingVar.checked;
    persistLocal();
  });
  ui.arSwingRange?.addEventListener('input', (e) => {
    autoRandomState.swingRange = Number(e.target.value);
    ui.arSwingRangeValue.textContent = e.target.value;
    persistLocal();
  });

  // NEW: Step variation controls
  ui.arStepVar?.addEventListener('change', () => {
    autoRandomState.stepVariation = ui.arStepVar.checked;
    ui.arStepVaryAmount.disabled = !ui.arStepVar.checked;
    persistLocal();
  });
  ui.arStepVaryAmount?.addEventListener('input', (e) => {
    autoRandomState.stepVaryAmount = Number(e.target.value);
    ui.arStepVaryAmountValue.textContent = e.target.value;
    persistLocal();
  });

  // NEW: Probability mode
  ui.arProbMode?.addEventListener('change', () => {
    autoRandomState.probMode = ui.arProbMode.value;
    persistLocal();
  });

  // NEW: Humanize amount slider (separate from checkbox)
  const arHumanizeSlider = document.getElementById('arHumanizeAmount');
  if (arHumanizeSlider) {
    arHumanizeSlider.addEventListener('input', (e) => {
      autoRandomState.humanizeAmount = Number(e.target.value);
      ui.arHumanizeValue.textContent = e.target.value + '%';
      persistLocal();
    });
  }

  // NEW: Randomize on stop
  ui.arRandomizeOnStop?.addEventListener('change', () => {
    autoRandomState.randomizeOnStop = ui.arRandomizeOnStop.checked;
    persistLocal();
  });

  // NEW: Pattern transition controls
  ui.arPatternTransition?.addEventListener('change', () => {
    autoRandomState.patternTransition = ui.arPatternTransition.checked;
    ui.arTransitionDuration.disabled = !ui.arPatternTransition.checked;
    persistLocal();
  });
  ui.arTransitionDuration?.addEventListener('input', (e) => {
    autoRandomState.transitionDuration = Number(e.target.value);
    ui.arTransitionDurationValue.textContent = e.target.value + 'ms';
    persistLocal();
  });

  // NEW: Accent chance
  ui.arAccentChance?.addEventListener('input', (e) => {
    autoRandomState.accentChance = Number(e.target.value);
    ui.arAccentChanceValue.textContent = e.target.value + '%';
    persistLocal();
  });

  // NEW: Bass pulse toggle
  ui.arBassPulse?.addEventListener('change', () => {
    autoRandomState.bassPulse = ui.arBassPulse.checked;
    persistLocal();
  });

  // NEW: Chord stab toggle
  ui.arChordStab?.addEventListener('change', () => {
    autoRandomState.chordStab = ui.arChordStab.checked;
    persistLocal();
  });

  // Update active modes display
  function updateActiveModes() {
    const modes = [];
    if (autoRandomState.breakdownMode) modes.push('Breakdown');
    if (autoRandomState.buildupMode) modes.push('Buildup');
    if (autoRandomState.humanize) modes.push('Humanize');
    if (autoRandomState.swingVariation) modes.push('Swing Var');
    if (autoRandomState.stepVariation) modes.push('Step Var');
    if (autoRandomState.randomBPM) modes.push('BPM Drift');
    if (autoRandomState.bassPulse) modes.push('Bass Pulse');
    if (autoRandomState.chordStab) modes.push('Chord Stab');
    if (autoRandomState.patternTransition) modes.push('Pattern Xfade');
    ui.arActiveModes.textContent = modes.length > 0 ? modes.join(', ') : 'None';
  }

  // Listen for changes on all toggle controls to update active modes display
  const modeToggleIds = [
    'arBreakdownMode', 'arBuildupMode', 'arHumanize', 'arSwingVar',
    'arStepVar', 'arRandomBPM', 'arBassPulse', 'arChordStab', 'arPatternTransition'
  ];
  modeToggleIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('change', updateActiveModes);
    }
  });

  // Initial active modes display
  setTimeout(updateActiveModes, 100);

  ui.exportBtn.addEventListener('click', exportJSON);
  ui.importBtn.addEventListener('click', importJSON);
  ui.saveLocalBtn.addEventListener('click', () => projectStatus(saveAllLocal() ? 'Project saved in this browser' : 'Browser storage unavailable'));
  ui.loadLocalBtn.addEventListener('click', () => loadLocal(true));

  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (key === 'z' || key === 'y') {
        e.preventDefault();
        timeTravel(key === 'y' || e.shiftKey ? 'redo' : 'undo');
      }
      return;
    }
    if (e.altKey || e.repeat) return;
    if (key === 'escape' && studioTabs.some(tab => tab.dataset.studioTab !== 'sequencer' && tab.getAttribute('aria-selected') === 'true')) {
      showStudioPanel('sequencer', true);
    }
    if (key === ' ' && !e.target.closest?.('button, a, summary')) { e.preventDefault(); startPlayback(); }
    if (key === 's') stopPlayback();
    if (key === 'r') randomizePattern();
    if (key === 'n') newSounds();
    if (key === 'h') setHoldMode(!ui.holdMode);
    if (key === 'escape' && ui.pendingHold) { clearPendingHold(); projectStatus('Long note cancelled'); }
    if (key === 'c') clearPattern();
    if (key === 'a') togglePattern('A');
    if (key === 'b') togglePattern('B');
    const slot = /^(?:Digit|Numpad)?([1-4])$/.exec(e.code || key);
    if (slot) {
      const index = Number(slot[1]) - 1;
      if (e.shiftKey) storeMemory(index);
      else recallMemory(index);
    }
  });

}

window.__urageToolDescribeCurrentAssets = describeCurrentAssets;
window.__urageToolDescribeCurrentAsset = () => describeCurrentAssets()[0] || null;


// =========================================================
// SOUNDS - a sound per lane, kits, per-hit variation (beat-sounds.js)
// =========================================================

// A lane's sound picker, in its name block.
function soundPicker(lane, pattern) {
  const current = (pattern.sounds && pattern.sounds[lane.key]) || 'classic';
  const options = BeatEngine.soundsFor(lane.key).map((s) => '<option value="' + s.id + '"' + (s.id === current ? ' selected' : '') + '>' + s.label + '</option>').join('');
  return '<select class="lane-sound" data-action="sound" aria-label="' + lane.label + ' sound">' + options + '</select>';
}

function setLaneSound(key, id) {
  const p = currentPattern();
  rememberEdit();
  p.sounds = Object.assign({}, p.sounds, { [key]: id });
  updateSoundControls();
  persistLocal();
  previewLane(key);
}

// One hit of a lane, so a new sound can be heard straight away while stopped.
async function previewLane(key) {
  try {
    ensureAudio();
    await state.audio.resume();
  } catch (error) {
    projectStatus('Audio could not start in this browser');
    return;
  }
  const p = currentPattern();
  const solo = clone(p);
  solo.party = false;
  BeatEngine.LANES.forEach((k) => { solo.lanes[k].steps = solo.lanes[k].steps.map(() => false); solo.lanes[k].mute = false; solo.lanes[k].solo = false; });
  solo.lanes[key].steps[0] = true;
  delete solo.lanes[key].lengths;
  BeatEngine.playStep(state.audio, state.masterGain, solo, 0, state.audio.currentTime + 0.02);
}

function initSoundControls() {
  ui.kitSelect = document.getElementById('kitSelect');
  ui.variation = document.getElementById('variation');
  ui.variationValue = document.getElementById('variationValue');
  if (!ui.kitSelect || !window.BeatSounds) return;
  initGenreControls();
  fillKitSelect();
  ui.kitSelect.addEventListener('change', () => {
    rememberEdit();
    BeatSounds.applyKit(currentPattern(), ui.kitSelect.value);
    updateControls(); renderLanes(); persistLocal();
  });
  ui.variation.addEventListener('input', (e) => {
    rememberEdit('variation');
    currentPattern().variation = Number(e.target.value);
    ui.variationValue.textContent = e.target.value + '%';
    persistLocal();
  });
  ui.variation.addEventListener('change', finishEdit);
  updateSoundControls();
}

function updateSoundControls() {
  if (!ui.kitSelect || !window.BeatSounds) return;
  const p = currentPattern();
  updateGenreControls();
  fillKitSelect();
  ui.kitSelect.value = BeatSounds.kitOf(p) || '';
  const amount = Math.round(Number(p.variation) || 0);
  ui.variation.value = amount;
  ui.variationValue.textContent = amount + '%';
}


// =========================================================
// GENRES - grooves, keys and sounds per genre (beat-grooves.js)
// =========================================================

// The genre the current pattern plays in: its own, its preset's, or the one picked in the Groove panel.
function currentGenre(p = currentPattern()) {
  if (!window.BeatGrooves) return null;
  return BeatGrooves.genreOf(p) || (ui.genreSelect && ui.genreSelect.value) || 'house';
}

// The kit list: the current genre's kits first, then every other kit.
function fillKitSelect() {
  if (!ui.kitSelect || !window.BeatSounds) return;
  const genre = window.BeatGrooves ? BeatGrooves.GENRES[currentGenre()] : null;
  const mine = genre ? genre.kits.filter(name => BeatSounds.KITS[name]) : [];
  const key = (genre ? genre.label : '') + '|' + mine.join(',');
  if (ui.kitSelect.dataset.genre === key) return;
  ui.kitSelect.dataset.genre = key;
  const options = (names) => names.map(name => '<option value="' + name + '">' + name + '</option>').join('');
  const others = Object.keys(BeatSounds.KITS).filter(name => !mine.includes(name));
  ui.kitSelect.innerHTML = (mine.length ? '<optgroup label="' + genre.label + ' kits">' + options(mine) + '</optgroup><optgroup label="Other kits">' + options(others) + '</optgroup>' : options(others))
    + '<option value="" disabled>Custom mix</option>';
}

// Picking a genre: its first groove as written, its first kit, its tempo and swing, and one of its keys.
function applyGenre(genreId) {
  const genre = BeatGrooves.GENRES[genreId];
  if (!genre) return;
  rememberEdit();
  const p = currentPattern();
  const variation = BeatGrooves.generate(genreId, { previous: p, groove: 0, exact: true });
  BeatGrooves.applyVariation(p, genreId, variation);
  p.bpm = bounded(Math.round((genre.bpm[0] + genre.bpm[1]) / 2), TEMPO_MIN, TEMPO_MAX);
  p.swing = bounded(genre.swing, 0, 45);
  if (window.BeatSounds) BeatSounds.dropOneShotHolds(BeatSounds.applyKit(p, genre.kits[0]));
  p.name = genre.label + ': ' + variation.grooveName;
  updateControls(); renderLanes(); persistLocal();
  projectStatus(genre.label + ': ' + variation.grooveName + ' in ' + variation.keyName + ' with the ' + genre.kits[0] + ' kit');
}

// One of the genre's grooves: exactly as written (`vary` false) or a fresh variation of it.
function applyGroove(index, vary) {
  const genreId = currentGenre();
  const genre = BeatGrooves.GENRES[genreId];
  if (!genre.grooves[index]) return;
  rememberEdit();
  const p = currentPattern();
  const variation = BeatGrooves.generate(genreId, { previous: p, groove: index, exact: !vary, keepKey: true });
  BeatGrooves.applyVariation(p, genreId, variation);
  p.name = genre.label + ': ' + variation.grooveName;
  updateControls(); renderLanes(); persistLocal();
  projectStatus((vary ? 'New variation of ' : 'Groove ') + variation.grooveName);
}

// The key a pattern plays in, by name: its own, or the one whose notes it carries (presets name theirs by notes).
function keyNameOf(p) {
  if (p.keyName) return p.keyName;
  const bass = JSON.stringify(p.bass || BeatEngine.BASS_SCALE);
  return Object.keys(BeatGrooves.KEYS).find(name => JSON.stringify(BeatGrooves.KEYS[name].bass) === bass) || null;
}

// The same beat in another key of the genre.
function newKey() {
  if (!window.BeatGrooves) return;
  const genreId = currentGenre();
  const p = currentPattern();
  const keys = BeatGrooves.GENRES[genreId].keys.filter(name => name !== keyNameOf(p));
  const keyName = keys[Math.floor(Math.random() * keys.length)];
  const key = BeatGrooves.voiceKey(keyName);
  if (!key) return;
  rememberEdit();
  p.bass = key.bass;
  p.chords = key.chords;
  p.keyName = keyName;
  updateGenreControls(); persistLocal();
  projectStatus('Now in ' + keyName + ', ' + key.voicing);
}

// New sounds on every lane from the genre's pool, at least four of them different from now.
function newSounds() {
  if (!window.BeatGrooves) return;
  const p = currentPattern();
  const genreId = currentGenre();
  rememberEdit();
  p.sounds = BeatGrooves.shuffleSounds(genreId, p.sounds || {});
  p.genre = genreId;
  // A lane that turned into a one-shot (a laser, a horn) plays its long notes as single hits.
  if (window.BeatSounds) BeatSounds.dropOneShotHolds(p);
  updateControls(); renderLanes(); persistLocal();
  const label = (key) => (BeatEngine.soundsFor(key).find(option => option.id === p.sounds[key]) || { label: 'Classic' }).label;
  projectStatus('New sounds: kick ' + label('kick') + ', snare ' + label('snare') + ', bass ' + label('bass') + ', chord ' + label('chord'));
}

function initGenreControls() {
  ui.genreSelect = document.getElementById('genreSelect');
  ui.grooveSelect = document.getElementById('grooveSelect');
  ui.keyLabel = document.getElementById('keyLabel');
  const controls = ['genreSelect', 'grooveSelect', 'varyGrooveBtn', 'newSoundsBtn2', 'newKeyBtn'].map(id => document.getElementById(id));
  if (!window.BeatGrooves) {
    // Without the genre file the panel keeps only what works.
    controls.forEach(el => el && el.closest('.groove-field').setAttribute('hidden', ''));
    const sounds = document.getElementById('newSoundsBtn');
    if (sounds) sounds.hidden = true;
    return;
  }
  ui.genreSelect.innerHTML = Object.entries(BeatGrooves.GENRES).map(([id, genre]) => '<option value="' + id + '">' + genre.label + ' · ' + genre.bpm[0] + '–' + genre.bpm[1] + ' BPM</option>').join('');
  ui.genreSelect.addEventListener('change', () => applyGenre(ui.genreSelect.value));
  ui.grooveSelect.addEventListener('change', () => { if (ui.grooveSelect.value !== '') applyGroove(Number(ui.grooveSelect.value), false); });
  document.getElementById('varyGrooveBtn').addEventListener('click', () => {
    const index = Number.isInteger(currentPattern().grooveIndex) ? currentPattern().grooveIndex : Math.floor(Math.random() * BeatGrooves.GENRES[currentGenre()].grooves.length);
    applyGroove(index, true);
  });
  document.getElementById('newSoundsBtn2').addEventListener('click', newSounds);
  document.getElementById('newKeyBtn').addEventListener('click', newKey);
}

function updateGenreControls() {
  if (!window.BeatGrooves || !ui.genreSelect) return;
  const p = currentPattern();
  const genreId = currentGenre(p);
  const genre = BeatGrooves.GENRES[genreId];
  ui.genreSelect.value = genreId;
  if (ui.grooveSelect.dataset.genre !== genreId) {
    ui.grooveSelect.dataset.genre = genreId;
    ui.grooveSelect.innerHTML = '<option value="">Custom</option>' + genre.grooves.map((groove, i) => '<option value="' + i + '">' + groove.name + '</option>').join('');
  }
  ui.grooveSelect.value = Number.isInteger(p.grooveIndex) && p.genre === genreId && genre.grooves[p.grooveIndex] ? String(p.grooveIndex) : '';
  ui.keyLabel.textContent = keyNameOf(p) || 'Key';
}
