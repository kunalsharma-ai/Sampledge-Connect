"""SampConnect's own clothes and accessories, generated on the body (see cloth.py)."""
import numpy as np
from scipy.spatial import ConvexHull, cKDTree

from cloth import Form, ball, bind, grid, join, outward, sheet, shell, tube
from common import BODY_VERTS
from proxies import merge

HEAD_SCALE = [[5399, 11998, 1.398], [791, 881, 2.2048], [962, 5320, 1.8461]]


# ------------------------------------------------------------------------ where cloth ends


def neck(F, kind):
    """Positive below the neckline."""
    x, y, z = F.p.T
    r = {
        'crew': (0.86, 0.56, 1.02, 5.98),
        'high': (0.74, 0.12, 0.9, 5.98),
        'wide': (1.18, 0.72, 1.22, 5.96),
        'coat': (1.0, 0.72, 1.12, 5.98),
        'scoop': (1.05, 1.02, 1.3, 5.98),
        'v': (0.86, 0.56, 1.02, 5.98),
        'deepv': (0.92, 0.56, 1.02, 5.98),
        'roll': (0.74, 0.3, 0.9, 6.42),
        'strap': (1.0, 1.35, 1.4, 6.0),
    }[kind]
    f = np.sqrt((x / r[0]) ** 2 + ((y - r[3]) / r[1]) ** 2 + ((z - 0.25) / r[2]) ** 2) - 1
    f = np.where(y > r[3] + 0.1, -np.abs(f) - 0.05, f) if kind != 'roll' else 6.42 - 0.18 * (z > 0.5) - y
    if kind in ('crew', 'v', 'deepv', 'coat'):
        # Cloth sits high on the nape, where the collar stands.
        back = np.clip((0.2 - z) / 0.5, 0, 1)
        f = f * (1 - back) + (6.14 - y) * back
    if kind in ('v', 'deepv'):
        low = 4.75 if kind == 'v' else 4.2
        vee = (y - low) - np.abs(x) * (5.62 - low) / 0.62
        f = np.where((z > 0.35) & (vee > 0), np.minimum(f, -vee), np.where(z > 0.35, np.minimum(f, -vee * 0.9), f))
    return f


def sleeve(F, to):
    """Positive on the arm up to `to` (0 shoulder, 1 elbow, 2 wrist); always positive off the arm."""
    f = to - F.sleeve
    return np.where((F.arm > 0.35) & (F.p[:, 1] < 5.7), f, 9.0)


def sleeveless(F, width=1.32):
    """An armhole: from `width` at the shoulder, out under the arm."""
    x, y, _ = F.p.T
    line = np.interp(y, [4.35, 4.55, 4.8, 5.1, 5.5, 5.9], [1.95, 1.72, width + 0.14, width + 0.02, width - 0.02, width - 0.06])
    return np.where((y < 4.35) & (F.arm > 0.5), -1.0, line - np.abs(x))


def top(F, hem, neckline, arm, extra=None):
    y = F.p[:, 1]
    f = np.minimum(np.minimum(y - hem, neck(F, neckline)), arm)
    f = np.where(F.head > 0.5, -1, f)
    return f if extra is None else np.minimum(f, extra)


def legs(F, waist, to):
    y = F.p[:, 1]
    f = np.minimum(waist - y, y - to)
    return np.where(F.arm > 0.3, -1, f)


# ------------------------------------------------------------------------ hanging cloth


def outline(F, y, over=None, band=0.3):
    """Convex outline of the body (and `over`, points of clothes under this one) at a height."""
    p = F.p[(np.abs(F.p[:, 1] - y) < band) & (F.arm < 0.3)]
    if over is not None:
        o = over[(np.abs(over[:, 1] - y) < band) & (np.abs(over[:, 0]) < 2.1)]  # not the sleeves
        p = np.r_[p, o]
    q = p[:, [0, 2]]
    return q[ConvexHull(q).vertices]


def radius_at(poly, centre, ang):
    d = np.stack([np.sin(ang), np.cos(ang)], 1)
    a, b = poly - centre, np.roll(poly, -1, 0) - centre
    e = b - a
    out = np.zeros(len(ang))
    for i, u in enumerate(d):
        den = u[0] * e[:, 1] - u[1] * e[:, 0]
        den = np.where(np.abs(den) < 1e-9, 1e-9, den)
        t = (a[:, 0] * e[:, 1] - a[:, 1] * e[:, 0]) / den
        s = (a[:, 0] * u[1] - a[:, 1] * u[0]) / den
        ok = (s >= -1e-6) & (s <= 1 + 1e-6) & (t > 0)
        out[i] = t[ok].max() if ok.any() else 0
    return out


