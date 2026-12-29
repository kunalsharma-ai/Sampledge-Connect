"""Everything a 3D avatar can wear: our own pieces, and the CC0 MakeHuman ones by plain names.

A maker returns a list of parts: (piece, look). The first part takes the chosen colour. A part's
colour is 'main', 'second' or a fixed hex. Looks are the material fields of catalog.json.
"""
import numpy as np

from cloth import ball, bind, join, outward, sheet, shell, tube
from garments import (
    HAT_LINE, beads, beanie, boot, buttons, cap, collar, cone_hat, cuffs, dome_hat, earrings, front_line,
    glasses, head_piece, hijab, legs, neck_loop, on_chest, outward_each, placket, ring_band, skirt,
    sleeve, sleeveless, sole, straight_legs, straps, surface, top, turban, wrap, wrist_band,
)  # fmt: skip
from proxies import merge

GOLD, SILVER, STEEL = '#d9a441', '#d5d8de', '#8d939c'
METAL = {'kind': 'metal', 'metal': 1.0, 'rough': 0.24}
MATT = {'kind': 'plain', 'rough': 0.6}
GLOSS = {'kind': 'plain', 'rough': 0.25}
OWN = {}


def own(id, fabric='cotton', **meta):
    def add(f):
        OWN[id] = (f, fabric, meta)
        return f

    return add


def second(p, **look):
    return p, {'color': 'second', **look}


def fixed(p, hex, **look):
    return p, {'color': hex, **look}


# ---------------------------------------------------------------- tops


def simple(id, hem, neckline, to, ease=0.09, loose=30, fabric='cotton', extra=None, body_ease=None, **meta):
    """A top cut from the body: hem height, neckline, sleeve length (None: sleeveless)."""

    def make(F):
        arm = sleeveless(F) if to is None else sleeve(F, to)
        e = body_ease or ease
        return [(shell(F, lambda F: top(F, hem, neckline, arm, None if extra is None else extra(F)), ease=e, loose=loose), {})]

    own(id, fabric, **meta)(make)


def roomy(chest, waist, arm=0.0):
    """How far cloth stands off: at the chest, at the waist and round the arms."""

    def ease(q):
        body = chest + (waist - chest) * np.clip((4.4 - q[:, 1]) / 2.2, 0, 1)
        t = np.clip((np.abs(q[:, 0]) - 1.45) / 0.6, 0, 1)
        return body * (1 - t) + (arm + 0.05) * t

    return ease



simple('top-v-neck', 0.3, 'v', 0.52, body_ease=roomy(0.09, 0.17, 0.05), loose=45)
simple('top-relaxed-tee', 0.15, 'crew', 0.78, body_ease=roomy(0.14, 0.27, 0.13), loose=70)
simple('top-scoop', 0.4, 'scoop', 0.36, ease=0.06)
simple('top-tank', 0.4, 'scoop', None, ease=0.07)
simple('top-muscle-tank', 0.35, 'crew', None, body_ease=roomy(0.1, 0.2), loose=50)
simple('top-crop-tee', 2.55, 'crew', 0.5, body_ease=roomy(0.09, 0.16, 0.05), loose=40)
simple('top-crop-tank', 2.6, 'scoop', None, ease=0.06)
simple('top-turtleneck', 0.35, 'roll', 1.93, ease=0.075, fabric='knit')
simple('top-boat-neck', 0.4, 'wide', 1.5, ease=0.07)
simple('top-long-tee', 0.25, 'crew', 1.92, body_ease=roomy(0.1, 0.2, 0.06), loose=45)


@own('top-sweater', 'knit')
def _(F):
    p = shell(F, lambda F: top(F, 0.25, 'crew', sleeve(F, 1.95)), ease=roomy(0.18, 0.26, 0.12), loose=90, hem=0.08)
    return [(merge([p, cuffs(F, 1.9, 0.14, 0.1), collar(F, 0.12, 0.13, 0.0, lean=0.0)]), {})]


@own('top-varsity-sweater', 'knit')
def _(F):
    p = shell(F, lambda F: top(F, 0.3, 'deepv', sleeve(F, 1.95)), ease=roomy(0.17, 0.24, 0.12), loose=80, hem=0.08)
    return [(p, {}), second(merge([cuffs(F, 1.86, 0.05, 0.17), cuffs(F, 1.72, 0.05, 0.17)]))]


def hoodie(F, zip=False):
    p = shell(F, lambda F: top(F, 0.45 if zip else 0.1, 'crew', sleeve(F, 1.95)), ease=roomy(0.22, 0.32, 0.16), loose=110, hem=0.09)
    q, _ = surface(F, p)
    # the hood lies folded behind the neck
    a = np.linspace(-2.75, 2.75, 41)
    parts = []
    c, s = np.cos(a), np.sin(a)
    behind = 0.5 - 0.5 * c
    prof = [(0.62, 5.86, 0.0), (0.86, 6.12, 0.05), (1.06, 6.18, 0.16), (1.24, 6.02, 0.42), (1.3, 5.72, 0.62), (1.18, 5.42, 0.6)]
    rows = []
    for r, y, back in prof:
        rad = r + 0.12 * behind + back * behind**2 * 0.55
        rows.append(np.stack([s * rad * (0.98 - 0.08 * behind), y - 0.42 * (1 - behind) * (r > 0.7) - 0.28 * (1 - behind) ** 2 + 0.05 * behind, 0.2 + c * rad * 0.82 + 0.12 * (1 - behind)], 1))
    hp, ht, hu = sheet(np.stack(rows), closed=False)
    hood = bind(F, hp, outward(hp, ht, np.array([0, 5.7, 0.1])), hu, mask=(F.arm < 0.3) & (F.head < 0.4))
    cords = []
    for sd in (1, -1):
        y = np.linspace(5.25, 4.2, 9)
        path = np.c_[np.full(9, sd * 0.3), y, front_line(q, sd * 0.3)(y) + 0.045]
        cords.append(tube(path, 0.028, 6))
        cords.append(ball(path[-1], 0.042, 7, (1, 1.6, 1)))
    ropes = on_chest(F, cords)
    parts = [(merge([p, hood, cuffs(F, 1.9, 0.15, 0.13)]), {}), second(ropes, kind='plain')]
    if zip:
        parts.append(fixed(placket(F, q, 0.5, 5.2, 0.05, lift=0.02), STEEL, **METAL))
    else:
        pocket = shell(F, lambda F: np.where(F.arm > 0.2, -1, np.minimum(np.minimum(F.p[:, 1] - 0.95, 2.35 - F.p[:, 1]), np.minimum(1.12 - 0.35 * np.clip(F.p[:, 1] - 1.55, 0, 1) - np.abs(F.p[:, 0]), F.p[:, 2] - 0.4))), ease=0.36, loose=60, hem=0.07)
        parts[0] = (merge([parts[0][0], pocket]), {})
    return parts


own('top-hoodie', 'cotton')(hoodie)


def shirt(id, to, hem, ease, fabric='cotton', wide=0.4, fold=True, cuff=None, neckline='crew', full=True, loose=55, **meta):
    def make(F):
        p = shell(F, lambda F: top(F, hem, neckline, sleeve(F, to)), ease=ease, loose=loose)
        q, _ = surface(F, p)
        low = hem + 0.1 if full else 4.15
        parts = [p, collar(F, 0.34, 0.11, 0.16, fold=fold, wide=wide), placket(F, q, low, 5.5, 0.13)]
        if cuff:
            parts.append(cuffs(F, cuff, 0.16, 0.12))
        ys = np.arange(5.35, low + 0.15, -0.62) if full else [5.3, 4.85, 4.4]
        return [(merge(parts), {}), second(buttons(F, q, ys, lift=0.05), **GLOSS)]

    own(id, fabric, **meta)(make)


shirt('top-polo', 0.62, 0.35, roomy(0.1, 0.17, 0.06), 'knit', full=False)
shirt('top-casual-shirt', 0.68, 0.45, roomy(0.13, 0.22, 0.1))
shirt('top-formal-shirt', 1.95, 0.4, roomy(0.11, 0.17, 0.08), cuff=1.88)
shirt('top-denim-shirt', 1.95, 0.45, roomy(0.14, 0.2, 0.1), 'denim', cuff=1.88)
shirt('top-crop-shirt', 0.7, 2.3, roomy(0.12, 0.2, 0.08))


