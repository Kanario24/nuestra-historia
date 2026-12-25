"""Modelos de ejemplo hechos con modelkit. Úsalos como plantilla.

  blender -b -P ejemplos.py -- --model cofre --out salida            # 4 vistas + alambre + FBX/GLB
  blender -b -P ejemplos.py -- --model aldea --etapa final --out salida
Props: cofre, espada, criatura. Entorno: aldea (etapas: bloqueo, modelo, color, final).
"""
import argparse, math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import modelkit as k
from mathutils import Vector, noise

TAU = math.tau


# ---------------------------------------------------------------- props
def cofre():
    wood = k.pbr("M_Madera", (.17, .075, .03), .62, color2=(.30, .15, .06), scale=5, bump=.5, stretch=(1, 9, 9))
    iron = k.pbr("M_Hierro", (.11, .11, .12), .42, .95, color2=(.2, .13, .09), scale=9, bump=.25)
    gold = k.pbr("M_Oro", (.85, .52, .13), .3, 1, color2=(.55, .3, .07), scale=14)
    W, D, H, P = 1.0, .62, .42, []
    # cuerpo: tablones separados, no una caja lisa
    for i in range(4):
        z = .03 + H / 4 * (i + .5)
        for y in (-1, 1):
            P.append(k.box("tabla", (W - .03, .035, H / 4 - .006), wood, .006, loc=(0, y * (D / 2 - .02), z)))
        for x in (-1, 1):
            P.append(k.box("tabla", (.035, D - .08, H / 4 - .006), wood, .006, loc=(x * (W / 2 - .035), 0, z)))
    P.append(k.box("fondo", (W - .08, D - .08, .03), wood, loc=(0, 0, .045)))
    # tapa: tablones en arco
    n, zt = 9, .03 + H + .012
    for i in range(n):
        a = math.pi * (i + .5) / n
        y, z = math.cos(a) * (D / 2 - .02), math.sin(a) * .24
        t = math.atan2(math.cos(a) * .24, -math.sin(a) * (D / 2 - .02))
        L = math.hypot(math.sin(a) * D / 2, math.cos(a) * .24) * math.pi / n
        P.append(k.box("tapa", (W - .03, L + .006, .034), wood, .006, loc=(0, y, zt + z), rot=(t + math.pi, 0, 0)))
    arc = [(math.cos(math.pi * i / 20) * (D / 2 - .035), math.sin(math.pi * i / 20) * .225) for i in range(21)]
    for x in (-1, 1):
        P.append(k.prism("tope", arc, .03, wood, loc=(x * (W / 2 - .04), 0, zt), rot=(0, 0, math.pi / 2)))
    # herrajes
    for x in (-.36, 0, .36):
        o, i_ = [], []
        for j in range(25):
            a = math.pi * j / 24
            o.append((math.cos(a) * (D / 2 + .012), math.sin(a) * .272))
            i_.append((math.cos(a) * (D / 2 - .012), math.sin(a) * .248))
        P.append(k.bevel_mod(k.prism("banda", o + i_[::-1], .07, iron, loc=(x, 0, zt), rot=(0, 0, math.pi / 2)), .004))
        for y in (-1, 1):
            P.append(k.box("fleje", (.07, .016, H), iron, .004, loc=(x, y * (D / 2 + .004), .03 + H / 2)))
            for z in (.1, .24, .38):
                P.append(k.ico("remache", .013, gold, 2, loc=(x, y * (D / 2 + .013), z)))
        for j in range(1, 8):
            a = math.pi * j / 8
            P.append(k.ico("remache", .013, gold, 2, loc=(x, math.cos(a) * (D / 2 + .013), zt + math.sin(a) * .273)))
    for z in (.045, .03 + H - .02):
        for y in (-1, 1):
            P.append(k.box("marco", (W + .02, .022, .045), iron, .005, loc=(0, y * (D / 2 + .008), z)))
        for x in (-1, 1):
            P.append(k.box("marco", (.022, D + .02, .045), iron, .005, loc=(x * (W / 2 + .001), 0, z)))
    for x in (-1, 1):
        for y in (-1, 1):
            P.append(k.box("pata", (.09, .09, .05), iron, .01, base=True, loc=(x * (W / 2 - .04), y * (D / 2 - .035), 0)))
            P.append(k.box("esquina", (.045, .045, H), iron, .006, loc=(x * (W / 2 - .008), y * (D / 2 - .004), .03 + H / 2)))
        P.append(k.tube("asa", [(x * (W / 2 + .02 + .07 * math.sin(math.pi * i / 12)), -.11 + .22 * i / 12, .29 - .06 * math.sin(math.pi * i / 12))
                                for i in range(13)], .012, iron))
    # cerradura con ojo recortado de verdad
    lock = k.box("cerradura", (.17, .035, .19), gold, loc=(0, -D / 2 - .025, .42))
    k.cut(lock, k.cyl("c", .02, .1, gold, 20, loc=(0, -D / 2 + .02, .43), rot=(math.pi / 2, 0, 0)))
    k.cut(lock, k.box("c", (.016, .1, .06), gold, loc=(0, -D / 2 - .025, .395)))
    P.append(k.bevel_mod(lock, .006))
    P.append(k.box("negro", (.06, .004, .1), k.pbr("M_Hueco", (.004, .004, .004), 1), loc=(0, -D / 2 - .0105, .41)))
    return k.join("Cofre", P)


