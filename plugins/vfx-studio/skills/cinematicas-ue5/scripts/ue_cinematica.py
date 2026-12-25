"""Construye en Unreal Engine 5 la cinemática descrita en un guion JSON (el mismo que usa previz_blender.py).

Dentro del editor (plugins: Python Editor Script Plugin, Sequencer Scripting y, para --render, Movie Render Queue):
  Output Log en modo Cmd:   py "C:/ruta/ue_cinematica.py" "C:/ruta/guion.json"
  Con render al terminar:   py "C:/ruta/ue_cinematica.py" "C:/ruta/guion.json" --render

No borra ni sobrescribe nada: cada ejecución crea una versión nueva (_v01, _v02...) con su propio nivel.
  --nivel-actual   monta la cinemática en el nivel abierto en vez de crear uno
  --sin-decorado   no crea los elementos de "set" (usa los actores que ya haya)
Requiere UE 5.4 o posterior.
"""
import argparse, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import unreal
import planos as P

SHAPES = {"cube": "Cube", "sphere": "Sphere", "cylinder": "Cylinder", "cone": "Cone"}
EAL = unreal.EditorAssetLibrary
MEL = unreal.MaterialEditingLibrary
_executor = None      # referencia global: si se libera, el render se corta


def actors(): return unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
def vec(p): return unreal.Vector(p[0], p[1], p[2])
def tools(): return unreal.AssetToolsHelpers.get_asset_tools()


def must(x, what):
    if not x:
        raise RuntimeError("No se pudo " + what)
    return x


def put(actor, label, folder):
    must(actor, "crear " + label)
    actor.set_actor_label(label)
    actor.set_folder_path(folder)
    return actor


