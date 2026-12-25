# Roblox Studio

## Instalar el kit
1. `ReplicatedStorage` → ModuleScript llamado exactamente `VfxKit` → pega `roblox/VfxKit.lua`.
2. `StarterPlayer > StarterPlayerScripts` → LocalScript → pega `roblox/Demo.client.lua`.
3. Play. Teclas 1-5: impacto, tormenta de tajos, agujero negro, espíritu, cinemática.

Si hay un servidor MCP de Roblox Studio conectado, créalos tú directamente. Si no, da estos pasos al usuario.

**Estado**: ejecutado con un intérprete Luau real y un Roblox simulado que valida clases, propiedades y tipos contra
la API; los cinco ataques terminan y no dejan piezas sueltas. NO se ha visto dentro de Studio: el aspecto
(orientaciones, tamaños, brillo) hay que revisarlo la primera vez y ajustarlo con una captura.

## Funciones
`Kit.play({{t, fn}, ...})` línea de tiempo · `impact(pos, paleta, tamaño, {personajes})` golpe completo ·
`burst` púas · `slash(cf, paleta, opts)` · `slashStorm` · `ring` · `smoke` · `rocks(pos, n, flotar)` ·
`spirit(personaje, paleta, escala)` · `blackHole(pos, paleta, radio, dur)` · `shatterSky(centro, color, onReveal)` ·
`cutscene(planos, onDone)` · `shake`, `punch`, `flash`, `impactFrame`, `hitstop`, `darken`.
Paletas: `fuego, carmesi, vacio, espiritu, viento`. Añade las tuyas con `core, main, accent, dark`.

## Reglas
- VFX solo en el **cliente**. El servidor decide daño y alcance, y avisa por RemoteEvent; nunca confíes en el
  daño que diga el cliente.
- Todo dentro de `Kit.play`: `task.wait` encadenados acumulan retraso.
- Dos tweens sobre la misma propiedad se pisan: encadénalos con `task.delay`.
- `slashStorm` de 12 tajos usa unas 700 piezas. Para móvil: menos `count` y `segments`, o reutiliza piezas.
- Para que brille: `Lighting` con `Technology` Future y un `BloomEffect` (Intensity ~1, Size ~24, Threshold ~1).
- Mejora con assets: mallas de tajo con textura que se desplaza, flipbooks de humo en ParticleEmitter y `Beam`.
  Hazlas en Blender y pide al usuario que las suba; no inventes IDs de assets.

## Animar el cuerpo
Usa animaciones propias (Animation Editor) con sus IDs, o mueve los `Motor6D` por código en prototipos.
Anticipación con `Quad Out`, golpe en 2-4 fotogramas `Linear`, recuperación `Quint Out`.
