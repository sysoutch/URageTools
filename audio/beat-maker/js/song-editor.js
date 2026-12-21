// =========================================================
// SONG EDITOR - the Song tab: the parts of the track, in order (beat-track.js)
// =========================================================
// Every part is a row: when it starts, its kind, length, pattern, style and, for grooves and drops, a twist for
// each four bars. Parts move by dragging their handle or with the arrows, and can be added, copied and removed.
// A change makes the song "Custom" (Song length in Groove says so) and goes into undo and autosave like any edit.

const songUi = { list: null, key: null, drag: null };
const SONG_BARS = [1, 2, 4, 6, 8, 12, 16, 20, 24, 32];
const SONG_MAX_PARTS = 24;
const songName = (kind) => BeatTrack.SECTION_NAMES[kind];

// One edit of the song: remembered for undo, the song marked as custom, everything drawn again.
function editSong(change, message) {
  rememberEdit();
  change(state.track.sections);
  state.track.shape = 'custom';
  songChanged(message);
}

function songChanged(message) {
  ui.arrangedBar = undefined;
  updateControls();
  persistLocal();
  if (message) projectStatus(message);
}

const optionList = (items, selected) => items.map(([value, label]) => '<option value="' + value + '"' + (String(value) === String(selected) ? ' selected' : '') + '>' + label + '</option>').join('');

// The row of part `index`.
function songRow(section, index, count, starts, stepTime) {
  const li = document.createElement('li');
  li.className = 'song-row ' + section.kind;
  li.dataset.index = index;
  const name = songName(section.kind);
  const kinds = BeatTrack.KINDS.map(kind => [kind, songName(kind)]);
  const bars = SONG_BARS.includes(section.bars) ? SONG_BARS : [...SONG_BARS, section.bars].sort((a, b) => a - b);
  const styles = BeatTrack.STYLES[section.kind];
  const style = styles
    ? '<select data-control="style" aria-label="' + name + ' style" title="How this ' + name.toLowerCase() + ' goes">' + optionList(styles.map(id => [id, BeatTrack.STYLE_NAMES[id]]), section.style || styles[0]) + '</select>'
    : '<span class="song-no-style">Plays the pattern</span>';
  let twists = '';
  const pool = BeatTrack.PHRASES[section.kind];
  if (pool) {
    const auto = BeatTrack.phrases(state.track, index);
    twists = auto.map((phrase, p) => {
      const chosen = (section.twists && section.twists[p]) || '';
      // What Auto plays here is the track's own pick (with nothing chosen for this phrase).
      const autoName = chosen ? 'Auto' : 'Auto · ' + (BeatTrack.PHRASE_NAMES[phrase.variant] || 'Straight');
      const options = [['', autoName], ['plain', 'Straight'], ...pool.map(id => [id, BeatTrack.PHRASE_NAMES[id]])];
      const from = p * BeatTrack.PHRASE + 1, to = Math.min(section.bars, (p + 1) * BeatTrack.PHRASE);
      const span = from === to ? 'Bar ' + from : 'Bars ' + from + '–' + to;
      const short = from === to ? String(from) : from + '–' + to;
      return '<label class="song-twist' + (chosen ? ' chosen' : '') + '" title="' + span + '"><span aria-hidden="true">' + short + '</span><select data-control="twist-' + p + '" aria-label="' + name + ', ' + span.toLowerCase() + ': twist">' + optionList(options, chosen) + '</select></label>';
    }).join('');
  }
  const icon = (name) => '<i class="bi ' + name + '" aria-hidden="true"></i>';
  li.innerHTML =
    '<button class="song-grip icon small" type="button" data-control="grip" title="Drag to move this part" aria-label="Move ' + name + ' (use the arrows)" tabindex="-1">' + icon('bi-grip-vertical') + '</button>' +
    '<span class="song-when" title="Starts at">' + minutes(starts[index] * stepTime) + '</span>' +
    '<select class="song-kind" data-control="kind" aria-label="Part ' + (index + 1) + ' kind">' + optionList(kinds, section.kind) + '</select>' +
    '<select class="song-bars" data-control="bars" aria-label="' + name + ' length">' + optionList(bars.map(n => [n, n + (n === 1 ? ' bar' : ' bars')]), section.bars) + '</select>' +
    '<div class="tool-segments song-pattern" role="group" aria-label="' + name + ' pattern">' +
      ['A', 'B'].map(p => '<button type="button" data-control="pattern" data-pattern="' + p + '" aria-pressed="' + (section.pattern === p) + '" title="Play pattern ' + p + ' here">' + p + '</button>').join('') +
    '</div>' +
    style +
    '<div class="song-twists">' + twists + '</div>' +
    '<div class="song-tools">' +
      '<button class="icon small" type="button" data-control="play" title="Play from here" aria-label="Play from ' + name + '">' + icon('bi-play-fill') + '</button>' +
      '<button class="icon small" type="button" data-control="up" title="Move earlier" aria-label="Move ' + name + ' earlier"' + (index === 0 ? ' disabled' : '') + '>' + icon('bi-arrow-up') + '</button>' +
      '<button class="icon small" type="button" data-control="down" title="Move later" aria-label="Move ' + name + ' later"' + (index === count - 1 ? ' disabled' : '') + '>' + icon('bi-arrow-down') + '</button>' +
      '<button class="icon small" type="button" data-control="copy" title="Copy this part after itself" aria-label="Copy ' + name + '"' + (count >= SONG_MAX_PARTS ? ' disabled' : '') + '>' + icon('bi-copy') + '</button>' +
      '<button class="icon small danger" type="button" data-control="remove" title="Remove this part" aria-label="Remove ' + name + '"' + (count <= 1 ? ' disabled' : '') + '>' + icon('bi-trash3') + '</button>' +
    '</div>';
  return li;
}

