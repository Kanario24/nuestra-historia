#!/usr/bin/env python3
"""Diseño de sonido por capas para un clip de VFX. Solo necesita numpy y ffmpeg.

  python sfx.py receta.json --video clip.mp4 --out clip_con_sonido.mp4
  python sfx.py receta.json --out sonido.wav
  python sfx.py --types                       # lista los tipos de evento

Receta (tiempos en segundos del vídeo; `t` es el fotograma del GOLPE):
{
  "duration": 5.0, "lufs": -14, "seed": 1,
  "bed": {"type": "dark_room", "gain_db": -34},
  "events": [
    {"t": 1.20, "type": "impact", "size": 1.0, "gain_db": 0, "pan": 0.0},
    {"t": 1.90, "type": "slash"}
  ],
  "layers": [   # capas sueltas, control total
    {"name": "crunch", "at": 1.2, "gain_db": -7,
     "source": {"gen": "sample", "path": "crack.wav", "start": 0.28, "dur": 1.6},
     "chain": [{"op": "distort", "drive_db": 22, "mix": 0.8},
               {"op": "bandpass", "lo": 500, "hi": 3000}, {"op": "reverb", "dur": 1.2, "mix": 0.3}]}
  ]
}
Claude no oye el resultado: por eso todo se MIDE y se imprime al final.
"""
import argparse, json, os, re, subprocess, sys, tempfile, wave
import numpy as np

SR = 48000
rng = np.random.default_rng(1)
db = lambda x: 10 ** (x / 20)


# ---------- generadores ----------
def T(d): return np.arange(int(d * SR)) / SR
def noise(d): return rng.standard_normal(int(d * SR)) * .3


def sweep(d, f0, f1, curve=1.0):
    """Tono que va de f0 a f1; curve<1 cae rápido al principio (bombo)."""
    u = np.linspace(0, 1, int(d * SR)) ** curve
    return np.sin(2 * np.pi * np.cumsum(f0 * (f1 / f0) ** u) / SR)


def grains(d, rate, f_lo, f_hi, glen=.03):
    """Lluvia de granos agudos: cristal, chispas, escombros."""
    out = np.zeros(int(d * SR))
    for t in np.sort(rng.uniform(0, d, int(rate * d))):
        g = T(glen * rng.uniform(.4, 1.6))
        x = np.sin(2 * np.pi * rng.uniform(f_lo, f_hi) * g) * np.exp(-g * 5 / glen) * rng.uniform(.2, 1)
        i = int(t * SR)
        x = x[:len(out) - i]
        out[i:i + len(x)] += x
    return out * .5


def sample(path, start=0, dur=None, pitch=0):
    """Grabación real (cualquier formato que lea ffmpeg). pitch en semitonos."""
    cmd = ["ffmpeg", "-v", "error", "-ss", str(start)] + (["-t", str(dur)] if dur else []) + \
          ["-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"]
    x = np.frombuffer(subprocess.run(cmd, check=True, capture_output=True).stdout, np.float32).astype(float)
    if pitch and len(x):
        k = 2 ** (pitch / 12)
        x = np.interp(np.arange(0, len(x), k), np.arange(len(x)), x)
    return x / (np.abs(x).max() + 1e-9) if len(x) else x


# ---------- procesos ----------
def bandpass(x, lo=0, hi=SR / 2):
    n = len(x)
    if not n:
        return x
    f = np.fft.rfftfreq(2 * n, 1 / SR)
    g = np.ones_like(f)
    if lo:
        g *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1e-3)) ** 6)
    if hi < SR / 2:
        g *= 1 / np.sqrt(1 + (f / hi) ** 6)
    return np.fft.irfft(np.fft.rfft(x, 2 * n) * g)[:n]


def env(x, a=.002, decay=None, hold=0):
    """Ataque lineal + caída exponencial (decay = segundos hasta -60 dB)."""
    t = np.arange(len(x)) / SR
    e = np.minimum(1, t / max(a, 1e-4))
    if decay:
        e = e * np.exp(-6.9 * np.maximum(0, t - a - hold) / decay)
    return x * e


