# Sonido para VFX

Claude no oye: **mide**. `scripts/sfx.py` convierte una receta JSON en capas, las mezcla, ajusta la sonoridad,
limita el pico real, comprueba que cada golpe cae en su sitio y lo une al vídeo.

1. Saca los tiempos con `hoja.py`: aproxima con la hoja entera y afina con zoom hasta el fotograma.
2. Pregunta como mucho dos cosas: estilo (anime exagerado / cine-videojuego / realista) y si quieren ambiente o música.
3. Escribe la receta. `t` = fotograma del GOLPE; `slash` y `whoosh` empiezan solos antes, y `charge` TERMINA en `t`.
4. Ejecuta y lee la medida. `REVISAR` = más de 20 ms de desfase.

Tipos: `impact, slash, whoosh, charge, explosion, shatter, shimmer, thunder, blackhole`. Campos: `size`, `gain_db`, `pan`.
Un impacto son 6 capas: transitorio (agudo, 0-40 ms), cuerpo (190→48 Hz), sub, crunch, cola y escombros.

## Que suene caro
- Mezcla **grabaciones reales** con síntesis: `layers` con `gen: "sample"`. Solo sonidos con licencia válida (CC0 o
  propios); apunta la fuente. La síntesis sola suena a arcade.
- Deja 50-150 ms de casi silencio antes del golpe grande.
- No pongas todo al máximo: un golpe principal y el resto 4-8 dB por debajo.
- Varía `size`, `pan` y `seed` entre golpes repetidos.
- Sonoridad: -14 LUFS sirve para casi todo; hasta -10 si buscan pegada, con pico real ≤ -1 dBTP.

Que los números estén bien no garantiza que guste: pide siempre al usuario que lo escuche.
