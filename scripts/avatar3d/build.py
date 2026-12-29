"""Builds every file of the 3D avatars into apps/web/public/avatar3d.

    python3 scripts/avatar3d/build.py <assets folder of the ara3d-data npm package> [only these ids]

Needs numpy, scipy and Pillow. Sources and licences: docs/avatar-3d-assets.md. The result is
committed, so nobody needs to run this to build or use the app.
"""
import json
import os
import sys
import time
from multiprocessing import Pool

import numpy as np
from PIL import Image

import fabric
import faces
import textures
from body import Source, build_body
from cloth import Form, rim_welded
from common import BODY_VERTS
from proxies import components, covered, erode, eyeball, load_piece, write_piece
from wardrobe import HAIR, OWN, SOURCE

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../apps/web/public/avatar3d')
SRC = sys.argv[1] if len(sys.argv) > 1 else ''
ONLY = set(sys.argv[2:])
FAB = {}
form = None


def out(*p):
    return os.path.join(ROOT, *p)


def lowest(form, piece):
    q = piece.fit(form.src.positions)
    m = np.abs(q[:, 0]) < 2.05
    if not m.any():
        return 9.0  # cuffs only
    return round(float(q[m][:, 1].min()), 2)


def hidden(form, piece, id, also=()):
    """Skin nobody can see under this piece."""
    slot = id.split('-')[0]
    if slot not in ('top', 'bottom', 'dress', 'outer', 'shoes', 'head'):
        return None
    loose = slot in ('bottom', 'dress') or 'kurt' in id
    h = covered(form.src, piece, reach=2.2 if loose else 0.7)
    h[[v for v in also if v < BODY_VERTS]] = True
    if slot == 'head':
        h &= form.p[:, 1] > 7.6
    h = erode(form.src, h, 2)
    q = piece.fit(form.src.positions)
    edges = rim_welded(piece.tris, q)
    if len(edges) == 0 and not h.any():
        return h
    # Legs stay visible a little way up inside a skirt.
    if loose:
        h &= (form.p[:, 1] > lowest(form, piece) + 0.9) | (form.p[:, 1] > 0)
    return h


def cloth_piece(form, id, name, piece, look, fab, meta):
    piece, print_uv = fabric.print_uvs(form, piece)
    if len(piece.refs) > 65000:
        raise ValueError(f'{name}: too many vertices')
    write_piece(out('p', f'{name}.bin'), form.src, piece, hide=hidden(form, piece, id), prints=print_uv, uvs=False)
    e = {'file': name, 'kind': 'cloth'}
    fab = look.get('fabric', fab)
    if fab and look.get('kind') in (None, 'leather'):
        e |= {'dye': f'fab-{fab}', 'avg': FAB[fab], 'normal': f'fab-{fab}-n', 'tiled': True}
        e |= {'satin': {'rough': 0.52}, 'leather': {'rough': 0.5, 'kind': 'leather'}, 'cotton': {'rough': 0.86}}.get(fab, {'rough': 0.92})
    e |= {k: v for k, v in look.items() if k not in ('fabric', 'color')}
    return e


def make_own(id):
    make, fab, meta = OWN[id]
    parts = make(form)
    made = {}
    for i, (piece, look) in enumerate(parts):
        name = id if i == 0 else f'{id}-{i + 1}'
        made[name] = cloth_piece(form, id, name, piece, look, fab, meta)
        if i:
            made[name]['part'] = True
    main = made[id] | meta
    if len(parts) > 1:
        main['with'] = [{'id': f'{id}-{i + 2}', 'color': look.get('color', 'main')} for i, (_, look) in enumerate(parts[1:])]
    if id.split('-')[0] in ('top', 'outer', 'dress'):
        main['hem'] = lowest(form, parts[0][0])
    if 'skirt' in id or id in ('bottom-lehenga', 'bottom-lungi', 'bottom-wide-leg'):
        main['tuck'] = 2.3 if 'wide' in id else 2.0
    made[id] = main
    return made


def material(cat, file):
    for group in cat.values():
        if isinstance(group, list):
            for x in group:
                if isinstance(x, dict) and x.get('file', '').endswith(f'{file}.pack'):
                    return x['material']
    raise KeyError(file)


def two_halves(src, piece, group):
    """Which connected parts of an outfit are trousers or a skirt."""
    q = piece.fit(src.positions)
    low = []
    for k in range(group.max() + 1):
        y = q[group == k][:, 1]
        if y.max() < 2.45 and y.min() < 0.9 and np.ptp(y) > 1.5:
            low.append(k)
    return np.isin(group[piece.tris[:, 0]], low)


