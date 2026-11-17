# Seguimiento de postulaciones — Tareas

**Estado:** borrador para aprobación · 09/11/2026
**Base:** `1_requisitos.md` y `2_diseno.md`.
**Estado al 09/11/2026:** construidas V1, V2 y T1 a T13. Queda T5 (leer el ganador de la buena pro desde el OECE) y la carga de postulaciones reconstruidas de T9.

Antes de la primera tarea se hacen las dos verificaciones de la sección 7 de los requisitos (V1, retraso de los datos abiertos; V2, criterios contra el historial). V2 entrega los criterios iniciales que carga la migración, así que T1 espera por ella.

Cada tarea termina con sus pruebas pasando (`npx tsc --noEmit` y `npx vitest run`) y deja anotado en `docs/decisiones.md` lo que se decida en el camino.

| # | Tarea | Requisitos | Depende de | Hecha cuando |
|---|---|---|---|---|
| V1 | Medir el retraso entre la publicación de una convocatoria en el SEACE y su aparición en los datos abiertos del OECE, con convocatorias de las últimas semanas. | §7 req. | — | `verificacion_busqueda.md` con la medición y el veredicto frente al umbral (mayoría en ≤ 1 día hábil, ninguna sobre 3). |
| V2 | Derivar criterios de búsqueda de los 87 procesos del Excel y probarlos contra las convocatorias de esos meses: cobertura y convocatorias de más por día. | §7 req., R0.2 | — | `verificacion_busqueda.md` con los criterios propuestos, la cobertura (meta ≥ 90 %) y el volumen diario; criterios listos para presentar a GBO. |
| T1 | Migración `005_postulaciones.sql`: tablas `criterios_busqueda`, `oportunidades`, `pasos_catalogo`, `postulaciones`, `pasos_postulacion`, `puntos_control`; catálogo con los 12 pasos y sus puntos de control; criterios iniciales de V2; claves de configuración `postulacion_fecha_corte` y `postulacion_ruc_clientes`. | R0.2, R1, R2.1, R3.1, R4, R6.2 | V2 | La base nueva tiene los 12 pasos, los criterios iniciales y la fecha de corte 2026-11-10. |
| T1b | Búsqueda diaria `core/postulaciones/engine/busqueda.ts`: traer convocatorias nuevas, filtrar por criterios, descartar repetidas, guardar oportunidades; enganche con la ejecución diaria y conteo para el correo. | R0.1, R0.3, R0.4, R0.8 | T1, V1 | Pruebas de cada regla de filtro con respuestas grabadas; una búsqueda fallida se recupera en la siguiente. |
| T2 | Repositorio `core/postulaciones/db/repo.ts`: crear postulación con sus 12 pasos, iniciar, terminar, corregir con motivo, asignar responsable, marcar punto de control; todo con historial. | R2.2, R2.4, R3.2, R4.4, R8.4 | T1 | Pruebas de cada operación, incluida la corrección que exige motivo y conserva el valor anterior. |
| T1c | Decisión de oportunidades `engine/oportunidades.ts`: Postular (crea el proceso en la cartera y enlaza), Descartar con motivo, Evaluando. | R0.5–R0.7, R0.9, R1.2, R1.3 | T1b, T2 | Postular deja el proceso en la cartera con su postulación; descartar guarda motivo y autor. |
| T2b | Pestaña «Oportunidades»: lista con los datos de la convocatoria, botones Postular / Evaluando / Descartar, filtros, vista «Decididas». | R0.3, R0.5, R0.7, R7.1 | T1c | Captura revisada con datos de la verificación V2; decidir una oportunidad toma un clic. |
| T3 | Transiciones automáticas `sincronizarPostulacion` (tabla 3.1 del diseño) y sus reglas de seguridad. | R1.1–R1.3, R2.5, R2.6 | T2 | Una prueba por fila de la tabla; una transición automática no pisa una marca del equipo; volver atrás una decisión no borra historial. |
| T4 | Enganche con la cartera: llamar a `sincronizarPostulacion` desde `crearProceso`, `editarEquipo` (decisión) y la ejecución diaria; alta de postulaciones para los procesos que ya están en la cartera. | R1.4, R2.5, R2.6 | T3 | Cambiar la decisión en la ficha de la cartera mueve los pasos sin más acción. |
| T5 | Resultado de la buena pro: lectura del ganador en los datos OCDS, comparación con los RUC de clientes postores, estado *resultado por confirmar* para consorcios, registro manual con nota. | R2.6, R2.7 | T3 | Pruebas con respuestas OCDS grabadas: empresa cliente gana, otro gana, consorcio. |
| T6 | Cálculo de tiempos `core/postulaciones/engine/tiempos.ts`: días en cancha, tiempo total, paso más lento, color frente a la presentación; clasificación antes/después. | R5, R6.1, R6.2 | T2 | Pruebas con feriados, fines de semana, paso del mismo día y cambio de fecha de corte. |
| T7 | Consultas de lectura `core/postulaciones/db/consultas.ts`: matriz con filtros, ficha completa, datos de exportación. | R7.2–R7.4, R8 | T6 | Pruebas de los filtros por responsable, cliente postor, paso y antes/después. |
| T8 | Pestaña «Postulaciones»: matriz de 12 columnas, filtros, colores, enlace en la barra superior junto a «Oportunidades». | R7.1–R7.3 | T7 | Captura revisada con la base de demostración, en escritorio y en pantalla de laptop. |
| T9 | Ficha lateral de la postulación: línea de 12 pasos, botones Iniciar / Terminar / Corregir fecha, selector de responsable, puntos de control, resultado, historial; modo «postulación pasada» para la medición inicial. | R2.2, R2.4, R3.2, R4.4, R6.3, R7.4 | T7 | Un paso se inicia y se termina con un clic cada uno y aparece en el historial. |
| T10 | Línea de postulación en la ficha de la cartera. | R7.5 | T7 | La ficha de un proceso con postulación muestra el paso actual y el enlace. |
| T11 | Configuración: criterios de búsqueda (crear, editar, activar), responsables propuestos, fecha de corte, RUC de clientes postores. | R0.2, R3.3, R6.2 | T1 | Cambiar la fecha de corte reclasifica las postulaciones sin recargar datos. |
| T12 | Exportación a Excel con las hojas Oportunidades, Postulaciones, Pasos, Puntos de control y Notas. | R8.0–R8.3 | T7 | El archivo abre en Excel, los días coinciden con la pantalla y una postulación decidida antes del 10/11 figura como *antes*. |
| T13 | Demostración: `demo:cargar` crea oportunidades de ejemplo y postulaciones para los procesos con decisión Participar o Presentado, con avances de ejemplo; actualizar `docs/demo_guion.md`. | Criterios 0 y 1 | T4, T9, T2b | La demostración muestra la matriz con datos y la exportación funciona. |
| T14 | Documentación: criterios de búsqueda acordados con GBO, decisiones del módulo, `docs/estado.md` y sección del módulo en `HANDOFF.md`. | — | T1–T13 | Otro desarrollador puede continuar leyendo solo esos archivos. |

## Orden de entrega

0. **Verificaciones (V1, V2):** se hacen con datos reales y se presentan a GBO junto con los criterios propuestos. Si V1 no cumple el umbral, se decide con GBO antes de seguir.
1. **Núcleo (T1–T7):** la búsqueda y el registro funcionan y están probados, todavía sin pantallas.
2. **Pantallas (T2b, T8–T11):** el equipo de GBO ya puede usarlo.
3. **Informe y demostración (T12–T14).**

La bandeja de oportunidades (T1b, T1c, T2b) puede entregarse antes que la matriz de postulaciones: empieza a traer convocatorias nuevas desde el primer día, y cada decisión registrada ahí ya alimenta la medición.

Al cerrar el bloque 2 se puede empezar a registrar las postulaciones en curso; desde ese día hay datos reales para el informe.
