const HISTORY_LIMIT = 48;
const MAX_PROJECT_BYTES = 512 * 1024;
const TEMPO_MIN = 70;
const TEMPO_MAX = 180;
const editHistory = { undo: [], redo: [], group: '' };

function projectSnapshot() {
  return clone({ patterns: state.patterns, activePattern: state.activePattern, chainMode: state.chainMode, memory: state.memory, ...songSettings() });
}

// How the project plays: Loop, Party or Track, the song's sections, and what follows a track (beat-track.js).
const PLAY_MODES = ['loop', 'party', 'track'];
const NEXT_GENRES = ['any', 'same'];
// Without beat-track.js there is no Track mode: the song plays as Party instead.
const playModeOf = (mode) => (mode === 'track' && !window.BeatTrack ? 'party' : mode);

function songSettings() {
  return { playMode: state.playMode, track: state.track, nonstop: state.nonstop, nextGenre: state.nextGenre };
}
function normalizeSong(input) {
  const patterns = input.patterns || {};
  // Older projects had party mode per pattern: one left as a plain loop on both patterns stays a loop.
  const legacy = patterns.A && patterns.B && patterns.A.party === false && patterns.B.party === false ? 'loop' : 'track';
  return {
    playMode: playModeOf(PLAY_MODES.includes(input.playMode) ? input.playMode : legacy),
    track: window.BeatTrack ? BeatTrack.normalize(input.track) : null,
    nonstop: typeof input.nonstop === 'boolean' ? input.nonstop : true,
    nextGenre: NEXT_GENRES.includes(input.nextGenre) ? input.nextGenre : 'any'
  };
}

function projectStatus(message, tone = '') {
  const status = document.getElementById('projectStatus');
  status.textContent = status.title = message;
  status.dataset.tone = tone;
}

function updateHistoryControls() {
  document.getElementById('undoBtn').disabled = !editHistory.undo.length;
  document.getElementById('redoBtn').disabled = !editHistory.redo.length;
}

function rememberEdit(group = '') {
  if (group && editHistory.group === group) return;
  editHistory.undo.push(projectSnapshot());
  if (editHistory.undo.length > HISTORY_LIMIT) editHistory.undo.shift();
  editHistory.redo.length = 0;
  editHistory.group = group;
  updateHistoryControls();
}

function finishEdit() { editHistory.group = ''; }

function restoreProject(project, { keepPlayback = false } = {}) {
  if (keepPlayback) project.activePattern = state.activePattern;
  else stopPlayback({ randomize: false });
  Object.assign(state, project);
  updateControls();
  renderLanes();
  renderMemoryGrid();
}

function timeTravel(direction) {
  const source = editHistory[direction];
  if (!source.length) return;
  const destination = direction === 'undo' ? editHistory.redo : editHistory.undo;
  destination.push(projectSnapshot());
  restoreProject(source.pop(), { keepPlayback: state.isPlaying });
  finishEdit();
  updateHistoryControls();
  const saved = saveAllLocal();
  projectStatus(saved ? (direction === 'undo' ? 'Edit undone' : 'Edit restored') : 'Edit restored · browser storage unavailable');
}

const inRange = (value, minimum, maximum) => typeof value === 'number' && value >= minimum && value <= maximum;
const bounded = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value));