def skirt(F, y0, y1, ease=0.1, flare=0.0, folds=0, depth=0.0, cols=72, rows=16, over=None,
          front=None, power=1.0, slit=None):  # fmt: skip
    """Cloth hanging from the waist: never narrower lower down, with folds that grow as it falls."""
    ang = np.linspace(-np.pi, np.pi, cols, endpoint=False)
    ys = np.linspace(y0, y1, rows)
    c = np.array([0, 0.12])
    out, last = [], np.zeros(cols)
    kernel = np.array([1, 2, 3, 2, 1]) / 9
    for i, y in enumerate(ys):
        t = i / (rows - 1)
        r = radius_at(outline(F, max(y, -7.3), over, 0.17 if y > 1.2 else 0.3), c, ang)
        r = np.convolve(np.r_[r[-2:], r, r[:2]], kernel, 'valid') + ease
        r = np.maximum(r, last * 0.985 if flare < 0.05 else last)
        last = r.copy()
        fall = t**power
        wave = np.cos(ang * folds + 0.7 * np.sin(ang * 3)) if folds else 0
        rr = r + flare * fall + depth * min(1, t * 2.2) * (wave if folds else 0)
        if front is not None:
            n, width, amp = front  # pleats gathered at the front
            w = np.exp(-((ang / width) ** 2))
            rr = rr + w * amp * min(1, 0.4 + t) * np.cos(ang * n)
        out.append(np.stack([c[0] + rr * np.sin(ang), np.full(cols, y), c[1] + rr * np.cos(ang)], 1))
    rows3 = np.stack(out)
    p, tr, uv = sheet(rows3, closed=True, tile=(0.32, 0.32))
    tr = outward(p, tr, np.array([0, (y0 + y1) / 2, 0.1]))
    # Hem: folded up inside.
    n = cols + 1
    base = (rows - 1) * n
    inner = p[base : base + n].copy()
    inner[:, [0, 2]] = c + (inner[:, [0, 2]] - c) * 0.965
    up = inner + [0, 0.25, 0]
    a = len(p)
    p = np.r_[p, inner, up]
    uv = np.r_[uv, uv[base : base + n], uv[base : base + n]]
    more = []
    for j in range(n - 1):
        for lo, hi in ((base, a), (a, a + n)):
            more += [[lo + j, hi + j, hi + j + 1], [lo + j, hi + j + 1, lo + j + 1]]
    mt = np.array(more)
    return hang(F, p, np.r_[tr, outward(p, mt[::2], np.array([0, y1 - 3, 0.1])), outward(p, mt[1::2], np.array([0, y1 - 3, 0.1]))], uv)


def straight_legs(F, y0, y1, ease, hem, over=None, cols=36, rows=22, stripe=False):
    """Trouser legs that fall straight from the thigh to a hem of radius `hem`."""
    parts = []
    for s in (1, -1):
        ys = np.linspace(y0, y1, rows)
        ang = np.linspace(-np.pi, np.pi, cols, endpoint=False)
        kernel = np.array([1, 2, 3, 2, 1]) / 9
        out, first = [], None
        for y in ys:
            m = (np.abs(F.p[:, 1] - max(y, -7.0)) < 0.3) & (F.arm < 0.3) & (np.sign(F.p[:, 0]) == s)
            q = F.p[m][:, [0, 2]]
            if over is not None:
                q = np.r_[q, over[(np.abs(over[:, 1] - y) < 0.2) & (np.sign(over[:, 0]) == s) & (np.abs(over[:, 0]) < 2.6)][:, [0, 2]]]
            hull = q[ConvexHull(q).vertices]
            c = (hull.min(0) + hull.max(0)) / 2
            r = radius_at(hull, c, ang)
            r = np.convolve(np.r_[r[-2:], r, r[:2]], kernel, 'valid') + ease
            first = r if first is None else first
            t = (y0 - y) / (y0 - y1)
            line = first * (1 - t) + hem * t
            r = np.maximum(r, line)
            p = np.stack([c[0] + r * np.sin(ang), np.full(cols, y), c[1] + r * np.cos(ang)], 1)
            p[:, 0] = np.maximum(p[:, 0] * s, 0.03) * s  # each leg keeps to its own side
            out.append(p)
        x = np.stack(out)
        for _ in range(3):
            x[1:-1] = (x[:-2] + 2 * x[1:-1] + x[2:]) / 4
        last = x[-1]
        c = last.mean(0)
        x = np.concatenate([x, [c + (last - c) * 0.95], [c + (last - c) * 0.93 + [0, 0.3, 0]]])
        p, tr, uv = sheet(x, tile=(0.32, 0.32))
        n = cols + 1
        side = tr.max(1) < n * rows
        o = np.array([c[0], (y0 + y1) / 2, c[2]])
        if stripe:  # only a band down the outside, a hair further out
            j = tr % n
            at = np.linspace(-np.pi, np.pi, n)
            tr = tr[side & (np.abs(at[j] - s * np.pi / 2) < 0.28).all(1)]
            parts.append((p + [s * 0.02, 0, 0], outward(p, tr, o), uv))
            continue
        parts.append((p, np.r_[outward(p, tr[side], o), outward(p, tr[~side], o + [0, -9, 0])], uv))
    p, tr, uv = join(parts)
    return bind(F, p, tr, uv, mask=(F.arm < 0.2) & (F.p[:, 1] < 1.2) & (F.p[:, 1] > max(-7.3, y1 - 0.2)))


