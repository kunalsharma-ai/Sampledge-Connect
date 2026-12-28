"""The base body: mesh, skeleton (facial and toe bones folded in), shape and expression targets."""
import numpy as np
from scipy.spatial import cKDTree

from common import BODY_VERTS, neighbours, read_source, split_uv, triangles, write_pack

KEEP = (
    'root spine05 spine04 spine03 spine02 spine01 neck01 neck02 neck03 head jaw '
    'clavicle shoulder01 upperarm01 upperarm02 lowerarm01 lowerarm02 wrist '
    'pelvis upperleg01 upperleg02 lowerleg01 lowerleg02 foot'
).split() + [f'finger{f}-{k}' for f in range(1, 6) for k in (1, 2, 3)]

EXPRESSION_UNITS = [
    'eye-left-closure', 'eye-right-closure', 'eye-left-opened-up', 'eye-right-opened-up',
    'eye-left-slit', 'eye-right-slit',
    'eyebrows-left-down', 'eyebrows-right-down', 'eyebrows-left-extern-up',
    'eyebrows-right-extern-up', 'eyebrows-left-inner-up', 'eyebrows-right-inner-up',
    'mouth-corner-puller', 'mouth-open', 'mouth-depression', 'mouth-elevation',
    'mouth-part-later', 'mouth-protusion', 'mouth-pursing', 'mouth-retraction',
    'mouth-upward-retraction', 'mouth-compression',
    'nose-compression', 'nose-left-elevation', 'nose-right-elevation',
]  # fmt: skip


class Source:
    def __init__(self, root):
        self.root = root
        self.meta, a = read_source(f'{root}/base.pack')
        self.positions = a['positions'].reshape(-1, 3).astype(np.float64)
        sizes = np.full(self.meta['faceCount'], 4, np.uint8)
        self.tris, self.uvtris = triangles(sizes, a['faceVerts'], a['faceUVs'])
        self.uvs = a['uvs'].reshape(-1, 2)
        self.regions = a['regions']
        self.weights = self._weights(a)
        self.tmeta, self.t = read_source(f'{root}/targets.pack')
        before = self.positions.copy()
        self.flat, self.flat_by = flatten_chest(self)
        self.moved = before - self.positions

    def rebase(self, piece):
        """Keeps a piece made for the untouched base body exactly where it was."""
        piece.offsets = piece.offsets + (self.moved[piece.refs] * piece.weights[..., None]).sum(1)
        return piece

    def _weights(self, a):
        """Dense (vertex, kept bone) weights; a dropped bone's share goes to its nearest kept parent."""
        bones = self.meta['bones']
        parent = {b['name']: b['parent'] for b in bones}
        names = []
        for b in bones:
            stem = b['name'].split('.')[0]
            if stem in KEEP:
                names.append(b['name'])
        # parents first, so the runtime can build the skeleton in one pass
        depth = lambda n: 0 if parent[n] is None else 1 + depth(parent[n])
        names.sort(key=lambda n: (depth(n), n))
        self.bones = names
        index = {n: i for i, n in enumerate(names)}

        def kept(n):
            while n not in index:
                n = parent[n]
            return n

        self.parents = [-1 if parent[n] is None else index[kept(parent[n])] for n in names]
        to = np.array([index[kept(b['name'])] for b in bones])
        w = np.zeros((self.meta['vertexCount'], len(names)))
        row = np.repeat(np.arange(self.meta['vertexCount']), np.diff(a['wOff'].astype(np.int64)))
        np.add.at(w, (row, to[a['wBone']]), a['wVal'])
        return w / np.maximum(w.sum(1, keepdims=True), 1e-9)

    def target(self, name):
        """Sparse shape target: (vertex ids, offsets in decimetres)."""
        start, count, scale = self.tmeta['targets'][name]
        s = slice(start, start + count)
        # Ids and offsets are stored as differences from the one before.
        ax = lambda c: np.cumsum(
            self.t[f'{c}lo'][s].astype(np.uint16) | (self.t[f'{c}hi'][s].astype(np.uint16) << 8),
            dtype=np.uint16,
        ).astype(np.int16)
        return np.cumsum(self.t['idx'][s].astype(np.int64)), np.stack([ax('x'), ax('y'), ax('z')], 1) * scale

    def has(self, name):
        return name in self.tmeta['targets'] and self.tmeta['targets'][name][1] > 0


