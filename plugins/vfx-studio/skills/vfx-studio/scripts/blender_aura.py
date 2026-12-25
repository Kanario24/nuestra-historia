"""Auras en bucle para un personaje de bloques, 100 % procedurales.

  blender -b -P blender_aura.py -- --theme angel --out angel.mp4
  blender -b -P blender_aura.py -- --theme sombra --still 30 --out prueba.png
  blender -b -P blender_aura.py -- --theme loto --blend loto.blend --no-render

Temas: loto, reloj, torii, galaxia, angel, sombra
Todo se mueve con drivers que dan vueltas ENTERAS por bucle: el último
fotograma enlaza con el primero. Para un tema nuevo, copia una función
theme_* y añádela a THEMES.
"""
import argparse, math, os, random, shutil, subprocess, sys, tempfile
import bpy

TAU = math.tau
R = random.Random(7)
N = 150  # fotogramas del bucle; lo fija main()


# ---------- materiales ----------
def glow(name, color, strength=4.0, alpha=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*color, 1)
    em.inputs["Strength"].default_value = strength
    if alpha < 1:
        tr = nt.nodes.new("ShaderNodeBsdfTransparent")
        mx = nt.nodes.new("ShaderNodeMixShader")
        mx.inputs[0].default_value = alpha
        nt.links.new(tr.outputs[0], mx.inputs[1])
        nt.links.new(em.outputs[0], mx.inputs[2])
        nt.links.new(mx.outputs[0], out.inputs[0])
        if hasattr(m, "surface_render_method"):
            m.surface_render_method = "BLENDED"
    else:
        nt.links.new(em.outputs[0], out.inputs[0])
    return m


