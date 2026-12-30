"""Small modelling kit on Blender for the cover artwork: rounded, softly lit objects."""
import math, random
import bpy
from mathutils import Vector

def hexc(h):
    h = h.lstrip('#'); c = [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c) + (1,)
_m = {}
def mat(color, rough=.35, metal=0.0, glow=0.0, glass=0.0, coat=.25, bump=0.0, noise=None):
    k = (color, rough, metal, glow, glass, coat, bump, noise)
    if k in _m: return _m[k]
    m = bpy.data.materials.new('m'); m.use_nodes = True
    n = m.node_tree; b = n.nodes['Principled BSDF']; c = hexc(color)
    b.inputs['Base Color'].default_value = c
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Transmission Weight'].default_value = glass
    if glow:
        b.inputs['Emission Color'].default_value = c; b.inputs['Emission Strength'].default_value = glow
    if bump or noise:
        t = n.nodes.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 6; t.inputs['Detail'].default_value = 6
        if bump:
            u = n.nodes.new('ShaderNodeBump'); u.inputs['Strength'].default_value = bump; u.inputs['Distance'].default_value = .08
            n.links.new(t.outputs['Fac'], u.inputs['Height']); n.links.new(u.outputs['Normal'], b.inputs['Normal'])
        if noise:
            r = n.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = .38; r.color_ramp.elements[1].position = .62
            r.color_ramp.elements[0].color = c; r.color_ramp.elements[1].color = hexc(noise)
            n.links.new(t.outputs['Fac'], r.inputs['Fac']); n.links.new(r.outputs['Color'], b.inputs['Base Color'])
    _m[k] = m
    return m
GOLD = lambda: mat('#e8b04a', .22, 1); SILVER = lambda: mat('#cfd6e0', .2, 1); BRASS = lambda: mat('#b9853a', .3, 1)
IRON = lambda: mat('#3b414d', .4, .9); WOOD = lambda: mat('#8a5230', .5, noise='#6d3d22'); DARKWOOD = lambda: mat('#54301d', .5, noise='#3f2213')
PAPER = lambda: mat('#f5ead2', .7, coat=0); INK = lambda: mat('#22242e', .4); WHITE = lambda: mat('#f4f5f8', .3); GLASS = lambda c='#e8f4ff': mat(c, .03, glass=1)

def fin(o, m, bevel=0, smooth=True, seg=4):
    if m: o.data.materials.clear(); o.data.materials.append(m)
    if bevel:
        b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(40)
    if smooth:
        for p in o.data.polygons: p.use_smooth = True
        if bevel: 
            w = o.modifiers.new('w', 'WEIGHTED_NORMAL'); w.keep_sharp = True; w.weight = 100
    return o
def R(*a): return tuple(math.radians(x) for x in a)
def box(m, size, at=(0,0,0), rot=(0,0,0), bevel=.05):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at, rotation=R(*rot)); o = bpy.context.object
    o.scale = size; bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return fin(o, m, min(bevel, min(size) * .45))
def cyl(m, r, h, at=(0,0,0), rot=(0,0,0), bevel=.03, r2=None, v=64):
    if r2 is None: bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, location=at, rotation=R(*rot), vertices=v)
    else: bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=r2, depth=h, location=at, rotation=R(*rot), vertices=v)
    return fin(bpy.context.object, m, bevel)
def ball(m, r, at=(0,0,0), scale=(1,1,1), rot=(0,0,0), sub=5):
    bpy.ops.mesh.primitive_ico_sphere_add(radius=r, location=at, rotation=R(*rot), subdivisions=sub); o = bpy.context.object; o.scale = scale
    return fin(o, m)
def ring(m, r, t, at=(0,0,0), rot=(0,0,0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=t, location=at, rotation=R(*rot), major_segments=96, minor_segments=24)
    return fin(bpy.context.object, m)
def lathe(m, profile, at=(0,0,0), rot=(0,0,0), steps=72, thick=0):
    me = bpy.data.meshes.new('l'); v, f = [], []; k = len(profile)
    for i in range(steps):
        a = 2 * math.pi * i / steps
        v += [(r * math.cos(a), r * math.sin(a), z) for r, z in profile]
    for i in range(steps):
        for j in range(k - 1):
            a, b = i * k + j, ((i + 1) % steps) * k + j; f.append((a, b, b + 1, a + 1))
    me.from_pydata(v, [], f); me.validate(); o = bpy.data.objects.new('l', me); bpy.context.collection.objects.link(o)
    o.location = at; o.rotation_euler = R(*rot)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-4); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    if thick: s = o.modifiers.new('s', 'SOLIDIFY'); s.thickness = thick
    fin(o, m); e = o.modifiers.new('e', 'EDGE_SPLIT'); e.split_angle = math.radians(50)
    return o