@own('top-jersey', 'satin')
def _(F):
    p = shell(F, lambda F: top(F, 0.4, 'v', sleeve(F, 0.72)), ease=roomy(0.13, 0.22, 0.1), loose=60)
    stripe = shell(F, lambda F: np.where(F.arm > 0.3, np.minimum(0.71 - F.sleeve, F.sleeve - 0.55), -1), ease=0.27, loose=20, hem=0.03, fine=True)
    return [(p, {}), second(stripe)]


# ---------------------------------------------------------------- Indian tops


def kurta(id, length, to, ease=roomy(0.12, 0.2, 0.09), flare=0.32, fabric='cotton', band=True, buttons_to=3.9, folds=5, **meta):
    def make(F):
        p = shell(F, lambda F: top(F, 1.6, 'crew', sleeve(F, to)), ease=ease, loose=70)
        q, _ = surface(F, p)
        low = skirt(F, 2.3, length, ease=0.02, flare=flare, folds=folds, depth=0.05, over=q, rows=18)
        parts = [p, low, placket(F, q, buttons_to, 5.5, 0.13)]
        if band:
            parts.append(collar(F, 0.36, 0.1, 0.14))
        trim = [cuffs(F, to - 0.05, 0.07, 0.17)]
        return [(merge(parts), {}), second(merge(trim)), fixed(buttons(F, q, np.arange(5.3, buttons_to, -0.45), 0.05, lift=0.05), GOLD, **METAL)]

    own(id, fabric, **meta)(make)


kurta('top-short-kurta', -0.6, 1.9)
kurta('top-long-kurta', -3.0, 1.9)
kurta('top-kurti', -2.4, 1.45, ease=roomy(0.08, 0.13, 0.05), flare=0.4)


@own('top-choli', 'satin')
def _(F):
    p = shell(F, lambda F: top(F, 2.95, 'scoop', sleeve(F, 0.55)), ease=0.06, loose=25)
    return [(p, {}), second(cuffs(F, 0.5, 0.06, 0.085), fabric='satin')]


# ---------------------------------------------------------------- bottoms


def trousers(id, to, ease, waist=1.75, fabric='cotton', loose=40, cuff=None, hem=None, **meta):
    def make(F):
        if hem:  # falls straight from the hip
            p = shell(F, lambda F: legs(F, waist, -1.0), ease=ease, loose=loose, hem=0.06)
            q, _ = surface(F, p)
            if cuff == 'stripe':
                stripe = straight_legs(F, -0.45, to, 0.02, hem, over=q, stripe=True)
            p = merge([p, straight_legs(F, -0.45, to, 0.02, hem, over=q)])
        else:
            p = shell(F, lambda F: legs(F, waist, to), ease=ease, loose=loose, hem=0.06)
        band = shell(F, lambda F: legs(F, waist + 0.02, waist - 0.32), ease=(lambda q: ease(q) + 0.03) if callable(ease) else ease + 0.03, loose=10, hem=0.05)
        parts = [(merge([p, band]), {})]
        if cuff == 'rib':
            parts[0] = (merge([p, band, shell(F, lambda F: legs(F, to + 0.42, to - 0.1), ease=0.1, loose=12, hem=0.05)]), {})
        if cuff == 'stripe':
            parts.append(second(stripe))
        return parts

    own(id, fabric, **meta)(make)


knee = lambda up, down: lambda q: up + (down - up) * np.clip((-0.5 - q[:, 1]) / 5, 0, 1)
trousers('bottom-chinos', -7.35, 0.09, hem=0.62, loose=60)
trousers('bottom-joggers', -6.95, knee(0.13, 0.2), loose=80, cuff='rib', slim=True)
trousers('bottom-track-pants', -7.3, 0.12, hem=0.66, loose=80, fabric='satin', cuff='stripe')
trousers('bottom-wide-leg', -7.5, 0.1, hem=1.05, waist=2.3, loose=60)
trousers('bottom-leggings', -7.2, 0.04, waist=2.2, loose=6, slim=True)
trousers('bottom-shorts', -2.4, 0.11, hem=1.0, loose=50)
trousers('bottom-bermuda', -3.6, 0.11, hem=0.86, loose=50)
trousers('bottom-running-shorts', -1.5, 0.1, hem=1.15, fabric='satin', loose=30)
trousers('bottom-pyjama', -7.35, 0.13, hem=0.72, loose=60)
trousers('bottom-churidar', -7.35, lambda q: 0.05 + 0.13 * np.clip((q[:, 1] + 3.6) / 3, 0, 1) + 0.03 * np.sin(q[:, 1] * 13) * (q[:, 1] < -4.4), loose=4, slim=True)
trousers('bottom-salwar', -7.2, lambda q: 0.2 + 0.42 * np.exp(-(((q[:, 1] + 2.8) / 2.6) ** 2)), waist=2.1, loose=50, fabric='satin', cuff='rib')


def hanging(id, y0, y1, fabric='cotton', border=0.0, **kw):
    def make(F):
        meta = {k: kw[k] for k in ('ease', 'flare', 'folds', 'depth', 'power', 'front') if k in kw}
        p = skirt(F, y0, y1, **({'ease': 0.08} | meta), rows=kw.get('rows', 20))
        waist = shell(F, lambda F: legs(F, y0 + 0.02, y0 - 0.32), ease=kw.get('ease', 0.08) + 0.05, loose=12, hem=0.05)
        parts = [(merge([p, waist]), {})]
        if border:
            parts.append(second(hem_band(F, p, y1, border), fabric='satin', rough=0.4))
        return parts

    own(id, fabric, **{k: v for k, v in kw.items() if k in ('tuck',)})(make)


def hem_band(F, p, y1, height):
    """The lowest rows again, a hair further out: a woven border."""
    q = p.fit(F.src.positions)
    b = p.keep((q[p.tris][:, :, 1] < y1 + height).all(1) & (q[p.tris][:, :, 1] > y1 - 0.01).all(1))
    r = b.fit(F.src.positions)
    d = np.c_[r[:, 0], np.zeros(len(r)), r[:, 2] - 0.12]
    b.offsets = b.offsets + d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6) * 0.02
    return b


hanging('bottom-mini-skirt', 1.95, -1.6, flare=0.5, folds=9, depth=0.05)
hanging('bottom-pleated-skirt', 2.1, -2.2, flare=0.75, folds=22, depth=0.075)
hanging('bottom-midi-skirt', 2.1, -4.6, flare=0.9, folds=8, depth=0.16, fabric='satin')
hanging('bottom-maxi-skirt', 2.1, -7.2, flare=1.1, folds=9, depth=0.2)
hanging('bottom-lehenga', 2.0, -7.55, flare=2.3, folds=15, depth=0.2, fabric='satin', border=0.95, power=0.9, rows=26)
hanging('bottom-saree-skirt', 2.0, -7.6, flare=0.5, folds=3, depth=0.06, fabric='satin', border=0.7, front=(34, 0.36, 0.16), rows=26)
hanging('bottom-lungi', 1.8, -7.0, flare=0.12, folds=3, depth=0.05, front=(16, 0.4, 0.09), border=0.4)


@own('bottom-dhoti', 'cotton')
def _(F):
    p = shell(F, lambda F: legs(F, 1.8, -6.6), ease=lambda q: 0.17 + 0.4 * np.exp(-(((q[:, 1] + 2.6) / 2.2) ** 2)) + 0.07 * np.sin(np.arctan2(q[:, 2] - 0.1, np.abs(q[:, 0]) - 1.4) * 7) * np.clip((1 - q[:, 1]) / 3, 0, 1), loose=22, hem=0.05)
    q, n = surface(F, p)
    u = np.linspace(-1, 1, 41)
    rows = np.stack([np.c_[u * (0.34 + 0.45 * t**1.3), np.full(41, 1.75 - 7.2 * t), 1.55 + 0.1 * t + 0.13 * np.cos(u * 15) * (0.35 + 0.65 * t)] for t in np.linspace(0, 1, 22)])
    rows = wrap(F, rows, gap=0.06, rounds=2, over=(q, n))
    a, t, uv = sheet(rows, closed=False)
    fan = bind(F, a, outward(a, t, np.array([0, -2, -5.0])), uv, mask=(F.arm < 0.2) & (F.p[:, 2] > 0))
    return [(merge([p, fan]), {'double': True})]


