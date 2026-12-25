# Blender

`scripts/blender_aura.py` crea la escena entera desde cero, sin assets. Opciones: `--theme`, `--seconds`, `--fps`,
`--size 1080x1920`, `--still N` (un fotograma), `--blend x.blend`, `--no-character`, `--engine eevee|cycles`.

- **EEVEE** necesita GPU y es lo normal en un ordenador de sobremesa. Sin GPU usa `--engine cycles --samples 16`.
- Prueba SIEMPRE con `--still` a tamaño pequeño, mira el PNG y ajusta antes de renderizar el vídeo.
- Probado con Cycles en Blender 4.5 y 5.3. EEVEE no se pudo probar (no había GPU): si se ve distinto, ajusta
  las intensidades de `glow()` o el bloom.

## Crear un tema nuevo
Copia un `theme_*`: la función crea objetos y devuelve el color de ambiente (r, g, b). Se registra solo por el nombre.
Receta: `magic_circle` + icono detrás (y ≈ 1,5-2) + algo que orbite + `floaters` + `sparks`.
El personaje ocupa z 0-2,06 y mira a -Y, donde está la cámara.

Piezas: `lines` (curvas brillantes), `disc`, `ball`, `box`, `dots` (miles de partículas en una malla), `leaf_mesh`
(pétalo/pluma/garra), `star(r, n, k)`, `runes`, `beams`, `rig`. Movimiento: `spin(o, vueltas)`, `bob`, `rise`.

## Trampas ya resueltas
- Animar con **drivers** (`frame*…`) evita la API de fcurves, que cambió en 5.x, y garantiza el bucle.
- El compositor cambió en 5.x (`compositing_node_group`): ver `bloom()`.
- `view_transform = "Standard"`: AgX y Filmic apagan los neones.
- Color emisivo muy fuerte = blanco. Para que se vea el COLOR, intensidad 1-3; solo los núcleos a 4-6.
- Pétalos o plumas del mismo color se funden en una mancha: añade borde brillante y cuerpo oscuro.
- Degradado suave sin texturas: muchas capas transparentes finas; sube `transparent_max_bounces`.

## Con Blender abierto
Si hay un MCP de Blender conectado, úsalo para iterar viendo la ventana. Si no, línea de comandos.
Un ataque animado (no bucle) se hace igual, pero con keyframes y los tiempos de `principios-vfx.md`.
