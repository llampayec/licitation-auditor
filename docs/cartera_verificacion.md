# Etapa 0 — Verificación de la fuente OCDS

**Fecha:** 5 de noviembre de 2026 · **Archivo revisado:** `CARTERA_PROCESOS_30-10-2026_MAQB.xlsx` · **Fuente:** Portal de Contrataciones Abiertas del OECE

## 1. Resumen

La fuente de datos abiertos del OECE identifica sin problema todos los procesos de la cartera y publica de forma confiable su **estado**, sus **datos generales** y los **documentos** que se van emitiendo (absolución de consultas, bases integradas, evaluación, buena pro). Lo que **no publica es el cronograma vigente**: la fecha de presentación de ofertas no aparece en ningún proceso y el periodo de consultas queda con su fecha original aunque la entidad lo prorrogue. Esto obliga a replantear cómo el módulo cumple su primera prioridad, no perder un plazo (ver §7).

| Indicador | Resultado |
|---|---|
| Nomenclaturas en el Excel | 90 (87 distintas: 3 procesos aparecen en dos hojas) |
| Encontradas en la fuente | **87 de 87 (100 %)** — 86 por coincidencia exacta, 1 por coincidencia normalizada |
| Estado del proceso | 87 de 87 |
| Fecha de convocatoria | 87 de 87; coincide con el Excel en 72 de 82 comparables |
| Fin del periodo de consultas | 87 de 87, **pero solo la fecha original**; coincide con el Excel en 17 de 82 |
| Fecha de presentación de ofertas | **0 de 87** |
| Fecha de buena pro (programada) | **0 de 87**; la fecha real se conoce cuando se publica el documento de otorgamiento |
| Frecuencia de actualización | Una vez al día, entre 10:08 y 11:45 a. m. |
| Retraso medido | Un hecho del día D aparece en la fuente el día D+1 hacia las 10:20 a. m. |

## 2. Rutas de la API

Base: `https://contratacionesabiertas.oece.gob.pe/api/v1`. Respuestas en JSON, sin autenticación, según OCDS 1.1.

| Ruta | Uso en el módulo |
|---|---|
| `GET /search?search=<texto>` | Resolver una nomenclatura. Búsqueda de texto completo; devuelve hasta 5 resultados con `compiledRelease.tender.title` (la nomenclatura) y `ocid`. Los parámetros `q`, `text`, `title` y similares se ignoran. |
| `GET /record/{ocid}` | Consulta diaria. Devuelve la entrega compilada (estado vigente) y la lista de entregas con su fecha. |
| `GET /release/{id}` | Una entrega puntual (foto del proceso en una fecha). Útil para reconstruir historia. |
| `GET /records`, `/releases`, `/recordsAfter`, `/releasesAfter` | Listados paginados; no se necesitan para el seguimiento. |

- **OCID:** `ocds-dgv273-seacev3-<n>`. Se guarda en `procesos.ocid` y no cambia.
- **Descargas masivas** (`/descargas`): archivos mensuales en JSON, CSV y Excel con las mismas entregas compiladas, regenerados a diario. Tienen exactamente los mismos campos que la API, así que no cubren ningún vacío; quedan como respaldo si la API cae.
- **Acceso:** el portal responde normalmente desde un navegador y bloquea a los servicios de rastreo automatizado. El servidor de GBO deberá probarse antes de la marcha (ver §8).

## 3. Cobertura por campo