def espada():
    steel = k.pbr("M_Acero", (.62, .65, .7), .22, 1, color2=(.45, .47, .52), scale=18)
    rune = k.pbr("M_Runa", (.1, .55, 1), .3, emit=9)
    gold = k.pbr("M_Oro", (.85, .5, .12), .28, 1, color2=(.5, .27, .06), scale=14)
    grip = k.pbr("M_Cuero", (.07, .02, .015), .7, color2=(.14, .045, .03), scale=30, bump=.4)
    P = []
    # hoja: sección romboidal con vaceo; el ancho manda, la punta converge en un vértice
    rings, prof = [], [(0, .046), (.05, .04), (.45, .037), (.75, .033), (.88, .024)]
    for z, w in prof:
        t = .0105 * (.55 + .45 * w / .046)
        rings.append([(-w, 0, z), (-w * .42, -t, z), (-w * .14, -t * .5, z), (w * .14, -t * .5, z), (w * .42, -t, z),
                      (w, 0, z), (w * .42, t, z), (w * .14, t * .5, z), (-w * .14, t * .5, z), (-w * .42, t, z)])
    v = [p for r in rings for p in r] + [(0, 0, .97)]
    f = [(i * 10 + j, i * 10 + (j + 1) % 10, (i + 1) * 10 + (j + 1) % 10, (i + 1) * 10 + j) for i in range(4) for j in range(10)]
    f += [(40 + j, 40 + (j + 1) % 10, 50) for j in range(10)] + [tuple(range(9, -1, -1))]
    P.append(k.mesh("hoja", v, f, steel, loc=(0, 0, .3)))
    R = random.Random(4)
    for i in range(7):      # runas incrustadas en el vaceo
        z = .40 + i * .062
        for y in (-1, 1):
            for _ in range(3):
                P.append(k.box("runa", (.0022, .002, R.uniform(.012, .026)), rune, loc=(R.uniform(-.0035, .0035), y * .0053, z + R.uniform(-.012, .012)),
                               rot=(0, R.choice((-.6, 0, .6)), 0)))
    for s in (-1, 1):       # guarda: brazos curvos que se afinan
        P.append(k.tube("guarda", [(s * (.015 + .135 * u), 0, .288 + .045 * u * u) for u in (i / 14 for i in range(15))],
                        lambda u: .0145 * (1 - .55 * u), gold, 12))
        P.append(k.ico("bola", .0125, gold, 3, loc=(s * .152, 0, .335)))
    P.append(k.box("bloque", (.07, .036, .046), gold, .009, 3, loc=(0, 0, .285)))
    P.append(k.lathe("gema", [(0, -.013), (.011, -.004), (.013, .002), (0, .012)], rune, 8, loc=(0, -.019, .285), rot=(math.pi / 2, 0, 0)))
    P.append(k.lathe("mango", [(.0135, .075), (.0165, .12), (.0155, .19), (.0135, .265)], grip, 20))
    P.append(k.tube("alambre", [(.0168 * math.cos(TAU * 9 * u), .0168 * math.sin(TAU * 9 * u), .08 + .18 * u) for u in (i / 180 for i in range(181))],
                    .0014, gold, 6))
    P.append(k.lathe("pomo", [(0, .0), (.012, .004), (.027, .022), (.03, .037), (.024, .054), (.015, .064), (.018, .071), (.0135, .08)], gold, 28))
    return k.join("Espada", P)