def hang(F, x, tris, uv):
    """Ties loose cloth to both legs at once, sharing smoothly across the middle."""
    from proxies import Piece

    side = lambda s: np.where((np.sign(F.p[:, 0]) == s) & (F.arm < 0.2) & (np.abs(F.p[:, 0]) > 0.15) & (F.p[:, 1] > -7.2))[0]
    L, R, M = side(1), side(-1), np.where((F.arm < 0.2) & (F.p[:, 1] > 0.4) & (F.p[:, 1] < 2.9))[0]
    q = x.copy()
    near = lambda ids, pts: ids[cKDTree(F.p[ids]).query(pts)[1]]
    lp, rp = q.copy(), q.copy()
    lp[:, 0] = np.maximum(lp[:, 0], 0.9)
    rp[:, 0] = np.minimum(rp[:, 0], -0.9)
    l, r = near(L, lp), near(R, rp)
    # At the waist it follows the body all the way round, further down only the hips as a whole.
    out = 0.3 + 0.7 * np.clip((q[:, 1] - 0.2) / 1.2, 0, 1)
    m = near(M, np.c_[q[:, 0] * out, np.clip(q[:, 1], 0.6, 2.7), q[:, 2]])
    s = np.clip(x[:, 0] / 1.7 * 0.5 + 0.5, 0, 1)
    s = s * s * (3 - 2 * s)
    hip = np.clip((x[:, 1] + 1.6) / 2.6, 0, 1) ** 0.7
    w = np.stack([s * (1 - hip), (1 - s) * (1 - hip), hip], 1)
    # a little of each leg stays even at the hip, so wide hips push the cloth out
    w = w * 0.9 + np.stack([s, 1 - s, np.zeros_like(s)], 1) * 0.1
    refs = np.stack([l, r, m], 1)
    return Piece(refs, w, x - (F.src.positions[refs] * w[..., None]).sum(1), tris, uv, None)


def wrap(F, rows, gap=0.13, rounds=14, over=None, hold=()):
    """Lays a sheet on the body like cloth: smooth, but never closer than `gap`."""
    x = np.asarray(rows, float).copy()
    pts, nrm = F.p, F.n
    if over is not None:
        pts, nrm = np.r_[pts, over[0]], np.r_[nrm, over[1]]
    tree = cKDTree(pts)
    keep = x.copy()
    for k in range(rounds):
        s = x.copy()
        s[1:-1] = (x[:-2] + x[2:] + x[1:-1]) / 3
        s[:, 1:-1] = (s[:, :-2] + s[:, 2:] + s[:, 1:-1]) / 3
        for h in hold:
            s[h] = keep[h]
        d, i = tree.query(s.reshape(-1, 3), k=4)
        flat = s.reshape(-1, 3)
        push = np.zeros(len(flat))
        for j in range(4):
            push = np.maximum(push, gap - ((flat - pts[i[:, j]]) * nrm[i[:, j]]).sum(1))
        n = nrm[i[:, 0]]
        x = (flat + n * np.clip(push, 0, 0.5)[:, None]).reshape(x.shape)
    return x


def surface(F, piece):
    """A finished garment as something else to lie on."""
    from common import normals

    q = piece.fit(F.src.positions)
    return q, normals(q, piece.tris)


# ------------------------------------------------------------------------ small parts


def front_line(q, x=0.0, tol=0.16):
    """Height -> how far forward a garment is along the front."""
    m = (np.abs(q[:, 0] - x) < tol) & (q[:, 2] > 0.2)
    y, z = q[m, 1], q[m, 2]
    return lambda h: np.array([z[np.abs(y - k) < 0.22].max() if (np.abs(y - k) < 0.22).any() else np.interp(k, *(lambda o: (y[o], z[o]))(np.argsort(y))) for k in np.atleast_1d(h)])


def buttons(F, q, ys, r=0.055, x=0.0, lift=0.012):
    z = front_line(q, x)(np.array(ys))
    parts = [ball(np.array([x, y, d + lift]), r, 7, (1, 1, 0.45)) for y, d in zip(ys, z)]
    p, t, u = join(parts)
    return bind(F, p, outward_each(parts), u, mask=F.arm < 0.2)


def outward_each(parts):
    out, at = [], 0
    for p, t, _ in parts:
        out.append(outward(p, np.asarray(t), p.mean(0)) + at)
        at += len(p)
    return np.concatenate(out)


