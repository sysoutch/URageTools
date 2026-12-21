# Beat Maker

Offline browser sequencer for sketching simple beats and musical loops inside the dashboard tools workspace.

## Features

- Compact studio with persistent transport and separate views for the sequencer, preset library, groove, automation, memories, and project files.
- Eight-track step sequencer with 8–32 steps per pattern, mouse drag painting, and keyboard navigation.
- Sixteen factory presets searchable by name, style, or tempo.
- Two patterns with optional A/B chain playback, tap tempo, and undo/redo.
- Drum and instrument lanes for quick loop construction.
- Long notes on Bass, Chord and FX: one note held over several steps instead of repeated taps. Turn on Hold (or press
  H) and drag along the lane, or tap where the note starts and then where it ends; Shift + drag works without Hold.
  Tapping any step of a long note removes it. Every bass, chord and lead sound keeps its own character while held
  (pads, organs and strings sustain; pianos, plucks and bells ring out longer but always fade, like a held key); one-shot FX like the laser play once, so Random,
  a new genre and new sounds never give them long notes.
- 8 to 18 sounds per lane (pick one in the lane's name block): 11 kicks, 10 snares, 10 hats, 8 claps, 12 basses
  (sub, acid, reese, wobble, FM, 808 glide, slap, octave, organ, 8-bit...), 18 chords and leads (grand, house and felt
  piano, clav, pad, supersaw, e-piano, house stab, brass, bells, strings, arp, synth lead, screech, 8-bit arp...), 12 percussion and 12 FX sounds.
- 44 kits that set all eight lanes at once, two to four per genre (including Piano House, Felt Keys, Stride and
  Disco Keys). Every preset starts with the kit that fits its style.
- 16 genres (house, techno, trap, lo-fi, drum & bass, UK garage, disco & funk, big room & trance, reggaeton &
  moombah, afro & amapiano, electro swing, hardstyle, synthwave, synth pop, dubstep, chiptune), each with 3 to 5
  hand-written grooves, its own keys and a pool of sounds that fit it. Pick them in Groove.
- Random rolls a new groove of the pattern's genre in a new key, varied bar by bar, and always clearly different from
  the one before (at least 30% of the hits and 8 steps change); it never touches tempo, swing, volume or length.
  Notes come in different lengths (short stabs, held pads, Charleston and pushed rhythms, chords that end where the chord changes), and each
  key is voiced differently from roll to roll (the progression may start on another chord; chords may be inverted).
  Sounds (or N) picks new sounds for every lane from the genre's pool; the Groove panel can also vary the current
  groove, pick one exactly as written, or move the beat to another key. Auto random has a matching "Genre" mode.
- Variation: each hit a little different (loudness, pitch, brightness) with accents on the beat.
- Three play modes in the deck: Loop (the pattern as written), Party (fills, breakdowns, build-ups and drops over 16
  bars; the grid shows what each bar leaves out and adds) and Track, the default.
- Track mode plays A and B as a whole song: intro, groove, build-ups with a riser and one of six styles (snare roll,
  clap roll, kick roll, tom run, stutter, strip-down), drops with an impact,
  a breakdown and an outro that fades out, with fills and crashes between parts. Grooves and drops change every four
  bars (the other pattern for a while, busy or half hats, extra percussion, double claps, stabs, no kick, a kick roll)
  and end each phrase on a different fill (toms, snare or clap roll, a stop); the deck names the current twist. Three
  lengths (Short 32 bars, Club 52 bars, Extended 96 bars), a timeline in the deck to jump to any part, and Rearrange
  for a new order and new twists.
- Filter sweeps and echo in Track mode: filter intros open up, build-ups thin out the low end until the drop brings it
  back at once, breakdowns are filtered, the outro closes as it fades, and the hits before a drop or a stop echo into
  the gap. A limiter keeps the song from clipping.
- Song editor (Song view): every part as a row with its start time, kind, length, pattern, style and a twist for each
  four bars (or Auto). Drag parts by their handle or move them with the arrows, play from any part, copy, remove and
  add parts, and reroll every style and twist at once. Edits make the song Custom and work with undo and autosave.
- Next track (deck button, the Groove view or T) makes a new song: a new genre (or the same one), tempo, key, kit,
  title and a matching B. Non-stop rolls on to a new track when a song ends. In Track mode a preset becomes a song too,
  with B a variation of it.
- Track audition, mute, solo, and independent levels.
- Four memory slots, browser autosave (Auto random's settings included), and portable JSON project files you can drop on the tool.
- Stereo WAV export of the full track (the default in Track mode, named after the track), or of 1, 2, 4, or 8 passes of
  the current pattern or A/B chain. Party mode is rendered from the start of its phrase. Auto Random evolves the live
  project during playback.
- Dashboard-aware theme styling.
- Runs locally in the browser without requiring a backend render service.

## Code

- `js/beat-engine.js`: the synth, presets and party mode. Shared with Bottlefield; keep both copies equal.
- `js/beat-sounds.js`: the extra sounds and kits, and held notes (a lane's `lengths`, in steps). Optional: without it every lane plays its Classic sound.
- `js/beat-grooves.js`: genres, their grooves, keys and sound pools, and the variation generator. Optional: without it
  Random falls back to plain dice and the genre controls hide.
- `js/beat-track.js`: Track mode: song shapes, what each part leaves out and adds, and new tracks. Optional: without it
  the deck offers Loop and Party only.
- `js/song-editor.js`: the Song view.
- `js/ui.js`, `js/deck.js`, `js/sequencer.js`: the editor and transport.
- `js/project.js`, `js/wav-export.js`: project files, edit history, and audio rendering.

## Workflow

1. Open the tool from the dashboard tools view.
2. Pick a style in Presets, or clear the pattern and toggle steps in Sequencer. Drag with a mouse to paint multiple steps, or use the arrow keys and Space on a focused step.
3. Play the song and adjust tempo, swing, sounds, and mix. Space plays or pauses unless a control was reached with the keyboard. Press S to stop, T for the next track, and Ctrl/Cmd+Z to undo an edit.
4. Export the full track or a loop to WAV, or open Project to download or load the editable JSON.

## Notes

This is intended as a lightweight composition and prototyping tool rather than a full DAW.
