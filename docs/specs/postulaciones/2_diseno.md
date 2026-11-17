# Seguimiento de postulaciones — Diseño

**Estado:** borrador para aprobación · 09/11/2026
**Requisitos:** `1_requisitos.md` (los códigos R… remiten a ese documento).
**Siguiente documento:** `3_tareas.md`.

## 1. Enfoque

El módulo se monta sobre la cartera existente, con las mismas reglas: SQLite con migraciones numeradas, historial de solo agregar, días hábiles con feriados nacionales, propiedad de los campos (lo que pone el sistema no lo pisa una persona sin dejar rastro) y todo el SQL de lectura en un archivo de consultas.

La idea central del diseño es que **la mayor parte del avance se registra sola**. Las decisiones que el equipo ya toma en la cartera (Participar, Descartado, Presentado) y el resultado de la buena pro que llega del OECE mueven los pasos 2, 6, 7 y 8 sin que nadie toque la pestaña Postulaciones, y el paso 1 lo hace el propio sistema con la búsqueda diaria. El equipo solo marca a mano lo que nadie más sabe: cuándo quedó lista la coordinación con el cliente postor, cuándo terminó la propuesta técnica, cuándo terminó la económica y los puntos de control de cada una. Así el registro existe aunque el equipo no tenga el hábito de llevarlo, que es la condición actual de GBO.

La búsqueda de oportunidades se suma a la ejecución diaria que ya consulta al OECE por la cartera: misma hora, mismo candado, mismo cliente OCDS y mismo correo de resumen. Una convocatoria encontrada no entra a la cartera hasta que alguien decide postular; mientras tanto vive en la bandeja «Oportunidades», y todo lo decidido ahí queda guardado.

## 2. Modelo de datos (migración `005_postulaciones.sql`)

### 2.0 `criterios_busqueda` y `oportunidades` (R0)

`criterios_busqueda` — una fila por criterio (configuración):

| Columna | Tipo | Nota |
|---|---|---|
| `id` | INTEGER PK | |
| `nombre` | TEXT | «Supervisión de hospitales» |
| `linea` | TEXT | Línea de la cartera que se sugiere al postular |
| `tipos` | TEXT | JSON con los tipos de procedimiento admitidos (concurso público de consultoría, licitación pública…) |
| `incluir` | TEXT | JSON con palabras del objeto; basta una (se comparan sin tildes ni mayúsculas) |
| `excluir` | TEXT | JSON con palabras que descartan la convocatoria aunque tenga las de `incluir` |
| `valor_min`, `valor_max` | REAL | Valor referencial en soles; NULL = sin límite |
| `regiones` | TEXT | JSON con departamentos; NULL = todo el país |
| `activo` | INTEGER | |

`oportunidades` — una fila por convocatoria encontrada:

| Columna | Tipo | Nota |
|---|---|---|
| `id` | TEXT PK | `OPO-0001` |
| `ocid` | TEXT UNIQUE | Evita repetir una convocatoria (R0.4) |
| `nomenclatura`, `entidad`, `objeto`, `tipo`, `region` | TEXT | De los datos abiertos |
| `valor_referencial`, `moneda` | REAL, TEXT | |
| `publicada_en` | TEXT | Fecha de la convocatoria (inicio del paso 1) |
| `detectada_en` | TEXT | Momento en que la búsqueda la encontró (fin del paso 1) |
| `presentacion` | TEXT | Si la fuente la trae; si no, se completa al pasar a la cartera |
| `criterio_id` | INTEGER → `criterios_busqueda.id` | Criterio que la encontró |
| `estado` | TEXT | `NUEVA`, `EVALUANDO`, `POSTULAR`, `DESCARTADA` |
| `motivo_descarte` | TEXT | Lista de R0.5 |
| `nota` | TEXT | |
| `decidida_en`, `decidida_por` | TEXT | |
| `proceso_id` | TEXT → `procesos.id` | Se llena al postular (R0.6) |

Las oportunidades descartadas no se borran nunca (R0.9).

### 2.1 `pasos_catalogo` — los 12 pasos (configuración)

| Columna | Tipo | Nota |
|---|---|---|
| `numero` | INTEGER PK | 1 a 12 |
| `nombre` | TEXT | «Propuesta técnica» |
| `responsable_propuesto` | TEXT | «Mónica»; «Por definir» si no hay (R3.1, R3.3) |
| `condicion` | TEXT | `SIEMPRE`, `POSTULA`, `PRESENTADA`, `GANADA`, `GANADA_A`, `GANADA_B` |
| `puntos_control` | TEXT | JSON con los nombres de los puntos de control (R4) |