def distort(x, drive_db=12, mix=1.0):
    y = np.tanh(x * db(drive_db))
    return x * (1 - mix) + y * mix * .7


def reverb(x, dur=1.5, mix=.3, hi=6000):
    ir = bandpass(rng.standard_normal(int(dur * SR)), 150, hi) * np.exp(-6.9 * T(dur) / dur)
    ir /= np.sqrt((ir ** 2).sum())
    n = len(x) + len(ir)
    wet = np.fft.irfft(np.fft.rfft(x, n) * np.fft.rfft(ir, n), n)
    dry = np.pad(x, (0, n - len(x)))
    return dry * (1 - mix) + wet * mix


def fade(x, fin=0, fout=.05):
    x = x.copy()
    a, b = int(fin * SR), min(int(fout * SR), len(x))
    if a: x[:a] *= np.linspace(0, 1, a)[:len(x)]
    if b: x[-b:] *= np.linspace(1, 0, b)
    return x


def moving_noise(d, f0, f1, width=1.2, peak=.6):
    """Ruido cuyo filtro barre de f0 a f1 con pico en `peak` (0-1): un whoosh."""
    x, n = noise(d), int(d * SR)
    out, steps = np.zeros(n), 14
    u = np.linspace(0, 1, n)
    for i in range(steps):
        c = i / (steps - 1)
        f = f0 * (f1 / f0) ** c
        out += bandpass(x, f / width, min(f * width, SR / 2)) * np.clip(1 - np.abs(u - c) * (steps - 1), 0, 1)
    shape = np.where(u < peak, (u / peak) ** 2.2, ((1 - u) / (1 - peak)) ** 1.6)
    return out * shape


# ---------- tipos de evento: [(papel, desfase respecto al golpe, señal, ganancia dB)] ----------
def ev_impact(s):
    return [("transitorio", 0, env(bandpass(noise(.05), 2000), .0005, .04), 2),
            ("cuerpo", 0, distort(env(sweep(.5, 190, 48, .35), .001, .4), 8), 0),
            ("sub", 0, env(sweep(1.1, 75, 30, .5), .004, 1.0 * s), -1),
            ("crunch", 0, distort(env(bandpass(noise(.45), 300, 3500), .001, .35), 14, .8), -5),
            ("cola", .02, reverb(env(bandpass(noise(.9), 80, 1400), .005, .8 * s), 2.0 * s, .7), -10),
            ("escombros", .12, env(grains(1.0 * s, 45, 400, 2600, .02), .01, 1.0), -15)]


def ev_slash(s):
    return [("aire", -.13, moving_noise(.26, 900, 6500, 1.6, .5), 2),
            ("filo", 0, env(bandpass(noise(.12), 5000), .001, .1), -4),
            ("metal", 0, reverb(env(sum(np.sin(2 * np.pi * f * T(.7)) for f in (2730, 4120, 5610, 7350)) * .2,
                                    .001, .55), .9, .35), -13)]


def ev_whoosh(s):
    d = .6 * s
    return [("aire", -d * .6, moving_noise(d, 250, 2600, 1.8), 2),
            ("grave", -d * .6, moving_noise(d, 70, 260, 1.8), -2)]


def ev_charge(s):
    d = 1.4 * s     # termina EN t: coloca t en la liberación
    up = np.linspace(0, 1, int(d * SR)) ** 2
    trem = .6 + .4 * np.sin(2 * np.pi * np.cumsum(5 + 22 * up) / SR)
    return [("tono", -d, sweep(d, 90, 520, 1.5) * up * trem, -9),
            ("tono5", -d, sweep(d, 135, 780, 1.5) * up * trem, -13),
            ("aire", -d, moving_noise(d, 300, 7000, 1.6, .97), -3)]


