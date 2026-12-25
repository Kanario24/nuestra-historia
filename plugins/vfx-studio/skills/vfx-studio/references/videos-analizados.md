# Vídeos de referencia analizados

Descripción de técnica y ritmo, sacada de los fotogramas. El audio no se pudo transcribir;
lo que aquí se dice del sonido sale del texto en pantalla del vídeo 4.

## 1. Cadena de ataques con katana (@moldr.dev, ~17 s)
Muñeco de bloques gris de espaldas, suelo de cuadros azul noche, cámara baja casi fija.
- **0,0-1,2 s, salto de fuego**: pose de carga → columna de púas naranja/magenta desde el suelo y salto →
  estallido radial que tapa al personaje (~2 fotogramas) → púas muertas en ~0,3 s, humo rojizo y trozos negros.
- **1,3-3 s, tormenta de tajos**: barrido borroso como transición; los arcos blancos con borde rosa se
  ACUMULAN en el aire ~1 s mientras envaina, y se rompen todos a la vez.
- **4-6 s, corte dorado**: lo contrario, una sola línea finísima. El minimalismo da ritmo tras el caos.
  Luego brota un cristal de lava diagonal.
- **7-9 s, agujero negro**: giro con anillos violeta → esfera negra con borde ardiente, disco horizontal y
  brazos en espiral; el suelo se parte y flota ~1 s → la esfera ENCOGE → explosión crema/violeta enorme.
- **10-12 s, avatar espiritual**: doble azul translúcido, gigante, con borde brillante, que copia los golpes;
  cada puño suelta un impacto blanco/rojo/azul.
- **13-16 s, viento**: cintas verde menta en espiral con giro del cuerpo entero.

En el kit: `burst`, `slashStorm`, `blackHole`, `spirit`, `impact`.

## 2. Cinemática de la luna (@avuzo, ~14 s, Roblox)
1. Día normal; el protagonista señala. Tajo NEGRO con filo blanco que cruza el cielo entero.
2. (~1,5 s) Desde el tajo salen grietas; el cielo entero son placas triangulares con líneas oscuras.
3. (~2-3 s) Las placas caen y detrás hay noche, estrellas y una luna enorme. El escenario cambió sin corte.
4. Sube hasta la luna; plano con destello en la punta de la espada; la parte (línea de lava en la grieta).
5. Superficie con grietas rojas; contraplano de la víctima, pequeña, viendo caer la luna en llamas.
6. Impacto: pared de fuego, trozos de luna, humo rojo que cubre todo.
7. Sale andando del humo hacia la cámara, con la explosión detrás.

Lección: **cada plano tiene una sola idea** y la escala crece siempre. El contraplano de la víctima vende el tamaño.
En el kit: `slash` + `shatterSky` + `cutscene`.

## 3. Auras en bucle (@myre.vfx, ~31 s, Claude + Blender)
Seis temas de ~5 s con la MISMA composición: muñeco gris centrado, círculo mágico en el suelo, elemento
icónico detrás, objetos orbitando, partículas, suelo reflectante y vaivén de cámara.
loto (verde) · reloj y engranajes (cian) · torii, eclipse y espadas (rojo) · galaxia (azul/oro) ·
ángel con alas y pilar de luz (oro) · clones de sombra y rayos (magenta).

Lección: **plantilla fija + un tema con icono reconocible + un solo color**. Así se hace una serie.
Los seis están en `scripts/blender_aura.py`.

## 4. Sonido para un VFX (@lokio289, ~25 s; VFX de Park Hyun-jun en Unreal Niagara)
Enseña su proceso con una skill propia: clip sin sonido → estudiar fotograma a fotograma → entrevista
(estilo, ambiente) → concepto y hoja de golpes → elegir y medir fuentes → receta, render, medir, corregir.
- 149 capas: 130 grabaciones reales + 19 sintetizadas.
- Cada capa es código: nombre, papel, tiempo, ganancia, fuente y cadena de efectos.
- Cada golpe en su fotograma. "Claude no puede oír, así que mide": sonoridad, pico real, comprobaciones.

`scripts/sfx.py` es una versión propia y más pequeña de esa idea.

## 5. Ritual del reloj (@klerbuildsai, ~20 s, Roblox)
Día normal → el suelo se abre con círculos dorados → el mundo entero pasa a rojo oscuro con rocas flotando →
plano general, personaje diminuto → engranajes dorados gigantes se ensamblan pieza a pieza → las agujas giran y
la cámara se acerca → **corte a NEGRO con una sola línea de luz (~1,5 s)** → el reloj se rompe y sale energía azul
(color opuesto al dorado) → vuelve el día, queda un resto dorado que se deshace.

Lección: construir despacio, vaciar, romper con el color contrario y devolver el mundo a la normalidad.
