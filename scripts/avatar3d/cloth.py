"""Clothes cut from the body itself: select, trim to a clean edge, loosen, turn the hems.

Everything here is original geometry for SampConnect. Units: decimetres on the unshaped base body.
A garment vertex remembers its place on the body (three vertices and weights) plus an offset, so it
follows every body shape the same way the MakeHuman clothes do.
"""
import numpy as np
from scipy.spatial import cKDTree

from common import BODY_VERTS, components, neighbours, normals
from proxies import Piece, merge


class Form:
    """The dress form: the base body's surface with handy measurements at every vertex."""

    def __init__(self, src):
        self.src = src
        self.p = src.positions[:BODY_VERTS]
        self.n = normals(self.p, src.tris)
        self.tree = cKDTree(self.p)
        bones = {b: i for i, b in enumerate(src.bones)}
        w = src.weights[:BODY_VERTS]
        pick = lambda *stems: w[:, [i for b, i in bones.items() if b.split('.')[0].startswith(stems)]].sum(1)
        self.arm = pick('upperarm', 'lowerarm', 'wrist', 'finger')
        self.hand = pick('wrist', 'finger')
        self.head = pick('head', 'jaw')
        self.foot = pick('foot')
        j = src.meta['joints']
        at = lambda n: src.positions[j[f'{n}____head']].mean(0)
        line = [at('upperarm01.L'), at('lowerarm01.L'), at('wrist.L'), at('finger3-1.L')]
        self.sleeve = self._along(line)  # 0 shoulder, 1 elbow, 2 wrist, 3 knuckles

    def _along(self, line):
        q = self.p * [1, 1, 1]
        q = np.c_[np.abs(q[:, 0]), q[:, 1:]]
        best, out = np.full(len(q), np.inf), np.zeros(len(q))
        for k in range(len(line) - 1):
            a, b = line[k], line[k + 1]
            t = (q - a) @ (b - a) / ((b - a) @ (b - a))
            c = np.clip(t, 0, 1)
            d = np.linalg.norm(q - a - c[:, None] * (b - a), axis=1)
            use = d < best
            best[use], out[use] = d[use], k + np.where(k == 0, np.minimum(t, 1), c)[use]
        return out


def cut(form, inside, fine=True, uv_scale=1.0):
    """The part of the body where `inside(form)` (per vertex) is positive, with straight edges."""
    src = form.src
    f = inside(form)
    tris, uvt = src.tris, src.uvtris
    sel = (f[tris] > 0).any(1)
    # one vertex per (position, uv), so fabric patterns keep the body's own seams
    pairs = np.stack([tris[sel].ravel(), uvt[sel].ravel()], 1)
    uq, inv = np.unique(pairs, axis=0, return_inverse=True)
    t = inv.reshape(-1, 3)
    refs = np.repeat(uq[:, :1], 3, 1)
    w = np.tile([1.0, 0, 0], (len(uq), 1))
    uv = src.uvs[uq[:, 1]].astype(np.float64)
    val = f[uq[:, 0]]
    if fine:
        refs, w, uv, val, t = _split(refs, w, uv, val, t)
    refs, w, uv, t = _clip(refs, w, uv, val, t)
    return refs, w, uv * uv_scale, t


def _mix(ra, wa, rb, wb, s):
    """Combines two (3 refs, 3 weights) points; corners of one triangle always fit in three refs."""
    out_r, out_w = np.zeros_like(ra), np.zeros_like(wa)
    for i in range(len(ra)):
        acc = {}
        for r, x in zip(ra[i], wa[i] * (1 - s[i])):
            acc[r] = acc.get(r, 0) + x
        for r, x in zip(rb[i], wb[i] * s[i]):
            acc[r] = acc.get(r, 0) + x
        top = sorted(acc.items(), key=lambda kv: -kv[1])[:3]
        while len(top) < 3:
            top.append((top[0][0], 0.0))
        tot = sum(x for _, x in top)
        out_r[i] = [r for r, _ in top]
        out_w[i] = [x / tot for _, x in top]
    return out_r, out_w


def _split(refs, w, uv, val, t):
    e = np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1)
    ue, inv = np.unique(e, axis=0, return_inverse=True)
    n, m = len(refs), len(t)
    r2, w2 = _mix(refs[ue[:, 0]], w[ue[:, 0]], refs[ue[:, 1]], w[ue[:, 1]], np.full(len(ue), 0.5))
    ab, bc, ca = inv[:m] + n, inv[m : 2 * m] + n, inv[2 * m :] + n
    a, b, c = t.T
    nt = np.concatenate([np.stack(x, 1) for x in ((a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca))])
    mid = lambda x: np.concatenate([x, (x[ue[:, 0]] + x[ue[:, 1]]) / 2])
    return np.r_[refs, r2], np.r_[w, w2], mid(uv), mid(val), nt


