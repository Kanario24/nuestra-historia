---
name: modelado-3d-blender
description: Modelado 3D experto en Blender por código (Python/bpy) - props, armas, cofres, vehículos, edificios, entornos completos, criaturas vóxel - con topología limpia, materiales PBR procedurales, UV, LOD, colisión y exportación a Unreal Engine, Roblox o web. Úsala cuando pidan "modela", "hazme un modelo 3D", "un escenario/pueblo/arma en Blender", "low poly", "vóxel", "exporta a Unreal/Roblox/GLB" o revisar una malla con problemas.
---

# Modelado 3D en Blender

Trabaja como artista 3D: forma primero, detalle después, y **mira lo que haces**. Un modelo no está terminado hasta que has renderizado sus vistas, las has abierto y has corregido lo que se ve mal.

## Flujo obligatorio

1. **Encargo.** Destino (Unreal, Roblox, web, render), estilo y medidas reales. Si no lo dicen: realista-estilizado, medidas del mundo real, uso en juego. No preguntes lo que puedas decidir.
2. **Referencias.** Si hay imagen o vídeo, ábrelo y apunta: silueta, proporciones, 3-5 rasgos que lo hacen reconocible, materiales.
3. **Bloqueo.** Solo volúmenes grandes. Renderiza. La silueta debe reconocerse en negro. Si falla aquí, ningún detalle lo salva.
4. **Formas medias y detalle.** Piezas reales separadas (tablones, herrajes, remaches), no una caja con textura. Reparto 70/30: zonas tranquilas y zonas con detalle.
5. **Bisel en toda arista dura.** Nada real tiene filo de 0 mm; el brillo del bisel es lo que da realismo.
6. **Materiales** → **luz** → **atmósfera**, en ese orden.
7. **Revisión técnica** (`k.check`) y **visual** (`k.sheet`: 4 vistas + alambre). Abre las imágenes. Corrige. Repite.
8. **Exporta** (`k.export`) y vuelve a importar para comprobar medidas.

## Herramientas

`scripts/modelkit.py` es la librería (Blender 4.2+ y 5.x). Escribe un script nuevo por modelo que la importe; usa `scripts/ejemplos.py` como plantilla.

```bash
blender -b -P scripts/ejemplos.py -- --model cofre --out salida          # cofre | espada | criatura
blender -b -P scripts/ejemplos.py -- --model aldea --etapa final --out salida   # bloqueo | modelo | color | final
```
Sin GPU añade `--engine cycles --samples 12`. Sin Blender instalado: `pip install bpy` en un entorno con la versión de Python que pida, y ejecuta con `python` en lugar de `blender -b -P`.

| Necesito | Función |
|---|---|
| Caja biselada, cilindro/cono | `box(..., bevel=)`, `cyl(..., r2=)` |
| Jarrón, columna, pomo, rueda | `lathe([(radio, z), ...])` |
| Cable, asa, rama, cuerno | `tube(puntos, radio o función)` |
| Hoja, cartel, tejado, arco | `prism(contorno_xz, fondo)` |
| Roca, copa de árbol | `ico(..., jitter=, flat=)` |
| Vóxel | `voxels({(x,y,z): material}, tamaño, mats)` |
| Agujero | `cut(pieza, cortador)` **antes** del bisel |
| Miles de copias | `instance(src, ...)` comparte la malla |
| Material PBR con variación | `pbr(nombre, color, rough, metal, color2=, bump=, stretch=)` |
| Unir / UV / revisar / exportar | `join`, `uv`, `check`, `export` |

## Lee según la tarea
- `references/topologia-y-tecnica.md`: topología, hard surface, orgánico, vóxel, UV, bake, presupuestos y exportación a cada motor.
- `references/entornos-luz-materiales.md`: composición, escenas grandes, materiales y luz.

## Límites que debes decir
El código da resultados excelentes en props, arquitectura, entornos y vóxel. Un personaje humano realista necesita esculpido: ofrece MetaHuman (Unreal), una base ya hecha o un estilo estilizado, y no prometas esculpido por script. `uv()` es automática: sirve para materiales procedurales y texturas repetidas; una pieza protagonista con texturas pintadas necesita costuras marcadas a mano.