def half(form, piece, gone):
    """Of the skin a whole outfit covers, the part under just its shirt or just its trousers."""
    y = piece.fit(form.src.positions)[:, 1]
    v = np.array([g for g in gone if g < BODY_VERTS], int)
    p = form.p[v]
    return v[(p[:, 1] > y.min() + 0.3) & (p[:, 1] < y.max() - 0.3)]


def dye_mask(im, spread):
    """1 where the cloth takes the colour; shirts, ties and lapels under a suit keep their own."""
    a = np.asarray(im.convert('RGB'), np.float32) / 255
    lum = a @ np.array([0.3, 0.59, 0.11], np.float32)
    m = np.clip((np.abs(lum - spread) - 0.09) / 0.07, 0, 1)
    chroma = a.max(2) - a.min(2)
    m = np.maximum(m, np.clip((chroma - 0.16) / 0.06, 0, 1))
    return 1 - textures.gaussian_filter(m, 0.8)


def make_source(id):
    file, part, opt = SOURCE[id]
    src = form.src
    cat = json.load(open(f'{SRC}/catalog.json'))
    x = material(cat, file)
    piece, group, gone = load_piece(f'{SRC}/proxies/{file}.pack')
    src.rebase(piece)
    if part != 'all':
        low = two_halves(src, piece, group)
        piece = piece.keep(low if part == 'bottom' else ~low)
    if id.startswith('shoes'):  # without the socks they come with
        y = piece.fit(src.positions)[piece.tris][:, :, 1]
        piece = piece.keep((y < -6.95).all(1))
    piece, print_uv = fabric.print_uvs(form, piece)
    write_piece(out('p', f'{id}.bin'), src, piece, hide=hidden(form, piece, id, gone if part == 'all' else half(form, piece, gone)), prints=print_uv)
    e = {'file': id, 'kind': 'leather' if id.startswith('shoes') else 'cloth', 'rough': 0.55 if id.startswith('shoes') else round(max(0.6, x['roughness']), 2)}
    # Two pieces of one outfit share its pictures.
    tex = file.replace('outfit_', '').replace('shoes_', '').replace('_', '-')
    size = 1024
    im = textures.load(f"{SRC}/textures/{x['diffuse']}", size)
    if im.mode == 'RGBA':
        im = textures.fill_transparent(im)
        e['alpha'] = 'mask'
    base = textures.load(f"{SRC}/textures/{x['solid']}", size) if x.get('solid') and not opt.get('mask') else im
    g, avg = textures.grey(base, detail=1.2, flatten=0.45)
    if opt.get('mask'):
        m = dye_mask(im, opt['mask'])
        rgb = np.asarray(im.convert('RGB'), np.float32)
        ga = np.asarray(g.convert('RGB'), np.float32)
        g, avg = masked(ga, rgb, m)
        e['keep'] = True
    textures.save(g, out('t', f'{tex}-g.webp'))
    e |= {'dye': f'{tex}-g', 'avg': round(avg, 3)}
    if opt.get('as_made'):
        textures.save(im, out('t', f'{tex}.webp'))
        e['map'] = tex
    if x.get('normal'):
        nm = textures.load(f"{SRC}/textures/{x['normal']}", size).convert('RGB')
        textures.save(nm, out('t', f'{tex}-n.webp'), 86)
        e['normal'] = f'{tex}-n'
    if x.get('doubleSided') or opt.get('double'):
        e['double'] = True
    if id.startswith('shoes'):
        q = piece.fit(src.positions)
        e['sole'] = round(float(form.p[:, 1].min() - q[:, 1].min()), 2)
    if id in ('bottom-pencil-skirt', 'bottom-tiered-skirt'):
        e['tuck'] = 2.0
    if id == 'bottom-skinny-jeans':
        e['slim'] = True
    if 'hair' in opt:
        e['hair'] = opt['hair']
    if id.split('-')[0] in ('top', 'dress'):
        e['hem'] = lowest(form, piece)
    return {id: e}


def masked(grey, rgb, m):
    """Dyeable grey and own colours in one picture; alpha says which is which."""
    on = m > 0.5
    # the jacket alone sets the brightness
    lin = (grey[..., 0] / 255) ** 2.2
    k = 0.3 / max(float(lin[on].mean()), 0.02)
    g = np.clip(grey * k ** (1 / 2.2), 0, 255)
    a = g * m[..., None] + rgb * (1 - m[..., None])
    return Image.fromarray(np.dstack([a, m * 255]).clip(0, 255).astype(np.uint8)), float((((g[..., 0] / 255) ** 2.2)[on]).mean())


