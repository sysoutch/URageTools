// =========================================================
// DECK - what's on, play, and party mode's phrase, at the top of the main area
// =========================================================
// It stays usable when the dashboard takes the sidebar away (the transport lives there too). The strip under the play
// mode shows party mode's 16 bars (beat-engine.js section): where the breakdown, the build-up and the drop fall, and
// the bar playing now; in Track mode it is the whole song (beat-track.js), each section as wide as it is long.

// Each preset's style, for its chip in the bank.
const PRESET_STYLE = {
  'Neon Bounce': 'Synth pop', 'Lo-Fi Night': 'Lo-fi', 'House Starter': 'House', 'Trap Minimal': 'Trap', 'Synth Drive': 'Synthwave',
  'Party Yacht': 'Deck house', 'Disco Fever': 'Disco', 'Big Room': 'EDM', 'Drum & Bass': 'DnB', 'Reggaeton': 'Latin',
  'UK Garage': 'Garage', 'Techno Rave': 'Techno', 'Afro House': 'Afro', 'Moombahton': 'Latin', 'Electro Swing': 'Swing', 'Hardstyle': 'Hard',
};
// What each bar of the phrase is, for the strip (the same layout as beat-engine.js sectionOf).
const PHRASE_BARS = Array.from({ length: 16 }, (_, i) => (i === 8 || i === 9 ? 'breakdown' : i === 14 || i === 15 ? 'build-up' : i === 0 ? 'drop' : 'groove'));
const SECTION_NAMES = { groove: 'Groove', lift: 'Lift', breakdown: 'Breakdown', 'build-up': 'Build-up', drop: 'Drop', loop: 'Plain loop' };

const deck = {
  play: document.getElementById('deckPlay'), preset: document.getElementById('deckPreset'), a: document.getElementById('deckA'), b: document.getElementById('deckB'),
  bpm: document.getElementById('deckBpm'), bpmDown: document.getElementById('bpmDown'), bpmUp: document.getElementById('bpmUp'),
  section: document.getElementById('deckSection'), bar: document.getElementById('deckBar'), phrase: document.getElementById('phrase'),
  pulse: document.getElementById('beatPulse'), modes: [...document.querySelectorAll('.deck-mode [data-mode]')],
  where: document.getElementById('deckWhere'), next: document.getElementById('nextTrackBtn'), ruler: document.getElementById('stepRuler'),
  cells: [], lastBar: -1, lastSection: '', strip: '',
};

const minutes = (seconds) => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');

// The strip: party mode's 16 bars, or the song's sections. Drawn again only when what it shows changes.
function drawStrip() {
  const song = trackMode();
  const key = song ? 'track:' + JSON.stringify(state.track.sections) : 'phrase';
  if (key === deck.strip) return;
  deck.strip = key;
  deck.lastBar = -1;
  deck.phrase.innerHTML = '';
  deck.phrase.classList.toggle('song', song);
  if (song) {
    deck.phrase.style.gridTemplateColumns = state.track.sections.map(s => s.bars + 'fr').join(' ');
    deck.phrase.setAttribute('aria-label', 'The song: ' + state.track.sections.map(s => BeatTrack.SECTION_NAMES[s.kind]).join(', '));
    deck.cells = state.track.sections.map((section, i) => {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'song-part ' + section.kind;
      cell.dataset.section = i;
      cell.title = BeatTrack.SECTION_NAMES[section.kind] + ', ' + section.bars + ' bars on pattern ' + section.pattern + ' · click to play from here';
      cell.innerHTML = '<span class="song-fill"></span><span class="song-name">' + BeatTrack.SHORT_NAMES[section.kind] + '</span>';
      deck.phrase.appendChild(cell);
      return cell;
    });
  } else {
    deck.phrase.style.gridTemplateColumns = '';
    deck.phrase.setAttribute('aria-label', 'Party mode phrase: 16 bars');
    deck.cells = PHRASE_BARS.map((kind, i) => {
      const cell = document.createElement('span');
      cell.className = 'phrase-bar ' + kind;
      cell.title = 'Bar ' + (i + 1) + ': ' + SECTION_NAMES[kind];
      deck.phrase.appendChild(cell);
      return cell;
    });
  }
}

function initDeck() {
  if (!deck.play) return;
  drawStrip();
  deck.modes.forEach(button => button.addEventListener('click', () => setPlayMode(button.dataset.mode)));
  deck.next.addEventListener('click', () => nextTrack());
  // A section of the song: play from its start.
  deck.phrase.addEventListener('click', (event) => {
    const part = event.target.closest('.song-part');
    if (part && trackMode()) playTrackFrom(BeatTrack.starts(state.track)[Number(part.dataset.section)]);
  });
  deck.play.addEventListener('click', startPlayback);
  deck.a.addEventListener('click', () => togglePattern('A'));
  deck.b.addEventListener('click', () => togglePattern('B'));
  const nudge = (by) => {
    setTempo(currentPattern().bpm + by);
  };
  deck.bpmDown.addEventListener('click', () => nudge(-1));
  deck.bpmUp.addEventListener('click', () => nudge(1));
  document.getElementById('tapTempoBtn').addEventListener('click', tapTempo);
  updateDeck();
}