Se llena en la migración con la tabla de la sección 4 de los requisitos. Se edita desde Configuración.

### 2.2 `postulaciones` — una por proceso (R1)

| Columna | Tipo | Nota |
|---|---|---|
| `id` | TEXT PK | `POS-0001` |
| `proceso_id` | TEXT UNIQUE → `procesos.id` | |
| `oportunidad_id` | TEXT → `oportunidades.id` | NULL si el proceso se registró a mano (R0.10) |
| `cliente_postor` | TEXT | Tong, MJIPM, Tiang Yu, BICC u otro (R1.5) |
| `modalidad` | TEXT | `A`, `B` o NULL (R1.5) |
| `situacion` | TEXT | `EVALUANDO`, `EN_PREPARACION`, `PRESENTADA`, `GANADA`, `NO_GANADA`, `NO_POSTULADA`, `CERRADA` |
| `resultado` | TEXT | `GANO`, `NO_GANO`, `DESCALIFICADO_ERROR_FORMAL`, `DESIERTO`, `NULO` o NULL (R2.6, R2.7) |
| `resultado_fuente` | TEXT | `SEACE` o `MANUAL` |
| `resultado_nota` | TEXT | Motivo de la descalificación |
| `monto_adjudicado` | REAL | De la buena pro |
| `decidida_en` | TEXT | Fin del paso 2; define antes/después (R6.1) |
| `reconstruida` | INTEGER | 1 si se cargó con fechas aproximadas (R6.3) |
| `creado_en`, `actualizado_en` | TEXT | |

*Antes/después* no se guarda: se calcula comparando `decidida_en` con la fecha de corte de `configuracion` (clave `postulacion_fecha_corte`, valor inicial `2026-11-10`). Al cambiar la fecha, la clasificación cambia sola (R6.2).

### 2.3 `pasos_postulacion` — 12 filas por postulación (R2)

| Columna | Tipo | Nota |
|---|---|---|
| `id` | INTEGER PK | |
| `postulacion_id` | TEXT → `postulaciones.id` | |
| `numero` | INTEGER → `pasos_catalogo.numero` | UNIQUE con `postulacion_id` |
| `estado` | TEXT | `PENDIENTE`, `EN_CURSO`, `TERMINADO`, `NO_APLICA` (R2.1) |
| `responsable_id` | TEXT → `users.id` | NULL = se muestra el responsable propuesto (R3.2) |
| `inicio`, `fin` | TEXT | ISO con hora, en UTC; se muestran en hora de Lima |
| `origen_inicio`, `origen_fin` | TEXT | `SISTEMA` (transición automática), `EQUIPO` (clic), `CORRECCION`, `RECONSTRUIDO` |

### 2.4 `puntos_control` — marcas dentro de un paso (R4)

| Columna | Tipo | Nota |
|---|---|---|
| `id` | INTEGER PK | |
| `paso_id` | INTEGER → `pasos_postulacion.id` | |
| `orden` | INTEGER | Posición en `pasos_catalogo.puntos_control` |
| `marcado_en` | TEXT | |
| `marcado_por` | TEXT → `users.id` | |

### 2.5 Historial

Se reutiliza la tabla `historial` de la cartera con `proceso_id` del proceso y `tipo` nuevos: `PASO_INICIO`, `PASO_FIN`, `PASO_CORRECCION` (con el motivo en `valor_nuevo`), `PASO_RESPONSABLE`, `PUNTO_CONTROL`, `RESULTADO`. El historial de una postulación aparece así en la ficha de la cartera y en la de la postulación, y sigue siendo de solo agregar (R8.4).

## 3. Lógica

Todo vive en `core/postulaciones/`, separado de la cartera y llamado desde ella.

### 3.0 Búsqueda diaria (`engine/busqueda.ts`) — R0.1 a R0.4