| Dato del módulo | Campo OCDS | Cobertura | Observación |
|---|---|---|---|
| entidad | `tender.procuringEntity.name` | 100 % | |
| objeto | `tender.description` | 100 % | |
| tipo | `tender.procurementMethodDetails` | 100 % | p. ej. «Concurso Público para Consultoría» |
| valor referencial, moneda | `tender.value.amount`, `.currency` | 100 % | |
| estado | `tender.items[].statusDetails` | 100 % | `tender.status` no se publica |
| Convocatoria | `tender.datePublished` | 100 % | |
| Consultas y observaciones | `tender.enquiryPeriod` | 100 % | **Fecha original; no refleja prórrogas** |
| Integración de bases | documento «Bases Integradas» | 43 de 87 | Fecha en que ocurrió, no fecha programada |
| Absolución de consultas | documento `clarifications` | 43 de 87 | Ídem |
| Presentación de ofertas | `tender.tenderPeriod` | **0 %** | `tenderPeriod` repite la fecha de convocatoria en todos los casos |
| Evaluación | documento `evaluationReports` | 13 de 87 | |
| Buena pro | documento `awardNotice`, `awards[]` | 13 de 87 | Solo cuando ya se otorgó |
| Consentimiento / contrato | `statusDetails` + `contracts[]` | 9 / 6 de 87 | |
| Hitos, enmiendas | `tender.milestones`, `tender.amendments` | **0 %** | No se publican |
| comité | — | 0 % | No se publica |
| ficha del SEACE | — | 0 % | Solo enlace genérico al buscador; los documentos sí traen enlace de descarga |

**Comprobación de prórrogas.** En `CP CON-SM-10-2026-MTC/21.-1` se revisó una de cada seis de sus 93 entregas, del 13 de mayo al 22 de octubre: el fin de consultas figura siempre como 22/05/2026, mientras el Excel registra la prórroga al 29/05/2026. La fuente no corrige la fecha en ninguna entrega posterior.

## 4. Estados de la fuente y propuesta de correspondencia

Estados observados en la muestra (por ítem): CONVOCADO 62, NULO 10, CONTRATADO 6, CANCELADO 5, CONSENTIDO 3, RETROTRAIDO_POR_RESOLUCION 3. No se observaron SUSPENDIDO ni DESIERTO.

| Estado fuente | Etapa del módulo | Semáforo |
|---|---|---|
| CONVOCADO | Según documentos publicados: consultas → integración → presentación → evaluación → buena pro otorgada | según plazo |
| RETROTRAIDO_POR_RESOLUCION | Etapa según documentos, con `REACTIVACION` en el historial | según plazo, con verificación manual |
| NULO | NULO, **sin cerrar**: requiere verificación manual | ámbar hasta confirmar |
| CANCELADO | CANCELADO | GRIS |
| CONSENTIDO, CONTRATADO | BUENA_PRO_CONSENTIDA | GRIS |
| DESIERTO | DESIERTO; busca reconvocatoria 60 días | GRIS |
| SUSPENDIDO | SUSPENDIDO (sin cobertura comprobada) | SUSPENDIDO |

El detalle está en `config/estados.json`. Hallazgo importante: en al menos 4 de los 10 procesos NULOS el Excel muestra un cronograma posterior a la nulidad. La nulidad retrotrajo el proceso, se reprogramó con la misma nomenclatura y la fuente sigue mostrando NULO. Por eso NULO no puede cerrar un proceso automáticamente.

## 5. Coincidencia con el Excel

- **Convocatoria:** 72 de 82 coinciden. Las 10 diferencias corresponden a procesos nulos, retrotraídos o cancelados que el equipo siguió con su nuevo cronograma, más un caso con un día de diferencia (`CP CON-SM-42-2026-GRU-GR-C-1`).
- **Fin de consultas:** 17 coinciden exactamente y 15 difieren en un día (el Excel suele anotar el día siguiente al cierre). En los 47 restantes el Excel tiene una fecha posterior por prórroga o reprogramación, y en 3 una anterior. La fuente no recoge ninguno de esos cambios.
- **Integración:** la fecha de publicación de «Bases Integradas» coincide con la fecha anotada por el equipo en los casos revisados (p. ej. 23/09/2026 en `CP CON-SM-10-2026-MTC/21.-1`).
- **No encontrados por coincidencia exacta:** `CP N° 04-2026-CS-GR CUSCO-1`, que en el SEACE es `CP CON-SM-4-2026-CS- GR CUSCO-1`. Se resuelve con la clave normalizada.
- **Duplicados en el Excel** (misma nomenclatura en dos hojas): `CP CON-SM-13-2026-CS/GRP-1` (COLEGIOS filas 26 y 53), `LP-SM-10-2026-GRJ-1` (OBRAS_CARRETERAS y OBRAS_EDUCACION), `LP-SM-1-2026-INABIF-1` (OBRAS_HOSPITALES y OBRAS_EDUCACION).