// The deck as the pattern and the playing stand now.
function updateDeck() {
  if (!deck.play) return;
  const p = currentPattern(), playing = state.isPlaying;
  if (deck.play.getAttribute('aria-label') !== (playing ? 'Pause' : 'Play')) {
    deck.play.innerHTML = icon(playing ? 'bi-pause-fill' : 'bi-play-fill');
    deck.play.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  }
  deck.play.classList.toggle('playing', playing);
  deck.preset.textContent = p.name || 'Custom beat';
  deck.preset.title = deck.preset.textContent;
  deck.a.setAttribute('aria-pressed', state.activePattern === 'A');
  deck.b.setAttribute('aria-pressed', state.activePattern === 'B');
  const song = trackMode();
  // The song plays at pattern A's tempo.
  deck.bpm.textContent = song ? state.patterns.A.bpm : p.bpm;
  deck.modes.forEach(button => button.setAttribute('aria-pressed', button.dataset.mode === state.playMode));
  drawStrip();
  // Loop mode greys the phrase out: the pattern plays as written.
  deck.phrase.classList.toggle('off', state.playMode === 'loop');
  if (song) { updateSongStrip(playing); return; }
  deck.lastLabel = null;
  const party = state.playMode === 'party';
  const bar = playing && party ? transport.renderedBar % 16 : -1;
  const kind = playing && party ? BeatEngine.arrangement({ ...p, party: true }, transport.renderedBar, state.currentStep).section : party ? 'groove' : 'loop';
  if (bar !== deck.lastBar) {
    deck.cells.forEach((cell, i) => cell.classList.toggle('now', i === bar));
    deck.lastBar = bar;
  }
  if (deck.where.dataset.mode !== 'bars') { deck.where.dataset.mode = 'bars'; deck.where.innerHTML = 'Bar <b id="deckBar">1</b> of 16'; deck.bar = document.getElementById('deckBar'); }
  deck.bar.textContent = bar >= 0 ? bar + 1 : 1;
  showSection(kind);
}

// The section's name over the strip, in its colour.
function showSection(kind) {
  if (kind !== deck.lastSection) {
    deck.section.textContent = SECTION_NAMES[kind] || kind;
    deck.section.className = 'deck-section ' + kind;
    deck.lastSection = kind;
  }
}

// Track mode: the section playing lit and filled as far as it has played, the time into the song and its length.
function updateSongStrip(playing) {
  const tempo = state.patterns.A;
  const total = BeatTrack.totalSteps(state.track), stepTime = BeatEngine.secondsPerStep(tempo);
  const where = playing && transport.renderedTrack ? transport.renderedTrack : null;
  const index = where ? where.index : -1;
  if (index !== deck.lastBar) {
    deck.cells.forEach((cell, i) => { cell.classList.toggle('now', i === index); cell.classList.toggle('played', index >= 0 && i < index); });
    deck.lastBar = index;
    if (typeof markSongRow === 'function') markSongRow(index);
  }
  if (where && deck.cells[index]) {
    const fill = deck.cells[index].firstChild;
    const at = ((where.into + 1) / (where.section.bars * BeatTrack.BAR)).toFixed(3);
    fill.style.transform = 'scaleX(' + at + ')';
    fill.parentElement.style.setProperty('--at', at);
  }
  deck.where.dataset.mode = 'time';
  const now = where ? (where.startStep + where.into) * stepTime : 0;
  deck.where.innerHTML = '<b>' + minutes(now) + '</b> / ' + minutes(total * stepTime);
  const name = where ? where.section.kind : 'intro';
  // Grooves and drops show what the phrase does differently: "Drop · Busy hats".
  const twist = where ? BeatTrack.PHRASE_NAMES[where.variant] || '' : '';
  const label = BeatTrack.SECTION_NAMES[name] + (twist ? ' · ' + twist : '');
  if (label !== deck.lastLabel) { deck.section.textContent = label; deck.section.title = label; deck.lastLabel = label; }
  if (name !== deck.lastSection) {
    deck.section.className = 'deck-section song ' + name;
    deck.lastSection = name;
  }
}

// A flash on every beat, and the deck moved on (sequencer.js, as each step sounds).
function deckStep(step) {
  if (!deck.play) return;
  if (step % 4 === 0) {
    deck.pulse.classList.remove('beat', 'downbeat');
    void deck.pulse.offsetWidth;
    deck.pulse.classList.add(step % 16 === 0 ? 'downbeat' : 'beat');
  }
  updateDeck();
}

// The step numbers over the grid, in beats of four.
function renderRuler() {
  if (!deck.ruler) return;
  const p = currentPattern();
  if (deck.ruler.dataset.steps === String(p.steps)) return;
  deck.ruler.dataset.steps = String(p.steps);
  deck.ruler.style.gridTemplateColumns = stepColumns(p.steps);
  deck.ruler.classList.toggle('long', p.steps > 16);
  deck.ruler.innerHTML = '<span class="ruler-pad"></span>' + Array.from({ length: p.steps }, (_, i) => '<span class="' + (i % 4 === 0 ? 'beat' : '') + (i % 16 === 0 ? ' bar' : '') + '">' + (i % 4 === 0 ? i / 4 + 1 : '·') + '</span>').join('');
}
