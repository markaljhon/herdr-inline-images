"""Leave a picture's path for the native Herdr viewer (../herdr-mod), which reads it when it opens."""
import json, os, sys

d = os.path.join(os.environ.get('HERDR_APP_HOME') or os.path.join(os.path.expanduser('~'), '.config', 'herdr-app'), 'mods', 'herdr-inline-images', '.cache')
os.makedirs(d, exist_ok=True)
with open(os.path.join(d, 'request.json'), 'w', encoding='utf-8') as f:
    json.dump({'path': sys.argv[1]}, f)