// Draws the list when the song (or its tempo) changed, keeping the focused control focused.
function renderSongEditor() {
  if (!songUi.list || !window.BeatTrack) return;
  const track = state.track, stepTime = BeatEngine.secondsPerStep(state.patterns.A);
  document.getElementById('songOff').hidden = trackMode();
  const bars = BeatTrack.totalBars(track);
  document.getElementById('songSummary').textContent = track.sections.length + ' parts · ' + bars + ' bars · ' + minutes(bars * BeatTrack.BAR * stepTime) + (track.shape === 'custom' ? ' · custom' : '');
  document.getElementById('songAddBtn').disabled = track.sections.length >= SONG_MAX_PARTS;
  const key = JSON.stringify(track) + ':' + state.patterns.A.bpm;
  if (key === songUi.key) return;
  songUi.key = key;
  const active = document.activeElement;
  const focus = active && songUi.list.contains(active) ? { index: active.closest('li').dataset.index, control: active.dataset.control, pattern: active.dataset.pattern } : null;
  const starts = BeatTrack.starts(track);
  songUi.list.replaceChildren(...track.sections.map((section, i) => songRow(section, i, track.sections.length, starts, stepTime)));
  markSongRow(transport.renderedTrack && state.isPlaying ? transport.renderedTrack.index : -1, true);
  if (focus) {
    const row = songUi.list.querySelector('li[data-index="' + Math.min(Number(focus.index), track.sections.length - 1) + '"]');
    const selector = '[data-control="' + focus.control + '"]' + (focus.pattern ? '[data-pattern="' + focus.pattern + '"]' : '');
    const target = row && (row.querySelector(selector + ':not(:disabled)') || row.querySelector('select'));
    if (target) target.focus();
  }
}

// The part playing, lit in the list (deck.js calls this as the song moves on).
function markSongRow(index, force = false) {
  if (!songUi.list || (!force && index === songUi.playing)) return;
  songUi.playing = index;
  songUi.list.querySelectorAll('.song-row').forEach((row, i) => row.classList.toggle('now', i === index));
}

function moveSongPart(from, to) {
  if (from === to || to < 0 || to >= state.track.sections.length) return;
  editSong(sections => sections.splice(to, 0, ...sections.splice(from, 1)), songName(state.track.sections[from].kind) + ' moved');
}

function onSongChange(event) {
  const control = event.target.dataset.control;
  const row = event.target.closest('li');
  if (!control || !row) return;
  const index = Number(row.dataset.index), value = event.target.value;
  editSong(sections => {
    const section = sections[index];
    if (control === 'kind') {
      // A new kind brings a style of its own; its twists don't carry over.
      const fresh = BeatTrack.newSection(value);
      section.kind = value;
      if (fresh.style) section.style = fresh.style; else delete section.style;
      delete section.twists;
    } else if (control === 'bars') {
      section.bars = Number(value);
      if (section.twists) section.twists = section.twists.slice(0, Math.ceil(section.bars / BeatTrack.PHRASE));
    } else if (control === 'style') {
      section.style = value;
    } else if (control.startsWith('twist-')) {
      const p = Number(control.slice(6)), count = Math.ceil(section.bars / BeatTrack.PHRASE);
      const twists = Array.from({ length: count }, (_, i) => (section.twists && section.twists[i]) || '');
      twists[p] = value;
      if (twists.some(Boolean)) section.twists = twists; else delete section.twists;
    }
    if (section.twists && !section.twists.some(Boolean)) delete section.twists;
  }, songName(state.track.sections[index].kind) + ' changed');
}