# ---------------------------------------------------------------- dresses and full outfits


def dress(id, hem, neckline, to, ease=0.07, fabric='cotton', waist=2.35, border=0.0, sash=False, **kw):
    def make(F):
        arm = sleeveless(F) if to is None else sleeve(F, to)
        p = shell(F, lambda F: top(F, waist - 0.3, neckline, arm), ease=ease, loose=35)
        q, _ = surface(F, p)
        s = skirt(F, waist, hem, over=q, rows=26, **({'ease': 0.05} | kw))
        parts = [(merge([p, s]), {})]
        trim = []
        if border:
            trim.append(hem_band(F, s, hem, border))
        if sash:
            trim.append(shell(F, lambda F: legs(F, waist + 0.2, waist - 0.12), ease=0.17, loose=15, hem=0.05))
        if trim:
            parts.append(second(merge(trim), fabric='satin'))
        return parts

    own(id, fabric)(make)


dress('dress-summer', -2.6, 'scoop', None, flare=0.9, folds=9, depth=0.13, sash=True)
dress('dress-skater', -1.9, 'crew', 0.4, flare=1.1, folds=11, depth=0.12, sash=True)
dress('dress-maxi', -7.3, 'v', None, flare=1.2, folds=9, depth=0.18, sash=True)
dress('dress-tee', -1.7, 'crew', 0.6, ease=roomy(0.12, 0.2, 0.08), flare=0.1, folds=4, depth=0.04)
dress('dress-evening-gown', -7.7, 'deepv', None, fabric='satin', flare=1.7, folds=12, depth=0.2, power=2.2, sash=True)
dress('dress-ball-gown', -7.7, 'wide', 0.2, fabric='satin', flare=3.0, folds=14, depth=0.24, power=0.75, sash=True)
dress('dress-anarkali', -6.4, 'scoop', 1.92, fabric='satin', waist=3.0, flare=2.1, folds=18, depth=0.17, border=0.8, power=0.9)
dress('dress-abaya', -7.65, 'high', 1.97, ease=roomy(0.18, 0.28, 0.24), waist=2.6, flare=0.8, folds=6, depth=0.13, border=0.3)
dress('dress-thobe', -7.4, 'crew', 1.96, ease=roomy(0.15, 0.24, 0.14), waist=2.2, flare=0.35, folds=4, depth=0.05)


def strip(F, path, widths, across, n=15, wave=0.0, waves=4):
    """Rows of a cloth strip: a centre line, its width, and which way it is wide."""
    u = np.linspace(-1, 1, n)
    out = []
    for i, (c, w, a) in enumerate(zip(path, widths, across)):
        a = np.asarray(a, float) / np.linalg.norm(a)
        out.append(np.asarray(c) + u[:, None] * w * a + np.stack([0 * u, 0 * u, wave * np.cos(u * waves * np.pi) * (w > 0)], 1))
    return np.stack(out)


def smooth(p, n):
    from garments import smooth_path

    return smooth_path(p, n)


def drape(F, path, widths, across, over, n=19, rows=54, gap=0.09, pleats=0.0, lines=5, hold=()):
    k = np.linspace(0, 1, len(path))
    t = np.linspace(0, 1, rows)
    c = smooth(path, rows)
    w = np.interp(t, k, widths)
    a = np.stack([np.interp(t, k, np.asarray(across, float)[:, i]) for i in range(3)], 1)
    x = wrap(F, strip(F, c, w, a, n), gap=gap, rounds=16, over=over, hold=hold)
    if pleats:
        u = np.linspace(-1, 1, n)
        d = np.gradient(x, axis=0)
        s = np.gradient(x, axis=1)
        nn = np.cross(s, d)
        nn /= np.maximum(np.linalg.norm(nn, axis=2, keepdims=True), 1e-9)
        out = np.sign((nn * (x - np.array([0, 0, 0.1]))).sum(2).mean())
        x = x + nn * out * (pleats * (0.5 + 0.5 * np.cos(u * lines * np.pi)))[None, :, None]
    p, tr, uv = sheet(x, closed=False)
    tr = outward(p, tr, np.array([0, 3.0, 0.1]))
    return bind(F, p, tr, uv, mask=F.arm < 0.25), x


def edge_band(F, x, width_cols=2, lift=0.02, both=True):
    parts = []
    for sel in ([slice(0, width_cols + 1), slice(-width_cols - 1, None)] if both else [slice(0, width_cols + 1)]):
        g = x[:, sel]
        n = np.cross(np.gradient(g, axis=1), np.gradient(g, axis=0))
        n /= np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-9)
        s = np.sign((n * (g - np.array([0, 3.0, 0.1]))).sum(2).mean())
        p, t, uv = sheet(g + n * s * lift, closed=False)
        parts.append(bind(F, p, outward(p, t, np.array([0, 3.0, 0.1])), uv, mask=F.arm < 0.25))
    return merge(parts)


@own('dress-saree', 'satin')
def _(F):
    low = skirt(F, 2.0, -7.6, ease=0.09, flare=0.5, folds=3, depth=0.05, front=(34, 0.36, 0.16), rows=28)
    blouse = shell(F, lambda F: top(F, 2.9, 'scoop', sleeve(F, 0.6)), ease=0.06, loose=25)
    a, b = surface(F, low), surface(F, blouse)
    over = np.r_[a[0], b[0]], np.r_[a[1], b[1]]
    # from the right hip across the front, over the left shoulder and down the back
    path = [[-1.15, 1.75, 1.2], [-0.8, 2.4, 1.6], [0.1, 3.5, 1.9], [0.75, 4.7, 1.6], [0.95, 5.62, 0.5], [0.95, 5.2, -0.5], [0.8, 3.6, -0.75], [0.75, 1.6, -0.95], [0.75, -0.6, -1.25], [0.8, -2.8, -1.3], [0.8, -4.4, -1.35]]
    across = [[-0.2, 1, 0], [-0.6, 1, 0], [-0.8, 0.7, 0], [-1, 0.3, 0], [-1, 0, 0], [-1, 0, 0], [-1, 0, 0], [-1, 0, 0], [-1, 0, 0], [-1, 0, 0], [-1, 0, 0]]
    across = -np.array(across)
    p, x = drape(F, path, [0.55, 0.85, 0.95, 0.72, 0.5, 0.52, 0.75, 0.9, 1.0, 1.05, 1.05], across, over, n=25, rows=70, gap=0.13, pleats=0.05, lines=9)
    return [
        (low, {'double': True}),
        second(hem_band(F, low, -7.6, 0.75), double=True),
        second(blouse),
        (p, {'double': True}),
        second(edge_band(F, x, 3), double=True),
    ]


# ---------------------------------------------------------------- outer layers


def opening(width, low=5.4):
    """Leaves the front open: wider at the bottom."""
    return lambda F: np.where((F.p[:, 2] > 0.35) & (F.arm < 0.3), np.abs(F.p[:, 0]) - width - 0.05 * np.clip(low - F.p[:, 1], 0, 6), 9)


def outer(id, hem, to, ease, fabric, gap=0.32, neckline='coat', lapel=True, loose=70, trims=None, **meta):
    def make(F):
        arm = sleeveless(F, 1.42) if to is None else sleeve(F, to)
        p = shell(F, lambda F: top(F, hem, neckline, arm, opening(gap)(F) if gap else None), ease=ease, loose=loose, hem=0.09)
        parts = [p]
        if lapel:
            parts.append(collar(F, 0.3, 0.24, 0.42, fold=True, wide=0.5))
        if to is not None:
            parts.append(cuffs(F, to - 0.06, 0.13, 0.2))
        return [(merge(parts), {})] + (trims(F, p) if trims else [])

    own(id, fabric, **({'layer': True} | meta))(make)


