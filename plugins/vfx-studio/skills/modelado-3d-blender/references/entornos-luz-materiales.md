# Entornos, materiales y luz

Método completo en `ejemplos.py → aldea()`, por etapas. Renderiza al final de **cada** etapa: si el bloqueo gris no funciona, no sigas.

## Composición (se decide en gris)
1. **Pon la cámara primero** y construye para ella. Lo que no se ve no se modela.
2. Un punto focal (iglesia, castillo, portal), en un tercio, con el mayor contraste.
3. Líneas que llevan a él: camino, río, valla, fila de luces.
4. Tres planos: primer término oscuro que enmarca, medio con la acción, fondo claro y desaturado.
5. Escala: algo de tamaño conocido (puerta, persona, farola) en cada plano.
6. Grupos impares y separación irregular. Nada a distancias iguales; gira y escala cada copia.

## Escenas grandes
- Modela 3-5 variantes y usa instancias (`instance`). 1.500 pinos cuestan como 3.
- Terreno: ruido fractal + reglas (el río aplana la orilla, la pendiente sube hacia las montañas), más denso junto a la cámara.
- Material por regla, no a mano: roca donde la pendiente es fuerte, hierba en lo llano.
- Reparto por exclusión: nada de árboles en camino, casas ni río.
- Detalle fino solo cerca: hierba, juntas entre losas, piedras de orilla.

## Materiales que parecen reales
- **La rugosidad manda** más que el color, y debe variar en la superficie.
- Color base sin luces ni sombras pintadas; valores entre 0,02 y 0,8. Metal: `metal` = 0 o 1.
- Tres escalas de variación: grande (zonas), media (manchas), pequeña (grano).
- La veta sigue la pieza: `stretch=(1, 9, 9)` estira el ruido a lo largo de X.
- Mojado = más oscuro + rugosidad 0,1-0,3. Es lo que hace que un camino refleje las farolas.
- Desgaste donde se toca: aristas claras, huecos con suciedad.

| Material | rough | metal |
|---|---|---|
| Acero pulido | 0,15-0,3 | 1 |
| Hierro forjado | 0,4-0,6 | 1 |
| Madera barnizada / seca | 0,35 / 0,75 | 0 |
| Piedra | 0,6-0,9 | 0 |
| Cuero | 0,5-0,7 | 0 |
| Plástico | 0,3-0,5 | 0 |

## Luz
- **Producto/prop:** 3 luces (`studio`): principal grande y cálida a 45°, relleno 1/4 de intensidad y más frío, contra por detrás para separar la silueta. El metal refleja lo que le rodea: necesita paneles grandes de luz, no puntos.
- **Entorno:** una idea clara. Frío general + pocos cálidos (ventanas, farolas) atrae la vista a lo cálido.
- Hora dorada: sol a 5-15°, sombras largas. Mediodía: plano, evítalo.
- Ventanas: que estén apagadas un 40 %; todas encendidas parece un panel.
- `AgX` como transformación de vista. Ajusta la **exposición** antes que cada luz.

## Atmósfera (lo último)
- Niebla por distancia dentro del material (`FOG`): sin ruido y barata. Activa `FOG` **antes** de crear materiales.
- Jirones: planos con ruido y borde degradado, pegados a la ladera.
- Volumétrica real solo para rayos de luz: es cara y ruidosa.

## Lista para mirar el render
¿Se reconoce en pequeño? ¿Adónde va el ojo primero? ¿Hay algo que flota o se hunde? ¿Repeticiones evidentes? ¿Negros o blancos quemados? ¿Todas las aristas captan brillo? ¿La escala es creíble? Corrige lo peor y vuelve a renderizar; tres vueltas valen más que una perfecta.
