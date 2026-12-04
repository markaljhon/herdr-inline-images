// herdr-inline-images: a native image viewer. The Claude Code mod (../../claude-mod) writes
// .cache/request.json ({ "path": "C:/.../x.png" }) and runs `herdr-app do mod.open --name herdr-inline-images`.
// This copies the picture into .cache (image() only reads files under Herdr's folder) and shows it,
// fitted and centered. Esc or the ✕ closes.

import { View, div, image, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, theme, readTextFile, writeTextFile, exec, appHome, checking } from "herdr";

const MOD = "mods/herdr-inline-images";
const isWindows = () => /^[A-Za-z]:/.test(appHome());

// A PowerShell single-quoted string: ' is written ''.
const q = (s) => String(s).replace(/'/g, "''");

// Copy `src` into .cache under a fresh name (image() caches by path), dropping older copies.
async function cacheImage(src) {
  const ext = (src.match(/\.[a-z0-9]+$/i)?.[0] ?? ".png").toLowerCase();
  const rel = `${MOD}/.cache/img-${Date.now()}${ext}`;
  const dir = `${appHome()}/${MOD}/.cache`, dest = `${appHome()}/${rel}`;
  const r = isWindows()
    ? await exec("powershell", ["-NoProfile", "-Command",
        `New-Item -ItemType Directory -Force -LiteralPath '${q(dir)}' | Out-Null; ` +
        `Get-ChildItem -LiteralPath '${q(dir)}' -Filter 'img-*' | Remove-Item -Force; ` +
        `Copy-Item -LiteralPath '${q(src)}' -Destination '${q(dest)}'`])
    : await exec("sh", ["-c", 'mkdir -p "$1" && rm -f "$1"/img-* && cp "$2" "$3"', "sh", dir, src, dest]);
  if (r.code !== 0) throw new Error(r.stderr || "copy failed");
  return rel;
}

// Save the live theme's colors for the Claude Code mod, which draws its cards in them. A Claude mod
// cannot read Herdr's theme, so it uses what the viewer saw last.
const THEME_KEYS = ["background", "foreground", "surface", "popover", "border", "muted", "dim", "accent", "hover", "solid", "solid_foreground"];
function exportTheme(cx) {
  const t = theme();
  const text = JSON.stringify(Object.fromEntries(THEME_KEYS.map((k) => [k, t[k] ?? null])));
  const path = `${appHome()}/${MOD}/.cache/theme.json`;
  cx.spawn(async () => {
    try {
      const old = await readTextFile(path);
      if (old !== text) await writeTextFile(path, text, old);
    } catch (e) {
      console.log(`herdr-inline-images: theme export: ${e}`);
    }
  });
}

export default class InlineImage extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    if (checking()) return;
    exportTheme(cx);
    this.handle.focus();
    this.name = "";
    this.rel = null;
    this.error = null;
    cx.spawn(async (cx) => {
      try {
        const req = JSON.parse((await readTextFile(`${appHome()}/${MOD}/.cache/request.json`)) ?? "{}");
        if (!req.path) throw new Error("no picture asked for");
        this.name = req.path.split(/[\\/]/).pop();
        this.rel = await cacheImage(req.path);
      } catch (e) {
        this.error = String(e?.message ?? e);
      }
      cx.notify();
    });
  }

  close() {
    closeOverlay(props()?.overlay);
  }

  render() {
    const t = theme();
    const btn = (id, label, onClick) =>
      div().id(id).px(8).py(2).rounded(4).text_color(t.muted).cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(onClick).child(label);
    const hint = (key, what) => h_flex().gap(4).child(div().text_color(t.muted).child(key)).child(div().text_color(t.dim).child(what));
    return v_flex()
      .id("inline-image")
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        this.close();
        cx.stop_propagation();
      })
      .size_full()
      .min_h(0)
      .rounded(8)
      .bg(t.popover)
      .text_size(12)
      .child(
        h_flex().h(36).px(12).gap(8).items_center().border_b(1).border_color(t.border)
          .child(svg(`${MOD}/image-03.svg`).size(16).flex_none().text_color(t.muted))
          .child(div().flex_1().truncate().font_semibold().text_color(t.foreground).child(this.name || "Image"))
          .child(btn("close", "✕", () => this.close())),
      )
      .child(
        div().flex_1().min_h(0).p(16).flex().items_center().justify_center()
          .child(this.rel ? image(this.rel).size_full()
            : div().text_color(this.error ? t.error ?? t.muted : t.dim).child(this.error ? `Cannot show this picture: ${this.error}` : "Loading…")),
      )
      .child(h_flex().px(12).pb(10).gap(10).child(hint("esc", "close")));
  }
}
