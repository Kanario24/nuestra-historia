"""Guion de cámara compartido por la previsualización (Blender) y Unreal. Python puro, sin dependencias.

Espacio del guion: METROS, Z arriba, X derecha, Y hacia el fondo (diestro, como Blender).
Unreal: centímetros y zurdo. La conversión está solo en to_ue() y rot_ue().

  python planos.py guion.json      # revisa el guion como un director de fotografía
"""
import json, math, sys

EASE = {
    "lineal": lambda u: u,
    "suave": lambda u: u * u * (3 - 2 * u),
    "entra": lambda u: u * u,
    "sale": lambda u: 1 - (1 - u) ** 2,
    "latigo": lambda u: u ** 4 / (u ** 4 + (1 - u) ** 4),
}
sub = lambda a, b: [x - y for x, y in zip(a, b)]
mix = lambda a, b, u: [x + (y - x) * u for x, y in zip(a, b)]
dist = lambda a, b: math.sqrt(sum((x - y) ** 2 for x, y in zip(a, b)))


def load(path):
    g = json.load(open(path, encoding="utf-8"))
    g.setdefault("fps", 24)
    g.setdefault("resolution", [1920, 1080])
    t = 0
    for i, s in enumerate(g["shots"]):
        s.setdefault("name", f"P{i + 1:02d}")
        s["f0"] = t
        s["n"] = max(1, round(s["dur"] * g["fps"]))
        t += s["n"]
    g["frames"] = t
    return g


def spline(P, u):
    """Catmull-Rom por todos los puntos: trayectorias curvas sin tirones."""
    if len(P) == 1: return list(P[0])
    if len(P) == 2: return mix(P[0], P[1], u)
    k = min(int(u * (len(P) - 1)), len(P) - 2)
    v = u * (len(P) - 1) - k
    a, b, c, d = P[max(0, k - 1)], P[k], P[k + 1], P[min(len(P) - 1, k + 2)]
    return [.5 * (2 * q + (r - p) * v + (2 * p - 5 * q + 4 * r - s) * v * v + (3 * q - p - 3 * r + s) * v ** 3)
            for p, q, r, s in zip(a, b, c, d)]


def pts(v): return v if isinstance(v[0], (list, tuple)) else [v]


def wobble(t, seed):
    """Ruido suave de cámara en mano (suma de senos inconmensurables), entre -1 y 1."""
    return (math.sin(t * 2.1 + seed) + .6 * math.sin(t * 4.7 + seed * 2.3) + .3 * math.sin(t * 9.1 + seed * 3.1)) / 1.9


def sample(s, frame, fps):
    """Cámara del plano `s` en el fotograma local `frame`."""
    u = frame / max(1, s["n"] - 1)
    e = EASE[s.get("ease", "suave")](u)
    pos, look = spline(pts(s["pos"]), e), spline(pts(s["look"]), e)
    lens = s["lens"] if isinstance(s["lens"], (int, float)) else s["lens"][0] + (s["lens"][1] - s["lens"][0]) * e
    roll = s.get("roll", 0)
    if not isinstance(roll, (int, float)): roll = roll[0] + (roll[1] - roll[0]) * e
    t, D = frame / fps, dist(pos, look)
    h = s.get("handheld", 0) * .006 * D
    for k in s.get("shake", []):                 # golpes: {"t": s, "amp": 0-1}
        dt = t - k["t"]
        if dt >= 0:
            a = k.get("amp", .5) * math.exp(-dt * 6)
            h += a * .035 * D
            roll += a * 2.5 * math.sin(dt * 47)
            t += a * 3 * dt
    if h:
        look = [c + h * wobble(t * (1 if not s.get("shake") else 3), i * 1.7 + s["f0"]) for i, c in enumerate(look)]
    focus = s.get("focus")
    return {"pos": pos, "look": look, "lens": lens, "roll": roll, "fstop": s.get("fstop", 4),
            "focus": dist(pos, focus) if isinstance(focus, list) else (focus or D)}