## 6. Retraso y horario

Se compararon diez procesos con documentos publicados entre el 2 y el 4 de noviembre. En todos los casos el documento publicado el día D, entre las 5:42 p. m. y las 10:29 p. m., apareció en la entrega del día D+1, entre las 10:20 y las 10:22 a. m. La fuente genera una sola entrega diaria por proceso con cambios, entre las 10:08 y las 11:45 a. m.

Consecuencia: una consulta a las 9:00 a. m. lee la foto del día anterior y llega a mostrar hechos con hasta 36 horas de antigüedad. Con una consulta a las 12:00 m. el retraso baja a unas 14 horas. La revisión de la tarde no aporta nada (`revision_tarde = false`). **Aprobado:** la ejecución diaria pasa a las 12:00 m. y el correo a las 12:15 p. m.

## 7. Qué significa para el módulo

La fuente sirve para **saber en qué está cada proceso y enterarse de que algo pasó**: cambio de estado, absolución publicada, bases integradas, buena pro, nulidad o cancelación. No sirve para **conocer las fechas que vienen**, que son justamente las que hacen perder un plazo: presentación de ofertas, nuevas fechas tras una prórroga y buena pro programada.

Propuesta: mantener la fuente OCDS para estado, datos generales y hechos ocurridos, y tratar el cronograma futuro como dato del equipo.

1. Los hitos de consultas, integración, presentación y buena pro se registran como `MANUAL` (al migrar el Excel y al registrar una licitación), editables en la ficha.
2. La ejecución diaria confirma con la fuente lo que ya ocurrió: cuando aparece «Bases Integradas» o el documento de buena pro, el hito pasa a `SEACE/CONFIRMADO` con la fecha real.
3. Cada señal de la fuente que suele venir con un cambio de cronograma (pliego de absolución, bases integradas, retrotraído, nulidad, una entrega nueva sin causa visible) genera el aviso **«Revisar cronograma en el SEACE»** en el tablero y en el correo, dirigido al responsable del proceso.
4. Un hito manual sin confirmar a uno o dos días hábiles de vencer muestra `CONFIRMAR_EN_SEACE`, como ya prevé la especificación.

Con esto el sistema avisa siempre, pero la fecha nueva la anota una persona. La marcha en paralelo debe medir el criterio «detecta el 100 % de los cambios de plazo» como «avisa el 100 % de los cambios de plazo».

### 7.1 Ficha pública del SEACE

Se probó abrir la ficha de selección directamente por su dirección (`fichaSeleccion.xhtml?idSistema=3&ideSeleccionProceso=<id>`), en los dominios `prod2` y `prodapp2`. La página carga, pero sin datos ni cronograma: el SEACE solo los llena después de una búsqueda en el buscador público, que exige código de verificación. Esta vía queda descartada para la consulta automática.

## 8. Vacíos y pendientes

- **Presentación de ofertas y prórrogas:** sin cobertura en la fuente. El cronograma vigente solo está en la ficha del buscador del SEACE, protegida con código de verificación, que el módulo no debe usar.
- **Comité:** sin cobertura; queda como dato del equipo.
- **SUSPENDIDO y DESIERTO:** no observados; el mapeo se confirmará en la marcha en paralelo.
- **Acceso desde el servidor:** el portal rechaza algunos accesos automatizados. Hay que confirmar que el servidor de GBO puede consultarlo antes de la marcha en paralelo, con `node scripts/cartera-verificar.mjs`, que además graba las respuestas reales en `tests/cartera/fixtures/ocds/`.
- **Respuestas grabadas:** la verificación se hizo desde un navegador. Los archivos de prueba se generan al ejecutar ese script desde un equipo con acceso directo.

## 9. Archivos de esta etapa

- `docs/cartera_nomenclaturas.json` — las 87 nomenclaturas con su hoja y fila de origen.
- `config/estados.json` — correspondencia de estados propuesta.
- `scripts/cartera-verificar.mjs` — repite esta verificación y graba las respuestas reales.
- `docs/decisiones.md` — decisiones técnicas registradas.