def placket(F, q, y0, y1, width=0.16, x=0.0, lift=0.02):
    ys = np.linspace(y0, y1, 26)
    z = front_line(q, x)(ys)
    z = np.convolve(np.r_[z[:1], z[:1], z, z[-1:], z[-1:]], np.ones(5) / 5, 'valid') + lift
    rows = np.stack([np.stack([np.full(26, x + s * width), ys, z - abs(s) * 0.015 - (abs(s) > 0.95) * 0.03], 1) for s in (-1, -0.92, 0, 0.92, 1)], 1)
    p, t, u = sheet(rows, closed=False, tile=(0.32, 0.32))
    return bind(F, p, outward(p, t, np.array([0, 3, 0])), u, mask=F.arm < 0.2)


def collar(F, height=0.36, gap=0.1, open_front=0.12, fold=False, lean=0.05, wide=0.42, drop=0.0):
    """A stand collar round the neck; with `fold`, turned down like a shirt's."""
    ang = np.linspace(open_front, 2 * np.pi - open_front, 49)
    up = np.array([0, 0.93, 0.36])
    c = np.array([0, 5.93 - drop, 0.18])
    ring, base = [], []
    pts = F.p[(np.abs(F.p[:, 0]) < 1.1) & (F.p[:, 1] > 5.2) & (F.p[:, 1] < 6.7) & (F.arm < 0.3)]
    for a in ang:
        d = np.array([np.sin(a), 0, np.cos(a)])
        d = d - up * (d @ up)
        d /= np.linalg.norm(d)
        rel = pts - c
        h = rel @ up
        al = rel @ d
        side = np.linalg.norm(rel - h[:, None] * up - al[:, None] * d, axis=1)
        m = (np.abs(h - 0.1) < 0.14) & (side < 0.2) & (al > 0)
        ring.append((d, np.percentile(al[m], 70) if m.any() else 0.7))
        m = (np.abs(h + 0.38) < 0.14) & (side < 0.25) & (al > 0)
        base.append(np.percentile(al[m], 85) if m.any() else 0.9)
    even = lambda r: np.convolve(np.r_[r[-3:], r, r[:3]], np.ones(7) / 7, 'valid')
    rad = even(np.array([r for _, r in ring]))
    # The collar reaches down over the edge of the cloth, furthest at the nape.
    nape = np.maximum(np.clip(1.6 - np.abs(ang - np.pi), 0, 0.5) * 2, 0.8)
    foot = np.minimum(even(np.array(base)), rad + 0.4) * nape + rad * (1 - nape)
    dirs = np.array([d for d, _ in ring])
    foot = c + dirs * (foot + gap + 0.02)[:, None] - up * (0.12 + 0.26 * nape)[:, None]
    row = lambda h, extra: c + dirs * (rad + gap + extra)[:, None] + up * h
    if not fold:
        rows = np.stack([foot, row(0.0, 0.02), row(height * 0.5, lean * 0.5), row(height, lean), row(height, lean - 0.05), row(-0.05, -0.05)])
    else:
        point = np.exp(-(((np.minimum(ang, 2 * np.pi - ang)) / 0.45) ** 2))
        outer = c + dirs * (rad + gap + 0.17 + 0.1 * point)[:, None] + up * (height - wide)
        outer = outer - up * (0.22 * point)[:, None]
        rows = np.stack([foot, row(0.0, 0.0), row(height, 0.02), row(height + 0.03, 0.05), row(height * 0.55, 0.12), outer, outer - dirs * 0.03])
    p, t, u = sheet(rows, closed=False, tile=(0.32, 0.32))
    return bind(F, p, outward(p, t, c), u, mask=(F.arm < 0.3) & (F.head < 0.5))


def cuffs(F, at, width=0.12, out=0.1, sides=20):
    """Bands round both sleeves at a place on the arm."""
    parts = []
    for s in (1, -1):
        m = (np.sign(F.p[:, 0]) == s) & (F.arm > 0.4) & (np.abs(F.sleeve - at) < 0.06)
        q = F.p[m]
        c = q.mean(0)
        far = F.p[(np.sign(F.p[:, 0]) == s) & (F.arm > 0.4) & (np.abs(F.sleeve - at - 0.12) < 0.06)].mean(0)
        d = far - c
        d /= np.linalg.norm(d)
        a = np.cross(d, [0, 0, 1])
        a /= np.linalg.norm(a)
        b = np.cross(d, a)
        ang = np.linspace(0, 2 * np.pi, sides, endpoint=False)
        rel = q - c
        rel = rel - (rel @ d)[:, None] * d
        r = np.array([np.max(rel @ (np.cos(t) * a + np.sin(t) * b)) for t in ang]) + out
        ring = lambda h, e: c + d * h + (r + e)[:, None] * (np.cos(ang)[:, None] * a + np.sin(ang)[:, None] * b)
        rows = np.stack([ring(-width, -0.05), ring(-width, 0), ring(width, 0), ring(width, -0.05)])
        p, t, u = sheet(rows, tile=(0.32, 0.32))
        parts.append((p, outward(p, t, c), u))
    p, t, u = join(parts)
    return bind(F, p, t, u, mask=F.arm > 0.3)


