# Seguimiento de postulaciones — Requisitos

**Estado:** borrador para aprobación · 09/11/2026
**Fuente:** Hoja de ruta GBO Ingenieros × Maximize (v7), secciones 3 (cadena de valor), 4 (cuellos de botella), 5 (metodología) y 7 (indicadores).
**Siguiente documento:** `2_diseno.md` (se escribe sobre estos requisitos; se construye solo después de aprobar ambos).

## 1. Propósito

La cartera ya responde *qué procesos hay y cuándo vencen*. Este módulo responde dos preguntas más. Primero, *qué convocatorias nuevas le interesan a GBO*: el sistema las busca cada día en los datos abiertos del OECE con los criterios de GBO y las deja en una bandeja para que la Gerencia decida si postular. Segundo, *cómo avanza GBO en cada postulación*: en cuál de los 12 procesos de la cadena de valor está cada licitación, quién la tiene, desde cuándo y cuánto tardó cada paso.

Con la búsqueda dentro de la plataforma, la cadena se mide desde su origen: desde que sale la convocatoria hasta que GBO decide, y desde la decisión hasta el envío.

El registro cumple dos fines a la vez. En el día a día, muestra dónde está detenida cada propuesta y quién debe moverla. Para la consultoría, deja datos fechados de cada paso, de modo que el informe final pueda contrastar los tiempos anteriores al rediseño con los posteriores, sin depender de que el equipo reconstruya nada de memoria.

## 2. Alcance del MVP

Entra:
- Búsqueda diaria de convocatorias nuevas con los criterios de GBO y bandeja «Oportunidades» para decidir postular o descartar (pasos 1 y 2).
- Los 12 procesos de la cadena de valor validada con GBO, con su responsable propuesto.
- Avance de cada postulación paso a paso, con fecha y hora de inicio y fin registradas por el sistema.
- Tiempo en cancha de cada paso y total de la postulación.
- Puntos de control internos de los pasos 4 y 5 descritos en la hoja de ruta.
- Separación de las postulaciones en *antes* y *después* del rediseño según una fecha de corte.
- Exportación a Excel con todos los datos para el informe.

Queda fuera del MVP:
- Pantalla de indicadores con gráficos (los datos quedan listos para armarla después).
- Registro de horas trabajadas por persona.
- Avisos por correo de pasos detenidos. Las oportunidades nuevas sí se avisan: se suman al correo diario que ya envía la cartera.
- Búsqueda en fuentes distintas de los datos abiertos del OECE.
- Gestión documental de anexos, plantillas o biblioteca de insumos.

## 3. Conceptos

| Término | Significado |
|---|---|
| **Oportunidad** | Una convocatoria encontrada por la búsqueda diaria que cumple los criterios de GBO y espera decisión. |
| **Criterios de búsqueda** | Las reglas que definen qué convocatorias le interesan a GBO: tipo de procedimiento, palabras del objeto, rango de valor referencial y, si se quiere, regiones o entidades. |
| **Postulación** | El trabajo de GBO sobre un proceso desde que se detecta hasta su cierre. Una postulación por proceso. |
| **Paso** | Uno de los 12 procesos de la cadena de valor aplicado a una postulación. |
| **Responsable propuesto** | El rol que la hoja de ruta asigna a cada paso (por ejemplo, «Mónica» en el paso 4). |
| **Responsable** | La persona concreta que tiene el paso en esa postulación. Por defecto, el responsable propuesto. |
| **Tiempo en cancha** | Días hábiles (feriados nacionales incluidos, como en la cartera) que un paso lleva o llevó abierto. |
| **Fecha de corte** | Día desde el cual una postulación cuenta como *después* del rediseño. Por defecto, 10/11/2026 (fase 5, implementación). |

## 4. Los 12 pasos

| N.º | Paso | Responsable propuesto | Se aplica |
|---|---|---|---|
| 1 | Búsqueda de oportunidades (OECE SEACE) | Asistente (alertas) — la hace el sistema | Siempre |
| 2 | Decisión de postular (Go / No-Go) y asignación de cliente | Gerencia GBO | Siempre |
| 3 | Coordinación con el cliente postor (RNP, experiencia, garantías) | Por definir | Si se decide postular |
| 4 | Propuesta técnica | Mónica | Si se decide postular |
| 5 | Propuesta económica | Marcos Q. / Ing. 2 (revisión) | Si se decide postular |
| 6 | Control de calidad, comparación con IA y envío | Fiorella / Maximize / Ingenieros | Si se decide postular |
| 7 | Seguimiento (consultas, observaciones, buena pro) | Por definir | Si se presentó la propuesta |
| 8 | Apoyo al cliente para la firma del contrato | Por definir | Si el cliente ganó |
| 9 | Expediente técnico | Mónica | Si ganó y la modalidad es A |
| 10 | Supervisión | Mónica | Si ganó y la modalidad es A |
| 11 | Ejecución de obra | Mónica | Si ganó y la modalidad es B |
| 12 | Liquidación y cierre | Mónica | Si ganó |

