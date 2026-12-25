"""modelkit: piezas de modelado procedural para Blender 4.2+ / 5.x, sin assets externos.

Unidades: metros. Z arriba. El frente de los modelos mira a -Y. Origen en la base, en el centro.
"""
import math, os, random, sys
import bpy, bmesh
from mathutils import Matrix, Vector, noise

TAU = math.tau


# ---------------------------------------------------------------- escena
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.unit_settings.system, s.unit_settings.scale_length = "METRIC", 1.0
    return s


def link(name, data, mats=(), parent=None, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    o = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(o)
    o.location, o.rotation_euler, o.scale, o.parent = loc, rot, scale, parent
    if data is not None and mats:
        for m in (mats if isinstance(mats, (list, tuple)) else [mats]):
            if m.name not in data.materials:
                data.materials.append(m)
    return o


def activate(*objs):
    bpy.context.view_layer.update()      # sin esto quedan referencias a objetos ya borrados
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def apply(o):
    """Convierte los modificadores en malla definitiva."""
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    o.modifiers.clear()
    old, name = o.data, o.data.name
    o.data = me
    if old.users == 0 and isinstance(old, bpy.types.Mesh):
        bpy.data.meshes.remove(old)
    me.name = name
    return o


def join(name, objs):
    """Une piezas en una sola malla con origen en (0,0,0) y transformaciones aplicadas."""
    bpy.context.view_layer.update()
    bm, mats = bmesh.new(), []
    for o in objs:
        apply(o)
        me = o.data.copy()
        me.transform(o.matrix_world)
        if o.matrix_world.determinant() < 0:
            me.flip_normals()
        remap = []
        for m in o.data.materials:
            if m not in mats:
                mats.append(m)
            remap.append(mats.index(m))
        for p in me.polygons:
            p.material_index = remap[p.material_index] if remap else 0
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-6, edges=bm.edges)   # restos de biseles y booleanas
    out = bpy.data.meshes.new(name)
    bm.to_mesh(out)
    bm.free()
    for m in mats:
        out.materials.append(m)
    for o in objs:
        d = o.data
        bpy.data.objects.remove(o)
        if d.users == 0:
            bpy.data.meshes.remove(d)
    return link(name, out)


# ---------------------------------------------------------------- materiales PBR
FOG = {"on": False, "color": (.2, .27, .32), "start": 18.0, "end": 150.0, "max": .92}


def pbr(name, color, rough=.6, metal=0.0, color2=None, scale=6.0, bump=.0, emit=0.0, stretch=(1, 1, 1), detail=6):
    """Principled con variación procedural: color2 (mezcla por ruido), roughness irregular y relieve."""
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.diffuse_color = (*color, 1)
    nt = m.node_tree
    N, L = nt.nodes, nt.links
    b = next(n for n in N if n.type == "BSDF_PRINCIPLED")
    out = next(n for n in N if n.type == "OUTPUT_MATERIAL")
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value, b.inputs["Metallic"].default_value = rough, metal
    if emit:
        b.inputs["Emission Color"].default_value, b.inputs["Emission Strength"].default_value = (*color, 1), emit
    if color2 or bump:
        co, mp, nz = N.new("ShaderNodeTexCoord"), N.new("ShaderNodeMapping"), N.new("ShaderNodeTexNoise")
        mp.inputs["Scale"].default_value = stretch
        nz.inputs["Scale"].default_value, nz.inputs["Detail"].default_value = scale, detail
        L.new(co.outputs["Object"], mp.inputs[0])
        L.new(mp.outputs[0], nz.inputs["Vector"])
        fac = nz.outputs[0]
        if color2:
            cr = N.new("ShaderNodeValToRGB")
            cr.color_ramp.elements[0].position, cr.color_ramp.elements[1].position = .38, .64
            cr.color_ramp.elements[0].color, cr.color_ramp.elements[1].color = (*color, 1), (*color2, 1)
            L.new(fac, cr.inputs[0])
            L.new(cr.outputs[0], b.inputs["Base Color"])
            mr = N.new("ShaderNodeMapRange")
            mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = max(0, rough - .12), min(1, rough + .12)
            L.new(fac, mr.inputs[0])
            L.new(mr.outputs[0], b.inputs["Roughness"])
        if bump:
            bp = N.new("ShaderNodeBump")
            bp.inputs["Strength"].default_value, bp.inputs["Distance"].default_value = bump, .02
            L.new(fac, bp.inputs["Height"])
            L.new(bp.outputs[0], b.inputs["Normal"])
    if FOG["on"]:   # niebla por distancia dentro del material: barata y sin ruido
        cam, mr, em, mx = (N.new(t) for t in ("ShaderNodeCameraData", "ShaderNodeMapRange", "ShaderNodeEmission", "ShaderNodeMixShader"))
        mr.inputs["From Min"].default_value, mr.inputs["From Max"].default_value = FOG["start"], FOG["end"]
        mr.inputs["To Max"].default_value = FOG["max"]
        em.inputs[0].default_value = (*FOG["color"], 1)
        L.new(cam.outputs["View Distance"], mr.inputs[0])
        L.new(mr.outputs[0], mx.inputs[0])
        L.new(b.outputs[0], mx.inputs[1])
        L.new(em.outputs[0], mx.inputs[2])
        L.new(mx.outputs[0], out.inputs[0])
    return m


