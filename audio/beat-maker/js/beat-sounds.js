// =========================================================
// BEAT SOUNDS - more sounds per lane (8-14 each), and kits that set all eight
// =========================================================
// Load after beat-engine.js. It registers extra voices with BeatEngine.addSounds; the engine's own voices stay the
// "Classic" sound of every lane, so a page that never loads this file (Bottlefield today) plays exactly as before.
//
// Every sound is play(ctx, out, time, level, hit): `hit` carries the step, the loop length, the pattern, party mode's
// `lift`, whether the bass is `pumped` under a kick, and the per-hit `feel` (pitch and tone multipliers near 1).
//
// Held notes: on the Bass, Chord and FX lanes a note can span several steps (`lane.lengths[step]`, in steps). The
// engine still starts it like any hit; this file makes it last. While a held note plays, osc() and envelope() below
// stretch every oscillator and envelope to the note's length (decaying towards the sound's `sustain` level, then
// releasing), so each sound keeps its own character. The engine's Classic bass and chord get held versions here too.

(function (root) {
  'use strict';

  const E = root.BeatEngine;
  if (!E || !E.addSounds) return;
  const { osc: engineOsc, envelope: engineEnvelope, noiseBurst, noise, drive, bassAt, chordAt, QUIET } = E.synth;
  const freqOf = E.noteFreq;

  // The lanes whose notes can be held over several steps.
  const HOLD_LANES = ['bass', 'chord', 'fx'];
  // How a held note ends when a sound doesn't say: a short release, and the level it decays towards while held.
  const RELEASE = 0.06, SUSTAIN = 0.7;
  // The held note being played right now: { seconds, sustain, release }, or null for an ordinary hit. Sounds play
  // synchronously, so this is set around one play() call (see holdable) and read by osc() and envelope().
  let held = null;

  // How long a lane's note at `step` is held, in seconds: 0 for an ordinary one-step hit. Never past the loop's end.
  function holdSeconds(pattern, key, step) {
    const steps = pattern && pattern.lanes && pattern.lanes[key] && pattern.lanes[key].lengths;
    const length = steps ? Math.min(Number(steps[step]) || 0, pattern.steps - step) : 0;
    return length > 1 ? length * E.secondsPerStep(pattern) : 0;
  }

  // An oscillator: as the engine makes it, kept running to the end of a held note.
  function osc(ctx, type, freq, time, length) {
    return engineOsc(ctx, type, freq, time, held ? Math.max(length, held.seconds + held.release) : length);
  }

  // An envelope: the engine's for an ordinary hit. For a held note it rises as usual, decays over its natural length
  // towards the sound's sustain level, holds there to the end of the note, then releases.
  function envelope(ctx, out, time, peak, attack, length) {
    if (!held) return engineEnvelope(ctx, out, time, peak, attack, length);
    // Struck and plucked sounds (pianos, plucks, bells) never sustain flat: held, they ring on `ring` times longer,
    // fading all the way like a held piano key, and the note's end damps whatever is left.
    if (held.ring) return engineEnvelope(ctx, out, time, peak, attack, Math.max(length, Math.min(held.seconds, length * held.ring)));
    const end = time + held.seconds;
    const top = Math.max(QUIET * 2, peak), floor = Math.max(QUIET * 2, top * held.sustain);
    const risen = Math.min(time + attack, end - 0.01);
    const settled = Math.min(risen + Math.max(length - attack, 0.01), end);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(QUIET, time);
    gain.gain.exponentialRampToValueAtTime(top, risen);
    if (settled > risen) gain.gain.exponentialRampToValueAtTime(floor, settled);
    gain.gain.setValueAtTime(floor, end);
    gain.gain.exponentialRampToValueAtTime(QUIET, end + held.release);
    gain.connect(out);
    return gain;
  }

  // Plays a sound, held when its note spans several steps: run(seconds) gets the note's length (0 for a plain hit).
  // `sound` may say its `sustain` (0-1) and `release` (seconds), or `holds: false` to stretch nothing itself: one-shots
  // like a laser ignore the length, arps read it and keep arpeggiating to the end.
  function playHeld(sound, seconds, run) {
    if (!seconds || sound.holds === false) return run(seconds);
    held = { seconds, ring: sound.ring || 0, sustain: sound.sustain != null ? sound.sustain : SUSTAIN, release: sound.release || RELEASE };
    try { return run(seconds); } finally { held = null; }
  }

  // Keeps a lane's note lengths honest after any edit: a note ends before the next one starts and before the loop
  // ends, a step that is off has no length, and lanes that can't hold notes carry none. Mutates the lane.
  function fitHolds(lane, key, limit) {
    if (!lane) return lane;
    if (!HOLD_LANES.includes(key) || !Array.isArray(lane.lengths)) { delete lane.lengths; return lane; }
    let any = false;
    lane.lengths = lane.steps.map((on, step) => {
      if (!on || step >= limit) return 0;
      let length = Math.max(1, Math.floor(Number(lane.lengths[step]) || 1));
      for (let next = step + 1; next < step + length; next++) {
        if (next >= limit || lane.steps[next]) { length = next - step; break; }
      }
      if (length > 1) any = true;
      return length > 1 ? length : 0;
    });
    if (!any) delete lane.lengths;
    return lane;
  }

  function filter(ctx, type, freq, q = 0.7) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  // A sine dropping in pitch: the body of kicks, toms and some percussion.
  function drop(ctx, out, time, from, to, fall, length, peak, through) {
    const body = osc(ctx, 'sine', from, time, length);
    body.frequency.exponentialRampToValueAtTime(to, time + fall);
    const env = envelope(ctx, out, time, peak, 0.002, length);
    if (through) { body.connect(through); through.connect(env); } else body.connect(env);
  }

  // Metallic partials (square waves at inharmonic ratios), for hats and cowbells.
  function metal(ctx, out, time, level, length, base, ratios, hp, bp) {
    const high = filter(ctx, 'highpass', hp), band = filter(ctx, 'bandpass', bp, 0.8);
    high.connect(band);
    band.connect(envelope(ctx, out, time, level, 0.001, length));
    ratios.forEach((k) => osc(ctx, 'square', base * k, time, length).connect(high));
  }

  // A noise sweep through a moving band filter.
  function sweep(ctx, out, time, level, from, to, length) {
    if (held) length = held.seconds;
    const src = ctx.createBufferSource();
    src.buffer = noise(ctx, 'long');
    const band = filter(ctx, 'bandpass', from, 2.5);
    band.frequency.exponentialRampToValueAtTime(to, time + length);
    src.connect(band);
    band.connect(envelope(ctx, out, time, level, 0.02, length));
    src.start(time, Math.random() * 0.5);
    src.stop(time + length + 0.05);
  }

  // A low-frequency wobble on an AudioParam (a filter's cutoff, an oscillator's pitch), from `time` for `length`.
  function lfo(ctx, param, rate, depth, time, length, shape = 'sine') {
    const wave = osc(ctx, shape, rate, time, length), amount = ctx.createGain();
    amount.gain.value = depth;
    wave.connect(amount);
    amount.connect(param);
  }

  // The bass note a hit plays, an octave up on lifted phrases' third sixteenth (as the classic bass does).
  function bassFreq({ step, pattern, lift }) {
    const freq = freqOf(bassAt(pattern, step));
    return lift && step % 4 === 2 ? freq * 2 : freq;
  }
  // When a bass note starts: a little late under a kick on the same step, so the kick punches through.
  const PUMP_DELAY = 0.025;
  const bassStart = (time, pumped) => time + (pumped ? PUMP_DELAY : 0);

  // The notes of the chord a hit plays.
  const chordNotes = ({ step, steps, pattern }) => chordAt(pattern, step, steps).map(freqOf);
  // One note of the chord, walking up it with the step: arps and leads.
  const arpNote = (hit, octave = 1) => { const notes = chordNotes(hit); return notes[hit.step % notes.length] * octave; };

  // A small, bright room for the gated snare: decaying stereo noise used as a reverb impulse, made once per context.
  const ROOM_SECONDS = 0.7;
  // How loud the gated room plays (the convolver normalizes its impulse, so the tail needs this lift), how long the gate stays open, and how fast it shuts.
  const GATE_LEVEL = 4.5, GATE_HOLD = 0.2, GATE_CLOSE = 0.025;
  const roomCache = new WeakMap();
  function roomImpulse(ctx) {
    let buffer = roomCache.get(ctx);
    if (buffer) return buffer;
    const length = Math.floor(ctx.sampleRate * ROOM_SECONDS);
    buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2.5);
    }
    roomCache.set(ctx, buffer);
    return buffer;
  }

  // A stack of detuned oscillators through one filter: supersaws, strings, brass.
  function stack(ctx, into, freqs, type, detunes, time, length) {
    freqs.forEach((freq) => detunes.forEach((cents) => {
      const o = osc(ctx, type, freq, time, length);
      o.detune.value = cents;
      o.connect(into);
    }));
  }

  const SOUNDS = {
    kick: {
      // A long, booming sub that holds its note.
      '808': { label: '808 boom', play(ctx, out, time, level, { feel }) {
        drop(ctx, out, time, 120 * feel.pitch, 42 * feel.pitch, 0.16, 0.9, 1.1 * level, drive(ctx));
        noiseBurst(ctx, out, time, 0.12 * level, 'white', 'highpass', 2500 * feel.tone, 0.7, 0.008, 0.001);
      } },
      // Short and hard, for techno and hardstyle.
      punch: { label: 'Punch', play(ctx, out, time, level, { feel }) {
        drop(ctx, out, time, 210 * feel.pitch, 55 * feel.pitch, 0.07, 0.24, 1.15 * level, drive(ctx));
        noiseBurst(ctx, out, time, 0.5 * level, 'white', 'highpass', 2500 * feel.tone, 0.7, 0.015, 0.001);
      } },
      // Rounded and muffled, like a sampled kick on an old record.
      soft: { label: 'Lo-fi soft', play(ctx, out, time, level, { feel }) {
        drop(ctx, out, time, 110 * feel.pitch, 50 * feel.pitch, 0.1, 0.32, 0.95 * level, filter(ctx, 'lowpass', 380 * feel.tone));
      } },
    },
    snare: {
      // High and short, a tight crack.
      tight: { label: 'Tight', play(ctx, out, time, level, { feel }) {
        drop(ctx, out, time, 300 * feel.pitch, 230 * feel.pitch, 0.04, 0.08, 0.35 * level);
        noiseBurst(ctx, out, time, 0.55 * level, 'white', 'bandpass', 5200 * feel.tone, 0.9, 0.11);
      } },
      // Low and wide, with a long wash of noise.
      fat: { label: 'Fat', play(ctx, out, time, level, { feel }) {
        drop(ctx, out, time, 190 * feel.pitch, 140 * feel.pitch, 0.1, 0.2, 0.5 * level);
        noiseBurst(ctx, out, time, 0.55 * level, 'white', 'bandpass', 2200 * feel.tone, 0.5, 0.3);
        noiseBurst(ctx, out, time, 0.2 * level, 'white', 'highpass', 6000 * feel.tone, 0.7, 0.05);
      } },
      // A rimshot: a short wooden click.
      rim: { label: 'Rimshot', play(ctx, out, time, level, { feel }) {
        const click = osc(ctx, 'square', 1700 * feel.pitch, time, 0.03), band = filter(ctx, 'bandpass', 2000 * feel.tone, 4);
        click.connect(band);
        band.connect(envelope(ctx, out, time, 0.55 * level, 0.001, 0.03));
        noiseBurst(ctx, out, time, 0.3 * level, 'white', 'bandpass', 3500 * feel.tone, 1.5, 0.02);
      } },
    },
    hats: {
      // Higher and shorter than the classic hat.
      bright: { label: 'Bright', play(ctx, out, time, level, { feel }) {
        metal(ctx, out, time, 0.18 * level, 0.035 * feel.tone, 470 * feel.pitch, [2, 3, 4.16, 5.43, 6.79, 8.21], 9000 * feel.tone, 12000 * feel.tone);
      } },
      // Plain noise, darker: a dusty sampled hat.
      dusty: { label: 'Dusty', play(ctx, out, time, level, { feel }) {
        noiseBurst(ctx, out, time, 0.24 * level, 'white', 'highpass', 6000 * feel.tone, 0.7, 0.05 * feel.tone);
      } },
      // A shaker: a soft attack and a short swish.
      shaker: { label: 'Shaker', play(ctx, out, time, level, { feel }) {
        noiseBurst(ctx, out, time, 0.3 * level, 'white', 'bandpass', 6500 * feel.tone, 1.2, 0.09, 0.012);
      } },
    },
    clap: {
      // Two slaps and no echo.
      tight: { label: 'Tight', play(ctx, out, time, level, { feel }) {
        [0, 0.008].forEach((d, i) => noiseBurst(ctx, out, time + d, (i ? 0.55 : 0.4) * level, 'white', 'bandpass', 1800 * feel.tone, 1.2, i ? 0.12 : 0.015));
      } },
      // A crowd of hands: four slaps, a long tail, an echo.
      big: { label: 'Big room', play(ctx, out, time, level, { feel }) {
        [0, 0.01, 0.021, 0.033].forEach((d, i) => noiseBurst(ctx, out, time + d, (i === 3 ? 0.6 : 0.38) * level, 'white', 'bandpass', 1200 * feel.tone, 1, i === 3 ? 0.35 : 0.02));
        noiseBurst(ctx, out, time + 0.2, 0.16 * level, 'white', 'bandpass', 1300 * feel.tone, 1.1, 0.3);
      } },
      // A finger snap.
      snap: { label: 'Snap', play(ctx, out, time, level, { feel }) {
        noiseBurst(ctx, out, time, 0.6 * level, 'white', 'bandpass', 2600 * feel.tone, 3, 0.045);
        const tick = osc(ctx, 'sine', 1800 * feel.pitch, time, 0.02);
        tick.connect(envelope(ctx, out, time, 0.12 * level, 0.001, 0.02));
      } },
    },
    bass: {
      // A clean sub, longer and rounder, with a soft triangle on top for small speakers.
      sub: { label: 'Sub', play(ctx, out, time, level, { step, pattern, lift, pumped }) {
        let freq = freqOf(bassAt(pattern, step));
        if (lift && step % 4 === 2) freq *= 2;
        const start = time + (pumped ? 0.025 : 0);
        osc(ctx, 'sine', freq, start, 0.32).connect(envelope(ctx, out, start, 0.42 * level, 0.008, 0.32));
        osc(ctx, 'triangle', freq * 2, start, 0.2).connect(envelope(ctx, out, start, 0.05 * level, 0.008, 0.2));
      } },
      // A squelchy, resonant saw with a fast filter sweep.
      acid: { label: 'Acid', play(ctx, out, time, level, { step, pattern, lift, pumped, feel }) {
        let freq = freqOf(bassAt(pattern, step));
        if (lift && step % 4 === 2) freq *= 2;
        const start = time + (pumped ? 0.025 : 0), len = 0.18, lp = filter(ctx, 'lowpass', 2600 * feel.tone, 14);
        lp.frequency.setValueAtTime(2600 * feel.tone, start);
        lp.frequency.exponentialRampToValueAtTime(220, start + len * 0.6);
        const sat = drive(ctx);
        osc(ctx, 'sawtooth', freq, start, len).connect(lp);
        lp.connect(sat);
        sat.connect(envelope(ctx, out, start, 0.3 * level, 0.003, len));
      } },
      // Two detuned saws beating against each other over a sub.
      reese: { label: 'Reese', play(ctx, out, time, level, { step, pattern, lift, pumped, feel }) {
        let freq = freqOf(bassAt(pattern, step));
        if (lift && step % 4 === 2) freq *= 2;
        const start = time + (pumped ? 0.025 : 0), len = 0.3, lp = filter(ctx, 'lowpass', 850 * feel.tone, 1.5);
        lp.connect(envelope(ctx, out, start, 0.13 * level, 0.01, len));
        [-14, 14].forEach((cents) => { const saw = osc(ctx, 'sawtooth', freq, start, len); saw.detune.value = cents; saw.connect(lp); });
        osc(ctx, 'sine', freq, start, len).connect(envelope(ctx, out, start, 0.25 * level, 0.01, len));
      } },
    },
    chord: {
      // A slow, soft pad.
      pad: { label: 'Pad', play(ctx, out, time, level, { step, steps, pattern, feel }) {
        const lp = filter(ctx, 'lowpass', 1800 * feel.tone, 0.8);
        lp.connect(envelope(ctx, out, time, 0.06 * level, 0.08, 0.9));
        chordAt(pattern, step, steps).forEach((note) => [-7, 7].forEach((cents) => {
          const o = osc(ctx, 'triangle', freqOf(note), time, 0.95);
          o.detune.value = cents;
          o.connect(lp);
        }));
      } },
      // A short square pluck with one echo.
      pluck: { label: 'Pluck', play(ctx, out, time, level, { step, steps, pattern, feel, hold }) {
        const spb = 60 / pattern.bpm;
        // A held note rings on instead of echoing.
        [[0, 1], [spb * 0.75, 0.3]].slice(0, hold ? 1 : 2).forEach(([d, k]) => {
          const t = time + d, lp = filter(ctx, 'lowpass', 3200 * feel.tone, 3);
          lp.frequency.setValueAtTime(3200 * feel.tone, t);
          lp.frequency.exponentialRampToValueAtTime(400, t + 0.12);
          lp.connect(envelope(ctx, out, t, 0.09 * level * k, 0.003, 0.2));
          chordAt(pattern, step, steps).forEach((note) => osc(ctx, 'square', freqOf(note), t, 0.22).connect(lp));
        });
      } },
      // An organ: each note with its octave and twelfth.
      organ: { label: 'Organ', play(ctx, out, time, level, { step, steps, pattern }) {
        const env = envelope(ctx, out, time, 0.07 * level, 0.01, 0.32);
        chordAt(pattern, step, steps).forEach((note) => [[1, 1], [2, 0.5], [3, 0.25]].forEach(([k, g]) => {
          const part = ctx.createGain();
          part.gain.value = g;
          osc(ctx, 'sine', freqOf(note) * k, time, 0.34).connect(part);
          part.connect(env);
        }));
      } },
    },
    perc: {
      // A cowbell: two square tones through a band filter.
      cowbell: { label: 'Cowbell', play(ctx, out, time, level, { feel }) {
        metal(ctx, out, time, 0.22 * level, 0.12, 270 * feel.pitch, [2, 2.96], 400, 800 * feel.tone);
      } },
      // A woodblock, alternating two pitches.
      woodblock: { label: 'Woodblock', play(ctx, out, time, level, { step, feel }) {
        drop(ctx, out, time, (step % 2 ? 1200 : 1000) * feel.pitch, (step % 2 ? 1100 : 900) * feel.pitch, 0.02, 0.06, 0.35 * level);
        noiseBurst(ctx, out, time, 0.08 * level, 'white', 'bandpass', 3000 * feel.tone, 2, 0.01);
      } },
      // A low tom walking down with the step.
      tom: { label: 'Low tom', play(ctx, out, time, level, { step, feel }) {
        const pitch = (140 - (step % 4) * 15) * feel.pitch;
        drop(ctx, out, time, pitch * 1.6, pitch, 0.12, 0.25, 0.45 * level);
      } },
    },
    fx: {
      // A laser zapping down.
      laser: { label: 'Laser', play(ctx, out, time, level, { feel }) {
        const o = osc(ctx, 'square', 1800 * feel.pitch, time, 0.17);
        o.frequency.exponentialRampToValueAtTime(180 * feel.pitch, time + 0.15);
        const band = filter(ctx, 'bandpass', 1200 * feel.tone, 2);
        o.connect(band);
        band.connect(envelope(ctx, out, time, 0.1 * level, 0.005, 0.17));
      } },
      // A bright blip, a fifth higher on odd steps.
      blip: { label: 'Blip', play(ctx, out, time, level, { step, feel }) {
        osc(ctx, 'sine', 1320 * (step % 2 ? 1.5 : 1) * feel.pitch, time, 0.08).connect(envelope(ctx, out, time, 0.15 * level, 0.003, 0.08));
      } },
      // A whoosh of noise rising.
      sweep: { label: 'Noise sweep', play(ctx, out, time, level, { feel }) {
        sweep(ctx, out, time, 0.3 * level, 600 * feel.tone, 7000 * feel.tone, 0.35);
      } },
    },
  };

  // The second shelf: more voices per lane, so every genre has several kicks, snares, hats, basses and leads of its
  // own (beat-grooves.js says which belong to which genre).
  const MORE_SOUNDS = {
    kick: {
      // A drum machine classic: a high, fast dive with a hard click.
      '909': { label: '909', play(ctx, out, time, level, { feel }) {
        drop(ctx, out, time, 260 * feel.pitch, 52 * feel.pitch, 0.05, 0.3, 1.1 * level, drive(ctx));
        noiseBurst(ctx, out, time, 0.45 * level, 'white', 'bandpass', 4200 * feel.tone, 1.2, 0.01, 0.001);
      } },
      // Low and round, for deep house: a slow fall and no click.
      deep: { label: 'Deep', play(ctx, out, time, level, { feel }) {
        drop(ctx, out, time, 95 * feel.pitch, 40 * feel.pitch, 0.18, 0.55, 1.05 * level, filter(ctx, 'lowpass', 260 * feel.tone));
      } },
      // A rubbery kick that bends slowly, with a soft knock.
      rubber: { label: 'Rubber', play(ctx, out, time, level, { feel }) {
        drop(ctx, out, time, 140 * feel.pitch, 45 * feel.pitch, 0.24, 0.42, 1 * level);
        noiseBurst(ctx, out, time, 0.12 * level, 'pink', 'lowpass', 900 * feel.tone, 0.7, 0.03, 0.001);
      } },
      // Hardstyle: a distorted kick driven twice, with a pitched tail.
      hard: { label: 'Distorted', play(ctx, out, time, level, { feel }) {
        const body = osc(ctx, 'sine', 320 * feel.pitch, time, 0.48), first = drive(ctx), second = drive(ctx), tone = filter(ctx, 'lowpass', 2400 * feel.tone, 1.5);
        body.frequency.exponentialRampToValueAtTime(58 * feel.pitch, time + 0.06);
        body.connect(first); first.connect(second); second.connect(tone);
        tone.connect(envelope(ctx, out, time, 0.95 * level, 0.002, 0.48));
        // A saw tail under the body: the tonal "toh" of a hardstyle kick.
        const tail = osc(ctx, 'sawtooth', 62 * feel.pitch, time + 0.05, 0.35), tailLp = filter(ctx, 'lowpass', 500 * feel.tone, 2), tailDrive = drive(ctx);
        tail.connect(tailLp); tailLp.connect(tailDrive);
        tailDrive.connect(envelope(ctx, out, time + 0.05, 0.28 * level, 0.01, 0.35));
        noiseBurst(ctx, out, time, 0.5 * level, 'white', 'highpass', 3000 * feel.tone, 0.7, 0.012, 0.001);
      } },
      // Boom bap: a dusty thump with a layer of muffled noise.
      boombap: { label: 'Boom bap', play(ctx, out, time, level, { feel }) {
        drop(ctx, out, time, 130 * feel.pitch, 52 * feel.pitch, 0.08, 0.3, 1 * level, filter(ctx, 'lowpass', 700 * feel.tone));
        noiseBurst(ctx, out, time, 0.22 * level, 'pink', 'lowpass', 1400 * feel.tone, 0.8, 0.07, 0.002);
      } },
      // Minimal techno: very short, almost all click.
      click: { label: 'Clicky', play(ctx, out, time, level, { feel }) {
        drop(ctx, out, time, 180 * feel.pitch, 62 * feel.pitch, 0.03, 0.14, 0.95 * level);
        noiseBurst(ctx, out, time, 0.6 * level, 'white', 'bandpass', 5500 * feel.tone, 1.5, 0.008, 0.001);
      } },
      // An 8-bit kick: a square wave diving.
      chip: { label: '8-bit', play(ctx, out, time, level, { feel }) {
        const body = osc(ctx, 'square', 220 * feel.pitch, time, 0.16);
        body.frequency.exponentialRampToValueAtTime(38 * feel.pitch, time + 0.1);
        body.connect(envelope(ctx, out, time, 0.42 * level, 0.001, 0.15));
      } },
    },
    snare: {
      // The 909 snare: two tuned bodies and a bright hiss.
      '909': { label: '909', play(ctx, out, time, level, { feel }) {
        drop(ctx, out, time, 240 * feel.pitch, 185 * feel.pitch, 0.05, 0.1, 0.35 * level);
        drop(ctx, out, time, 330 * feel.pitch, 290 * feel.pitch, 0.05, 0.07, 0.2 * level);
        noiseBurst(ctx, out, time, 0.6 * level, 'white', 'highpass', 4200 * feel.tone, 0.7, 0.18);
      } },
      // Brushes on a jazz kit: a soft swish, no body.
      brush: { label: 'Brush', play(ctx, out, time, level, { feel }) {
        noiseBurst(ctx, out, time, 0.3 * level, 'white', 'bandpass', 2200 * feel.tone, 0.5, 0.2, 0.025);
        noiseBurst(ctx, out, time, 0.12 * level, 'white', 'highpass', 5000 * feel.tone, 0.7, 0.08, 0.01);
      } },
      // Trap: a tight snare stacked with a clap.
      trap: { label: 'Trap', play(ctx, out, time, level, { feel }) {
        drop(ctx, out, time, 280 * feel.pitch, 200 * feel.pitch, 0.04, 0.1, 0.32 * level);
        [0, 0.009, 0.018].forEach((d, i) => noiseBurst(ctx, out, time + d, (i === 2 ? 0.55 : 0.35) * level, 'white', 'bandpass', 2300 * feel.tone, 1.1, i === 2 ? 0.16 : 0.012));
      } },
      // Drum & bass: punchy and driven, a short body with a crack on top.
      punchy: { label: 'Punchy', play(ctx, out, time, level, { feel }) {
        drop(ctx, out, time, 250 * feel.pitch, 175 * feel.pitch, 0.04, 0.12, 0.6 * level, drive(ctx));
        noiseBurst(ctx, out, time, 0.6 * level, 'white', 'bandpass', 4200 * feel.tone, 0.8, 0.13);
      } },
      // An eighties snare through a gated reverb: a big burst that stops dead.
      // The snare is played dry, and also into a small room whose tail is held open and then shut (the gate).
      gated: { label: 'Gated', play(ctx, out, time, level, { feel }) {
        // The hit: two drum-head modes and a crack of snare wires, gathered so the room hears all of it.
        const hit = ctx.createGain();
        hit.connect(out);
        drop(ctx, hit, time, 230 * feel.pitch, 185 * feel.pitch, 0.03, 0.12, 0.45 * level);
        drop(ctx, hit, time, 360 * feel.pitch, 330 * feel.pitch, 0.02, 0.07, 0.22 * level);
        noiseBurst(ctx, hit, time, 0.5 * level, 'white', 'highpass', 1800 * feel.tone, 0.7, 0.11);
        // The room, darkened a little, then the gate: full while it blooms, shut fast after GATE_HOLD.
        const room = ctx.createConvolver(), low = filter(ctx, 'highpass', 280), high = filter(ctx, 'lowpass', 6500 * feel.tone), gate = ctx.createGain();
        room.buffer = roomImpulse(ctx);
        gate.gain.setValueAtTime(0, time);
        gate.gain.linearRampToValueAtTime(GATE_LEVEL, time + 0.01);
        gate.gain.setValueAtTime(GATE_LEVEL, time + GATE_HOLD);
        gate.gain.linearRampToValueAtTime(0, time + GATE_HOLD + GATE_CLOSE);
        hit.connect(room); room.connect(low); low.connect(high); high.connect(gate); gate.connect(out);
      } },
      // An 8-bit snare: crushed noise and a square blip.
      chip: { label: '8-bit', play(ctx, out, time, level, { feel }) {
        noiseBurst(ctx, out, time, 0.5 * level, 'white', 'lowpass', 6000 * feel.tone, 0.5, 0.12);
        osc(ctx, 'square', 330 * feel.pitch, time, 0.05).connect(envelope(ctx, out, time, 0.18 * level, 0.001, 0.05));
      } },
    },
    hats: {
      // The 909 hat: a little longer and glassier.
      '909': { label: '909', play(ctx, out, time, level, { feel }) {
        metal(ctx, out, time, 0.2 * level, 0.07 * feel.tone, 390 * feel.pitch, [2, 3, 4.16, 5.43, 6.79, 8.21], 8000 * feel.tone, 11000 * feel.tone);
      } },
      // A trap tick: very short and very high.
      tick: { label: 'Tick', play(ctx, out, time, level, { feel }) {
        noiseBurst(ctx, out, time, 0.3 * level, 'white', 'highpass', 9500 * feel.tone, 0.7, 0.022 * feel.tone, 0.001);
      } },
      // An open hat ringing on: for off-beat house and disco hats.
      open: { label: 'Open', play(ctx, out, time, level, { feel }) {
        metal(ctx, out, time, 0.16 * level, 0.26 * feel.tone, 412 * feel.pitch, [2, 3, 4.16, 5.43, 6.79, 8.21], 7000 * feel.tone, 10000 * feel.tone);
      } },
      // A ride cymbal: lower partials, a long ring and a ping.
      ride: { label: 'Ride', play(ctx, out, time, level, { feel }) {
        metal(ctx, out, time, 0.1 * level, 0.5, 300 * feel.pitch, [2, 2.76, 4.16, 5.43, 7.1], 4500 * feel.tone, 7000 * feel.tone);
        osc(ctx, 'sine', 3400 * feel.pitch, time, 0.3).connect(envelope(ctx, out, time, 0.025 * level, 0.001, 0.3));
      } },
      // A tambourine: jingles shaken twice.
      tamb: { label: 'Tambourine', play(ctx, out, time, level, { feel }) {
        [0, 0.018].forEach((d, i) => noiseBurst(ctx, out, time + d, (i ? 0.2 : 0.28) * level, 'white', 'bandpass', 8500 * feel.tone, 2.5, 0.07));
      } },
      // An 8-bit hat: a burst of bright noise, cut short.
      chip: { label: '8-bit', play(ctx, out, time, level, { feel }) {
        noiseBurst(ctx, out, time, 0.22 * level, 'white', 'highpass', 7000 * feel.tone, 0.5, 0.03);
      } },
    },
    clap: {
      // The 909 clap: brighter and snappier than the classic.
      '909': { label: '909', play(ctx, out, time, level, { feel }) {
        [0, 0.01, 0.02].forEach((d, i) => noiseBurst(ctx, out, time + d, (i === 2 ? 0.6 : 0.42) * level, 'white', 'bandpass', 1900 * feel.tone, 1.4, i === 2 ? 0.16 : 0.012));
      } },
      // A clap off an old sampler: muffled and dusty.
      dusty: { label: 'Dusty', play(ctx, out, time, level, { feel }) {
        [0, 0.012, 0.026].forEach((d, i) => noiseBurst(ctx, out, time + d, (i === 2 ? 0.5 : 0.36) * level, 'white', 'bandpass', 1000 * feel.tone, 0.9, i === 2 ? 0.2 : 0.02));
      } },
      // A clap stacked on a snare body: for big backbeats.
      stack: { label: 'Clap + snare', play(ctx, out, time, level, { feel }) {
        drop(ctx, out, time, 210 * feel.pitch, 165 * feel.pitch, 0.06, 0.12, 0.3 * level);
        [0, 0.011, 0.022].forEach((d, i) => noiseBurst(ctx, out, time + d, (i === 2 ? 0.5 : 0.36) * level, 'white', 'bandpass', 1600 * feel.tone, 1.1, i === 2 ? 0.2 : 0.015));
      } },
      // A clap in a big hall: three echoes trailing off.
      room: { label: 'Hall', play(ctx, out, time, level, { feel }) {
        [0, 0.012, 0.024].forEach((d, i) => noiseBurst(ctx, out, time + d, (i === 2 ? 0.5 : 0.36) * level, 'white', 'bandpass', 1500 * feel.tone, 1.1, i === 2 ? 0.18 : 0.015));
        [0.09, 0.19, 0.3].forEach((d, i) => noiseBurst(ctx, out, time + d, (0.18 - i * 0.05) * level, 'white', 'bandpass', 1300 * feel.tone, 1, 0.2));
      } },
    },
    bass: {
      // Dubstep: a saw through a filter wobbling with the tempo (two wobbles a beat).
      wobble: { label: 'Wobble', play(ctx, out, time, level, hit) {
        const freq = bassFreq(hit), start = bassStart(time, hit.pumped), len = 0.34, beat = 60 / hit.pattern.bpm;
        const lp = filter(ctx, 'lowpass', 500 * hit.feel.tone, 9), sat = drive(ctx);
        lfo(ctx, lp.frequency, 2 / beat, 420 * hit.feel.tone, start, len, 'triangle');
        [-8, 8].forEach((cents) => { const saw = osc(ctx, 'sawtooth', freq, start, len); saw.detune.value = cents; saw.connect(lp); });
        lp.connect(sat);
        sat.connect(envelope(ctx, out, start, 0.24 * level, 0.008, len));
        osc(ctx, 'sine', freq, start, len).connect(envelope(ctx, out, start, 0.22 * level, 0.008, len));
      } },
      // A plucked bass: short, with a bright attack.
      pluck: { label: 'Pluck', play(ctx, out, time, level, hit) {
        const freq = bassFreq(hit), start = bassStart(time, hit.pumped), lp = filter(ctx, 'lowpass', 3000 * hit.feel.tone, 4);
        lp.frequency.setValueAtTime(3000 * hit.feel.tone, start);
        lp.frequency.exponentialRampToValueAtTime(160, start + 0.09);
        osc(ctx, 'square', freq, start, 0.14).connect(lp);
        lp.connect(envelope(ctx, out, start, 0.24 * level, 0.002, 0.14));
        osc(ctx, 'sine', freq, start, 0.14).connect(envelope(ctx, out, start, 0.22 * level, 0.002, 0.14));
      } },
      // An FM bass: a sine whose pitch is shaken by another, growling as it fades.
      fm: { label: 'FM growl', play(ctx, out, time, level, hit) {
        const freq = bassFreq(hit), start = bassStart(time, hit.pumped), len = 0.24, carrier = osc(ctx, 'sine', freq, start, len);
        const mod = osc(ctx, 'sine', freq * 2, start, len), depth = ctx.createGain();
        depth.gain.setValueAtTime(freq * 3 * hit.feel.tone, start);
        depth.gain.exponentialRampToValueAtTime(freq * 0.2, start + len);
        mod.connect(depth); depth.connect(carrier.frequency);
        carrier.connect(envelope(ctx, out, start, 0.36 * level, 0.004, len));
      } },
      // A long 808 that slides up into its note.
      glide: { label: '808 glide', play(ctx, out, time, level, hit) {
        const freq = bassFreq(hit), start = bassStart(time, hit.pumped), body = osc(ctx, 'sine', freq * 0.75, start, 0.5), sat = drive(ctx);
        body.frequency.exponentialRampToValueAtTime(freq, start + 0.06);
        body.connect(sat);
        sat.connect(envelope(ctx, out, start, 0.5 * level, 0.004, 0.5));
      } },
      // An 8-bit pulse bass.
      chip: { label: '8-bit', play(ctx, out, time, level, hit) {
        const start = bassStart(time, hit.pumped);
        osc(ctx, 'square', bassFreq(hit), start, 0.16).connect(envelope(ctx, out, start, 0.14 * level, 0.002, 0.16));
        osc(ctx, 'triangle', bassFreq(hit), start, 0.16).connect(envelope(ctx, out, start, 0.24 * level, 0.002, 0.16));
      } },
      // A funky slap bass: a popped octave on the off-steps.
      slap: { label: 'Slap', play(ctx, out, time, level, hit) {
        const freq = bassFreq(hit) * (hit.step % 2 ? 2 : 1), start = bassStart(time, hit.pumped), lp = filter(ctx, 'lowpass', 4500 * hit.feel.tone, 6);
        lp.frequency.setValueAtTime(4500 * hit.feel.tone, start);
        lp.frequency.exponentialRampToValueAtTime(300, start + 0.07);
        osc(ctx, 'sawtooth', freq, start, 0.18).connect(lp);
        lp.connect(envelope(ctx, out, start, 0.24 * level, 0.001, 0.18));
        osc(ctx, 'sine', freq, start, 0.18).connect(envelope(ctx, out, start, 0.2 * level, 0.002, 0.18));
      } },
      // Disco: every other step jumps an octave.
      octave: { label: 'Octave', play(ctx, out, time, level, hit) {
        const freq = bassFreq(hit) * (hit.step % 4 === 2 ? 2 : 1), start = bassStart(time, hit.pumped), lp = filter(ctx, 'lowpass', 1600 * hit.feel.tone, 3);
        osc(ctx, 'sawtooth', freq, start, 0.16).connect(lp);
        lp.connect(envelope(ctx, out, start, 0.18 * level, 0.003, 0.16));
        osc(ctx, 'sine', freq, start, 0.16).connect(envelope(ctx, out, start, 0.26 * level, 0.003, 0.16));
      } },
      // A house organ bass: a sine and its octave, short and round.
      organ: { label: 'Organ', play(ctx, out, time, level, hit) {
        const freq = bassFreq(hit), start = bassStart(time, hit.pumped), env = envelope(ctx, out, start, 0.3 * level, 0.004, 0.2);
        osc(ctx, 'sine', freq, start, 0.2).connect(env);
        const upper = ctx.createGain();
        upper.gain.value = 0.45;
        osc(ctx, 'sine', freq * 2, start, 0.2).connect(upper);
        upper.connect(env);
      } },
    },
    chord: {
      // A supersaw: seven saws a note, wide and bright, for big rooms and trance.
      supersaw: { label: 'Supersaw', play(ctx, out, time, level, hit) {
        const lp = filter(ctx, 'lowpass', (hit.lift ? 6000 : 4200) * hit.feel.tone, 0.8);
        lp.connect(envelope(ctx, out, time, 0.035 * level, 0.008, 0.45));
        stack(ctx, lp, chordNotes(hit), 'sawtooth', [-24, -14, -6, 0, 6, 14, 24], time, 0.48);
      } },
      // An electric piano: a sine with a bell-like overtone that fades first.
      epiano: { label: 'E-piano', play(ctx, out, time, level, hit) {
        chordNotes(hit).forEach((freq) => {
          osc(ctx, 'sine', freq, time, 0.7).connect(envelope(ctx, out, time, 0.08 * level, 0.004, 0.7));
          osc(ctx, 'sine', freq * 4.02, time, 0.18).connect(envelope(ctx, out, time, 0.025 * level * hit.feel.tone, 0.002, 0.18));
        });
      } },
      // A house stab: square and saw, short, through a band filter.
      stab: { label: 'House stab', play(ctx, out, time, level, hit) {
        const band = filter(ctx, 'bandpass', 1300 * hit.feel.tone, 0.9);
        band.connect(envelope(ctx, out, time, 0.12 * level, 0.002, 0.16));
        stack(ctx, band, chordNotes(hit), 'square', [0], time, 0.18);
        stack(ctx, band, chordNotes(hit).map((f) => f * 2), 'sawtooth', [-6, 6], time, 0.18);
      } },
      // Brass: saws whose filter opens slowly, like a breath.
      brass: { label: 'Brass', play(ctx, out, time, level, hit) {
        const lp = filter(ctx, 'lowpass', 400, 1.5);
        lp.frequency.setValueAtTime(400, time);
        lp.frequency.exponentialRampToValueAtTime(2600 * hit.feel.tone, time + 0.06);
        lp.frequency.exponentialRampToValueAtTime(900, time + 0.3);
        lp.connect(envelope(ctx, out, time, 0.06 * level, 0.03, 0.32));
        stack(ctx, lp, chordNotes(hit), 'sawtooth', [-5, 5], time, 0.34);
      } },
      // Bells: a sine and an inharmonic partial, ringing out.
      bell: { label: 'Bells', play(ctx, out, time, level, hit) {
        chordNotes(hit).forEach((freq) => {
          osc(ctx, 'sine', freq * 2, time, 0.9).connect(envelope(ctx, out, time, 0.05 * level, 0.002, 0.9));
          osc(ctx, 'sine', freq * 2 * 3.5, time, 0.4).connect(envelope(ctx, out, time, 0.018 * level * hit.feel.tone, 0.002, 0.4));
        });
      } },
      // Strings: a slow swell of detuned saws.
      strings: { label: 'Strings', play(ctx, out, time, level, hit) {
        const lp = filter(ctx, 'lowpass', 2200 * hit.feel.tone, 0.7);
        lp.connect(envelope(ctx, out, time, 0.045 * level, 0.18, 1.1));
        stack(ctx, lp, chordNotes(hit), 'sawtooth', [-12, 0, 12], time, 1.15);
      } },
      // A lead arp: one note of the chord a step, up an octave, a saw pluck with an echo.
      // Held, it keeps arpeggiating up the chord every step until the note ends.
      arp: { label: 'Arp lead', holds: false, play(ctx, out, time, level, hit) {
        const spb = 60 / hit.pattern.bpm, step = E.secondsPerStep(hit.pattern);
        const plucks = hit.hold
          ? Array.from({ length: Math.max(1, Math.round(hit.hold / step)) }, (_, i) => [i * step, i ? 0.8 : 1, arpNote({ ...hit, step: hit.step + i }, 2)])
          : [[0, 1, arpNote(hit, 2)], [spb * 0.75, 0.35, arpNote(hit, 2)]];
        plucks.forEach(([d, k, freq]) => {
          const t = time + d, lp = filter(ctx, 'lowpass', 3800 * hit.feel.tone, 5);
          lp.frequency.setValueAtTime(3800 * hit.feel.tone, t);
          lp.frequency.exponentialRampToValueAtTime(500, t + 0.15);
          lp.connect(envelope(ctx, out, t, 0.11 * level * k, 0.002, 0.2));
          stack(ctx, lp, [freq], 'sawtooth', [-7, 7], t, 0.22);
        });
      } },
      // A singing mono lead: the chord's top note an octave up, with vibrato.
      lead: { label: 'Synth lead', play(ctx, out, time, level, hit) {
        const notes = chordNotes(hit), freq = notes[(hit.step >> 1) % notes.length] * 2, lp = filter(ctx, 'lowpass', 3000 * hit.feel.tone, 2);
        lp.connect(envelope(ctx, out, time, 0.09 * level, 0.015, 0.3));
        [['sawtooth', 0], ['square', 7]].forEach(([type, cents]) => {
          const o = osc(ctx, type, freq, time, 0.32);
          o.detune.value = cents;
          lfo(ctx, o.detune, 5.5, 18, time, 0.32);
          o.connect(lp);
        });
      } },
      // An 8-bit arp: one square note of the chord a step, two octaves up.
      // Held, it runs up and down the chord in 32nds to the end of the note.
      chiparp: { label: '8-bit arp', holds: false, play(ctx, out, time, level, hit) {
        const spb = 60 / hit.pattern.bpm / 4;
        Array.from({ length: hit.hold ? Math.max(2, Math.round(hit.hold / (spb / 2))) : 2 }, (_, i) => i).forEach((i) => {
          const notes = chordNotes(hit), freq = notes[(hit.step + i) % notes.length] * 2;
          osc(ctx, 'square', freq, time + i * spb / 2, spb / 2).connect(envelope(ctx, out, time + i * spb / 2, 0.16 * level, 0.001, spb / 2));
        });
      } },
      // A grand piano: each note's first partials (slightly stretched, like real strings) and a felt hammer; the high
      // partials die first.
      piano: { label: 'Grand piano', play(ctx, out, time, level, hit) {
        chordNotes(hit).forEach((freq, n) => {
          [1, 2, 3, 4, 5].forEach((k) => {
            const partial = osc(ctx, 'sine', freq * k * (1 + 0.0004 * k * k), time, 1.6 / Math.sqrt(k));
            partial.connect(envelope(ctx, out, time, (0.07 / Math.pow(k, 1.1)) * level * (n ? 0.85 : 1), 0.003, 1.5 / Math.sqrt(k)));
          });
        });
        noiseBurst(ctx, out, time, 0.05 * level, 'white', 'lowpass', 2400 * hit.feel.tone, 0.7, 0.015, 0.001);
      } },
      // A house piano: bright and short, a detuned pair with a bell on top, through a filter that closes fast.
      housepiano: { label: 'House piano', play(ctx, out, time, level, hit) {
        const lp = filter(ctx, 'lowpass', 4200 * hit.feel.tone, 1.2);
        lp.frequency.setValueAtTime(4200 * hit.feel.tone, time);
        lp.frequency.exponentialRampToValueAtTime(1300, time + 0.25);
        lp.connect(envelope(ctx, out, time, 0.09 * level, 0.002, 0.55));
        stack(ctx, lp, chordNotes(hit), 'triangle', [-6, 6], time, 0.6);
        stack(ctx, lp, chordNotes(hit).map((f) => f * 2), 'square', [0], time, 0.6);
        chordNotes(hit).forEach((freq) => osc(ctx, 'sine', freq * 4, time, 0.2).connect(envelope(ctx, out, time, 0.012 * level, 0.002, 0.2)));
      } },
      // A felt piano: soft and dark, the hammers muffled, for lo-fi and late nights.
      feltpiano: { label: 'Felt piano', play(ctx, out, time, level, hit) {
        const lp = filter(ctx, 'lowpass', 1100 * hit.feel.tone, 0.6);
        lp.connect(envelope(ctx, out, time, 0.13 * level, 0.012, 1.6));
        chordNotes(hit).forEach((freq) => [[1, 1], [2, 0.35], [3, 0.12]].forEach(([k, g]) => {
          const part = ctx.createGain();
          part.gain.value = g;
          osc(ctx, 'sine', freq * k, time, 1.7).connect(part);
          part.connect(lp);
        }));
        noiseBurst(ctx, out, time, 0.025 * level, 'white', 'lowpass', 900, 0.7, 0.03, 0.004);
      } },
      // A clavinet: a funky, nasal pluck.
      clav: { label: 'Clav', play(ctx, out, time, level, hit) {
        const band = filter(ctx, 'bandpass', 1400 * hit.feel.tone, 2.5);
        band.connect(envelope(ctx, out, time, 0.2 * level, 0.001, 0.22));
        stack(ctx, band, chordNotes(hit), 'square', [0], time, 0.24);
        stack(ctx, band, chordNotes(hit).map((f) => f * 2), 'sawtooth', [4], time, 0.24);
      } },
      // Hardstyle screech: driven saws bending up into the chord's root.
      screech: { label: 'Screech', play(ctx, out, time, level, hit) {
        const freq = chordNotes(hit)[0] * 2, sat = drive(ctx), band = filter(ctx, 'bandpass', 1800 * hit.feel.tone, 1.2);
        [-20, 0, 20].forEach((cents) => {
          const o = osc(ctx, 'sawtooth', freq * 0.89, time, 0.3);
          o.frequency.exponentialRampToValueAtTime(freq, time + 0.05);
          o.detune.value = cents;
          o.connect(sat);
        });
        sat.connect(band);
        band.connect(envelope(ctx, out, time, 0.3 * level, 0.004, 0.28));
      } },
    },
    perc: {
      // Congas: a high and a low drum, alternating.
      conga: { label: 'Congas', play(ctx, out, time, level, { step, feel }) {
        const pitch = (step % 3 ? 330 : 240) * feel.pitch;
        drop(ctx, out, time, pitch * 1.3, pitch, 0.04, 0.2, 0.34 * level);
        noiseBurst(ctx, out, time, 0.05 * level, 'white', 'bandpass', 2000 * feel.tone, 1, 0.015);
      } },
      // Bongos: higher and drier.
      bongo: { label: 'Bongos', play(ctx, out, time, level, { step, feel }) {
        const pitch = (step % 2 ? 620 : 470) * feel.pitch;
        drop(ctx, out, time, pitch * 1.25, pitch, 0.03, 0.1, 0.3 * level);
      } },
      // A clave: one hard, high wooden click.
      clave: { label: 'Clave', play(ctx, out, time, level, { feel }) {
        osc(ctx, 'sine', 2500 * feel.pitch, time, 0.05).connect(envelope(ctx, out, time, 0.3 * level, 0.001, 0.05));
      } },
      // A timbale: a ringing metal shell.
      timbale: { label: 'Timbale', play(ctx, out, time, level, { step, feel }) {
        const pitch = (step % 4 < 2 ? 520 : 680) * feel.pitch;
        drop(ctx, out, time, pitch * 1.1, pitch, 0.02, 0.25, 0.25 * level);
        metal(ctx, out, time, 0.06 * level, 0.18, pitch / 2, [2, 3.1], 900, 2400 * feel.tone);
      } },
      // A shaker, for percussion lanes that want a pulse.
      shaker: { label: 'Shaker', play(ctx, out, time, level, { feel }) {
        noiseBurst(ctx, out, time, 0.26 * level, 'white', 'bandpass', 5500 * feel.tone, 1.4, 0.07, 0.015);
      } },
      // A triangle: a high sine ringing out.
      triangle: { label: 'Triangle', play(ctx, out, time, level, { feel }) {
        osc(ctx, 'sine', 4200 * feel.pitch, time, 0.5).connect(envelope(ctx, out, time, 0.07 * level, 0.001, 0.5));
        osc(ctx, 'sine', 6900 * feel.pitch, time, 0.3).connect(envelope(ctx, out, time, 0.03 * level, 0.001, 0.3));
      } },
      // An agogo: two bells, high and low.
      agogo: { label: 'Agogo', play(ctx, out, time, level, { step, feel }) {
        metal(ctx, out, time, 0.2 * level, 0.14, (step % 2 ? 450 : 340) * feel.pitch, [2, 2.4], 500, 1100 * feel.tone);
      } },
      // An 8-bit blip.
      chip: { label: '8-bit', play(ctx, out, time, level, { step, feel }) {
        const o = osc(ctx, 'square', (step % 2 ? 880 : 660) * feel.pitch, time, 0.06);
        o.frequency.exponentialRampToValueAtTime((step % 2 ? 440 : 330) * feel.pitch, time + 0.05);
        o.connect(envelope(ctx, out, time, 0.26 * level, 0.001, 0.06));
      } },
    },
    fx: {
      // A riser: a short noise sweep climbing.
      riser: { label: 'Riser', play(ctx, out, time, level, { feel }) { sweep(ctx, out, time, 0.32 * level, 300 * feel.tone, 9000 * feel.tone, 0.6); } },
      // A downlifter: the sweep falling.
      down: { label: 'Downlifter', play(ctx, out, time, level, { feel }) { sweep(ctx, out, time, 0.3 * level, 8000 * feel.tone, 250 * feel.tone, 0.6); } },
      // Vinyl crackle: a handful of tiny pops scattered over half a second.
      vinyl: { label: 'Vinyl', play(ctx, out, time, level, { feel }) {
        for (let i = 0; i < 7; i++) noiseBurst(ctx, out, time + Math.random() * 0.45, (0.08 + Math.random() * 0.12) * level, 'white', 'highpass', 2500 * feel.tone, 0.7, 0.004, 0.0005);
        noiseBurst(ctx, out, time, 0.04 * level, 'pink', 'lowpass', 3000, 0.5, 0.5, 0.05);
      } },
      // A siren: a sine sliding up and down fast.
      siren: { label: 'Siren', play(ctx, out, time, level, { feel }) {
        const o = osc(ctx, 'sawtooth', 700 * feel.pitch, time, 0.6), lp = filter(ctx, 'lowpass', 2200, 1);
        lfo(ctx, o.frequency, 7, 250, time, 0.6, 'triangle');
        o.connect(lp);
        lp.connect(envelope(ctx, out, time, 0.06 * level, 0.03, 0.6));
      } },
      // An air horn: three saw notes blown in short bursts.
      horn: { label: 'Air horn', play(ctx, out, time, level, { feel }) {
        [0, 0.12, 0.24].forEach((d) => {
          const band = filter(ctx, 'bandpass', 1100, 0.8);
          band.connect(envelope(ctx, out, time + d, 0.09 * level, 0.01, 0.1));
          stack(ctx, band, [466 * feel.pitch, 587 * feel.pitch, 698 * feel.pitch], 'sawtooth', [-10, 10], time + d, 0.11);
        });
      } },
      // A chirp: a quick sine squeak up.
      chirp: { label: 'Chirp', play(ctx, out, time, level, { feel }) {
        const o = osc(ctx, 'sine', 2600 * feel.pitch, time, 0.07);
        o.frequency.exponentialRampToValueAtTime(5200 * feel.pitch, time + 0.06);
        o.connect(envelope(ctx, out, time, 0.1 * level, 0.002, 0.07));
      } },
      // A scratch: noise through a band filter swung back and forth.
      scratch: { label: 'Scratch', play(ctx, out, time, level, { feel }) {
        const src = ctx.createBufferSource(), band = filter(ctx, 'bandpass', 1500 * feel.tone, 4);
        src.buffer = noise(ctx, 'long');
        lfo(ctx, band.frequency, 9, 1100, time, 0.25, 'triangle');
        src.connect(band);
        band.connect(envelope(ctx, out, time, 0.4 * level, 0.005, 0.25));
        src.start(time, Math.random() * 0.5); src.stop(time + 0.3);
      } },
      // A sub drop: a boom falling away.
      subdrop: { label: 'Sub drop', play(ctx, out, time, level, { feel }) {
        drop(ctx, out, time, 120 * feel.pitch, 30 * feel.pitch, 0.6, 0.8, 0.42 * level);
      } },
    },
  };
  Object.entries(MORE_SOUNDS).forEach(([key, variants]) => Object.assign(SOUNDS[key], variants));

  // How each melodic sound behaves when its note is held: the level it settles to (`sustain`, of its peak) and how long
  // it takes to fade after the note (`release`); or, for struck and plucked sounds, `ring`: how many times longer than
  // usual it may ring out, always fading (a held piano key, never an organ); or `holds: false` for one-shots that
  // ignore the length. Pads, organs, strings and leads sustain.
  // A one-shot plays the same whatever its length (a laser, a horn): a long note on it would only look long.
  const ONE_SHOT = { holds: false, oneShot: true };
  const HOLD_SHAPES = {
    bass: { sub: { sustain: 0.85 }, acid: { sustain: 0.45 }, reese: { sustain: 0.9, release: 0.1 }, wobble: { sustain: 0.9 }, pluck: { ring: 3 },
      fm: { sustain: 0.6 }, glide: { sustain: 0.85, release: 0.1 }, chip: { sustain: 0.9 }, slap: { ring: 3 }, octave: { sustain: 0.7 }, organ: { sustain: 1 } },
    chord: { pad: { sustain: 1, release: 0.35 }, pluck: { ring: 3 }, organ: { sustain: 1, release: 0.08 }, supersaw: { sustain: 0.85, release: 0.18 },
      epiano: { ring: 2.5 }, stab: { ring: 3 }, brass: { sustain: 0.8, release: 0.12 }, bell: { ring: 2.5 },
      strings: { sustain: 1, release: 0.4 }, lead: { sustain: 0.9, release: 0.1 }, screech: { sustain: 0.8 },
      piano: { ring: 2 }, housepiano: { ring: 3 }, feltpiano: { ring: 2 }, clav: { ring: 3 } },
    fx: { laser: ONE_SHOT, blip: ONE_SHOT, sweep: { sustain: 1 }, riser: { sustain: 1 }, down: { sustain: 1 }, vinyl: ONE_SHOT,
      siren: { sustain: 1, release: 0.15 }, horn: ONE_SHOT, chirp: ONE_SHOT, scratch: ONE_SHOT, subdrop: ONE_SHOT },
  };
  Object.entries(HOLD_SHAPES).forEach(([key, shapes]) => Object.entries(shapes).forEach(([id, shape]) => {
    if (SOUNDS[key][id]) Object.assign(SOUNDS[key][id], shape);
  }));
  // Every sound on a holdable lane learns its note's length.
  HOLD_LANES.forEach((key) => Object.values(SOUNDS[key]).forEach((sound) => {
    const play = sound.play;
    sound.play = (ctx, out, time, level, hit) => playHeld(sound, holdSeconds(hit.pattern, key, hit.step), (hold) => play(ctx, out, time, level, hold ? { ...hit, hold } : hit));
  }));

  // The engine's Classic bass, chord and FX, played held: the same recipes (beat-engine.js voices) without the chord's
  // echoes, through the stretching osc() and envelope() above.
  const CLASSIC_HELD = {
    bass: { sustain: 0.75, play(ctx, out, time, level, step, steps, pattern, lift, pumped, feel) {
      let freq = freqOf(bassAt(pattern, step));
      if (lift && step % 4 === 2) freq *= 2;
      const start = bassStart(time, pumped), len = 0.2;
      osc(ctx, 'sine', freq, start, len).connect(envelope(ctx, out, start, 0.32 * level, 0.006, len));
      const lp = filter(ctx, 'lowpass', 1400 * feel.tone, 6);
      lp.frequency.setValueAtTime(1400 * feel.tone, start);
      lp.frequency.exponentialRampToValueAtTime(180, start + len * 0.8);
      osc(ctx, 'sawtooth', freq, start, len).connect(lp);
      lp.connect(envelope(ctx, out, start, 0.16 * level, 0.004, len));
    } },
    chord: { sustain: 0.6, release: 0.12, play(ctx, out, time, level, step, steps, pattern, lift, pumped, feel) {
      const lp = filter(ctx, 'lowpass', (lift ? 4200 : 2600) * feel.tone, 2);
      lp.frequency.setValueAtTime((lift ? 4200 : 2600) * feel.tone, time);
      lp.frequency.exponentialRampToValueAtTime(900, time + 0.4);
      lp.connect(envelope(ctx, out, time, 0.075 * level, 0.006, 0.38));
      chordAt(pattern, step, steps).forEach((note) => stack(ctx, lp, [freqOf(note)], 'sawtooth', [-9, 0, 9], time, 0.4));
    } },
    // The Classic zap rises over the whole held note instead of 0.14 seconds.
    fx: { sustain: 1, release: 0.08, play(ctx, out, time, level, step, steps, pattern, lift, pumped, feel) {
      const rise = held.seconds;
      const o = osc(ctx, 'sawtooth', 300 * feel.pitch, time, rise);
      o.frequency.exponentialRampToValueAtTime(1200 * feel.pitch, time + rise);
      const band = filter(ctx, 'bandpass', 1400, 3);
      band.frequency.setValueAtTime(900, time);
      band.frequency.exponentialRampToValueAtTime(2400, time + rise);
      o.connect(band);
      band.connect(envelope(ctx, out, time, 0.12 * level, 0.01, rise));
    } },
  };
  Object.entries(CLASSIC_HELD).forEach(([key, sound]) => {
    const classic = E.voices[key];
    E.voices[key] = function (ctx, out, time, level, step, steps, pattern, lift, pumped, feel = E.NO_FEEL) {
      const seconds = holdSeconds(pattern, key, step);
      if (!seconds) return classic.apply(this, arguments);
      return playHeld(sound, seconds, () => sound.play(ctx, out, time, level, step, steps, pattern, lift, pumped, feel));
    };
  });

  E.addSounds(SOUNDS);

  // Kits: one sound per lane. `variation` is the per-hit feel a kit starts with.
  const KITS = {
    Classic: { variation: 25, sounds: {} },
    '808': { variation: 30, sounds: { kick: '808', snare: 'fat', hats: 'bright', clap: 'big', bass: 'sub', chord: 'pad', perc: 'cowbell', fx: 'blip' } },
    Techno: { variation: 20, sounds: { kick: 'punch', snare: 'tight', hats: 'bright', clap: 'tight', bass: 'acid', chord: 'pluck', perc: 'woodblock', fx: 'laser' } },
    'Lo-fi': { variation: 45, sounds: { kick: 'soft', snare: 'rim', hats: 'dusty', clap: 'snap', bass: 'sub', chord: 'pad', perc: 'classic', fx: 'sweep' } },
    Live: { variation: 50, sounds: { kick: 'classic', snare: 'fat', hats: 'shaker', clap: 'tight', bass: 'classic', chord: 'organ', perc: 'tom', fx: 'sweep' } },
    Bass: { variation: 25, sounds: { kick: '808', snare: 'tight', hats: 'dusty', clap: 'tight', bass: 'reese', chord: 'pluck', perc: 'woodblock', fx: 'laser' } },
    // Genre kits (beat-grooves.js lists which genre each belongs to).
    '909 House': { variation: 20, sounds: { kick: '909', snare: '909', hats: '909', clap: '909', bass: 'organ', chord: 'stab', perc: 'shaker', fx: 'riser' } },
    'Deep House': { variation: 30, sounds: { kick: 'deep', snare: 'rim', hats: 'shaker', clap: 'dusty', bass: 'sub', chord: 'epiano', perc: 'conga', fx: 'vinyl' } },
    Warehouse: { variation: 20, sounds: { kick: 'click', snare: '909', hats: '909', clap: 'room', bass: 'fm', chord: 'bell', perc: 'clave', fx: 'scratch' } },
    'Acid Techno': { variation: 15, sounds: { kick: '909', snare: 'tight', hats: 'tick', clap: '909', bass: 'acid', chord: 'arp', perc: 'woodblock', fx: 'siren' } },
    'Trap Glide': { variation: 25, sounds: { kick: '808', snare: 'trap', hats: 'tick', clap: 'big', bass: 'glide', chord: 'bell', perc: 'clave', fx: 'horn' } },
    'Dark Trap': { variation: 25, sounds: { kick: 'punch', snare: 'trap', hats: 'tick', clap: 'stack', bass: 'glide', chord: 'strings', perc: 'triangle', fx: 'subdrop' } },
    'Boom Bap': { variation: 45, sounds: { kick: 'boombap', snare: 'fat', hats: 'dusty', clap: 'dusty', bass: 'pluck', chord: 'epiano', perc: 'shaker', fx: 'vinyl' } },
    'Jazz Hop': { variation: 50, sounds: { kick: 'soft', snare: 'brush', hats: 'ride', clap: 'snap', bass: 'sub', chord: 'epiano', perc: 'bongo', fx: 'vinyl' } },
    Liquid: { variation: 30, sounds: { kick: '909', snare: 'punchy', hats: 'shaker', clap: 'tight', bass: 'sub', chord: 'strings', perc: 'triangle', fx: 'riser' } },
    Neuro: { variation: 20, sounds: { kick: 'punch', snare: 'punchy', hats: 'tick', clap: 'stack', bass: 'fm', chord: 'lead', perc: 'chip', fx: 'scratch' } },
    '2-Step': { variation: 35, sounds: { kick: '909', snare: 'rim', hats: 'shaker', clap: 'tight', bass: 'organ', chord: 'stab', perc: 'clave', fx: 'chirp' } },
    'Speed Garage': { variation: 25, sounds: { kick: 'punch', snare: 'tight', hats: '909', clap: '909', bass: 'reese', chord: 'organ', perc: 'woodblock', fx: 'siren' } },
    'Studio 54': { variation: 40, sounds: { kick: 'rubber', snare: 'fat', hats: 'open', clap: 'room', bass: 'octave', chord: 'strings', perc: 'conga', fx: 'down' } },
    Funk: { variation: 50, sounds: { kick: 'boombap', snare: 'tight', hats: 'tamb', clap: 'snap', bass: 'slap', chord: 'brass', perc: 'cowbell', fx: 'scratch' } },
    Festival: { variation: 15, sounds: { kick: 'punch', snare: '909', hats: 'open', clap: 'big', bass: 'sub', chord: 'supersaw', perc: 'tom', fx: 'riser' } },
    Trance: { variation: 15, sounds: { kick: '909', snare: 'tight', hats: 'open', clap: '909', bass: 'pluck', chord: 'arp', perc: 'shaker', fx: 'down' } },
    Dembow: { variation: 30, sounds: { kick: '808', snare: 'rim', hats: 'shaker', clap: 'snap', bass: 'glide', chord: 'pluck', perc: 'timbale', fx: 'horn' } },
    Tropical: { variation: 35, sounds: { kick: 'rubber', snare: 'tight', hats: 'tamb', clap: 'tight', bass: 'pluck', chord: 'bell', perc: 'bongo', fx: 'chirp' } },
    'Afro Deep': { variation: 40, sounds: { kick: 'deep', snare: 'rim', hats: 'shaker', clap: 'dusty', bass: 'sub', chord: 'pad', perc: 'conga', fx: 'vinyl' } },
    'Log Drum': { variation: 40, sounds: { kick: 'deep', snare: 'rim', hats: 'tamb', clap: 'snap', bass: 'glide', chord: 'epiano', perc: 'agogo', fx: 'chirp' } },
    'Big Band': { variation: 50, sounds: { kick: 'boombap', snare: 'brush', hats: 'ride', clap: 'snap', bass: 'pluck', chord: 'brass', perc: 'woodblock', fx: 'scratch' } },
    'Hot Club': { variation: 55, sounds: { kick: 'soft', snare: 'brush', hats: 'ride', clap: 'room', bass: 'sub', chord: 'organ', perc: 'triangle', fx: 'vinyl' } },
    Raw: { variation: 15, sounds: { kick: 'hard', snare: 'punchy', hats: '909', clap: 'big', bass: 'fm', chord: 'screech', perc: 'tom', fx: 'horn' } },
    Euphoric: { variation: 15, sounds: { kick: 'hard', snare: '909', hats: 'open', clap: 'stack', bass: 'reese', chord: 'supersaw', perc: 'shaker', fx: 'riser' } },
    'Retro 84': { variation: 20, sounds: { kick: '909', snare: 'gated', hats: 'bright', clap: 'room', bass: 'pluck', chord: 'arp', perc: 'tom', fx: 'down' } },
    Outrun: { variation: 20, sounds: { kick: 'punch', snare: 'gated', hats: '909', clap: 'stack', bass: 'octave', chord: 'lead', perc: 'cowbell', fx: 'riser' } },
    'Electro Pop': { variation: 25, sounds: { kick: '909', snare: 'tight', hats: 'bright', clap: '909', bass: 'pluck', chord: 'stab', perc: 'clave', fx: 'blip' } },
    'Dream Pop': { variation: 35, sounds: { kick: 'soft', snare: 'gated', hats: 'shaker', clap: 'snap', bass: 'sub', chord: 'bell', perc: 'triangle', fx: 'sweep' } },
    Wobble: { variation: 20, sounds: { kick: 'punch', snare: 'punchy', hats: 'tick', clap: 'stack', bass: 'wobble', chord: 'screech', perc: 'chip', fx: 'subdrop' } },
    Riddim: { variation: 20, sounds: { kick: '808', snare: 'trap', hats: '909', clap: 'big', bass: 'fm', chord: 'lead', perc: 'clave', fx: 'siren' } },
    Dub: { variation: 35, sounds: { kick: 'deep', snare: 'rim', hats: 'shaker', clap: 'room', bass: 'wobble', chord: 'organ', perc: 'woodblock', fx: 'siren' } },
    '8-bit': { variation: 10, sounds: { kick: 'chip', snare: 'chip', hats: 'chip', clap: 'tight', bass: 'chip', chord: 'chiparp', perc: 'chip', fx: 'blip' } },
    'Game Boy': { variation: 10, sounds: { kick: 'chip', snare: 'chip', hats: 'tick', clap: 'snap', bass: 'chip', chord: 'arp', perc: 'chip', fx: 'chirp' } },
    'Piano House': { variation: 25, sounds: { kick: '909', snare: 'rim', hats: 'open', clap: '909', bass: 'organ', chord: 'housepiano', perc: 'shaker', fx: 'riser' } },
    'Felt Keys': { variation: 45, sounds: { kick: 'soft', snare: 'brush', hats: 'dusty', clap: 'snap', bass: 'sub', chord: 'feltpiano', perc: 'shaker', fx: 'vinyl' } },
    Stride: { variation: 50, sounds: { kick: 'soft', snare: 'brush', hats: 'ride', clap: 'snap', bass: 'pluck', chord: 'piano', perc: 'woodblock', fx: 'vinyl' } },
    'Disco Keys': { variation: 40, sounds: { kick: 'rubber', snare: 'tight', hats: 'open', clap: 'room', bass: 'slap', chord: 'clav', perc: 'conga', fx: 'down' } },
    Arcade: { variation: 15, sounds: { kick: 'punch', snare: 'chip', hats: 'chip', clap: 'tight', bass: 'pluck', chord: 'chiparp', perc: 'woodblock', fx: 'laser' } },
  };

  // Which kit each preset starts with.
  const PRESET_KITS = {
    'Neon Bounce': 'Classic', 'Lo-Fi Night': 'Lo-fi', 'House Starter': 'Classic', 'Trap Minimal': '808', 'Synth Drive': 'Classic',
    'Party Yacht': 'Classic', 'Disco Fever': 'Live', 'Big Room': '808', 'Drum & Bass': 'Bass', 'Reggaeton': '808',
    'UK Garage': 'Bass', 'Techno Rave': 'Techno', 'Afro House': 'Live', 'Moombahton': '808', 'Electro Swing': 'Live', 'Hardstyle': 'Techno',
  };

  // The kit whose sounds match a pattern's, or null for a mix of kits.
  function kitOf(pattern) {
    const sounds = pattern.sounds || {};
    const picked = (key) => sounds[key] || 'classic';
    return Object.keys(KITS).find((name) => E.LANES.every((key) => picked(key) === (KITS[name].sounds[key] || 'classic'))) || null;
  }

  // Puts a kit's sounds (and its per-hit feel) on a pattern.
  function applyKit(pattern, name) {
    const kit = KITS[name];
    if (!kit) return pattern;
    pattern.sounds = { ...kit.sounds };
    pattern.variation = kit.variation;
    return pattern;
  }

  // Whether a lane's sound can play a note longer than one step. Arps can (they keep running); one-shots can't.
  function canHoldSound(key, id) {
    if (!HOLD_LANES.includes(key)) return false;
    const sound = SOUNDS[key][id || 'classic'];
    return !(sound && sound.oneShot);
  }

  // Takes the long notes off lanes whose sound is a one-shot, keeping the notes as single hits. For generated
  // patterns (Random, a new genre, new sounds): a long note drawn by hand stays, whatever its sound.
  function dropOneShotHolds(pattern) {
    HOLD_LANES.forEach((key) => {
      const lane = pattern.lanes && pattern.lanes[key];
      if (lane && lane.lengths && !canHoldSound(key, pattern.sounds && pattern.sounds[key])) delete lane.lengths;
    });
    return pattern;
  }

  root.BeatSounds = { SOUNDS, KITS, PRESET_KITS, HOLD_LANES, kitOf, applyKit, fitHolds, holdSeconds, canHoldSound, dropOneShotHolds };
})(typeof window !== 'undefined' ? window : globalThis);