def slab(m, pts, depth, at=(0,0,0), rot=(90,0,0), bevel=.03, holes=()):
    """A flat outline (x, y) made thick; stands upright by default."""
    cu = bpy.data.curves.new('s', 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'
    for loop in (pts, *holes):
        s = cu.splines.new('POLY'); s.points.add(len(loop) - 1); s.use_cyclic_u = True
        for p, q in zip(s.points, loop): p.co = (*q, 0, 1)
    cu.extrude = depth / 2; cu.bevel_depth = bevel; cu.bevel_resolution = 4; cu.offset = -bevel
    o = bpy.data.objects.new('s', cu); bpy.context.collection.objects.link(o); o.location = at; o.rotation_euler = R(*rot); cu.materials.append(m)
    return o
def tube(m, pts, r, cyclic=False, taper=None):
    cu = bpy.data.curves.new('t', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 6; cu.use_fill_caps = True; cu.resolution_u = 16
    s = cu.splines.new('NURBS' if len(pts) > 2 else 'POLY'); s.points.add(len(pts) - 1); s.use_cyclic_u = cyclic
    if len(pts) > 2: s.order_u = min(4, len(pts)); s.use_endpoint_u = not cyclic
    for i, (p, q) in enumerate(zip(s.points, pts)): p.co = (*q, 1); p.radius = taper(i / (len(pts) - 1)) if taper else 1
    o = bpy.data.objects.new('t', cu); bpy.context.collection.objects.link(o); cu.materials.append(m); return o
def text(m, s, size, at=(0,0,0), rot=(90,0,0), depth=.05, bevel=.01, font=None):
    cu = bpy.data.curves.new('x', 'FONT'); cu.body = s; cu.size = size; cu.extrude = depth; cu.bevel_depth = bevel; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'
    if font: cu.font = bpy.data.fonts.load(font, check_existing=True)
    o = bpy.data.objects.new('x', cu); bpy.context.collection.objects.link(o); o.location = at; o.rotation_euler = R(*rot); cu.materials.append(m); return o
def group(fn, at=(0,0,0), rot=(0,0,0), scale=1):
    before = set(bpy.data.objects); fn(); bpy.context.view_layer.update()
    e = bpy.data.objects.new('g', None); bpy.context.collection.objects.link(e)
    for o in set(bpy.data.objects) - before - {e}:
        if o.parent is None: o.parent = e
    e.location = at; e.rotation_euler = R(*rot); e.scale = (scale,) * 3
    return e
def circle(r, n=48, cx=0, cy=0, a0=0, a1=360): return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cy + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n if a1 - a0 == 360 else n + 1)]
def star(R1, R2, n=5): return [((R1 if i % 2 == 0 else R2) * math.sin(math.pi * i / n), (R1 if i % 2 == 0 else R2) * math.cos(math.pi * i / n)) for i in range(2 * n)]
def gear(teeth, r, d=.12): 
    p = []
    for i in range(teeth):
        for f, q in ((0, r), (.2, r + d), (.5, r + d), (.7, r)): a = 2 * math.pi * (i + f) / teeth; p.append((q * math.cos(a), q * math.sin(a)))
    return p

def start():
    bpy.ops.wm.read_factory_settings(use_empty=True); _m.clear(); random.seed(7)
def light(kind, at, power, size, color):
    d = bpy.data.lights.new('l', 'AREA'); d.energy = power; d.size = size; d.color = hexc(color)[:3]
    o = bpy.data.objects.new('l', d); bpy.context.collection.objects.link(o); o.location = at
    o.rotation_euler = (Vector((0, 0, .4)) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
def shoot(path, px=720, samples=40, lift=.0, pitch=16, yaw=-24, floor=True, ratio=1.0):
    s = bpy.context.scene; s.render.engine = 'CYCLES'; c = s.cycles; c.samples = samples; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.device = 'CPU'; c.max_bounces = 8
    s.render.film_transparent = True; s.render.resolution_x = px; s.render.resolution_y = int(px * ratio); s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Punchy'
    s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'; s.render.filepath = path
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = hexc('#c8d2ee'); w.node_tree.nodes['Background'].inputs[1].default_value = .55
    # The object fits the picture, whatever its size.
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); P = []
    for o in s.objects:
        if o.type in ('MESH', 'CURVE', 'FONT'):
            e = o.evaluated_get(dg); me = e.to_mesh()
            if me: P += [e.matrix_world @ v.co for v in me.vertices]; e.to_mesh_clear()
    lo = Vector([min(p[i] for p in P) for i in range(3)]); hi = Vector([max(p[i] for p in P) for i in range(3)]); mid = (lo + hi) / 2
    cam = bpy.data.cameras.new('c'); cam.lens = 85; co = bpy.data.objects.new('c', cam); bpy.context.collection.objects.link(co); s.camera = co
    d = Vector((math.sin(math.radians(yaw)) * math.cos(math.radians(pitch)), -math.cos(math.radians(yaw)) * math.cos(math.radians(pitch)), math.sin(math.radians(pitch))))
    co.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); q = co.rotation_euler.to_matrix(); rt, up = q @ Vector((1, 0, 0)), q @ Vector((0, 1, 0))
    size = (hi - lo).length; dist = size * 4
    for _ in range(4):
        co.location = mid + d * dist
        def pr(p): v = p - co.location; z = -v.dot(d); return v.dot(rt) / z, v.dot(up) / z
        Q = [pr(p) for p in P]; x0, x1 = min(a for a, _ in Q), max(a for a, _ in Q); y0, y1 = min(b for _, b in Q), max(b for _, b in Q)
        mid = mid + rt * ((x0 + x1) / 2 * dist) + up * ((y0 + y1) / 2 * dist)
        have = 36 / 85; dist *= max((x1 - x0), (y1 - y0) / ratio) / (have * (.84 if floor else .94))
    co.location = mid + d * dist
    k = size / 2.6
    for a in ((( -3.2, -3.4, 5.2), 620, 2.6, '#fff1dc'), ((4.2, -1.2, 3.0), 260, 3, '#9ec5ff'), ((1.5, 4.2, 3.6), 520, 2, '#ffd2a8'), ((-4, 2.5, 2.2), 260, 2, '#b48cff')):
        light('AREA', tuple(Vector(a[0]) * k + Vector((0, 0, lo.z))), a[1] * k * k, a[2] * k, a[3])
    if floor:
        bpy.ops.mesh.primitive_plane_add(size=size * 8, location=(0, 0, lo.z - .002)); bpy.context.object.is_shadow_catcher = True
    bpy.ops.render.render(write_still=True)