def make_hair(id):
    file = HAIR[id]
    src = form.src
    cat = json.load(open(f'{SRC}/catalog.json'))
    x = material(cat, f'hair_{file}')
    piece, _, _ = load_piece(f'{SRC}/proxies/hair_{file}.pack')
    write_piece(out('p', f'hair-{id}.bin'), src, piece)
    im = textures.fill_transparent(textures.load(f"{SRC}/textures/{x['diffuse']}", 1024).convert('RGBA'))
    g, avg = textures.grey(im, detail=1.35, flatten=0.16, blur=22)
    textures.save(g, out('t', f'hair-{id}.webp'), 70)
    n = textures.normal_from(g.convert('RGB').resize((512, 512 * g.height // g.width)), 1.5)
    textures.save(n, out('t', f'hair-{id}-n.webp'), 72)
    return {f'hair-{id}': {'file': f'hair-{id}', 'kind': 'hair', 'dye': f'hair-{id}', 'avg': round(avg, 3), 'normal': f'hair-{id}-n', 'alpha': 'mask', 'double': True}}


FUR = {
    # id: (field, length, layers, droop, strands to a decimetre)
    'hair-buzz': ('scalp', 0.045, 5, 0.0, 5.1),
    'hair-crew-cut': ('scalp', lambda q: 0.09 + 0.16 * np.clip((q[:, 1] - 7.75) / 0.5, 0, 1), 12, 0.0, 4.5),
    'hair-coils': ('scalp', lambda q: 0.3 + 0.12 * np.clip((q[:, 1] - 7.6) / 0.6, 0, 1), 14, 0.0, 2.7),
    'hair-high-top': ('scalp', lambda q: 0.07 + 0.75 * np.clip((q[:, 1] - 7.95) / 0.2, 0, 1) ** 1.5, 18, 0.0, 2.7),
    'beard-short': ('full', 0.06, 6, 0.3, 4.8),
    'beard-full': ('full', lambda q: 0.14 + 0.06 * (q[:, 1] < 6.45), 12, 0.6, 4.2),
    'beard-long': ('full', lambda q: 0.15 + 0.6 * np.clip((6.62 - q[:, 1]) / 0.35, 0, 1) * np.clip((q[:, 2] - 0.75) / 0.5, 0, 1), 20, 2.2, 3.3),
    'beard-jawline': ('jawline', 0.07, 6, 0.3, 4.8),
    'beard-goatee': ('goatee', 0.12, 9, 0.7, 4.5),
    'beard-circle': ('circle', 0.09, 8, 0.4, 4.5),
    'beard-anchor': ('anchor', 0.07, 7, 0.4, 4.8),
    'beard-moustache': ('moustache', 0.1, 9, 0.5, 4.5),
    'beard-thick-moustache': ('moustache', 0.17, 13, 0.9, 3.8),
}


def make_fur(id):
    kind, length, layers, fall, density = FUR[id]
    field = faces.scalp_field if kind == 'scalp' else (lambda p: faces.beard_field(p, kind))
    piece, extra = faces.fur(form, field, length, density)
    write_piece(out('p', f'{id}.bin'), form.src, piece, prints=extra)
    return {id: {'file': id, 'kind': 'fur', 'dye': 'strands-coil' if id in ('hair-coils', 'hair-high-top') else 'strands', 'avg': 0.6, 'layers': layers, 'fall': fall}}


def make_small(_):
    src = form.src
    made = {}
    for i in range(1, 13):
        n = f'{i:03d}'
        piece, _, _ = load_piece(f'{SRC}/proxies/eyebrows_eyebrow{n}.pack')
        write_piece(out('p', f'brows-{i}.bin'), src, piece)
        im = textures.fill_transparent(textures.load(f'{SRC}/textures/eyebrows_eyebrow{n}.png', 512).convert('RGBA'))
        a = np.asarray(im).copy()
        a[..., :3] = 225  # colour comes from the hair
        textures.save(Image.fromarray(a), out('t', f'brows-{i}.webp'))
        made[f'brows-{i}'] = {'file': f'brows-{i}', 'kind': 'hair', 'fine': True, 'dye': f'brows-{i}', 'avg': 0.76}
    for i in range(1, 5):
        piece, _, _ = load_piece(f'{SRC}/proxies/eyelashes_eyelashes0{i}.pack')
        write_piece(out('p', f'lashes-{i}.bin'), src, piece)
        im = textures.fill_transparent(textures.load(f'{SRC}/textures/eyelashes_eyelashes0{i}.png', 512).convert('RGBA'))
        textures.save(im, out('t', f'lashes-{i}.webp'))
        made[f'lashes-{i}'] = {'file': f'lashes-{i}', 'kind': 'hair', 'fine': True, 'map': f'lashes-{i}'}
    for n, f, t in (('teeth', 'teeth_teeth_base', 'teeth_teeth_base.png'), ('tongue', 'tongue_tongue01', 'tongue_tongue01.jpg')):
        piece, _, _ = load_piece(f'{SRC}/proxies/{f}.pack')
        write_piece(out('p', f'{n}.bin'), src, piece)
        textures.save(textures.load(f'{SRC}/textures/{t}', 512).convert('RGB'), out('t', f'{n}.webp'))
        made[n] = {'file': n, 'map': n, 'rough': 0.35, 'kind': 'plain'}
    write_piece(out('p', 'eyes.bin'), src, eyeball(src, f'{SRC}/proxies/eyes_high-poly.pack'))
    return made


def make_skins(_):
    """Eighteen scanned-looking skins (age, heritage, sex), cleaned, plus the painted masks."""
    size = 1024
    places = faces.uv_places(form.src, size)
    y = places[..., 1]
    made = {}
    for age in ('young', 'middleage', 'old'):
        for race in ('caucasian', 'asian', 'african'):
            for sex in ('female', 'male'):
                f = f'skin_{age}_{race}_{sex}_bare.jpg'
                im = textures.load(f'{SRC}/textures/{f}', size).convert('RGB')
                im = faces.clean_skin(im, places)
                id = f'{age}_{race}_{sex}'
                textures.save(im, out('t', f'skin-{id}.webp'), 84)
                a = np.asarray(im, np.float32)
                m = (y > 6.9) & (y < 7.9) & (np.abs(places[..., 0]) < 0.8) & (places[..., 2] > 0.7)
                c = np.median(a[m], 0)
                made[id] = {'avg': '#%02x%02x%02x' % tuple(int(v) for v in c)}
                if id == 'young_caucasian_female':
                    r = a[..., 0] / np.maximum(a.sum(2), 1)
                    red = np.clip((r - np.percentile(r[m], 75) - 0.01) / 0.06, 0, 1)
    for i, im in enumerate(faces.masks(form.src, places, red)):
        textures.save(im, out('t', f'paint-{i + 1}.webp'), 88)
    # where shirts and trousers sit is plain, so a slip of cloth never shows more than skin tone
    return made


def job(j):
    kind, id = j
    t = time.time()
    made = {'own': make_own, 'source': make_source, 'hair': make_hair, 'fur': make_fur, 'small': make_small, 'skins': make_skins}[kind](id)
    return kind, id, made, time.time() - t


def main():
    global form
    os.makedirs(out('p'), exist_ok=True)
    os.makedirs(out('t'), exist_ok=True)
    src = Source(SRC)
    form = Form(src)
    path = out('catalog.json')
    old = json.load(open(path)) if ONLY and os.path.exists(path) else {'pieces': {}, 'skins': {}, 'prints': []}
    if ONLY and 'fabrics' not in ONLY:
        FAB.update(old['fabrics'])
    else:
        FAB.update({k: v['avg'] for k, v in fabric.write_fabrics(out('t')).items()})
        old['prints'] = fabric.write_prints(out('t'))
        old['fabrics'] = dict(FAB)
        textures.save(faces.strands(), out('t', 'strands.webp'), 90)
        textures.save(faces.strands(seed=5, n=3600, curl=True), out('t', 'strands-coil.webp'), 90)
    if not ONLY or 'body' in ONLY:
        build_body(src, ROOT)
    jobs = [('own', k) for k in OWN] + [('source', k) for k in SOURCE] + [('hair', k) for k in HAIR] + [('fur', k) for k in FUR]
    jobs += [('small', 'small'), ('skins', 'skins')]
    if ONLY:
        jobs = [j for j in jobs if j[1] in ONLY or j[0] in ONLY]
    pieces, skins = old['pieces'], old['skins']
    with Pool(os.cpu_count()) as pool:
        for kind, id, made, took in pool.imap_unordered(job, jobs):
            (skins if kind == 'skins' else pieces).update(made)
            if took > 8:
                print(id, f'{took:.0f}s')
    old |= {'pieces': dict(sorted(pieces.items())), 'skins': dict(sorted(skins.items()))}
    json.dump(old, open(path, 'w'), separators=(',', ':'))
    print(len(pieces), 'pieces')


if __name__ == '__main__':
    main()
