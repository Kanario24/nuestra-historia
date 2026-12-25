---
name: cinematicas-ue5
description: Cinemáticas para videojuegos en Unreal Engine 5 - guion de planos, previsualización, Sequencer, cámaras CineCamera, iluminación, atmósfera, Niagara, paisajes con PCG y render con Movie Render Queue. Úsala cuando pidan "cinemática", "cutscene", "tráiler del juego", "presentación de jefe", "Sequencer", "Level Sequence", "Movie Render Queue", mover cámaras en Unreal o pasar de gameplay a escena.
---

# Cinemáticas en Unreal Engine 5

Una cinemática se gana en el guion y la previsualización, no en el render. No abras Unreal hasta que los planos funcionen con cubos grises.

## Flujo

1. **Una frase:** qué cambia para el jugador entre el principio y el final. Sin eso no hay cinemática.
2. **Guion JSON** (`scripts/guion_ejemplo.json` es la plantilla). Lee `references/lenguaje-de-camara.md`.
3. **Revisión automática:** `python scripts/planos.py guion.json` avisa de saltos de corte, saltos de eje, cámaras demasiado rápidas y ritmo monótono.
4. **Previsualización en Blender:**
   ```bash
   blender -b -P scripts/previz_blender.py -- guion.json --hoja hoja.png --video previz.mp4
   ```
   **Abre la hoja y mira cada plano.** Corrige el JSON. Enseña el vídeo antes de seguir. Sin GPU: `--engine cycles --samples 6`.
5. **Montaje en Unreal** (Output Log, modo Cmd):
   ```
   py "C:/ruta/scripts/ue_cinematica.py" "C:/ruta/guion.json"
   ```
   Crea nivel, decorado, luz, una CineCamera por plano, cortes, foco, focales, temblor y fundidos en `/Game/Cinematicas/<nombre>/vNN`. Nunca sobrescribe: cada vez, una versión nueva.
6. **Sustituye** cubos por assets: en el JSON, `"asset": "/Game/..."` en lugar de `shape/size/color`. Animaciones: `"animacion": [{"asset": "/Game/.../A_Correr", "t": 1.0, "dur": 2.0}]`. Sonido: `"sound": "/Game/Audio/Mezcla"`.
7. **Luz, efectos, render e integración:** `references/unreal.md`.

Plugins del proyecto: *Python Editor Script Plugin*, *Sequencer Scripting*, *Movie Render Queue*. UE 5.4 o posterior.

## Si tienes conexión en vivo con el editor
Si está disponible la skill `unreal-mcp`, úsala para ejecutar los scripts, hacer capturas y comprobar cada plano. Guarda antes de empezar. Sin conexión, da al usuario el comando exacto y pídele el texto del Output Log si algo falla.

## Formato del guion
Metros, Z arriba, X derecha, Y hacia el fondo. El script convierte a centímetros y al eje de Unreal: no conviertas a mano.

| Campo del plano | Uso |
|---|---|
| `pos`, `look` | un punto `[x,y,z]` o varios (curva suave) |
| `lens` | mm, o `[inicio, fin]` para zoom |
| `ease` | `lineal suave entra sale latigo` |
| `focus` | metros o punto; por defecto, lo mirado |
| `fstop` | 1,8 fondo borroso; 8 todo nítido |
| `handheld` | 0-1, cámara en mano |
| `shake` | `[{"t": segundos, "amp": 0-1}]`, un golpe por impacto |
| `roll` | grados o `[inicio, fin]` |
| `cruza_eje` | `true` si el salto de eje es intencionado |

## Estado de las pruebas (sé honesto con esto)
La previsualización está probada en Blender 5.3. Los scripts de Unreal se han ejecutado contra un simulador construido con la documentación oficial de la API de Python 5.8, **no dentro de Unreal**. La primera vez, ejecútalos en un proyecto de prueba y lee el Output Log. Si un método falla, consulta `https://dev.epicgames.com/documentation/en-us/unreal-engine/python-api/class/<Clase>` y arregla el script.

Para modelos propios: skill `modelado-3d-blender` y luego `scripts/ue_importar.py`. Para auras, golpes y sonido sincronizado: skill `vfx-studio`.
