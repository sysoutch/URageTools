# Tool design system

`shared/css/tool-ui.css` is the look of every URage tool: theme colors, fonts, icons, controls and page layouts.
A tool's own `style.css` only holds what is special about that tool.

## Head

```html
<html lang="en" data-tool-ui>
<head>
  <script src="../../shared/dashboard-theme.js"></script>
  <link rel="stylesheet" href="../../shared/css/tool-ui.css">
  <link rel="stylesheet" href="style.css">
```

`data-tool-ui` keeps the older shared stylesheets (`tool-theme.css`, `tool-components.css`, `sidebar-scrollview.css`) out.
Keep `<body data-dashboard-theme="fire">`, the bridge scripts and every `window.__urage…` hook.

## Pick one layout

- `.tool-editor` inside `.tool-app`: settings in `.tool-side`, result in `.tool-stage`. Fills the window; the settings scroll on
  their own. A second `.tool-side` after the stage makes three columns. Under 860 px the stage sticks to the top and the
  settings follow below. Structure: `.tool-side > .tool-side-scroll > .tool-section…` plus `.tool-side-foot` for the main actions;
  `.tool-stage > .tool-stage-bar + .tool-canvas`.
- `.tool-split` inside `.tool-app`: input next to output, both `.tool-panel`, fills the window. Give the text area `.tool-fill`.
- `.tool-page` (`narrow`, `wide`): one scrolling column of `.tool-panel`s.

Header: `<header class="tool-head"><div class="tool-title"><h1>…</h1><p>…</p></div><div class="tool-actions">…</div></header>`.
Inside the app and on the website the title is hidden, because the frame already shows it. Never put a control in `.tool-title`.

Finished example: `art/background-remover`.

## Building blocks

| Class | Use |
| --- | --- |
| `.primary` | The one main action of the view. `.ghost`, `.danger`, `.small`, `.icon` are the other button kinds |
| `.tool-field` | `<label class="tool-field"><span>Name <output>10%</output></span><input></label>`. Give the label a `for`, or it names the `<output>` instead of the input |
| `.tool-check`, `.tool-switch` | Checkbox with text; on/off switch |
| `.tool-grid`, `.tool-row`, `.tool-row.fill` | Small fields side by side; a row of buttons; equal widths |
| `.tool-segments` | Tabs and pick-one buttons (`.active`, `aria-selected` or `aria-pressed`) |
| `.tool-section` | Settings group in a side panel. `<details class="tool-section"><summary>…</summary><div class="tool-fields">` folds |
| `.tool-panel`, `.tool-panel-head` | A card. Never a card in a card |
| `.tool-drop` (`compact`) | `<label for="file">` with a `.visually-hidden` file input, icon, `strong`, `small` |
| `.tool-empty` | Icon, `strong`, one sentence saying what to do |
| `.tool-hint`, `.tool-status` (`data-tone="error"`/`"success"`), `.tool-badge`, `.tool-stats` | Text around the work |
| `.tool-code`, `.tool-checker`, `.tool-table-wrap > .tool-table`, `dialog.tool-dialog` | Output |
| `.wide-only` | Button text hidden under 520 px; needs an icon and `aria-label` |

Icons are Bootstrap Icons: `<i class="bi bi-download" aria-hidden="true"></i>`. No emojis or text arrows as icons.

Colors only from `--ui-*` (bg, panel, raised, hover, field, line, line-strong, text, muted, accent, accent-soft, accent-text,
on-accent, success, warning, danger), so every theme works. For a rule that only light
themes need, use `html[data-tool-light]`: `dashboard-theme.js` sets it from the colors, because the website and the app name
their themes differently. Fonts: `--ui-font`, `--ui-font-title`, `--ui-font-mono`.
Use `!important` nowhere: the shared element rules have no specificity, so one class wins.

## Words

Sentence case, plain verbs, no uppercase labels or slogans. A button says what happens ("Download PNG"). Hints only where the
control's name is not enough. Errors say what went wrong and what to do.

## Check before it is done

360, 768, 1100, 1600 and 2300 px wide, in `fire` and `light`, empty and with content: nothing cut off or sideways, the
main action visible without hunting, no dead half of the window, text 12 px or larger, keyboard focus visible, mouse wheel scrolls.
