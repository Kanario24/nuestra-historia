---
name: vfx-studio
description: Crea animaciones y efectos visuales (VFX) estilo anime/videojuego. Úsala cuando pidan una animación, un aura, un ataque, tajos de katana, un impacto o explosión, un agujero negro, un avatar espiritual, una cinemática o cutscene, VFX para Roblox Studio, Blender o Unreal, ponerle efectos de sonido (SFX) a un clip, o "algo como los vídeos de TikTok de Claude + Blender/Roblox". También si pasan un vídeo de VFX como referencia para imitar su estilo.
---

# VFX Studio

Guía y herramientas sacadas de analizar vídeos de VFX hechos con Claude, elegidos por el usuario
como referencia del nivel que quiere. Habla con el usuario en español y sin jerga innecesaria.

## Elige la vía

| Piden | Vía | Empieza por |
|---|---|---|
| Aura / personaje con círculo mágico, bucle para TikTok | Blender | `scripts/blender_aura.py`, `references/blender.md` |
| Ataque, habilidad o cinemática jugable | Roblox Studio | `roblox/VfxKit.lua`, `references/roblox.md` |
| Sonido para un clip | Python | `scripts/sfx.py`, `references/sonido.md` |
| Cinemática de juego en Unreal Engine 5 | Skill `cinematicas-ue5` de este plugin | su `SKILL.md` |
| Modelo 3D, arma, criatura, escenario | Skill `modelado-3d-blender` de este plugin | su `SKILL.md` |
| Niagara en el editor de Unreal | Skill y MCP de Unreal si están instalados | los principios de abajo |
| Dibujos 2D con música | Skill `animation-studio` si está instalada | — |

Si no dicen el motor: con Roblox/juego → Roblox; para un vídeo → Blender. No preguntes más de lo necesario.
Antes de diseñar un ataque o una cinemática, lee `references/principios-vfx.md`. Para imitar una
referencia concreta ("como el del reloj", "lo de romper el cielo"), lee `references/videos-analizados.md`.

## Flujo de trabajo

1. **Mira la referencia**, si la hay: `python scripts/hoja.py clip.mp4 hoja.jpg` y lee la imagen; luego
   zoom con `--start/--dur` en cada golpe. Un fotograma por segundo NO basta: un impacto dura 0,1-0,4 s.
2. **Escribe la hoja de tiempos** antes que el código: segundo, qué pasa, capas, cámara, sonido.
3. **Construye por capas** y comprueba cada una.
4. **Renderiza y MIRA** fotogramas del golpe, del justo antes y del justo después. Corrige y repite.
   No des por bueno nada que no hayas visto. En Roblox, si no tienes captura, pide una al usuario.
5. **Sonido** con los mismos tiempos de la hoja. No lo oyes: mide.
6. Entrega el archivo final y di qué has comprobado y qué no.

## Reglas que más se notan

- **Contraste de velocidad**: anticipación lenta, golpe en 1-3 fotogramas, disipación larga.
- **Fondo oscuro, personaje gris neutro, 2-3 colores saturados + núcleo casi blanco.**
- **Puntas afiladas**: toda púa, tajo o rayo se estrecha hasta cero. Nada de rectángulos.
- **También formas negras** entre las brillantes: dan profundidad y estilo manga.
- **Lo rápido deja algo lento**: humo, chispas o rocas que siguen 1-2 s después del golpe.
- **Un momento de vacío** antes del golpe grande (negro, silencio o implosión).
- **Original**: inspírate en ritmo y técnica; no copies personajes, marcas ni el vídeo de otro creador.

## Comandos

```bash
# Aura (temas: loto, reloj, torii, galaxia, angel, sombra)
blender -b -P scripts/blender_aura.py -- --theme angel --still 30 --size 540x960 --out prueba.png
blender -b -P scripts/blender_aura.py -- --theme angel --out angel.mp4

# Sonido
python scripts/sfx.py --types
python scripts/sfx.py scripts/receta_ejemplo.json --video clip.mp4 --out final.mp4
```
Las rutas son relativas a la carpeta de esta skill. En Windows, Blender suele estar en
`C:\Program Files\Blender Foundation\Blender X.Y\blender.exe` y Python puede llamarse `py`.
Requisitos: Blender 4.2+, ffmpeg, Python 3.10+ con numpy. Si falta algo, dilo y pide permiso para instalarlo.