def head_piece(F, p, t, uv, anchor):
    """Rigid on the head and sized with it."""
    ids = cKDTree(F.p).query(np.asarray(anchor, float), k=3)[1]
    x = bind(F, p, t, uv, rigid=ids)
    x.scale = HEAD_SCALE
    return x


# ------------------------------------------------------------------------ head


def scalp(F, line, gap, loose=30, front=9.0):
    y, z = F.p[:, 1], F.p[:, 2]
    f = lambda F: np.where(F.head > 0.4, np.minimum(y - line(F.p), front - z), -1)
    return shell(F, f, ease=gap, loose=loose, hem=0.05, uv_scale=1.0)


HAT_LINE = lambda p: 7.78 + 0.1 * (p[:, 2] - 0.3)


def cap(F):
    crown = scalp(F, HAT_LINE, 0.2, 60)
    u = np.linspace(-1, 1, 21)
    q = crown.fit(F.src.positions)
    rows = []
    for v in np.linspace(0, 1, 9):
        x = u * (0.74 + 0.02 * v)
        z0 = 0.35 + np.sqrt(np.maximum(0, 1 - (x / 0.86) ** 2)) * 1.27
        z = z0 + v * 0.95 * np.sqrt(np.maximum(0.02, 1 - np.abs(u) ** 2.6))
        yb = 7.93 - 0.18 * v - 0.2 * u**2 * (0.35 + v)
        rows.append(np.stack([x, yb, z], 1))
    a = np.stack(rows)
    b = a - [0, 0.05, 0]
    pa, ta, ua = sheet(a, closed=False)
    pb, tb, ub = sheet(b, closed=False)
    p, t, uv = join([(pa, outward(pa, ta, np.array([0, 0, 1.0])), ua), (pb, outward(pb, tb, np.array([0, 20.0, 1.0])), ub)])
    brim = head_piece(F, p, t, uv, [0, 8.0, 1.5])
    k = ball(np.array([0, q[:, 1].max(), 0.3]), 0.07)
    knob = head_piece(F, k[0], outward(k[0], k[1], k[0].mean(0)), k[2], [0, 8.4, 0.3])
    return crown, brim, knob


def beanie(F):
    line = lambda p: 7.72 + 0.05 * (p[:, 2] - 0.3)
    body = scalp(F, line, lambda q: 0.2 + 0.16 * np.clip((q[:, 1] - 8.0) / 0.5, 0, 1), 60)
    band = scalp(F, line, 0.27, 40)
    q = band.fit(F.src.positions)
    band = band.keep((q[band.tris][:, :, 1] < 8.05).all(1))
    return merge([body, band])


def dome_hat(F, brim, height, taper=0.92, droop=0.12, line=7.86):
    ang = np.linspace(-np.pi, np.pi, 48, endpoint=False)
    c = np.array([0, 0.28])
    ring = lambda r, y, k=1.0: np.stack([np.sin(ang) * r * 0.9, np.full(48, y) if np.isscalar(y) else y, c[1] + np.cos(ang) * r * 1.16 * k], 1)
    dip = lambda b: line - droop * b + 0.05 * np.cos(ang) ** 2
    rows = [ring(0.97 + brim, dip(1) - 0.02), ring(0.97 + brim, dip(1)), ring(0.97 + brim * 0.5, dip(0.35)), ring(0.99, line), ring(0.99, line + 0.05)]
    for k in np.linspace(0.15, 1, 7):
        rows.append(ring(0.99 * (1 - (1 - taper) * k), line + height * k))
    rows += [ring(0.99 * taper * 0.8, line + height + 0.05), ring(0.35, line + height + 0.07), ring(0.01, line + height + 0.07)]
    p, t, u = sheet(np.stack(rows))
    return head_piece(F, p, outward(p, t, np.array([0, line, 0.28])), u, [0, 8.4, 0.3])


def ring_band(F, y, h, gap=0.1, tilt=0.0, k=48, wave=None):
    """A band round the head at a height (headband, crown base, hat ribbon)."""
    ang = np.linspace(-np.pi, np.pi, k, endpoint=False)
    m = (F.head > 0.4) & (np.abs(F.p[:, 1] - y) < 0.15)
    poly = F.p[m][:, [0, 2]]
    poly = poly[ConvexHull(poly).vertices]
    c = np.array([0, 0.3])
    r = radius_at(poly, c, ang) + gap
    r = np.convolve(np.r_[r[-2:], r, r[:2]], np.ones(5) / 5, 'valid')
    yy = lambda d: y + d + tilt * np.cos(ang)
    row = lambda d, e: np.stack([np.sin(ang) * (r + e), yy(d), c[1] + np.cos(ang) * (r + e)], 1)
    topd = h if wave is None else h * wave(ang)
    rows = np.stack([row(0, -0.05), row(0, 0), row(topd * 0.5, 0.02), row(topd, 0.02), row(topd, -0.03)])
    p, t, u = sheet(rows)
    return head_piece(F, p, outward(p, t, np.array([0, y, 0.3])), u, [0, 8.4, 0.3]), (ang, r, c)


