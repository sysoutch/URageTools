# Billiards

![Thumbnail](thumbnail.png)

Eight-ball in the browser, against the computer or a second player on the same screen.

## Features
- Three opponent levels, or two players in turn
- Aiming line, ball in hand after a foul, and sound
- Mouse, touch and keyboard; the table stands upright on phones

## Usage
1. Drag on the table to aim.
2. Pull the cue back and let go, or set the power and press Shoot (Space).
3. Press R for a new game.

## Development
The game is written in TypeScript in `src/` and bundled to `dist/assets/billards.js`. `dist/index.html`
and `dist/assets/style.css` are edited directly.

```
npm install
npm run build
```

- `physics.ts`: balls, cushions and pockets, independent of drawing
- `rules.ts`: eight-ball turns, fouls and the end of the game
- `bot.ts`: the computer opponent
- `render.ts`: drawing the table
- `main.ts`: input, turns and the page
