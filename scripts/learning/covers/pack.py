"""Packs the rendered objects and scenes for the web: cut to the object, standing on one floor line, two sizes."""
import sys, os
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
for f in sorted(os.listdir(src)):
    if not f.endswith('.png'): continue
    n = f[:-4]; dst = f'{out}/{n}.webp'
    if os.path.exists(dst) and os.path.getmtime(dst) > os.path.getmtime(f'{src}/{f}'): continue
    try: im = Image.open(f'{src}/{f}').convert('RGBA'); im.load()
    except Exception as e: print('skip', f, e); continue
    box = im.getchannel('A').point(lambda a: 255 if a > 10 else 0).getbbox()
    im = im.crop(box); w, h = im.size
    k = min(460 / w, 460 / h); im = im.resize((round(w * k), round(h * k)), Image.LANCZOS)
    c = Image.new('RGBA', (480, 480), (0, 0, 0, 0)); c.paste(im, ((480 - im.width) // 2, 470 - im.height))
    c.save(dst, quality=76, method=6, alpha_quality=88)
    c.resize((240, 240), Image.LANCZOS).save(f'{out}/{n}-s.webp', quality=76, method=6, alpha_quality=85)
