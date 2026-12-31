#!/usr/bin/env python3
"""Makes apps/web/public/fonts/app and packages/contracts/src/app-fonts-data.ts (docs/appearance.md -> The font).

  pip install fonttools brotli; python3 -I scripts/app-fonts.py

Every font is an npm package with an open licence: @fontsource/<id> for browsers, and
@expo-google-fonts/<id> for phones, which need one TTF per weight. A phone's file keeps Latin,
Vietnamese, Greek, Cyrillic and Devanagari; other scripts come from the device, as on the web.
"""
import io, json, re, shutil, tarfile, urllib.request
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'apps/web/public/fonts/app'
GROUPS = {
    'simple': 'Poppins,Inter,Roboto,Open Sans,Noto Sans,Lato,Source Sans 3,Work Sans,IBM Plex Sans,Public Sans,Cabin,Karla,Mulish',
    'friendly': 'Nunito,Quicksand,Rubik,Varela Round,Comfortaa,M PLUS Rounded 1c,Baloo 2,Fredoka,Dosis,Mali',
    'modern': 'Montserrat,Raleway,DM Sans,Outfit,Manrope,Plus Jakarta Sans,Figtree,Urbanist,Sora,Space Grotesk,Josefin Sans,Exo 2,Titillium Web',
    'classic': 'Merriweather,Lora,PT Serif,Source Serif 4,Crimson Pro,Libre Baskerville,EB Garamond,Bitter,Playfair Display,Noto Serif',
    'handwriting': 'Caveat,Patrick Hand,Kalam,Comic Neue,Indie Flower,Architects Daughter,Handlee',
    'reading': 'Lexend,Atkinson Hyperlegible Next,OpenDyslexic,Andika',
    'hindi': 'Hind,Mukta,Tiro Devanagari Hindi,Anek Devanagari,Martel,Yantramanav',
    'typewriter': 'JetBrains Mono',
}
# The last one wins where two have the same letter, so Latin comes last.
SCRIPTS = ['extra', 'cyrillic-ext', 'cyrillic', 'greek-ext', 'greek', 'vietnamese', 'latin-ext', 'devanagari', 'latin']
PHONE = [(0x20, 0x24F), (0x250, 0x36F), (0x370, 0x52F), (0x900, 0x97F), (0x1CD0, 0x1CFF), (0x1E00, 0x1FFF),
         (0x2000, 0x22FF), (0x25CA, 0x25CC), (0xA8E0, 0xA8FF), (0xFB01, 0xFB02)]


def package(name):
    """The files of an npm package, or nothing when there is no such package."""
    try:
        meta = json.load(urllib.request.urlopen(f'https://registry.npmjs.org/{name.replace("/", "%2f")}/latest'))
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return {}
        raise
    with tarfile.open(fileobj=io.BytesIO(urllib.request.urlopen(meta['dist']['tarball']).read())) as t:
        return {m.name.split('/', 1)[1]: t.extractfile(m).read() for m in t if m.isfile()}


def make(item):
    group, name = item
    id = name.lower().replace(' ', '-')
    web, phone = package(f'@fontsource/{id}'), package(f'@expo-google-fonts/{id}')
    out = OUT / id
    out.mkdir(parents=True)
    out.joinpath('OFL.txt').write_bytes(web['LICENSE'])
    weights = [w for w in (400, 500) if f'files/{id}-latin-{w}-normal.woff2' in web]
    x = TTFont(io.BytesIO(web[f'files/{id}-latin-400-normal.woff2']))
    # Small letters as tall as those of Poppins (0.55 of the size), within reason.
    height = x['glyf']['x'].yMax if 'glyf' in x else x['OS/2'].sxHeight
    scale = round(min(1.25, max(0.94, 0.55 / (height / x['head'].unitsPerEm))), 2)
    faces = []
    for w in weights:
        ranges = dict(re.findall(rf'{id}-([a-z-]+)-{w}-normal\.woff2.*?unicode-range: ([^;]+);', web[f'{w}.css'].decode(), re.S))
        for s in SCRIPTS:
            if s not in ranges:
                continue
            out.joinpath(f'{s}-{w}.woff2').write_bytes(web[f'files/{id}-{s}-{w}-normal.woff2'])
            # Everything from medium up is the heaviest file there is: a browser never thickens letters itself.
            span = '400 900' if len(weights) == 1 else {400: '400', 500: '500 900'}[w]
            size = '' if scale == 1 else f'size-adjust:{scale:.0%};'
            faces.append(f"@font-face{{font-family:'sc-{id}';font-weight:{span};font-display:swap;{size}"
                         f"src:url({id}/{s}-{w}.woff2) format('woff2');unicode-range:{ranges[s].replace(' ', '')}}}")
        ttf = next((v for k, v in phone.items() if k.startswith({400: '400Regular/', 500: '500Medium/'}[w]) and k.endswith('.ttf')), web[f'files/{id}-latin-{w}-normal.woff2'])
        f = TTFont(io.BytesIO(ttf))
        f.flavor = None
        o = subset.Options(layout_features=['*'], hinting=False, name_IDs=['*'], notdef_outline=True)
        s = subset.Subsetter(o)
        s.populate(unicodes=[u for a, b in PHONE for u in range(a, b + 1)])
        s.subset(f)
        f.save(out / f'{w}.ttf')
    OUT.joinpath(f'{id}.css').write_text(f"/* {name}. Licence: {id}/OFL.txt */\n" + '\n'.join(faces) + '\n')
    hindi = 0x915 in TTFont(out / '400.ttf').getBestCmap()
    return {'id': id, 'name': name, 'group': group, 'scale': scale, 'medium': len(weights) == 2, 'hindi': hindi}


if __name__ == '__main__':
    shutil.rmtree(OUT, ignore_errors=True)
    OUT.mkdir(parents=True)
    with ProcessPoolExecutor() as pool:
        fonts = list(pool.map(make, [(g, n) for g, s in GROUPS.items() for n in s.split(',')]))
    # The phone app carries the default itself.
    for w, n in ((400, 'Regular'), (500, 'Medium')):
        shutil.copy(OUT / f'poppins/{w}.ttf', ROOT / f'apps/mobile/assets/fonts/Poppins-{n}.ttf')
    rows = '\n'.join(
        f"  {{ id: '{f['id']}', name: '{f['name']}', group: '{f['group']}', scale: {f['scale']:g}, medium: {str(f['medium']).lower()}, hindi: {str(f['hindi']).lower()} }}," for f in fonts)
    (ROOT / 'packages/contracts/src/app-fonts-data.ts').write_text(f"// Made by scripts/app-fonts.py. Do not edit.\nexport const FONT_FILES = [\n{rows}\n] as const;\n")
    print(len(fonts), 'fonts')