Los pasos 4 y 5 corren en paralelo. Los pasos 9 a 12 son posteriores a ganar: se muestran siempre para que la cadena completa sea visible, y quedan como «No aplica» cuando la postulación no llega a ellos.

## 5. Requisitos

Formato: *CUANDO / SI [condición], el sistema DEBE [comportamiento]*. Cada requisito tiene un código para trazarlo en el diseño y en las tareas.

### R0. Oportunidades (pasos 1 y 2)

- **R0.1** El sistema DEBE buscar cada día, en los datos abiertos del OECE, las convocatorias publicadas desde la búsqueda anterior que cumplan los criterios de búsqueda.
- **R0.2** Los criterios DEBEN poder editarse desde la configuración: tipos de procedimiento, palabras a incluir y a excluir en el objeto, valor referencial mínimo y máximo, y regiones o entidades (opcional). Cada criterio de palabras DEBE asociarse a una línea de la cartera (hospitales, carreteras, colegios, saneamiento u otra).
- **R0.3** Cada oportunidad nueva DEBE aparecer en la bandeja «Oportunidades» con entidad, objeto, tipo, valor referencial, fecha de convocatoria, fecha de presentación cuando la fuente la tenga, línea sugerida y el criterio que la encontró.
- **R0.4** El sistema NO DEBE volver a mostrar una convocatoria ya decidida ni una que ya esté en la cartera.
- **R0.5** Desde la bandeja, la Gerencia DEBE poder marcar cada oportunidad como *Postular* o *Descartar* con un clic. Descartar DEBE pedir un motivo de una lista corta (fuera de línea, monto, plazo insuficiente, sin cliente postor disponible, experiencia insuficiente, otro).
- **R0.6** CUANDO una oportunidad se marca *Postular*, el sistema DEBE agregarla a la cartera con decisión «Participar» y crear su postulación.
- **R0.7** El sistema DEBE permitir pasar una oportunidad a «Evaluando» para decidirla después, sin que salga de la bandeja.
- **R0.8** El correo diario de la cartera DEBE incluir cuántas oportunidades nuevas hay y enlazar a la bandeja.
- **R0.9** El sistema DEBE guardar todas las oportunidades con su decisión, autor, fecha y motivo, también las descartadas, para medir cuántas se revisan por cada propuesta presentada y por qué se descartan.
- **R0.10** Los procesos que el equipo encuentre por otro medio DEBEN poder registrarse a mano, como hoy en la cartera, y pasan por los mismos pasos.

### R1. Postulaciones

- **R1.1** CUANDO la búsqueda detecta una oportunidad, el sistema DEBE crear su postulación con el paso 1 iniciado en la fecha de publicación de la convocatoria y terminado en el momento de la detección, y el paso 2 en curso desde la detección. CUANDO un proceso se registra a mano, el paso 1 DEBE terminar en la fecha de registro.
- **R1.2** CUANDO una oportunidad se marca *Postular* o la decisión de un proceso de la cartera cambia a «Participar», el sistema DEBE terminar el paso 2 en ese momento e iniciar los pasos 3, 4 y 5.
- **R1.3** CUANDO una oportunidad se marca *Descartar* o la decisión de un proceso cambia a «Descartado», el sistema DEBE terminar el paso 2, marcar la postulación como *No postulada*, guardar el motivo y dejar los pasos 3 a 12 como «No aplica».
- **R1.4** El sistema DEBE permitir crear postulaciones para procesos que ya estaban en la cartera antes de este módulo, con el paso en que se encuentran hoy.
- **R1.5** El sistema DEBE guardar en cada postulación el cliente postor (Tong, MJIPM, Tiang Yu, BICC u otro) y la modalidad (A o B) cuando se conozca.

### R2. Avance de los pasos

- **R2.1** Cada paso DEBE tener uno de estos estados: *Pendiente*, *En curso*, *Terminado*, *No aplica*.
- **R2.2** El sistema DEBE permitir iniciar y terminar un paso con un solo clic, y DEBE registrar por sí mismo la fecha, la hora y la persona que lo hizo.
- **R2.3** El sistema DEBE permitir que varios pasos estén en curso a la vez (los pasos 4 y 5 son paralelos).
- **R2.4** SI alguien olvidó registrar un cambio a tiempo, el sistema DEBE permitir corregir la fecha de inicio o fin, pidiendo un motivo y guardando el valor anterior en el historial.
- **R2.5** CUANDO la decisión del proceso cambia a «Presentado», el sistema DEBE terminar el paso 6 en ese momento (si no estaba terminado) e iniciar el paso 7.
- **R2.6** CUANDO los datos abiertos del OECE informen el resultado de la buena pro, el sistema DEBE registrarlo en la postulación (ganó, no ganó, desierto, nulo). SI el cliente ganó, DEBE iniciar el paso 8; SI no ganó, DEBE terminar el paso 7 y cerrar la postulación.
- **R2.7** El sistema DEBE permitir registrar a mano el resultado de la postulación, incluido *Descalificado por error formal* con una nota, porque ese motivo no siempre se lee en los datos abiertos.

