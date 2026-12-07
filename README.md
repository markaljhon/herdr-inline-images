# herdr-inline-images

![Claude Code × Herdr: pictures inline in Claude Code, and full size in a native Herdr viewer](docs/hero.png)

Shows PNG, JPG and GIF pictures that Claude links to (`![alt](C:/path/x.png)`) inside its answers, as a
card with an open button that shows the picture full size in a native Herdr viewer.

Outside Herdr it works too: terminals that draw pixels (kitty, Ghostty, iTerm2 3.5+) show the picture,
others (such as Windows Terminal) show a half-block thumbnail (`claude-mod/blocks.py`), and the button opens
the system's image viewer. Set `INLINE_IMAGES=blocks` or `INLINE_IMAGES=pixels` to choose.

## Install

1. Claude Code: `claude plugin marketplace add markaljhon/herdr-inline-images`, then
   `claude plugin install inline-images@herdr-inline-images`.
2. Herdr: copy (or link) `mods/herdr-inline-images` to `~/.config/herdr-app/mods/herdr-inline-images`, then restart Herdr.
3. Start a new Claude Code session in Herdr and ask it to show a picture.

## Layout

| Folder | What | Loaded from |
| --- | --- | --- |
| `claude-mod/` | Claude Code mod: the inline card and the button | junction at `~/.claude/dev-mods/<session>/inline-images` (hot-reloads) |
| `mods/herdr-inline-images/` | Herdr mod: native image viewer (GPUI `image()`) | junction at `~/.config/herdr-app/mods/herdr-inline-images` |

## How Open image works

1. `claude-mod/request.py` writes the picture's path to `~/.config/herdr-app/mods/herdr-inline-images/.cache/request.json`.
2. The Claude mod runs `herdr-app do mod.open --name herdr-inline-images`.
3. The Herdr mod opens as a dialog, copies the picture into `.cache/` (GPUI `image()` reads only files
   under Herdr's folder) and shows it fitted to the dialog. Esc, ✕ or a click outside closes it.

## Credits

- `mods/herdr-inline-images/image-03.svg`: Hugeicons "image-03" (stroke rounded), from `@hugeicons/core-free-icons`, MIT license.
- `docs/hero.png`: the Herdr logo is Herdr's app icon, adapted from
  [herdrdev/herdr](https://github.com/herdrdev/herdr/blob/HEAD/assets/logo.svg) (Apache-2.0).

## Requirements

- Python 3 (`python3`, or `python` on Windows).
- For JPG, GIF and PNGs over 2 MiB, one image tool: Pillow on any system, or the system's own
  (`System.Drawing` through `claude-mod/shrink.ps1` on Windows, `sips` on macOS, ImageMagick on Linux).