outer('outer-denim-jacket', 1.1, 1.95, roomy(0.24, 0.28, 0.2), 'denim')
outer('outer-leather-jacket', 1.0, 1.96, roomy(0.23, 0.26, 0.19), 'leather', gap=0.22, rough=0.38)
outer('outer-cardigan', 0.2, 1.95, roomy(0.23, 0.32, 0.19), 'knit', lapel=False, gap=0.36)
outer('outer-bomber', 0.9, 1.94, roomy(0.27, 0.36, 0.24), 'satin', lapel=False, gap=0.26,
      trims=lambda F, p: [second(merge([cuffs(F, 1.88, 0.16, 0.22), collar(F, 0.22, 0.24, 0.4)]), fabric='knit')])  # fmt: skip


@own('outer-hoodie', 'cotton', layer=True)
def _(F):
    p = hoodie(F, zip=True)
    return p


@own('outer-nehru-vest', 'wool', layer=True, closed=True)
def _(F):
    p = shell(F, lambda F: top(F, 0.55, 'crew', sleeveless(F, 1.42)), ease=roomy(0.24, 0.3), loose=80, hem=0.09)
    q, _ = surface(F, p)
    return [(merge([p, collar(F, 0.4, 0.17, 0.12), placket(F, q, 0.65, 5.4, 0.12)]), {}), fixed(buttons(F, q, np.arange(5.1, 0.8, -0.72), 0.06, lift=0.05), GOLD, **METAL)]


@own('outer-puffer-vest', 'satin', layer=True)
def _(F):
    puff = lambda q: 0.13 * np.abs(np.sin((q[:, 1] - 0.5) * np.pi / 0.85)) ** 0.6
    p = shell(F, lambda F: top(F, 0.55, 'crew', sleeveless(F, 1.42), opening(0.1)(F)), ease=roomy(0.26, 0.3), puff=puff, loose=5, hem=0.12)
    return [(merge([p, collar(F, 0.46, 0.22, 0.16, lean=0.1)]), {})]


@own('outer-puffer-jacket', 'satin', layer=True)
def _(F):
    along = lambda q: np.where(np.abs(q[:, 0]) > 1.75, np.hypot(np.abs(q[:, 0]) - 1.7, q[:, 1] - 5.3), q[:, 1] - 0.5)
    puff = lambda q: 0.13 * np.abs(np.sin(along(q) * np.pi / 0.85)) ** 0.6
    p = shell(F, lambda F: top(F, 0.55, 'crew', sleeve(F, 1.93), opening(0.1)(F)), ease=roomy(0.26, 0.3, 0.2), puff=puff, loose=5, hem=0.12)
    return [(merge([p, collar(F, 0.46, 0.22, 0.16, lean=0.1), cuffs(F, 1.88, 0.14, 0.24)]), {})]


@own('outer-sherwani', 'satin', layer=True, closed=True)
def _(F):
    p = shell(F, lambda F: top(F, 1.5, 'crew', sleeve(F, 1.95)), ease=roomy(0.2, 0.24, 0.17), loose=80, hem=0.08)
    q, _ = surface(F, p)
    low = skirt(F, 2.3, -3.3, ease=0.03, flare=0.45, folds=4, depth=0.04, over=q, rows=20)
    q2, _ = surface(F, merge([p, low]))
    trim = merge([collar(F, 0.44, 0.17, 0.1), cuffs(F, 1.88, 0.14, 0.24), placket(F, q2, 0.0, 5.45, 0.17, lift=0.03)])
    return [(merge([p, low]), {}), second(trim), fixed(buttons(F, q2, np.arange(5.2, 0.1, -0.55), 0.065, lift=0.07), GOLD, **METAL)]


@own('outer-long-coat', 'wool', layer=True)
def _(F):
    p = shell(F, lambda F: top(F, 1.5, 'coat', sleeve(F, 1.96), opening(0.3)(F)), ease=roomy(0.26, 0.32, 0.21), loose=80, hem=0.1)
    q, _ = surface(F, p)
    low = skirt(F, 2.4, -3.9, ease=0.03, flare=0.6, folds=4, depth=0.05, over=q, rows=20)
    r = low.fit(F.src.positions)
    ang = np.abs(np.arctan2(r[:, 0], r[:, 2] - 0.12))
    low = low.keep((ang[low.tris] > 0.24).all(1))
    return [(merge([p, low, collar(F, 0.34, 0.26, 0.42, fold=True, wide=0.6), cuffs(F, 1.88, 0.16, 0.23)]), {'double': True})]


# ---------------------------------------------------------------- footwear


def shoe(id, height, fabric='leather', ease=0.09, thick=(0.17, 0.32, 0.1), rough=0.45, **meta):
    def make(F):
        up = shell(F, lambda F: np.where(F.arm > 0.2, -1, height - F.p[:, 1]), ease=lambda q: np.where(q[:, 1] < -7.3, ease + 0.05, ease), loose=70, hem=0.06)
        return [(up, {'rough': rough}), second(sole(F, *thick), kind='plain', rough=0.75)]

    own(id, fabric, sole=thick[1], **meta)(make)


shoe('shoes-ankle-boots', -6.5)
shoe('shoes-knee-boots', -4.1, ease=0.11)
shoe('shoes-high-tops', -6.75, fabric='cotton', ease=0.1, thick=(0.15, 0.28, 0.12), rough=0.8)
shoe('shoes-chunky-boots', -6.2, ease=0.13, thick=(0.24, 0.5, 0.12))
shoe('shoes-rain-boots', -4.6, ease=0.16, rough=0.2)


@own('shoes-slides', 'leather', sole=0.22)
def _(F):
    return [(straps(F, [(1.55, 0.42)]), {'rough': 0.5}), second(sole(F, 0.12, 0.22, 0.04), **MATT)]


@own('shoes-sandals', 'leather', sole=0.2)
def _(F):
    a = straps(F, [(1.95, 0.13), (1.25, 0.13)])
    ankle = shell(F, lambda F: np.where(F.arm > 0.2, -1, 0.1 - np.abs(F.p[:, 1] + 7.12)), ease=0.05, loose=10, hem=0.05, fine=True)
    return [(merge([a, ankle]), {'rough': 0.5}), second(sole(F, 0.1, 0.2, 0.04), **MATT)]


@own('shoes-kolhapuri', 'leather', sole=0.16)
def _(F):
    return [(straps(F, [(1.3, 0.34)]), {'rough': 0.55}), second(sole(F, 0.12, 0.16, 0.03), fabric='leather', rough=0.6), fixed(straps_top(F), GOLD, **METAL)]


def straps_top(F):
    y, z = F.p[:, 1], F.p[:, 2]
    return shell(F, lambda F: np.where(y < -7.05, 0.05 - np.abs(z - 1.3), -1), ease=0.085, loose=6, hem=0.02, fine=True)


@own('shoes-mojari', 'satin', sole=0.12)
def _(F):
    y, z = F.p[:, 1], F.p[:, 2]
    up = shell(F, lambda F: np.where(F.arm > 0.2, -1, np.minimum(-7.35 - y, 9) - 0.9 * np.exp(-(((z - 0.75) / 0.85) ** 2)) * (y > -7.75)), ease=0.09, loose=60, hem=0.05, fine=True)
    tips = []
    for s in (1, -1):
        m = (np.sign(F.p[:, 0]) == s) & (y < -7.6)
        q = F.p[m]
        c = q[np.argmax(q[:, 2])]
        toe = np.array([q[q[:, 2] > c[2] - 0.35][:, 0].mean(), -7.92, c[2] - 0.05])
        path = toe + np.array([[0, 0, -0.35], [0, 0.0, 0.05], [0, 0.06, 0.3], [0, 0.22, 0.46], [0, 0.42, 0.42], [0, 0.5, 0.28]])
        tips.append(tube(smooth(path, 16), np.linspace(0.3, 0.04, 16), 10))
    p, t, u = join(tips)
    return [(merge([up, bind(F, p, outward_each(tips), u, mask=y < -7.5)]), {'rough': 0.5}), second(sole(F, 0.08, 0.12, 0.05), fabric='leather')]


