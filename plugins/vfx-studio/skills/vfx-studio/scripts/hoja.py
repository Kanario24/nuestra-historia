#!/usr/bin/env python3
"""Hoja de contactos de un vídeo, para que Claude pueda "verlo" y localizar los golpes.

  python hoja.py clip.mp4 hoja.jpg                      # vídeo entero, 24 fotogramas
  python hoja.py clip.mp4 zoom.jpg --start 1.2 --dur 1 --n 18
Imprime el tiempo de cada casilla (izquierda a derecha, arriba a abajo).
"""
import argparse, subprocess
ap = argparse.ArgumentParser()
ap.add_argument("video"); ap.add_argument("out")
ap.add_argument("--start", type=float, default=0); ap.add_argument("--dur", type=float)
ap.add_argument("--n", type=int, default=24); ap.add_argument("--cols", type=int, default=6)
ap.add_argument("--width", type=int, default=300)
a = ap.parse_args()
total = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", a.video],
                             capture_output=True, text=True, check=True).stdout)
dur = min(a.dur or total, total - a.start)
rows = -(-a.n // a.cols)
subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", str(a.start), "-t", str(dur), "-i", a.video, "-vf",
                f"fps={a.n / dur}:round=down:start_time=0,scale={a.width}:-2,tile={a.cols}x{rows}:padding=4",
                "-frames:v", "1", a.out], check=True)
for r in range(rows):
    print("  ".join(f"{a.start + i * dur / a.n:6.2f}s" for i in range(r * a.cols, min(a.n, (r + 1) * a.cols))))
