# Principios de VFX de impacto

## Las 4 fases de un golpe (tiempos orientativos a 60 fps)

| Fase | Duración | Qué ocurre |
|---|---|---|
| Anticipación | 0,2-1,5 s | El cuerpo se recoge, la energía converge HACIA dentro, el mundo se oscurece |
| Vacío | 0,03-0,15 s | Todo se para, desaparece o implosiona. Silencio |
| Golpe | 0,02-0,1 s | Flash casi blanco, púas a tamaño máximo, fotograma de impacto, hitstop, sacudida |
| Disipación | 0,5-2 s | Las púas se afilan y mueren en ~0,3 s; humo, chispas y rocas duran mucho más |

Si un efecto parece flojo, casi siempre falta anticipación o el golpe llega demasiado gradual.
No añadas partículas: acelera el ataque y alarga la espera.

## Capas de un impacto (de atrás a delante)
1. Oscurecer o teñir el mundo
2. Humo bajo a ras de suelo, del color del efecto pero apagado
3. Púas NEGRAS u oscuras
4. Púas de color principal y de acento (longitudes y grosores muy irregulares)
5. Púas crema/blancas, menos y más finas, naciendo del centro
6. Núcleo sobreexpuesto con bloom que llega a tapar al personaje 1-2 fotogramas
7. Arcos finos y trozos negros que salen volando
8. Luz puntual del color del efecto sobre personaje y suelo

## Color
Núcleo casi blanco → color principal saturado → acento que contraste → oscuro.
fuego: crema, naranja, magenta · carmesí: blanco, rosa, granate · vacío: crema, violeta, naranja ·
espíritu: blanco, azul, rojo · viento: blanco, verde menta, verde oscuro.
Una habilidad = una paleta. Cambiar de paleta indica que empieza otra habilidad.

## Cámara
- Púas y tajos deben invadir la cámara y salirse del encuadre.
- Sacudida por "trauma": sube de golpe, efecto = trauma², decae sola en <0,6 s. Nunca constante.
- FOV: +8 a +15 en el golpe y vuelta suave.
- Desenfoque de movimiento al pasar de un ataque a otro: une dos poses sin animar la transición.
- Tras un golpe enorme, plano general quieto: que se vea la escala.

## Personaje
- Pose exagerada y legible en silueta; mantén la pose final 0,3 s o más.
- El arma se mueve en 2-4 fotogramas; lo que se lee es la estela, no la hoja.
- Hitstop 0,06-0,12 s en atacante y víctima, NO en las partículas.

## Bucles (auras)
Todo gira un número ENTERO de vueltas por bucle y todo seno completa ciclos enteros.
Distintas velocidades y sentidos (1, -1, 2) evitan que parezca un objeto rígido.
