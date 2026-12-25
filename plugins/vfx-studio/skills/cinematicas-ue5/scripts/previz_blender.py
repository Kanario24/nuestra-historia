"""Previsualización: rueda el guion en Blender con el decorado de bloques, ANTES de tocar Unreal.

  blender -b -P previz_blender.py -- guion.json --hoja hoja.png        # inicio/medio/final de cada plano
  blender -b -P previz_blender.py -- guion.json --video previz.mp4
"""
import argparse, math, os, shutil, subprocess, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
import planos as P
from mathutils import Quaternion, Vector


def build(g):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc, objs = bpy.context.scene, []
    for it in g.get("set", []):
        bm = bmesh.new()
        if it["shape"] == "cube": bmesh.ops.create_cube(bm, size=1)
        elif it["shape"] == "sphere": bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=16, radius=.5)
        else: bmesh.ops.create_cone(bm, cap_ends=True, segments=24, radius1=.5, radius2=0 if it["shape"] == "cone" else .5, depth=1)
        me = bpy.data.meshes.new(it["name"])
        bm.to_mesh(me); bm.free()
        m = bpy.data.materials.new(it["name"])
        m.use_nodes = True
        b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        b.inputs["Base Color"].default_value, b.inputs["Roughness"].default_value = (*it["color"], 1), .8
        if it.get("glow"):
            b.inputs["Emission Color"].default_value, b.inputs["Emission Strength"].default_value = (*it["color"], 1), it["glow"]
        me.materials.append(m)
        o = bpy.data.objects.new(it["name"], me)
        o.scale, o.rotation_euler = it["size"], (0, 0, math.radians(it.get("rot", 0)))
        sc.collection.objects.link(o)
        objs.append((o, it))
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
    next(n for n in w.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = (*g.get("sky", (.2, .25, .3)), 1)
    s = g.get("sun", {})
    L = bpy.data.lights.new("Sol", "SUN")
    L.energy, L.color, L.angle = s.get("power", 4), s.get("color", (1, .9, .8)), .03
    lo = bpy.data.objects.new("Sol", L); sc.collection.objects.link(lo)
    lo.rotation_euler = Vector(s.get("dir", (-.5, .4, -.7))).to_track_quat("-Z", "Y").to_euler()
    c = bpy.data.cameras.new("Cam")
    c.sensor_width, c.clip_end, c.dof.use_dof = 36, 3000, True
    cam = bpy.data.objects.new("Cam", c); sc.collection.objects.link(cam); sc.camera = cam
    return sc, objs, cam


def pose(g, s, f, objs, cam):
    q = P.sample(s, f, g["fps"])
    cam.location = q["pos"]
    r = (Vector(q["look"]) - Vector(q["pos"])).to_track_quat("-Z", "Y") @ Quaternion((0, 0, 1), -math.radians(q["roll"]))
    cam.rotation_mode, cam.rotation_quaternion = "QUATERNION", r
    cam.data.lens, cam.data.dof.focus_distance, cam.data.dof.aperture_fstop = q["lens"], q["focus"], q["fstop"]
    for o, it in objs:
        o.location = P.move(it, (s["f0"] + f) / g["fps"])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("guion"); ap.add_argument("--hoja"); ap.add_argument("--video")
    ap.add_argument("--engine", default="eevee", choices=("eevee", "cycles"))
    ap.add_argument("--samples", type=int, default=12); ap.add_argument("--width", type=int, default=640)
    a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:])
    g = P.load(a.guion)
    for w in P.review(g): print("AVISO", w)
    sc, objs, cam = build(g)
    if a.engine == "cycles":
        sc.render.engine = "CYCLES"; sc.cycles.samples, sc.cycles.use_denoising, sc.cycles.max_bounces = a.samples, True, 2
        sc.render.use_persistent_data = True
    else:
        for e in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
            try: sc.render.engine = e; break
            except TypeError: pass
    W, H = a.width, round(a.width * g["resolution"][1] / g["resolution"][0] / 2) * 2
    sc.render.resolution_x, sc.render.resolution_y = W, H
    sc.render.image_settings.file_format = "PNG"
    tmp, n = tempfile.mkdtemp(), 0

    def shot(s, f):
        nonlocal n
        pose(g, s, f, objs, cam)
        sc.render.filepath = os.path.join(tmp, f"{n:05d}.png"); n += 1
        bpy.ops.render.render(write_still=True)
    ff = shutil.which("ffmpeg") or sys.exit("Falta ffmpeg")
    if a.hoja:
        for s in g["shots"]:
            for u in (0, .5, 1): shot(s, round(u * (s["n"] - 1)))
        subprocess.run([ff, "-y", "-v", "error", "-i", os.path.join(tmp, "%05d.png"), "-vf", f"tile=3x{len(g['shots'])}:padding=6",
                        "-frames:v", "1", a.hoja], check=True)
        print("OK", a.hoja, "| filas:", ", ".join(s["name"] for s in g["shots"]))
        for f in os.listdir(tmp): os.remove(os.path.join(tmp, f))
        n = 0
    if a.video:
        for s in g["shots"]:
            for f in range(s["n"]): shot(s, f)
        T, fi, fo = g["frames"] / g["fps"], g.get("fade_in", 0), g.get("fade_out", 0)
        vf = ",".join(([f"fade=in:st=0:d={fi}"] if fi else []) + ([f"fade=out:st={T - fo}:d={fo}"] if fo else [])) or "null"
        subprocess.run([ff, "-y", "-v", "error", "-framerate", str(g["fps"]), "-i", os.path.join(tmp, "%05d.png"), "-vf", vf,
                        "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", a.video], check=True)
        print("OK", a.video)
    shutil.rmtree(tmp)


if __name__ == "__main__":
    main()
