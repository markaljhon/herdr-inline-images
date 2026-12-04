# herdr-inline-images

## Install

1. Claude Code: `claude plugin marketplace add aljhon-ornupia/herdr-inline-images`, then
   `claude plugin install inline-images@herdr-inline-images`.
2. Herdr: copy (or link) `herdr-mod` to `~/.config/herdr-app/mods/herdr-inline-images`, then restart Herdr.
3. Start a new Claude Code session in Herdr and ask it to show a picture.

Shows PNGs an answer links to (`![alt](C:/path/x.png)`) inside Claude Code answers, as a card with an
**Open image** button that opens the picture in a floating Herdr pane.

## Layout

| Folder | What | Loaded from |
| --- | --- | --- |
| `claude-mod/` | Claude Code mod: the inline card and the button | junction at `~/.claude/dev-mods/<session>/inline-images` (hot-reloads) |
| `herdr-mod/` | Herdr mod: native image viewer (GPUI `image()`) | junction at `~/.config/herdr-app/mods/herdr-inline-images` |

## How Open image works

1. `claude-mod/request.py` writes the picture's path to `~/.config/herdr-app/mods/herdr-inline-images/.cache/request.json`.
2. The Claude mod runs `herdr-app do mod.open --name herdr-inline-images`.
3. The Herdr mod opens as a dialog, copies the picture into `.cache/` (GPUI `image()` reads only files
   under Herdr's folder) and shows it fitted to the dialog. Esc, ✕ or a click outside closes it.

## Credits

`herdr-mod/image-03.svg`: Hugeicons "image-03" (stroke rounded), from `@hugeicons/core-free-icons`, MIT license.

## Requirements

- Python 3 (`python3`, or `python` on Windows).
- For JPG, GIF and PNGs over 2 MiB, one image tool: Pillow on any system, or the system's own
  (`System.Drawing` through `claude-mod/shrink.ps1` on Windows, `sips` on macOS, ImageMagick on Linux).
