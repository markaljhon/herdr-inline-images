import type { Register } from 'claude-code'

// Markdown images whose target is a local PNG, JPG or GIF: ![alt](C:/path/x.png), ![alt](/c/path/x.jpg),
// ![alt](out/x.gif), or the bracketed form for paths with spaces: ![alt](<C:/My Pics/x.png>).
const IMG = /!\[([^\]]*)\]\((?:<([^>\n]+\.(?:png|jpe?g|gif))>|([^)\s]+\.(?:png|jpe?g|gif)))\)/gi

// What Claude is told in every session, so pictures it shows come out as cards.
const HOW_TO_SHOW = [
  'This session draws pictures inline in the terminal.',
  'To show the user a local image (PNG, JPG or GIF), write it as a markdown image with its absolute path,',
  'for example ![screenshot](C:/Users/me/shot.png), on a line of its own and outside code blocks:',
  'it is drawn under your answer with a button that opens it larger. Do this whenever showing the picture helps,',
  'such as a screenshot you took, a chart you made or an image the user asks to see.',
].join(' ')

// A target with a URL scheme (https://, file://) is not a local file. `C:/` has no `//`, so drive paths pass.
const isUrl = (p: string) => /^[a-z][a-z0-9+.-]*:\/\//i.test(p)
const isAbsolute = (p: string) => /^(?:[a-zA-Z]:[\\/]|[\\/])/.test(p)

// Image takes up to 2 MiB of bytes inline.
const MAX_BYTES = 2 * 1024 * 1024

// Herdr's colors, as the native viewer last saw them (theme.py reads what it saved); these until then.
type HerdrTheme = { accent?: string; popover?: string; surface?: string }
const FALLBACK = { accent: '#a7b4c6', popover: '#24272d' }
let themeCache: { at: number; value: Promise<HerdrTheme> } | undefined

// Pictures already read, by path: a redraw (scroll, resize) reuses them while the file is unchanged.
type Blocks = [string, string][][]
type Picture = { png: string; cols: number; rows: number; blocks?: Blocks } | { error: string }
const pictureCache = new Map<string, { mtimeMs: number; size: number; picture: Picture }>()

// Width and height in pixels from a base64 PNG's IHDR (bytes 16-23, base64 chars 0-31).
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const pngSize = (b64: string) => {
  const bytes: number[] = []
  for (let i = 0; i + 3 < 32; i += 4) {
    const n = [0, 1, 2, 3].reduce((acc, k) => (acc << 6) | Math.max(0, B64.indexOf(b64[i + k] ?? 'A')), 0)
    bytes.push((n >> 16) & 255, (n >> 8) & 255, n & 255)
  }
  const u32 = (o: number) => (((bytes[o] ?? 0) << 24) | ((bytes[o + 1] ?? 0) << 16) | ((bytes[o + 2] ?? 0) << 8) | (bytes[o + 3] ?? 0)) >>> 0
  return { w: u32(16), h: u32(20) }
}

// Cells that hold the picture at its shape (a cell is about twice as tall as wide), at most 60 x 18.
const fitCells = ({ w, h }: { w: number; h: number }) => {
  if (!w || !h) return { cols: 60, rows: 15 }
  let cols = 60
  let rows = Math.round((cols * h) / w / 2)
  if (rows > 18) {
    rows = 18
    cols = Math.max(8, Math.round((rows * 2 * w) / h))
  }
  return { cols, rows: Math.max(1, rows) }
}

// One footer line exactly `width` wide: the file name (shortened in the middle) and the open icon at the end (Nerd Font md-open-in-new, U+F03CC).
const footer = (name: string, width: number) => {
  const room = width - 4
  const shown = name.length <= room ? name : `${name.slice(0, Math.ceil((room - 1) / 2))}…${name.slice(name.length - Math.floor((room - 1) / 2))}`
  return ` ${shown.padEnd(room)} \u{F03CC} `
}

