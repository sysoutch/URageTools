const SCHEDULE_INTERVAL = 25;
const SCHEDULE_AHEAD = 0.09;
const START_DELAY = 0.025;

const transport = {
  version: 0, timer: null, pending: new Set(), bus: null, track: null,
  position: null, nextTime: 0, patterns: {}, renderedBar: 0,
  // Track mode: the step of the song that plays next, and the arrangement of the step on screen (beat-track.js).
  trackStep: 0, renderedTrack: null
};

const trackMode = () => state.playMode === 'track' && !!window.BeatTrack;

function schedulePattern(name) {
  const source = state.patterns[name];
  if (transport.patterns[name]?.source !== source) transport.patterns[name] = { source, pattern: {} };
  const pattern = Object.assign(transport.patterns[name].pattern, source);
  // Party mode is one switch for the whole project (the deck), whatever an older pattern says.
  pattern.party = state.playMode === 'party';
  return pattern;
}

function patternOutput(name, at, pattern) {
  if (!autoRandomState.patternTransition) return transport.bus;
  if (transport.track?.name === name) return transport.track.node;
  const node = state.audio.createGain();
  node.connect(transport.bus);
  const previous = transport.track?.node;
  if (previous) {
    const fade = Math.min(autoRandomState.transitionDuration / 1000, pattern.steps * BeatEngine.secondsPerStep(pattern));
    previous.gain.setTargetAtTime(0, at, fade / 5);
    setTimeout(() => previous.disconnect(), (at - state.audio.currentTime + fade) * 1000);
    node.gain.setValueAtTime(0, at);
    node.gain.linearRampToValueAtTime(1, at + fade);
  }
  transport.track = { name, node };
  return node;
}

function drawScheduledStep({ name, step, bar, changed, track }) {
  if (step >= state.patterns[name].steps) return;
  if (track) {
    // Track mode: each part of the song (and a phrase that switches pattern) brings its pattern onto the grid, so the playhead always moves. A and B can
    // still be flipped by hand in between; the playhead shows when the song plays the pattern on the grid.
    const previous = transport.renderedTrack;
    const newPart = !previous || previous.index !== track.index || previous.pattern !== track.pattern;
    // A jump (a click on the timeline) redraws what the bar leaves out and adds at once, not at the next bar line.
    const jumped = !previous || previous.startStep + previous.into + 1 !== track.startStep + track.into;
    transport.renderedBar = bar;
    transport.renderedTrack = track;
    state.currentStep = step;
    if (newPart && state.activePattern !== name) {
      state.activePattern = name;
      ui.arrangedBar = undefined;
      updateControls(); renderLanes(step);
      ui.stepLabel.textContent = String(step + 1);
      deckStep(step);
      return;
    }
    const here = state.activePattern === name;
    if (changed && here) { updateControls(); renderLanes(step); }
    else if (here) { markPlayhead(step); if (jumped || step % 16 === 0 || track.into % 16 === 0) showArrangement(step - step % 16); }
    else if (ui.playhead !== -1) { markPlayhead(-1); showArrangement(null); }
    ui.stepLabel.textContent = String(step + 1);
    deckStep(step);
    return;
  }
  const switched = state.activePattern !== name;
  state.activePattern = name;
  state.currentStep = step;
  transport.renderedBar = bar;
  ui.stepLabel.textContent = String(step + 1);
  if (switched || changed) {
    updateControls();
    renderLanes(step);
  } else {
    markPlayhead(step);
    if (step % 16 === 0) showArrangement(step);
  }
  deckStep(step);
}

function scheduler() {
  const now = state.audio.currentTime;
  // A suspended tab can miss its scheduling window. Continue on a fresh clock instead of playing past notes together.
  if (transport.nextTime < now) transport.nextTime = now + START_DELAY;
  while (transport.nextTime < now + SCHEDULE_AHEAD) {
    if (trackMode()) { scheduleTrackStep(); continue; }
    let { name, step, wrapped } = transport.position;
    if (step >= state.patterns[name].steps) { step = 0; wrapped = true; }
    if (wrapped && state.chainMode) name = name === 'A' ? 'B' : 'A';
    const changed = wrapped && checkLoopCompletion(state.patterns[name]);
    const pattern = schedulePattern(name);
    const at = transport.nextTime + BeatEngine.swingDelay(pattern, step);
    BeatEngine.playStep(state.audio, patternOutput(name, at, pattern), pattern, step, at);
    const event = { name, step, at, bar: BeatEngine.barAt(pattern, step), changed };
    transport.pending.add(event);
    event.timer = setTimeout(() => {
      transport.pending.delete(event);
      drawScheduledStep(event);
    }, Math.max(0, (at - state.audio.currentTime) * 1000));
    transport.nextTime += BeatEngine.secondsPerStep(pattern);
    transport.position = step + 1 >= pattern.steps ? { name, step: 0, wrapped: true } : { name, step: step + 1, wrapped: false };
  }
  transport.timer = setTimeout(scheduler, SCHEDULE_INTERVAL);
}

