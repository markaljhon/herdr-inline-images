"""Print the Herdr theme colors the native viewer saved last (herdr-mod writes them on each open)."""
import os, sys

home = os.environ.get('HERDR_APP_HOME') or os.path.join(os.path.expanduser('~'), '.config', 'herdr-app')
p = os.path.join(home, 'mods', 'herdr-inline-images', '.cache', 'theme.json')
try:
    sys.stdout.write(open(p, encoding='utf-8').read())
except OSError:
    sys.stdout.write('{}')