# ---------------------------------------------------------------- on the head

HAT = {'hair': 7.95}


@own('head-cap', 'cotton', **HAT)
def _(F):
    crown, brim, knob = cap(F)
    crown.scale = brim.scale
    return [(merge([brim, crown]), {}), second(knob)]


@own('head-cap-back', 'cotton', **HAT)
def _(F):
    crown, brim, knob = cap(F)
    crown.scale = brim.scale
    back = brim
    q = back.fit(F.src.positions)
    r = q * [1, 1, -1] + [0, -0.1, 0.62]
    back = head_piece(F, r, brim.tris[:, ::-1], brim.uvs, [0, 8.0, -0.6])
    return [(merge([back, crown]), {}), second(knob)]


@own('head-beanie', 'knit', **HAT)
def _(F):
    return [(beanie(F), {})]


@own('head-bobble-hat', 'knit', **HAT)
def _(F):
    k = ball(np.array([0, 8.95, 0.25]), 0.27, 14)
    return [(beanie(F), {}), second(head_piece(F, k[0], outward(k[0], k[1], k[0].mean(0)), k[2], [0, 8.4, 0.3]), fabric='wool')]


def hat(id, brim, height, taper, droop, fabric='wool', line=7.86, **k):
    def make(F):
        h = dome_hat(F, brim, height, taper, droop, line)
        ring, _ = ring_band(F, line + 0.04, 0.16, gap=0.16)
        return [(h, {'double': True}), second(ring, fabric='satin')]

    own(id, fabric, **HAT)(make)


hat('head-sun-hat', 0.95, 0.72, 0.8, 0.22, 'knit')
hat('head-bucket-hat', 0.42, 0.66, 0.86, 0.34, 'cotton')
hat('head-cowboy-hat', 0.75, 0.92, 0.78, -0.12, 'leather')
hat('head-top-hat', 0.38, 1.5, 1.04, -0.05, 'satin')
hat('head-bowler', 0.3, 0.85, 0.66, -0.1, 'wool')


@own('head-turban', 'cotton', hair='all')
def _(F):
    return [(turban(F), {})]


@own('head-royal-turban', 'satin', hair='all')
def _(F):
    j = [ball(np.array([0, 8.35, 1.62]), 0.1, 10), tube(np.array([[0, 8.42, 1.6], [0, 8.75, 1.55], [0.02, 9.1, 1.4], [0.05, 9.35, 1.2]]), np.array([0.05, 0.12, 0.09, 0.01]), 8, flat=0.35, up=(1, 0, 0))]
    p, t, u = join(j)
    beadsy = [ball(np.array([np.sin(a) * 1.02, 8.16 + 0.1 * np.cos(a), 0.3 + np.cos(a) * 1.3]), 0.035, 6) for a in np.linspace(-0.9, 0.9, 19)]
    b, bt, bu = join(beadsy)
    return [(turban(F), {}), fixed(head_piece(F, p, outward_each(j), u, [0, 8.0, 1.4]), GOLD, **METAL), fixed(head_piece(F, b, outward_each(beadsy), bu, [0, 8.0, 1.4]), '#f3ede0', **GLOSS)]


@own('head-hijab', 'satin', hair='all', rough=0.8)
def _(F):
    return [(hijab(F), {})]


@own('head-crown', 'satin', hair=8.6)
def _(F):
    wave = lambda a: 0.62 + 0.38 * np.abs(((a * 8 / (2 * np.pi)) % 1) * 2 - 1)
    ring, (ang, r, c) = ring_band(F, 8.02, 0.62, gap=0.2, wave=wave, k=96)
    gems = [ball(np.array([np.sin(a) * (r.mean() * 0.9 + 0.1), 8.17, c[1] + np.cos(a) * (r.mean() * 1.12 + 0.07)]), 0.055, 7, (1, 1, 1)) for a in np.linspace(0, 2 * np.pi, 8, endpoint=False)]
    p, t, u = join(gems)
    return [(ring, METAL | {'double': True}), second(head_piece(F, p, outward_each(gems), u, [0, 8.4, 0.3]), **GLOSS)]


@own('head-headband', 'cotton')
def _(F):
    ring, _ = ring_band(F, 7.92, 0.24, gap=0.1)
    return [(ring, {})]


@own('head-headphones', 'leather')
def _(F):
    a = np.linspace(-1.75, 1.75, 30)
    band = tube(np.stack([np.sin(a) * 1.04, 7.45 + np.cos(a) * 1.28, np.full(30, 0.22)], 1), 0.075, 8, flat=1.7, up=(0, 0, 1))
    cups, pads = [], []
    for s in (1, -1):
        b = np.linspace(0, 2 * np.pi, 28, endpoint=False)
        prof = [(0.02, 0.36), (0.26, 0.35), (0.32, 0.28), (0.32, 0.14)]
        rows = np.stack([np.c_[np.full(28, s * (0.8 + d)), 7.2 + np.cos(b) * r * 1.15, 0.22 + np.sin(b) * r] for r, d in prof])
        p, t, u = sheet(rows)
        cups.append((p, outward(p, t, np.array([s * 0.7, 7.2, 0.22])), u))
        pads.append(tube(np.c_[np.full(28, s * 0.88), 7.2 + np.cos(b) * 0.26 * 1.15, 0.22 + np.sin(b) * 0.26], 0.085, 8, closed=True, up=(1, 0, 0)))
    p, t, u = join([band, *cups])
    q, w, v = join(pads)
    at = [0, 8.2, 0.3]
    return [(head_piece(F, p, outward_each([band, *cups]), u, at), {'rough': 0.35}), second(head_piece(F, q, outward_each(pads), v, at), rough=0.7)]


@own('head-flower-crown', 'satin')
def _(F):
    _, (ang, r, c) = ring_band(F, 8.0, 0.1, gap=0.12)
    flowers, hearts, leaves = [], [], []
    rr = np.interp(np.linspace(-np.pi, np.pi, 15, endpoint=False), ang, r)
    for i, a in enumerate(np.linspace(-np.pi, np.pi, 15, endpoint=False)):
        o = np.array([np.sin(a), 0, np.cos(a)])
        at = np.array([0, 8.02 + 0.05 * np.cos(a) + 0.03 * (i % 2), c[1]]) + o * (rr[i] + 0.12)
        side, up = np.cross([0, 1, 0], o), np.array([0, 1.0, 0])
        size = 0.17 if i % 3 else 0.23
        for ring_, n_, tilt in ((1.0, 6, 0.35), (0.6, 5, 0.75)):
            for k in range(n_):
                b = 2 * np.pi * k / n_ + ring_ * i
                d = side * np.cos(b) + up * np.sin(b)
                e = np.cross(o, d)
                u = np.linspace(0, 1, 5)
                rows = np.stack([at + d * size * ring_ * t + o * (0.03 + tilt * size * t**2) + np.linspace(-1, 1, 5)[:, None] * e * size * 0.5 * ring_ * np.sin(np.pi * (0.12 + 0.76 * t)) for t in u])
                p, t, uv = sheet(rows, closed=False)
                (flowers if i % 3 != 1 else hearts).append((p, outward(p, t, at - o), uv))
        for s in (1, -1):
            d = side * s + up * 0.25
            e = np.cross(o, d)
            rows = np.stack([at - o * 0.05 + d * (0.12 + 0.22 * t) + np.linspace(-1, 1, 3)[:, None] * e * 0.06 * np.sin(np.pi * (0.05 + 0.92 * t)) for t in np.linspace(0, 1, 5)])
            p, t, uv = sheet(rows, closed=False)
            leaves.append((p, outward(p, t, at - o * 2), uv))
    make = lambda parts: (lambda j: head_piece(F, j[0], j[1], j[2], [0, 8.4, 0.3]))(join(parts))
    return [(make(flowers), {'double': True}), second(make(hearts), double=True), fixed(make(leaves), '#4f7d3a', double=True)]


@own('head-party-hat', 'satin', hair=8.75)
def _(F):
    k = ball(np.array([0, 9.95, 0.28]), 0.15, 10)
    return [(cone_hat(F, 1.7), {}), second(head_piece(F, k[0], outward(k[0], k[1], k[0].mean(0)), k[2], [0, 8.4, 0.3]))]


