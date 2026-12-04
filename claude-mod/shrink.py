"""Write a PNG copy of a picture small enough to send inline (under 2,000,000 bytes).

Usage: shrink.py <src> <dest>
The long side is at most 960 px, smaller again until the copy fits. A GIF gives its first frame.
Uses Pillow when installed, else the system's own tool: System.Drawing (shrink.ps1) on Windows,
sips on macOS, ImageMagick (magick or convert) on Linux.
"""
import os, shutil, subprocess, sys

LIMIT, START, FLOOR = 2_000_000, 960, 64
HERE = os.path.dirname(os.path.abspath(__file__))


def with_pillow(src, dest):
    from PIL import Image
    with Image.open(src) as im:
        im.seek(0)
        im = im.convert('RGBA' if 'A' in im.getbands() or 'transparency' in im.info else 'RGB')
        long = min(START, max(im.size))
        while True:
            scale = long / max(im.size)
            im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.LANCZOS).save(dest, 'PNG', optimize=True)
            if os.path.getsize(dest) < LIMIT or long <= FLOOR:
                return
            long = int(long * 0.75)


def with_tool(src, dest):
    if sys.platform == 'win32':
        ps = shutil.which('powershell') or shutil.which('pwsh')
        subprocess.run([ps, '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', os.path.join(HERE, 'shrink.ps1'), src, dest], check=True, capture_output=True)
        return
    if sys.platform == 'darwin' and shutil.which('sips'):
        resize = lambda long: ['sips', '-s', 'format', 'png', '-Z', str(long), src, '--out', dest]
    elif shutil.which('magick') or shutil.which('convert'):
        im = 'magick' if shutil.which('magick') else 'convert'
        resize = lambda long: [im, f'{src}[0]', '-resize', f'{long}x{long}>', f'png:{dest}']
    else:
        sys.exit('no image tool: install Pillow (pip install pillow) or ImageMagick')
    long = START
    while True:
        subprocess.run(resize(long), check=True, capture_output=True)
        if os.path.getsize(dest) < LIMIT or long <= FLOOR:
            return
        long = int(long * 0.75)


def main():
    src, dest = sys.argv[1], sys.argv[2]
    if os.path.exists(dest):
        return
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    try:
        with_pillow(src, dest)
    except ImportError:
        with_tool(src, dest)


if __name__ == '__main__':
    main()
