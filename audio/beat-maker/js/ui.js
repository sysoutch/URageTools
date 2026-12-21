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
  arLoopCount: document.getElementById('arLoopCount'), arLastChanged: document.getElementById('arLastChanged'),
  arLaneSelector: document.getElementById('arLaneSelector'), laneIntensitySliders: document.getElementById('laneIntensitySliders'),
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
  updateTrackControls();
  if (typeof updateDeck === 'function') updateDeck();
}

// A preset as a fresh pattern, with the kit that fits its style (beat-sounds.js).
function presetPattern(name) {
  const pattern = clone(PRESETS[name]);
  pattern.name = name;
  // Party mode is the deck's switch for the whole project now; a preset no longer turns it off.
  delete pattern.party;
  if (window.BeatSounds) BeatSounds.applyKit(pattern, BeatSounds.PRESET_KITS[name] || 'Classic');
  if (window.BeatGrooves && BeatGrooves.PRESET_GENRES[name]) pattern.genre = BeatGrooves.PRESET_GENRES[name];
  return pattern;
}

// A starting project: the preset as A, and B a contrasting groove of its genre in the same key and kit, so the two
// make one song in Track mode.
function starterPatterns(name) {
  const A = presetPattern(name), B = clone(A);
  if (window.BeatGrooves && A.genre) {
    BeatGrooves.applyVariation(B, A.genre, BeatGrooves.generate(A.genre, { previous: A, keepKey: true }));
    if (window.BeatSounds) BeatSounds.dropOneShotHolds(B);
  }
  return { A, B };
}