def _clip(refs, w, uv, val, t):
    keep = (val[t] > 0).all(1)
    cross = ~keep & (val[t] > 0).any(1)
    out = [t[keep]]
    edges, new = {}, []

    def at(i, j):
        k = (min(i, j), max(i, j))
        if k not in edges:
            edges[k] = len(refs) + len(new)
            new.append(k)
        return edges[k]

    extra = []
    for tri in t[cross]:
        s = val[tri] > 0
        if s.sum() == 1:
            i = int(np.argmax(s))
            a, b, c = tri[i], tri[(i + 1) % 3], tri[(i + 2) % 3]
            extra.append([a, at(a, b), at(a, c)])
        else:
            i = int(np.argmin(s))
            a, b, c = tri[i], tri[(i + 1) % 3], tri[(i + 2) % 3]
            p, q = at(a, b), at(a, c)
            extra += [[p, b, c], [p, c, q]]
    if new:
        k = np.array(new)
        s = val[k[:, 0]] / (val[k[:, 0]] - val[k[:, 1]])
        r2, w2 = _mix(refs[k[:, 0]], w[k[:, 0]], refs[k[:, 1]], w[k[:, 1]], s)
        refs, w = np.r_[refs, r2], np.r_[w, w2]
        uv = np.r_[uv, uv[k[:, 0]] * (1 - s[:, None]) + uv[k[:, 1]] * s[:, None]]
        out.append(np.array(extra))
    t = np.concatenate(out)
    used = np.unique(t)
    to = np.zeros(len(refs), int)
    to[used] = np.arange(len(used))
    return refs[used], w[used], uv[used], to[t]


def weld(p):
    """Same place = same id (across UV seams)."""
    _, inv = np.unique(np.round(p * 2000).astype(int), axis=0, return_inverse=True)
    return inv.ravel()


def rim(t):
    """Edges with one side only, in triangle order."""
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
    _, inv, cnt = np.unique(np.sort(e, 1), axis=0, return_inverse=True, return_counts=True)
    return e[cnt[inv.ravel()] == 1]


def shell(form, inside, ease=0.07, loose=25, puff=None, hem=0.05, fine=False, sag=0.0, uv_scale=1.0):
    """A garment hugging the cut area: `ease` off the skin, `loose` rounds of draping, turned hems."""
    refs, w, uv, t = cut(form, inside, fine, uv_scale)
    body = (form.p[refs] * w[..., None]).sum(1)
    ids = weld(body)
    m = ids.max() + 1
    # Specks the cut left behind, away from the garment.
    bit = components(ids[t], m)[ids[t[:, 0]]]
    t = t[np.bincount(bit)[bit] > 0.04 * len(t)]
    first = np.zeros(m, int)
    first[ids] = np.arange(len(ids))
    q0 = body[first]
    n = normals(q0, ids[t])
    e = ease(q0) if callable(ease) else np.full(m, ease)
    if puff is not None:
        e = e + puff(q0)
    x = q0 + n * e[:, None]
    adj = neighbours(ids[t], m)
    edge = rim(ids[t])
    on = np.zeros(m, bool)
    on[edge.ravel()] = True
    ring = neighbours(np.c_[edge, edge[:, :1]], m)
    for k in range(loose):
        s = adj @ x
        s[on] = (ring @ x)[on] if k < 6 else x[on]
        if sag:
            s[:, 1] -= sag * (~on)
        # Cloth can bridge a hollow but never go into the skin.
        gap = ((s - q0) * n).sum(1)
        x = s + n * np.maximum(e - gap, 0)[:, None]
    for _ in range(6):  # an even line at necks, sleeves and hems
        x[on] = (x[on] + 2 * (ring @ x)[on]) / 3
    pieces = [_piece(form, refs, w, uv, t, x[ids])]
    if hem:
        pieces.append(_hem(form, refs, w, uv, t, x[ids], n[ids], hem))
    return merge(pieces)


def _piece(form, refs, w, uv, t, x):
    return Piece(refs, w, x - (form.src.positions[refs] * w[..., None]).sum(1), t, uv, None)


def _hem(form, refs, w, uv, t, x, n, depth):
    """Folds each open edge inwards, so cloth has a thickness and no paper edge shows."""
    e = rim_welded(t, x)
    vs = np.unique(e)
    to = {v: i for i, v in enumerate(vs)}
    k = len(vs)
    a = np.array([[to[i], to[j]] for i, j in e])
    p0 = x[vs]
    p1 = x[vs] - n[vs] * depth
    # the inside of the fold runs back up into the garment
    inner = {}
    for tri in t:
        for v in tri:
            if v in to:
                inner.setdefault(v, []).append(tri)
    up = np.zeros_like(p0)
    for v, i in to.items():
        c = np.mean([x[tr].mean(0) for tr in inner[v]], 0) - x[v]
        up[i] = c / max(np.linalg.norm(c), 1e-6)
    p2 = p1 + up * 0.12
    pts = np.concatenate([p0, p1, p2])
    tris = []
    for r in (0, 1):
        A, B = a[:, 0] + r * k, a[:, 1] + r * k
        C, D = a[:, 0] + (r + 1) * k, a[:, 1] + (r + 1) * k
        tris += [np.stack([B, A, C], 1), np.stack([B, C, D], 1)]
    tile = lambda v: np.concatenate([v[vs]] * 3)
    return _piece(form, tile(refs), tile(w), tile(uv), np.concatenate(tris), pts)


