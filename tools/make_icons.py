"""Home-screen icons from the baked character sheets. Run: python3 -I tools/make_icons.py"""
import json, re
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
A = ROOT / 'assets'
rects = json.loads(re.search(r'=\s*(\{.*\});?\s*$', (A / 'manifest.js').read_text(), re.S).group(1))
maddy, ivy = Image.open(A / 'maddy.png').convert('RGBA'), Image.open(A / 'ivy.png').convert('RGBA')

def crop(img, r): return img.crop((r[0], r[1], r[0] + r[2], r[1] + r[3]))
m = crop(maddy, rects['maddy']['down'][0])
c = crop(ivy, rects['ivy']['nap'][0])

def icon(size):
    im = Image.new('RGBA', (size, size), (30, 23, 20, 255))
    k = max(1, int(size * 0.62 / m.height))            # integer scale keeps pixels crisp
    ms = m.resize((m.width * k, m.height * k), Image.NEAREST)
    cs = c.resize((c.width * k, c.height * k), Image.NEAREST)
    total = ms.width + cs.width + k * 3
    x0 = (size - total) // 2
    base = int(size * 0.80)
    im.alpha_composite(ms, (x0, base - ms.height))
    im.alpha_composite(cs, (x0 + ms.width + k * 3, base - cs.height))
    return im.convert('RGB')

for s in (180, 192, 512):
    icon(s).save(A / f'icon-{s}.png', optimize=True)
print('icons ok')