def criatura():
    """Guardián vóxel: se diseña con formas (elipsoides, conos), no cubo a cubo."""
    M = [k.pbr("M_V_Oscuro", (.03, .035, .12), .5), k.pbr("M_V_Azul", (.05, .13, .55), .45), k.pbr("M_V_Oro", (.9, .5, .08), .3, .9),
         k.pbr("M_V_Luz", (.15, .75, 1), .3, emit=5), k.pbr("M_V_Hueso", (.8, .76, .65), .6)]
    R, C = random.Random(3), {}

    def ell(cx, cy, cz, rx, ry, rz, m):
        for x in range(int(cx - rx) - 1, int(cx + rx) + 2):
            for y in range(int(cy - ry) - 1, int(cy + ry) + 2):
                for z in range(int(cz - rz) - 1, int(cz + rz) + 2):
                    if ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2 <= 1 and z >= 0:
                        C[x, y, z] = m(x, y, z) if callable(m) else m

    skin = lambda x, y, z: 2 if noise.noise(Vector((abs(x) * .35, y * .35, z * .35))) > .33 else 1 if R.random() < .55 else 0
    for sx in (-1, 1):                                             # patas
        for y in (-9, 9):
            ell(sx * 7, y, 7, 3.3, 3.6, 8, skin)
            ell(sx * 7, y - 1, 1, 4, 4.6, 2.6, 0)
            for t in (-2, 0, 2):
                for d in range(3):
                    C[sx * 7 + t, y - 6 - d, 0] = 4
    ell(0, 1, 15, 9.5, 15, 8, skin)                                # cuerpo
    ell(0, -13, 20, 6.5, 6.5, 6, skin)                             # cabeza
    ell(0, -19, 18, 4, 4, 3, 1)
    for x in range(-3, 4):
        if x % 2:
            C[x, -23, 15] = C[x, -22, 15] = 4
    for sx in (-1, 1):
        for q in ((3, -19, 22), (4, -18, 22), (3, -19, 23)):       # ojos
            C[sx * q[0], q[1], q[2]] = 3
        for i in range(17):                                        # cuernos en arco
            a = i / 16 * 2.2
            cx, cy, cz, r = 5 + 8 * math.sin(a), -12 - 3.5 * math.sin(a * .9), 24 + 9 * (1 - math.cos(a)), 2.1 * (1 - i / 19)
            ell(sx * cx, cy, cz, max(r, 1.05), max(r, 1.05), max(r, 1.05), 2)
    for i in range(6):                                             # púas del lomo
        y, h = -6 + i * 4, 7 - abs(i - 2) * 1.2
        top = max(z for (x, yy, z) in C if x == 0 and yy == y)
        for z in range(int(h)):
            w = int((1 - z / h) * 1.9)
            for x in range(-w, w + 1):
                C[x, y, top + z] = C[x, y + 1, top + z] = 3 if z > h * .45 else 2
    for i in range(22):                                            # cola
        u = i / 21
        r = 3.2 * (1 - u) + .7
        ell(3.5 * math.sin(u * 3), 15 + 15 * u, 15 + 9 * u * u, r, r, r, skin)
    ell(3.5 * math.sin(3), 31, 25, 2.4, 2.4, 2.4, 3)
    o = k.voxels("Criatura", C, .05, M)
    return o