def ev_explosion(s):
    return ev_impact(1.4 * s) + [
        ("fuego", .03, distort(env(bandpass(noise(2.2 * s), 60, 900), .03, 2.0 * s), 6), -5),
        ("trueno", .1, reverb(env(bandpass(noise(2.5 * s), 25, 160), .08, 2.4 * s), 2.5, .4), -2)]


def ev_shatter(s):
    return [("crack", 0, distort(env(bandpass(noise(.08), 1500), .0005, .06), 16), 0),
            ("cristal", 0, reverb(env(grains(1.6 * s, 170, 2200, 9500, .05), .001, 1.5 * s), 1.4, .3), -3),
            ("golpe", 0, env(sweep(.3, 160, 55, .4), .001, .25), -5)]


def ev_shimmer(s):
    return [("brillo", 0, reverb(env(grains(1.2 * s, 28, 1800, 5200, .16), .02, 1.4 * s), 2.0, .55), -8)]


def ev_thunder(s):
    return [("chasquido", 0, distort(env(bandpass(noise(.16), 900), .0005, .13), 18), 1),
            ("rodar", .04, reverb(env(bandpass(noise(2.0 * s), 35, 300), .03, 1.9 * s), 2.2, .5), -2)]


def ev_blackhole(s):
    d = 1.5 * s     # drone centrado en t
    lfo = 1 + .4 * np.sin(2 * np.pi * 5 * T(d))
    return [("drone", 0, fade(distort((sweep(d, 58, 41) + .6 * sweep(d, 87, 60)) * lfo * .5, 6), .15, .3), -6),
            ("succion", 0, moving_noise(d, 3000, 180, 1.6, .85), -5)]


TYPES = {k[3:]: v for k, v in list(globals().items()) if k.startswith("ev_")}


def bed(kind, d):
    x = bandpass(noise(d), 30, {"dark_room": 220, "wind": 900}.get(kind, 220))
    if kind == "wind":
        x *= .6 + .4 * np.sin(2 * np.pi * .23 * T(d)[:len(x)])
    return fade(x, .3, .4)


def custom(l):
    src = dict(l["source"])
    gen = src.pop("gen")
    fn = {"sample": sample, "sweep": lambda dur, **k: sweep(dur, **k), "noise": lambda dur: noise(dur),
          "grains": lambda dur, **k: grains(dur, **k)}[gen]
    x = fn(**src)
    ops = dict(bandpass=bandpass, distort=distort, reverb=reverb, env=env, fade=fade)
    for c in l.get("chain", []):
        c = dict(c)
        x = ops[c.pop("op")](x, **c)
    return x


# ---------- mezcla y medida ----------
def write(path, st):
    with wave.open(path, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(st.T, -1, 1) * 32767).astype("<i2").tobytes())


