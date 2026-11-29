# Beat Maker

Offline browser sequencer for sketching simple beats and musical loops inside the dashboard tools workspace.

## Features

- Compact studio with persistent transport and separate views for the sequencer, preset library, groove, automation, memories, and project files.
- Eight-track step sequencer with 8–32 steps per pattern, mouse drag painting, and keyboard navigation.
- Sixteen factory presets searchable by name, style, or tempo.
- Two patterns with optional A/B chain playback, tap tempo, and undo/redo.
- Drum and instrument lanes for quick loop construction.
- Four sounds per lane (pick one in the lane's name block), and kits that set all eight at once:
  Classic, 808, Techno, Lo-fi, Live and Bass. Every preset starts with the kit that fits its style.
- Variation: each hit a little different (loudness, pitch, brightness) with accents on the beat.
- Party mode: fills, breakdowns, build-ups and drops over 16 bars; the grid shows what each bar
  leaves out and adds.
- Track audition, mute, solo, and independent levels.
- Four memory slots, browser autosave, and portable JSON project files.
- Stereo WAV export for 1, 2, 4, or 8 passes of the current pattern or A/B chain. Party mode is rendered from the start of its phrase. Auto Random evolves the live project during playback.
- Dashboard-aware theme styling.
- Runs locally in the browser without requiring a backend render service.

## Code

- `js/beat-engine.js`: the synth, presets and party mode. Shared with Bottlefield; keep both copies equal.
- `js/beat-sounds.js`: the extra sounds and kits. Optional: without it every lane plays its Classic sound.
- `js/ui.js`, `js/deck.js`, `js/sequencer.js`: the editor and transport.
- `js/project.js`, `js/wav-export.js`: project files, edit history, and audio rendering.

## Workflow

1. Open the tool from the dashboard tools view.
2. Pick a style in Presets, or clear the pattern and toggle steps in Sequencer. Drag with a mouse to paint multiple steps, or use the arrow keys and Space on a focused step.
3. Play the loop and adjust tempo, swing, sounds, and mix. Space plays or pauses when focus is outside a control. Press S to stop, and Ctrl/Cmd+Z to undo an edit.
4. Export the loop to WAV or open Project to download or load the editable JSON.

## Notes

This is intended as a lightweight composition and prototyping tool rather than a full DAW.