1. **Traer** las convocatorias publicadas desde la última búsqueda exitosa (con un día de solapamiento para no perder las publicadas tarde). El mecanismo exacto de consulta a los datos abiertos —filtro por fecha en `/search` o recorrido de los registros recientes— se fija con la verificación V1, que también mide el retraso.
2. **Filtrar** cada convocatoria contra los criterios activos: tipo admitido, al menos una palabra de `incluir` en el objeto, ninguna de `excluir`, valor dentro del rango y región admitida. Las palabras se comparan sin tildes ni mayúsculas. Una convocatoria que cumple varios criterios se guarda una vez, con el primero.
3. **Descartar repetidas:** si el `ocid` ya está en `oportunidades` o la nomenclatura ya está en `procesos`, no se agrega.
4. **Guardar** las nuevas con estado `NUEVA` y crear su postulación con los pasos 1 y 2 según R1.1.
5. **Registrar** en la ejecución cuántas convocatorias se revisaron y cuántas oportunidades nuevas hubo, para el correo diario (R0.8).

Si la consulta al OECE falla, la ejecución lo registra como en la cartera y la siguiente búsqueda cubre el periodo perdido, porque parte de la última búsqueda *exitosa*.

### 3.0.1 Decidir una oportunidad (`engine/oportunidades.ts`) — R0.5 a R0.7

- **Postular:** crea el proceso en la cartera con `crearProceso` (origen SEACE, línea del criterio, decisión «Participar»), enlaza `oportunidades.proceso_id` y `postulaciones.proceso_id`, y deja que la ejecución diaria siguiente traiga su cronograma y lo marque para revisar la ficha, como cualquier proceso nuevo.
- **Descartar:** exige motivo; cierra el paso 2 y deja la postulación como *No postulada*.
- **Evaluando:** solo cambia el estado; el paso 2 sigue corriendo.

### 3.1 Transiciones automáticas (`engine/transiciones.ts`)

Una sola función, `sincronizarPostulacion(db, procesoId, ahora, autor)`, deja la postulación coherente con el proceso. Se llama:
- al crear un proceso (`crearProceso`),
- al cambiar la decisión (`editarEquipo`, campo `decision`),
- al terminar la ejecución diaria del OECE (`run.ts`, después de `recalcular`).

| Situación del proceso | Efecto (solo si el paso aún no tiene esa marca) | Req. |
|---|---|---|
| La búsqueda detecta una oportunidad | Paso 1 de `publicada_en` a `detectada_en`; paso 2 en curso | R1.1 |
| Proceso registrado a mano en la cartera | Paso 1 terminado en `procesos.creado_en`; paso 2 en curso | R1.1, R0.10 |
| Oportunidad → Postular, o decisión → Participar | Paso 2 terminado; `decidida_en` = ahora; pasos 3, 4 y 5 en curso | R1.2 |
| Oportunidad → Descartar, o decisión → Descartado | Paso 2 terminado; situación `NO_POSTULADA`; pasos 3 a 12 «No aplica» | R1.3 |
| Decisión → Presentado | Paso 6 terminado (y 3, 4, 5 si seguían abiertos, con origen `SISTEMA`); paso 7 en curso | R2.5 |
| Buena pro del OECE a favor del cliente postor | Situación `GANADA`; paso 8 en curso; pasos 9 a 11 según la modalidad | R2.6 |
| Buena pro a otro postor, desierto o nulo | Paso 7 terminado; situación `NO_GANADA`; pasos 8 a 12 «No aplica» | R2.6 |

Reglas de seguridad:
- **Una transición automática nunca pisa una marca hecha por una persona.** Si Mónica terminó el paso 4 el martes, la decisión «Presentado» del jueves no le cambia la fecha.
- **Volver atrás no borra.** Si alguien devuelve la decisión de «Descartado» a «Evaluando», los pasos pasan a «Pendiente» y el historial conserva lo anterior.
- **El paso 6 se abre solo** cuando terminan los pasos 4 y 5, porque el control de calidad necesita las dos propuestas.

### 3.2 Resultado de la buena pro

Los datos abiertos publican al ganador después de la buena pro, pero los consorcios aparecen sin los RUC de sus integrantes. Por eso:
- Si el ganador es una empresa cuyo RUC está en la lista de clientes postores (configuración, clave `postulacion_ruc_clientes`), el resultado se registra solo como `GANO`, con fuente `SEACE`.
- Si el ganador es un consorcio, o si el ganador no es el cliente, el sistema marca la postulación como *resultado por confirmar* y muestra el nombre publicado. Una persona confirma con un clic.
- `DESCALIFICADO_ERROR_FORMAL` siempre es manual, con nota (R2.7).

