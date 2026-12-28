"""Skin work: a clean base skin, painted-on masks (make-up, freckles, stubble) and short 'fur' hair."""
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter

from cloth import cut
from common import BODY_VERTS
from fabric import noise
from proxies import Piece


def uv_places(src, size):
    """The base-body position behind every texel of the skin."""
    out = np.full((size, size, 3), np.nan, np.float32)
    P = src.positions[src.tris]
    UV = src.uvs[src.uvtris].astype(np.float64)
    X, Y = UV[..., 0] * size - 0.5, (1 - UV[..., 1]) * size - 0.5
    for p, x, y in zip(P, X, Y):
        x0, x1 = max(int(np.floor(x.min())), 0), min(int(np.ceil(x.max())), size - 1)
        y0, y1 = max(int(np.floor(y.min())), 0), min(int(np.ceil(y.max())), size - 1)
        d = (y[1] - y[2]) * (x[0] - x[2]) + (x[2] - x[1]) * (y[0] - y[2])
        if x1 < x0 or y1 < y0 or abs(d) < 1e-9:
            continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        a = ((y[1] - y[2]) * (gx - x[2]) + (x[2] - x[1]) * (gy - y[2])) / d
        b = ((y[2] - y[0]) * (gx - x[2]) + (x[0] - x[2]) * (gy - y[2])) / d
        c = 1 - a - b
        ok = (a > -0.02) & (b > -0.02) & (c > -0.02)
        out[gy[ok], gx[ok]] = a[ok, None] * p[0] + b[ok, None] * p[1] + c[ok, None] * p[2]
    miss = np.isnan(out[..., 0])
    d, idx = distance_transform_edt(miss, return_indices=True)
    out = out[idx[0], idx[1]]
    out[d > 6] = -99
    return out


def clean_skin(im, places):
    """Plain skin on the trunk: nothing there needs detail, and it is always under clothes."""
    a = np.asarray(im.convert('RGB'), np.float32)
    x, y, z = np.moveaxis(places, 2, 0)
    n = len(a)
    soft = np.stack([gaussian_filter(a[..., k], n / 22) for k in range(3)], 2)
    chest = np.exp(-(((np.abs(x) - 0.75) / 0.42) ** 2 + ((y - 3.55) / 0.5) ** 2) ** 2) * (z > 0.5)
    pelvis = (np.abs(x) < 1.0) * (y < 1.0) * (y > -1.2)
    pelvis = gaussian_filter(pelvis.astype(np.float32), n / 200)
    m = np.clip(chest + pelvis, 0, 1)[..., None]
    mid = np.median(a[(y > 1.5) & (y < 3) & (np.abs(x) < 1)], 0)
    blot = np.where((np.abs(x) < 1.0) & (y < 0.9) & (y > -1.2), 1.0, 0)[..., None]
    soft = soft * (1 - blot) + mid * blot
    return Image.fromarray((a * (1 - m) + soft * m).clip(0, 255).astype(np.uint8))


def landmarks(src):
    """Where the features sit on the base face."""
    j = src.meta['joints']
    p = src.positions
    eye = p[j['eye.L____head']].mean(0)
    face = p[:BODY_VERTS]
    nose = face[(np.abs(face[:, 0]) < 0.12) & (face[:, 1] > 6.4) & (face[:, 1] < 7.6)]
    nose = nose[np.argmax(nose[:, 2])]
    return eye, nose


def masks(src, places, red):
    """Painted masks: two RGB pictures. `red`: how red the source face is, which finds the lips."""
    x, y, z = np.moveaxis(places, 2, 0)
    ax = np.abs(x)
    eye, nose = landmarks(src)
    n = len(x)
    g = lambda cx, cy, rx, ry, k=2: np.exp(-((np.abs((ax - cx) / rx) ** k + np.abs((y - cy) / ry) ** k)))
    front = z > 0.6
    grain = noise(n, 60, n / 5, n / 5)
    mouth_y = nose[1] - 0.25
    lips = red * (ax < 0.34) * (np.abs(y - mouth_y) < 0.17) * (z > 1.1)
    lips = np.clip(gaussian_filter(lips.astype(np.float32), 1.0), 0, 1)
    blush = g(eye[0] + 0.2, nose[1] + 0.05, 0.3, 0.2) * front
    lid = np.clip((y - eye[1] + 0.03) / 0.08, 0, 1) * g(eye[0] + 0.02, eye[1] + 0.09, 0.27, 0.15, 3) * front
    liner = g(eye[0], eye[1] + 0.015, 0.235, 0.07, 6) * front
    dots = noise(n, 61, n / 16, n / 16)
    freck = np.clip((dots - 1.25) * 2.2, 0, 1) * np.clip(g(eye[0] * 0.8, nose[1] + 0.12, 0.62, 0.24) + g(0, nose[1] + 0.15, 0.3, 0.2), 0, 1) * front
    # stubble: where a beard grows, as fine speckle
    speck = np.clip(0.55 + grain * 0.42, 0, 1)
    b = beard_field(places, 'full')
    stubble = np.clip(b * 3.5, 0, 1) * speck
    scalp = np.clip(scalp_field(places) * 4, 0, 1) * speck
    tache = np.clip(beard_field(places, 'moustache') * 6, 0, 1) * speck
    bindi = np.clip((0.055 - np.hypot(x, y - eye[1] - 0.36)) * 40, 0, 1) * front
    rgb = lambda *c: Image.fromarray((np.dstack(c).clip(0, 1) * 255).astype(np.uint8))
    return rgb(lips, blush, lid), rgb(freck, stubble, scalp), rgb(liner, tache, bindi)