def flatten_chest(src):
    """Smooths two small spots of the chest, as fabric would. Returns their vertices and how much."""
    p = src.positions
    far = np.full(BODY_VERTS, 9.0)
    first = np.zeros(len(src.uvs), int)
    first[src.uvtris.ravel()] = src.tris.ravel()
    used = np.unique(src.uvtris)
    for u in (0.3236, 0.4364):
        c = first[used[np.argmin(np.hypot(*(src.uvs[used] - [u, 0.7036]).T))]]
        far = np.minimum(far, np.linalg.norm(p[:BODY_VERTS] - p[c], axis=1))
    ids = np.where(far < 0.6)[0]
    amount = np.round(np.clip((0.6 - far[ids]) / 0.3, 0, 1) * 255) / 255
    adj = neighbours(src.tris, BODY_VERTS)
    for _ in range(30):
        p[ids, 2] += ((adj @ p[:BODY_VERTS, 2])[ids] - p[ids, 2]) * amount  # depth only
    return ids, amount


def write_targets(path, src, named):
    """Several targets in one pack: ids are base vertices, offsets int16 in 0.1 mm."""
    index, ids, d, at = {}, [], [], 0
    for key, name in named.items():
        if not src.has(name):
            continue
        i, v = src.target(name)
        keep = np.abs(v).max(1) > 5e-4
        i, v = i[keep], v[keep]
        index[key] = [at, len(i)]
        at += len(i)
        ids.append(i.astype(np.uint16))
        d.append(np.round(v * 1000).clip(-32767, 32767).astype(np.int16))
    d = np.concatenate(d)
    write_pack(
        path,
        {'targets': index},
        {'idx': np.concatenate(ids), 'dx': d[:, 0], 'dy': d[:, 1], 'dz': d[:, 2]},
    )


def top4(w):
    order = np.argsort(-w, axis=1)[:, :4]
    v = np.take_along_axis(w, order, 1)
    v = v / v.sum(1, keepdims=True)
    q = np.round(v * 255).astype(np.int64)
    q[:, 0] += 255 - q.sum(1)
    return order.astype(np.uint8), q.astype(np.uint8)


def build_body(src, out):
    sv, su, tris = split_uv(src.tris, src.uvtris)
    # Helper vertices keep their weights too: hair and clothes are tied to them.
    bi, bw = top4(src.weights)
    joints = src.meta['joints']
    head, tail = [], []
    for n in src.bones:
        head.append(joints[f'{n}____head'])
        tail.append(joints[f'{n}____tail'])
    eyes = {s: joints[f'eye.{s}____head'] for s in 'LR'}
    write_pack(
        f'{out}/body.bin',
        {
            'verts': src.meta['vertexCount'],
            'bodyVerts': BODY_VERTS,
            'bones': src.bones,
            'parents': src.parents,
            'heads': head,
            'tails': tail,
            'eyes': eyes,
        },
        {
            'positions': np.round(src.positions * 1000).astype(np.int16).ravel(),
            'map': sv.astype(np.uint16),
            'uvs': src.uvs[su].astype(np.float32).ravel(),
            'tris': tris.astype(np.uint16).ravel(),
            'boneIds': bi.ravel(),
            'boneWeights': bw.ravel(),
            'regions': src.regions[:BODY_VERTS],
            'near': cKDTree(src.positions[:BODY_VERTS]).query(src.positions)[1].astype(np.uint16),
            'flat': src.flat.astype(np.uint16),
            'flatBy': np.round(src.flat_by * 255).astype(np.uint8),
        },
    )
    muscles, weights = ('min', 'average', 'max'), ('min', 'average', 'max')
    for g in ('male', 'female'):
        for age in ('young', 'old'):
            named = {f'u:{m}:{w}': f'macrodetails/universal-{g}-{age}-{m}muscle-{w}weight'
                     for m in muscles for w in weights}  # fmt: skip
            named |= {f'e:{e}': f'macrodetails/{e}-{g}-{age}' for e in ('caucasian', 'asian', 'african')}
            mid = f'{g}-{age}-averagemuscle-averageweight'
            named |= {f'h:{x}': f'macrodetails/height/{mid}-{x}height' for x in ('min', 'max')}
            named['p:ideal'] = f'macrodetails/proportions/{mid}-idealproportions'
            if g == 'female':
                named |= {f'c:{x}': f'breast/{mid}-{x}cup-averagefirmness' for x in ('min', 'max')}
            write_targets(f'{out}/shape-{g}-{age}.bin', src, named)
    skip = ('macrodetails', 'expression', 'genitals')
    detail = {
        n: n
        for n in src.tmeta['targets']
        if not n.startswith(skip) and not (n.startswith('breast/') and 'muscle' in n)
        and 'pregnant' not in n and 'breast-point' not in n
    }  # fmt: skip
    write_targets(f'{out}/detail.bin', src, detail)
    for e in ('caucasian', 'asian', 'african'):
        write_targets(
            f'{out}/face-{e}.bin', src, {u: f'expression/units/{e}/{u}' for u in EXPRESSION_UNITS}
        )
