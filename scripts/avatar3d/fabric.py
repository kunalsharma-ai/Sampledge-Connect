"""Tiling fabrics and prints, drawn here from noise and simple shapes (no source pictures)."""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from textures import normal_from, save

PERIOD = {'trunk': 8.0, 'arm': 4.0}  # decimetres round the body and round a sleeve


def print_uvs(form, piece):
    """Second UVs in decimetres, so weave and prints keep one scale on every garment."""
    q = piece.fit(form.src.positions)
    refs = piece.refs[np.arange(len(piece.refs)), piece.weights.argmax(1)]
    arm = (form.arm[np.minimum(refs, len(form.arm) - 1)] > 0.5)[piece.tris].sum(1) >= 2
    j = form.src.meta['joints']
    a, b = (form.src.positions[j[f'{n}____head']].mean(0) for n in ('upperarm01.L', 'wrist.L'))
    d = (b - a) / np.linalg.norm(b - a)
    e = np.cross(d, [0, 0, 1.0])
    e /= np.linalg.norm(e)
    f = np.cross(d, e)
    m = np.c_[np.abs(q[:, 0]), q[:, 1:]] - a
    sleeve = np.stack([np.arctan2(m @ e, m @ f) / (2 * np.pi) * PERIOD['arm'], -(m @ d)], 1)
    trunk = np.stack([np.arctan2(q[:, 0], q[:, 2] - 0.1) / (2 * np.pi) * PERIOD['trunk'], q[:, 1]], 1)
    t = piece.tris
    uv = np.where(arm[:, None, None], sleeve[t], trunk[t])
    wrap = np.where(arm, PERIOD['arm'], PERIOD['trunk'])[:, None]
    u = uv[..., 0]
    turn = (u.max(1, keepdims=True) - u) > wrap / 2
    key = t * 4 + arm[:, None] * 2 + turn
    uv[..., 0] = u + turn * wrap
    _, first, inv = np.unique(key.ravel(), return_index=True, return_inverse=True)
    v = t.ravel()[first]
    from proxies import Piece

    out = Piece(piece.refs[v], piece.weights[v], piece.offsets[v], inv.reshape(-1, 3), piece.uvs[v], piece.scale)
    return out, uv.reshape(-1, 2)[first]


def noise(size, seed, fx, fy, power=1.0):
    """Periodic noise whose features are about 1/fx wide and 1/fy tall (parts of the tile)."""
    r = np.random.default_rng(seed)
    x = np.fft.fft2(r.standard_normal((size, size)))
    k = np.fft.fftfreq(size) * size
    band = np.hypot(k[None] / fx, k[:, None] / fy)
    y = np.fft.ifft2(x * np.exp(-((band - 1) ** 2) * 2.5) * (band > 0)).real
    return y / y.std() * power


def creases(size, seed, amount):
    """Soft folds: long, mostly upright and rounded."""
    n = np.tanh(noise(size, seed, 2, 0.8) * 0.9) + 0.35 * noise(size, seed + 1, 4, 1.8) + 0.05 * noise(size, seed + 2, 9, 5)
    n = n - n.mean()
    return n / n.std() * amount


def weave(size, kind):
    y, x = np.mgrid[:size, :size]
    t = 2 * np.pi
    if kind == 'knit':  # ribs of little V stitches, 64 across
        n = 64
        u = (x * n / size) % 1 - 0.5
        return np.cos(t * (y * n * 1.25 / size + np.abs(u) * 0.9)) * 0.5 + np.cos(t * u) * 0.8
    if kind == 'denim':
        return np.cos(t * (x + y) * 160 / size) + 0.5 * np.cos(t * (x - y * 2) * 64 / size)
    if kind == 'wool':
        return np.cos(t * (np.abs((x * 32 / size) % 2 - 1) * 1.0 + y * 64 / size)) + noise(size, 5, 150, 150) * 0.4
    if kind == 'leather':
        n = noise(size, 8, 60, 60)
        return -np.exp(-np.abs(n) * 3) * 2.2 + noise(size, 9, 25, 25) * 0.4
    if kind == 'satin':
        return noise(size, 3, 6, 200) * 0.15
    return np.cos(t * x * 128 / size) * np.cos(t * y * 128 / size) + noise(size, 4, 120, 120) * 0.35


# fold depth, weave depth, normal strength, how much shade the folds carry
FABRICS = {
    'cotton': (1.0, 0.10, 1.0, 0.10),
    'knit': (0.55, 0.5, 1.0, 0.13),
    'denim': (0.7, 0.24, 1.0, 0.16),
    'wool': (0.5, 0.26, 1.0, 0.08),
    'satin': (1.15, 0.05, 1.3, 0.08),
    'leather': (0.75, 0.3, 1.1, 0.07),
}


