// =========================================================
// BEAT GROOVES - genres, their grooves, keys and sounds, and a generator that varies them
// =========================================================
// Load after beat-engine.js and beat-sounds.js. Every genre brings:
//   grooves  several hand-written one-bar grooves (16 steps a lane, `x` on, `.` off)
//   keys     the keys it plays in (eight bass notes and four chords each)
//   kits     the sound kits that suit it (beat-sounds.js KITS)
//   pool     for every lane, the sounds that fit it, so "New sounds" can mix a fresh kit of its own
//   feel     how its grooves may be varied: four-to-the-floor kicks stay put, hats may roll, bass may follow the kick...
// generate() takes a genre's groove and varies it bar by bar into a full 32-step pattern, and keeps trying until the
// result is clearly different from the pattern it replaces. Nothing here touches the page; ui.js calls it.

(function (root) {
  'use strict';

  const E = root.BeatEngine;
  if (!E) return;
  const LANES = E.LANES;
  const MAX_STEPS = E.MAX_STEPS;
  const BAR = 16;
  // Short lane names in groove strings, to keep the tables readable.
  const SHORT = { k: 'kick', s: 'snare', h: 'hats', c: 'clap', b: 'bass', ch: 'chord', p: 'perc', f: 'fx' };
  // How different a new variation must be: at least this share of the hits of either pattern changes...
  const MIN_CHANGE_SHARE = 0.3;
  // ...and never fewer than this many steps.
  const MIN_CHANGED_STEPS = 8;
  // Tries before taking the most different candidate found.
  const TRIES = 16;

  // Keys: eight bass notes (one a step, round the loop) and four chords (spread over the loop).
  const KEYS = {
    'A minor': { bass: ['A1', 'A1', 'A2', 'A1', 'F1', 'F1', 'G1', 'G1'], chords: [['A3', 'C4', 'E4'], ['F3', 'A3', 'C4'], ['C4', 'E4', 'G4'], ['G3', 'B3', 'D4']] },
    'C minor': { bass: ['C2', 'D#2', 'G1', 'A#1', 'C2', 'D#2', 'G1', 'A1'], chords: [['C4', 'E4', 'G4'], ['A3', 'C4', 'E4'], ['F3', 'A3', 'C4'], ['G3', 'B3', 'D4']] },
    'D minor': { bass: ['D2', 'D2', 'A#1', 'A#1', 'F1', 'F1', 'C2', 'C2'], chords: [['D4', 'F4', 'A4'], ['A#3', 'D4', 'F4'], ['F3', 'A3', 'C4'], ['C4', 'E4', 'G4']] },
    'E minor': { bass: ['E1', 'E2', 'E1', 'G1', 'C2', 'C2', 'D2', 'B1'], chords: [['E3', 'G3', 'B3'], ['C4', 'E4', 'G4'], ['G3', 'B3', 'D4'], ['D4', 'F#4', 'A4']] },
    'F minor': { bass: ['F1', 'F1', 'C#2', 'C#2', 'G#1', 'G#1', 'D#2', 'D#1'], chords: [['F3', 'G#3', 'C4'], ['C#3', 'F3', 'G#3'], ['G#3', 'C4', 'D#4'], ['D#3', 'G3', 'A#3']] },
    'G minor': { bass: ['G1', 'G1', 'D#2', 'D#2', 'A#1', 'A#1', 'F1', 'D2'], chords: [['G3', 'A#3', 'D4'], ['D#3', 'G3', 'A#3'], ['A#3', 'D4', 'F4'], ['F3', 'A3', 'C4']] },
    'B minor': { bass: ['B1', 'B1', 'G1', 'G1', 'D2', 'D2', 'A1', 'F#1'], chords: [['B3', 'D4', 'F#4'], ['G3', 'B3', 'D4'], ['D4', 'F#4', 'A4'], ['A3', 'C#4', 'E4']] },
    'C# minor': { bass: ['C#2', 'C#2', 'A1', 'A1', 'E1', 'E2', 'B1', 'G#1'], chords: [['C#4', 'E4', 'G#4'], ['A3', 'C#4', 'E4'], ['E3', 'G#3', 'B3'], ['B3', 'D#4', 'F#4']] },
    'E major': { bass: ['E1', 'E2', 'E1', 'E2', 'A1', 'A2', 'B1', 'B2'], chords: [['E3', 'G#3', 'B3'], ['A3', 'C#4', 'E4'], ['B3', 'D#4', 'F#4'], ['A3', 'C#4', 'E4']] },
    'G major': { bass: ['G1', 'B1', 'D2', 'E2', 'C2', 'E2', 'D2', 'B1'], chords: [['G3', 'B3', 'D4'], ['E3', 'G3', 'B3'], ['C4', 'E4', 'G4'], ['D4', 'F#4', 'A4']] },
    'C major': { bass: ['C2', 'C2', 'A1', 'A1', 'F1', 'F1', 'G1', 'G1'], chords: [['C4', 'E4', 'G4'], ['A3', 'C4', 'E4'], ['F3', 'A3', 'C4'], ['G3', 'B3', 'D4']] },
    'F major': { bass: ['F1', 'F2', 'D2', 'D2', 'A#1', 'A#1', 'C2', 'C2'], chords: [['F3', 'A3', 'C4'], ['D4', 'F4', 'A4'], ['A#3', 'D4', 'F4'], ['C4', 'E4', 'G4']] },
    'D dorian': { bass: ['D2', 'D2', 'G1', 'G1', 'D2', 'F2', 'G1', 'A1'], chords: [['D4', 'F4', 'A4'], ['G3', 'B3', 'D4'], ['D4', 'F4', 'A4'], ['C4', 'E4', 'G4']] },
  };

  // The genres. `feel` options: fourFloor keeps every beat's kick, ghosts adds quiet snares, hatStyles/bassStyles/
  // chordStyles are the extra rhythms a variation may swap in (besides the groove's own), percStyle the euclidean hit
  // counts its percussion may use.
  const GENRES = {
    house: { label: 'House', bpm: [120, 126], swing: 8, keys: ['A minor', 'F minor', 'C minor', 'D dorian', 'G minor'],
      kits: ['Classic', '909 House', 'Deep House', 'Piano House'],
      pool: { kick: ['classic', '909', 'deep', 'rubber'], snare: ['classic', '909', 'rim', 'tight'], hats: ['classic', '909', 'open', 'shaker'], clap: ['classic', '909', 'dusty', 'big'],
        bass: ['classic', 'organ', 'sub', 'pluck', 'reese'], chord: ['classic', 'stab', 'organ', 'epiano', 'pad', 'housepiano', 'piano'], perc: ['shaker', 'conga', 'clave', 'cowbell'], fx: ['riser', 'sweep', 'vinyl', 'chirp'] },
      feel: { fourFloor: true, hatStyles: ['offbeat', 'eighths', 'sixteenths'], bassStyles: ['offbeat', 'kick', 'groove'], chordStyles: ['stabs', 'offbeat', 'bar', 'held', 'push', 'broken'], percStyle: [3, 5, 6], chordHold: 0.3, bassHold: 0.15 },
      grooves: [
        { name: 'Classic four', k: 'x...x...x...x...', c: '....x.......x...', h: '..x...x...x...x.', b: 'x..x..x.x..x..x.', ch: 'x.......x.......', p: '......x.......x.', f: '...............x' },
        { name: 'Deep shuffle', k: 'x...x...x...x...', s: '....x.......x...', h: '.x.x.x.x.x.x.x.x', c: '....x.......x...', b: '..x...x...x..x.x', ch: '...x-----x---x--', p: '.......x...x....' },
        { name: 'Piano stabs', k: 'x...x...x...x...', c: '....x.......x...', h: '..x...x...x...xx', b: 'x.....x.x.....x.', ch: 'x..x..x...x..x..', p: '...x.......x....', f: 'x...............' },
        { name: 'Tech house', k: 'x...x...x...x...', c: '....x.......x...', h: '..x.x.x...x.x.x.', b: '.xx..xx..xx..xx.', ch: '..........x.....', p: 'x.x...x.x.x...x.', f: '.......x........' },
        { name: 'Garage-ish house', k: 'x...x...x...x...', s: '.......x........', c: '....x.......x...', h: 'x.xx..x.x.xx..x.', b: 'x..x...x..x.....', ch: '..x.....x.x.....', p: '.....x.....x....' },
      ] },
    techno: { label: 'Techno', bpm: [128, 138], swing: 0, keys: ['A minor', 'F minor', 'C# minor', 'D minor'],
      kits: ['Techno', 'Warehouse', 'Acid Techno'],
      pool: { kick: ['punch', '909', 'click', 'hard'], snare: ['tight', '909', 'rim'], hats: ['909', 'bright', 'tick', 'open'], clap: ['tight', '909', 'room'],
        bass: ['acid', 'fm', 'classic', 'reese'], chord: ['pluck', 'bell', 'arp', 'stab'], perc: ['woodblock', 'clave', 'cowbell', 'tom'], fx: ['laser', 'siren', 'scratch', 'riser'] },
      feel: { fourFloor: true, hatStyles: ['offbeat', 'sixteenths', 'eighths'], bassStyles: ['rolling', 'offbeat', 'groove'], chordStyles: ['sparse', 'stabs', 'whole'], percStyle: [3, 5, 7], chordHold: 0.2, bassHold: 0.1 },
      grooves: [
        { name: 'Warehouse', k: 'x...x...x...x...', c: '............x...', h: '..x...x...x...x.', b: '.xxx.xxx.xxx.xxx', ch: 'x...............', p: '......x.......x.', f: '........x.......' },
        { name: 'Rumble', k: 'x...x...x...x...', c: '....x.......x...', h: 'xxxxxxxxxxxxxxxx', b: '..x...x...x...x.', ch: '......x.........', p: '...x..x....x..x.' },
        { name: 'Acid line', k: 'x...x...x...x...', h: '..x...x...x...x.', c: '....x.......x...', b: 'x.xx.x.xx.x.xx.x', ch: '..........x.....', p: 'x.....x.....x...', f: '...............x' },
        { name: 'Hypnotic', k: 'x...x...x...x...', s: '...............x', h: '.xx..xx..xx..xx.', b: '.x..x..x..x..x..', ch: '...x............', p: '..x..x..x..x..x.', f: 'x...............' },
      ] },
    trap: { label: 'Trap', bpm: [136, 150], swing: 14, keys: ['C minor', 'F minor', 'G minor', 'C# minor'],
      kits: ['808', 'Trap Glide', 'Dark Trap'],
      pool: { kick: ['808', 'punch', 'classic'], snare: ['trap', 'tight', 'fat'], hats: ['tick', 'bright', 'classic'], clap: ['big', 'stack', 'tight'],
        bass: ['glide', 'sub', 'reese'], chord: ['bell', 'pad', 'strings', 'pluck'], perc: ['triangle', 'clave', 'cowbell'], fx: ['horn', 'subdrop', 'blip', 'laser'] },
      feel: { ghosts: true, hatStyles: ['trap', 'sixteenths', 'eighths'], bassStyles: ['kick', 'groove', 'long'], chordStyles: ['bar', 'sparse', 'whole', 'held'], chordHold: 0.5, bassHold: 0.5, percStyle: [2, 3] },
      grooves: [
        { name: 'Half-time', k: 'x......x..x.....', s: '........x.......', c: '........x.......', h: 'x.x.x.xxx.x.x.xx', b: 'x------x--x-----', ch: 'x...............', p: '..............x.', f: '...x............' },
        { name: 'Bounce', k: 'x..x......x..x..', s: '........x.......', c: '........x.......', h: 'xxx.x.x.xxx.x.x.', b: 'x..x......x..x..', ch: 'x.......x.......', p: '......x.........' },
        { name: 'Drill', k: 'x.....x...x.....', s: '......x.........', c: '......x.......x.', h: 'x..x..x.x..x..x.', b: 'x.....x...x...x.', ch: 'x.......x.......', f: '.............x..' },
        { name: 'Minimal', k: 'x......x..x.x...', s: '....x.......x...', c: '....x.......x...', h: '.xxx..xx.xxx.x.x', b: 'x....x.xx.x.x..x', ch: 'x.......x.......', p: '..............x.', f: '...x.......x....' },
      ] },
    lofi: { label: 'Lo-fi hip hop', bpm: [76, 92], swing: 26, keys: ['D dorian', 'A minor', 'E minor', 'F major', 'C major'],
      kits: ['Lo-fi', 'Boom Bap', 'Jazz Hop', 'Felt Keys'],
      pool: { kick: ['soft', 'boombap', 'classic'], snare: ['rim', 'brush', 'fat', 'classic'], hats: ['dusty', 'shaker', 'ride'], clap: ['snap', 'dusty', 'tight'],
        bass: ['sub', 'pluck', 'classic'], chord: ['pad', 'epiano', 'organ', 'bell', 'feltpiano', 'piano'], perc: ['classic', 'shaker', 'bongo', 'triangle'], fx: ['vinyl', 'sweep', 'chirp'] },
      feel: { ghosts: true, hatStyles: ['eighths', 'shuffle'], bassStyles: ['groove', 'kick', 'held'], chordStyles: ['bar', 'sparse', 'held', 'whole', 'broken'], percStyle: [2, 3], chordHold: 0.6, bassHold: 0.3 },
      grooves: [
        { name: 'Night drive', k: 'x......x..x.....', s: '....x.......x...', h: 'x.xxx.x.x.xxx.x.', c: '............x...', b: 'x.x...x.x.x...x.', ch: 'x-------x-------', p: '...........x...x', f: '........x.......' },
        { name: 'Boom bap', k: 'x.....x...x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', b: 'x.....x...x.....', ch: 'x...............', p: '.......x........', f: 'x...............' },
        { name: 'Lazy', k: 'x.......x.x.....', s: '....x.......x...', h: 'x...x.x.x...x.x.', c: '....x...........', b: 'x.......x.x...x.', ch: 'x-----x---------', p: '..x.........x...' },
        { name: 'Dusty swing', k: 'x..x......x.....', s: '....x..x....x...', h: 'x.xxx.xxx.xxx.xx', b: 'x..x......x...x.', ch: 'x.......x.......', p: '..............x.', f: '........x.......' },
      ] },
    dnb: { label: 'Drum & bass', bpm: [170, 176], swing: 4, keys: ['D minor', 'F minor', 'E minor', 'A minor'],
      kits: ['Bass', 'Liquid', 'Neuro'],
      pool: { kick: ['classic', '909', 'punch', '808'], snare: ['punchy', 'tight', '909', 'classic'], hats: ['classic', 'shaker', 'tick', 'bright'], clap: ['tight', 'stack'],
        bass: ['reese', 'sub', 'fm', 'wobble'], chord: ['strings', 'pad', 'lead', 'pluck', 'piano'], perc: ['triangle', 'woodblock', 'chip', 'shaker'], fx: ['riser', 'scratch', 'laser'] },
      feel: { ghosts: true, hatStyles: ['eighths', 'sixteenths'], bassStyles: ['groove', 'kick', 'long'], chordStyles: ['bar', 'sparse', 'whole', 'held'], chordHold: 0.5, bassHold: 0.4, percStyle: [3, 5] },
      grooves: [
        { name: 'Two-step', k: 'x.........x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', b: 'xx----x---x-----', ch: 'x---------------', p: '..............x.', f: '...............x' },
        { name: 'Amen-ish', k: 'x.x.......xx....', s: '....x..x.x..x..x', h: 'x.x.x.x.x.x.x.x.', b: 'x.x.......x.....', ch: 'x.......x.......', p: '...x............' },
        { name: 'Rolling', k: 'x.........x.....', s: '....x.......x...', h: 'xxxxxxxxxxxxxxxx', b: 'x..x..x...x..x..', ch: 'x.......x.......', p: '......x.......x.' },
        { name: 'Jump up', k: 'x.......x.x.....', s: '....x.......x...', c: '....x.......x...', h: '..x...x...x...x.', b: 'x.xx...xx.xx...x', ch: '................', p: '...x...x...x...x', f: 'x...............' },
      ] },
    garage: { label: 'UK garage', bpm: [128, 134], swing: 34, keys: ['F minor', 'C minor', 'G minor', 'B minor'],
      kits: ['Bass', '2-Step', 'Speed Garage'],
      pool: { kick: ['classic', '909', 'punch', 'rubber'], snare: ['rim', 'tight', 'classic'], hats: ['shaker', 'dusty', '909', 'classic'], clap: ['tight', '909', 'snap'],
        bass: ['reese', 'organ', 'sub', 'pluck'], chord: ['stab', 'organ', 'pluck', 'epiano', 'housepiano'], perc: ['clave', 'woodblock', 'bongo'], fx: ['chirp', 'siren', 'laser'] },
      feel: { ghosts: true, hatStyles: ['shuffle', 'eighths'], bassStyles: ['groove', 'kick'], chordStyles: ['stabs', 'offbeat', 'push', 'broken'], chordHold: 0.3, bassHold: 0.2, percStyle: [3, 5] },
      grooves: [
        { name: 'Two-step', k: 'x......x..x.....', s: '....x.......x...', c: '....x.......x...', h: '..xx..xx..xx..xx', b: 'x..x...x..x.x...', ch: 'x.....x...x.....', p: '.........x...x..', f: '...............x' },
        { name: 'Skippy', k: 'x.........x..x..', s: '....x.......x...', h: 'x.xx.x.xx.xx.x.x', c: '....x...........', b: 'x....x....x..x..', ch: '..x...x.....x...', p: '.....x.....x....' },
        { name: 'Speed garage', k: 'x...x...x...x...', s: '....x.......x...', h: '..x...x...x...x.', c: '....x.......x...', b: '.x.x.x.x.x.x.x.x', ch: 'x.........x.....', p: '...x.......x....', f: 'x...............' },
      ] },
    disco: { label: 'Disco & funk', bpm: [112, 122], swing: 10, keys: ['E major', 'A minor', 'G major', 'D dorian'],
      kits: ['Live', 'Studio 54', 'Funk', 'Disco Keys'],
      pool: { kick: ['classic', 'rubber', 'boombap'], snare: ['fat', 'tight', 'classic'], hats: ['open', 'shaker', 'tamb', 'classic'], clap: ['room', 'tight', 'snap'],
        bass: ['octave', 'slap', 'classic', 'pluck'], chord: ['strings', 'brass', 'organ', 'epiano', 'clav', 'piano'], perc: ['conga', 'cowbell', 'bongo', 'tom'], fx: ['down', 'scratch', 'sweep'] },
      feel: { fourFloor: true, hatStyles: ['offbeat', 'sixteenths', 'eighths'], bassStyles: ['groove', 'eighths', 'offbeat'], chordStyles: ['offbeat', 'stabs', 'charleston', 'held'], chordHold: 0.3, bassHold: 0.2, percStyle: [3, 5, 7] },
      grooves: [
        { name: 'Octave disco', k: 'x...x...x...x...', c: '....x.......x...', h: '..x...x...x...x.', b: 'x.x.x.x.x.x.x.x.', ch: 'x.....x.....x...', p: '..............x.', f: '...............x' },
        { name: 'Funk break', k: 'x.x.......x.....', s: '....x..x.x..x...', h: 'x.x.x.x.x.x.x.x.', b: 'x..x..x.x.x..x..', ch: '..x.....x...x...', p: '.......x........' },
        { name: 'Strings', k: 'x...x...x...x...', s: '....x.......x...', h: 'xxxxxxxxxxxxxxxx', c: '............x...', b: 'x..xx..xx..xx..x', ch: 'x-------x-------', p: '...x.......x....', f: 'x...............' },
      ] },
    bigroom: { label: 'Big room & trance', bpm: [126, 140], swing: 0, keys: ['F minor', 'A minor', 'C# minor', 'G minor'],
      kits: ['808', 'Festival', 'Trance'],
      pool: { kick: ['808', 'punch', '909'], snare: ['fat', '909', 'tight'], hats: ['bright', 'open', '909'], clap: ['big', 'stack', '909'],
        bass: ['sub', 'pluck', 'reese', 'classic'], chord: ['supersaw', 'arp', 'pad', 'lead', 'piano'], perc: ['tom', 'shaker', 'cowbell'], fx: ['riser', 'down', 'horn', 'subdrop'] },
      feel: { fourFloor: true, hatStyles: ['offbeat', 'sixteenths'], bassStyles: ['offbeat', 'rolling', 'groove'], chordStyles: ['stabs', 'arp', 'offbeat', 'held', 'push'], percStyle: [3, 4], chordHold: 0.4, bassHold: 0.2 },
      grooves: [
        { name: 'Main stage', k: 'x...x...x...x...', c: '....x.......x...', h: '..x...x...x...x.', b: 'x..x..x.x..x..x.', ch: 'x..x..x.....x.x.', p: '...............x', f: 'x...............' },
        { name: 'Trance roll', k: 'x...x...x...x...', c: '....x.......x...', h: '..x...x...x...x.', b: '.xxx.xxx.xxx.xxx', ch: 'x.x.x.x.x.x.x.x.', f: '........x.......' },
        { name: 'Drop', k: 'x...x...x...x...', s: '............xxxx', c: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', b: '..x...x...x...x.', ch: 'x..x..x...x..x..', p: '......x.......x.', f: '...............x' },
      ] },
    latin: { label: 'Reggaeton & moombah', bpm: [92, 110], swing: 6, keys: ['A minor', 'F minor', 'B minor', 'E minor'],
      kits: ['808', 'Dembow', 'Tropical'],
      pool: { kick: ['808', 'classic', 'rubber'], snare: ['rim', 'tight', 'classic'], hats: ['shaker', 'tamb', 'classic'], clap: ['snap', 'tight', 'big'],
        bass: ['glide', 'sub', 'pluck', 'classic'], chord: ['pluck', 'bell', 'pad', 'stab', 'piano'], perc: ['timbale', 'bongo', 'conga', 'clave'], fx: ['horn', 'chirp', 'laser'] },
      feel: { fourFloor: true, hatStyles: ['eighths', 'offbeat'], bassStyles: ['groove', 'kick'], chordStyles: ['stabs', 'bar', 'push'], chordHold: 0.3, bassHold: 0.2, percStyle: [3, 5] },
      grooves: [
        { name: 'Dembow', k: 'x...x...x...x...', s: '...x..x....x..x.', h: 'x.x.x.x.x.x.x.x.', c: '......x.......x.', b: 'x..x..x.x..x..x.', ch: 'x.......x.......', p: '..........x.....', f: '...............x' },
        { name: 'Perreo', k: 'x...x...x...x...', s: '...x..x.x..x..x.', h: '..x...x...x...x.', c: '...x..x....x..x.', b: 'x..x..x.x..x..x.', ch: 'x..x....x..x....', p: '.x.....x.x.....x' },
        { name: 'Moombah', k: 'x...x...x...x...', s: '...x..x....x..x.', h: '..x...x...x...x.', c: '......x.......x.', b: 'x..x..x.x..x..x.', ch: 'x..x....x..x....', p: '.......x.......x', f: '...............x' },
      ] },
    afro: { label: 'Afro & amapiano', bpm: [112, 124], swing: 16, keys: ['D minor', 'A minor', 'C major', 'F major'],
      kits: ['Live', 'Afro Deep', 'Log Drum'],
      pool: { kick: ['deep', 'classic', 'rubber'], snare: ['rim', 'classic', 'tight'], hats: ['shaker', 'tamb', 'classic'], clap: ['dusty', 'snap', 'tight'],
        bass: ['glide', 'sub', 'classic', 'organ'], chord: ['epiano', 'pad', 'organ', 'bell', 'piano'], perc: ['conga', 'agogo', 'bongo', 'tom'], fx: ['vinyl', 'chirp', 'sweep'] },
      feel: { hatStyles: ['sixteenths', 'offbeat', 'shuffle'], bassStyles: ['groove', 'kick', 'held'], chordStyles: ['bar', 'offbeat', 'held', 'broken'], percStyle: [5, 7, 9], chordHold: 0.4, bassHold: 0.3 },
      grooves: [
        { name: 'Afro four', k: 'x...x...x...x...', c: '............x...', h: '.x.x.x.x.x.x.x.x', b: 'x.....x...x.....', ch: 'x...............', p: '...xx..x...x.xx.', f: '...............x' },
        { name: 'Log drum', k: 'x...x...x...x...', s: '..x.....x.......', h: 'x.xxx.xxx.xxx.xx', c: '....x.......x...', b: '...x..x...x..x..', ch: 'x-------x-------', p: '.x...x...x...x..' },
        { name: 'Tribal', k: 'x..x..x.x.......', c: '....x.......x...', h: '..x...x...x...x.', b: 'x..x..x.........', ch: 'x.......x.......', p: 'x.xx.x.xx.x.xx.x', f: '........x.......' },
      ] },
    swing: { label: 'Electro swing', bpm: [116, 128], swing: 40, keys: ['G major', 'C major', 'F major', 'D minor'],
      kits: ['Live', 'Big Band', 'Hot Club', 'Stride'],
      pool: { kick: ['classic', 'boombap', 'soft'], snare: ['brush', 'fat', 'classic'], hats: ['ride', 'classic', 'shaker'], clap: ['snap', 'room', 'tight'],
        bass: ['pluck', 'sub', 'slap', 'classic'], chord: ['brass', 'organ', 'epiano', 'classic', 'piano'], perc: ['woodblock', 'triangle', 'cowbell'], fx: ['scratch', 'vinyl', 'horn'] },
      feel: { hatStyles: ['eighths', 'shuffle'], bassStyles: ['groove', 'eighths', 'quarters'], chordStyles: ['offbeat', 'stabs', 'charleston', 'broken'], chordHold: 0.3, bassHold: 0.2, percStyle: [2, 3] },
      grooves: [
        { name: 'Walking', k: 'x...x...x...x...', s: '....x.......x...', h: 'x.x.x.xxx.x.x.xx', c: '....x.......x...', b: 'x...x...x...x...', ch: '..x...x...x...x.', p: '.......x........', f: '...............x' },
        { name: 'Charleston', k: 'x.....x...x.....', s: '....x.......x...', h: 'x..xx..xx..xx..x', b: 'x.x.x.x.x.x.x.x.', ch: 'x.....x...x.....', p: '...........x....' },
        { name: 'Ballroom', k: 'x.......x.......', s: '....x.......x...', h: 'x.xx..xxx.xx..xx', c: '............x...', b: 'x...x...x...x...', ch: '..x...x...x...x.', f: 'x...............' },
      ] },
    hardstyle: { label: 'Hardstyle', bpm: [148, 158], swing: 0, keys: ['F minor', 'A minor', 'G minor', 'C# minor'],
      kits: ['Techno', 'Raw', 'Euphoric'],
      pool: { kick: ['hard', 'punch', '909'], snare: ['punchy', '909', 'tight'], hats: ['909', 'open', 'bright'], clap: ['big', 'stack', 'tight'],
        bass: ['fm', 'reese', 'acid'], chord: ['screech', 'supersaw', 'lead', 'pluck'], perc: ['tom', 'shaker', 'woodblock'], fx: ['horn', 'riser', 'laser', 'siren'] },
      feel: { fourFloor: true, hatStyles: ['offbeat', 'eighths'], bassStyles: ['offbeat', 'rolling'], chordStyles: ['stabs', 'arp', 'held'], chordHold: 0.3, bassHold: 0.15, percStyle: [3] },
      grooves: [
        { name: 'Reverse bass', k: 'x...x...x...x...', c: '....x.......x...', h: '..x...x...x...x.', b: '..x...x...x...x.', ch: 'x.x...x.x.....x.', f: '...............x' },
        { name: 'Rawstyle', k: 'x...x...x...x...', c: '............x...', h: '..x...x...x...x.', b: '.xx..xx..xx..xx.', ch: 'x..x..x.x..x..x.', p: '..............xx' },
        { name: 'Euphoric', k: 'x...x...x...x...', c: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', b: '..x...x...x...x.', ch: 'x.x.x.x.x.x.x.x.', f: 'x...............' },
      ] },
    synthwave: { label: 'Synthwave', bpm: [96, 128], swing: 4, keys: ['A minor', 'E minor', 'D minor', 'C minor'],
      kits: ['Classic', 'Retro 84', 'Outrun'],
      pool: { kick: ['classic', '909', 'punch'], snare: ['gated', 'fat', 'classic'], hats: ['bright', '909', 'classic'], clap: ['room', 'stack', 'big'],
        bass: ['pluck', 'octave', 'classic', 'sub'], chord: ['arp', 'lead', 'pad', 'strings', 'classic'], perc: ['tom', 'cowbell', 'clave'], fx: ['down', 'riser', 'sweep'] },
      feel: { fourFloor: true, hatStyles: ['eighths', 'sixteenths', 'offbeat'], bassStyles: ['eighths', 'rolling', 'groove', 'held'], chordStyles: ['arp', 'bar', 'held', 'whole'], chordHold: 0.5, bassHold: 0.3, percStyle: [3, 4] },
      grooves: [
        { name: 'Night drive', k: 'x...x...x...x...', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', b: 'x.x.x.x.x.x.x.x.', ch: 'x-------x-------', p: '...............x', f: 'x...............' },
        { name: 'Arp run', k: 'x.......x.x.....', s: '....x.......x...', h: 'xxxxxxxxxxxxxxxx', c: '............x...', b: 'xxxxxxxxxxxxxxxx', ch: 'x.x.x.x.x.x.x.x.', p: '.......x.......x' },
        { name: 'Power ballad', k: 'x.......x.......', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', c: '....x.......x...', b: 'x..x..x.x..x..x.', ch: 'x---------------', p: '............xxxx', f: '........x.......' },
      ] },
    synthpop: { label: 'Synth pop', bpm: [104, 122], swing: 10, keys: ['C major', 'A minor', 'F major', 'G major', 'E minor'],
      kits: ['Classic', 'Electro Pop', 'Dream Pop'],
      pool: { kick: ['classic', '909', 'soft', 'punch'], snare: ['classic', 'tight', 'gated'], hats: ['classic', 'bright', 'shaker'], clap: ['classic', '909', 'snap'],
        bass: ['classic', 'pluck', 'sub', 'octave'], chord: ['classic', 'stab', 'bell', 'pluck', 'lead', 'piano'], perc: ['classic', 'clave', 'triangle'], fx: ['classic', 'blip', 'sweep', 'chirp'] },
      feel: { hatStyles: ['offbeat', 'eighths', 'sixteenths'], bassStyles: ['groove', 'eighths', 'kick'], chordStyles: ['stabs', 'offbeat', 'bar', 'push', 'held'], percStyle: [2, 3, 5], chordHold: 0.4, bassHold: 0.2 },
      grooves: [
        { name: 'Neon bounce', k: 'x...x...x...x...', s: '....x.......x...', h: '..x...x...x...x.', c: '............x...', b: 'x..x.x.xx..x.x.x', ch: 'x...x...x...x...', p: '.......x.......x', f: 'x.......x.......' },
        { name: 'Pop shuffle', k: 'x......xx.......', s: '....x.......x...', h: 'x.xxx.xxx.xxx.xx', c: '....x.......x...', b: 'x......xx...x...', ch: '..x...x...x...x.', p: '...x............' },
        { name: 'Dance pop', k: 'x...x...x...x...', c: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', b: 'x.x..x.xx.x..x.x', ch: 'x..x..x...x..x..', p: '..............x.', f: '...............x' },
      ] },
    dubstep: { label: 'Dubstep', bpm: [138, 150], swing: 6, keys: ['F minor', 'E minor', 'G minor', 'D minor'],
      kits: ['Wobble', 'Riddim', 'Dub'],
      pool: { kick: ['punch', '808', 'deep'], snare: ['punchy', 'trap', 'rim'], hats: ['tick', '909', 'shaker'], clap: ['stack', 'big', 'room'],
        bass: ['wobble', 'fm', 'reese', 'glide'], chord: ['screech', 'lead', 'organ', 'pad'], perc: ['chip', 'clave', 'woodblock'], fx: ['subdrop', 'siren', 'laser', 'riser'] },
      feel: { hatStyles: ['eighths', 'trap'], bassStyles: ['groove', 'kick', 'offbeat', 'long'], chordStyles: ['sparse', 'stabs', 'whole'], chordHold: 0.4, bassHold: 0.5, percStyle: [2, 3] },
      grooves: [
        { name: 'Half-time', k: 'x.........x.....', s: '........x.......', c: '........x.......', h: 'x.x.x.x.x.x.x.x.', b: 'x.xx..x...xx.x..', ch: '..............x.', p: '......x.........', f: 'x...............' },
        { name: 'Riddim', k: 'x..x......x.....', s: '........x.......', h: '..x...x...x...x.', b: 'x.x.x.x...x.x.x.', ch: '...x............', p: '.............x..', f: '...............x' },
        { name: 'Dub', k: 'x.......x.......', s: '........x.......', h: '..x...x...x...x.', c: '........x.......', b: 'x-----x-x-------', ch: '..x...x...x...x.', p: '.....x.......x..' },
      ] },
    chiptune: { label: 'Chiptune', bpm: [120, 160], swing: 0, keys: ['C major', 'A minor', 'G major', 'E minor'],
      kits: ['8-bit', 'Game Boy', 'Arcade'],
      pool: { kick: ['chip', 'punch', 'click'], snare: ['chip', 'tight'], hats: ['chip', 'tick', 'bright'], clap: ['tight', 'snap'],
        bass: ['chip', 'pluck', 'octave'], chord: ['chiparp', 'arp', 'lead', 'pluck'], perc: ['chip', 'woodblock', 'clave'], fx: ['blip', 'chirp', 'laser'] },
      feel: { hatStyles: ['eighths', 'sixteenths', 'offbeat'], bassStyles: ['eighths', 'rolling', 'groove'], chordStyles: ['arp', 'stabs', 'held'], chordHold: 0.3, bassHold: 0.2, percStyle: [3, 5] },
      grooves: [
        { name: 'Level one', k: 'x...x...x...x...', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', b: 'x.x.x.x.x.x.x.x.', ch: 'xxxxxxxxxxxxxxxx', f: '...............x' },
        { name: 'Boss fight', k: 'x.x...x.x.x...x.', s: '....x.......x..x', h: 'xxxxxxxxxxxxxxxx', b: 'xxxxxxxxxxxxxxxx', ch: 'x.x.x.x.x.x.x.x.', p: '..x.......x.....' },
        { name: 'Overworld', k: 'x.....x.x.......', s: '....x.......x...', h: '..x...x...x...x.', c: '............x...', b: 'x..x..x.x..x..x.', ch: 'x.xx.xx.x.xx.xx.', p: '...x.......x....', f: 'x...............' },
      ] },
  };

  // Which genre each factory preset belongs to.
  const PRESET_GENRES = {
    'Neon Bounce': 'synthpop', 'Lo-Fi Night': 'lofi', 'House Starter': 'house', 'Trap Minimal': 'trap', 'Synth Drive': 'synthwave',
    'Party Yacht': 'house', 'Disco Fever': 'disco', 'Big Room': 'bigroom', 'Drum & Bass': 'dnb', 'Reggaeton': 'latin',
    'UK Garage': 'garage', 'Techno Rave': 'techno', 'Afro House': 'afro', 'Moombahton': 'latin', 'Electro Swing': 'swing', 'Hardstyle': 'hardstyle',
  };

  // Randomness that can be seeded (a test, a repeatable demo) or left to Math.random.
  function rng(seed) {
    if (seed == null) return Math.random;
    let s = seed >>> 0;
    return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const pick = (r, list) => list[Math.floor(r() * list.length)];

  // A groove string as 16 booleans: `x` starts a note, `.` is a rest, `-` holds the note before it on.
  const parse = (text) => Array.from({ length: BAR }, (_, i) => (text || '')[i] === 'x');
  // The note lengths in a groove string, in steps (0 for an ordinary one-step hit): `x---` is one note four steps long.
  function parseLengths(text) {
    const lengths = new Array(BAR).fill(0);
    for (let i = 0; i < BAR; i++) {
      if ((text || '')[i] !== 'x') continue;
      let length = 1;
      while (i + length < BAR && text[i + length] === '-') length++;
      if (length > 1) lengths[i] = length;
    }
    return lengths;
  }
  // A style's rhythm (a groove string or booleans) as { on, lengths }.
  const rhythm = (style) => (typeof style === 'string' ? { on: parse(style), lengths: parseLengths(style) } : { on: style, lengths: new Array(BAR).fill(0) });
  // The lanes whose notes can be held (beat-sounds.js plays them for their full length).
  const HOLD_LANES = ['bass', 'chord', 'fx'];
  // `hits` spread as evenly as they go over 16 steps, turned by `rotate`: the euclidean rhythms of world percussion.
  function euclid(hits, rotate) {
    return Array.from({ length: BAR }, (_, i) => ((i + rotate) * hits) % BAR < hits);
  }

  // Rhythms a variation may swap into a lane instead of the groove's own.
  const HATS = {
    offbeat: () => parse('..x...x...x...x.'),
    eighths: () => parse('x.x.x.x.x.x.x.x.'),
    sixteenths: (r) => parse('xxxxxxxxxxxxxxxx').map((on, i) => on && (i % 2 === 0 || r() > 0.2)),
    shuffle: (r) => parse(pick(r, ['x.xx.xx.x.xx.xx.', 'x..xx..xx..xx..x', 'xx.xxx.xxx.xxx.x'])),
    // Trap hats: eighths with bursts of sixteenths before the beat.
    trap: (r) => parse('x.x.x.x.x.x.x.x.').map((on, i) => on || (i % 4 === 3 && r() > 0.4) || (i >= 12 && r() > 0.3)),
  };
  const BASS = {
    long: () => 'x-------x-------',
    quarters: () => 'x---x---x---x---',
    held: (r) => pick(r, ['x-----x---x-----', 'x-----x-x-------', 'x---x-----x---x-']),
    offbeat: () => parse('..x...x...x...x.'),
    rolling: () => parse('.xxx.xxx.xxx.xxx'),
    eighths: () => parse('x.x.x.x.x.x.x.x.'),
    // Follow the kick, with an extra note before a beat now and then.
    kick: (r, lanes) => lanes.kick.map((on, i) => on || (i % 4 === 3 && r() > 0.7)),
  };
  const CHORDS = {
    stabs: (r) => { const hits = 3 + Math.floor(r() * 3); return euclid(hits, Math.floor(r() * 4)); },
    offbeat: () => parse('..x...x...x...x.'),
    bar: () => parse('x.......x.......'),
    sparse: (r) => parse(pick(r, ['x...............', 'x.........x.....', '......x.........'])),
    arp: () => parse('x.x.x.x.x.x.x.x.'),
    // Held chords: half bars, a whole bar, the Charleston, a pushed 3-3-2, and broken piano comping.
    held: () => 'x-------x-------',
    whole: () => 'x---------------',
    charleston: () => 'x--x---.x--x---.',
    push: (r) => pick(r, ['x-----x-----x---', '..x-----..x-----', 'x-----x-x-------']),
    broken: (r) => pick(r, ['x-.x-.x-x-.x-.x-', 'x--.x-.xx--.x-.x', '.x-x--.x.x-x--.x']),
  };

  // Gives some of a lane's plain hits a length, so not every note is the same: with `chance`, a note rings on for
  // somewhere between two steps and the gap to the next one. Long notes are sometimes cut shorter too.
  function varyLengths(on, lengths, r, chance) {
    return lengths.map((length, i) => {
      if (!on[i]) return 0;
      let gap = 1;
      while (i + gap < BAR && !on[i + gap]) gap++;
      if (length > 1) return r() < chance * 0.3 ? Math.max(2, Math.ceil(length / 2)) : length;
      if (gap < 2 || r() >= chance) return 0;
      return r() < 0.5 ? gap : 2 + Math.floor(r() * (gap - 1));
    });
  }

  // One bar of a genre's groove, varied by `amount` (0 = exactly as written, 1 = as far as it goes).
  function varyBar(genre, groove, r, amount, isLast) {
    const feel = genre.feel;
    const lanes = {}, lengths = {};
    Object.entries(SHORT).forEach(([short, key]) => { lanes[key] = parse(groove[short]); lengths[key] = parseLengths(groove[short]); });
    const result = () => ({ lanes, lengths });
    if (!amount) return result();
    const chance = (p) => r() < p * amount;
    // Kick: move or add a syncopated kick, unless the genre keeps four to the floor (then only extras between beats).
    if (chance(0.7)) {
      const spots = [3, 6, 7, 10, 11, 14, 15];
      const spot = pick(r, spots);
      lanes.kick[spot] = !lanes.kick[spot] || !!feel.fourFloor;
      if (!feel.fourFloor && chance(0.4)) { const away = lanes.kick.map((on, i) => (on && i % 4 ? i : -1)).filter((i) => i > 0); if (away.length) lanes.kick[pick(r, away)] = false; }
    }
    // Snare: ghost notes on odd sixteenths for genres that use them.
    if (feel.ghosts && chance(0.8)) {
      const count = 1 + Math.floor(r() * 2);
      for (let n = 0; n < count; n++) lanes.snare[pick(r, [3, 7, 9, 11, 15])] = true;
    }
    // Hats: a different rhythm from the genre's list, or the groove's with a few hits dropped.
    if (chance(0.75)) lanes.hats = HATS[pick(r, feel.hatStyles)](r);
    else lanes.hats = lanes.hats.map((on) => on && r() > 0.15 * amount);
    // Bass: the groove's line, or one of the genre's other styles.
    const bassStyle = pick(r, feel.bassStyles);
    if (bassStyle !== 'groove' && chance(0.8)) ({ on: lanes.bass, lengths: lengths.bass } = rhythm(BASS[bassStyle](r, lanes)));
    // Chords: a different rhythm now and then.
    if (chance(0.7)) ({ on: lanes.chord, lengths: lengths.chord } = rhythm(CHORDS[pick(r, feel.chordStyles)](r)));
    // Note lengths: some chords and bass notes ring on, so a loop is not all the same short hits.
    lengths.chord = varyLengths(lanes.chord, lengths.chord, r, (feel.chordHold || 0) * amount * 1.4);
    lengths.bass = varyLengths(lanes.bass, lengths.bass, r, (feel.bassHold || 0) * amount * 1.4);
    // Percussion: a euclidean rhythm, turned anywhere, or the groove's own turned by a step or two.
    if (chance(0.8)) lanes.perc = euclid(pick(r, feel.percStyle), Math.floor(r() * BAR));
    else { const turn = 1 + Math.floor(r() * 3); lanes.perc = lanes.perc.map((_, i) => lanes.perc[(i + turn) % BAR]); }
    // FX: one hit at the start or the end of the bar, or none.
    if (chance(0.6)) ({ on: lanes.fx, lengths: lengths.fx } = rhythm(pick(r, ['x...............', '...............x', '........x.......', '', '........x-------', '............x---'])));
    // The last bar ends in a fill: snares or percussion rolling over the last beat.
    if (isLast && chance(0.8)) {
      const lane = r() > 0.5 ? 'snare' : 'perc';
      [12, 13, 14, 15].forEach((i) => { if (r() > 0.35) lanes[lane][i] = true; });
    }
    return result();
  }

  // A full set of lane steps (MAX_STEPS long) from a genre's groove: bar one as written or lightly varied, the rest
  // further varied, so a 32-step loop answers itself.
  function buildLanes(genre, groove, r, amount) {
    const bars = MAX_STEPS / BAR;
    const lanes = Object.fromEntries(LANES.map((key) => [key, []]));
    const lengths = Object.fromEntries(HOLD_LANES.map((key) => [key, []]));
    for (let bar = 0; bar < bars; bar++) {
      const one = varyBar(genre, groove, r, bar === 0 ? amount * 0.6 : amount, bar === bars - 1);
      LANES.forEach((key) => { lanes[key].push(...one.lanes[key]); });
      HOLD_LANES.forEach((key) => { lengths[key].push(...one.lengths[key]); });
    }
    return { lanes, lengths };
  }

  // How many steps of the first `steps` differ between two sets of lanes, and the share of hits that changed.
  function difference(a, b, steps) {
    let changed = 0, hits = 0;
    LANES.forEach((key) => {
      for (let i = 0; i < steps; i++) {
        const x = !!(a[key] && a[key][i]), y = !!(b[key] && b[key][i]);
        if (x !== y) changed++;
        if (x || y) hits++;
      }
    });
    return { changed, share: hits ? changed / hits : 1 };
  }

  // A key's notes, voiced: the progression may start on another of its chords (the bass turning with it), and the
  // chords may be played in first or second inversion. Returns { bass, chords, voicing } (voicing says which).
  const octaveUp = (note) => note.replace(/(\d)$/, (d) => String(Math.min(8, Number(d) + 1)));
  function voiceKey(keyName, r = Math.random) {
    const key = KEYS[keyName];
    if (!key) return null;
    const turn = r() < 0.5 ? Math.floor(r() * key.chords.length) : 0;
    const roll = r(), inversion = roll < 0.25 ? 2 : roll < 0.55 ? 1 : 0;
    const invert = (chord) => { let notes = chord.slice(); for (let n = 0; n < inversion; n++) notes = notes.slice(1).concat(octaveUp(notes[0])); return notes; };
    const chords = key.chords.map((_, i) => invert(key.chords[(i + turn) % key.chords.length]));
    const bass = key.bass.map((_, i) => key.bass[(i + turn * 2) % key.bass.length]);
    const voicing = [turn ? 'from chord ' + (turn + 1) : '', inversion ? (inversion === 1 ? 'first' : 'second') + ' inversion' : ''].filter(Boolean).join(', ');
    return { bass, chords, voicing: voicing || 'root position' };
  }

  // The genre a pattern belongs to: its own, its preset's, or null.
  function genreOf(pattern) {
    if (!pattern) return null;
    if (pattern.genre && GENRES[pattern.genre]) return pattern.genre;
    return PRESET_GENRES[pattern.name] || null;
  }

  // A new variation of a genre. `previous` (a pattern) is what it must clearly differ from; `groove` picks one groove
  // by index (exact = no variation at all); `keepKey` keeps the previous pattern's bass and chords.
  // Returns { lanes, bass, chords, keyName, grooveName, grooveIndex }.
  function generate(genreId, { previous = null, groove = null, exact = false, keepKey = false, seed = null } = {}) {
    const genre = GENRES[genreId] || GENRES.house;
    const r = rng(seed);
    const steps = previous ? previous.steps : BAR;
    const before = previous ? Object.fromEntries(LANES.map((key) => [key, previous.lanes[key].steps])) : null;
    const lastGroove = previous && previous.grooveIndex;
    let best = null;
    for (let attempt = 0; attempt < (exact ? 1 : TRIES); attempt++) {
      let index = groove != null ? groove : Math.floor(r() * genre.grooves.length);
      // A fresh roll moves on from the groove it was on, when the genre has another.
      if (groove == null && index === lastGroove && genre.grooves.length > 1) index = (index + 1 + Math.floor(r() * (genre.grooves.length - 1))) % genre.grooves.length;
      const { lanes, lengths } = buildLanes(genre, genre.grooves[index], r, exact ? 0 : 0.55 + r() * 0.45);
      const diff = before ? difference(before, lanes, steps) : { changed: Infinity, share: 1 };
      if (!best || diff.changed > best.diff.changed) best = { lanes, lengths, index, diff };
      if (exact || (diff.share >= MIN_CHANGE_SHARE && diff.changed >= MIN_CHANGED_STEPS)) { best = { lanes, lengths, index, diff }; break; }
    }
    let keyName = null, key = null;
    if (!keepKey) {
      const current = previous && previous.keyName;
      const choices = genre.keys.length > 1 ? genre.keys.filter((name) => name !== current) : genre.keys;
      keyName = pick(r, choices);
      // A genre picked fresh starts in root position; a roll may turn the progression or invert the chords.
      key = voiceKey(keyName, exact ? () => 0.99 : r);
    }
    return {
      lanes: best.lanes, lengths: best.lengths, grooveIndex: best.index, grooveName: genre.grooves[best.index].name,
      keyName, bass: key ? key.bass : null, chords: key ? key.chords : null, voicing: key ? key.voicing : null,
    };
  }

  // Puts a generated variation on a pattern (steps, key, genre); lanes in `skip` keep their steps. Returns the pattern.
  function applyVariation(pattern, genreId, variation, skip = []) {
    LANES.forEach((key) => {
      if (skip.includes(key)) return;
      const lane = pattern.lanes[key];
      lane.steps = variation.lanes[key].slice(0, MAX_STEPS);
      let lengths = variation.lengths && variation.lengths[key];
      // A chord note ends where the chords change (every quarter of the loop, beat-engine.js chordAt), so a long
      // note never holds one chord over the next.
      if (lengths && key === 'chord') {
        const change = Math.max(1, (pattern.steps || MAX_STEPS) / 4);
        lengths = lengths.map((length, step) => { const fit = Math.min(length, change - (step % change)); return fit > 1 ? fit : 0; });
      }
      // No long notes on a one-shot sound (a laser plays the same however long the note): they stay single hits.
      const sounds = root.BeatSounds, holds = !sounds || sounds.canHoldSound(key, pattern.sounds && pattern.sounds[key]);
      if (holds && lengths && lengths.some((n) => n > 1)) lane.lengths = lengths.slice(0, MAX_STEPS);
      else delete lane.lengths;
    });
    if (variation.bass) { pattern.bass = variation.bass; pattern.chords = variation.chords; pattern.keyName = variation.keyName; }
    pattern.genre = genreId;
    pattern.grooveIndex = variation.grooveIndex;
    return pattern;
  }

  // A fresh mix of sounds from a genre's pool: every lane picks again, and at least `minChanged` lanes end up on a
  // sound they were not on (as many as the pool allows). Lanes in `skip` keep theirs.
  function shuffleSounds(genreId, current = {}, { seed = null, minChanged = 4, skip = [] } = {}) {
    const genre = GENRES[genreId] || GENRES.house;
    const r = rng(seed);
    let best = null;
    for (let attempt = 0; attempt < TRIES; attempt++) {
      const sounds = {};
      let changed = 0;
      LANES.forEach((key) => {
        const now = current[key] || 'classic';
        if (skip.includes(key)) { sounds[key] = now; return; }
        const known = E.soundsFor(key).map((s) => s.id);
        const pool = genre.pool[key].filter((id) => known.includes(id));
        sounds[key] = pool.length ? pick(r, pool) : now;
        if (sounds[key] !== now) changed++;
      });
      if (!best || changed > best.changed) best = { sounds, changed };
      if (changed >= minChanged) break;
    }
    return best.sounds;
  }

  root.BeatGrooves = { GENRES, KEYS, PRESET_GENRES, HOLD_LANES, genreOf, generate, applyVariation, shuffleSounds, difference, voiceKey, parseLengths };
})(typeof window !== 'undefined' ? window : globalThis);
