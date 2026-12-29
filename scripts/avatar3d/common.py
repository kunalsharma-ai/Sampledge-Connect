"""Shared helpers for the 3D Avatar Studio asset build (docs/avatar-studio.md -> 3D avatars)."""
import gzip
import json
import struct

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

SRC_TYPES = {
    'Uint32Array': np.uint32,
    'Uint16Array': np.uint16,
    'Uint8Array': np.uint8,
    'Float32Array': np.float32,
}
NAMES = {
    np.dtype(np.uint32): 'Uint32Array',
    np.dtype(np.uint16): 'Uint16Array',
    np.dtype(np.int16): 'Int16Array',
    np.dtype(np.uint8): 'Uint8Array',
    np.dtype(np.float32): 'Float32Array',
}
BODY_VERTS = 13380  # the rest of the MakeHuman base mesh is helper geometry and joint cubes


def read_source(path):
    """A source pack (gzip; 'MHP1', header length, JSON header, arrays) as (meta, arrays)."""
    raw = gzip.open(path, 'rb').read()
    if raw[:4] != b'MHP1':
        raise ValueError(f'{path}: not a source pack')
    n = struct.unpack('<I', raw[4:8])[0]
    head = json.loads(raw[8 : 8 + n])
    arrays = {
        a['name']: np.frombuffer(raw, SRC_TYPES[a['type']], a['length'], 8 + n + a['offset'])
        for a in head['arrays']
    }
    return head['meta'], arrays


def write_pack(path, meta, arrays):
    """Our own pack: gzip of [header length u32][JSON header, padded to 4][arrays, each padded to 4]."""
    parts, listing, off = [], [], 0
    for name, a in arrays.items():
        a = np.ascontiguousarray(a)
        data = a.tobytes()
        listing.append([name, NAMES[a.dtype], off, int(a.size)])
        data += b'\0' * (-len(data) % 4)
        parts.append(data)
        off += len(data)
    head = json.dumps({'meta': meta, 'arrays': listing}, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    blob = struct.pack('<I', len(head)) + head + b''.join(parts)
    with open(path, 'wb') as f:
        f.write(gzip.compress(blob, 9, mtime=0))


def triangles(sizes, verts, uvs=None):
    """Quads and triangles as triangles: (T,3) vertex ids and (T,3) uv ids."""
    st = np.r_[0, np.cumsum(sizes.astype(np.int64))[:-1]]
    q = sizes == 4
    corner = lambda src: np.concatenate(
        [
            np.stack([src[st], src[st + 1], src[st + 2]], 1),
            np.stack([src[st[q]], src[st[q] + 2], src[st[q] + 3]], 1),
        ]
    ).astype(np.int64)
    return corner(verts), (corner(uvs) if uvs is not None else None)


def split_uv(tris, uvtris):
    """One vertex per (position, uv) pair: returns (source vertex, source uv, new triangles)."""
    pairs = np.stack([tris.ravel(), uvtris.ravel()], 1)
    uniq, inv = np.unique(pairs, axis=0, return_inverse=True)
    return uniq[:, 0], uniq[:, 1], inv.reshape(-1, 3)


def components(tris, count):
    i = np.r_[tris[:, 0], tris[:, 1]]
    j = np.r_[tris[:, 1], tris[:, 2]]
    g = coo_matrix((np.ones(len(i)), (i, j)), shape=(count, count))
    return connected_components(g, directed=False)[1]


def normals(p, tris):
    n = np.zeros_like(p, dtype=np.float64)
    fn = np.cross(p[tris[:, 1]] - p[tris[:, 0]], p[tris[:, 2]] - p[tris[:, 0]])
    for k in range(3):
        np.add.at(n, tris[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def neighbours(tris, count):
    """Row-normalised vertex adjacency (for smoothing)."""
    i = np.r_[tris[:, 0], tris[:, 1], tris[:, 2], tris[:, 1], tris[:, 2], tris[:, 0]]
    j = np.r_[tris[:, 1], tris[:, 2], tris[:, 0], tris[:, 0], tris[:, 1], tris[:, 2]]
    g = coo_matrix((np.ones(len(i)), (i, j)), shape=(count, count)).tocsr()
    g.data[:] = 1
    d = np.asarray(g.sum(1)).ravel()
    g.data /= np.repeat(np.maximum(d, 1), np.diff(g.indptr))
    return g