### 3.3 Tiempo en cancha (`engine/tiempos.ts`)

- `diasEnCancha(paso, hoy, feriados)` reutiliza `diasHabiles` de la cartera: de `inicio` a `fin`, o a hoy si sigue en curso (R5.1). Un paso que empieza y termina el mismo día cuenta 0, y se muestra «menos de 1 día».
- `tiempoTotal(postulacion)` va de `decidida_en` al fin del paso 6 (R5.2).
- El *paso más lento* de una postulación es el paso en curso con más días en cancha (R7.2).

Los días hábiles son la unidad del informe porque son la que usa GBO para leer plazos. Las fechas se guardan con hora, así que el informe puede calcular después horas transcurridas sin perder datos.

## 4. Pantallas

### 4.0 Pestaña «Oportunidades» (`app/(plataforma)/oportunidades/page.tsx`) — R0.3, R0.5, R0.7

Una lista ordenada por fecha de presentación (las que vencen antes, arriba) con las oportunidades `NUEVA` y `EVALUANDO`. Cada fila muestra entidad, objeto (dos líneas), tipo, valor referencial, región, días desde la convocatoria, días hábiles hasta la presentación si se conocen, línea sugerida y el criterio que la encontró. A la derecha, tres botones: «Postular», «Evaluando» y «Descartar» (este último abre la lista de motivos). Un enlace abre la ficha en el SEACE con la extensión, igual que en la cartera.

Arriba, un contador («7 nuevas hoy · 3 en evaluación») y filtros por línea y criterio. Una segunda vista, «Decididas», muestra lo postulado y lo descartado con su motivo, para revisar si los criterios traen demasiado.

### 4.1 Pestaña «Postulaciones» (`app/(plataforma)/postulaciones/page.tsx`) — R7.1 a R7.3

Una matriz: una fila por postulación activa (situación `EN_PREPARACION`, `PRESENTADA` o `GANADA`) y una columna por paso.

```
Proceso              Presentación  1  2  3   4    5    6  7  8  9 10 11 12   Más lento
CP CON-SM-25-2026…   vie 13 nov    ✓  ✓  ✓  ●6d  ●6d   ·  ·  ·  ·  ·  ·  ·   Propuesta técnica · Mónica · 6 d
LP-SM-1-2026-INAB…   lun 23 nov    ✓  ✓  ●2 ✓3d  ●4d   ·  ·  ·  ·  ·  ·  ·   Propuesta económica · Marcos Q. · 4 d
```

- ✓ terminado (al pasar el cursor: fechas, responsable, días), ● en curso con días en cancha, · pendiente, celda vacía «No aplica».
- El color de una celda en curso compara sus días en cancha con los días hábiles que faltan para la presentación: verde si sobra margen, ámbar si el paso ya consumió la mitad del margen, rojo si no alcanza. Es el mismo lenguaje de semáforo de la cartera.
- Arriba, filtros por responsable, cliente postor, paso en curso y antes/después; a la derecha, el botón «Exportar a Excel».
- Las postulaciones cerradas se ven con el filtro «Cerradas».

### 4.2 Ficha de la postulación (panel lateral, como en la cartera) — R7.4

Los 12 pasos en una línea vertical. Cada paso muestra estado, responsable (con selector), inicio, fin, días en cancha y sus puntos de control como casillas. Los botones son «Iniciar», «Terminar» y «Corregir fecha». «Corregir fecha» abre un campo de fecha y hora y otro de motivo obligatorio. Al pie, el resultado y el historial.

### 4.3 En la cartera — R7.5

La ficha lateral de un proceso suma una línea: «Postulación: Propuesta técnica · Mónica · 6 días hábiles → ver». La tabla de la cartera no cambia.

### 4.4 Configuración — R3.3, R6.2

Una sección «Búsqueda» con los criterios (crear, editar, activar o desactivar; R0.2) y una sección «Postulaciones» con la tabla de pasos (responsable propuesto editable), la fecha de corte y los RUC de los clientes postores.

## 5. Exportación (`app/api/postulaciones/exportar/route.ts`) — R8

Un `.xlsx` generado con exceljs, en el formato de las exportaciones de la cartera:

| Hoja | Una fila por | Columnas principales |
|---|---|---|
| Oportunidades | oportunidad detectada | nomenclatura, entidad, objeto, criterio, publicada en, detectada en, días del paso 1, decidida en, días del paso 2, decisión, motivo de descarte, autor |
| Postulaciones | postulación | proceso, entidad, línea, cliente postor, modalidad, valor referencial, decidida en, enviada en, días hábiles totales, resultado, monto adjudicado, descalificada por error formal, auditada con IA, antes/después, reconstruida |
| Pasos | paso de cada postulación | proceso, paso, responsable, estado, inicio, fin, días hábiles, origen del inicio y del fin, antes/después |
| Puntos de control | punto marcado | proceso, paso, punto, fecha y hora, persona |
| Notas | — | criterios activos en la fecha de exportación, fecha de corte usada, fecha de exportación, definición de cada columna |

Con estas hojas, el informe arma en una tabla dinámica la mediana de días del paso 4 y del paso 5, antes y después, que son las dos metas de tiempo de la hoja de ruta.

## 6. Medición inicial

La línea base sale de dos fuentes, y ambas quedan marcadas para que el informe las distinga:

1. **Postulaciones registradas en el momento con decisión anterior a la fecha de corte.** Las que están en preparación hoy (9 y 10 de noviembre) se dan de alta con su paso actual al instalar el módulo: son *antes* y tienen fechas reales desde ese día.
2. **Postulaciones reconstruidas.** Las 5 a 10 propuestas más recientes, cargadas con fechas aproximadas en una sesión con Mónica y Marcos. Se marcan `reconstruida = 1` y sus fechas tienen origen `RECONSTRUIDO`. El formulario de carga es la misma ficha con un interruptor «postulación pasada» que permite escribir fechas en lugar de usar los botones.

## 7. Pruebas

- **Búsqueda** (`tests/postulaciones/busqueda.test.ts`): con respuestas OCDS grabadas, que cada regla de los criterios filtre bien (tipo, palabras con y sin tildes, exclusiones, rango de valor, región); que no se repita un `ocid` ni una nomenclatura de la cartera; que una búsqueda fallida se recupere en la siguiente; que *Postular* cree el proceso en la cartera y que *Descartar* exija motivo.
- **Unitarias** (`tests/postulaciones/`): cada fila de la tabla de transiciones; que una transición automática no pise una marca del equipo; volver atrás una decisión; días en cancha con feriados y fines de semana; clasificación antes/después y su cambio al mover la fecha de corte; que una corrección deje historial y exija motivo.
- **De la exportación:** que el Excel tenga las cuatro hojas y que los días coincidan con `diasEnCancha`.
- **De la demostración:** `demo:cargar` crea postulaciones para los procesos con decisión «Participar» o «Presentado», con avances de ejemplo marcados como tales.

## 8. Decisiones de diseño para aprobar

| # | Decisión | Por qué |
|---|---|---|
| D1 | El avance lo mueven sobre todo las decisiones de la cartera y el OECE; el equipo marca a mano solo el fin de los pasos 3, 4 y 5 y los puntos de control. | El registro tiene que existir aunque GBO no tenga hoy el hábito de llevarlo. |
| D2 | Antes/después se define por la fecha de la decisión de postular, con corte configurable (10/11/2026). | Es el momento en que empieza el trabajo que la consultoría quiere acelerar. |
| D3 | Unidad de tiempo: días hábiles, con las fechas guardadas con hora. | Es la unidad con que GBO lee plazos; la hora guardada deja abierta la medición en horas. |
| D4 | Los pasos 9 a 12 se ven en la matriz pero no tienen puntos de control en el MVP. | La meta inmediata está en los pasos 4, 5 y 6 (prioridad 1 de la hoja de ruta). |
| D5 | Resultado automático solo si gana una empresa con RUC conocido; consorcios, con confirmación de una persona. | Los datos abiertos no publican los integrantes de los consorcios. |
| D6 | La búsqueda corre dentro de la ejecución diaria existente y con el mismo cliente del OECE. | Una sola consulta diaria, un solo candado, un solo correo y una sola identificación ante el OECE. |
| D7 | Los criterios iniciales se derivan de los 87 procesos que el equipo eligió a mano y se prueban contra el historial (V2) antes de proponerlos a GBO. | Los criterios reflejan cómo elige GBO hoy y se pueden medir. |
| D8 | Toda oportunidad queda guardada con su decisión y motivo, incluso las descartadas. | Permite medir cuántas se revisan por propuesta y ajustar los criterios con datos. |
