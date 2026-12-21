// =========================================================
// BEAT TRACK - a whole song out of patterns A and B
// =========================================================
// Track mode plays the two patterns as one arranged song instead of a loop: an intro that brings the drums in, the
// groove (A), a build-up with a snare roll and a riser, the drop (B) with a boom, a breakdown, a second build and drop,
// and an outro that fades out. It only decides, step by step, which lanes sound and what is added on top (crashes,
// fills, the roll); the notes still come from the patterns and the sounds from beat-engine.js, which stays shared
// with Bottlefield and unchanged.
//
// A track is { shape, seed, sections: [{ kind, bars, pattern: 'A' | 'B', style }] }; nextTrack() rolls a new one in a
// genre (beat-grooves.js) with its own kit (beat-sounds.js), tempo, key and title.
//
// Grooves and drops change every four bars (a phrase): the other pattern for a while, hats doubled, the chords
// stripped out, extra percussion, a kick roll... and each phrase ends on a different fill. The seed picks them, so a
// track plays the same every time and a new track (or Rearrange) plays differently.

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
  // About one, one and a half, and three minutes at 128 BPM.
  const SHAPES = {
    short: { label: 'Short', sections: [['intro', 2, 'A'], ['groove', 8, 'A'], ['build', 2, 'A'], ['drop', 8, 'B'], ['break', 4, 'A'], ['build', 2, 'A'], ['drop', 4, 'B'], ['outro', 2, 'B']] },
    club: { label: 'Club', sections: [['intro', 4, 'A'], ['groove', 8, 'A'], ['build', 4, 'A'], ['drop', 8, 'B'], ['break', 8, 'A'], ['build', 4, 'A'], ['drop', 12, 'B'], ['outro', 4, 'A']] },
    extended: { label: 'Extended', sections: [['intro', 8, 'A'], ['groove', 16, 'A'], ['build', 4, 'A'], ['drop', 16, 'B'], ['groove', 8, 'A'], ['break', 8, 'A'], ['build', 4, 'A'], ['drop', 16, 'B'], ['drop', 8, 'B'], ['outro', 8, 'A']] },
  };
  // The same, short enough for a four-bar part of the timeline.
  const SHORT_NAMES = { ...SECTION_NAMES, build: 'Build', break: 'Break' };
  const KINDS = Object.keys(SECTION_NAMES);
  // How an intro, a build-up, a breakdown and a drop can go; each track picks, so two tracks never go the same way.
  const STYLES = {
    intro: ['drums', 'keys', 'filter'],
    build: ['snare', 'claps', 'kick', 'toms', 'stutter', 'strip'],
    break: ['keys', 'perc', 'half'],
    drop: ['main', 'lift'],
  };
  const STYLE_NAMES = {
    drums: 'Drums first', keys: 'Keys first', filter: 'Filter opens',
    snare: 'Snare roll', claps: 'Clap roll', kick: 'Kick roll', toms: 'Tom run', stutter: 'Stutter', strip: 'Strip-down',
    perc: 'Percussion', half: 'Half-time', main: 'Main', lift: 'Lift',
  };
  // Kept for the names used before build styles: a breakdown "keys" means keys only.
  const INTRO_STYLES = STYLES.intro, BREAK_STYLES = STYLES.break;

  const pick = (r, list) => list[Math.floor(r() * list.length) % list.length];
  // A small seeded random (mulberry32): the same seed gives the same numbers.
  function seeded(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const newSeed = (r = Math.random) => Math.floor(r() * 2147483647) + 1;

  // ---------- Phrases ----------
  // What a four-bar phrase of a groove or a drop does differently. The first phrase of a part plays it straight.
  //   swap      the other pattern (same key and kit)       stripped  no chords or percussion
  //   hatsUp    hats doubled to sixteenths                  halfHats  hats on the beat only
  //   percUp    extra percussion between the beats          stabs     chords on the beat only
  //   airy      no kick for two bars, the bass on the beat  openhats  open hats on the off-beats
  //   claps     claps doubled                               kickRoll  the last bar rolls the kick into the next phrase
  const PHRASES = {
    groove: ['swap', 'stripped', 'hatsUp', 'percUp', 'halfHats', 'stabs', 'airy'],
    drop: ['swap', 'hatsUp', 'openhats', 'claps', 'percUp', 'stripped', 'kickRoll'],
  };
  const PHRASE_NAMES = {
    plain: '', swap: 'Switch', stripped: 'Stripped', hatsUp: 'Busy hats', halfHats: 'Half hats', percUp: 'Extra perc',
    stabs: 'Stabs', airy: 'No kick', openhats: 'Open hats', claps: 'Double claps', kickRoll: 'Kick roll',
  };
  // How a phrase ends: a tom fill, a snare roll, a clap roll, a stop (everything but the keys out), or nothing.
  const FILLS = ['toms', 'snare', 'claps', 'stop', 'toms', 'none'];
  const PHRASE = 4;
  // A low-pass this high is open.
  const OPEN = 18000;
  const phraseCache = new Map();
  // The phrases of one section: [{ variant, fill }] per four bars. A variant never plays twice in a row.
  function phrasesOf(track, index) {
    const section = track.sections[index];
    const key = (track.seed || 0) + ':' + index + ':' + section.kind + ':' + section.bars + ':' + (section.style || '') + ':' + (section.twists || []).join(',');
    if (phraseCache.has(key)) return phraseCache.get(key);
    const r = seeded((track.seed || 1) * 31 + index * 977 + 7);
    const pool = PHRASES[section.kind], list = [];
    for (let p = 0; p < Math.ceil(section.bars / PHRASE); p++) {
      let variant = 'plain';
      if (pool && p > 0) {
        const previous = list[p - 1].variant;
        variant = pick(r, pool.filter((v) => v !== previous && !(v === 'openhats' && section.style === 'lift')));
      }
      // A twist chosen in the song editor wins; the random pick above still runs, so the others stay as they were.
      const chosen = section.twists && section.twists[p];
      if (pool && chosen) variant = chosen;
      const fill = pool ? (variant === 'kickRoll' ? 'none' : pick(r, FILLS)) : 'toms';
      list.push({ variant, fill });
    }
    if (phraseCache.size > 400) phraseCache.clear();
    phraseCache.set(key, list);
    return list;
  }

  // A track of `shape`, the intro and breakdowns styled by `r` (Math.random by default).
  function plan(shape = 'club', r = Math.random) {
    const id = SHAPES[shape] ? shape : 'club';
    const intro = pick(r, INTRO_STYLES), brk = pick(r, BREAK_STYLES);
    let drops = 0, build = null;
    const sections = SHAPES[id].sections.map(([kind, bars, pattern]) => {
      const section = { kind, bars, pattern };
      if (kind === 'intro') section.style = intro;
      if (kind === 'break') section.style = brk;
      if (kind === 'drop' && drops++ > 0) section.style = 'lift';
      // Two build-ups never go the same way.
      if (kind === 'build') build = section.style = pick(r, STYLES.build.filter((style) => style !== build));
      return section;
    });
    return { shape: id, seed: newSeed(r), sections };
  }

  // The same parts with new styles and new twists (a new seed); twists chosen by hand and drops' lift stay.
  function restyle(track, r = Math.random) {
    let build = null;
    const sections = track.sections.map((section) => {
      const s = { ...section };
      if (section.twists) s.twists = [...section.twists];
      if (s.kind === 'intro' || s.kind === 'break') s.style = pick(r, STYLES[s.kind]);
      if (s.kind === 'build') build = s.style = pick(r, STYLES.build.filter((style) => style !== build));
      return s;
    });
    return { ...track, seed: newSeed(r), sections };
  }

  // A new part of `kind` for the song editor, with a style of its kind.
  function newSection(kind, r = Math.random) {
    const bars = { intro: 4, groove: 8, build: 4, drop: 8, break: 8, outro: 4 }[kind] || 8;
    const section = { kind, bars, pattern: kind === 'drop' ? 'B' : 'A' };
    if (STYLES[kind] && kind !== 'drop') section.style = pick(r, STYLES[kind]);
    return section;
  }

  // A track read from a saved project: only known kinds, 1-32 bars, patterns A or B; anything else gives a new plan.
  function normalize(input) {
    const fresh = plan(input && SHAPES[input.shape] ? input.shape : 'club');
    if (input && input.shape === 'custom') fresh.shape = 'custom';
    if (!input || !Array.isArray(input.sections) || !input.sections.length || input.sections.length > 24) return fresh;
    const sections = [];
    for (const s of input.sections) {
      if (!s || !KINDS.includes(s.kind) || !Number.isInteger(s.bars) || s.bars < 1 || s.bars > 32 || !['A', 'B'].includes(s.pattern)) return fresh;
      const section = { kind: s.kind, bars: s.bars, pattern: s.pattern };
      // Older tracks had no build style: they play the snare roll they always had.
      if (STYLES[s.kind] && STYLES[s.kind].includes(s.style)) section.style = s.style;
      else if (s.kind === 'build') section.style = 'snare';
      // Twists set by hand in the song editor, one per four-bar phrase ('' leaves it to the track).
      if (PHRASES[s.kind] && Array.isArray(s.twists)) {
        const twists = s.twists.slice(0, 8).map((t) => (t === 'plain' || PHRASES[s.kind].includes(t) ? t : ''));
        if (twists.some(Boolean)) section.twists = twists;
      }
      sections.push(section);
    }
    const seed = Number.isInteger(input.seed) && input.seed > 0 && input.seed < 2 ** 31 ? input.seed : fresh.seed;
    return { shape: fresh.shape, seed, sections };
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
        const into = step - start, sectionBar = Math.floor(into / BAR), phrase = Math.floor(sectionBar / PHRASE);
        const { variant, fill } = phrasesOf(track, index)[phrase];
        // The pattern this step plays: the section's, or the other one in a "swap" phrase.
        const pattern = variant === 'swap' ? (section.pattern === 'A' ? 'B' : 'A') : section.pattern;
        return { section, index, into, bar: Math.floor(step / BAR), sectionBar, startStep: start, phrase, variant, fill, pattern };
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
    // The track's filters (Hz) and its echo send (0-1), and the pattern step played (a stutter repeats one).
    let lowpass = OPEN, highpass = 20, echo = 0, step = null;
    const length = section.bars * BAR, through = into / Math.max(1, length - 1);
    switch (section.kind) {
      case 'intro': {
        const early = sectionBar < half;
        if (section.style === 'keys') silent = early ? ['kick', 'snare', 'clap', 'bass', 'hats'] : ['bass', 'snare', 'clap'];
        else if (section.style === 'filter') { silent = early ? ['bass', 'chord', 'snare', 'clap'] : ['bass']; thin = early ? ['hats'] : []; }
        else silent = early ? ['bass', 'chord', 'snare', 'clap'] : ['bass'];
        if (sectionBar === 0 && inBar === 0) extras.push({ voice: 'crash', lane: 'fx', level: 0.5 });
        // A filter intro opens from a muffled thud; keys first start a little dark.
        if (section.style === 'filter') lowpass = 250 * Math.pow(OPEN / 250, through);
        else if (section.style === 'keys') lowpass = early ? 1800 * Math.pow(OPEN / 1800, sectionBar / Math.max(1, half)) : OPEN;
        break;
      }
      case 'build': {
        silent = ['bass'];
        const pos = into, length = section.bars * BAR, quarter = length / 4, rise = pos / length;
        // The roll speeds up: quarters, eighths, sixteenths, then the last stretch on every step, getting louder.
        const gap = pos < quarter ? 4 : pos < quarter * 2 ? 2 : 1, onRoll = pos % gap === 0;
        const style = section.style || 'snare';
        if (style === 'snare' && onRoll) extras.push({ voice: 'snare', lane: 'snare', level: 0.3 + 0.55 * rise });
        // The same roll on the kit's clap, or on the kick (its own kick pattern left out).
        if (style === 'claps' && onRoll) extras.push({ lane: 'clap', level: 0.35 + 0.55 * rise });
        if (style === 'kick') { silent.push('kick'); if (onRoll) extras.push({ lane: 'kick', level: 0.45 + 0.5 * rise }); }
        // Toms climbing in pitch.
        if (style === 'toms' && onRoll) extras.push({ voice: 'tom', lane: 'perc', level: 0.5 + 0.45 * rise, arg: 95 + 230 * rise });
        // Stutter: the second half repeats the bar's first beat, then its first half beat, faster and faster.
        if (style === 'stutter' && pos >= length / 2) { step = inBar - (inBar % (pos < quarter * 3 ? 4 : 2)); if (onRoll) extras.push({ lane: 'snare', level: 0.3 + 0.4 * rise }); }
        // Strip-down: the beat falls away to the keys and the riser, and a shout ends it.
        if (style === 'strip') {
          silent = pos < length / 2 ? ['bass', 'perc'] : ['bass', 'perc', 'kick', 'snare', 'clap'];
          thin = ['hats'];
          if (sectionBar === last && inBar === 4) extras.push({ voice: 'hey', lane: 'clap', level: 0.9 });
        }
        if (pos === 0) extras.push({ voice: 'riser', lane: 'fx', level: 1, steps: length });
        // The last half bar holds its breath before the drop, its last hits echoing into it.
        if (sectionBar === last && inBar >= 8) silent = LANES.filter((key) => key !== 'fx');
        if (sectionBar === last && inBar >= 4 && inBar < 8) echo = 0.55;
        if (sectionBar < 2 && section.bars > 4 && style !== 'strip') thin = ['hats'];
        // The low end thins out as the build rises; the drop brings it back at once.
        highpass = 30 * Math.pow((style === 'strip' ? 1400 : 800) / 30, rise);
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
        // Keys breaks open up slowly from dark, percussion breaks lose their low end, half-time stays warm.
        if (section.style === 'keys') lowpass = 600 * Math.pow(6000 / 600, through);
        else if (section.style === 'perc') highpass = 260;
        else lowpass = 1800;
        break;
      case 'outro': {
        silent = sectionBar >= half ? ['bass', 'chord', 'clap', 'snare'] : ['chord'];
        // The last half of the outro fades out to silence.
        const fadeFrom = half * BAR;
        if (into >= fadeFrom) {
          const out = (into - fadeFrom) / Math.max(1, length - fadeFrom);
          gain = Math.max(0, 1 - out);
          // ...and closes its filter on the way.
          lowpass = OPEN * Math.pow(400 / OPEN, out);
        }
        if (into === 0) extras.push({ voice: 'crash', lane: 'fx', level: 0.6 });
        break;
      }
      default:
        if (into === 0 && where.index > 0) extras.push({ voice: 'crash', lane: 'fx', level: 0.6 });
    }
    // This phrase's twist (grooves and drops).
    const here = into % pattern.steps, has = (lane) => pattern.lanes[lane].steps[here];
    const barInPhrase = sectionBar % PHRASE;
    switch (where.variant) {
      case 'stripped': silent = silent.concat('chord', 'perc'); break;
      case 'halfHats': thin = thin.concat('hats'); break;
      case 'stabs': thin = thin.concat('chord'); break;
      case 'airy':
        if (barInPhrase < 2) silent = silent.concat('kick');
        thin = thin.concat('bass');
        break;
      case 'hatsUp': if (inBar % 2 === 1 && !has('hats')) extras.push({ lane: 'hats', level: inBar % 4 === 3 ? 0.55 : 0.4 }); break;
      case 'percUp': if ([3, 6, 11, 14].includes(inBar) && !has('perc')) extras.push({ lane: 'perc', level: 0.65 }); break;
      case 'openhats': if (inBar % 4 === 2 && !has('hats')) extras.push({ voice: 'openhat', lane: 'hats', level: 0.75 }); break;
      case 'claps': if ((inBar === 4 || inBar === 12 || inBar === 15) && !has('clap')) extras.push({ lane: 'clap', level: inBar === 15 ? 0.45 : 0.7 }); break;
      case 'kickRoll':
        if (barInPhrase === PHRASE - 1 && inBar >= 8 && inBar % (inBar >= 12 ? 1 : 2) === 0 && !has('kick')) extras.push({ lane: 'kick', level: 0.5 + (inBar - 8) * 0.06 });
        break;
      default:
    }
    // A fill closing every fourth bar and each section that is not followed by a build or a drop's boom. Grooves
    // and drops vary it from phrase to phrase.
    const fillHere = section.kind !== 'build' && inBar >= 12 && ((sectionBar + 1) % 4 === 0)
      && !(sectionBar === last && next && (next.kind === 'build' || next.kind === 'drop'))
      && !(section.kind === 'outro' && sectionBar >= half);
    if (fillHere) {
      const n = inBar - 12;
      if (where.fill === 'toms' || !where.fill) extras.push({ voice: 'tom', lane: 'perc', level: 0.85, arg: [200, 170, 140, 115][n] });
      else if (where.fill === 'snare') { if (!has('snare')) extras.push({ lane: 'snare', level: 0.45 + n * 0.12 }); }
      else if (where.fill === 'claps') { if (n % 2 === 1 || n === 2) { if (!has('clap')) extras.push({ lane: 'clap', level: 0.5 + n * 0.1 }); } }
      else if (where.fill === 'stop') {
        // The last beats stop; the hits before them echo into the gap.
        if (n >= 2) silent = LANES.filter((key) => key !== 'chord' && key !== 'fx');
        else echo = 0.5;
      }
    }
    // The pattern step a stutter plays instead, in the pattern's own loop.
    const playStepAt = step === null ? null : (here - inBar + step + pattern.steps) % pattern.steps;
    return { section: section.kind, variant: where.variant || 'plain', silent, thin, extras, gain, lowpass, highpass, echo, step: playStepAt };
  }

  // Whether a thinned lane still plays at this step of its bar: the beat only (and a half-time snare on three).
  function thinnedOn(key, inBar) {
    if (key === 'kick') return inBar === 0;
    if (key === 'snare') return inBar === 8;
    return inBar % 4 === 0;
  }

  // Plays one step of the track: the pattern's step `step` with the track's arrangement applied. `pattern` is the
  // section's pattern (playing at `bpm`). Returns the arrangement, for the display.
  // The track's own filters and echo, made once for each output: low-pass, then high-pass, into a limiter and the
  // output, with a send from there to a dark, fading echo. Every step of the track steers them (the arrangement's lowpass, highpass
  // and echo). Loop and Party mode don't pass through it.
  const chains = new WeakMap();
  function chainFor(ctx, out) {
    let chain = chains.get(out);
    if (chain) return chain;
    const lowpass = ctx.createBiquadFilter(), highpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass'; lowpass.frequency.value = OPEN; lowpass.Q.value = 0.7;
    highpass.type = 'highpass'; highpass.frequency.value = 20; highpass.Q.value = 1.2;
    const send = ctx.createGain(), delay = ctx.createDelay(2), feedback = ctx.createGain(), tone = ctx.createBiquadFilter();
    send.gain.value = 0; feedback.gain.value = 0.42; tone.type = 'lowpass'; tone.frequency.value = 2600;
    // A fast limiter last: a filter peak or the echo on top of a loud hit never clips.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -4; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.001; limiter.release.value = 0.12;
    lowpass.connect(highpass); highpass.connect(limiter); limiter.connect(out);
    highpass.connect(send); send.connect(delay); delay.connect(tone); tone.connect(feedback); feedback.connect(delay); tone.connect(limiter);
    chain = { input: lowpass, lowpass, highpass, send, delay };
    chains.set(out, chain);
    return chain;
  }
  // Moves a filter or level to `value` from `time`: at once at the start of a part, smoothly within one.
  function steer(param, value, time, jump, smooth) {
    param.cancelScheduledValues(time);
    if (jump) param.setValueAtTime(value, time);
    else param.setTargetAtTime(value, time, smooth);
  }

  function playStep(ctx, out, track, trackStep, pattern, step, time) {
    const where = at(track, trackStep);
    if (!where) return null;
    const next = track.sections[where.index + 1];
    const plan = arrangement(where, next, pattern);
    const chain = chainFor(ctx, out), spb = E.secondsPerStep(pattern), jump = where.into === 0;
    steer(chain.lowpass.frequency, Math.min(plan.lowpass, ctx.sampleRate / 2 - 100), time, jump, spb * 0.6);
    steer(chain.highpass.frequency, plan.highpass, time, jump, spb * 0.6);
    steer(chain.send.gain, plan.echo, time, false, 0.01);
    chain.delay.delayTime.setValueAtTime(Math.min(1.9, spb * 3), time);
    out = chain.input;
    if (plan.step !== null) step = plan.step;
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
    const drums = (pattern.volume / 100) * plan.gain;
    plan.extras.forEach((hit) => {
      if (hit.voice) { E.voices[hit.voice](ctx, out, time, drums * hit.level, hit.steps ? hit.steps * spb : hit.arg); return; }
      // An added hit of a lane, in that lane's own sound: the step played with only that lane on.
      const lane = pattern.lanes[hit.lane];
      if (lane.mute || (soloed && !lane.solo)) return;
      const only = {};
      LANES.forEach((key) => { only[key] = key === hit.lane ? { ...lane, solo: false, volume: lane.volume * hit.level, steps: Object.assign([], lane.steps, { [step]: true }) } : { ...pattern.lanes[key], mute: true, solo: false }; });
      E.playStep(ctx, out, { ...view, lanes: only }, step, time);
    });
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

  root.BeatTrack = { BAR, SHAPES, SECTION_NAMES, SHORT_NAMES, PHRASE_NAMES, PHRASES, PHRASE, STYLES, STYLE_NAMES, KINDS, newSection, restyle, phrases: phrasesOf, plan, normalize, totalBars, totalSteps, at, starts, arrangement, thinnedOn, playStep, nextTrack };
})(typeof window !== 'undefined' ? window : globalThis);