# ---------------------------------------------------------------- entorno por etapas
def aldea(stage):
    """Pueblo de montaña al anochecer. Mismo guion que un entorno real: bloqueo → modelo → color → final."""
    S = ("bloqueo", "modelo", "color", "final").index(stage)
    R = random.Random(11)
    k.FOG.update(on=S == 3, color=(.115, .16, .195), start=20, end=190, max=.9)
    gray = k.pbr("M_Gris", (.42, .42, .43), .85)
    C = (lambda *a, **q: gray) if S < 2 else k.pbr
    stone = C("M_Piedra", (.10, .10, .105), .62, color2=(.22, .215, .21), scale=1.6, bump=.6)
    path_m = C("M_Losa", (.12, .115, .11), .24 if S == 3 else .6, color2=(.24, .23, .22), scale=3, bump=.6)
    joint = C("M_Tierra", (.05, .042, .035), .9)
    grass = C("M_Hierba", (.035, .085, .018), .9, color2=(.09, .15, .035), scale=.7, bump=.8)
    rock = C("M_Risco", (.10, .105, .11), .85, color2=(.045, .085, .03), scale=.12, bump=1)
    wood = C("M_Madera", (.055, .028, .015), .75, color2=(.13, .068, .035), scale=4, bump=.5, stretch=(1, 1, 8))
    plaster = C("M_Cal", (.62, .58, .50), .85, color2=(.48, .44, .38), scale=1.4, bump=.2)
    roof = C("M_Tejado", (.045, .042, .045), .55, color2=(.11, .10, .10), scale=5, bump=.5)
    leaf = C("M_Pino", (.012, .042, .018), .85, color2=(.03, .08, .03), scale=3, bump=.6)
    glass = k.pbr("M_Ventana", (1, .55, .16), .3, emit=7) if S == 3 else C("M_Cristal", (.03, .035, .04), .15)
    lamp = k.pbr("M_Farol", (1, .5, .12), .3, emit=26) if S == 3 else C("M_FarolOff", (.7, .6, .4), .4)

    river = lambda y: 3.6 + 1.6 * math.sin(y * .07 + .4) - .045 * y
    path = lambda y: river(y) - 5.0 - .4 * math.sin(y * .11)
    def height(x, y):
        d = abs(x - river(y))
        bank = 1.0 * min(1, max(0, (d - 2.0) / 1.0)) - .8
        side = max(0, abs(x - river(y)) - 15) ** 1.25 * .34 + max(0, y - 58) ** 1.18 * .5
        rough = noise.fractal(Vector((x * .045, y * .045, 0)), 1, 2, 5)
        return bank + side * (1 + .35 * rough) + (noise.noise(Vector((x * .4, y * .4, 3))) * .12 if d > 3.2 else 0)

    # terreno: más denso cerca de cámara
    nx, ny = (40, 40) if S == 0 else (220, 260)
    xs = [math.copysign(abs(u) ** 1.7 * 110, u) for u in (2 * i / nx - 1 for i in range(nx + 1))]
    ys = [-22 + (j / ny) ** 1.6 * 200 for j in range(ny + 1)]
    v = [(x, y, height(x, y)) for y in ys for x in xs]
    f = [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i) for j in range(ny) for i in range(nx)]
    t = k.mesh("Terreno", v, f, [grass, rock])
    t.data.polygons.foreach_set("use_smooth", [S > 0] * len(f))
    t.data.polygons.foreach_set("material_index", [int(p.normal.z < .80) for p in t.data.polygons])
    # río: rápidos con espuma en la textura
    water = C("M_Agua", (.05, .13, .13), .12, color2=(.42, .52, .5), scale=1.5, bump=1, stretch=(2.2, .55, 1), detail=12)
    rv, n = [], 160
    for j in range(n + 1):
        y = -22 + 95 * j / n
        rv += [(river(y) + s * 3.0, y, -.12 + .06 * noise.noise(Vector((s * 2, y * .7, 0)))) for s in (-1, -.5, 0, .5, 1)]
    w = k.mesh("Rio", rv, [(j * 5 + i, j * 5 + i + 1, j * 5 + i + 6, j * 5 + i + 5) for j in range(n) for i in range(4)], water)
    k.smooth(w)
    # camino con losas
    pv = [(path(y) + s * 1.25, y, .235) for y in (-22 + 80 * j / 80 for j in range(81)) for s in (-1, 1)]
    k.mesh("Camino", pv, [(j * 2, j * 2 + 1, j * 2 + 3, j * 2 + 2) for j in range(80)], joint if S else gray)
    if S:
        y = -20
        while y < 34:
            x = -1.15
            while x < 1.0:
                s = R.uniform(.34, .56)
                k.ico("losa", s * .56, path_m, 2, .3, R.random() * 50, (1, .82, .16), loc=(path(y) + x + s / 2, y + R.uniform(-.08, .08), .235),
                      rot=(0, 0, R.uniform(-.4, .4)))
                x += s * .96
            y += .47
    # piedras de la orilla
    rocks = [k.ico("roca", 1, stone, 1 if S == 0 else 3, .55, i, (1, .85, .65), loc=(0, 0, -50)) for i in range(5)]
    for i in range(40 if S == 0 else 330):
        y, s = -18 + 80 * R.random() ** 1.3, R.choice((-1, 1))
        q = R.uniform(.12, .42) * (1.5 if R.random() < .12 else 1)
        k.instance(R.choice(rocks), (river(y) + s * R.uniform(2.1, 3.1), y, R.uniform(-.15, .12)), [R.uniform(0, 6) for _ in range(3)], (q,) * 3)

    def casa(x, y, rot, w, d, h, stone_base=True):
        g = k.link("Casa", None, loc=(x, y, height(x, y) - .3), rot=(0, 0, rot))
        rh = w * .42
        if S == 0:
            k.prism("bloque", [(-w / 2, 0), (w / 2, 0), (w / 2, h), (0, h + rh), (-w / 2, h)], d, gray, parent=g)
            return
        low = h * .45
        k.box("bajo", (w, d, low), plaster if stone_base else wood, .03, base=True, parent=g)
        k.prism("alto", [(-w / 2 - .05, low), (w / 2 + .05, low), (w / 2 + .05, h), (0, h + rh), (-w / 2 - .05, h)], d + .1, wood, parent=g)
        for s in (-1, 1):        # tejado con vuelo y grosor
            L, a = math.hypot(w / 2 + .6, rh * (w / 2 + .6) / (w / 2)), math.atan2(rh, w / 2)
            for r_ in range(5):  # hiladas solapadas
                u = (r_ + .5) / 5
                k.box("tejado", (L / 5 + .1, d + 1.1, .07), roof, .01, parent=g,
                      loc=(s * u * (w / 2 + .6), 0, h + rh - u * rh * (w / 2 + .6) / (w / 2) + .1), rot=(0, s * (a + .06), 0))
        k.box("chimenea", (.45, .45, 1.2), stone, .03, base=True, parent=g, loc=(w * .22, d * .2, h + rh * .45))
        for fl, z in ((0, low * .5), (1, low + (h - low) * .5)):
            for i in range(max(2, int(w / 1.7))):
                n_ = max(2, int(w / 1.7))
                wx = (i + .5) / n_ * w - w / 2
                for s in (-1, 1):
                    lit = glass if R.random() < .6 else C("M_Apagada", (.02, .025, .03), .15)
                    k.box("ventana", (.5, .06, .62), lit, parent=g, loc=(wx, s * (d / 2 + .06), z))
                    k.box("marco", (.62, .05, .08), plaster if fl else wood, parent=g, loc=(wx, s * (d / 2 + .09), z + .35))
                    k.box("marco", (.62, .10, .08), plaster if fl else wood, parent=g, loc=(wx, s * (d / 2 + .09), z - .35))
                    k.box("cruz", (.04, .05, .62), wood, parent=g, loc=(wx, s * (d / 2 + .08), z))
        for s in (-1, 1):        # balcón
            k.box("balcon", (w * .92, .7, .08), wood, .01, parent=g, loc=(0, s * (d / 2 + .35), low + .02))
            k.box("baranda", (w * .92, .06, .07), wood, .01, parent=g, loc=(0, s * (d / 2 + .68), low + .75))
            for i in range(int(w * 4)):
                k.box("barrote", (.05, .04, .72), wood, parent=g, loc=(-w * .46 + w * .92 * i / (int(w * 4) - 1), s * (d / 2 + .68), low + .39))

    for i, (dx, y, rot, w, d, h) in enumerate(((-13, 13, .5, 5, 6, 4.2), (-14, 32, .25, 5.5, 6, 4.4), (-8.5, 47, .1, 5, 5, 4.4), (10, 17, -.35, 5.4, 6, 4.6), (9, 27, -.2, 6, 6.5, 5),
                                              (8.5, 38, -.1, 5.2, 6, 4.6), (15.5, 33, -.3, 5.6, 6, 4.6), (4, 56, 0, 6, 6, 4.6), (12, 50, -.1, 5.4, 6, 4.5),
                                              (-19, 43, .3, 5, 6, 4.4), (22, 45, -.3, 5, 6, 4.4), (20, 60, -.2, 5, 5, 4), (-3, 60, .1, 5, 6, 4.4))):
        casa(river(y) + dx, y, rot, w, d, h, i % 3 != 1)

    # iglesia: el punto focal
    x, y = river(25) - 8.6, 25
    g = k.link("Iglesia", None, loc=(x, y, height(x, y) - .3), rot=(0, 0, .15))
    wall = C("M_CalClara", (.72, .70, .65), .85, color2=(.55, .53, .49), scale=1, bump=.2)
    k.box("torre", (2.6, 2.6, 8.6), wall, .04 if S else 0, base=True, parent=g)
    k.prism("nave", [(-2.3, 0), (2.3, 0), (2.3, 4), (0, 6.4), (-2.3, 4)], 8, wall, parent=g, loc=(0, 5, 0))
    k.cyl("aguja", 1.95, 6.6, roof, 8, .03, parent=g, loc=(0, 0, 9.0), rot=(0, 0, TAU / 16))
    if S:
        for z in (6.1, 8.6):
            k.box("cornisa", (2.95, 2.95, .2), stone, .03, parent=g, loc=(0, 0, z))
        k.cyl("alero", 2.0, .4, roof, 8, 1.95, parent=g, loc=(0, 0, 8.65), rot=(0, 0, TAU / 16))
        for a in range(4):
            q = k.link("cara", None, parent=g, rot=(0, 0, a * math.pi / 2))
            for s in (-.42, .42):
                k.box("vano", (.5, .06, 1.25), C("M_Vano", (.015, .015, .02), .8), parent=q, loc=(s, -1.31, 7.3))
            k.cyl("reloj", .52, .06, stone, 28, parent=q, loc=(0, -1.29, 5.2), rot=(math.pi / 2, 0, 0))
            k.cyl("esfera", .43, .06, wall, 28, parent=q, loc=(0, -1.32, 5.2), rot=(math.pi / 2, 0, 0))
            for L, r_ in ((.34, .5), (.24, 2.2)):
                k.box("aguja_r", (.05, .03, L), roof, parent=q, loc=(math.sin(r_) * L / 2, -1.40, 5.2 + math.cos(r_) * L / 2), rot=(0, r_, 0))
        k.box("puerta", (1.1, .08, 2), wood, .02, parent=g, loc=(0, -1.31, 1.3))
        for s in (-1, 1):
            for j in range(3):
                k.box("vidriera", (.06, .55, 1.6), glass, parent=g, loc=(s * 2.32, 3 + j * 2.2, 2.3))
        for b in ((.07, .07, .9), (.45, .07, .07)):
            k.box("cruz", b, stone, parent=g, loc=(0, 0, 15.9))

    # pinos: 3 variantes modeladas y cientos de instancias
    pines = []
    for i in range(3):
        if S == 0:
            pines.append(k.cyl("pino", .9, 4, gray, 7, .02, loc=(0, 0, -60)))
            continue
        P = [k.cyl("tronco", .13, 1, wood, 7, loc=(0, 0, 0))]
        for l in range(11):                              # capas de ramas dentadas
            u, m_ = l / 11, 22
            r0, z = 1.05 * (1 - u) ** .85 + .08, .55 + 3.6 * u
            vv = [(0, 0, z + .55)]
            for a in range(m_):
                q = r0 * (1.0 if a % 2 else .55) * R.uniform(.78, 1.15)
                vv.append((q * math.cos(TAU * a / m_ + l), q * math.sin(TAU * a / m_ + l), z - .16 * q - (0 if a % 2 else -.10)))
            P.append(k.mesh("rama", vv, [(0, a + 1, (a + 1) % m_ + 1) for a in range(m_)], leaf))
        o = k.join("pino", P)
        o.location.z = -60
        pines.append(o)
    houses = [(o.matrix_basis.translation.x, o.matrix_basis.translation.y) for o in bpy.data.objects if o.name.startswith(("Casa", "Iglesia"))]
    put = 0
    while put < (260 if S == 0 else 1500):
        x, y = R.uniform(-75, 75), 4 + 125 * R.random()
        d = abs(x - river(y))
        if d < 8 or (d < 26 and y < 66 and R.random() < .93) or any((x - a) ** 2 + (y - b) ** 2 < 42 for a, b in houses) or \
           (y > 5 and x < 0 and y < 26 and d < 14):
            put += .02
            continue
        q = R.uniform(.8, 1.7)
        k.instance(R.choice(pines), (x, y, height(x, y) - .15), (0, 0, R.uniform(0, 6)), (q, q, q * R.uniform(.9, 1.3)))
        put += 1
    for x, y, q in ((-9.0, -6.5, 1.9), (-9.6, -2.5, 2.3), (-10.5, 2, 2.1)):      # marco oscuro a la izquierda
        k.instance(pines[0], (x, y, 0), (0, 0, y), (q, q, q * 1.2))

    # valla entre camino y río, farolas
    y, prev = -13, None
    while y < 40:
        x = path(y) + 1.75
        z = height(x, y)
        k.box("poste", (.13, .13, 1.15), wood, .02 if S else 0, base=True, loc=(x, y, z - .1), rot=(R.uniform(-.03, .03), R.uniform(-.03, .03), 0))
        if prev and S:
            for hh in (.42, .82):
                a, b = Vector((*prev, 0)), Vector((x, y, 0))
                k.tube("larguero", [(prev[0], prev[1], prev[2] + hh), ((prev[0] + x) / 2, (prev[1] + y) / 2, (prev[2] + z) / 2 + hh - .03), (x, y, z + hh)], .045, wood, 7)
        prev = (x, y, z)
        y += 1.9
    for y in (1.5, 15, 29):
        x = path(y) - 1.6
        z = height(x, y)
        k.cyl("farola", .045, 2.7, wood, 8, loc=(x, y, z))
        k.box("farol", (.24, .24, .34), lamp, .02, loc=(x, y, z + 2.85))
        k.cyl("sombrero", .23, .16, roof, 4, .02, loc=(x, y, z + 3.02), rot=(0, 0, TAU / 8))
        if S == 3:
            L = k.light("LuzFarol", "POINT", (x + .3, y - .3, z + 2.75), 260, (1, .52, .16))
            L.data.shadow_soft_size = .15
    # matas de hierba en primer plano
    if S:
        P = []
        for _ in range(26):
            a, L, r_ = R.uniform(0, TAU), R.uniform(.12, .3), R.uniform(0, .12)
            bx, by, dx, dy = r_ * math.cos(a), r_ * math.sin(a), math.cos(a) * L * .5, math.sin(a) * L * .5
            P.append(((bx - dy * .06, by + dx * .06, 0), (bx + dy * .06, by - dx * .06, 0), (bx + dx, by + dy, L)))
        mata = k.mesh("mata", [q for t_ in P for q in t_], [(i * 3, i * 3 + 1, i * 3 + 2) for i in range(len(P))], C("M_Brizna", (.045, .11, .02), .8, color2=(.1, .17, .04), scale=3))
        mata.location.z = -60
        for _ in range(2600):
            y = -13 + 42 * R.random() ** 1.6
            x = path(y) + (R.uniform(1.3, 2.9) if R.random() < .55 else -R.uniform(1.3, 4.5))
            q = R.uniform(.7, 1.6)
            k.instance(mata, (x, y, height(x, y) - .02), (0, 0, R.uniform(0, 6)), (q, q, q))

    # luz por etapa
    if S < 3:
        k.world((.55, .58, .62), .55 if S < 2 else .8)
        k.light("Sol", "SUN", (0, 0, 50), 2.6, size=.1, target=(25, 45, 0))
    else:
        wd = k.world((.16, .21, .25), .85)                # cielo nublado procedural
        N, L = wd.node_tree.nodes, wd.node_tree.links
        bg = next(q for q in N if q.type == "BACKGROUND")
        co, mp, nz, cr = N.new("ShaderNodeTexCoord"), N.new("ShaderNodeMapping"), N.new("ShaderNodeTexNoise"), N.new("ShaderNodeValToRGB")
        mp.inputs["Scale"].default_value = (1, 1, 2.6)
        nz.inputs["Scale"].default_value, nz.inputs["Detail"].default_value = 2.4, 9
        cr.color_ramp.elements[0].position, cr.color_ramp.elements[1].position = .33, .72
        cr.color_ramp.elements[0].color, cr.color_ramp.elements[1].color = (.095, .13, .16, 1), (.36, .43, .47, 1)
        L.new(co.outputs["Generated"], mp.inputs[0]); L.new(mp.outputs[0], nz.inputs["Vector"])
        L.new(nz.outputs[0], cr.inputs[0]); L.new(cr.outputs[0], bg.inputs[0])
        # jirones de niebla pegados a la ladera
        fog = bpy.data.materials.new("M_Niebla")
        fog.use_nodes = True
        nt = fog.node_tree
        nt.nodes.clear()
        n_ = {a: nt.nodes.new("ShaderNode" + b) for a, b in dict(o="OutputMaterial", e="Emission", t="BsdfTransparent", m="MixShader", c="TexCoord",
                                                                z="TexNoise", r="ValToRGB", g="TexGradient", x="Math", p="Mapping").items()}
        n_["e"].inputs[0].default_value = (.17, .22, .255, 1)
        n_["z"].inputs["Scale"].default_value, n_["z"].inputs["Detail"].default_value = 2.6, 8
        n_["p"].inputs["Scale"].default_value = (3, 1, 1)
        n_["r"].color_ramp.elements[0].position, n_["r"].color_ramp.elements[1].position = .42, .75
        n_["r"].color_ramp.elements[1].color = (.75, .75, .75, 1)
        n_["g"].gradient_type, n_["x"].operation = "SPHERICAL", "MULTIPLY"
        W_ = nt.links.new
        W_(n_["c"].outputs["Object"], n_["p"].inputs[0]); W_(n_["p"].outputs[0], n_["z"].inputs["Vector"]); W_(n_["c"].outputs["Object"], n_["g"].inputs[0])
        W_(n_["z"].outputs[0], n_["r"].inputs[0]); W_(n_["r"].outputs[0], n_["x"].inputs[0]); W_(n_["g"].outputs[0], n_["x"].inputs[1])
        W_(n_["x"].outputs[0], n_["m"].inputs[0]); W_(n_["t"].outputs[0], n_["m"].inputs[1]); W_(n_["e"].outputs[0], n_["m"].inputs[2]); W_(n_["m"].outputs[0], n_["o"].inputs[0])
        for x, y, z, sx, sz in ((-28, 62, 14, 46, 9), (24, 70, 19, 50, 9), (0, 88, 27, 70, 13), (-15, 100, 40, 80, 14), (30, 95, 40, 60, 12)):
            k.mesh("niebla", [(-1, 0, -1), (1, 0, -1), (1, 0, 1), (-1, 0, 1)], [(0, 1, 2, 3)], fog, loc=(x, y, z), scale=(sx, 1, sz)).visible_shadow = False
    k.camera((path(-12) - .1, -13.2, 2.1), (river(25) - 4.0, 25, 5.4), 28)