def move(item, t):
    """Posición de un elemento del decorado con "anim": [[segundo, [x,y,z]], ...]."""
    K = item.get("anim")
    if not K: return item["pos"]
    if t <= K[0][0]: return K[0][1]
    for (a, p), (b, q) in zip(K, K[1:]):
        if t <= b: return mix(p, q, EASE[item.get("ease", "suave")]((t - a) / (b - a)))
    return K[-1][1]


def to_ue(p): return (p[0] * 100, -p[1] * 100, p[2] * 100)


def rot_ue(pos, look, roll=0, prev_yaw=None):
    """(roll, pitch, yaw) en grados. prev_yaw evita el giro de 360° al cruzar ±180."""
    d = sub(to_ue(look), to_ue(pos))
    yaw = math.degrees(math.atan2(d[1], d[0]))
    if prev_yaw is not None:
        yaw += 360 * round((prev_yaw - yaw) / 360)
    return roll, math.degrees(math.atan2(d[2], math.hypot(d[0], d[1]))), yaw


def fov(lens, sensor=36.0): return math.degrees(2 * math.atan(sensor / 2 / lens))


def review(g):
    """Avisos de lenguaje de cámara. Son reglas para saber cuándo te las saltas, no leyes."""
    W, S = [], g["shots"]
    ax = g.get("axis")                           # [[x,y,z],[x,y,z]]: línea entre los dos personajes
    side = lambda p: (ax[1][0] - ax[0][0]) * (p[1] - ax[0][1]) - (ax[1][1] - ax[0][1]) * (p[0] - ax[0][0])
    for i, s in enumerate(S):
        a, b = sample(s, 0, g["fps"]), sample(s, s["n"] - 1, g["fps"])
        n = s["name"]
        if s["dur"] < .5: W.append(f"{n}: dura {s['dur']} s; por debajo de 0,5 s solo se lee un impacto")
        v = max(dist(sample(s, f, g["fps"])["pos"], sample(s, f + 1, g["fps"])["pos"]) * g["fps"] / max(.5, sample(s, f, g["fps"])["focus"])
                for f in range(max(1, s["n"] - 1))) if s["n"] > 1 else 0
        if v > 1.6 and s.get("ease") != "latigo": W.append(f"{n}: cámara muy rápida para su distancia ({v:.1f}/s): mareará o parecerá un dron")
        if min(a["pos"][2], b["pos"][2]) < .1: W.append(f"{n}: la cámara toca el suelo (z<0,1)")
        if i:
            p = sample(S[i - 1], S[i - 1]["n"] - 1, g["fps"])
            va, vb = sub(p["look"], p["pos"]), sub(a["look"], a["pos"])
            c = sum(x * y for x, y in zip(va, vb)) / (math.hypot(*va) * math.hypot(*vb) + 1e-9)
            ang = math.degrees(math.acos(max(-1, min(1, c))))
            zoom = (a["lens"] / a["focus"]) / (p["lens"] / p["focus"])
            if ang < 25 and .65 < zoom < 1.55: W.append(f"{S[i - 1]['name']}→{n}: salto de corte (giro {ang:.0f}° y tamaño parecido); cambia el ángulo >30° o el tamaño de plano")
            if ax and side(p["pos"]) * side(a["pos"]) < 0 and not s.get("cruza_eje"): W.append(f"{S[i - 1]['name']}→{n}: cruza el eje de 180°; si es a propósito pon \"cruza_eje\": true")
    if len({s["dur"] for s in S}) == 1 and len(S) > 3: W.append("Todos los planos duran lo mismo: el montaje no respira")
    return W


if __name__ == "__main__":
    g = load(sys.argv[1])
    for s in g["shots"]:
        a = sample(s, 0, g["fps"])
        print(f"{s['f0'] / g['fps']:6.2f}s  {s['name']:<16} {s['dur']:>4}s  {a['lens']:.0f}mm ({fov(a['lens']):.0f}°)  {s.get('nota', '')}")
    print(f"Total: {g['frames'] / g['fps']:.2f} s")
    print("\n".join("AVISO " + w for w in review(g)) or "Sin avisos")