function onSongClick(event) {
  const button = event.target.closest('button[data-control]');
  const row = button && button.closest('li');
  if (!row || button.disabled) return;
  const index = Number(row.dataset.index), sections = state.track.sections, name = songName(sections[index].kind);
  switch (button.dataset.control) {
    case 'pattern':
      if (sections[index].pattern !== button.dataset.pattern) editSong(s => { s[index].pattern = button.dataset.pattern; }, name + ' plays pattern ' + button.dataset.pattern);
      break;
    case 'play':
      if (!trackMode()) setPlayMode('track');
      playTrackFrom(BeatTrack.starts(state.track)[index]);
      break;
    case 'up': moveSongPart(index, index - 1); break;
    case 'down': moveSongPart(index, index + 1); break;
    case 'copy':
      editSong(s => s.splice(index + 1, 0, JSON.parse(JSON.stringify(s[index]))), name + ' copied');
      break;
    case 'remove':
      editSong(s => s.splice(index, 1), name + ' removed');
      break;
    default:
  }
}

// Dragging a part by its handle. The row only becomes draggable while its handle is held, so the menus in it work.
function initSongDrag() {
  const list = songUi.list;
  const clearMarks = () => list.querySelectorAll('.drop-before, .drop-after, .dragging').forEach(el => el.classList.remove('drop-before', 'drop-after', 'dragging'));
  list.addEventListener('pointerdown', (event) => {
    const grip = event.target.closest('.song-grip');
    if (grip) grip.closest('li').draggable = true;
  });
  list.addEventListener('pointerup', () => list.querySelectorAll('li[draggable="true"]').forEach(li => { li.draggable = false; }));
  list.addEventListener('dragstart', (event) => {
    const row = event.target.closest('li');
    if (!row || !row.draggable) return event.preventDefault();
    songUi.drag = Number(row.dataset.index);
    row.classList.add('dragging');
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', row.dataset.index);
  });
  const target = (event) => {
    const row = event.target.closest('li.song-row');
    if (!row) return null;
    const box = row.getBoundingClientRect();
    return { row, after: event.clientY > box.top + box.height / 2 };
  };
  list.addEventListener('dragover', (event) => {
    if (songUi.drag === null) return;
    event.preventDefault();
    const hit = target(event);
    list.querySelectorAll('.drop-before, .drop-after').forEach(el => el.classList.remove('drop-before', 'drop-after'));
    if (hit) hit.row.classList.add(hit.after ? 'drop-after' : 'drop-before');
  });
  list.addEventListener('drop', (event) => {
    event.preventDefault();
    const hit = target(event), from = songUi.drag;
    clearMarks();
    songUi.drag = null;
    if (!hit || from === null) return;
    let to = Number(hit.row.dataset.index) + (hit.after ? 1 : 0);
    if (to > from) to--;
    moveSongPart(from, to);
  });
  list.addEventListener('dragend', () => {
    clearMarks();
    songUi.drag = null;
    list.querySelectorAll('li[draggable="true"]').forEach(li => { li.draggable = false; });
  });
}

function initSongEditor() {
  songUi.list = document.getElementById('songParts');
  if (!songUi.list) return;
  if (!window.BeatTrack) {
    document.getElementById('studioTab-song').remove();
    document.getElementById('studioPanel-song').remove();
    songUi.list = null;
    return;
  }
  const add = document.getElementById('songAddKind');
  add.innerHTML = optionList(BeatTrack.KINDS.map(kind => [kind, songName(kind)]), 'groove');
  document.getElementById('songAddBtn').addEventListener('click', () => {
    const kind = add.value;
    editSong(sections => {
      // A new part goes before the outro, unless it is an outro itself.
      const end = sections.length && sections[sections.length - 1].kind === 'outro' && kind !== 'outro' ? sections.length - 1 : sections.length;
      sections.splice(end, 0, BeatTrack.newSection(kind));
    }, songName(kind) + ' added');
  });
  document.getElementById('songRerollBtn').addEventListener('click', () => {
    rememberEdit();
    state.track = BeatTrack.restyle(state.track);
    songChanged('New styles and twists for every part');
  });
  document.getElementById('songTrackModeBtn').addEventListener('click', () => setPlayMode('track'));
  songUi.list.addEventListener('change', onSongChange);
  songUi.list.addEventListener('click', onSongClick);
  initSongDrag();
  renderSongEditor();
}