### R3. Responsables

- **R3.1** Cada paso DEBE mostrar su responsable propuesto según la tabla de la sección 4.
- **R3.2** El sistema DEBE permitir asignar una persona concreta a cada paso de cada postulación; si no se asigna, se muestra el responsable propuesto.
- **R3.3** Los responsables propuestos DEBEN poder cambiarse desde la configuración, sin tocar el código, para reflejar la matriz de responsabilidades que salga de la fase 5. Los pasos «Por definir» DEBEN mostrarse como tales hasta que se asignen.

### R4. Puntos de control

- **R4.1** El paso 4 DEBE tener los tres puntos de control de Mónica: (1) estrategia inicial, (2) plantel y experiencia, (3) visto bueno final.
- **R4.2** El paso 5 DEBE tener la revisión en dos pasos: (1) revisión técnica de costos, (2) estrategia de precio.
- **R4.3** El paso 6 DEBE tener: (1) bases y propuesta cargadas, (2) auditoría con IA hecha, (3) revisión humana, (4) envío.
- **R4.4** Cada punto de control DEBE marcarse con un clic y guardar fecha, hora y persona. Marcarlos no es obligatorio para terminar el paso.

### R5. Tiempo en cancha

- **R5.1** El sistema DEBE calcular el tiempo en cancha de cada paso en días hábiles: hasta hoy si está en curso, hasta su fin si está terminado.
- **R5.0** El sistema DEBE calcular, para cada oportunidad, los días hábiles entre la publicación de la convocatoria y la detección (paso 1), y entre la detección y la decisión (paso 2).
- **R5.2** El sistema DEBE calcular el tiempo total de la postulación desde la decisión de postular (fin del paso 2) hasta el envío (fin del paso 6).
- **R5.3** El sistema DEBE mostrar, para cada postulación en curso, cuántos días hábiles quedan hasta la presentación de propuestas según la cartera, junto al tiempo que lleva el paso más lento.

### R6. Antes y después

- **R6.1** El sistema DEBE clasificar cada postulación como *antes* o *después* según la fecha en que se decidió postular (fin del paso 2) frente a la fecha de corte.
- **R6.2** La fecha de corte DEBE poder cambiarse en la configuración, y la clasificación DEBE recalcularse sola al cambiarla.
- **R6.3** El sistema DEBE permitir registrar postulaciones pasadas con fechas aproximadas para completar la medición inicial, marcadas como *reconstruidas*, de modo que el informe pueda separarlas de las registradas en el momento.

### R7. Vista

- **R7.1** La plataforma DEBE tener dos pestañas nuevas junto a Plazos y Cartera: «Oportunidades» (bandeja de los pasos 1 y 2) y «Postulaciones» (pasos 3 a 12).
- **R7.2** La vista principal DEBE mostrar una fila por postulación activa y una columna por paso, con el estado de cada paso, su responsable y su tiempo en cancha, y DEBE resaltar el paso que más tiempo lleva abierto.
- **R7.3** La vista DEBE poder filtrarse por responsable, cliente postor, paso en curso y antes/después.
- **R7.4** Al abrir una postulación, el sistema DEBE mostrar los 12 pasos en orden con estado, responsable, fechas de inicio y fin, tiempo en cancha, puntos de control y el historial de cambios.
- **R7.5** La ficha lateral de la cartera DEBE mostrar el paso actual de la postulación y un enlace a ella.

### R8. Datos para el informe

- **R8.1** El sistema DEBE exportar a Excel una hoja con una fila por paso de cada postulación (proceso, cliente postor, línea, valor referencial, paso, responsable, inicio, fin, días hábiles, estado, antes/después, reconstruida).
- **R8.0** La exportación DEBE incluir una hoja con todas las oportunidades detectadas: fecha de convocatoria, fecha de detección, criterio que la encontró, decisión, motivo de descarte, autor y fecha de la decisión.
- **R8.2** La exportación DEBE incluir una hoja con una fila por postulación (fechas clave, tiempo total, resultado, monto postulado, descalificación por error formal y si se auditó con IA).
- **R8.3** La exportación DEBE incluir los puntos de control con su fecha y hora.
- **R8.4** Ningún dato de avance DEBE borrarse: las correcciones quedan en el historial, igual que en la cartera.

