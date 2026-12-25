# Unreal: montaje, luz, render e integración

## Orden de trabajo
1. **Bloqueo** con cubos y los planos ya decididos.
2. **Terreno:** mapa de alturas de 16 bits (PNG/R16), por ejemplo de coordenadas reales. Tamaños recomendados: 1009, 2017, 4033.
3. **Material del terreno automático:** mezcla por pendiente y altura (arena abajo, hierba en llano, roca en pendiente). Rompe la repetición con dos escalas de textura.
4. **Vegetación con PCG:** Surface Sampler → filtro por pendiente y altura → Difference con splines de caminos y ríos → Transform Points (giro 0-360, escala 0,8-1,3) → Static Mesh Spawner con 3-5 variantes. Mallas con Nanite.
5. **Agua:** transparente y turquesa en la orilla, azul oscuro al fondo (por profundidad), espuma donde toca tierra.
6. **Luz y atmósfera.** 7. **Animación y efectos.** 8. **Render y etalonaje.**

Compara siempre antes/después en pantalla partida: enseña si un cambio mejora o solo cambia.

## Luz
- Base: Directional Light + Sky Atmosphere + Sky Light (Real Time Capture) + Exponential Height Fog con *Volumetric Fog* + Volumetric Cloud. El script crea las cuatro primeras.
- **Fija la exposición:** Post Process Volume → Exposure en *Manual* o Min EV = Max EV. Con la automática, cada corte parpadea.
- Sol bajo (5-15°) y a contraluz o lateral. De frente aplana.
- Luces por plano: en cine se mueven luces en cada corte. Añade Rect Lights como *spawnables* que solo existan en su plano: contra para separar la silueta y un punto en los ojos.
- Lumen para luz global; sombras virtuales con Nanite. Emisivos pequeños en Lumen dan ruido: acompáñalos de una luz real.
- Niebla baja + *God rays*: sube *Volumetric Scattering Intensity* solo en la luz que los hace.

## Sequencer
- Estructura para proyectos grandes: secuencia maestra → pista de *Shots* → una subsecuencia por plano. El script hace una sola secuencia, suficiente hasta unos 15 planos.
- *Possessable* = actor del nivel; *Spawnable* = existe solo en la secuencia. Personajes y luces de la escena, mejor spawnables.
- Curvas: en el editor de curvas, tangentes planas al principio y al final. El script escribe claves densas y lineales para que el movimiento sea idéntico al de la previsualización; si vas a retocar a mano, borra las intermedias.
- Mezcla de animaciones solapando clips en la pista. Control Rig para corregir manos y miradas.
- Efectos: pista de Niagara con *System Life Cycle*; dispara el efecto 1-2 fotogramas **antes** del golpe visual. Sonido: exacto al golpe.
- Temblor extra: *Camera Shake* desde la pista de la cámara, uno por golpe, corto.

## Render (Movie Render Queue)
`ue_cinematica.py ... --render` deja PNG en `Saved/MovieRenders/`.
- Siempre secuencia de imágenes, nunca vídeo directo: si falla, se sigue desde ahí.
- Calidad final: Anti-aliasing sobrescrito, Temporal 8-32, Spatial 1-4; calentamiento 64+ fotogramas (evita que pelo, tela, partículas y Lumen salten tras cada corte).
- EXR de 16 bits si se va a etalonar; PNG si no.
- Variables útiles en *Console Variables*: `r.ScreenPercentage=100`, `r.MotionBlurQuality=4`, `r.DepthOfFieldQuality=4`.
- Path Tracer para tráilers con cristal o luz indirecta difícil: comprueba antes que los efectos de Niagara salgan.
- Montaje: `ffmpeg -framerate 24 -i LS_X.%04d.png -c:v libx264 -crf 16 -pix_fmt yuv420p salida.mp4` (añade `-start_number` si no empieza en 0).

## Dentro del juego
En tiempo real, no como vídeo, salvo tráilers. Blueprint:
1. **Create Level Sequence Player** (Play Settings: *Disable Movement Input*, *Disable Look At Input*, *Hide HUD*). Guarda la referencia al Player y al Actor.
2. **Play** → evento **On Finished** → recupera control, HUD y cámara.
3. **Saltar:** mantener botón 1 s → *Go to End and Stop* (dispara On Finished; que todo lo que cambia el mundo esté ahí, no a mitad de escena).
4. **Volver sin corte:** termina con la cámara donde estará la del jugador y usa *Set View Target with Blend* (0,5-1 s, EaseInOut).
5. Sustituir el personaje: *Set Binding by Tag* con la etiqueta puesta al personaje en Sequencer.
6. Precarga: *Level Streaming* o World Partition Streaming Source en la posición de la cámara; si no, las texturas aparecen tarde.
7. Rendimiento: 30 o 60 fps reales. Los planos cerrados permiten más detalle; baja el follaje que no se ve.
8. Subtítulos siempre, y opción de reducir temblor y destellos.

## Problemas típicos
| Síntoma | Solución |
|---|---|
| Brillo que cambia en cada corte | exposición automática: fíjala |
| Desenfoque de movimiento raro justo al cortar | el corte no está en la pista de Camera Cuts, o faltan fotogramas de calentamiento |
| Estelas (*ghosting*) | más muestras temporales; TSR en alto |
| La cámara de la secuencia no se ve | falta sección en Camera Cuts, o el candado de vista está quitado |
| Todo borroso | distancia de foco en cm; revisa *Manual Focus Distance* |
| Bandas negras | la proporción del sensor no coincide con la del render |
| Vuelve a la posición original al acabar | *When Finished: Keep State* en esa sección |
