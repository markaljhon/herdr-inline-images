# Inline Images

When Claude Code shows a picture in a Herdr terminal, it shows the picture itself: a PNG, JPG or GIF
appears right under the answer, with a slim footer that names the file. Clicking the footer opens the
picture full size in a native Herdr dialog over the window, sharp and fitted, which Esc or ✕ closes.

![Inline Images](preview.png)

## What you see

**In the answer (drawn by Claude Code, in the terminal):**

- The picture, indented 2 columns, sized to its own shape: 60 columns wide, or narrower so it is at most
  18 rows tall (a cell counts as twice as tall as wide). No frame and no padding around it.
- Right under it, one footer row exactly as wide as the picture: a space, the file name, padding, then
  the Nerd Font icon md-open-in-new (U+F03CC) at the right edge, then a space. A long name is shortened
  in the middle with `…` (`a-very-lon…name.png`). Text is Herdr's `accent` (`#8ba4b0` in the default
  dark theme) on Herdr's `popover` (`#262424`).
- A picture that cannot be read is one dim line instead: `inline-images: cannot read <path>: <reason>`.

**The viewer (this mod, a dialog 85% of the window wide and tall):**

- Background `popover`, corners 8px, text 12px.
- Header, 36px tall, 12px side padding, 8px gaps, a 1px `border` line under it: the Hugeicons image-03
  icon (16px, `muted`), the file name (semibold, `foreground`, truncated), and a ✕ button at the right
  (`muted`, 8px by 2px padding, radius 4).
- Body: the picture, fitted into the space with 16px padding all round and centered. Before it is ready
  it says `Loading…` (`dim`); on failure `Cannot show this picture: <reason>`.
- Footer hint, 12px side and 10px bottom padding: `esc` (`muted`) then `close` (`dim`).

## How it behaves

- It shows no agent status of its own (working, blocked, done and idle are drawn by the pane as usual).
- Hovering the footer row inverts its colors (popover text on accent); hovering the picture does nothing.
- Clicking the footer row opens the viewer on that picture. Clicking it while the viewer is open on
  another picture switches to the new one.
- In the viewer, Esc or ✕ closes it; hovering ✕ gives it the `hover` background and `foreground` text.
- A 2 MB picture takes a few seconds to appear (`Loading…` until the copy is done).
- In a Herdr session Claude is told to write any local picture it shows as `![alt](absolute path)`, so
  pictures turn into cards without the person asking. Outside Herdr nothing changes.

## Built from

Two parts that talk through one file:

1. **`mods/herdr-inline-images/` (this Herdr mod).** `mod.json`:
   `{ "place": "none", "title": "Image", "overlay": { "kind": "dialog", "width": 0.85, "height": 0.85 } }`.
   No layout block and no `props` roles: it only opens as an overlay. `main.js` is one `View`:
   - `init`: `focus_handle()`; return at once under `checking()`; save the theme; read
     `${appHome()}/mods/herdr-inline-images/.cache/request.json` (`{ "path": "..." }`) with
     `readTextFile`; copy the picture to `.cache/img-<Date.now()><ext>` with `exec` (PowerShell
     `Copy-Item` on Windows, `sh -c 'mkdir -p … && rm -f …/img-* && cp …'` elsewhere), dropping older
     copies; then `cx.notify()`.
   - `render`: `v_flex` with `track_focus`, `on_key_down` for `escape` → `closeOverlay(props()?.overlay)`;
     header with `svg("mods/herdr-inline-images/image-03.svg")`; body `image(rel).size_full()`.
   - Theme export: on each open it writes `theme()` keys (`background foreground surface popover border
     muted dim accent hover solid solid_foreground`) to `.cache/theme.json` with `writeTextFile`, only
     when they changed.
   - `herdr` functions: `props, closeOverlay, theme, readTextFile, writeTextFile, exec, appHome, checking`.
     Art: `image-03.svg`, Hugeicons "image-03" stroke rounded (MIT), stroke 1.5, `currentColor`.
2. **`claude-mod/` (a Claude Code plugin, `inline-images`).** A hooks module that:
   - On `ui.render` for `AssistantMessage` finds `![alt](path)` links to `.png`, `.jpg`, `.jpeg` or
     `.gif` (also `<path with spaces>`), skipping code fences, indented code, inline code and URLs; makes
     relative paths absolute against the session folder; draws `Image` (base64 PNG) plus a `Button`
     around one `Text` row.
   - Sends JPG, GIF and PNGs over 2 MiB through `shrink.py` first: a PNG copy at most 960px on its long
     side, smaller until under 2,000,000 bytes, kept in `claude-mod/.cache/`. It uses Pillow, or else
     `System.Drawing` (`shrink.ps1`) on Windows, `sips` on macOS, ImageMagick on Linux.
   - On click runs `request.py <path>` (writes `request.json` above), checks `herdr-app status` for an
     open `herdr-inline-images` overlay (closing it first with `mod.open`, which toggles), then
     `herdr-app do mod.open --name herdr-inline-images`.
   - Reads the colors through `theme.py` (prints `theme.json`, `{}` if missing), every 30 seconds at most.
   - On `prompt.compose`, adds one `session` section telling Claude to show local pictures as markdown
     images, only when `HC_TERMINAL_ID` is set.

No `keys.json`: the mod binds no keys outside its own dialog.

## Watch out

- `image()` only reads files under Herdr's home folder, so the viewer must copy the picture into its
  own `.cache` first, under a new name each time (`image()` caches by path).
- `mod.open` toggles. Opening while the viewer is already showing closes it, so check `herdr-app status`
  (`"overlays": ["herdr-inline-images"]`) and call it twice.
- Claude Code's `Image` takes base64 PNG only, at most 2 MiB, and Herdr's terminal does not draw `file`
  sources (only the `alt` shows), so every other picture needs a shrunken PNG copy.
- `Image` cannot be clicked or hovered. The footer `Button` is the only click target, and a `Text`
  `hover` style there lights up for the whole message; rely on the Button's own inversion instead.
- A Claude Code mod cannot read Herdr's theme, so the cards use the colors the viewer last saved; until
  the viewer has opened once they use `#a7b4c6` on `#24272d`.
- Do not create the focus handle after the `checking()` return, or `herdr-app check` fails on
  `track_focus`.
- Use `appHome()` (it follows `HERDR_APP_HOME`) and quote paths for PowerShell (`'` becomes `''`).
- The Python scripts run as `python3` where it exists, else `python`. The footer icon needs a Nerd Font.
- Cards draw at most 60 x 18 cells. A GIF shows its first frame inline; the viewer plays it.

## Done when

- `herdr-app check ~/.config/herdr-app/mods/herdr-inline-images` passes.
- Writing `{"path": "<a PNG>"}` to `.cache/request.json` and running
  `herdr-app do mod.open --name herdr-inline-images` shows the picture centered in an 85% dialog, with
  the file name and image icon in the header; Esc closes it and `herdr-app status` lists no overlay.
- `.cache/theme.json` holds the current theme's colors after an open.
- In a new Claude Code session in Herdr, "show me <a JPG>" gives an answer whose picture appears under
  it with a footer naming the file; clicking the footer opens the viewer on it.
- Opening a second picture while the viewer shows the first switches the viewer to the second.