def turban(F):
    """A pagri: a close cap with wide folds laid over it, crossing at the front."""
    base = scalp(F, lambda p: 7.72 + 0.12 * (p[:, 2] - 0.3), 0.16, 30)
    ang = np.linspace(-np.pi, np.pi, 56, endpoint=False)
    parts = []
    for k in range(8):
        s = 1 if k % 2 else -1
        lift = k * 0.115
        tilt = s * (0.36 - k * 0.022)
        # each fold rises from the ear on one side to the front, higher for later folds
        y = 7.86 + lift + tilt * np.sin(ang) * 0.85 + 0.22 * np.maximum(0, np.cos(ang)) ** 2
        h = np.clip((y - 7.8) / 0.95, 0, 1)
        r = (1.02 + 0.13 * np.sin(np.pi * np.clip(h, 0, 1)) - 0.26 * h**2) * np.array(1.0)
        path = np.stack([np.sin(ang) * r * 0.9, y, 0.26 + np.cos(ang) * r * 1.13], 1)
        parts.append(tube(path, 0.17 + 0.02 * np.cos(ang * 2 + k), 8, closed=True, flat=0.85))
    p, t, u = join(parts)
    folds = head_piece(F, p, outward_each(parts), u * 2.5, [0, 8.4, 0.3])
    k = ball(np.array([0, 8.62, 0.2]), 0.62, 14, (0.95, 0.42, 1.12))
    crown = head_piece(F, k[0], outward(k[0], k[1], k[0].mean(0)), k[2], [0, 8.4, 0.3])
    return merge([base_like(base, folds), folds, crown])


def base_like(a, b):
    a.scale = b.scale
    return a


def hijab(F):
    x, y, z = F.p.T
    # the face stays open: an oval round it
    face = np.sqrt((x / 0.66) ** 2 + ((y - 7.17) / 0.87) ** 2) - 1
    face = np.where(z > 0.55, face, 9)
    chest = y - (4.3 + 0.2 * np.abs(x) ** 1.6)
    f = np.where(F.arm > 0.45, -1, np.minimum(np.minimum(face, chest), 1.75 - np.abs(x)))
    ease = lambda q: 0.13 + 0.09 * (q[:, 1] < 6.6) + 0.1 * np.clip((6.9 - q[:, 1]) / 0.8, 0, 1) * (q[:, 1] > 5.6)
    body = shell(F, lambda _: f, ease=ease, loose=110, hem=0.06, fine=True)
    return body


def cone_hat(F, h, fur=False):
    ang = np.linspace(-np.pi, np.pi, 40, endpoint=False)
    rows = []
    for k in np.linspace(0, 1, 14):
        r = (0.62 if not fur else 1.0) * (1 - k) ** (0.95 if not fur else 0.72) + 0.012
        lean = (0.9 * k**2.2 if fur else 0)
        y = (8.2 if not fur else 7.9) + h * (k if not fur else np.sin(k * np.pi * 0.62) / 0.93)
        rows.append(np.stack([np.sin(ang) * r * 0.92 + lean, np.full(40, y), 0.28 + np.cos(ang) * r * 1.12], 1))
    p, t, u = sheet(np.stack(rows))
    return head_piece(F, p, outward(p, t, np.array([0.2, 8.3, 0.28])), u, [0, 8.4, 0.3])


# ------------------------------------------------------------------------ glasses