function applyPreset(name) {
  rememberEdit();
  // In Track mode a preset becomes the whole song: A is the preset, B a variation of it in the same key.
  if (typeof trackMode === 'function' && trackMode()) {
    state.patterns = starterPatterns(name);
    state.activePattern = 'A';
    transport.patterns = {};
    updateControls(); renderLanes(); persistLocal();
    projectStatus(name + ' loaded as a song: A is the preset, B a variation of it');
    return;
  }
  state.patterns[state.activePattern] = presetPattern(name);
  updateControls(); renderLanes(); persistLocal();
  projectStatus(name + ' loaded into pattern ' + state.activePattern);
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
  // A song has one tempo: in Track mode A and B change together.
  const song = typeof trackMode === 'function' && trackMode();
  const p = song ? state.patterns.A : currentPattern();
  const bpm = bounded(Math.round(value), TEMPO_MIN, TEMPO_MAX);
  if (p.bpm === bpm && (!song || state.patterns.B.bpm === bpm)) return;
  rememberEdit(group);
  p.bpm = bpm;
  if (song) state.patterns.B.bpm = bpm;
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
    ui.autoRandomPanel.classList.add('is-on');
  } else {
    autoRandomState.loopCount = 0;
    ui.autoRandomBtn.classList.remove('active');
    ui.autoRandomStatus.textContent = 'Off';
    ui.autoRandomPanel.classList.remove('is-on');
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
  if (s.enabled) ui.autoRandomStatus.textContent = s.loopsUntilRandom === 1 ? 'On, every loop' : 'On, every ' + s.loopsUntilRandom + ' loops';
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
  // In Track mode the song keeps playing: A and B only pick the pattern to edit.
  if (trackMode() && state.isPlaying) {
    state.activePattern = name;
    ui.arrangedBar = undefined;
    updateControls(); renderLanes(); persistLocal();
    return;
  }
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

// The hits of a pattern as a small picture, one row per lane in its color.
function patternPicture(pattern) {
  const hits = laneMeta.flatMap((lane, row) => pattern.lanes[lane.key].steps.slice(0, pattern.steps)
    .map((on, step) => on ? '<rect class="' + lane.colorClass + '" x="' + (step * 10 + 1) + '" y="' + (row * 6 + 1) + '" width="8" height="4" rx="1"/>' : ''));
  return '<svg class="pattern-picture" viewBox="0 0 ' + pattern.steps * 10 + ' 48" preserveAspectRatio="none" aria-hidden="true">' + hits.join('') + '</svg>';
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
    card.innerHTML = patternPicture(preset) + '<strong>' + name + '</strong><small>' + style + ' · ' + preset.bpm + ' BPM</small>';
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
    document.getElementById('presetEmpty').hidden = visible > 0;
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
    btn.className = 'small lane-chip ' + lane.colorClass;
    btn.dataset.lane = lane.key;
    btn.setAttribute('aria-label', lane.label);
    
    if (autoRandomState.scope === 'all') {
      // Lock/Unlock button
      const isLocked = isLaneLocked(lane.key);
      btn.innerHTML = icon(lane.icon) + lane.label + icon(isLocked ? 'bi-lock-fill' : 'bi-unlock');
      btn.title = isLocked ? 'Unlock ' + lane.label + ' from auto-random' : 'Lock ' + lane.label + ' out of auto-random';
      if (isLocked) btn.classList.add('active');
      btn.setAttribute('aria-pressed', isLocked);
      btn.addEventListener('click', () => {
        if (isLocked) {
          autoRandomState.lockedLanes = autoRandomState.lockedLanes.filter(k => k !== lane.key);
        } else {
          autoRandomState.lockedLanes.push(lane.key);
        }
        renderAutoRandomLaneSelector(); persistLocal();
      });
    } else if (autoRandomState.scope === 'selected') {
      // Select/Deselect button
      const isSelected = autoRandomState.selectedLanes.includes(lane.key);
      btn.innerHTML = icon(lane.icon) + lane.label + icon(isSelected ? 'bi-check-lg' : 'bi-plus-lg');
      btn.title = isSelected ? 'Deselect ' + lane.label : 'Select ' + lane.label;
      if (isSelected) btn.classList.add('active');
      btn.setAttribute('aria-pressed', isSelected);
      btn.addEventListener('click', () => {
        if (isSelected) {
          autoRandomState.selectedLanes = autoRandomState.selectedLanes.filter(k => k !== lane.key);
        } else {
          autoRandomState.selectedLanes.push(lane.key);
        }
        renderAutoRandomLaneSelector(); persistLocal();
      });
    } else if (autoRandomState.scope === 'single') {
      // Single lane selector
      const isSelected = autoRandomState.singleLane === lane.key;
      btn.innerHTML = icon(lane.icon) + lane.label + icon(isSelected ? 'bi-record-circle' : 'bi-circle');
      btn.title = 'Select ' + lane.label + ' for single-lane mode';
      if (isSelected) btn.classList.add('active');
      btn.setAttribute('aria-pressed', isSelected);
      btn.addEventListener('click', () => {
        autoRandomState.singleLane = lane.key;
        renderAutoRandomLaneSelector(); persistLocal();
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
    row.className = 'density-row ' + lane.colorClass;
    
    const label = document.createElement('span');
    label.className = 'density-label';
    label.innerHTML = icon(lane.icon) + lane.label;
    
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
    resetBtn.type = 'button';
    resetBtn.className = 'small icon ghost';
    resetBtn.innerHTML = icon('bi-arrow-counterclockwise');
    resetBtn.title = 'Reset ' + lane.label + ' to the auto-random intensity';
    resetBtn.setAttribute('aria-label', resetBtn.title);
    resetBtn.disabled = override === null || override === undefined;
    resetBtn.addEventListener('click', () => {
      laneIntensityOverrides[lane.key] = null;
      slider.value = '50';
      valLabel.textContent = 'Auto';
      resetBtn.disabled = true;
      slider.focus();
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
    const name = 'Slot ' + (index + 1);
    const title = (slot && slot.pattern.name) || (slot ? 'Custom beat' : 'Empty');
    const details = slot ? name + ' · ' + slot.pattern.bpm + ' BPM · ' + slot.pattern.steps + ' steps' : name;
    wrap.innerHTML = (slot ? patternPicture(slot.pattern) : '<div class="pattern-picture"></div>') + '<strong></strong><small></small><div class="tool-row fill"><button type="button" class="small">Load</button><button type="button" class="small">Save here</button></div>';
    wrap.classList.toggle('empty', !slot);
    wrap.querySelector('strong').textContent = wrap.querySelector('strong').title = title;
    wrap.querySelector('small').textContent = details;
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
    info.innerHTML = '<div class="lane-head"><button type="button" class="lane-icon preview-btn" aria-label="Preview ' + lane.label + '" title="Preview ' + lane.label + '">' + icon(lane.icon) + '</button><strong>' + lane.label + '</strong>' + soundPicker(lane, p) + '</div><div class="lane-tools"><button type="button" class="tiny-btn" data-action="mute" aria-label="Mute ' + lane.label + '" title="Mute ' + lane.label + '">M</button><button type="button" class="tiny-btn" data-action="solo" aria-label="Solo ' + lane.label + '" title="Solo ' + lane.label + '">S</button><input type="range" min="0" max="1" step="0.01" value="' + laneState.volume + '" data-action="vol" aria-label="' + lane.label + ' volume" title="' + lane.label + ' volume" /></div>';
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
  if (trackMode()) { showTrackArrangement(fromStep); return; }
  const party = state.isPlaying && fromStep !== null && state.playMode === 'party';
  const bar = party ? transport.renderedBar : null;
  const key = party ? state.activePattern + ':' + bar + ':' + fromStep : null;
  if (key === ui.arrangedBar) return;
  ui.arrangedBar = key;
  ui.columns.forEach((column, step) => {
    const inBar = party && step >= fromStep && step < fromStep + 16;
    const plan = inBar ? BeatEngine.arrangement({ ...p, party: true }, bar, step) : null;
    column.forEach((btn, laneIndex) => {
      const lane = laneMeta[laneIndex].key;
      btn.classList.toggle('silenced', !!plan && p.lanes[lane].steps[step] && plan.silent.includes(lane));
      btn.classList.toggle('extra', !!plan && !p.lanes[lane].steps[step] && plan.extras.some((hit) => hit.lane === lane));
    });
  });
}

// Track mode: what the song leaves out and adds over the bar on screen (beat-track.js arrangement).
function showTrackArrangement(fromStep) {
  const p = currentPattern(), playing = transport.renderedTrack;
  const live = state.isPlaying && fromStep !== null && playing && playing.pattern === state.activePattern;
  const loopStart = live ? playing.startStep + playing.into - (playing.into % p.steps) : 0;
  const key = live ? 'track:' + loopStart + ':' + fromStep : null;
  if (key === ui.arrangedBar) return;
  ui.arrangedBar = key;
  ui.columns.forEach((column, step) => {
    let plan = null, inBar = 0;
    if (live && step >= fromStep && step < fromStep + 16) {
      const where = BeatTrack.at(state.track, loopStart + step);
      if (where && where.index === playing.index && where.pattern === state.activePattern) {
        plan = BeatTrack.arrangement(where, state.track.sections[where.index + 1], p);
        inBar = where.into % 16;
      }
    }
    column.forEach((btn, laneIndex) => {
      const lane = laneMeta[laneIndex].key, on = p.lanes[lane].steps[step];
      const left = !!plan && (plan.silent.includes(lane) || (plan.thin.includes(lane) && !BeatTrack.thinnedOn(lane, inBar)));
      btn.classList.toggle('silenced', !!plan && on && left);
      btn.classList.toggle('extra', !!plan && !on && plan.extras.some((hit) => hit.lane === lane));
    });
  });
}

// =========================================================
// PLAY MODE AND TRACKS - Loop, Party or Track; the next track (beat-track.js)
// =========================================================

function setPlayMode(mode) {
  if (!PLAY_MODES.includes(mode) || (mode === 'track' && !window.BeatTrack) || state.playMode === mode) return;
  rememberEdit();
  state.playMode = mode;
  ui.arrangedBar = undefined;
  // The song starts from its intro; a loop carries on where it is.
  if (state.isPlaying) { transport.trackStep = 0; transport.renderedTrack = null; }
  showArrangement(state.isPlaying ? state.currentStep - state.currentStep % 16 : null);
  syncExportLength();
  updateControls(); persistLocal();
  projectStatus({ loop: 'Loop: the pattern exactly as written', party: 'Party: fills, breakdowns, build-ups and drops every 16 bars', track: 'Track: A and B as a whole song, ' + trackLengthText() }[mode]);
}

// How long the song is, as "2:41, 80 bars".
function trackLengthText(track = state.track) {
  const bars = BeatTrack.totalBars(track);
  return minutes(BeatTrack.totalSteps(track) * BeatEngine.secondsPerStep(state.patterns.A)) + ', ' + bars + ' bars';
}

// A new random track: genre, grooves for A and B, key, kit, tempo, song shape and title. `live` when the song
// playing ran out and Non-stop rolls on: it then keeps playing without a gap.
function nextTrack({ live = false } = {}) {
  if (!window.BeatTrack || !window.BeatGrooves) return;
  const genre = state.nextGenre === 'same' ? currentGenre(state.patterns.A) : null;
  const made = BeatTrack.nextTrack({ genre, avoid: currentGenre(state.patterns.A), shape: state.track.shape });
  if (!made) return;
  rememberEdit();
  state.patterns.A = made.A;
  state.patterns.B = made.B;
  state.track = made.track;
  state.playMode = 'track';
  state.chainMode = false;
  transport.patterns = {};
  transport.renderedTrack = null;
  ui.arrangedBar = undefined;
  if (!live && state.isPlaying) transport.trackStep = 0;
  const label = BeatGrooves.GENRES[made.genre].label;
  const show = () => {
    syncExportLength();
    updateControls(); renderLanes(); persistLocal();
    projectStatus('Now playing ' + made.title + ' · ' + label + ', ' + made.keyName + ', ' + made.A.bpm + ' BPM, ' + trackLengthText());
  };
  // Mid-song the scheduler calls this ahead of time: draw it when the new track is heard.
  if (live) setTimeout(show, Math.max(0, (transport.nextTime - state.audio.currentTime) * 1000)); else show();
}

// Plays the song from `step` (the start of a section): starts playback if it is stopped.
function playTrackFrom(step) {
  if (!trackMode()) return;
  if (state.isPlaying) {
    clearSchedule();
    transport.trackStep = step;
    transport.renderedTrack = null;
    beginSchedule();
  } else {
    transport.trackStep = step;
    startPlayback();
  }
}

// Same beat, a new intro and breakdown (and the shape chosen in Song length).
function rearrangeTrack(shape = state.track.shape) {
  rememberEdit();
  // A custom song keeps its parts and gets new styles and twists; a chosen length lays the song out anew.
  state.track = shape === 'custom' ? BeatTrack.restyle(state.track) : BeatTrack.plan(shape);
  ui.arrangedBar = undefined;
  if (state.isPlaying && trackMode()) { transport.trackStep = Math.min(transport.trackStep, BeatTrack.totalSteps(state.track) - 1); }
  updateControls(); persistLocal();
  projectStatus('Song: ' + state.track.sections.map(section => BeatTrack.SECTION_NAMES[section.kind]).join(', ') + ' · ' + trackLengthText());
}

// Export picks the full track in Track mode, a loop otherwise (a loop count chosen by hand stays).
function syncExportLength() {
  const select = document.getElementById('wavLoops');
  if (!select) return;
  if (trackMode()) select.value = 'track';
  else if (select.value === 'track') select.value = '2';
}

function initTrackControls() {
  const shape = document.getElementById('trackShape');
  if (!window.BeatTrack) {
    document.querySelector('.track-panel').hidden = true;
    document.querySelectorAll('[data-mode="track"], #nextTrackBtn, option[value="track"]').forEach(node => node.remove());
    return;
  }
  // Custom shows only once the song editor changed the song.
  shape.innerHTML = Object.entries(BeatTrack.SHAPES).map(([id, s]) => '<option value="' + id + '">' + s.label + '</option>').join('') + '<option value="custom" hidden>Custom</option>';
  shape.addEventListener('change', () => rearrangeTrack(shape.value));
  const genre = document.getElementById('nextGenre');
  genre.addEventListener('change', () => { state.nextGenre = genre.value; persistLocal(); });
  const nonstop = document.getElementById('nonstopToggle');
  nonstop.addEventListener('change', () => {
    state.nonstop = nonstop.checked; persistLocal();
    projectStatus(nonstop.checked ? 'Non-stop: a new track follows when this one ends' : 'The track starts again when it ends');
  });
  document.getElementById('rearrangeBtn').addEventListener('click', () => rearrangeTrack());
  document.getElementById('nextTrackBtn2').addEventListener('click', () => nextTrack());
  syncExportLength();
  updateTrackControls();
}

function updateTrackControls() {
  if (!window.BeatTrack) return;
  const shape = document.getElementById('trackShape');
  shape.value = state.track.shape;
  // The lengths in the menu at this tempo.
  [...shape.options].forEach(option => {
    if (option.value === 'custom') { option.hidden = state.track.shape !== 'custom'; option.textContent = 'Custom · ' + trackLengthText(); return; }
    option.textContent = BeatTrack.SHAPES[option.value].label + ' · ' + trackLengthText(BeatTrack.plan(option.value));
  });
  document.getElementById('nextGenre').value = state.nextGenre;
  document.getElementById('nonstopToggle').checked = state.nonstop;
  document.getElementById('trackLength').textContent = state.track.sections.map(section => BeatTrack.SECTION_NAMES[section.kind].replace('-', '\u2011')).join(' · ');
  if (typeof renderSongEditor === 'function') renderSongEditor();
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
  ui.ioBox.select();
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
  const { enabled, loopCount, lastRandomizeTime, ...auto } = autoRandomState;
  writeLocal(AUTO_KEY, { ...auto, density: laneIntensityOverrides });
  return writeLocal(STORAGE_KEY, { patterns: state.patterns, activePattern: state.activePattern, chainMode: state.chainMode, ...songSettings() });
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
    projectStatus(manual ? 'Could not load the browser project' : 'Saved project unavailable · opened the starter beat', 'error');
  }
}

const loopsText = value => value === 1 ? 'loop' : value + ' loops';
const loopsOrOff = value => value ? loopsText(value) : 'Off';
const percentText = value => value + '%';
// Auto random controls: id, the setting it holds, how its value reads, and what a setting's number is divided by.
const AUTO_CONTROLS = [
  ['arVarietyMode', 'varietyMode'], ['arScope', 'scope'], ['arProbMode', 'probMode'], ['arRandomizeOnStop', 'randomizeOnStop'],
  ['arLoops', 'loopsUntilRandom', loopsText], ['arIntensity', 'intensity', percentText],
  ['arStop', 'autoStopAfterLoops', value => value ? (value === 1 ? '1 loop' : value + ' loops') : 'Never'],
  ['arFillEvery', 'fillEveryXLoops', loopsOrOff], ['arFillChance', 'fillChance', percentText], ['arAccentChance', 'accentChance', percentText],
  ['arBreakdownEvery', 'breakdownInterval', loopsOrOff], ['arBreakdownRate', 'breakdownRate', String], ['arBreakdownMin', 'breakdownMinDensity', percentText, 100],
  ['arBuildupEvery', 'buildupInterval', loopsOrOff], ['arBuildupRate', 'buildupRate', String], ['arBuildupMax', 'buildupMaxDensity', percentText, 100],
  ['arHumanizeAmount', 'humanizeAmount', percentText], ['arSwingRange', 'swingRange', value => '±' + value + '%'],
  ['arStepVaryAmount', 'stepVaryAmount', value => '±' + value + (value === 1 ? ' step' : ' steps')],
  ['arBpmDriftStep', 'bpmDriftStep', loopsText], ['arBpmDriftRange', 'bpmDriftRange', value => '±' + value + ' BPM'],
  ['arTransitionDuration', 'transitionDuration', value => value / 1000 + ' s']
];
// The extras: their switch, setting, name in the summary, and the sliders that only work while it is on.
const AUTO_MODES = [
  ['arBreakdownMode', 'breakdownMode', 'Breakdown', 'arBreakdownEvery', 'arBreakdownRate', 'arBreakdownMin'],
  ['arBuildupMode', 'buildupMode', 'Build-up', 'arBuildupEvery', 'arBuildupRate', 'arBuildupMax'],
  ['arHumanize', 'humanize', 'Humanize', 'arHumanizeAmount'], ['arSwingVar', 'swingVariation', 'Swing', 'arSwingRange'],
  ['arStepVar', 'stepVariation', 'Steps', 'arStepVaryAmount'], ['arRandomBPM', 'randomBPM', 'Tempo drift', 'arBpmDriftStep', 'arBpmDriftRange'],
  ['arBassPulse', 'bassPulse', 'Bass pulse'], ['arChordStab', 'chordStab', 'Chord stabs'], ['arPatternTransition', 'patternTransition', 'Crossfade', 'arTransitionDuration']
];

// Settings from the last visit; anything that is not a known value keeps its default.
function loadAutoSettings() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(AUTO_KEY)); } catch (error) { return; }
  if (!saved) return;
  for (const [key, value] of Object.entries(saved)) {
    if (Object.hasOwn(autoRandomState, key) && typeof value === typeof autoRandomState[key] && !Array.isArray(value)) autoRandomState[key] = value;
  }
  const lanes = laneMeta.map(lane => lane.key);
  for (const key of ['lockedLanes', 'selectedLanes']) if (Array.isArray(saved[key])) autoRandomState[key] = saved[key].filter(lane => lanes.includes(lane));
  if (!lanes.includes(autoRandomState.singleLane)) autoRandomState.singleLane = 'kick';
  for (const lane of lanes) if (inRange(saved.density?.[lane], 0, 1)) laneIntensityOverrides[lane] = saved.density[lane];
}

function initAutoControls() {
  loadAutoSettings();
  for (const [id, key, format, divisor = 1] of AUTO_CONTROLS) {
    const control = document.getElementById(id);
    const output = document.getElementById(id === 'arHumanizeAmount' ? 'arHumanizeValue' : id + 'Value');
    const isSwitch = control.type === 'checkbox';
    const read = () => {
      const value = isSwitch ? control.checked : format ? Number(control.value) : control.value;
      autoRandomState[key] = format ? value / divisor : value;
      if (output) output.textContent = format(value);
    };
    if (isSwitch) control.checked = autoRandomState[key];
    else control.value = format ? Math.round(autoRandomState[key] * divisor) : autoRandomState[key];
    if (control.value === '') control.selectedIndex = 0;
    read();
    control.addEventListener(format ? 'input' : 'change', () => {
      read();
      if (id === 'arScope') renderAutoRandomLaneSelector();
      updateAutoRandomUI(); persistLocal();
    });
  }
  const showModes = () => {
    for (const [id, , , ...sliders] of AUTO_MODES) sliders.forEach(slider => { document.getElementById(slider).disabled = !document.getElementById(id).checked; });
    ui.arActiveModes.textContent = AUTO_MODES.filter(([, key]) => autoRandomState[key]).map(([, , name]) => name).join(', ') || 'None';
  };
  for (const [id, key] of AUTO_MODES) {
    const control = document.getElementById(id);
    control.checked = autoRandomState[key];
    control.addEventListener('change', () => { autoRandomState[key] = control.checked; showModes(); persistLocal(); });
  }
  showModes();
  // With room for them side by side, the groups start open.
  if (window.matchMedia('(min-width: 1000px)').matches) document.querySelectorAll('.ar-group').forEach(group => { group.open = true; });
}

function attachEventHandlers() {
  initSoundControls();
  initTrackControls();
  if (typeof initSongEditor === 'function') initSongEditor();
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

  initAutoControls();

  ui.exportBtn.addEventListener('click', exportJSON);
  ui.importBtn.addEventListener('click', importJSON);
  ui.saveLocalBtn.addEventListener('click', () => projectStatus(saveAllLocal() ? 'Project saved in this browser' : 'Browser storage unavailable'));
  ui.loadLocalBtn.addEventListener('click', () => loadLocal(true));

  let mouseFocus = false;
  window.addEventListener('pointerdown', () => { mouseFocus = true; }, true);
  window.addEventListener('keydown', (e) => { if (e.key === 'Tab' || e.key.startsWith('Arrow')) mouseFocus = false; }, true);
  document.addEventListener('keydown', (e) => {
    // Sliders take arrows only, so the letters and Space keep working after one was moved.
    if (e.defaultPrevented || e.target.closest?.('input:not([type="range"]), textarea, select, [contenteditable]')) return;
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
    // Space presses a button reached by keyboard; after a mouse click it still means play.
    if (key === ' ' && (mouseFocus || !e.target.closest?.('button, a, summary'))) { e.preventDefault(); startPlayback(); }
    if (key === 's') stopPlayback();
    if (key === 't') nextTrack();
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
    projectStatus('Audio could not start in this browser', 'error');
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