@own('head-santa-hat', 'wool', **HAT)
def _(F):
    ring, _ = ring_band(F, 7.8, 0.34, gap=0.2)
    c = cone_hat(F, 1.75, fur=True)
    q = c.fit(F.src.positions)
    tip = q[len(q) - 20]
    k = ball(tip + [0.05, -0.02, 0], 0.2, 12)
    return [(c, {}), second(merge([ring, head_piece(F, k[0], outward(k[0], k[1], k[0].mean(0)), k[2], [0, 8.4, 0.3])]))]


@own('head-graduation-cap', 'satin', **HAT)
def _(F):
    ring, _ = ring_band(F, 7.85, 0.62, gap=0.13)
    s = 1.5
    p = np.array([[x, y, z] for y in (8.46, 8.54) for x, z in ((0, s), (s, 0), (0, -s), (-s, 0))], float) + [0, 0, 0.28]
    t = np.array([[4, 5, 6], [4, 6, 7], [0, 2, 1], [0, 3, 2]] + [f for i in range(4) for f in ([i, (i + 1) % 4, (i + 1) % 4 + 4], [i, (i + 1) % 4 + 4, i + 4])])
    v = p[t.ravel()]
    board = head_piece(F, v, np.arange(len(v)).reshape(-1, 3), v[:, [0, 2]], [0, 8.4, 0.3])
    cord = tube(np.array([[0, 8.57, 0.28], [0.7, 8.57, 0.6], [1.12, 8.56, 0.75], [1.18, 8.3, 0.78], [1.18, 7.9, 0.78]]), 0.025, 6)
    tas = tube(np.array([[1.18, 7.92, 0.78], [1.18, 7.8, 0.78], [1.18, 7.45, 0.78]]), np.array([0.03, 0.06, 0.08]), 8)
    j = join([cord, tas])
    return [(merge([board, ring]), {}), second(head_piece(F, j[0], j[1], j[2], [0, 8.4, 0.3]))]


# ---------------------------------------------------------------- eyes, ears, neck, wrists, back

for shape in ('round', 'square', 'rectangle', 'aviator', 'cat-eye', 'sport', 'oversized'):

    def _glasses(F, shape=shape):
        f, lens = glasses(F, shape)
        look = METAL if shape in ('aviator', 'round') else GLOSS
        return [(f, look), second(lens, kind='glass', double=True)]

    own(f'eyes-{shape}', None)(_glasses)

for kind in ('studs', 'hoops', 'drops', 'jhumka'):
    own(f'ears-{kind}', None)(lambda F, kind=kind: [(earrings(F, kind), METAL)])


def chain(id, drop, r, every, look, pendant=None, vee=0.6):
    def make(F):
        path = neck_loop(F, drop, vee=vee, gap=0.2)
        parts = [(on_chest(F, beads(path, r, every)), look)]
        if pendant:
            c = path[0] + [0, -0.12, 0.05]
            k = ball(c, 0.12, 12, (1, 1.15, 0.5)) if pendant != 'heart' else heart(c, 0.14)
            parts.append(second(on_chest(F, [k]), **(METAL if pendant == 'heart' else GLOSS)))
        return parts

    own(id, None)(make)


def heart(c, r):
    t = np.linspace(0, 2 * np.pi, 33)[:-1]
    x, y = np.sin(t) ** 3, (13 * np.cos(t) - 5 * np.cos(2 * t) - 2 * np.cos(3 * t) - np.cos(4 * t)) / 16
    rows = np.stack([np.stack([x * k * r, y * k * r, np.full(32, d * r)], 1) + c for k, d in ((0.02, 0.5), (0.55, 0.45), (0.9, 0.25), (1, 0), (0.9, -0.25), (0.02, -0.3))])
    p, tr, u = sheet(rows)
    return p, outward(p, tr, c), u


chain('neck-chain', 0.95, 0.035, 0.075, METAL)
chain('neck-pendant', 1.15, 0.024, 0.06, METAL, pendant='stone')
chain('neck-heart', 1.05, 0.024, 0.06, METAL, pendant='heart')
chain('neck-pearls', 0.62, 0.075, 0.15, GLOSS, vee=0.0)
chain('neck-mala', 2.6, 0.085, 0.175, MATT)


@own('neck-garland', 'satin')
def _(F):
    path = neck_loop(F, 3.3, side=1.0, gap=0.36, vee=0.5, n=70)
    a, b = [], []
    for i, c in enumerate(beads(path, 0.17, 0.2)):
        (b if i % 6 == 0 else a).append(c)
    return [(on_chest(F, a), {'fabric': 'wool'}), second(on_chest(F, b), fabric='wool')]


@own('neck-choker', 'satin')
def _(F):
    return [(shell(F, lambda F: np.where((F.arm < 0.2) & (F.p[:, 1] < 7), 0.12 - np.abs(F.p[:, 1] + 0.36 * (F.p[:, 2] - 0.2) - 6.38), -1), ease=0.03, loose=8, hem=0.03, fine=True), {})]


def tie_line(F):
    y = np.linspace(5.45, 2.1, 24)
    keep = (F.arm < 0.2) & (np.abs(F.p[:, 0]) < 0.35) & (F.p[:, 2] > 0.2)
    q = F.p[keep]
    z = np.array([q[np.abs(q[:, 1] - k) < 0.25][:, 2].max() for k in y])
    z = np.maximum.accumulate(z[::-1])[::-1] * 0.5 + z * 0.5
    return y, np.convolve(np.r_[z[:1], z[:1], z, z[-1:], z[-1:]], np.ones(5) / 5, 'valid') + 0.27


@own('neck-tie', 'satin')
def _(F):
    y, z = tie_line(F)
    t = np.linspace(0, 1, len(y))
    w = np.interp(t, [0, 0.05, 0.85, 1], [0.1, 0.12, 0.31, 0.02])
    u = np.linspace(-1, 1, 7)
    rows = np.stack([np.c_[u * a, np.full(7, k), d + 0.035 * (1 - u**2)] for k, d, a in zip(y, z, w)])
    p, tr, uv = sheet(rows, closed=False)
    b = np.linspace(0, 2 * np.pi, 18, endpoint=False)
    knot = np.stack([np.c_[np.cos(b) * r, np.full(18, h), z[0] + np.sin(b) * r * 0.55 - 0.02] for h, r in ((5.72, 0.05), (5.7, 0.17), (5.45, 0.12), (5.4, 0.03))])
    kp, kt, ku = sheet(knot)
    j = join([(p, outward(p, tr, np.array([0, 4, -3.0])), uv), (kp, outward(kp, kt, np.array([0, 5.55, z[0]])), ku)])
    return [(bind(F, *j, mask=(F.arm < 0.2) & (F.head < 0.4)), {'double': True})]


@own('neck-bow-tie', 'satin')
def _(F):
    z = tie_line(F)[1][0]
    parts = [ball(np.array([0, 5.72, z + 0.02]), 0.085, 10, (0.9, 1.1, 0.8))]
    for s in (1, -1):
        u = np.linspace(0, 1, 9)
        b = np.linspace(0, 2 * np.pi, 16, endpoint=False)
        rows = np.stack([np.c_[np.full(16, s * (0.04 + 0.42 * t)), 5.72 + np.cos(b) * (0.07 + 0.15 * t**0.8), z + np.sin(b) * (0.05 + 0.05 * np.sin(np.pi * t)) * (1 - 0.3 * t)] for t in u] + [np.c_[np.full(16, s * 0.46), np.full(16, 5.72), np.full(16, z)]])
        p, t, uv = sheet(rows)
        parts.append((p, outward(p, t, np.array([s * 0.25, 5.72, z])), uv))
    j = join(parts)
    return [(bind(F, *j, mask=(F.arm < 0.2) & (F.head < 0.4)), {})]