// Git Bash style /c/Users/... to C:/Users/...
const winPath = (p: string) => p.replace(/^\/([a-zA-Z])\//, (_m, d: string) => `${d.toUpperCase()}:/`)

// Text with code taken out, so examples of the syntax are not drawn: ``` and ~~~ fences, indented
// blocks (4 spaces or a tab), and inline code of any backtick run (`x`, ``x``).
const withoutCode = (text: string) =>
  text
    .replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[^\n]*$|(?![\s\S]))/gm, '')
    .replace(/^(?: {4}|\t)[^\n]*$/gm, '')
    .replace(/(`+)[\s\S]*?\1/g, '')

// The Python to run the mod's scripts with: `python3` where it exists (macOS, Linux), else `python`.
let python: Promise<string> | undefined
const findPython = (run: (argv: string[]) => Promise<{ exitCode: number }>) =>
  (python ??= run(['python3', '-c', '']).then(r => (r.exitCode === 0 ? 'python3' : 'python')).catch(() => 'python'))

export const register: Register = on => {
  // Herdr sets HC_TERMINAL_ID in the terminals it runs; outside Herdr, Open uses the system viewer.
  let inHerdr: Promise<boolean> | undefined
  const isHerdr = (read: () => Promise<string | undefined>) => (inHerdr ??= read().then(v => !!v).catch(() => false))

  on('prompt.compose', async ($, e, next) => {
    const result = await next(e)
    return { sections: [...result.sections, { id: 'inline-images', text: HOW_TO_SHOW, scope: 'session' as const }] }
  })

  // Re-read at most every 30 s, so a theme switch shows up after the viewer has opened once.
  const herdrTheme = (run: (argv: string[]) => Promise<{ stdout: string }>, root: string): Promise<HerdrTheme> => {
    if (!themeCache || Date.now() - themeCache.at > 30_000) {
      themeCache = {
        at: Date.now(),
        value: findPython(run as never).then(py => run([py, '-I', `${root}/theme.py`])).then(r => JSON.parse(r.stdout || '{}') as HerdrTheme).catch(() => ({})),
      }
    }
    return themeCache.value
  }

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    const links = [...withoutCode(e.props.text).matchAll(IMG)]
      .map(m => ({ alt: m[1] || 'image', target: m[2] ?? m[3] ?? '' }))
      .filter(l => l.target && !isUrl(l.target))
    if (links.length === 0 || e.surface !== 'terminal') return next(e)
    const herdr = await isHerdr(() => $.env.get('HC_TERMINAL_ID'))
    // Image draws pixels only in Herdr, kitty, Ghostty and iTerm2 3.5+; elsewhere the picture is drawn
    // as half blocks (blocks.py). INLINE_IMAGES=blocks or =pixels overrides the guess.
    const mode = await $.env.get('INLINE_IMAGES').catch(() => undefined)
    const program = (await $.env.get('TERM_PROGRAM').catch(() => undefined)) ?? ''
    const pixels = mode === 'pixels' || (mode !== 'blocks' && (herdr
      || !!(await $.env.get('KITTY_WINDOW_ID').catch(() => undefined))
      || /ghostty|iTerm/i.test(program)))

    // Relative links are relative to the session's folder: made absolute here, so the card and the
    // Herdr viewer (another process, another working folder) read the same file.
    const cwd = (await $.session.cwd()).replace(/\\/g, '/').replace(/\/$/, '')
    const found = links.map(l => {
      const p = winPath(l.target)
      return { alt: l.alt, path: isAbsolute(p) ? p : `${cwd}/${p.replace(/^\.\//, '')}` }
    })

    const { Box, Text, Button, Image } = $.ui.resolve(e)
    const theme: HerdrTheme = herdr ? await herdrTheme(argv => $.process.run(argv), $.plugin.root) : {}
    // The footer at rest: accent text on the popover color. Under the pointer the terminal swaps
    // the two, so it lights as popover-colored text on the accent (a Text `hover` would light with
    // the whole message).
    const ACCENT = theme.accent ?? FALLBACK.accent
    const FOOT_BG = theme.popover ?? FALLBACK.popover

    const load = async (path: string): Promise<Picture> => {
      try {
        const st = await $.fs.stat(path, { resolve: true })
        const hit = pictureCache.get(pixels ? path : `blocks:${path}`)
        if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit.picture
        // Image takes PNG alone, at most 2 MiB inline, and Herdr's terminal draws no file sources: a JPG,
        // a GIF (its first frame) or a bigger PNG is drawn from a PNG copy (shrink.py, at most 960 px),
        // kept in the mod's .cache folder.
        let readFrom = path
        if (st.size > MAX_BYTES || !/\.png$/i.test(path)) {
          readFrom = `${$.plugin.root}/.cache/${Math.floor(st.mtimeMs)}-${st.size}.png`
          const py = await findPython(argv => $.process.run(argv))
          const shrunk = await $.process.run([py, '-I', `${$.plugin.root}/shrink.py`, path, readFrom])
          if (shrunk.exitCode !== 0) throw new Error(shrunk.stderr.trim() || 'could not shrink it')
        }
        const { base64 } = await $.fs.read(readFrom, { as: 'bytes' })
        if (base64.length * 3 / 4 > MAX_BYTES) throw new Error('larger than 2 MiB even shrunk')
        const picture: Picture = { png: base64, ...fitCells(pngSize(base64)) }
        if (!pixels) {
          const py = await findPython(argv => $.process.run(argv))
          const out = await $.process.run([py, '-I', `${$.plugin.root}/blocks.py`, readFrom, String(picture.cols), String(picture.rows)])
          if (out.exitCode !== 0) throw new Error(out.stderr.trim() || 'could not draw it as blocks')
          picture.blocks = JSON.parse(out.stdout) as Blocks
        }
        if (pixels) pictureCache.set(path, { mtimeMs: st.mtimeMs, size: st.size, picture })
        else pictureCache.set(`blocks:${path}`, { mtimeMs: st.mtimeMs, size: st.size, picture })
        return picture
      } catch (err) {
        return { error: String(err) }
      }
    }
    const pictures = await Promise.all(found.map(async f => ({ ...f, ...(await load(f.path)) })))

    // Native viewer (../mods/herdr-inline-images): leave the path in its request file, then open it as a dialog.
    const open = async (path: string) => {
      if (!herdr) {
        // Outside Herdr: hand the file to the system's own viewer.
        const win = /^[A-Za-z]:\//.test(path)
        const argv = win ? ['cmd', '/c', 'start', '', path.replace(/\//g, '\\')]
          : (await $.process.run(['uname'])).stdout.trim() === 'Darwin' ? ['open', path] : ['xdg-open', path]
        const r = await $.process.run(argv).catch(err => ({ exitCode: 1, stderr: String(err) }))
        if (r.exitCode !== 0) $.ui.toast(`inline-images: could not open ${path}`)
        return
      }
      try {
        const py = await findPython(argv => $.process.run(argv))
        const req = await $.process.run([py, '-I', `${$.plugin.root}/request.py`, path])
        if (req.exitCode !== 0) throw new Error(req.stderr || 'could not write the request')
        // mod.open toggles: when the viewer is already showing (another picture), close it first so
        // this opens it again on the new request instead of closing it.
        const status = await $.process.run(['herdr-app', 'status'])
        if (/"overlays"\s*:\s*\[[^\]]*"herdr-inline-images"/.test(status.stdout)) {
          await $.process.run(['herdr-app', 'do', 'mod.open', '--name', 'herdr-inline-images'])
        }
        const opened = await $.process.run(['herdr-app', 'do', 'mod.open', '--name', 'herdr-inline-images'])
        if (opened.exitCode !== 0 || !opened.stdout.includes('"ok"')) {
          throw new Error(opened.stderr || opened.stdout || 'Herdr did not open the viewer')
        }
      } catch (err) {
        $.ui.toast(`inline-images: ${String(err)}`)
      }
    }

    return (
      <Box flexDirection="column">
        {await next(e)}
        {pictures.map((p, i) =>
          'png' in p ? (
            // No frame: the picture, then a footer row as wide as it that is one button (file name, open icon).
            <Box key={`img-${i}`} flexDirection="column" marginLeft={2} width={p.cols}>
              {p.blocks ? (
                p.blocks.map((line, y) => (
                  <Text key={`row-${i}-${y}`}>
                    {line.map(([top, bottom], x) => (
                      <Text key={`c${x}`} color={top} backgroundColor={bottom}>{'▀'}</Text>
                    ))}
                  </Text>
                ))
              ) : (
                <Image key={`pic-${i}`} source={{ png: p.png }} columns={p.cols} rows={p.rows} alt={p.alt} />
              )}
              <Button key={`open-${i}`} plain onPress={() => void open(p.path)}>
                <Text color={ACCENT} backgroundColor={FOOT_BG}>
                  {footer(p.path.split(/[\\/]/).pop() ?? 'image', p.cols)}
                </Text>
              </Button>
            </Box>
          ) : (
            <Text key={`err-${i}`} dimColor>  inline-images: cannot read {p.path}: {p.error}</Text>
          ),
        )}
      </Box>
    )
  })
}