def loudness(path):
    e = subprocess.run(["ffmpeg", "-hide_banner", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"],
                       capture_output=True, text=True).stderr.split("Summary:")[-1]
    return tuple(float(re.search(p, e).group(1).replace("-inf", "-99")) for p in (r"I:\s+(\S+) LUFS", r"Peak:\s+(\S+) dBFS"))


def limit(st, ceil, win=.005):
    """Limitador con anticipación: baja la ganancia antes del pico, sin recortar."""
    n = max(1, int(win * SR))
    pk = np.abs(st).max(0)
    pad = np.pad(pk, n, mode="edge")
    mx = np.lib.stride_tricks.sliding_window_view(pad, 2 * n + 1).max(1)
    g = np.minimum(1, ceil / np.maximum(mx, 1e-9))
    k = np.hanning(2 * n + 1); k /= k.sum()
    return st * np.convolve(np.pad(g, n, mode="edge"), k, "valid")


def render(rec):
    n = int(rec["duration"] * SR)
    mix, count = np.zeros((2, n)), 0

    def put(x, at, gain, pan=0.0):
        nonlocal count
        i = int(round(at * SR))
        if i < 0:
            x, i = x[-i:], 0          # la anticipación no cabe: se recorta, el golpe no se mueve
        x = x[:max(0, n - i)] * db(gain)
        a = (pan + 1) * np.pi / 4
        mix[0, i:i + len(x)] += x * np.cos(a) * 1.414
        mix[1, i:i + len(x)] += x * np.sin(a) * 1.414
        count += 1

    if rec.get("bed"):
        put(bed(rec["bed"].get("type", "dark_room"), rec["duration"]), 0, rec["bed"].get("gain_db", -34) + 10)
    for e in rec.get("events", []):
        if e["type"] not in TYPES:
            sys.exit(f"Tipo desconocido: {e['type']}. Hay: {', '.join(TYPES)}")
        for _, off, x, g in TYPES[e["type"]](e.get("size", 1.0)):
            put(x, e["t"] + off, g + e.get("gain_db", 0), e.get("pan", 0))
    for l in rec.get("layers", []):
        put(custom(l), l["at"], l.get("gain_db", 0), l.get("pan", 0))
    return mix, count


def onset(mix, t):
    """ms entre `t` y el salto de energía más fuerte en ±120 ms (0 = clavado)."""
    # solo agudos: el ataque se percibe ahí; los graves tardan un ciclo en subir y falsean la medida
    m, h = np.abs(np.stack([bandpass(c, 1500) for c in mix])).max(0), int(.002 * SR)
    a = max(0, int((t - .12) * SR))
    w = m[a:int((t + .12) * SR)]
    e = np.array([np.sqrt((w[i:i + h] ** 2).mean()) for i in range(0, len(w) - h, h)])
    if len(e) < 8:
        return None
    rise = np.array([e[i:i + 3].mean() - e[max(0, i - 4):i].mean() for i in range(1, len(e) - 3)])
    return ((a + (int(rise.argmax()) + 1) * h) / SR - t) * 1000


def main():
    global rng
    ap = argparse.ArgumentParser()
    ap.add_argument("recipe", nargs="?")
    ap.add_argument("--video")
    ap.add_argument("--out", default="sonido.wav")
    ap.add_argument("--types", action="store_true")
    a = ap.parse_args()
    if a.types or not a.recipe:
        print("Tipos:", ", ".join(TYPES))
        return
    rec = json.load(open(a.recipe, encoding="utf-8"))
    rng = np.random.default_rng(rec.get("seed", 1))
    if a.video and "duration" not in rec:
        rec["duration"] = float(subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", a.video],
            capture_output=True, text=True, check=True).stdout)
    mix, count = render(rec)
    target = rec.get("lufs", -14)
    wav = a.out if a.out.endswith(".wav") else os.path.join(tempfile.mkdtemp(), "mix.wav")
    mix = np.stack([bandpass(c, 25, 17000) for c in mix])
    gain, ceil, out = 1 / (np.abs(mix).max() + 1e-9) * .5, -1.5, None
    for _ in range(10):                      # sube, limita, mide y corrige hasta clavar el objetivo
        out = limit(mix * gain, db(ceil))
        write(wav, out)
        I, pk = loudness(wav)
        if (abs(I - target) < .3 and pk <= -1) or I < -90:
            break
        ceil -= max(0, pk + 1.2)              # el pico REAL (entre muestras) supera al de muestra
        gain *= db(np.clip(target - I, -12, 12))
    print(f"capas: {count} | {I:.1f} LUFS (objetivo {target}) | pico {pk:.1f} dBTP")
    if I < target - 1:
        print("AVISO: no llega al objetivo; añade capas sostenidas o baja `lufs`.")
    percussive = {"impact", "explosion", "shatter", "thunder"}
    for e in rec.get("events", []):
        if e["type"] in percussive:
            o = onset(out, e["t"])
            if o is not None:
                print(f"  {e['type']:<10} t={e['t']:.3f}s  desfase {o:+.0f} ms  {'OK' if abs(o) <= 20 else 'REVISAR'}")
    if a.video:
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", a.video, "-i", wav, "-map", "0:v", "-map", "1:a",
                        "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-shortest", a.out], check=True)
    print("OK", a.out)


if __name__ == "__main__":
    main()