@own('neck-scarf', 'knit')
def _(F):
    a = np.linspace(0, 2 * np.pi, 48, endpoint=False)
    c, s = np.cos(a), np.sin(a)
    parts = []
    for k, (r, y, w) in enumerate(((0.92, 6.05, 0.23), (1.0, 5.82, 0.25), (0.88, 6.22, 0.17))):
        path = np.stack([s * r, y - 0.2 * c - 0.1 * np.maximum(c, 0) + 0.04 * np.sin(a * 3 + k), 0.24 + c * r * 0.95], 1)
        parts.append(tube(path, w * (1 + 0.12 * np.cos(a * 5 + k)), 10, closed=True, flat=0.75))
    y, z = tie_line(F)
    ends = []
    for sd, low in ((0.42, 1.9), (-0.3, 2.6)):
        t = np.linspace(0, 1, 20)
        yy = 5.75 + (low - 5.75) * t
        zz = np.interp(yy, y[::-1], z[::-1]) + 0.14
        u = np.linspace(-1, 1, 11)
        rows = np.stack([np.c_[sd + u * (0.2 + 0.16 * min(1, k * 3)), np.full(11, b), d + 0.05 * np.cos(u * 6) + 0.05 * (1 - u**2)] for k, b, d in zip(t, yy, zz)])
        p, tr, uv = sheet(rows, closed=False)
        ends.append((p, outward(p, tr, np.array([0, 4, -3.0])), uv))
    ring = on_chest(F, parts)
    j = join(ends)
    return [(merge([ring, bind(F, *j, mask=(F.arm < 0.2) & (F.head < 0.4))]), {'double': True})]


@own('neck-dupatta', 'satin')
def _(F):
    path = [[1.05, -1.6, 1.75], [1.05, 0.6, 1.85], [1.02, 2.6, 1.95], [1.0, 4.4, 1.95], [0.95, 5.65, 0.75], [0.6, 5.7, -0.4], [0, 5.45, -0.72], [-0.6, 5.7, -0.4], [-0.95, 5.65, 0.75], [-1.0, 4.4, 1.95], [-1.02, 2.6, 1.95], [-1.05, 0.6, 1.85], [-1.05, -1.6, 1.75]]
    ac = [[1, 0, 0]] * 4 + [[1, -0.1, -0.2], [0.5, 0.3, -0.6], [0, 1, 0], [-0.5, 0.3, -0.6], [-1, -0.1, -0.2]] + [[-1, 0, 0]] * 4
    p, x = drape(F, path, [0.5, 0.48, 0.45, 0.42, 0.4, 0.4, 0.42, 0.4, 0.4, 0.42, 0.45, 0.48, 0.5], ac, None, n=17, rows=90, gap=0.3, pleats=0.07, lines=6)
    return [(p, {'double': True}), second(edge_band(F, x, 1), double=True)]


@own('neck-lanyard', 'satin')
def _(F):
    path = neck_loop(F, 3.0, vee=1.1, gap=0.24)
    c = path[0]
    card = np.array([[x, y, 0.0] for y in (-0.15, -0.95) for x in (-0.3, 0.3)]) + c + [0, 0, 0.05]
    v = np.r_[card, card + [0, 0, -0.03]]
    t = np.array([[0, 2, 3], [0, 3, 1], [4, 7, 6], [4, 5, 7]])
    clip = ball(c + [0, -0.08, 0.03], 0.06, 8)
    return [(on_chest(F, [tube(path, 0.075, 6, closed=True, flat=1.0)]), {}), fixed(on_chest(F, [(v[t.ravel()], np.arange(12).reshape(-1, 3), np.tile([[0.5, 0.5]], (12, 1)))], flip=False), '#f6f7f9', **GLOSS), fixed(on_chest(F, [clip]), STEEL, **METAL)]


@own('wrist-watch', 'leather')
def _(F):
    band = wrist_band(F, 1.9, 0.11, 0.035)
    face, dial = watch_face(F)
    return [(band, {}), second(face, **METAL), fixed(dial, '#10151c', **GLOSS)]


@own('wrist-smart-watch', None)
def _(F):
    band = wrist_band(F, 1.9, 0.12, 0.035)
    face, dial = watch_face(F, 4.5)
    return [(band, MATT), second(face, **METAL), fixed(dial, '#0b0e13', **GLOSS)]


def watch_face(F, square=2.0):
    s = F.p[:, 0] > 0
    m = s & (F.arm > 0.4) & (np.abs(F.sleeve - 1.9) < 0.07)
    q = F.p[m]
    # the back of the hand faces up and out
    i = np.argmax(q @ np.array([0.45, 0.85, -0.2]))
    n = F.n[np.where(m)[0]][i]
    j = F.src.meta['joints']
    e, w = (F.src.positions[j[f'{k}____head']].mean(0) for k in ('lowerarm01.L', 'wrist.L'))
    d = (w - e) / np.linalg.norm(w - e)
    n = n - d * (n @ d)
    n /= np.linalg.norm(n)
    a = np.cross(n, d)
    b = np.linspace(0, 2 * np.pi, 32, endpoint=False)
    sup = lambda v: np.sign(v) * np.abs(v) ** (2 / square)
    c = q[i] + n * 0.02
    ring = lambda r, h: c + n * h + (sup(np.cos(b)) * r)[:, None] * d + (sup(np.sin(b)) * r)[:, None] * a
    p, t, u = sheet(np.stack([ring(0.21, 0), ring(0.225, 0.05), ring(0.21, 0.1), ring(0.18, 0.1), ring(0.18, 0.06)]))
    g, gt, gu = sheet(np.stack([ring(0.185, 0.085), ring(0.09, 0.087), ring(0.001, 0.088)]))
    ok = F.arm > 0.4
    return bind(F, p, outward(p, t, c), u, mask=ok), bind(F, g, outward(g, gt, c - n), gu, mask=ok)


@own('wrist-bangles', None)
def _(F):
    a = [wrist_band(F, x, 0.028, 0.07 + 0.012 * (i % 2), side=0) for i, x in enumerate(np.linspace(1.62, 1.92, 7))]
    return [(merge(a[::2]), METAL), second(merge(a[1::2]), **METAL)]


@own('wrist-bracelet', None)
def _(F):
    return [(wrist_band(F, 1.9, 0.035, 0.06, side=0), METAL)]


@own('wrist-sweatband', 'knit')
def _(F):
    return [(wrist_band(F, 1.82, 0.24, 0.07, side=0), {})]


@own('wrist-rakhi', 'satin')
def _(F):
    face, dial = watch_face(F)
    return [(wrist_band(F, 1.9, 0.03, 0.04), {}), fixed(face, GOLD, **METAL), second(dial, **GLOSS)]


@own('back-backpack', 'cotton')
def _(F):
    y = np.linspace(1.3, 5.2, 14)
    b = np.linspace(0, 2 * np.pi, 36, endpoint=False)
    sup = lambda v, n=4: np.sign(v) * np.abs(v) ** (2 / n)
    t = np.linspace(0, 1, 14)
    size = np.clip(np.sin(np.pi * (0.06 + 0.88 * t)) * 1.5, 0, 1) ** 0.5
    rows = np.stack([np.c_[sup(np.cos(b)) * 1.12 * s, np.full(36, k), -1.35 + sup(np.sin(b), 3) * (0.62 - 0.12 * q) * s] for k, s, q in zip(y, size, t)])
    c = np.array([0, 3.2, -1.35])
    cap_ = lambda r: np.repeat(r.mean(0)[None], 36, 0)
    p, tr, u = sheet(np.concatenate([[cap_(rows[0])], rows, [cap_(rows[-1])]]))
    bag = (p, outward(p, tr, c), u)
    y2 = np.linspace(1.6, 3.3, 9)
    rows = np.stack([np.c_[sup(np.cos(b)) * 0.85 * s, np.full(36, k), -1.92 + sup(np.sin(b), 3) * 0.3 * s] for k, s in zip(y2, np.sin(np.pi * np.linspace(0.08, 0.92, 9)) ** 0.35)])
    p, tr, u = sheet(np.concatenate([[cap_(rows[0])], rows, [cap_(rows[-1])]]))
    pocket = (p, outward(p, tr, np.array([0, 2.5, -1.9])), u)
    keep = (F.arm < 0.3) & (F.head < 0.3)
    straps_ = []
    for s in (1, -1):
        path = smooth([[s * 0.75, 5.0, -0.85], [s * 0.9, 5.65, -0.3], [s * 0.98, 5.8, 0.35], [s * 1.02, 5.1, 1.25], [s * 1.08, 4.0, 1.85], [s * 1.3, 2.8, 1.5], [s * 1.5, 2.2, 0.5], [s * 1.2, 1.9, -0.9]], 50)
        x = wrap(F, strip(F, path, np.full(50, 0.17), np.tile([[s, 0.12, 0.1]], (50, 1)), 7), gap=0.3, rounds=8, hold=(0, -1))
        p, tr, u = sheet(x, closed=False)
        straps_.append((p, outward(p, tr, np.array([0, 4, 0.2])), u))
    j = join([bag, pocket])
    k = join(straps_)
    return [(merge([bind(F, *j, mask=keep & (F.p[:, 2] < 0)), bind(F, *k, mask=keep)]), {'double': True}), second(zipper(F, keep), kind='plain')]