def main():
    ap = argparse.ArgumentParser(prog="ejemplos.py")
    ap.add_argument("--model", choices=("cofre", "espada", "criatura", "aldea"), required=True)
    ap.add_argument("--etapa", default="final", choices=("bloqueo", "modelo", "color", "final"))
    ap.add_argument("--out", default="salida")
    ap.add_argument("--engine", default="eevee", choices=("eevee", "cycles"))
    ap.add_argument("--samples", type=int, default=32)
    ap.add_argument("--size", default="")
    ap.add_argument("--no-render", action="store_true")
    ap.add_argument("--no-export", action="store_true")
    a = k.args(ap)
    k.reset()
    os.makedirs(a.out, exist_ok=True)
    if a.model == "aldea":
        aldea(a.etapa)
        k.engine(bpy.context.scene, a.engine, a.samples)
        size = tuple(map(int, (a.size or "1080x1350").split("x")))
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.path.join(a.out, f"aldea_{a.etapa}.blend")))
        if not a.no_render:
            k.render(os.path.join(a.out, f"aldea_{a.etapa}.png"), size, exposure=.75 if a.etapa == "final" else 0)
        return
    o = k.uv({"cofre": cofre, "espada": espada, "criatura": criatura}[a.model]())
    r = k.check(o)
    print("REVISION", r)
    if not a.no_export:
        print("EXPORTADO", k.export(o, os.path.join(a.out, "export")))
    if not a.no_render:
        k.sheet(o, a.out, tuple(map(int, (a.size or "900x900").split("x"))), a.samples, a.engine)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.path.join(a.out, o.name + ".blend")))


if __name__ == "__main__":
    main()
