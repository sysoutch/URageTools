// =========================================================
// BEAT TRACK - a whole song out of patterns A and B
// =========================================================
// Track mode plays the two patterns as one arranged song instead of a loop: an intro that brings the drums in, the
// groove (A), a build-up with a snare roll and a riser, the drop (B) with a boom, a breakdown, a second build and drop,
// and an outro that fades out. It only decides, step by step, which lanes sound and what is added on top (crashes,
// fills, the roll); the notes still come from the patterns and the sounds from beat-engine.js, which stays shared
// with Bottlefield and unchanged.
//
// A track is { shape, sections: [{ kind, bars, pattern: 'A' | 'B', style }] }; nextTrack() rolls a new one in a
// genre (beat-grooves.js) with its own kit (beat-sounds.js), tempo, key and title.

(function (root) {
  'use strict';

  const E = root.BeatEngine;
  const BAR = 16;
  const LANES = E.LANES;

  // What each kind of section is called, and its colour in the deck's timeline (style.css).
  const SECTION_NAMES = {
    intro: 'Intro', groove: 'Groove', build: 'Build-up', drop: 'Drop', break: 'Breakdown', outro: 'Outro',
  };

  // Song shapes: [kind, bars, pattern]. A drop after the first one lifts (open hats, the odd "Hey!").
  const SHAPES = {
    short: { label: 'Short', sections: [['intro', 4, 'A'], ['groove', 8, 'A'], ['build', 4, 'A'], ['drop', 8, 'B'], ['break', 8, 'A'], ['build', 4, 'A'], ['drop', 8, 'B'], ['outro', 4, 'B']] },
    club: { label: 'Club', sections: [['intro', 8, 'A'], ['groove', 16, 'A'], ['build', 4, 'A'], ['drop', 16, 'B'], ['break', 8, 'A'], ['build', 4, 'A'], ['drop', 16, 'B'], ['outro', 8, 'A']] },
    extended: { label: 'Extended', sections: [['intro', 16, 'A'], ['groove', 16, 'A'], ['build', 8, 'A'], ['drop', 16, 'B'], ['groove', 8, 'A'], ['break', 16, 'A'], ['build', 8, 'A'], ['drop', 16, 'B'], ['drop', 8, 'B'], ['outro', 16, 'A']] },
  };
  // The same, short enough for a four-bar part of the timeline.
  const SHORT_NAMES = { ...SECTION_NAMES, build: 'Build', break: 'Break' };
  const KINDS = Object.keys(SECTION_NAMES);
  // How an intro and a breakdown can go; each track picks one, so two tracks never open the same way.
  const INTRO_STYLES = ['drums', 'keys', 'filter'];
  const BREAK_STYLES = ['keys', 'perc', 'half'];

  const pick = (r, list) => list[Math.floor(r() * list.length) % list.length];

  // A track of `shape`, the intro and breakdowns styled by `r` (Math.random by default).
  function plan(shape = 'club', r = Math.random) {
    const id = SHAPES[shape] ? shape : 'club';
    const intro = pick(r, INTRO_STYLES), brk = pick(r, BREAK_STYLES);
    let drops = 0;
    const sections = SHAPES[id].sections.map(([kind, bars, pattern]) => {
      const section = { kind, bars, pattern };
      if (kind === 'intro') section.style = intro;
      if (kind === 'break') section.style = brk;
      if (kind === 'drop' && drops++ > 0) section.style = 'lift';
      return section;
    });
    return { shape: id, sections };
  }

  // A track read from a saved project: only known kinds, 1-32 bars, patterns A or B; anything else gives a new plan.
  function normalize(input) {
    const fresh = plan(input && SHAPES[input.shape] ? input.shape : 'club');
    if (!input || !Array.isArray(input.sections) || !input.sections.length || input.sections.length > 24) return fresh;
    const sections = [];
    for (const s of input.sections) {
      if (!s || !KINDS.includes(s.kind) || !Number.isInteger(s.bars) || s.bars < 1 || s.bars > 32 || !['A', 'B'].includes(s.pattern)) return fresh;
      const section = { kind: s.kind, bars: s.bars, pattern: s.pattern };
      if (typeof s.style === 'string' && s.style.length < 16) section.style = s.style;
      sections.push(section);
    }
    return { shape: fresh.shape, sections };
  }

  const totalBars = (track) => track.sections.reduce((sum, s) => sum + s.bars, 0);
  const totalSteps = (track) => totalBars(track) * BAR;

  // Where step `step` of the track falls: its section (and index), the bar of the track and of the section, and how
  // far into the section it is, in steps.
  function at(track, step) {
    let start = 0;
    for (let index = 0; index < track.sections.length; index++) {
      const section = track.sections[index], length = section.bars * BAR;
      if (step < start + length) {
        const into = step - start;
        return { section, index, into, bar: Math.floor(step / BAR), sectionBar: Math.floor(into / BAR), startStep: start };
      }
      start += length;
    }
    return null;
  }

  // The first step of each section, for the timeline.
  function starts(track) {
    let start = 0;
    return track.sections.map((s) => { const here = start; start += s.bars * BAR; return here; });
  }

  // What the track does at one step: lanes that are silent, lanes thinned to the beat, hits added on top, and a level
  // (the outro fades). `next` is the section after this one, if any. The grid draws this too, so they agree.
  function arrangement(where, next, pattern) {
    const { section, sectionBar, into } = where;
    const inBar = into % BAR, last = section.bars - 1, half = Math.floor(section.bars / 2);
    let silent = [], thin = [];
    const extras = [];
    let gain = 1;
    switch (section.kind) {
      case 'intro': {
        const early = sectionBar < half;
        if (section.style === 'keys') silent = early ? ['kick', 'snare', 'clap', 'bass', 'hats'] : ['bass', 'snare', 'clap'];
        else if (section.style === 'filter') { silent = early ? ['bass', 'chord', 'snare', 'clap'] : ['bass']; thin = early ? ['hats'] : []; }
        else silent = early ? ['bass', 'chord', 'snare', 'clap'] : ['bass'];
        if (sectionBar === 0 && inBar === 0) extras.push({ voice: 'crash', lane: 'fx', level: 0.5 });
        break;
      }
      case 'build': {
        silent = ['bass'];
        const pos = into, length = section.bars * BAR, quarter = length / 4;
        // The roll speeds up: quarters, eighths, sixteenths, then the last stretch on every step, getting louder.
        const gap = pos < quarter ? 4 : pos < quarter * 2 ? 2 : 1;
        if (pos % gap === 0) extras.push({ voice: 'snare', lane: 'snare', level: 0.3 + 0.55 * pos / length });
        if (pos === 0) extras.push({ voice: 'riser', lane: 'fx', level: 1, steps: length });
        // The last half bar holds its breath before the drop.
        if (sectionBar === last && inBar >= 8) silent = LANES.filter((key) => key !== 'fx');
        if (sectionBar < 2 && section.bars > 4) thin = ['hats'];
        break;
      }
      case 'drop':
        if (into === 0) extras.push({ voice: 'impact', lane: 'fx', level: 0.8 });
        if (section.style === 'lift' && inBar % 4 === 2 && !pattern.lanes.hats.steps[into % pattern.steps]) extras.push({ voice: 'openhat', lane: 'hats', level: 0.8 });
        if (section.style === 'lift' && sectionBar % 8 === 6 && inBar === 12) extras.push({ voice: 'hey', lane: 'clap', level: 0.9 });
        break;
      case 'break':
        silent = section.style === 'perc' ? ['kick', 'bass', 'snare', 'clap', 'chord'] : section.style === 'half' ? ['bass', 'clap'] : ['kick', 'bass', 'snare', 'clap'];
        if (section.style !== 'perc') thin = ['hats'];
        // A half-time break keeps one kick a bar and the snare on three.
        if (section.style === 'half') { thin.push('kick', 'snare'); }
        if (into === 0) extras.push({ voice: 'crash', lane: 'fx', level: 0.6 });
        break;
      case 'outro': {
        silent = sectionBar >= half ? ['bass', 'chord', 'clap', 'snare'] : ['chord'];
        // The last half of the outro fades out to silence.
        const fadeFrom = half * BAR, length = section.bars * BAR;
        if (into >= fadeFrom) gain = Math.max(0, 1 - (into - fadeFrom) / (length - fadeFrom));
        if (into === 0) extras.push({ voice: 'crash', lane: 'fx', level: 0.6 });
        break;
      }
      default:
        if (into === 0 && where.index > 0) extras.push({ voice: 'crash', lane: 'fx', level: 0.6 });
    }
    // A tom fill closing every fourth bar and each section that is not followed by a build or a drop's boom.
    const fillHere = section.kind !== 'build' && inBar >= 12 && ((sectionBar + 1) % 4 === 0)
      && !(sectionBar === last && next && (next.kind === 'build' || next.kind === 'drop'))
      && !(section.kind === 'outro' && sectionBar >= half);
    if (fillHere) extras.push({ voice: 'tom', lane: 'perc', level: 0.85, arg: [200, 170, 140, 115][inBar - 12] });
    return { section: section.kind, silent, thin, extras, gain };
  }

  // Whether a thinned lane still plays at this step of its bar: the beat only (and a half-time snare on three).
  function thinnedOn(key, inBar) {
    if (key === 'kick') return inBar === 0;
    if (key === 'snare') return inBar === 8;
    return inBar % 4 === 0;
  }

  // Plays one step of the track: the pattern's step `step` with the track's arrangement applied. `pattern` is the
  // section's pattern (playing at `bpm`). Returns the arrangement, for the display.
  function playStep(ctx, out, track, trackStep, pattern, step, time) {
    const where = at(track, trackStep);
    if (!where) return null;
    const next = track.sections[where.index + 1];
    const plan = arrangement(where, next, pattern);
    const inBar = where.into % BAR;
    // Solo and mute stay as set; a lane the section leaves out is muted on top. (Solo is folded into mute, so a
    // soloed lane the section silences doesn't let every other lane back in.)
    const soloed = LANES.some((key) => pattern.lanes[key].solo), lanes = {};
    LANES.forEach((key) => {
      const lane = pattern.lanes[key];
      const off = plan.silent.includes(key) || (plan.thin.includes(key) && !thinnedOn(key, inBar));
      lanes[key] = { ...lane, solo: false, mute: off || (soloed ? !lane.solo : !!lane.mute) };
    });
    const view = { ...pattern, lanes, party: false, volume: pattern.volume * plan.gain };
    E.playStep(ctx, out, view, step, time);
    const drums = (pattern.volume / 100) * plan.gain, spb = E.secondsPerStep(pattern);
    plan.extras.forEach((hit) => E.voices[hit.voice](ctx, out, time, drums * hit.level, hit.steps ? hit.steps * spb : hit.arg));
    return plan;
  }

  // ---------- Next track ----------

  const TITLE_A = ['Neon', 'Midnight', 'Golden', 'Electric', 'Velvet', 'Crystal', 'Solar', 'Lunar', 'Wild', 'Silver', 'Hyper', 'Deep', 'Ultra', 'Cosmic', 'Burning', 'Frozen', 'Pixel', 'Tropical', 'Shadow', 'Rapid'];
  const TITLE_B = ['Drive', 'Pulse', 'Rush', 'Signal', 'Horizon', 'Engine', 'Fever', 'Groove', 'Motion', 'Skyline', 'Runner', 'Bloom', 'Circuit', 'Wave', 'Heat', 'Echo', 'Riot', 'Mirage', 'Orbit', 'Static'];
  const title = (r) => pick(r, TITLE_A) + ' ' + pick(r, TITLE_B);

  // A new track: a genre (`genre`, or any but `avoid`), a groove for A and a contrasting one for B in the same key,
  // one kit, a tempo from the genre's range, a song shape and a title. Returns { A, B, track, genre, title }.
  function nextTrack({ genre = null, avoid = null, shape = 'club', r = Math.random } = {}) {
    const G = root.BeatGrooves, S = root.BeatSounds;
    if (!G) return null;
    const ids = Object.keys(G.GENRES);
    const genreId = genre && G.GENRES[genre] ? genre : pick(r, ids.length > 1 ? ids.filter((id) => id !== avoid) : ids);
    const style = G.GENRES[genreId];
    const bpm = Math.round(style.bpm[0] + r() * (style.bpm[1] - style.bpm[0]));
    const name = title(r);
    const A = E.expand({ bpm, swing: style.swing, volume: 80, steps: 32, lanes: {} }, 32);
    const first = G.generate(genreId, { previous: A });
    G.applyVariation(A, genreId, first);
    if (S) S.applyKit(A, pick(r, style.kits));
    A.name = name;
    // B: another groove of the genre in A's key, with a different lead for the drop.
    const B = JSON.parse(JSON.stringify(A));
    const others = style.grooves.map((_, i) => i).filter((i) => i !== first.grooveIndex);
    const second = G.generate(genreId, { previous: A, groove: others.length ? pick(r, others) : null, keepKey: true });
    G.applyVariation(B, genreId, second);
    B.sounds = G.shuffleSounds(genreId, A.sounds || {}, { minChanged: 1, skip: LANES.filter((key) => key !== 'chord' && key !== 'fx') });
    B.name = name;
    [A, B].forEach((p) => { if (S) S.dropOneShotHolds(p); });
    return { A, B, track: plan(shape, r), genre: genreId, title: name, groove: first.grooveName, keyName: first.keyName };
  }

  root.BeatTrack = { BAR, SHAPES, SECTION_NAMES, SHORT_NAMES, plan, normalize, totalBars, totalSteps, at, starts, arrangement, thinnedOn, playStep, nextTrack };
})(typeof window !== 'undefined' ? window : globalThis);
