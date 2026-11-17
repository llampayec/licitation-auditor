# Estado de la construcción — Módulo de cartera

| Etapa | Estado |
|---|---|
| 0. Verificación de la fuente | Hecha. Punto de control aprobado con cambio de diseño (revisión asistida, decisión 11). |
| Base de la plataforma | Hecha: Next.js 16, TypeScript estricto, Tailwind, inicio de sesión con Auth.js, SQLite con migraciones. |
| 2. Base de datos y núcleo | Hecha: esquema, repositorio con propiedad de campos, días hábiles, semáforo, ciclo de vida, aplicación de cambios, recálculo. 24 pruebas. |
| 3. Fuente | **En curso.** Hecho: cliente OCDS, resolvedor, mapeador, ejecución diaria con candado y respaldo, correo, 87 respuestas reales grabadas, lector de ficha corregido con una ficha real, claves personales de la extensión, extensión con buscador real y envío por *service worker*. 47 pruebas. **Falta** (ver `docs/revision_2026-11-05.md`, sección B): marcado diario de procesos a revisar, `NO_VERIFICADO` ante fallas, valores reales en el correo, reconvocatoria tras desierto; decisión C1 (identificación ante el portal del OECE). |
| 4. Migración del Excel | Pendiente. |
| 5. Tablero | **En curso.** Hecho: foco en procesos abiertos a postulación con vistas Abiertos / En evaluación / Todos (decisión 34); Plazos (tarjetas, bandeja «Revisar hoy en el SEACE», próximos plazos, calendario mensual), Cartera con filtros en la dirección, ficha lateral (cronograma con origen de cada dato, datos del SEACE en lectura, campos del equipo editables con historial, botón al buscador). Hecho también: «Registrar licitación» (alta manual con cronograma propio), configuración y exportación a Excel. Falta: revisión de la migración, «Revisar ahora», pantalla «Mi extensión», pruebas Playwright. |
| 8. Oportunidades y postulaciones | **Hecha la primera versión** (decisiones 35 a 39): búsqueda diaria con criterios configurables, bandeja «Oportunidades» con Postular / Evaluando / Descartar, matriz de los 12 pasos, ficha con puntos de control y correcciones con motivo, línea en la ficha de la cartera, configuración (criterios, responsables, fecha de corte) y exportación a Excel de 5 hojas. 92 pruebas. **Falta:** leer el ganador de la buena pro desde el OECE para cerrar el paso 7 solo, y la carga de postulaciones pasadas reconstruidas. |
| 6. Servidor | Pendiente. |
| 7. Marcha en paralelo | Pendiente. |


## Módulo de postulaciones

Especificación en `docs/specs/postulaciones` (requisitos, diseño, tareas y la verificación de la búsqueda). Construido el 09/11/2026 salvo lo anotado en la etapa 8.