def zipper(F, keep):
    a = np.linspace(0.12, np.pi - 0.12, 24)
    p, t, u = tube(np.stack([np.cos(a) * 0.98, 4.05 + np.sin(a) * 0.95, np.full(24, -1.78)], 1), 0.03, 6)
    return bind(F, p, t, u, mask=keep & (F.p[:, 2] < 0))


@own('back-cape', 'satin', layer=True)
def _(F):
    b = np.linspace(-1.95, 1.95, 41) + np.pi
    rows = []
    for t in np.linspace(0, 1, 26):
        r = 0.95 + 0.75 * min(1, t * 6) ** 0.6 + 0.75 * t
        fold = 0.09 * np.cos(b * 9) * min(1, t * 3) * (0.5 + t)
        y = 6.0 - 0.35 * min(1, t * 6) - 9.2 * t
        rows.append(np.stack([np.sin(b) * (r + fold) * 1.08, np.full(41, y), 0.15 + np.cos(b) * (r * 0.82 + fold)], 1))
    p, tr, u = sheet(wrap(F, np.stack(rows), gap=0.3, rounds=3), closed=False)
    pin = [ball(np.array([s * 0.75, 5.55, 1.0]), 0.11, 9, (1, 1, 0.6)) for s in (1, -1)]
    from garments import hang

    c = hang(F, p, outward(p, tr, np.array([0, 2, 0.1])), u)
    up = bind(F, p, c.tris, u, mask=(F.arm < 0.2) & (F.head < 0.3) & (F.p[:, 1] > 1.8))
    high = p[:, 1] > 2.6
    for k in ('refs', 'weights', 'offsets'):
        getattr(c, k)[high] = getattr(up, k)[high]
    return [(c, {'double': True}), fixed(on_chest(F, pin), GOLD, **METAL)]


# ---------------------------------------------------------------- CC0 MakeHuman pieces, by plain names
# id: (file, part, options). part: 'all', 'top' or 'bottom'. mask: keep shirts and ties undyed.

SOURCE = {
    'top-fitted-tee': ('outfit_female_casualsuit01', 'top', {}),
    'top-classic-tee': ('outfit_male_casualsuit06', 'top', {}),
    'top-long-sleeve': ('outfit_male_casualsuit02', 'top', {}),
    'top-striped-shirt': ('outfit_male_casualsuit03', 'top', {'as_made': True}),
    'top-blouse': ('outfit_female_elegantsuit01', 'top', {'as_made': True}),
    'top-sport-crop': ('outfit_female_sportsuit01', 'top', {}),
    'top-field-jacket': ('outfit_male_casualsuit05', 'top', {'as_made': True}),
    'top-suit-jacket': ('outfit_male_elegantsuit01', 'top', {'as_made': True, 'mask': 0.07}),
    'top-double-breasted': ('outfit_toigo_male_double-breasted_suit', 'top', {'as_made': True, 'mask': 0.1}),
    'top-dinner-jacket': ('outfit_toigo_suit_with_dinner_jacket', 'top', {'as_made': True, 'mask': 0.85}),
    'top-tuxedo': ('outfit_toigo_suit_with_jacket_and_bowtie', 'top', {'as_made': True, 'mask': 0.1}),
    'top-fitted-blazer': ('outfit_toigo_female_suit', 'top', {'as_made': True, 'mask': 0.1}),
    'top-double-breasted-blazer': ('outfit_toigo_female_double-breasted_suit', 'top', {'as_made': True, 'mask': 0.12}),
    'top-halter': ('outfit_toigo_dress_with_tiered_skirt', 'top', {'as_made': True}),
    'bottom-jeans': ('outfit_male_casualsuit02', 'bottom', {'as_made': True}),
    'bottom-skinny-jeans': ('outfit_female_casualsuit01', 'bottom', {'as_made': True}),
    'bottom-denim-shorts': ('outfit_female_casualsuit02', 'bottom', {'as_made': True}),
    'bottom-pencil-skirt': ('outfit_female_elegantsuit01', 'bottom', {}),
    'bottom-formal-trousers': ('outfit_male_elegantsuit01', 'bottom', {}),
    'bottom-suit-trousers': ('outfit_toigo_male_double-breasted_suit', 'bottom', {}),
    'bottom-slim-trousers': ('outfit_toigo_female_double-breasted_suit', 'bottom', {}),
    'bottom-tiered-skirt': ('outfit_toigo_dress_with_tiered_skirt', 'bottom', {'as_made': True}),
    'dress-wrap-midi': ('outfit_aethelraed_flapper_dress', 'top', {'as_made': True}),
    'dress-shirt-and-chinos': ('outfit_male_casualsuit01', 'all', {'as_made': True}),
    'dress-overalls': ('outfit_male_worksuit01', 'all', {'as_made': True}),
    'dress-kimono': ('outfit_mindfront_kimono', 'all', {'as_made': True, 'double': True}),
    'dress-corset': ('outfit_toigo_bodice_dress_with_lace_ruffle_skirt', 'all', {'as_made': True}),
    'dress-bodycon': ('outfit_toigo_cut_out_dress', 'all', {'as_made': True}),
    'dress-halter-midi': ('outfit_toigo_halter_dress_midi', 'all', {'as_made': True}),
    'dress-strapless': ('outfit_toigo_strapless_ruffle_top_dress', 'all', {'as_made': True}),
    'dress-tunic': ('outfit_wdg_mycenaean_tunic', 'all', {'as_made': True}),
    'shoes-sneakers': ('shoes_shoes01', 'all', {}),
    'shoes-flats': ('shoes_shoes02', 'all', {}),
    'shoes-trainers': ('shoes_shoes03', 'all', {}),
    'shoes-oxfords': ('shoes_shoes04', 'all', {}),
    'shoes-loafers': ('shoes_shoes05', 'all', {}),
    'shoes-formal': ('shoes_shoes06', 'all', {}),
    'head-fedora': ('hat_fedora01', 'all', {'hair': 7.95}),
    'head-tilted-fedora': ('hat_fedora_cocked', 'all', {'hair': 7.95}),
}

HAIR = {
    'afro': 'afro01', 'side-bob': 'bob01', 'long-fringe-bob': 'bob02', 'low-braid': 'braid01',
    'locs': 'culturalibre_hair_01', 'textured-crop': 'culturalibre_hair_02', 'swept-back': 'culturalibre_hair_05',
    'double-braid': 'elvs_double_mh_braid', 'french-braid': 'elvs_french_braid_variation',
    'braided-bun': 'elvs_reverse_french_braid_bun', 'long-straight': 'long01', 'ponytail': 'ponytail01',
    'high-bun': 'rehmanpolanski_hair_bun_brown', 'spiky-crop': 'short01', 'short-textured': 'short02',
    'side-part': 'short03', 'short-neat': 'short04', 'blunt-bob': 'toigo_blunt_bob',
    'blunt-bob-fringe': 'toigo_blunt_bob_with_bangs', 'curled-bob': 'toigo_curled_under_bob',
    'curled-bob-fringe': 'toigo_curled_under_bob_with_bangs', 'inverted-bob': 'toigo_inverted_bob',
    'inverted-bob-fringe': 'toigo_inverted_bob_with_bangs',
}  # fmt: skip