# ---------------------------------------------------------------- material y decorado
def base_material(folder):
    """M_Previz: parámetros Color y Brillo. Uno para todo; cada objeto usa una instancia."""
    path = folder + "/M_Previz"
    if EAL.does_asset_exist(path):
        return EAL.load_asset(path)
    m = must(tools().create_asset("M_Previz", folder, unreal.Material, unreal.MaterialFactoryNew()), "crear M_Previz")
    col = MEL.create_material_expression(m, unreal.MaterialExpressionVectorParameter, -500, 0)
    col.set_editor_property("parameter_name", "Color")
    glow = MEL.create_material_expression(m, unreal.MaterialExpressionScalarParameter, -500, 250)
    glow.set_editor_property("parameter_name", "Brillo")
    rough = MEL.create_material_expression(m, unreal.MaterialExpressionScalarParameter, -500, 400)
    rough.set_editor_property("parameter_name", "Rugosidad")
    rough.set_editor_property("default_value", .8)
    mul = MEL.create_material_expression(m, unreal.MaterialExpressionMultiply, -250, 200)
    MEL.connect_material_expressions(col, "", mul, "A")
    MEL.connect_material_expressions(glow, "", mul, "B")
    MEL.connect_material_property(col, "", unreal.MaterialProperty.MP_BASE_COLOR)
    MEL.connect_material_property(rough, "", unreal.MaterialProperty.MP_ROUGHNESS)
    MEL.connect_material_property(mul, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    MEL.recompile_material(m)
    EAL.save_loaded_asset(m)
    return m


def spawn_item(it, folder, outliner, base):
    """Forma básica, o un asset tuyo si el elemento trae "asset": "/Game/..."."""
    rot = unreal.Rotator(roll=0, pitch=0, yaw=-it.get("rot", 0))
    loc = vec(P.to_ue(it["pos"]))
    if it.get("asset"):
        asset = must(EAL.load_asset(it["asset"]), "cargar " + it["asset"])
        a = put(actors().spawn_actor_from_object(asset, loc, rot), it["name"], outliner)
        s = it.get("scale", 1)
        a.set_actor_scale3d(unreal.Vector(s, s, s))
        comp = a.get_component_by_class(unreal.SceneComponent)
    else:
        a = put(actors().spawn_actor_from_class(unreal.StaticMeshActor, loc, rot), it["name"], outliner)
        comp = a.static_mesh_component
        comp.set_static_mesh(must(EAL.load_asset("/Engine/BasicShapes/" + SHAPES[it["shape"]]), "cargar la forma básica"))
        a.set_actor_scale3d(vec(it["size"]))              # las formas básicas miden 1 m
        mi = must(tools().create_asset("MI_" + it["name"], folder + "/Materiales", unreal.MaterialInstanceConstant,
                                       unreal.MaterialInstanceConstantFactoryNew()), "crear el material")
        MEL.set_material_instance_parent(mi, base)
        MEL.set_material_instance_vector_parameter_value(mi, "Color", unreal.LinearColor(*it["color"], 1))
        MEL.set_material_instance_scalar_parameter_value(mi, "Brillo", it.get("glow", 0))
        comp.set_material(0, mi)
    if it.get("anim") and comp:
        comp.set_mobility(unreal.ComponentMobility.MOVABLE)
    return a


def lighting(g, outliner):
    s = g.get("sun", {})
    d = s.get("dir", (-.5, .4, -.7))
    r, p, y = P.rot_ue((0, 0, 0), d)
    sun = put(actors().spawn_actor_from_class(unreal.DirectionalLight, unreal.Vector(0, 0, 3000), unreal.Rotator(roll=r, pitch=p, yaw=y)), "Sol", outliner)
    c = sun.get_component_by_class(unreal.DirectionalLightComponent)
    c.set_mobility(unreal.ComponentMobility.MOVABLE)
    c.set_intensity(s.get("lux", 8))
    c.set_light_color(unreal.LinearColor(*s.get("color", (1, .9, .8)), 1))
    c.set_editor_property("atmosphere_sun_light", True)
    o = unreal.Vector(0, 0, 0)
    put(actors().spawn_actor_from_class(unreal.SkyAtmosphere, o), "Atmosfera", outliner)
    sky = put(actors().spawn_actor_from_class(unreal.SkyLight, unreal.Vector(0, 0, 2000)), "LuzCielo", outliner)
    k = sky.get_component_by_class(unreal.SkyLightComponent)
    k.set_mobility(unreal.ComponentMobility.MOVABLE)
    k.set_editor_property("real_time_capture", True)
    fog = put(actors().spawn_actor_from_class(unreal.ExponentialHeightFog, o), "Niebla", outliner)
    f = fog.get_component_by_class(unreal.ExponentialHeightFogComponent)
    f.set_editor_property("fog_density", g.get("fog", .02))
    f.set_editor_property("enable_volumetric_fog", True)


# ---------------------------------------------------------------- secuencia
def key(ch, frame, value, linear=True):
    ch.add_key(unreal.FrameNumber(int(frame)), float(value), 0.0, unreal.MovieSceneTimeUnit.DISPLAY_RATE,
               unreal.MovieSceneKeyInterpolation.LINEAR if linear else unreal.MovieSceneKeyInterpolation.AUTO)


def section(track, a, b):
    s = track.add_section()
    s.set_range(int(a), int(b))                            # el final es exclusivo
    return s


def transform(binding, a, b):
    s = section(binding.add_track(unreal.MovieScene3DTransformTrack), a, b)
    ch = {str(c.get_editor_property("channel_name")): c for c in s.get_all_channels()}
    names = ["Location.X", "Location.Y", "Location.Z", "Rotation.X", "Rotation.Y", "Rotation.Z"]
    if not all(n in ch for n in names):                    # nombres distintos: el orden es estable
        ch = dict(zip(names, s.get_all_channels()))
    return [ch[n] for n in names]


def prop(binding, name, path, a, b):
    t = binding.add_track(unreal.MovieSceneFloatTrack)
    t.set_property_name_and_path(name, path)
    return section(t, a, b).get_all_channels()[0]


def camera(g, s, seq, outliner):
    """Una CineCamera por plano: así cada plano se retoca sin tocar los demás."""
    q, fps, a, b = P.sample(s, 0, g["fps"]), g["fps"], s["f0"], s["f0"] + s["n"]
    r, p, y = P.rot_ue(q["pos"], q["look"], q["roll"])
    cam = put(actors().spawn_actor_from_class(unreal.CineCameraActor, vec(P.to_ue(q["pos"])), unreal.Rotator(roll=r, pitch=p, yaw=y)), "Cam_" + s["name"], outliner)
    cc = cam.get_cine_camera_component()
    fb = cc.get_editor_property("filmback")
    fb.set_editor_property("sensor_width", 36.0)
    fb.set_editor_property("sensor_height", 36.0 * g["resolution"][1] / g["resolution"][0])
    cc.set_editor_property("filmback", fb)
    fs = cc.get_editor_property("focus_settings")
    fs.set_editor_property("focus_method", unreal.CameraFocusMethod.MANUAL)
    fs.set_editor_property("manual_focus_distance", q["focus"] * 100)
    cc.set_editor_property("focus_settings", fs)
    cc.set_editor_property("current_focal_length", q["lens"])
    cc.set_editor_property("current_aperture", q["fstop"])
    bind = seq.add_possessable(cam)
    comp = seq.add_possessable(cc)
    comp.set_parent(bind)
    T = transform(bind, a, b)
    L = prop(comp, "CurrentFocalLength", "CurrentFocalLength", a, b)
    F = prop(comp, "ManualFocusDistance", "FocusSettings.ManualFocusDistance", a, b)
    step = 1 if s.get("handheld") or s.get("shake") else 4
    frames, yaw = sorted(set(range(0, s["n"], step)) | {s["n"] - 1}), None
    for f in frames:
        q = P.sample(s, f, fps)
        r, p, yaw = P.rot_ue(q["pos"], q["look"], q["roll"], yaw)
        for c, v in zip(T, (*P.to_ue(q["pos"]), r, p, yaw)):
            key(c, a + f, v)
        key(L, a + f, q["lens"])
        key(F, a + f, q["focus"] * 100)
    return bind


def animate(g, it, actor, seq):
    n, fps = g["frames"], g["fps"]
    if not (it.get("anim") or it.get("animacion")):
        return
    b = seq.add_possessable(actor)
    if it.get("anim"):
        T = transform(b, 0, n)
        for c in T[3:5]: key(c, 0, 0)
        key(T[5], 0, -it.get("rot", 0))
        K = it["anim"]
        fr = {0, n - 1}
        for (t0, _), (t1, _) in zip(K, K[1:]):
            fr |= set(range(round(t0 * fps), round(t1 * fps) + 1, 2)) | {round(t1 * fps)}
        for f in sorted(x for x in fr if 0 <= x < n):
            for c, v in zip(T, P.to_ue(P.move(it, f / fps))):
                key(c, f, v)
    for clip in it.get("animacion", []):                   # [{"asset": "/Game/.../A_Correr", "t": 1.2, "dur": 2.0}]
        s = section(b.add_track(unreal.MovieSceneSkeletalAnimationTrack), round(clip["t"] * fps), round((clip["t"] + clip["dur"]) * fps))
        par = s.get_editor_property("params")
        par.set_editor_property("animation", must(EAL.load_asset(clip["asset"]), "cargar " + clip["asset"]))
        s.set_editor_property("params", par)


def build(g, new_level=True, dressing=True):
    n = 1
    root = "/Game/Cinematicas/" + g["name"]
    while EAL.does_directory_exist(f"{root}/v{n:02d}"):
        n += 1
    folder, tag = f"{root}/v{n:02d}", f"{g['name']}_v{n:02d}"
    if new_level:
        if unreal.EditorLoadingAndSavingUtils.get_dirty_map_packages():
            raise RuntimeError("Guarda primero el nivel abierto: tiene cambios sin guardar y voy a crear otro.")
        must(unreal.get_editor_subsystem(unreal.LevelEditorSubsystem).new_level(f"{folder}/L_{tag}"), "crear el nivel")
    with unreal.ScopedSlowTask(len(g["shots"]) + 2, "Montando " + tag) as task:
        task.make_dialog(True)
        task.enter_progress_frame(1, "Decorado y luz")
        placed = []
        if dressing:
            base = base_material(root)
            placed = [(it, spawn_item(it, folder, tag + "/Decorado", base)) for it in g.get("set", [])]
            if new_level:
                lighting(g, tag + "/Luz")
        seq = must(tools().create_asset("LS_" + tag, folder, unreal.LevelSequence, unreal.LevelSequenceFactoryNew()), "crear la secuencia")
        seq.set_display_rate(unreal.FrameRate(g["fps"], 1))
        seq.set_playback_start(0)
        seq.set_playback_end(g["frames"])
        for it, a in placed:
            animate(g, it, a, seq)
        cuts = seq.add_track(unreal.MovieSceneCameraCutTrack)
        for s in g["shots"]:
            task.enter_progress_frame(1, "Plano " + s["name"])
            bind = camera(g, s, seq, tag + "/Camaras")
            section(cuts, s["f0"], s["f0"] + s["n"]).set_camera_binding_id(seq.get_binding_id(bind))
        task.enter_progress_frame(1, "Fundidos y sonido")
        fi, fo = round(g.get("fade_in", 0) * g["fps"]), round(g.get("fade_out", 0) * g["fps"])
        if fi or fo:
            c = section(seq.add_track(unreal.MovieSceneFadeTrack), 0, g["frames"]).get_all_channels()[0]
            if fi: key(c, 0, 1); key(c, fi, 0)
            if fo: key(c, g["frames"] - 1 - fo, 0); key(c, g["frames"] - 1, 1)
        if g.get("sound"):                                  # asset ya importado: "/Game/Audio/Mezcla"
            section(seq.add_track(unreal.MovieSceneAudioTrack), 0, g["frames"]).set_sound(must(EAL.load_asset(g["sound"]), "cargar el sonido"))
    EAL.save_loaded_asset(seq)
    EAL.save_directory(folder)
    if new_level:
        unreal.get_editor_subsystem(unreal.LevelEditorSubsystem).save_current_level()
    unreal.LevelSequenceEditorBlueprintLibrary.open_level_sequence(seq)
    unreal.log(f"VFX STUDIO: {seq.get_path_name()} | {len(g['shots'])} planos | {g['frames'] / g['fps']:.2f} s")
    return seq


def render(g, seq):
    """PNG a <Proyecto>/Saved/MovieRenders/<nombre>/ con Movie Render Queue."""
    global _executor
    sub = unreal.get_editor_subsystem(unreal.MoviePipelineQueueSubsystem)
    if sub.is_rendering():
        raise RuntimeError("Ya hay un render en marcha.")
    q = sub.get_queue()
    if q.get_jobs():
        raise RuntimeError("La cola de Movie Render Queue tiene trabajos tuyos; vacíala o añade este a mano.")
    job = q.allocate_new_job(unreal.MoviePipelineExecutorJob)
    world = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_editor_world()
    job.set_editor_property("job_name", seq.get_name())
    job.set_editor_property("sequence", unreal.SoftObjectPath(seq.get_path_name()))
    job.set_editor_property("map", unreal.SoftObjectPath(world.get_path_name()))
    cfg = job.get_configuration()
    cfg.find_or_add_setting_by_class(unreal.MoviePipelineDeferredPassBase)
    cfg.find_or_add_setting_by_class(unreal.MoviePipelineImageSequenceOutput_PNG)
    aa = cfg.find_or_add_setting_by_class(unreal.MoviePipelineAntiAliasingSetting)
    for k, v in dict(override_anti_aliasing=True, anti_aliasing_method=unreal.AntiAliasingMethod.AAM_TSR, spatial_sample_count=1,
                     temporal_sample_count=8, engine_warm_up_count=64, render_warm_up_count=64).items():
        aa.set_editor_property(k, v)
    out = cfg.find_or_add_setting_by_class(unreal.MoviePipelineOutputSetting)
    out.set_editor_property("output_directory", unreal.DirectoryPath("{project_dir}/Saved/MovieRenders/" + seq.get_name()))
    out.set_editor_property("file_name_format", "{sequence_name}.{frame_number}")
    out.set_editor_property("output_resolution", unreal.IntPoint(*g["resolution"]))
    _executor = sub.render_queue_with_executor(unreal.MoviePipelinePIEExecutor)


def main():
    ap = argparse.ArgumentParser(prog="ue_cinematica.py")
    ap.add_argument("guion")
    ap.add_argument("--render", action="store_true")
    ap.add_argument("--nivel-actual", action="store_true")
    ap.add_argument("--sin-decorado", action="store_true")
    a = ap.parse_args(sys.argv[1:])
    g = P.load(a.guion)
    for w in P.review(g):
        unreal.log_warning(w)
    seq = build(g, not a.nivel_actual, not a.sin_decorado)
    if a.render:
        render(g, seq)


if __name__ == "__main__":
    main()