def write_fabrics(out, size=1024):
    looks = {}
    for i, (name, (fold, thread, k, shade)) in enumerate(FABRICS.items()):
        c, w = creases(size, 40 + i * 10, 1.0), weave(size, name)
        h = c * fold * 4.5 + w * thread * 1.5
        dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * k
        dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * k
        n = np.dstack([-dx, dy, np.ones_like(h)])
        n /= np.linalg.norm(n, axis=2, keepdims=True)
        save(Image.fromarray(((n * 0.5 + 0.5) * 255).astype(np.uint8)), f'{out}/fab-{name}-n.webp', 76)
        g = np.clip(0.8 + c * shade * 0.17 + w * thread * 0.14, 0.35, 1)
        save(Image.fromarray((np.repeat(g[..., None], 3, 2) * 255).astype(np.uint8)), f'{out}/fab-{name}.webp', 80)
        looks[name] = {'avg': round(float((g**2.2).mean()), 3)}
    return looks


def tile(draw, size=1024, soft=1.0):
    """Runs `draw(d, S)` on a 3x3 field so shapes wrap, at double size, and takes the middle."""
    S = size * 2
    im = Image.new('L', (S, S), 0)
    acc = np.zeros((S, S), np.uint8)
    for ox in (-1, 0, 1):
        for oy in (-1, 0, 1):
            im = Image.new('L', (S, S), 0)
            d = ImageDraw.Draw(im)
            draw(Pen(d, S, ox, oy))
            acc = np.maximum(acc, np.asarray(im))
    return Image.fromarray(acc).resize((size // 2, size // 2), Image.LANCZOS)


class Pen:
    """Draws in tile units (0..1), shifted by whole tiles."""

    def __init__(self, d, S, ox, oy):
        self.d, self.S, self.ox, self.oy = d, S, ox, oy

    def pts(self, p):
        return [((x + self.ox) * self.S, (y + self.oy) * self.S) for x, y in p]

    def poly(self, p, v=255):
        self.d.polygon(self.pts(p), fill=v)

    def dot(self, x, y, r, v=255):
        (a, b), (c, e) = self.pts([(x - r, y - r), (x + r, y + r)])
        self.d.ellipse((a, b, c, e), fill=v)

    def petal(self, x, y, ang, length, width, v=255, off=0.0):
        t = np.linspace(0, 2 * np.pi, 24)
        u = off + length * (0.5 - 0.5 * np.cos(t))
        w = width * np.sin(t) * (0.6 + 0.4 * (0.5 - 0.5 * np.cos(t)))
        c, s = np.cos(ang), np.sin(ang)
        self.poly(list(zip(x + u * c - w * s, y + u * s + w * c)), v)

    def flower(self, x, y, r, n=5, turn=0.0, v=255, eye=90):
        for k in range(n):
            self.petal(x, y, turn + 2 * np.pi * k / n, r, r * 0.34, v)
        self.dot(x, y, r * 0.24, eye)

    def star(self, x, y, r, turn=-np.pi / 2, v=255):
        self.poly([(x + (r if k % 2 == 0 else r * 0.42) * np.cos(turn + k * np.pi / 5), y + (r if k % 2 == 0 else r * 0.42) * np.sin(turn + k * np.pi / 5)) for k in range(10)], v)

    def heart(self, x, y, r, v=255):
        t = np.linspace(0, 2 * np.pi, 40)
        self.poly(list(zip(x + r * np.sin(t) ** 3, y - r * (13 * np.cos(t) - 5 * np.cos(2 * t) - 2 * np.cos(3 * t) - np.cos(4 * t)) / 16)), v)

    def paisley(self, x, y, r, turn=0.0, flip=1, v=255):
        t = np.linspace(0, 1, 40)
        cx = np.where(t < 1, np.cos(2 * np.pi * t), 0) * (0.62 * np.sin(np.pi * t) ** 0.7)
        cy = -np.cos(np.pi * t * 2) * 0.5
        bend = 0.55 * np.clip(-cy, 0, 1) ** 2
        px, py = (np.sin(2 * np.pi * t) * 0.42 * (0.55 + cy) + bend) * flip, cy + 0 * cx
        c, s = np.cos(turn), np.sin(turn)
        for k, col in ((1.0, v), (0.72, 0), (0.5, v)):
            X, Y = px * k * r * 2, (py * k + 0.08 * (1 - k)) * r * 2
            self.poly(list(zip(x + X * c - Y * s, y + X * s + Y * c)), col)


def write_prints(out, size=1024):
    """White = second colour. One tile is 2 dm; stripes and checks are exact, so they always meet."""
    n = size // 2
    y, x = np.mgrid[:n, :n] / n
    im = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))
    edge = lambda v, w: np.clip((w / 2 - np.abs((v % 1) - 0.5)) * 40 + 0.5, 0, 1)
    r = np.random.default_rng(7)
    spots = [(0.12, 0.15), (0.62, 0.08), (0.36, 0.42), (0.86, 0.38), (0.14, 0.7), (0.6, 0.66), (0.9, 0.86), (0.36, 0.92)]

    def floral(p):
        for i, (a, b) in enumerate(spots):
            p.flower(a, b, 0.105 if i % 2 else 0.075, 5 + i % 2, i * 0.7)
            for s in (0.6, 2.1):
                p.petal(a, b, i * 1.3 + s, 0.09, 0.02, 170, 0.1)
        for a, b in r2:
            p.dot(a, b, 0.012, 200)

    r2 = r.random((26, 2)).tolist()

    def bandhani(p):
        for i in range(8):
            for j in range(8):
                a, b = (i + 0.5 * (j % 2)) / 8, j / 8
                if (i + j) % 4 == 0:
                    for k in range(8):
                        p.dot(a + 0.042 * np.cos(k * np.pi / 4), b + 0.042 * np.sin(k * np.pi / 4), 0.0085)
                p.dot(a, b, 0.013)
                p.dot(a, b, 0.005, 60)

    def block(p):
        for i in range(4):
            for j in range(4):
                a, b = (i + 0.5 * (j % 2)) / 4 + 0.06, j / 4 + 0.12
                for s in (-0.75, -0.38, 0, 0.38, 0.75):
                    p.petal(a, b, -np.pi / 2 + s, 0.075 - abs(s) * 0.02, 0.011)
                p.petal(a, b, np.pi / 2, 0.045, 0.006)
                p.petal(a, b + 0.03, np.pi / 2 - 1, 0.03, 0.007)
                p.petal(a, b + 0.03, np.pi / 2 + 1, 0.03, 0.007)

    def paisley(p):
        for i in range(2):
            for j in range(2):
                a, b = (i + 0.5 * (j % 2)) / 2 + 0.2, j / 2 + 0.25
                p.paisley(a, b, 0.13, 0.35 * (1 if j else -1), 1 if j else -1)
                for k in range(9):
                    t = k * 2 * np.pi / 9
                    p.dot(a + 0.19 * np.cos(t), b + 0.2 * np.sin(t), 0.009)

    def stars(p):
        for i, (a, b) in enumerate(spots):
            p.star(a, b, 0.055 if i % 2 else 0.035, -np.pi / 2 + i * 0.2)

    def hearts(p):
        for i, (a, b) in enumerate(spots):
            p.heart(a, b, 0.05 if i % 2 else 0.035)

    def leaves(p):
        for i, (a, b) in enumerate(spots):
            for k in range(7):
                s = 1 if k % 2 else -1
                p.petal(a + 0.02 * k * np.cos(i), b + 0.02 * k * np.sin(i), i + s * 0.9, 0.11 - k * 0.008, 0.014)

    blob = noise(n, 21, 7, 7)
    fine = noise(n, 22, 16, 16)
    spot = noise(n, 23, 9, 9)
    prints = {
        'stripes': im(edge(y * 8, 0.5)),
        'breton': im(edge(y * 10, 0.3)),
        'pinstripe': im(edge(x * 16, 0.09)),
        'bars': im(edge(x * 8, 0.45)),
        'gingham': im((edge(x * 8, 0.5) + edge(y * 8, 0.5)) / 2),
        'plaid': im(0.45 * edge(x * 2, 0.45) + 0.45 * edge(y * 2, 0.45) + 0.4 * edge(x * 2 + 0.5, 0.05) + 0.4 * edge(y * 2 + 0.5, 0.05)),
        'polka': tile(lambda p: [p.dot((i + 0.5 * (j % 2)) / 5, j / 6, 0.038) for i in range(5) for j in range(6)]),
        'pin-dot': tile(lambda p: [p.dot((i + 0.5 * (j % 2)) / 12, j / 12, 0.011) for i in range(12) for j in range(12)]),
        'floral': tile(floral),
        'leaves': tile(leaves),
        'stars': tile(stars),
        'hearts': tile(hearts),
        'bandhani': tile(bandhani),
        'block-print': tile(block),
        'paisley': tile(paisley),
        'chevron': im(edge((y * 8 + np.abs((x * 8) % 2 - 1)), 0.5)),
        'ikat': im(np.clip((0.55 - np.abs((x * 4) % 1 - 0.5) - np.abs((y * 2) % 1 - 0.5) + fine * 0.035) * 14, 0, 1) - np.clip((0.25 - np.abs((x * 4) % 1 - 0.5) - np.abs((y * 2) % 1 - 0.5) + fine * 0.03) * 14, 0, 1)),
        'camo': im(np.clip(blob * 6 + 0.5, 0, 1) * 0.55 + np.clip(spot * 6 - 2, 0, 1) * 0.45),
        'leopard': im(np.clip((0.55 - np.abs(spot - 1.0) * 1.6 + fine * 0.25) * 6, 0, 1)),
        'tie-dye': im(0.5 + 0.5 * np.sin(blob * 2.2 + fine * 0.5)),
    }  # fmt: skip
    for k, v in prints.items():
        save(v.convert('RGB'), f'{out}/print-{k}.webp', 78)
    return list(prints)
