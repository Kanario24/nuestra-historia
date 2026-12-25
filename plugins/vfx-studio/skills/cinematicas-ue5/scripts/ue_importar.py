"""Importa en Unreal los FBX que exporta modelkit (SM_X.fbx + SM_X_LOD1.fbx ... y colisión UCX_ incluida).

  py "C:/ruta/ue_importar.py" "C:/ruta/export" /Game/Modelos [--nanite] [--reemplazar]
"""
import argparse, glob, os, re, sys
import unreal


def main():
    ap = argparse.ArgumentParser(prog="ue_importar.py")
    ap.add_argument("carpeta"); ap.add_argument("destino", nargs="?", default="/Game/Modelos")
    ap.add_argument("--nanite", action="store_true"); ap.add_argument("--reemplazar", action="store_true")
    a = ap.parse_args(sys.argv[1:])
    files = sorted(glob.glob(os.path.join(a.carpeta, "SM_*.fbx")))
    base = [f for f in files if not re.search(r"_LOD\d+\.fbx$", f)]
    sub = unreal.get_editor_subsystem(unreal.StaticMeshEditorSubsystem)
    for f in base:
        name = os.path.splitext(os.path.basename(f))[0]
        path = f"{a.destino}/{name}"
        if unreal.EditorAssetLibrary.does_asset_exist(path) and not a.reemplazar:
            unreal.log_warning(f"{path} ya existe; usa --reemplazar para actualizarlo")
            continue
        ui = unreal.FbxImportUI()
        for k, v in dict(import_mesh=True, import_as_skeletal=False, import_animations=False, import_materials=True, import_textures=True,
                         automated_import_should_detect_type=False, mesh_type_to_import=unreal.FBXImportType.FBXIT_STATIC_MESH).items():
            ui.set_editor_property(k, v)
        d = ui.get_editor_property("static_mesh_import_data")
        for k, v in dict(combine_meshes=True, auto_generate_collision=False, generate_lightmap_u_vs=True, build_nanite=a.nanite,
                         normal_import_method=unreal.FBXNormalImportMethod.FBXNIM_IMPORT_NORMALS).items():
            d.set_editor_property(k, v)
        t = unreal.AssetImportTask()
        for k, v in dict(filename=f, destination_path=a.destino, destination_name=name, automated=True, save=True,
                         replace_existing=a.reemplazar, options=ui).items():
            t.set_editor_property(k, v)
        unreal.AssetToolsHelpers.get_asset_tools().import_asset_tasks([t])
        sm = unreal.EditorAssetLibrary.load_asset(path)
        if not isinstance(sm, unreal.StaticMesh):
            unreal.log_error(f"{name}: no se importó; mira el Output Log")
            continue
        if not a.nanite:                                   # Nanite hace innecesarios los LOD
            for l in sorted(x for x in files if re.match(re.escape(name) + r"_LOD\d+\.fbx$", os.path.basename(x))):
                i = int(re.search(r"_LOD(\d+)", l).group(1))
                if sub.import_lod(sm, i, l) < 0:
                    unreal.log_warning(f"{name}: falló el LOD{i}")
        unreal.EditorAssetLibrary.save_loaded_asset(sm)
        lo = sm.get_bounding_box()
        size = [round(q - p, 1) for p, q in zip((lo.min.x, lo.min.y, lo.min.z), (lo.max.x, lo.max.y, lo.max.z))]
        unreal.log(f"{path}: {size} cm, {sub.get_lod_count(sm)} LOD")


if __name__ == "__main__":
    main()
