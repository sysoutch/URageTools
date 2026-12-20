# GIF Viewer

Complete fixed standalone version.

## Includes

- Open, drop or paste a GIF
- Play / pause
- Playback speed
- Back and forth playback
- First and last frame of the cut (frames count from 1)
- Visual frame strip
- Mousewheel frame scrubbing
- Left/right arrow frame navigation
- Home/end marker jumps
- `Frames` saves the selected frames as `gif_frames.zip` (`frame_0001.png`, ...)
- Guarded dashboard loading so non-GIF image payloads are ignored
- Receives converted GIF resources from Media Converter through Dashboard Send Resource
- Chunked frame decoding with a memory-based frame cap
- Sampled timeline thumbnails for large GIFs to avoid browser lockups

## Browser

Use Chrome or Edge because this uses the built-in `ImageDecoder` API.

Large GIFs are decoded progressively and may be capped before the source frame count if the estimated bitmap memory would be too high for the browser session.


## Reverse Playback

Use the `Reverse` checkbox to play the selected marker range from end to start.

Behavior:

- Normal: `start → end → start`
- Reverse: `end → start → end`
- Reverse + Pingpong: starts backward, then bounces between markers


## GIF Export

`Download GIF` now exports a new animated GIF instead of the original source file.

It respects:

- selected start/end frame markers
- playback speed
- reverse state
- back and forth playback
- transparency

The encoder is dependency-free and uses a fixed 256-color palette for standalone offline use.


## Reverse the Frames

`Reverse the frames` permanently reverses the currently loaded frame order instantly.

Unlike the old reverse playback toggle:
- playback direction remains normal
- exported GIFs use the flipped frame order directly
- speed export still works


## Add a Reversed Copy

`Add a reversed copy` duplicates the full current frame list in reverse order.

Modes:

- `After the frames`: `1 2 3 4 4 3 2 1`
- `Before the frames`: `4 3 2 1 1 2 3 4`

This changes the actual frame list, so playback and exported GIFs use the mirrored frames.

After `Reverse the frames`, adding a copy keeps the currently viewed frame selected, so it continues from the flipped order instead of snapping back to the first frame.


## GIF Export Fix

Replaced the GIF encoder with a safer standalone encoder. Files may be larger, but should be valid animated GIFs.