def glasses(F, shape):
    a = np.linspace(0, 2 * np.pi, 40, endpoint=False)
    c, s = np.cos(a), np.sin(a)
    sup = lambda n, w, h: (np.sign(c) * np.abs(c) ** (2 / n) * w, np.sign(s) * np.abs(s) ** (2 / n) * h)
    xs, ys = {
        'round': lambda: sup(2, 0.245, 0.245),
        'square': lambda: sup(5, 0.27, 0.215),
        'rectangle': lambda: sup(6, 0.28, 0.155),
        'aviator': lambda: (lambda q: (q[0] * (1 - 0.1 * (q[1] / 0.25)) + 0.02, q[1] * 1.0 - 0.05 - 0.05 * (c > 0) * np.abs(s)))(sup(2.5, 0.29, 0.25)),
        'cat-eye': lambda: (lambda q: (q[0] + 0.03 * (q[1] > 0), q[1] + 0.12 * np.clip(q[0] / 0.28, 0, 1) ** 2))(sup(3, 0.28, 0.19)),
        'sport': lambda: (lambda q: (q[0] + 0.02, q[1] - 0.06 * (q[0] / 0.32) ** 2))(sup(3.4, 0.33, 0.19)),
        'oversized': lambda: sup(3.2, 0.32, 0.29),
    }[shape]()
    thick = {'aviator': 0.012, 'round': 0.016, 'sport': 0.022, 'rectangle': 0.02}.get(shape, 0.028)
    cx, cy, cz = 0.325, 7.27, 1.66
    bend = lambda x: cz - 0.33 * (np.abs(x) / 0.66) ** 2.4
    frame, lens = [], []
    for sd in (1, -1):
        X = sd * (cx + xs)
        path = np.stack([X, cy + ys, bend(X)], 1)
        frame.append(tube(path, thick, 6, closed=True, up=(0, 0, 1)))
        rows = np.stack([np.stack([sd * (cx + xs * k), cy + ys * k, bend(cx + xs * k) + 0.02 * (1 - k * k)], 1) for k in (0.0, 0.5, 0.97)])
        p, t, u = sheet(rows)
        lens.append((p, outward(p, t, np.array([0, cy, -5.0])), u))
        ex = cx + xs.max()
        arm = np.array([[ex - 0.01, cy + 0.09, bend(ex)], [ex + 0.075, cy + 0.1, bend(ex) - 0.1], [0.83, cy + 0.09, 0.75], [0.865, cy + 0.06, 0.28], [0.85, cy - 0.12, 0.08]])
        arm[:, 0] *= sd
        frame.append(tube(smooth_path(arm, 18), max(thick, 0.016), 6))
    b = np.linspace(-1, 1, 7)
    inner = cx + xs.min()
    lift = 0.06 if shape != 'aviator' else 0.1
    frame.append(tube(np.stack([b * inner, cy + lift + 0.05 * (1 - b**2), bend(0) + 0.02 * (1 - b**2)], 1), thick, 6))
    if shape == 'aviator':
        frame.append(tube(np.stack([b * inner * 1.3, np.full(7, cy + 0.19), np.full(7, bend(0) + 0.02)], 1), thick, 6))
    p, t, u = join(frame)
    f = head_piece(F, p, t, u, [0, 7.35, 1.55])
    p, t, u = join(lens)
    return f, head_piece(F, p, t, u, [0, 7.35, 1.55])


def smooth_path(pts, n):
    pts = np.asarray(pts, float)
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    t = np.linspace(0, d[-1], n)
    q = np.stack([np.interp(t, d, pts[:, k]) for k in range(3)], 1)
    for _ in range(3):
        q[1:-1] = (q[:-2] + 2 * q[1:-1] + q[2:]) / 4
    return q


# ------------------------------------------------------------------------ jewellery, neck, wrist


def lobes(F):
    m = (F.head > 0.5) & (F.p[:, 0] > 0.68) & (F.p[:, 1] < 7.12) & (F.p[:, 1] > 6.8)
    q = F.p[m]
    v = q[np.argmin(q[:, 1] - q[:, 0] * 0.2)]
    return v + [0.0, 0.05, 0]


def earrings(F, kind):
    at = lobes(F)
    out = []
    for s in (1, -1):
        c = at * [s, 1, 1] + [0.02 * s, 0, 0.03]
        if kind == 'studs':
            out.append(ball(c, 0.045, 8))
        elif kind == 'hoops':
            a = np.linspace(0, 2 * np.pi, 28, endpoint=False)
            r = 0.2
            out.append(tube(np.stack([np.full(28, c[0]) + 0.02 * s, c[1] - r + np.cos(a) * r, c[2] + np.sin(a) * r], 1), 0.016, 7, closed=True, up=(1, 0, 0)))
        elif kind == 'drops':
            out += [ball(c, 0.03), tube(np.stack([np.full(4, c[0]), np.linspace(c[1], c[1] - 0.2, 4), np.full(4, c[2])], 1), 0.007, 5, up=(0, 0, 1)), ball(c - [0, 0.27, 0], 0.055, 9, (0.8, 1.5, 0.8))]
        else:  # jhumka: a small bell with beads
            a = np.linspace(0, 2 * np.pi, 20, endpoint=False)
            out.append(ball(c, 0.06, 8, (1, 1, 1)))
            prof = [(0.01, -0.07), (0.07, -0.1), (0.12, -0.16), (0.145, -0.235), (0.15, -0.255), (0.0, -0.25)]
            rows = np.stack([np.stack([c[0] + np.cos(a) * r, np.full(20, c[1] + y), c[2] + np.sin(a) * r], 1) for r, y in prof])
            p, t, u = sheet(rows)
            out.append((p, outward(p, t, c - [0, 0.18, 0]), u))
            out += [ball([c[0] + np.cos(b) * 0.135, c[1] - 0.285, c[2] + np.sin(b) * 0.135], 0.024, 6) for b in a[::2]]
    p, _, u = join(out)
    return bind(F, p, outward_each(out), u, mask=(F.head > 0.5) & (np.abs(F.p[:, 0]) > 0.6))