## 6. Relación con los indicadores de la hoja de ruta

| Indicador (sección 7) | Dato que lo alimenta |
|---|---|
| Monto ganado por clientes con propuestas de GBO | Resultado de la postulación + monto de la buena pro (R2.6) |
| Oportunidades revisadas por propuesta presentada; motivos de descarte | Bandeja de oportunidades (R0.9, R8.0) |
| Monto postulado acumulado | Valor referencial de las postulaciones con paso 6 terminado (R8.2) |
| Propuestas descalificadas por errores formales | Resultado *Descalificado por error formal* (R2.7) |
| Reducción de tiempo en la propuesta técnica (−30 %) | Tiempo en cancha del paso 4, antes vs. después (R5.1, R6.1) |
| Reducción de tiempo en la propuesta económica (−40 %) | Tiempo en cancha del paso 5, antes vs. después (R5.1, R6.1) |
| Dedicación de ingenieros por propuesta (< 20 %) | Aproximación en el MVP: tiempo entre los puntos de control de revisión de los pasos 4 y 5 (R4). La medición en horas queda para después del MVP. |
| Requisitos auditados por IA antes de la entrega (100 %) | Punto de control «auditoría con IA hecha» del paso 6 (R4.3) |

## 7. Verificaciones previas a la construcción

La búsqueda depende de dos supuestos que se comprueban con datos reales antes de construir, igual que se verificó la fuente al inicio del proyecto (etapa 0). Sus resultados se anotan en `docs/specs/postulaciones/verificacion_busqueda.md`.

- **V1. Retraso de los datos abiertos.** Medir, con las convocatorias de las últimas semanas, cuántos días hábiles pasan entre la publicación en el SEACE y la aparición en los datos abiertos del OECE. Umbral de aceptación: la mayoría aparece en 1 día hábil o menos y ninguna después de 3. Si no se cumple, la bandeja se mantiene pero se decide con GBO una fuente complementaria antes de depender de ella.
- **V2. Criterios contra el historial.** Derivar criterios iniciales de los 87 procesos de la cartera del Excel (tipos, palabras del objeto, rangos de valor, entidades) y aplicarlos a las convocatorias de los mismos meses. Se miden dos cosas: cuántos de los 87 habría encontrado la búsqueda (meta: al menos 90 %) y cuántas convocatorias de más habría traído por día (meta: que una persona las revise en menos de 15 minutos diarios). Los criterios resultantes se presentan a GBO para que los ajuste.

## 8. Criterios de aceptación del MVP

0. La ejecución diaria trae a la bandeja las convocatorias nuevas que cumplen los criterios, sin repetir las ya decididas ni las que están en la cartera; marcar *Postular* agrega el proceso a la cartera con su postulación, y *Descartar* guarda el motivo.
1. Con la base de demostración, la pestaña Postulaciones muestra las postulaciones de los procesos con decisión «Participar» o «Presentado», con sus 12 pasos.
2. Iniciar y terminar un paso toma un clic; la fecha, la hora y el autor aparecen en el historial.
3. Cambiar la decisión de un proceso en la cartera mueve los pasos 2, 3, 4, 5, 6 y 7 según R1.2, R1.3 y R2.5, sin acción adicional.
4. Corregir una fecha pide motivo y deja el valor anterior visible en el historial.
5. El Excel exportado tiene las tres hojas de R8, y una postulación con decisión anterior al 10/11/2026 aparece como *antes*.
6. Las pruebas automáticas cubren las transiciones automáticas, el cálculo de días hábiles por paso y la clasificación antes/después.

## 9. Preguntas abiertas

1. **Responsables de los pasos 3, 7 y 8:** la hoja de ruta los deja «Por definir». El MVP los muestra así hasta que se asignen en la configuración. ¿Hay ya un nombre para alguno?
2. **Fecha de corte:** se propone el 10/11/2026 (inicio de la implementación). La alternativa es el 01/11/2026 (inicio del periodo del honorario de éxito).
3. **Criterios de búsqueda:** ¿GBO tiene criterios escritos (tipos, montos, regiones, entidades que evita)? Si no, se derivan del historial (V2) y GBO los ajusta.
4. **Quién decide en la bandeja:** ¿marca la Gerencia directamente, o el asistente registra lo que la Gerencia decidió en su reunión? El sistema guarda el autor en ambos casos.
5. **Medición inicial:** ¿con cuántas postulaciones pasadas se reconstruye la línea base, y quién da las fechas aproximadas? Se proponen las 5 a 10 más recientes, en una sesión de 30 minutos con Mónica y Marcos.
