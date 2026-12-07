"""Print a picture as half-block colors, for terminals that cannot draw pixels.

Usage: blocks.py <png> <cols> <rows>
Prints JSON: `rows` lines, each `cols` [top, bottom] hex colors; a cell is drawn as U+2580 (upper half
block) with the top color as foreground and the bottom one as background.
Uses Pillow when installed, else decodes the PNG itself (8-bit, non-interlaced, as shrink.py writes).
"""
import json, struct, sys, zlib


def pixels_pillow(path):
    from PIL import Image
    im = Image.open(path)
    im.seek(0)
    im = im.convert('RGBA')
    return im.width, im.height, lambda x, y: im.getpixel((x, y))


def paeth(a, b, c):
    p = a + b - c
    pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
    return a if pa <= pb and pa <= pc else b if pb <= pc else c


def pixels_png(path):
    data = open(path, 'rb').read()
    if data[:8] != b'\x89PNG\r\n\x1a\n':
        raise ValueError('not a PNG')
    pos, idat, palette, trns = 8, [], None, None
    while pos < len(data):
        n, kind = struct.unpack('>I4s', data[pos:pos + 8])
        body = data[pos + 8:pos + 8 + n]
        pos += 12 + n
        if kind == b'IHDR':
            w, h, depth, ctype, _, _, interlace = struct.unpack('>IIBBBBB', body)
        elif kind == b'PLTE':
            palette = [tuple(body[i:i + 3]) for i in range(0, len(body), 3)]
        elif kind == b'tRNS':
            trns = body
        elif kind == b'IDAT':
            idat.append(body)
        elif kind == b'IEND':
            break
    if depth != 8 or interlace:
        raise ValueError(f'unsupported PNG (bit depth {depth}, interlace {interlace})')
    bpp = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[ctype]
    raw = zlib.decompress(b''.join(idat))
    stride = w * bpp
    rows, prev, i = [], bytearray(stride), 0
    for _ in range(h):
        f = raw[i]
        line = bytearray(raw[i + 1:i + 1 + stride])
        i += 1 + stride
        if f == 1:
            for x in range(bpp, stride):
                line[x] = (line[x] + line[x - bpp]) & 255
        elif f == 2:
            line = bytearray((a + b) & 255 for a, b in zip(line, prev))
        elif f == 3:
            for x in range(stride):
                a = line[x - bpp] if x >= bpp else 0
                line[x] = (line[x] + ((a + prev[x]) >> 1)) & 255
        elif f == 4:
            for x in range(stride):
                if x >= bpp:
                    line[x] = (line[x] + paeth(line[x - bpp], prev[x], prev[x - bpp])) & 255
                else:
                    line[x] = (line[x] + prev[x]) & 255
        rows.append(line)
        prev = line

    def at(x, y):
        o = x * bpp
        px = rows[y][o:o + bpp]
        if ctype == 2:
            return (px[0], px[1], px[2], 255)
        if ctype == 6:
            return tuple(px)
        if ctype == 0:
            return (px[0], px[0], px[0], 255)
        if ctype == 4:
            return (px[0], px[0], px[0], px[1])
        k = px[0]
        alpha = trns[k] if trns and k < len(trns) else 255
        return (*palette[k], alpha)

    return w, h, at


def main():
    path, cols, rows = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
    try:
        w, h, at = pixels_pillow(path)
    except ImportError:
        w, h, at = pixels_png(path)
    tall = rows * 2

    def color(cx, cy):
        # Average 3x3 samples inside the block; transparency goes to black.
        x0, y0 = cx * w // cols, cy * h // tall
        x1, y1 = max(x0 + 1, (cx + 1) * w // cols), max(y0 + 1, (cy + 1) * h // tall)
        r = g = b = 0
        for y in (y0 + (y1 - y0) * k // 3 for k in range(3)):
            for x in (x0 + (x1 - x0) * k // 3 for k in range(3)):
                pr, pg, pb, pa = at(min(x, w - 1), min(y, h - 1))
                r += pr * pa // 255
                g += pg * pa // 255
                b += pb * pa // 255
        return '#%02x%02x%02x' % (r // 9, g // 9, b // 9)

    out = [[[color(cx, cy * 2), color(cx, cy * 2 + 1)] for cx in range(cols)] for cy in range(rows)]
    json.dump(out, sys.stdout, separators=(',', ':'))


if __name__ == '__main__':
    main()
