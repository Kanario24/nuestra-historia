# Topología y técnica

## Reglas de malla
- **Quads** en lo que se deforma o lleva subdivisión. En un prop rígido los n-gons planos valen, pero triangula antes de hacer *bake* (así Blender y el motor triangulan igual).
- Malla cerrada, sin caras dobles ni interiores, normales hacia fuera. `check()` lo mide todo.
- Aplica escala (`Ctrl+A`) antes de biselar, exportar o usar física. Con escala sin aplicar, el bisel sale deformado.
- El detalle se gasta en la **silueta**. Lo que no cambia la silueta va al mapa de normales.
- Articulaciones: 3 anillos de aristas como mínimo (codo, rodilla); más separados por fuera que por dentro. Bucles concéntricos en ojos y boca. Los polos de 5 aristas, lejos de donde dobla.

## Hard surface
Orden: volúmenes → booleanas → bisel → sombreado. Nunca bisel antes de la booleana.
- Bisel de 2-3 segmentos con *harden normals* y límite por ángulo (30-40°): `bevel_mod`. Ancho real: metal mecanizado 0,5-2 mm, madera 3-6 mm, piedra 1-3 cm.
- Sombra rara en una cara plana tras la booleana: falta sombreado por ángulo o normales ponderadas; no lo tapes con más polígonos.
- Subdivisión: aristas de apoyo cerca de la esquina; más cerca = más dura.
- Simetría: modela la mitad con *Mirror* (clipping activado) y rompe la simetría al final con desgaste.

## Orgánico
Bloqueo con esferas/*metaballs* o *Skin* → *voxel remesh* → esculpido (de grande a pequeño) → retopología (a mano sobre la escultura, o QuadriFlow para cosas que no se animan) → UV → bake. Un script llega bien hasta criaturas simples y estilizadas; el esculpido fino es manual.

## Vóxel y bloques
- Diseña con formas (elipsoides, arcos) y convierte a celdas, como `criatura()`; colocar cubo a cubo sale tieso.
- Un material principal con 2 tonos mezclados al azar, 1 acento metálico y 1 emisivo. Más colores ensucian.
- Mallas separadas por hueso (cabeza, patas, alas) si se va a animar.
- Dos cubos que se tocan solo por una arista rompen la malla: `voxels()` rellena esos huecos.

## UV y texturas
- Costuras en aristas vivas u ocultas; en toda arista viva hace falta costura con separación si hay bake de normales.
- Densidad uniforme: 512 px/m en entorno, 1024 px/m en lo que se ve cerca (tercera persona).
- Margen entre islas: 8 px a 1K, 16 px a 2K. Islas rectas alineadas a los ejes.
- **Los materiales procedurales no viajan** en FBX/GLB: solo colores y valores fijos. Para llevarlos, haz *bake* en Cycles: Base Color (tipo Diffuse, solo Color), Roughness, Normal y Metallic (por Emission). Datos (Normal/Roughness/Metallic) en *Non-Color*. En Unreal, el canal verde de Normal va invertido (DirectX): activa *Flip Green Channel* al importar.

## Presupuestos orientativos (triángulos)
| | Móvil/Roblox | PC/consola sin Nanite |
|---|---|---|
| Prop pequeño | 200-1.000 | 1.000-5.000 |
| Prop principal / arma | 2.000-5.000 | 10.000-40.000 |
| Personaje | 5.000-10.000 | 40.000-100.000 |
| Edificio | 2.000-10.000 | 20.000-80.000 modular |

Más importante que los triángulos: pocos **materiales por malla** (cada uno es una llamada de dibujo). Con Nanite el número de triángulos casi no importa en objetos opacos; sí importan materiales y translucidez.

## Exportar
`export(o, carpeta)` crea `SM_X.fbx` (con colisión `UCX_SM_X_01`), `SM_X_LOD1/2.fbx` y `SM_X.glb`.

- **Unreal:** 1 m de Blender = 100 cm. Prefijos `SM_`, `SK_`, `M_`, `MI_`, `T_`. Colisión `UCX_<nombre exacto>_NN`, siempre convexa: un arco o una silla necesita varias. Importa con `cinematicas-ue5/scripts/ue_importar.py`. Origen donde se apoya el objeto; en puertas, en la bisagra.
- **Roblox:** el importador 3D admite FBX/GLB/OBJ. Límite de 20.000 triángulos por malla: divide lo que pase. Una malla = un material; separa por materiales (`P` → *By Material*) o haz bake a una textura. Revisa la escala tras importar (1 stud ≈ 0,28 m).
- **Web:** GLB. Con Draco/meshopt y texturas de 1K, por debajo de 5 MB.

## Errores típicos
| Síntoma | Causa |
|---|---|
| Caras negras o invisibles en el motor | normales hacia dentro o escala negativa |
| Parpadeo entre superficies | caras coplanares: sepáralas 1-2 mm |
| Bisel que no aparece o se cruza | escala sin aplicar, o ancho mayor que la pieza |
| Booleana vacía | malla abierta o caras coincidentes: mueve el cortador un poco |
| 100 veces más grande/pequeño en Unreal | se cambió *Unit Scale* o las opciones de escala del FBX |
| Costura visible en normales | falta margen, o suavizado y costuras no coinciden |