function normalizePattern(input) {
  if (!input || !Number.isInteger(input.steps) || !inRange(input.steps, 8, MAX_STEPS)
      || !inRange(input.bpm, 40, 240) || !inRange(input.swing, 0, 100) || !inRange(input.volume, 0, 100)) {
    throw new Error('Invalid pattern settings');
  }
  const pattern = { steps: input.steps, bpm: bounded(input.bpm, TEMPO_MIN, TEMPO_MAX), swing: bounded(input.swing, 0, 45), volume: input.volume, lanes: {}, sounds: {} };
  for (const { key } of laneMeta) {
    const lane = input.lanes?.[key];
    if (!lane || !Array.isArray(lane.steps) || lane.steps.length < input.steps
        || lane.steps.length > MAX_STEPS || !lane.steps.every(step => typeof step === 'boolean') || !inRange(lane.volume, 0, 1)) {
      throw new Error('Invalid ' + key + ' track');
    }
    pattern.lanes[key] = {
      steps: Array.from({ length: MAX_STEPS }, (_, step) => lane.steps[step] ?? false),
      volume: lane.volume, mute: lane.mute === true, solo: lane.solo === true
    };
    // Held notes (beat-sounds.js): whole steps, as long as the loop at most; anything else is dropped.
    if (Array.isArray(lane.lengths) && lane.lengths.length <= MAX_STEPS
        && lane.lengths.every(length => Number.isInteger(length) && length >= 0 && length <= MAX_STEPS)) {
      pattern.lanes[key].lengths = Array.from({ length: MAX_STEPS }, (_, step) => lane.lengths[step] ?? 0);
      if (window.BeatSounds) BeatSounds.fitHolds(pattern.lanes[key], key, MAX_STEPS);
    }
    const sound = input.sounds?.[key];
    if (BeatEngine.soundsFor(key).some(option => option.id === sound)) pattern.sounds[key] = sound;
  }
  if (typeof input.name === 'string') pattern.name = input.name.slice(0, 80);
  if (typeof input.party === 'boolean') pattern.party = input.party;
  if (inRange(input.variation, 0, 100)) pattern.variation = input.variation;
  // The genre, groove and key names (beat-grooves.js), so Random and the Groove panel carry on where they were.
  const grooves = window.BeatGrooves;
  if (grooves && typeof input.genre === 'string' && Object.hasOwn(grooves.GENRES, input.genre)) {
    pattern.genre = input.genre;
    if (Number.isInteger(input.grooveIndex) && grooves.GENRES[input.genre].grooves[input.grooveIndex]) pattern.grooveIndex = input.grooveIndex;
  }
  if (grooves && typeof input.keyName === 'string' && Object.hasOwn(grooves.KEYS, input.keyName)) pattern.keyName = input.keyName;
  const notes = (list) => Array.isArray(list) && list.length > 0 && list.length <= 32
    && list.every(note => typeof note === 'string' && /^[A-G][#b]?[0-8]$/.test(note));
  if (notes(input.bass)) pattern.bass = input.bass.slice();
  if (Array.isArray(input.chords) && input.chords.length > 0 && input.chords.length <= 32 && input.chords.every(notes)) {
    pattern.chords = clone(input.chords);
  }
  return pattern;
}

function normalizeMemory(memory) {
  return Array.from({ length: state.memory.length }, (_, index) => {
    const slot = Array.isArray(memory) ? memory[index] : null;
    if (!slot) return null;
    return {
      label: typeof slot.label === 'string' ? slot.label.slice(0, 80) : 'Slot ' + (index + 1),
      pattern: normalizePattern(slot.pattern)
    };
  });
}

function normalizeProject(input) {
  if (!input?.patterns?.A || !input.patterns.B) throw new Error('Projects need patterns A and B');
  return {
    patterns: { A: normalizePattern(input.patterns.A), B: normalizePattern(input.patterns.B) },
    activePattern: input.activePattern === 'B' ? 'B' : 'A',
    chainMode: input.chainMode === true,
    memory: 'memory' in input ? normalizeMemory(input.memory) : clone(state.memory),
    ...normalizeSong(input)
  };
}

function projectText() { return JSON.stringify(projectSnapshot(), null, 2); }

function applyProjectText(text) {
  if (!text.trim()) { projectStatus('Paste a project into the text box first', 'error'); return; }
  try {
    if (text.length > MAX_PROJECT_BYTES) throw new Error('Project is too large');
    const project = normalizeProject(JSON.parse(text));
    rememberEdit();
    restoreProject(project);
    projectStatus(saveAllLocal() ? 'Project opened' : 'Project opened · browser storage unavailable');
  } catch (error) {
    projectStatus('Could not open project · choose a valid Beat Maker JSON file', 'error');
  }
}

function downloadBeatFile(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function initProjectControls() {
  document.getElementById('undoBtn').addEventListener('click', () => timeTravel('undo'));
  document.getElementById('redoBtn').addEventListener('click', () => timeTravel('redo'));
  updateHistoryControls();
  document.getElementById('downloadProjectBtn').addEventListener('click', () => {
    downloadBeatFile(new Blob([projectText()], { type: 'application/json' }), 'beat-maker-project.json');
    projectStatus('Project downloaded');
  });
  const fileInput = document.getElementById('projectFile');
  const openFile = async (file) => {
    if (!file) return;
    try {
      if (file.size > MAX_PROJECT_BYTES) throw new Error('Project is too large');
      applyProjectText(await file.text());
    } catch (error) {
      projectStatus('Could not read the project file', 'error');
    }
  };
  const openButton = document.getElementById('openProjectBtn');
  openButton.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    openFile(file);
  });
  // A dropped file opens wherever it lands, instead of the browser leaving the tool for it.
  for (const type of ['dragover', 'dragleave', 'drop']) {
    window.addEventListener(type, event => {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      openButton.classList.toggle('dragging', type === 'dragover');
      if (type === 'drop') openFile(event.dataTransfer.files[0]);
    });
  }
  const wavButton = document.getElementById('wavBtn');
  const wavLoops = document.getElementById('wavLoops');
  wavButton.addEventListener('click', async () => {
    const whole = wavLoops.value === 'track' && window.BeatTrack;
    const loops = whole ? 'track' : Number(wavLoops.value);
    const project = projectSnapshot();
    // The file is named after the beat: "pixel-horizon.wav" for a track, "pixel-horizon-loop.wav" for loops.
    const slug = (state.patterns.A.name || 'beat-maker').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'beat-maker';
    wavButton.disabled = true;
    wavButton.setAttribute('aria-busy', 'true');
    projectStatus(whole ? 'Rendering the full track (' + minutes(trackSeconds(project)) + ')…' : 'Rendering WAV…');
    try {
      downloadBeatFile(await renderBeatWav(project, loops), slug + (whole ? '' : '-loop') + '.wav');
      projectStatus(whole ? 'Full track downloaded' : 'WAV downloaded', 'success');
    } catch (error) {
      projectStatus('Could not render WAV · ' + error.message, 'error');
    } finally {
      wavButton.disabled = false;
      wavButton.removeAttribute('aria-busy');
    }
  });
}
