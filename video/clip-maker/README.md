# Clip Maker

Turns gameplay recordings into finished trailers and Shorts, right in the
browser. No upload, no account, no AI, and it works offline.

![Clip Maker](thumbnail.png)

## Make a video

1. Drop your recordings and a song on the start page.
2. Pick a template (**Quick Short**, **Gameplay trailer** or **Before and
   after**), a format and a length, and type your title and call to action.
3. Press **Build video**. Clip Maker looks for loud moments in the recordings
   and cuts them to the beat of the song.
4. Change whatever you like, then **Export** an MP4.

Or start with an empty timeline and cut everything yourself.

## What it can do

- **Files:** several videos, images, songs and SRT/VTT captions by drag and
  drop, file picker, paste or Send Resource in URage Now.
- **Timeline:** video, text and music tracks with thumbnails, waveforms,
  trimming, splitting, reordering, snapping, zoom and beat marks.
- **Formats:** 9:16, 16:9 and 1:1. Each clip keeps its own framing per format:
  drag and scroll on the preview, or show the whole clip over a blurred copy.
- **Beat sync:** finds the tempo of the song. "Cut to the beat" makes new shots
  from the loudest moments, or moves your own cuts to the nearest beat. Tempo
  and first beat can be corrected in the Sound tab.
- **Text:** animated styles, imported captions, and safe areas for YouTube
  Shorts and TikTok (shown in the preview only).
- **Effects:** cuts, fades, wipes, zoom punch, shake, flash, slow zoom, and
  speed from 0.25x to 4x.
- **Sound:** volume per clip, music fades, and music that gets quieter when the
  game is loud. Fast and slow clips change pitch along with their speed.
- **Ending:** an end card with your picture, call to action and link, and a
  logo in the corner.
- **Export:** 1080p at 30 or 60 fps as MP4 where the browser can write it, else
  WebM, with expected size, progress and cancel.

Projects save by themselves in the browser, with a copy of their files, and
open again after a reload. If there is no room for the copy, Clip Maker says so
and asks for the file again next time.

Press `?` in the editor for all keyboard shortcuts.

## Browsers

Export needs WebCodecs: a current Edge, Chrome or Firefox, or URage Now itself.
Some browsers can't write H.264 or AAC; those get WebM. Which recordings open
depends on the video formats the browser can decode. The browser's private mode
forgets projects when it closes.

## Code

- `js/app.js`: what the user can do (import, build, split, save), without DOM.
- `js/engine/`: the project model, file reading, beat finder, renderer, sound
  mixer, player and exporter. The preview and the export use the same renderer
  and the same mixer, so they match.
- `js/ui/`: timeline, preview, panels, settings and dialogs.
- `js/main.js`: puts the page together; keyboard and dashboard hooks.

Reading and writing video files uses
[Mediabunny](https://mediabunny.dev) (MPL-2.0), kept in
`shared/libs/mediabunny/` with its license.

## Dashboard integration

- Uses the shared tool design system and the dashboard theme bridge.
- `window.__urageToolLoadAssetPayload()` accepts a video, sound, image or SRT
  text (`url`, `sourceUrl`, `dataUrl` or `textContent`).
- `window.__urageToolDescribeCurrentAsset()` returns the last exported video,
  or the current frame as a PNG when nothing was exported yet.
- Exposes one dashboard sidebar marker.