// One step of the song (beat-track.js): the section's pattern at its own step, at pattern A's tempo for the whole
// track. At the end the song starts again, or a new one follows when Non-stop is on.
function scheduleTrackStep() {
  if (transport.trackStep >= BeatTrack.totalSteps(state.track)) {
    transport.trackStep = 0;
    if (state.nonstop) nextTrack({ live: true });
  }
  const trackStep = transport.trackStep;
  const where = BeatTrack.at(state.track, trackStep);
  const name = where.pattern;
  const pattern = schedulePattern(name), tempo = schedulePattern('A');
  const step = where.into % pattern.steps;
  // Auto random counts the loops of the pattern playing, as it does in a loop.
  const changed = step === 0 && where.into > 0 && checkLoopCompletion(state.patterns[name]);
  const timed = pattern.bpm === tempo.bpm ? pattern : { ...pattern, bpm: tempo.bpm };
  const at = transport.nextTime + BeatEngine.swingDelay(timed, step);
  BeatTrack.playStep(state.audio, transport.bus, state.track, trackStep, timed, step, at);
  const event = { name, step, at, bar: where.bar, changed, trackStep, track: where };
  transport.pending.add(event);
  event.timer = setTimeout(() => {
    transport.pending.delete(event);
    drawScheduledStep(event);
  }, Math.max(0, (at - state.audio.currentTime) * 1000));
  transport.nextTime += BeatEngine.secondsPerStep(tempo);
  transport.trackStep = trackStep + 1;
}

function setPlayState(on) {
  state.isPlaying = on;
  ui.playBtn.innerHTML = on ? icon('bi-pause-fill') + '<span>Pause</span>' : icon('bi-play-fill') + '<span>Play</span>';
  ui.led.classList.toggle('on', on);
  if (!on) {
    showArrangement(null);
    markPlayhead(-1);
  }
  updateDeck();
}

function clearSchedule() {
  clearTimeout(transport.timer);
  transport.pending.forEach(event => clearTimeout(event.timer));
  transport.pending.clear();
  if (transport.bus) {
    const bus = transport.bus;
    bus.gain.setTargetAtTime(0, state.audio.currentTime, 0.003);
    setTimeout(() => bus.disconnect(), 25);
  }
  transport.bus = null;
  transport.track = null;
}

function beginSchedule() {
  transport.position ??= { name: state.activePattern, step: 0, wrapped: false };
  transport.bus = state.audio.createGain();
  transport.bus.connect(state.masterGain);
  transport.nextTime = state.audio.currentTime + START_DELAY;
  setPlayState(true);
  scheduler();
}

async function startPlayback() {
  const version = ++transport.version;
  if (state.isPlaying) {
    const next = [...transport.pending].find(event => event.at > state.audio.currentTime);
    if (next) transport.position = { name: next.name, step: next.step, wrapped: false };
    if (next && next.trackStep != null) transport.trackStep = next.trackStep;
    clearSchedule();
    setPlayState(false);
    return;
  }
  try {
    ensureAudio();
    await state.audio.resume();
    if (version === transport.version) beginSchedule();
  } catch (error) {
    projectStatus('Audio could not start in this browser', 'error');
  }
}

function stopPlayback({ randomize = true } = {}) {
  const wasRunning = state.isPlaying || transport.position !== null;
  ++transport.version;
  clearSchedule();
  transport.position = null;
  transport.patterns = {};
  transport.renderedBar = 0;
  transport.trackStep = 0;
  transport.renderedTrack = null;
  state.currentStep = 0;
  setPlayState(false);
  ui.stepLabel.textContent = '1';
  autoRandomState.loopCount = 0;
  if (wasRunning && randomize && autoRandomState.enabled && autoRandomState.randomizeOnStop) {
    rememberEdit();
    autoRandomize(currentPattern());
    updateControls(); renderLanes(); persistLocal();
  }
  updateAutoRandomUI();
}