def rim_welded(t, x):
    """Open edges only: an edge along a UV seam is closed by its twin."""
    ids = weld(x)
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
    _, inv, cnt = np.unique(np.sort(ids[e], 1), axis=0, return_inverse=True, return_counts=True)
    return e[cnt[inv.ravel()] == 1]


def bind(form, x, tris, uv, reach=None, mask=None, rigid=None):
    """Ties free geometry to the body: to its nearest skin, or to one spot (`rigid`: vertex ids)."""
    if rigid is not None:
        refs = np.tile(np.asarray(rigid)[None], (len(x), 1))
        w = np.full((len(x), 3), 1 / 3)
    else:
        ok = np.arange(BODY_VERTS) if mask is None else np.where(mask)[0]
        d, i = cKDTree(form.p[ok]).query(x, k=3)
        refs = ok[i]
        w = 1 / np.maximum(d, 0.02)
        w /= w.sum(1, keepdims=True)
    return Piece(refs, w, x - (form.src.positions[refs] * w[..., None]).sum(1), tris, uv, None)


def grid(rows, closed=True):
    """Triangles for rings of equal length stacked in order (outside facing out for rising rings)."""
    r, c = rows.shape[:2]
    out = []
    for i in range(r - 1):
        for j in range(c if closed else c - 1):
            a, b = i * c + j, i * c + (j + 1) % c
            d, e = a + c, b + c
            out += [[a, b, e], [a, e, d]]
    return np.array(out)


def sheet(rows, closed=True, tile=(1.0, 1.0)):
    """Points, triangles and UVs of a lofted surface; a closed one gets a hidden seam column."""
    if closed:
        rows = np.concatenate([rows, rows[:, :1]], 1)
    r, c = rows.shape[:2]
    girth = np.linalg.norm(np.diff(rows, axis=1), axis=2)
    u = np.c_[np.zeros(r), np.cumsum(girth.mean(0))[None].repeat(r, 0)]
    drop = np.linalg.norm(np.diff(rows, axis=0), axis=2).mean(1)
    v = np.r_[0, np.cumsum(drop)][:, None].repeat(c, 1)
    uv = np.stack([u * tile[0], v * tile[1]], 2).reshape(-1, 2)
    return rows.reshape(-1, 3), grid(rows, closed=False), uv


def tube(path, radius, sides=8, closed=False, flat=1.0, up=(0, 1, 0)):
    """A cord along a path; `flat` squashes it into a strap."""
    path = np.asarray(path, float)
    k = len(path)
    nxt = np.roll(path, -1, 0) if closed else np.r_[path[1:], path[-1:] * 2 - path[-2:-1]]
    prv = np.roll(path, 1, 0) if closed else np.r_[path[:1] * 2 - path[1:2], path[:-1]]
    d = nxt - prv
    d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    a = np.cross(d, np.asarray(up, float))
    a /= np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 1e-9)
    b = np.cross(a, d)
    ang = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    rad = np.broadcast_to(radius, k)[:, None, None]
    rings = path[:, None] + rad * (np.cos(ang)[None, :, None] * a[:, None] * flat + np.sin(ang)[None, :, None] * b[:, None])
    if closed:
        rings = np.concatenate([rings, rings[:1]])
    p, t, uv = sheet(rings)
    return p, t[:, ::-1], uv


def ball(c, r, n=8, squash=(1, 1, 1)):
    th = np.linspace(0, np.pi, n)
    ph = np.linspace(0, 2 * np.pi, n + 1)
    g = np.stack([np.sin(th)[:, None] * np.cos(ph), np.cos(th)[:, None] * np.ones_like(ph), np.sin(th)[:, None] * np.sin(ph)], 2)
    p = (g * r * np.asarray(squash) + c).reshape(-1, 3)
    t = grid(g, closed=False)
    uv = np.stack(np.meshgrid(ph, th), 2).reshape(-1, 2) / np.pi
    return p, t, uv


def join(parts):
    """Several (points, triangles, uvs) as one."""
    at, ps, ts, us = 0, [], [], []
    for p, t, u in parts:
        ps.append(p)
        ts.append(np.asarray(t) + at)
        us.append(u)
        at += len(p)
    return np.concatenate(ps), np.concatenate(ts), np.concatenate(us)


def outward(p, t, centre):
    """Flips triangles so they face away from `centre`."""
    n = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
    return t if (n * (p[t].mean(1) - centre)).sum() > 0 else t[:, ::-1]
