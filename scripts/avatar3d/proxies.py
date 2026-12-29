"""Hair, eyes, brows, teeth, shoes and clothes: meshes tied to the body so they follow every shape.

Each vertex is a mix of three body vertices plus an offset. Whole MakeHuman outfits are split into
their separate pieces (shirt, trousers, jacket) so people can mix them.
"""
import numpy as np
from scipy.spatial import cKDTree

from common import BODY_VERTS, components, normals, read_source, split_uv, triangles, write_pack


class Piece:
    """A mesh tied to the base body. refs/weights (V,3), offsets (V,3), uvs per vertex."""

    def __init__(self, refs, weights, offsets, tris, uvs, scale=None):
        self.refs, self.weights, self.offsets = refs, weights, offsets
        self.tris, self.uvs, self.scale = tris, uvs, scale

    def fit(self, p):
        s = np.ones(3)
        if self.scale:
            for k, x in enumerate(self.scale):
                if x:
                    s[k] = abs(p[x[0]][k] - p[x[1]][k]) / x[2]
        return (p[self.refs] * self.weights[..., None]).sum(1) + self.offsets * s

    def keep(self, face_mask):
        t = self.tris[face_mask]
        used = np.unique(t)
        to = np.full(len(self.refs), -1)
        to[used] = np.arange(len(used))
        return Piece(
            self.refs[used], self.weights[used], self.offsets[used], to[t], self.uvs[used], self.scale
        )


def merge(pieces):
    at, tris = 0, []
    for p in pieces:
        tris.append(p.tris + at)
        at += len(p.refs)
    cat = lambda k: np.concatenate([getattr(p, k) for p in pieces])
    return Piece(cat('refs'), cat('weights'), cat('offsets'), np.concatenate(tris), cat('uvs'), pieces[0].scale)


def load_piece(path):
    meta, a = read_source(path)
    tris, uvt = triangles(a['faceSizes'], a['faceVerts'], a['faceUVs'])
    group = components(tris, meta['vertexCount'])
    sv, su, t = split_uv(tris, uvt)
    piece = Piece(
        a['refs'].reshape(-1, 3)[sv].astype(np.int64),
        a['weights'].reshape(-1, 3)[sv].astype(np.float64),
        a['offsets'].reshape(-1, 3)[sv].astype(np.float64),
        t,
        a['uvs'].reshape(-1, 2)[su],
        meta['scale'],
    )
    return piece, group[sv], a['deleteVerts']


def covered(src, piece, reach=0.55, back=0.12):
    """Body vertices under this piece: a ray out along the skin's normal meets the cloth nearby."""
    p = src.positions
    n = normals(p[:BODY_VERTS], src.tris)
    q = piece.fit(p)
    tri = q[piece.tris]
    lo, hi = q.min(0) - reach, q.max(0) + reach
    cand = np.where(((p[:BODY_VERTS] > lo) & (p[:BODY_VERTS] < hi)).all(1))[0]
    size = np.linalg.norm(tri - tri.mean(1, keepdims=True), axis=2).max()
    tree = cKDTree(tri.mean(1))
    hit = np.zeros(BODY_VERTS, bool)
    near = tree.query_ball_point(p[cand], reach + size)
    for v, ids in zip(cand, near):
        if not ids:
            continue
        T = tri[ids]
        o, d = p[v] - n[v] * back, n[v]
        e1, e2 = T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]
        h = np.cross(d, e2)
        det = (e1 * h).sum(1)
        ok = np.abs(det) > 1e-12
        inv = np.where(ok, 1 / np.where(ok, det, 1), 0)
        s = o - T[:, 0]
        u = (s * h).sum(1) * inv
        c = np.cross(s, e1)
        w = (c @ d) * inv
        t = (e2 * c).sum(1) * inv
        hit[v] = bool((ok & (u >= -1e-6) & (w >= -1e-6) & (u + w <= 1 + 1e-6) & (t > 0) & (t < reach + back)).any())
    return hit


def erode(src, mask, rings=1):
    """Keeps a margin of skin at cuffs and collars so no gap shows."""
    t = src.tris
    for _ in range(rings):
        edge = np.zeros(BODY_VERTS, bool)
        mixed = ~mask[t].all(1)
        edge[t[mixed].ravel()] = True
        mask = mask & ~edge
    return mask


def write_piece(path, src, piece, meta=None, hide=None, prints=None, uvs=True):
    q = piece.fit(src.positions)
    # Stored one component after another, whole numbers only, so the files stay small.
    arrays = {
        'refs': piece.refs.astype(np.uint16).ravel('F'),
        'weights': np.round(piece.weights * 512).clip(-32767, 32767).astype(np.int16).ravel('F'),
        'offsets': np.round(piece.offsets * 1000).clip(-32767, 32767).astype(np.int16).ravel('F'),
        'tris': np.diff(piece.tris.astype(np.int64).ravel(), prepend=0).astype(np.uint16),
    }
    if uvs:
        arrays['uvs'] = np.round(piece.uvs * 4096).clip(-32767, 32767).astype(np.int16).ravel('F')
    if prints is not None:
        arrays['prints'] = np.round(prints * 512).clip(-32767, 32767).astype(np.int16).ravel('F')
    if hide is not None:
        arrays['hide'] = np.where(hide)[0].astype(np.uint16)
    m = {'scale': piece.scale, 'y': [round(float(q[:, 1].min()), 3), round(float(q[:, 1].max()), 3)]}
    write_pack(path, m | (meta or {}), arrays)


def eyeball(src, path):
    """The two front domes of the MakeHuman eye, with UVs measured as the angle from the front."""
    piece, group, _ = load_piece(path)
    piece.uvs = piece.uvs.astype(np.float64)
    q = piece.fit(src.positions)
    # Each eye is two shells, the clear one in front of the painted one: keep the front one.
    front = {k: q[group == k][:, 2].max() for k in range(group.max() + 1)}
    side_of = {k: np.sign(q[group == k][0, 0]) for k in front}
    outer = [max((k for k in front if side_of[k] == s), key=front.get) for s in (1, -1)]
    piece = piece.keep(np.isin(group[piece.tris[:, 0]], outer))
    q = piece.fit(src.positions)
    for side in (1, -1):
        m = np.sign(q[:, 0]) == side
        r = q[m]
        c = (r.min(0) + r.max(0)) / 2
        d = r - [c[0], c[1], r[:, 2].min()]
        flat = np.hypot(d[:, 0], d[:, 1])
        ang = np.arctan2(flat, np.maximum(d[:, 2], 0)) / (np.pi / 2)
        unit = d[:, :2] / np.maximum(flat, 1e-9)[:, None]
        piece.uvs[m] = 0.5 + 0.5 * unit * ang[:, None]
    return piece
