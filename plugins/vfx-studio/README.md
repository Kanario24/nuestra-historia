# vfx-studio

Plugin para Claude con tres skills:

- **vfx-studio**: auras y VFX estilo anime en Blender, combate en Roblox y sonido sincronizado.
- **modelado-3d-blender**: props, armas, criaturas y escenarios, listos para exportar a Unreal, Roblox o web.
- **cinematicas-ue5**: guion de planos, previsualización y montaje automático en Unreal Engine 5.

![Modelos y pueblo por etapas](ejemplos-3d.jpg)
![Las seis auras](ejemplos.jpg)

## Usarlo en el ordenador

En Claude Code:

```
/plugin marketplace add https://github.com/Kanario24/nuestra-historia.git#claude/clever-franklin-f4xqg8
/plugin install vfx-studio@nuestra-historia
```

Si ya lo tenías: `/plugin marketplace update nuestra-historia` y después `/plugin update vfx-studio@nuestra-historia`.

Después pide, por ejemplo: «modela un hacha vikinga para Unreal» o «hazme la cinemática de aparición de un jefe».

Necesita Blender 4.2+, ffmpeg y Python con numpy; para cinemáticas, Unreal Engine 5.4+.

Los scripts de Unreal se han probado contra un simulador hecho con la documentación oficial, todavía no dentro del editor.