def solid(name, color, rough=0.5, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    return m


# ---------- objetos ----------
def add(name, data, mat=None, parent=None, loc=(0, 0, 0), rot=(0, 0, 0)):
    o = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(o)
    o.location, o.rotation_euler, o.parent = loc, rot, parent
    if mat:
        data.materials.append(mat)
    return o


def empty(name, loc=(0, 0, 0), rot=(0, 0, 0), parent=None):
    return add(name, None, None, parent, loc, rot)


def lines(name, polys, mat, w=0.012, **kw):
    """Varias polilíneas en un solo objeto. polys = [(puntos, cerrada), ...]"""
    c = bpy.data.curves.new(name, "CURVE")
    c.dimensions, c.bevel_depth, c.bevel_resolution = "3D", w, 1
    for pts, closed in polys:
        s = c.splines.new("POLY")
        s.points.add(len(pts) - 1)
        for p, q in zip(s.points, pts):
            p.co = (*q, 1)
        s.use_cyclic_u = closed
    return add(name, c, mat, **kw)


def mesh(name, verts, faces, mat, **kw):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    return add(name, me, mat, **kw)


def box(name, size, mat, bevel=0.0, **kw):
    x, y, z = (s / 2 for s in size)
    v = [(a, b, c) for a in (-x, x) for b in (-y, y) for c in (-z, z)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    o = mesh(name, v, f, mat, **kw)
    if bevel:
        b = o.modifiers.new("b", "BEVEL")
        b.width, b.segments = bevel, 3
    return o


def ball(name, r, mat, seg=32, **kw):
    v, f = [(0, 0, r)], []
    rings = seg // 2
    for i in range(1, rings):
        a = math.pi * i / rings
        v += [(r * math.sin(a) * math.cos(TAU * j / seg), r * math.sin(a) * math.sin(TAU * j / seg),
               r * math.cos(a)) for j in range(seg)]
    v.append((0, 0, -r))
    for j in range(seg):
        k = (j + 1) % seg
        f.append((0, 1 + j, 1 + k))
        for i in range(rings - 2):
            a, b = 1 + i * seg, 1 + (i + 1) * seg
            f.append((a + j, b + j, b + k, a + k))
        f.append((len(v) - 1, 1 + (rings - 2) * seg + k, 1 + (rings - 2) * seg + j))
    o = mesh(name, v, f, mat, **kw)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def disc(name, r, mat, seg=96, inner=0.0, **kw):
    outer = [(r * math.cos(TAU * i / seg), r * math.sin(TAU * i / seg), 0) for i in range(seg)]
    if not inner:
        return mesh(name, outer, [tuple(range(seg))], mat, **kw)
    inn = [(x * inner / r, y * inner / r, 0) for x, y, _ in outer]
    f = [(i, (i + 1) % seg, seg + (i + 1) % seg, seg + i) for i in range(seg)]
    return mesh(name, outer + inn, f, mat, **kw)


def dots(name, pts, size, mat, **kw):
    """Nube de octaedros en una sola malla (miles de partículas baratas)."""
    v, f = [], []
    for x, y, z in pts:
        s, b = size * R.uniform(0.4, 1.4), len(v)
        v += [(x + s, y, z), (x - s, y, z), (x, y + s, z), (x, y - s, z), (x, y, z + s), (x, y, z - s)]
        f += [(b + i, b + j, b + k) for i in (0, 1) for j in (2, 3) for k in (4, 5)]
    return mesh(name, v, f, mat, **kw)


# ---------- movimiento (siempre en bucle) ----------
def drive(o, path, idx, expr):
    d = (o.driver_add(path) if idx is None else o.driver_add(path, idx)).driver
    d.type, d.expression = "SCRIPTED", expr


def spin(o, turns=1, axis=2):
    drive(o, "rotation_euler", axis, f"{o.rotation_euler[axis]:.4f}+frame*{TAU * int(turns) / N:.6f}")


def bob(o, amp=0.08, cycles=1, phase=0.0, axis=2):
    drive(o, "location", axis,
          f"{o.location[axis]:.4f}+{amp:.4f}*sin(frame*{TAU * int(cycles) / N:.6f}+{phase:.3f})")


def rise(o, z0, z1, phase, cycles=1):
    """Sube (o baja si z1<z0) de z0 a z1 y vuelve a empezar, encogiéndose en los extremos."""
    u = f"fmod(frame*{int(cycles) / N:.6f}+{phase:.4f},1)"
    drive(o, "location", 2, f"{z0}+{z1 - z0}*{u}")
    for i in range(3):
        drive(o, "scale", i, f"min(1,6*sin({math.pi:.5f}*{u}))")


# ---------- piezas reutilizables ----------
def circ(r, seg=128, z=0.0, a0=0.0, a1=TAU):
    n = seg if a1 - a0 >= TAU - 1e-6 else seg + 1
    return [(r * math.cos(a0 + (a1 - a0) * i / seg), r * math.sin(a0 + (a1 - a0) * i / seg), z) for i in range(n)]


def star(r, n, k, rot=0.0):
    """Polígono estrellado {n/k}; si se descompone, devuelve varias piezas."""
    g = math.gcd(n, k)
    P = lambda i: (r * math.cos(rot + TAU * i / n), r * math.sin(rot + TAU * i / n), 0)
    return [([P(s + i * k) for i in range(n // g)], True) for s in range(g)]


def runes(r, n, size):
    out = []
    for i in range(n):
        a = TAU * i / n
        pts = [(R.choice((-1, 0, 1)) * size * .4, R.choice((-1, 0, 1)) * size * .6) for _ in range(4)]
        out.append(([((r + y) * math.cos(a) - x * math.sin(a), (r + y) * math.sin(a) + x * math.cos(a), 0)
                     for x, y in pts], False))
    return out


def magic_circle(main, accent, r=2.3, n=9, k=4):
    root = empty("circulo", (0, 0, 0.02))
    lines("c_ext", [(circ(r), True), (circ(r * .93), True)], main, .014, parent=root)
    ticks = [([(r * .93 * math.cos(a), r * .93 * math.sin(a), 0), (r * .97 * math.cos(a), r * .97 * math.sin(a), 0)],
              False) for a in (TAU * i / 72 for i in range(72))]
    spin(lines("c_marcas", ticks, main, .008, parent=root), 1)
    spin(lines("c_runas", runes(r * .84, 28, .16), accent, .009, parent=root), -1)
    spin(lines("c_estrella", star(r * .75, n, k) + [(circ(r * .75), True), (circ(r * .4), True)],
               accent, .011, parent=root), 1)
    return root


def beams(mat, n=8, r=2.2, h=1.6):
    root = empty("haces")
    for i in range(n):
        a, hh = TAU * i / n, h * R.uniform(.6, 1.2)
        v = [(.012 * math.cos(TAU * j / 5), .012 * math.sin(TAU * j / 5), 0) for j in range(5)] + [(0, 0, hh)]
        mesh("haz", v, [(j, (j + 1) % 5, 5) for j in range(5)], mat, parent=root,
             loc=(r * math.cos(a), r * math.sin(a), 0))
    spin(root, 1)


def leaf_mesh(L, W, cup=0.25, seg=8):
    """Pétalo/pluma/hoja curvada a lo largo de +X."""
    v, f = [], []
    for i in range(seg + 1):
        u = i / seg
        w = W * math.sin(math.pi * u ** .75) * .5 + 1e-4
        z = cup * L * u * u
        v += [(L * u, -w, z + w * .3), (L * u, 0, z), (L * u, w, z + w * .3)]
    for i in range(seg):
        for j in range(2):
            a = i * 3 + j
            f.append((a, a + 1, a + 4, a + 3))
    return v, f


def floaters(mats, n, L, W, z0, z1, rmax=2.6):
    for i in range(n):
        a, r = R.uniform(0, TAU), rmax * math.sqrt(R.uniform(.08, 1))
        v, f = leaf_mesh(L * R.uniform(.6, 1.3), W, .3, 4)
        o = mesh("flota", v, f, R.choice(mats), loc=(r * math.cos(a), r * math.sin(a), 0),
                 rot=[R.uniform(0, TAU) for _ in range(3)])
        spin(o, R.choice((-2, -1, 1, 2)), R.randrange(3))
        rise(o, z0, z1, R.random())


def sparks(mat, n=160, size=.012, rmax=3.0, h=4.2):
    for _ in range(4):
        o = dots("chispas", [(R.uniform(-rmax, rmax), R.uniform(-rmax, rmax * .8), R.uniform(0, h))
                             for _ in range(n // 4)], size, mat)
        bob(o, .12, R.choice((1, 2)), R.uniform(0, TAU))


def rig(mat, name="muneco", loc=(0, 0, 0), s=1.0, arms=0.0):
    """Personaje de bloques tipo R6, de pie sobre z=0, mirando a -Y (cámara)."""
    root = empty(name, loc)
    root.scale = (s,) * 3
    for x in (-.2, .2):
        box("pierna", (.385, .38, .8), mat, .02, parent=root, loc=(x, 0, .4))
    box("torso", (.8, .4, .8), mat, .02, parent=root, loc=(0, 0, 1.2))
    for sx in (-1, 1):
        box("brazo", (.385, .38, .8), mat, .02, parent=root, loc=(sx * (.6 + .15 * arms), 0, 1.2),
            rot=(0, -sx * arms, 0))
    h = box("cabeza", (.46, .46, .44), mat, .12, parent=root, loc=(0, 0, 1.84))
    return root, h


# ---------- temas ----------
def theme_loto():
    g, w, y = glow("verde", (.0, .8, .25), 3), glow("blanco", (.75, 1, .85), 3), glow("oro", (1, .75, .1), 3)
    magic_circle(g, y)
    petal_g, petal_w = glow("petalo", (.0, .3, .1), 1), glow("petalo2", (.12, .5, .28), 1)
    for k, (n, L, tilt, mt) in enumerate([(16, 1.75, .12, petal_g), (14, 1.35, .5, petal_w), (10, 1.0, .9, petal_g)]):
        ring = empty("capa", (0, 0, .08 + .03 * k))
        for i in range(n):
            v, f = leaf_mesh(L, .5, .22)
            turn = (0, -tilt, TAU * i / n + k * .2)
            mesh("petalo", v, f, mt, parent=ring, rot=turn)
            # borde y nervio brillantes: sin ellos los pétalos se funden en una mancha
            edge = v[0::3] + v[2::3][::-1]
            lines("borde", [(edge, True), (v[1::3], False)], w, .007, parent=ring, rot=turn)
        spin(ring, 0)
    back = empty("mandala", (0, 1.6, 2.2), (math.pi / 2, 0, 0))
    lines("aros", [(circ(1.75), True), (circ(1.63), True)], w, .012, parent=back)
    spin(lines("runas", runes(1.69, 24, .07), w, .006, parent=back), 1)
    for r, n, mt, t in ((1.55, 8, g, 1), (1.15, 8, w, -1), (.65, 14, y, 1)):
        polys = []
        for i in range(n):
            a = TAU * i / n
            v = [(r * u * math.cos(a) - s * q * math.sin(a), r * u * math.sin(a) + s * q * math.cos(a), 0)
                 for s in (1, -1) for u, q in ((zip((.15, .4, .65, .85, 1), (0, r * .2, r * .2, r * .1, 0)))
                                               if s == 1 else zip((.85, .65, .4), (r * .1, r * .2, r * .2)))]
            polys.append((v, True))
        spin(lines("flor", polys, mt, .01, parent=back), t)
    for k in range(2):
        pts = [((1.1 - .3 * u) * math.cos(TAU * 1.5 * u + k * math.pi), (1.1 - .3 * u) * math.sin(TAU * 1.5 * u + k * math.pi),
                .5 + 1.9 * u) for u in (i / 80 for i in range(81))]
        spin(lines("cinta", [(pts, False)], g, .022), 1)
    floaters([petal_g, g], 40, .13, .06, .1, 3.6)
    sparks(w)
    return (.1, 1, .45)


def theme_reloj():
    c, w, y = glow("cian", (0, .75, .7), 2.5), glow("blanco", (.7, 1, 1), 3), glow("oro", (1, .7, .05), 5)
    root = magic_circle(c, w, n=12, k=5)
    disc("suelo_luz", 2.1, glow("suelo", (0, .35, .33), .8, .45), parent=root, loc=(0, 0, -.01))
    back = empty("reloj", (0, 1.5, 2.2), (math.pi / 2, 0, 0))
    disc("esfera", 1.25, glow("esfera", (0, .05, .05), .6), parent=back, loc=(0, 0, -.03))
    lines("aros", [(circ(1.25), True), (circ(1.18), True), (circ(.8), True), (circ(.5), True)], w, .014, parent=back)
    for i, num in enumerate("XII I II III IIII V VI VII VIII IX X XI".split()):
        t = bpy.data.curves.new("num", "FONT")
        t.body, t.size, t.align_x, t.align_y, t.extrude = num, .22, "CENTER", "CENTER", .004
        a = math.pi / 2 - TAU * i / 12
        add("num", t, w, back, (.99 * math.cos(a), .99 * math.sin(a), 0), (0, 0, a - math.pi / 2))
    for L, wd, t, mt in ((1.05, .014, -12, w), (.7, .035, -1, y)):
        h = lines("manecilla", [([(0, -.15, .03), (0, L, .03)], False)], mt, wd, parent=back)
        spin(h, t)
    ball("eje", .06, y, 16, parent=back)
    dim = glow("engranaje", (0, .4, .38), 1.4)
    for x, z, r, n, t in ((-1.75, 3.1, .75, 24, 1), (1.7, 3.0, .7, 22, -1), (.15, 4.35, 1.0, 32, -1),
                          (-1.75, 1.35, .45, 15, -1), (1.8, 1.45, .45, 15, 1)):
        pts = []
        for i in range(n * 4):
            a, q = TAU * i / (n * 4), r * (1.09 if i % 4 in (1, 2) else 1)
            pts.append((q * math.cos(a), q * math.sin(a), 0))
        spokes = [([(r * .2 * math.cos(a), r * .2 * math.sin(a), 0), (r * .85 * math.cos(a), r * .85 * math.sin(a), 0)], False)
                  for a in (TAU * i / 5 for i in range(5))]
        o = lines("engranaje", [(pts, True), (circ(r * .85), True), (circ(r * .2), True)] + spokes, dim, .012,
                  loc=(x, 2.1, z), rot=(math.pi / 2, 0, 0))
        # gira sobre su propio eje: en Euler XYZ, el eje de un disco vertical es Y
        drive(o, "rotation_euler", 1, f"frame*{TAU * t / N:.6f}")
    orbit = empty("orbita")
    for i in range(4):
        a = TAU * i / 4 + .4
        prof = [(.13, .22), (.13, .2), (.02, 0), (.13, -.2), (.13, -.22)]
        v = [(r * math.cos(TAU * j / 12), r * math.sin(TAU * j / 12), z) for r, z in prof for j in range(12)]
        f = [(q * 12 + j, q * 12 + (j + 1) % 12, (q + 1) * 12 + (j + 1) % 12, (q + 1) * 12 + j) for q in range(4) for j in range(12)]
        o = mesh("arena", v, f, w, parent=orbit, loc=(1.3 * math.cos(a), 1.3 * math.sin(a), 1 + .5 * (i % 2)), rot=(.3, .3, 0))
        bob(o, .12, 1, i)
    spin(orbit, 1)
    beams(w)
    sparks(w)
    return (0, .8, .75)


def eclipse(rim, core_r, z, y=2.0):
    root = empty("eclipse", (0, y, z), (math.pi / 2, 0, 0))
    disc("negro", core_r, glow("negro", (0, 0, 0), 0), parent=root, loc=(0, 0, .02))
    disc("borde", core_r * 1.07, rim, parent=root, inner=core_r * .97, loc=(0, 0, .03))
    return root


def theme_torii():
    p, r, y = glow("rosa", (1, .02, .2), 2.2), glow("rojo", (1, .02, .03), 3), glow("oro", (1, .7, .05), 3)
    w = glow("blanco", (1, .75, .8), 4)
    magic_circle(r, glow("rosa2", (1, .3, .45), 2.5), n=7, k=3)
    disc("suelo_luz", 1.7, glow("suelo", (.6, .03, .1), .7, .5), loc=(0, 0, .012))
    e = eclipse(w, .75, 3.7)
    ray = glow("rayos", (1, .1, .2), 1.6, .35)
    v, f = [], []
    for i in range(46):
        a, L, d = TAU * i / 46, .75 * R.uniform(1.35, 2.0), .05
        b = len(v)
        v += [(.73 * math.cos(a - d), .73 * math.sin(a - d), 0), (.73 * math.cos(a + d), .73 * math.sin(a + d), 0),
              (L * math.cos(a), L * math.sin(a), 0)]
        f.append((b, b + 1, b + 2))
    spin(mesh("rayos", v, f, ray, parent=e), 1)
    for x in (-1.25, 1.25):
        box("poste", (.13, .13, 2.6), p, loc=(x, 1.2, 1.3))
    box("travesano", (2.9, .1, .09), p, loc=(0, 1.2, 2.2))
    for z, mt, h in ((2.72, p, .13), (2.62, y, .06)):
        for i in range(12):
            u = (i + .5) / 6 - 1
            box("dintel", (.3, .16, h), mt, loc=(u * 1.7, 1.2, z + .16 * u * u), rot=(0, -.19 * u, 0))
    box("placa", (.12, .06, .4), y, loc=(0, 1.15, 2.4))
    for i in range(9):
        a = TAU * i / 9 + .2
        s = empty("espada", (1.35 * math.cos(a), 1.35 * math.sin(a), 0), (R.uniform(-.12, .12), R.uniform(-.12, .12), a))
        box("hoja", (.045, .012, 1.0), w, parent=s, loc=(0, 0, .5))
        box("guarda", (.14, .07, .03), y, parent=s, loc=(0, 0, 1.0))
        box("mango", (.035, .03, .24), solid("mango", (.2, 0, .01)), parent=s, loc=(0, 0, 1.13))
    floaters([glow("sakura", (1, .35, .45), 1.4), glow("sakura2", (1, .65, .7), 1.4)], 110, .085, .06, 4.2, .02)
    sparks(w, 100)
    return (1, .15, .25)


def theme_galaxia():
    o_, b, w = glow("oro", (1, .5, .1), 3), glow("azul", (.08, .16, 1), 4), glow("crema", (1, .8, .5), 5)
    magic_circle(o_, b, n=9, k=4)
    disc("suelo_luz", 1.7, glow("suelo", (.03, .05, .5), .7, .55), loc=(0, 0, .012))
    gal = empty("galaxia", (0, 0, 1.15), (.35, .15, 0))
    piv = empty("giro", parent=gal)
    for k, (mt, n) in enumerate(((glow("g1", (.15, .25, 1), 2.2), 2600), (glow("g2", (1, .55, .2), 2.0), 2200))):
        pts = []
        for _ in range(n):
            u = R.random() ** .8
            a = u * 4.2 + math.pi * R.randrange(2) + k * .35 + R.gauss(0, .16)
            r = .75 + 1.6 * u + R.gauss(0, .07)
            pts.append((r * math.cos(a), r * math.sin(a), R.gauss(0, .07)))
        dots("brazo", pts, .012, mt, parent=piv)
    spin(piv, 1)
    lines("anillo", [(circ(.95), True)], w, .03, loc=(0, 0, 1.3), rot=(1.15, .1, 0))
    lines("halo", [(circ(.55), True), (circ(.5), True)], o_, .014, loc=(0, .5, 1.95), rot=(math.pi / 2, 0, 0))
    orb = empty("planetas", (0, 0, 1.5), (.15, 0, 0))
    pp = empty("pp", parent=orb)
    for i, (r, col, s) in enumerate(((2.0, (1, .55, .2), .16), (2.3, (.2, .4, 1), .13), (1.7, (.8, .8, 1), .07))):
        a = TAU * i / 3
        ball("planeta", s, glow("pl", col, .9), 24, parent=pp, loc=(r * math.cos(a), r * math.sin(a), 0))
        if i == 0:
            lines("saturno", [(circ(s * 1.7), True)], w, .008, parent=pp, loc=(r * math.cos(a), r * math.sin(a), 0), rot=(.4, .3, 0))
    spin(pp, -1)
    for cx, cz in ((-1.5, 3.9), (.5, 4.5), (1.6, 3.6)):
        pts = [(cx + (i - 2) * .32, 2.4, cz + R.uniform(-.22, .22)) for i in range(5)]
        lines("constelacion", [(pts, False)], o_, .007)
        dots("estrellas", pts, .035, w)
    beams(w)
    sparks(w, 420, .011, 3.4, 5)
    return (.35, .4, 1)


def theme_angel():
    y, w = glow("oro", (1, .6, .06), 3), glow("blanco", (1, .9, .65), 2.2)
    magic_circle(y, w, n=12, k=5)
    disc("suelo_luz", 1.0, glow("suelo", (1, .5, .05), 1.2, .5), loc=(0, 0, .012))
    for sx in (-1, 1):
        wing = empty("ala", (sx * .2, .32, 1.35))
        # aletea dos veces por bucle, simétrica
        drive(wing, "rotation_euler", 2, f"{sx}*(.12+.1*sin(frame*{2 * TAU / N:.6f}))")
        for row, (n, L, mt) in enumerate(((15, 1.25, w), (13, .8, y), (11, .45, w))):
            for i in range(n):
                u = i / (n - 1)
                bx, bz = 1.55 * u, .75 * math.sin(u * 2.0)          # hueso del ala
                ang = 1.45 - 1.15 * u                                  # plumas: abajo -> afuera
                v, f = leaf_mesh(L * (.75 + .45 * math.sin(math.pi * min(1, u * .8 + .1))), .15, -.06)
                v = [(sx * (bx + x * math.cos(ang) + q * math.sin(ang)), -.03 * row + z * .5,
                      bz - x * math.sin(ang) + q * math.cos(ang)) for x, q, z in v]
                mesh("pluma", v, f, mt, parent=wing)
    lines("halo", [(circ(.27), True)], w, .03, loc=(0, 0, 2.35), rot=(.15, 0, 0))
    for i, (r, t) in enumerate(((1.0, 1), (1.08, -1), (1.16, 1))):
        g = empty("gimbal", (0, 0, 1.15), (.5 + i * .9, .3 * i, 0))
        ring = lines("aro", [(circ(r), True), (circ(r * .95), True)] + runes(r * .975, 20, .03), y, .008, parent=g,
                     rot=(1.2, 0, 0))
        spin(ring, t)
        spin(g, t)
    for k in range(12):   # capas finas superpuestas = degradado sin bordes duros
        r, a = .72 * (1 - k / 12.5), .022 + .004 * k
        v = [(r * math.cos(TAU * j / 48), r * math.sin(TAU * j / 48), z) for z in (2.45 + .05 * k, 9) for j in range(48)]
        mesh("pilar", v, [(j, (j + 1) % 48, 48 + (j + 1) % 48, 48 + j) for j in range(48)],
             glow("luz", (1, .8, .45), 1.6, a), loc=(0, .6, 0))
    floaters([w, glow("pluma", (1, .75, .35), 1)], 26, .26, .08, 4.4, .05)
    beams(w)
    sparks(w, 200)
    return (1, .7, .25)


def theme_sombra():
    m, w = glow("magenta", (.5, .0, 1), 3), glow("blanco", (.95, .8, 1), 6)
    magic_circle(m, w, n=9, k=4)
    disc("suelo_luz", 1.35, glow("suelo", (.35, 0, .8), .9, .6), loc=(0, 0, .012))
    e = eclipse(w, .6, 3.6)
    halo_m = glow("aura", (.5, 0, 1), 1.4, .07)
    for k in range(14):
        disc("aura", .62 + .04 * k, halo_m, parent=e, loc=(0, 0, -.02 - .004 * k))
    dark = solid("sombra", (.012, .0, .03), .7)
    for i, (x, y, s) in enumerate(((-1.25, .9, 1.15), (1.25, .9, 1.15), (-.55, 1.5, 1.35), (.6, 1.5, 1.3), (-1.9, 1.7, 1.2), (1.9, 1.7, 1.2))):
        root, _ = rig(dark, "clon", (x, y, -.15), s)
        for sx in (-1, 1):
            box("ojo", (.07, .02, .05), w, parent=root, loc=(sx * .1, -.235, 1.86))
        edge = [([(a, -.2, .8), (a, -.2, 1.6)], False) for a in (-.8, .8)] + [([(-.8, -.2, 1.6), (.8, -.2, 1.6)], False)]
        lines("filo", edge, m, .009, parent=root)
        bob(root, .05, 1, i)
    for i in range(10):
        a = TAU * i / 10 + .2
        v, f = leaf_mesh(R.uniform(.5, .95), .13, .35)
        o = mesh("garra", v, f, solid("garra", (.05, 0, .1), .2) if i % 2 else m,
                 loc=(.75 * math.cos(a), .75 * math.sin(a), .02), rot=(0, -.95, a))
    # rayos: cada uno solo existe unos fotogramas
    for i in range(12):
        x0 = R.uniform(-1.3, 1.3)
        p, pts, br = [R.uniform(-.2, .2), 1.4, 3.1], [], []
        for s in range(15):
            u = s / 14
            q = (p[0] + (x0 - p[0]) * u + (R.uniform(-.13, .13) if 0 < s < 14 else 0), 1.4 - 2 * u, 3.1 * (1 - u) + .02)
            pts.append(q)
            if s in (5, 9):
                b = [q]
                for _ in range(4):
                    b.append((b[-1][0] + R.uniform(-.2, .2), b[-1][1], b[-1][2] - R.uniform(.08, .2)))
                br.append((b, False))
        o = lines("rayo", [(pts, False)] + br, w, .011)
        f0 = int(N * (i + R.uniform(.1, .5)) / 12)
        # visible 2 fotogramas, apagado 1, visible 2: parpadeo de rayo real
        expr = f"0 if frame in ({f0},{f0 + 1},{f0 + 3},{f0 + 4}) else 1"
        for path in ("hide_render", "hide_viewport"):
            drive(o, path, None, expr)
    for i in range(46):
        a, r = R.uniform(0, TAU), R.uniform(.9, 2.6)
        s = R.uniform(.03, .08)
        o = lines("esquirla", [([(0, s, 0), (s, -s, 0), (-s, -s * .5, s)], True)], m, .006,
                  loc=(r * math.cos(a), r * math.sin(a), 0), rot=[R.uniform(0, TAU) for _ in range(3)])
        spin(o, R.choice((-1, 1)), R.randrange(3))
        rise(o, .1, 3.2, R.random())
    sparks(w, 160)
    return (.6, .1, 1)


THEMES = {k[6:]: v for k, v in list(globals().items()) if k.startswith("theme_")}


# ---------- escena ----------
def setup(theme, engine, samples, size, fps, character):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    tint = THEMES[theme]()
    if character:
        rig(solid("gris", (.62, .62, .64), .45))
    plane = box("suelo", (60, 60, .02), solid("suelo_brillo", (.012, .012, .014), .18), loc=(0, 0, -.012))
    plane.visible_shadow = False
    world = bpy.data.worlds.new("mundo")
    sc.world = world
    world.use_nodes = True
    bg = next((n for n in world.node_tree.nodes if n.type == "BACKGROUND"), None)
    if bg:
        bg.inputs[0].default_value = (*(c * .012 for c in tint), 1)
    for loc, en, col, sz in (((-2.5, -4, 4), 140, (1, 1, 1), 2.5), ((2.5, 1.5, 3), 220, tint, 1.5)):
        L = bpy.data.lights.new("luz", "AREA")
        L.energy, L.color, L.size = en, col, sz
        o = add("luz", L, loc=loc)
        c = o.constraints.new("TRACK_TO")
        c.target = bpy.data.objects.get("muneco") or bpy.data.objects.get("circulo")
        c.track_axis, c.up_axis = "TRACK_NEGATIVE_Z", "UP_Y"
    # cámara: vaivén suave en bucle
    tgt = empty("mira", (0, 0, 1.75))
    cam = add("cam", bpy.data.cameras.new("cam"), loc=(0, -9.2, 2.35))
    cam.data.lens = 50 if size[1] > size[0] else 42
    drive(cam, "location", 0, f"1.1*sin(frame*{TAU / N:.6f})")
    c = cam.constraints.new("TRACK_TO")
    c.target, c.track_axis, c.up_axis = tgt, "TRACK_NEGATIVE_Z", "UP_Y"
    sc.camera = cam
    # render
    if engine == "cycles":
        sc.render.engine = "CYCLES"
        sc.cycles.samples, sc.cycles.use_denoising = samples, True
        sc.cycles.max_bounces, sc.cycles.transparent_max_bounces = 4, 48
    else:
        for e in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
            try:
                sc.render.engine = e
                break
            except TypeError:
                pass
        if hasattr(sc.eevee, "use_raytracing"):
            sc.eevee.use_raytracing = True   # reflejos del suelo
        sc.eevee.taa_render_samples = samples
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.render.fps, sc.frame_start, sc.frame_end = fps, 0, N - 1
    sc.view_settings.view_transform = "Standard"  # AgX/Filmic apagan los neones
    bloom(sc)
    return sc


def bloom(sc):
    """Resplandor en el compositor; vale para Blender 4.2+ y 5.x (la API cambió)."""
    if hasattr(sc, "compositing_node_group"):          # 5.x
        nt = bpy.data.node_groups.new("bloom", "CompositorNodeTree")
        sc.compositing_node_group = nt
        nt.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
        out = nt.nodes.new("NodeGroupOutput")
    else:
        sc.use_nodes = True
        nt = sc.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("CompositorNodeComposite")
    rl, gl = nt.nodes.new("CompositorNodeRLayers"), nt.nodes.new("CompositorNodeGlare")

    def put(names, val):
        for n in names:
            if n in gl.inputs:
                try:
                    gl.inputs[n].default_value = val
                    return
                except TypeError:
                    pass
            elif hasattr(gl, n):
                try:
                    setattr(gl, n, val)
                    return
                except TypeError:
                    pass
    for v in ("Bloom", "BLOOM"):
        put(["Type"] if "Type" in gl.inputs else ["glare_type"], v)
    put(["Threshold", "threshold"], .8)
    put(["Strength"], .4)
    put(["Size"], .55)
    nt.links.new(rl.outputs["Image"], gl.inputs["Image"])
    nt.links.new(gl.outputs["Image"], out.inputs[0])


def main():
    global N
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser(prog="blender_aura.py")
    ap.add_argument("--theme", choices=sorted(THEMES), required=True)
    ap.add_argument("--out", default="aura.mp4")
    ap.add_argument("--seconds", type=float, default=5)
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--size", default="1080x1920")
    ap.add_argument("--engine", choices=("eevee", "cycles"), default="eevee",
                    help="eevee necesita GPU; cycles va en cualquier sitio, más lento")
    ap.add_argument("--samples", type=int, default=32)
    ap.add_argument("--still", type=int, help="renderiza solo este fotograma a PNG")
    ap.add_argument("--blend", help="guarda también el .blend")
    ap.add_argument("--no-character", action="store_true")
    ap.add_argument("--no-render", action="store_true")
    a = ap.parse_args(argv)
    N = max(2, round(a.seconds * a.fps))
    sc = setup(a.theme, a.engine, a.samples, tuple(map(int, a.size.split("x"))), a.fps, not a.no_character)
    if a.blend:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(a.blend))
    if a.no_render:
        return
    sc.render.image_settings.file_format = "PNG"
    out = os.path.abspath(a.out)
    if a.still is not None:
        sc.frame_set(a.still)
        sc.render.filepath = out
        bpy.ops.render.render(write_still=True)
        return
    ff = shutil.which("ffmpeg")
    if not ff:
        sys.exit("Falta ffmpeg en el PATH")
    tmp = tempfile.mkdtemp(prefix="aura_")
    sc.render.filepath = os.path.join(tmp, "f_")
    bpy.ops.render.render(animation=True)
    subprocess.run([ff, "-y", "-v", "error", "-framerate", str(a.fps), "-start_number", "0",
                    "-i", os.path.join(tmp, "f_%04d.png"), "-c:v", "libx264", "-crf", "16",
                    "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], check=True)
    shutil.rmtree(tmp)
    print("OK", out)


if __name__ == "__main__":
    main()
