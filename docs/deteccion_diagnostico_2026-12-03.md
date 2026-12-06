# Detección: por qué faltaban los ocho del radar

> **Corrección del 2026-12-05.** Los tres «no está en los datos abiertos» de la tabla se buscaron
> con el código mal copiado del radar: `CP CON-SM-28-…-GR-CUSCO-GRTC-1` es `SM-2`,
> `CP CON-SM-11-…-MDCH-C-1` es `SM-1`, y `LP-SM-25-…-CS/GR PUNO-1` es `LP-SM-65`. Con los códigos
> del PDF, los tres están en la base. Recuento vigente en `docs/criterio/evidencia.md` §7.

Medido el 2026-12-03 contra la API de datos abiertos del OECE (`/api/v1/search`), consultada
desde el Chrome de la Mac: el contenedor y la VM del puente no tienen salida a ese dominio.

## Resultado

| Código | Causa | Evidencia de la API |
|---|---|---|
| CP-ABR-4-2026-GRP-PECHP-40600-2 | Tope de 40 páginas | servicios, octubre, **página 46** |
| CP-ABR-51-2026-COMITE-MDM-1 | Tope de 40 páginas | servicios, octubre, **página 49** |
| CP-ABR-7-2026-COM-MDN-1 | Tope de 40 páginas | servicios, noviembre, **página 45** |
| CP CON-SM-11-2026-CS-GRP-1 | Fuera de la ventana | convocada el 2026-09-17 |
| LP-SM-34-2026-GRJ-1 | Fuera de la ventana | convocada el 2026-09-29 |
| CP CON-SM-28-2026-GR-CUSCO-GRTC-1 | No está en los datos abiertos | la búsqueda por código no lo devuelve |
| CP CON-SM-11-2026-MDCH-C-1 | No está en los datos abiertos | ídem |
| LP-SM-25-2026-CS/GR PUNO-1 | No está en los datos abiertos | ídem |

Los cinco que sí están en la API pasan `cumple()`: su tipo está en la lista del criterio y su
objeto contiene SUPERVISION o CONSTRUCCION. Las hipótesis 2 (palabras), 3 (tipos) y 4
(categoría) no explican ninguno.

## Tamaño de cada mes (páginas de 50)

| Mes | services | works | goods |
|---|---|---|---|
| 2026-08 | 56 | 27 | 54 |
| 2026-09 | 56 | 28 | 54 |
| 2026-10 | **58** | 24 | 55 |
| 2026-11 | **49** | 20 | 54 |
| 2026-12 | 3 | 1 | 3 |

Dentro de cada mes la API ordena por la fecha de la última actualización del proceso
(`compiledRelease.date`), de la más antigua a la más reciente. El tope cortaba siempre la cola: los
procesos con movimiento más reciente, como una segunda convocatoria (el «-2» de PECHP).

El mes que filtra la API es el de `tenderPeriod.startDate`. Tres meses calendario cubren entre 62 y
92 días; el prompt pide como mínimo 90.

## Cambio

`core/postulaciones/engine/busqueda.ts`: sin tope de páginas por defecto, y `MESES_DE_BARRIDO` de
3 a 4. Costo: ~190 páginas por corrida a ~10 s cada una en la Mac, unos 30 minutos; es una tarea de
servidor, no de pantalla.

## Lo que queda abierto

Los tres que no aparecen en los datos abiertos no tienen arreglo en el barrido. O todavía no
estaban publicados ahí cuando se armó el radar del 19/11 (el radar los toma del SEACE, que va por
delante), o el buscador de la API no los indexa por su código. Volver a buscarlos por código en
unos días separa una cosa de la otra.