# ---------------------------------------------------------------- mallas
def from_bm(name, bm, mats, **kw):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return link(name, me, mats, **kw)


def mesh(name, verts, faces, mats, **kw):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    return link(name, me, mats, **kw)


def box(name, size, mat, bevel=0.0, seg=2, base=False, **kw):
    """Caja biselada. base=True: apoyada en z=0 en vez de centrada."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if base:
        bmesh.ops.translate(bm, vec=(0, 0, size[2] / 2), verts=bm.verts)
    o = from_bm(name, bm, mat, **kw)
    if bevel:
        bevel_mod(o, bevel, seg)
    return o


def cyl(name, r, h, mat, seg=24, r2=None, bevel=0.0, **kw):
    """Cilindro o cono (r2 = radio de arriba) apoyado en z=0."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
    bmesh.ops.translate(bm, vec=(0, 0, h / 2), verts=bm.verts)
    o = from_bm(name, bm, mat, **kw)
    smooth(o)
    if bevel:
        bevel_mod(o, bevel, 2)
    return o


def ico(name, r, mat, sub=2, jitter=0.0, seed=0, flat=(1, 1, 1), **kw):
    """Icoesfera; con jitter sirve para rocas y copas de árbol."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    for v in bm.verts:
        n = noise.noise(v.co / r * 1.3 + Vector((seed * 7.1, seed * 3.3, seed)))
        v.co *= 1 + jitter * n
        v.co = Vector((v.co.x * flat[0], v.co.y * flat[1], v.co.z * flat[2]))
    return from_bm(name, bm, mat, **kw)


def lathe(name, profile, mat, seg=32, **kw):
    """Revoluciona un perfil [(radio, z), ...]: jarrones, columnas, pomos, ruedas."""
    v, f, rings = [], [], []
    for r, z in profile:
        if r < 1e-5:
            rings.append([len(v)] * seg)
            v.append((0, 0, z))
        else:
            rings.append(list(range(len(v), len(v) + seg)))
            v += [(r * math.cos(TAU * j / seg), r * math.sin(TAU * j / seg), z) for j in range(seg)]
    for a, b in zip(rings, rings[1:]):
        for j in range(seg):
            q = list(dict.fromkeys((a[j], a[(j + 1) % seg], b[(j + 1) % seg], b[j])))
            if len(q) > 2:
                f.append(q)
    for ring in (rings[0], rings[-1]):
        if len(set(ring)) > 1:
            f.append(ring)
    bm = bmesh.new()
    vs = [bm.verts.new(c) for c in v]
    for q in f:
        bm.faces.new([vs[i] for i in q])
    o = from_bm(name, bm, mat, **kw)
    smooth(o)
    return o


def tube(name, pts, r, mat, seg=8, closed=False, **kw):
    """Tubo cerrado a lo largo de puntos: cables, asas, ramas. r puede ser función de u (0-1)."""
    P, n = [Vector(p) for p in pts], len(pts)
    rad = r if callable(r) else (lambda u: r)
    bm, rings, side = bmesh.new(), [], None
    for i, p in enumerate(P):
        t = ((P[(i + 1) % n] if closed or i < n - 1 else p) - (P[i - 1] if closed or i else p)).normalized()
        if side is None:
            side = t.cross(Vector((0, 0, 1)) if abs(t.z) < .9 else Vector((1, 0, 0))).normalized()
        side = (side - t * side.dot(t)).normalized()     # marco paralelo: no se retuerce
        up = t.cross(side)
        q = max(rad(i / max(1, n - 1)), 1e-4)
        rings.append([bm.verts.new(p + (side * math.cos(TAU * j / seg) + up * math.sin(TAU * j / seg)) * q) for j in range(seg)])
    for i in range(n if closed else n - 1):
        a, b = rings[i], rings[(i + 1) % n]
        for j in range(seg):
            bm.faces.new((a[j], a[(j + 1) % seg], b[(j + 1) % seg], b[j]))
    if not closed:
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
    o = from_bm(name, bm, mat, **kw)
    smooth(o)
    return o


def prism(name, outline, depth, mat, **kw):
    """Extruye un contorno 2D (x, z) en Y: hojas de espada, carteles, tejados."""
    n = len(outline)
    bm = bmesh.new()
    a = [bm.verts.new((x, -depth / 2, z)) for x, z in outline]
    b = [bm.verts.new((x, depth / 2, z)) for x, z in outline]
    bm.faces.new(a)
    bm.faces.new(b[::-1])
    for i in range(n):
        bm.faces.new((a[i], b[i], b[(i + 1) % n], a[(i + 1) % n]))
    return from_bm(name, bm, mat, **kw)


def voxels(name, cells, size, mats, **kw):
    """cells = {(x,y,z): índice_de_material}. Solo crea caras visibles y suelda los vértices."""
    D = (((1, 0, 0), ((1, 0, 0), (1, 1, 0), (1, 1, 1), (1, 0, 1))), ((-1, 0, 0), ((0, 0, 0), (0, 0, 1), (0, 1, 1), (0, 1, 0))),
         ((0, 1, 0), ((0, 1, 0), (0, 1, 1), (1, 1, 1), (1, 1, 0))), ((0, -1, 0), ((0, 0, 0), (1, 0, 0), (1, 0, 1), (0, 0, 1))),
         ((0, 0, 1), ((0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1))), ((0, 0, -1), ((0, 0, 0), (0, 1, 0), (1, 1, 0), (1, 0, 0))))
    # dos cubos que solo se tocan por una arista rompen la malla: rellena el hueco
    again = True
    while again:
        again = False
        for (x, y, z), m in list(cells.items()):
            for a, b in (((1, 0, 0), (0, 1, 0)), ((1, 0, 0), (0, 0, 1)), ((0, 1, 0), (0, 0, 1))):
                for s in (1, -1):
                    p = (x + a[0], y + a[1], z + a[2])
                    q = (x + s * b[0], y + s * b[1], z + s * b[2])
                    if (p[0] + q[0] - x, p[1] + q[1] - y, p[2] + q[2] - z) in cells and p not in cells and q not in cells:
                        cells[p] = m
                        again = True
    idx, v, f, mi = {}, [], [], []
    for (x, y, z), m in cells.items():
        for d, corners in D:
            if (x + d[0], y + d[1], z + d[2]) in cells:
                continue
            q = []
            for c in corners:
                k = (x + c[0], y + c[1], z + c[2])
                if k not in idx:
                    idx[k] = len(v)
                    v.append(tuple(a * size for a in k))
                q.append(idx[k])
            f.append(q)
            mi.append(m)
    o = mesh(name, v, f, mats, **kw)
    o.data.polygons.foreach_set("material_index", mi)
    return o


# ---------------------------------------------------------------- modificadores
def smooth(o, angle=35):
    """Sombreado suave que respeta aristas vivas (> angle)."""
    me = o.data
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    if hasattr(me, "set_sharp_from_angle"):
        me.set_sharp_from_angle(angle=math.radians(angle))
    return o


def bevel_mod(o, w, seg=2, angle=40):
    b = o.modifiers.new("Bisel", "BEVEL")
    b.width, b.segments, b.limit_method, b.angle_limit = w, seg, "ANGLE", math.radians(angle)
    b.harden_normals = True
    smooth(o)
    return o


def cut(o, cutter, op="DIFFERENCE"):
    """Booleana aplicada; borra el cortador. Hazla ANTES del bisel."""
    b = o.modifiers.new("Corte", "BOOLEAN")
    b.object, b.operation, b.solver = cutter, op, "EXACT"
    bpy.context.view_layer.update()
    apply(o)
    d = cutter.data
    bpy.data.objects.remove(cutter)
    bpy.data.meshes.remove(d)
    return o


def instance(src, loc, rot=(0, 0, 0), scale=(1, 1, 1), parent=None):
    """Copia que COMPARTE la malla: miles de árboles sin gastar memoria."""
    return link(src.name, src.data, (), parent, loc, rot, scale)


def uv(o, margin=.01):
    """UV automáticas (Smart Project). Para piezas principales conviene marcar costuras a mano."""
    activate(o)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=margin)
    bpy.ops.object.mode_set(mode="OBJECT")
    return o


# ---------------------------------------------------------------- control de calidad
def check(o, budget=None):
    """Lista de problemas técnicos de una malla (vacía = limpia) y sus datos."""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = o.evaluated_get(dg)
    me = ev.to_mesh()
    bm = bmesh.new()
    bm.from_mesh(me)
    bad = []
    tris = sum(len(f.verts) - 2 for f in bm.faces)
    n = sum(1 for e in bm.edges if len(e.link_faces) > 2)
    if n: bad.append(f"{n} aristas compartidas por más de 2 caras")
    n = sum(1 for e in bm.edges if len(e.link_faces) == 1)
    if n: bad.append(f"{n} aristas abiertas (agujeros)")
    n = sum(1 for v in bm.verts if not v.link_edges)
    if n: bad.append(f"{n} vértices sueltos")
    n = sum(1 for f in bm.faces if f.calc_area() < 1e-10)
    if n: bad.append(f"{n} caras de área cero")
    # normales invertidas: volumen negativo en alguna isla cerrada
    seen, flipped = set(), 0
    for f in bm.faces:
        if f.index in seen:
            continue
        stack, isl = [f], []
        seen.add(f.index)
        while stack:
            g = stack.pop()
            isl.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen:
                        seen.add(h.index)
                        stack.append(h)
        if all(len(e.link_faces) == 2 for g in isl for e in g.edges):
            c = isl[0].verts[0].co
            vol = sum((g.verts[0].co - c).dot((g.verts[i].co - c).cross(g.verts[i + 1].co - c)) for g in isl for i in range(1, len(g.verts) - 1))
            flipped += vol < -1e-12
    if flipped: bad.append(f"{flipped} piezas con las normales hacia dentro")
    if not me.uv_layers: bad.append("sin UV")
    if not any(o.data.materials): bad.append("sin material")
    if any(abs(s - 1) > 1e-4 for s in o.scale): bad.append(f"escala sin aplicar {tuple(round(s, 3) for s in o.scale)}")
    if budget and tris > budget: bad.append(f"{tris} triángulos, presupuesto {budget}")
    bm.free()
    ev.to_mesh_clear()
    return {"nombre": o.name, "tris": tris, "medidas_m": tuple(round(d, 3) for d in o.dimensions),
            "materiales": len(o.data.materials), "problemas": bad}


# ---------------------------------------------------------------- exportar a juego
def export(o, folder, lods=(1.0, .5, .2), collision=True):
    """FBX listo para Unreal (SM_x + SM_x_LOD1... + UCX_ de colisión) y GLB. Devuelve rutas."""
    os.makedirs(folder, exist_ok=True)
    name = o.name if o.name.startswith("SM_") else "SM_" + o.name
    o.name = o.data.name = name
    paths = []

    def fbx(objs, fn):
        activate(*objs)
        p = os.path.join(folder, fn + ".fbx")
        bpy.ops.export_scene.fbx(filepath=p, use_selection=True, object_types={"MESH"}, mesh_smooth_type="FACE",
                                 use_mesh_modifiers=True, add_leaf_bones=False, bake_anim=False,
                                 apply_unit_scale=True, apply_scale_options="FBX_SCALE_NONE",
                                 axis_forward="-Z", axis_up="Y", use_tspace=bool(o.data.uv_layers) and
                                 all(len(q.vertices) <= 4 for q in o.data.polygons))
        paths.append(p)

    group = [o]
    if collision:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        hull = bmesh.ops.convex_hull(bm, input=bm.verts)["geom"]
        keep = {g for g in hull if isinstance(g, bmesh.types.BMFace)}
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f not in keep], context="FACES")
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
        bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(12), verts=bm.verts, edges=bm.edges)
        me = bpy.data.meshes.new("UCX_" + name + "_01")
        bm.to_mesh(me)
        bm.free()
        group.append(link(me.name, me))
    fbx(group, name)
    for i, r in enumerate(lods[1:], 1):
        c = link(f"{name}_LOD{i}", o.data.copy())
        d = c.modifiers.new("LOD", "DECIMATE")
        d.ratio = r
        apply(c)
        fbx([c], c.name)
        bpy.data.objects.remove(c)
    if collision:
        bpy.data.objects.remove(group[1])
    activate(o)
    p = os.path.join(folder, name + ".glb")
    bpy.ops.export_scene.gltf(filepath=p, use_selection=True, export_apply=True)
    return paths + [p]


# ---------------------------------------------------------------- render de presentación
def engine(sc, kind="cycles", samples=24):
    if kind == "cycles":
        sc.render.engine = "CYCLES"
        sc.cycles.samples, sc.cycles.use_denoising, sc.cycles.max_bounces = samples, True, 5
    else:
        for e in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
            try:
                sc.render.engine = e
                break
            except TypeError:
                pass


def light(name, kind, loc, energy, color=(1, 1, 1), size=1.0, target=None):
    L = bpy.data.lights.new(name, kind)
    L.energy, L.color = energy, color
    if kind == "AREA": L.size = size
    if kind == "SUN": L.angle = size
    o = link(name, L, loc=loc)
    if target is not None:
        o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return o


def world(color, strength=1.0):
    w = bpy.data.worlds.new("Mundo")
    bpy.context.scene.world = w
    w.use_nodes = True
    b = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
    b.inputs[0].default_value, b.inputs[1].default_value = (*color, 1), strength
    return w


def camera(loc, look, lens=50, fstop=None):
    c = bpy.data.cameras.new("Camara")
    c.lens, c.clip_end = lens, 2000
    o = link("Camara", c, loc=loc)
    o.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    if fstop:
        c.dof.use_dof, c.dof.focus_distance, c.dof.aperture_fstop = True, (Vector(look) - Vector(loc)).length, fstop
    bpy.context.scene.camera = o
    return o


def render(path, size=(960, 720), transform="AgX", exposure=0.0):
    sc = bpy.context.scene
    sc.view_settings.exposure = exposure
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.view_settings.view_transform = transform
    sc.render.image_settings.file_format = "PNG"
    sc.render.filepath = os.path.abspath(path)
    bpy.ops.render.render(write_still=True)


def studio(o):
    """Estudio de 3 luces y suelo infinito ajustado al tamaño del objeto."""
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
    lo, hi = (Vector(map(f, zip(*pts))) for f in (min, max))
    c, R = (lo + hi) / 2, (hi - lo).length / 2
    world((.05, .055, .065), 1)
    s = R * 30
    mesh("Suelo", [(-s, -s, lo.z), (s, -s, lo.z), (s, s, lo.z), (-s, s, lo.z)], [(0, 1, 2, 3)], pbr("M_Suelo", (.11, .115, .13), .6))
    e = R * R
    light("Principal", "AREA", c + Vector((-2.2, -2.6, 3)) * R, 170 * e, (1, .93, .84), R * 1.6, c)
    light("Relleno", "AREA", c + Vector((3, -2, 1)) * R, 45 * e, (.75, .85, 1), R * 3, c)
    light("Contra", "AREA", c + Vector((1.6, 3, 2.4)) * R, 200 * e, (.7, .82, 1), R, c)
    return c, R


def sheet(o, folder, size=(640, 640), samples=16, kind="cycles"):
    """4 vistas + malla de alambre (para que Claude revise la forma)."""
    os.makedirs(folder, exist_ok=True)
    c, R = studio(o)
    engine(bpy.context.scene, kind, samples)
    out = []
    for n, d in (("34", (-1.5, -2.6, 1.15)), ("frente", (0, -3.2, .25)), ("lado", (3.2, 0, .25)), ("detras", (1.6, 2.6, 1.3))):
        camera(c + Vector(d).normalized() * R * 3.7, c, 60)
        out.append(os.path.join(folder, f"{o.name}_{n}.png"))
        render(out[-1], size)
    w = link("alambre", o.data.copy())
    w.matrix_world = o.matrix_world
    w.data.materials.clear()
    w.data.materials.append(pbr("M_Alambre", (.02, .02, .02), 1))
    m = w.modifiers.new("w", "WIREFRAME")
    m.thickness, m.use_replace = R * .004, True
    clay, keep = pbr("M_Arcilla", (.55, .55, .55), .8), list(o.data.materials)
    for i in range(len(keep)):
        o.data.materials[i] = clay
    camera(c + Vector((-1.5, -2.6, 1.15)).normalized() * R * 3.7, c, 60)
    out.append(os.path.join(folder, f"{o.name}_malla.png"))
    render(out[-1], size)
    for i, k in enumerate(keep):
        o.data.materials[i] = k
    bpy.data.objects.remove(w)
    return out


def args(parser):
    a = sys.argv
    return parser.parse_args(a[a.index("--") + 1:] if "--" in a else a[1:])