def beard_field(p, kind):
    """Positive where hair grows (base-face places, decimetres)."""
    x, y, z = np.moveaxis(np.asarray(p, float), -1, 0)
    ax = np.abs(x)
    ear = 6.98  # where sideburns meet the hair
    # from the ear down the cheek and across under the lip
    cheek = np.interp(ax, [0, 0.3, 0.42, 0.6, 0.72, 0.9], [6.5, 6.53, 6.63, 6.76, 7.0, ear + 0.35])
    neck = np.interp(z, [0.2, 0.7, 1.1, 1.6], [6.45, 6.12, 6.08, 6.1])
    jaw = np.minimum(np.minimum(cheek - y, y - neck), (z - 0.36) * 1.2)
    lip = np.minimum(np.minimum(0.38 - ax, 6.87 - 0.17 * (ax / 0.35) ** 2 - y), np.minimum(y - (6.72 - 0.9 * np.clip(ax - 0.2, 0, 1)), z - 1.1))
    side = np.minimum(np.minimum(0.43 - ax, ax - 0.27), np.minimum(6.74 - y, np.minimum(y - 6.2, z - 0.9)))
    chin = np.minimum(np.minimum(0.29 - ax, 6.48 - y), np.minimum(y - 6.05, z - 0.95))
    soul = np.minimum(np.minimum(0.075 - ax, 6.56 - y), np.minimum(y - 6.4, z - 1.1))
    # The upper lip is narrow: full growth close to its edge, and none on the ears.
    lip, side = lip * 2.4, side * 1.8
    jaw = np.where((z < 0.62) & (y > 6.85), np.minimum(jaw, 0.74 - ax), jaw)
    if kind in ('full', 'long'):
        return np.maximum(jaw, np.maximum(lip, side))
    if kind == 'jawline':
        low = np.interp(ax, [0, 0.4, 0.66, 0.8, 0.9], [6.33, 6.38, 6.56, 6.86, ear + 0.3])
        return np.minimum(jaw, low - y)
    if kind == 'moustache':
        return lip
    if kind == 'goatee':
        return np.maximum(chin, soul)
    if kind == 'circle':
        return np.maximum(np.maximum(chin, lip), np.maximum(side, soul))
    if kind == 'anchor':
        return np.maximum(np.maximum(np.minimum(jaw, np.interp(ax, [0, 0.3, 0.6], [6.4, 6.3, 6.25]) - y), lip), soul)
    raise KeyError(kind)


def scalp_field(p):
    x, y, z = np.moveaxis(np.asarray(p, float), -1, 0)
    ax = np.abs(x)
    a = np.arctan2(ax, z - 0.2)  # 0 front, pi back
    line = np.interp(a, [0, 0.4, 0.55, 0.7, 0.82, 0.95, 1.13, 1.25, 1.75, 1.95, 2.3, 3.2], [7.99, 7.98, 7.86, 7.62, 7.3, 7.06, 7.02, 7.5, 7.46, 7.0, 6.62, 6.5])
    return np.minimum(y - line, 0.6)


def fur(form, field, length, density=3.2):
    """The skin short hair grows from; the app stacks thin copies of it, each with fewer strands.

    UV holds the strand pattern, `prints` how long the hair is there and how near its edge.
    """
    refs, w, uv, t = cut(form, lambda F: field(F.p), fine=False)
    x = (form.p[refs] * w[..., None]).sum(1)
    n = (form.n[refs] * w[..., None]).sum(1)
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    edge = np.clip(field(x) / 0.14, 0, 1)
    long = length(x) if callable(length) else np.full(len(x), length)
    a = np.arctan2(x[:, 0], x[:, 2] - 0.2)
    side = np.stack([a * 1.05, x[:, 1]], 1) * density
    crown = np.clip((x[:, 1] - 7.9) / 0.3, 0, 1)[:, None]
    uv = side * (1 - crown) + (x[:, [0, 2]] * density + [0, 3.0]) * crown
    y = x + n * 0.012
    return Piece(refs, w, y - (form.src.positions[refs] * w[..., None]).sum(1), t, uv, None), np.stack([long, edge], 1)


def strands(size=512, seed=3, n=9000, curl=False):
    """Strand tile: brightness is how long the strand at that spot is; a second channel its shade."""
    r = np.random.default_rng(seed)
    y, x = np.mgrid[:size, :size].astype(np.float32)
    best = np.zeros((size, size), np.float32)
    shade = np.zeros_like(best)
    rad = size / 100 if not curl else size / 60
    k = int(rad * 2 + 2)
    gy, gx = np.mgrid[-k : k + 1, -k : k + 1]
    for cx, cy, h, c in zip(*(r.random(n) for _ in range(4))):
        px, py = int(cx * size), int(cy * size)
        h = 0.35 + 0.65 * h
        v = h * np.clip(1.25 - np.hypot(gx, gy) / rad, 0, 1)
        iy, ix = (py + gy) % size, (px + gx) % size
        old = best[iy, ix]
        take = v > old
        best[iy, ix] = np.where(take, v, old)
        shade[iy, ix] = np.where(take, 0.62 + 0.38 * c, shade[iy, ix])
    return Image.fromarray((np.dstack([best, shade, best * 0]) * 255).clip(0, 255).astype(np.uint8))
