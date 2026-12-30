import sys, os
from PIL import Image, ImageOps
src, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True)
for f in sorted(os.listdir(src)):
    if f.endswith('.png'):
        im = Image.open(f'{src}/{f}').convert('L')
        im = ImageOps.autocontrast(im, cutoff=0.5)
        im.resize((440, 660), Image.LANCZOS).save(f'{out}/{f[:-4]}.webp', quality=72, method=6)