def neck_loop(F, drop, side=0.78, back=5.95, gap=0.05, n=44, over=None, vee=0.0):
    """A loop hanging round the neck and lying on the chest."""
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    c, s = np.cos(a), np.sin(a)
    y = back - 0.12 - (drop * (0.5 + 0.5 * c) ** (1.5 + vee))
    x = s * side * (1 - vee * 0.25 * (c > 0) * c)
    z = 0.1 + c * 1.0
    pts, nrm = F.p, F.n
    keep = (F.arm < 0.3) & (F.head < 0.5)
    pts, nrm = pts[keep], nrm[keep]
    if over is not None:
        pts, nrm = np.r_[pts, over[0]], np.r_[nrm, over[1]]
    out = []
    for X, Y, Z in zip(x, y, z):
        # straight in from in front (or behind) onto the surface
        sgn = 1 if Z > 0.1 else -1
        d = np.hypot(pts[:, 0] - X, pts[:, 1] - Y)
        m = (d < 0.2) & (np.sign(pts[:, 2] - 0.12) == sgn)
        zz = (pts[m, 2] * sgn).max() * sgn if m.any() else Z
        out.append([X, Y, zz + sgn * gap])
    q = np.array(out)
    for _ in range(4):
        q = (np.roll(q, 1, 0) + 2 * q + np.roll(q, -1, 0)) / 4
    return q


def on_chest(F, parts, flip=True):
    p, t, u = join(parts)
    return bind(F, p, outward_each(parts) if flip else t, u, mask=(F.arm < 0.3) & (F.head < 0.5))


def beads(path, r, every):
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.r_[path, path[:1]], axis=0), axis=1))]
    n = int(d[-1] / every)
    t = np.linspace(0, d[-1], n, endpoint=False)
    q = np.stack([np.interp(t, d, np.r_[path[:, k], path[0, k]]) for k in range(3)], 1)
    return [ball(c, r, 6) for c in q]


def wrist_band(F, at, width, out, side=1, sides=24):
    both = cuffs(F, at, width, out, sides)
    half = len(both.tris) // 2
    m = np.zeros(len(both.tris), bool)
    m[: half] = side > 0
    m[half:] = side < 0
    return both.keep(m) if side else both


# ------------------------------------------------------------------------ footwear


def boot(F, height, ease=0.09):
    """Foot and shin in one smooth shell, with a sole."""
    y = F.p[:, 1]
    f = np.where(F.arm > 0.2, -1, height - y)
    upper = shell(F, lambda _: f, ease=lambda q: np.where(q[:, 1] < -7.3, ease + 0.05, ease), loose=70, hem=0.06, fine=False)
    return merge([upper, sole(F, 0.17, 0.32, 0.1)])


def sole(F, margin=0.12, thick=0.26, rise=0.06):
    parts = []
    for s in (1, -1):
        m = (np.sign(F.p[:, 0]) == s) & (F.p[:, 1] < -7.75)
        q = F.p[m][:, [0, 2]]
        h = q[ConvexHull(q).vertices]
        c = h.mean(0)
        a = np.linspace(-np.pi, np.pi, 44, endpoint=False)
        r = radius_at(h, c, a) + margin
        r = np.convolve(np.r_[r[-2:], r, r[:2]], np.ones(5) / 5, 'valid')
        lo = F.p[F.p[:, 1] < -7.75][:, 1].min()
        ring = lambda k, y: np.stack([c[0] + np.sin(a) * r * k, np.full(44, y), c[1] + np.cos(a) * r * k], 1)
        rows = np.stack([ring(0.85, lo + rise + 0.03), ring(0.99, lo + rise + 0.02), ring(1.0, lo + rise - 0.02), ring(1.0, lo - thick + 0.04), ring(0.97, lo - thick), ring(0.01, lo - thick)])
        p, t, u = sheet(rows, tile=(0.3, 0.3))
        parts.append((p, outward(p, t, np.array([c[0], lo - thick / 2, c[1]])), u))
    p, t, u = join(parts)
    return bind(F, p, t, u, mask=F.p[:, 1] < -7.6)


def straps(F, spots, width=0.16):
    """Sandal straps: bands of the foot's own surface."""
    y, z = F.p[:, 1], F.p[:, 2]
    f = np.full(BODY_VERTS, -1.0)
    for zc, w in spots:
        f = np.maximum(f, np.where(y < -7.05, w - np.abs(z - zc), -1))
    return shell(F, lambda _: f, ease=0.05, loose=12, hem=0.05, fine=True)
