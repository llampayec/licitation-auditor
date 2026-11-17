# Traspaso — LICITATION-AUDITOR · Módulo de seguimiento de la cartera de procesos

**Fecha del traspaso:** 5 de noviembre de 2026, 18:20 (America/Lima)  
**Cliente:** GBO Ingenieros (consultoría de licitaciones y obras públicas)  
**Consultora:** Maximize  
**Responsable del proyecto:** Willy (Maximize), en Mac con VS Code  
**Estado general:** Etapas 0, 1 (Base), 2 (Núcleo) y 3 (Fuente OCDS y Captura asistida) completadas al 100 %. Siguiente etapa a construir: **Etapa 4 (Migración del Excel legado)**.

> **AVISO — Revisión técnica del 5/11/2026 (actualizado 21:00):** la Etapa 3 **no** está completa.
> - Los defectos críticos A1 a A4 ya se corrigieron: lector de ficha, claves de la extensión, extensión y horario. Hay 47 pruebas en verde.
> - **Antes de la Etapa 4 falta lo de la sección B** de `docs/revision_2026-11-05.md`: el marcado diario de procesos a revisar, `NO_VERIFICADO` ante fallas, valores reales en el correo y la reconvocatoria.
> - **Decisiones del MVP tomadas (23 a 28 en `docs/decisiones.md`):** identificación propia ante el OECE (reemplaza la 16, falta cambiarla en `client.ts` y `cartera-verificar.mjs`), reglas de marcado, extensión, correos fuera del MVP, servidor y procesos repetidos.
>
> - **Avance del 5/11, 22:00 (decisiones 29 a 31):**
>   - tablero funcional: «Plazos» con bandeja «Revisar hoy en el SEACE» y calendario, «Cartera» con filtros, y ficha lateral con edición del equipo e historial;
>   - marcado diario por plazos;
>   - el mapeador OCDS ya no revierte prórrogas;
>   - demostración con los 87 procesos reales: `docs/demo_guion.md`.
>
> Lee ese documento primero. Las decisiones 18 a 22 describen las correcciones.

---

## 1. Dónde está el trabajo y archivos de referencia

- **Carpeta del proyecto (Mac del usuario):**
  `/Users/macbookpro/Desktop/Maximize/GBO/Sistemas/LICITATION-AUDITOR`
- **Especificación completa del módulo:**
  `/Users/macbookpro/Downloads/Sistema de licitaciones/Sistema de seguimiento de la cartera/PROMPT_construccion_sistema_seguimiento_cartera.md`
- **Excel legado de la cartera (fuente a migrar):**
  `CARTERA_PROCESOS_30-10-2026_MAQB.xlsx` (en la raíz del proyecto; no modificar el original).
- **Documentación interna del proyecto (en `docs/`):**
  1. `docs/estado.md`: Avance oficial por etapas.
  2. `docs/decisiones.md`: Registro de las 17 decisiones técnicas tomadas.
  3. `docs/cartera_verificacion.md`: Informe técnico de la Etapa 0 sobre la fuente OCDS.
  4. `docs/cartera_nomenclaturas.json`: Las 87 nomenclaturas de la cartera con hoja y celda de origen.
  5. `docs/cartera_verificacion_datos.json`: Resultados de la verificación real contra la API OCDS.

---

## 2. Qué es el sistema y prioridades no negociables

Una aplicación web interna (Next.js 16 + TypeScript estricto + SQLite con `better-sqlite3` + Tailwind CSS + Auth.js v5) que gestiona y mantiene al día la cartera de aproximadamente 87 procesos de selección del Estado peruano seguidos por GBO Ingenieros.

### Prioridades operativas
1. **No perder un plazo:** Todo plazo cercano debe ser visible y alertado de forma oportuna.
2. **Trazabilidad estricta (auditoría):** Todo cambio queda registrado en la tabla `historial` (de solo agregado; protegida con triggers contra `UPDATE` y `DELETE`), consignando autor (`sistema` o el identificador del usuario), valores anterior y nuevo, y fecha exacta.
3. **Mínima carga manual:** El equipo solo debe ingresar o validar lo indispensable.
4. **Propiedad de campos:**
   - Campos `seace` y `calculados`: Solo los escribe el sistema o el endpoint de captura de ficha. La interfaz y las rutas de API rechazan (`403 ErrorPropiedad`) cualquier intento de modificación manual.
   - Campos `equipo` (`linea`, `cliente`, `decision`, `responsable_id`, `experiencia_requerida`, `observaciones`, `enlace_bases`, `participante_registrado`): Editables por los usuarios desde el tablero.

---

## 3. Hallazgos clave de la fuente y reglas de integración

1. **API OCDS del OECE:**
   - URL base: `https://contratacionesabiertas.oece.gob.pe/api/v1` (sin autenticación).
   - `GET /search?search=<texto>` para resolver la nomenclatura contra `compiledRelease.tender.title`.
   - `GET /record/{ocid}` para la entrega compilada vigente.
   - **Requisito obligatorio de red (Decisión 16):** El cortafuegos perimetral del OECE bloquea peticiones sin `User-Agent` de navegador con `HTTP 403 Forbidden`. Las consultas deben enviar siempre una cabecera `User-Agent` estándar de Chrome/Safari.
2. **Cobertura OCDS:**
   - 87 de 87 nomenclaturas (100 %) resueltas y verificadas en la fuente.
   - 86 resueltas por coincidencia exacta; 1 resuelta mediante búsqueda normalizada sin prefijo de procedimiento (`CP N° 04-2026-CS-GR CUSCO-1` -> `CP CON-SM-4-2026-CS- GR CUSCO-1`, Decisión 17).
   - **Qué publica confiablemente:** Estado del proceso (`tender.items[].statusDetails`), entidad convocante, objeto, valor referencial, moneda, fecha de convocatoria y documentos emitidos (bases integradas, pliego de absolución `clarifications`, informes de evaluación y buena pro otorgada).
   - **Qué NO publica (vacío estructural de OCDS):** La fecha vigente de presentación de ofertas (`tenderPeriod` repite la fecha de convocatoria) ni las prórrogas de consultas (`enquiryPeriod` conserva para siempre la fecha original).
3. **Frecuencia de la fuente:**
   - El portal se actualiza una vez al día entre 10:08 a. m. y 11:45 a. m.
   - Por esta razón, la ejecución diaria del sistema corre a las **12:00 m.** y el correo resumen a las **12:15 p. m.** (Decisión 7). `revision_tarde` queda en `false` (Decisión 5).

---

## 4. Diseño aprobado: Revisión asistida (Decisión técnica n.º 11)

El cronograma vigente y sus prórrogas solo residen en la **ficha de selección del buscador público del SEACE** (`fichaSeleccion.xhtml`). Dicho buscador está protegido por el **reCAPTCHA de Google**.

### Regla firme (Principio 5)
El sistema **no resuelve, no automatiza ni evade el reCAPTCHA**. No se deben proponer navegadores *headless*, servicios de resolución de captchas ni técnicas de raspado clandestino.

### Flujo de revisión asistida implementado
1. La ejecución diaria de las 12:00 m. consulta OCDS y marca los procesos con movimiento o plazos próximos mediante `procesos.revision_pendiente = 1` y `motivo_revision`.
2. En el tablero, el botón **«Revisar en el SEACE»** abre el buscador oficial (`buscadorProceso.xhtml`) pasando la nomenclatura.
3. Una **extensión de Google Chrome (Manifest V3)** instalada en el navegador del equipo:
   - En el buscador, auto-completa el campo de nomenclatura. La persona resuelve el captcha y pulsa «Buscar».
   - Al abrir la ficha (`fichaSeleccion.xhtml`), la extensión lee la tabla de cronograma y muestra un botón flotante: **«Sincronizar con la plataforma»**.
   - La extensión envía el cronograma mediante `POST /api/cartera/captura-ficha`.
4. El sistema guarda la captura cruda en `capturas_ficha`, aplica los hitos con `fuente = 'FICHA_SEACE'`, recalcula semáforos, limpia la marca `revision_pendiente = 0` y registra la autoría en el historial con el usuario conectado.
5. **Prevalencia:** La ficha manda sobre las fechas de cronograma. Los datos abiertos de OCDS solo confirman hechos ocurridos; si difieren de una fecha traída de la ficha, no la sobrescriben y generan un aviso de revisión (Decisión 12).

---

## 5. Qué está construido y verificado (Estado actual)

Todo el código está en TypeScript estricto, sin errores de compilación ni de tipado.

### Comandos de verificación inmediata
- `npm test`: Ejecuta Vitest; **47 de 47 pruebas pasan** (núcleo, ciclo de vida, semáforos, OCDS, ejecución diaria, parser de ficha y notificaciones).
- `npm run typecheck`: Ejecuta `tsc --noEmit`; **0 errores de tipo**.
- `npm run build`: Compilación de producción con Next.js (utilizando `--webpack` según `package.json`); compila todas las páginas y endpoints.
- `npm run cartera:vista-correo`: Genera `docs/vista_correo_preview.html` para validar la presentación del correo diario sin enviarlo.

### Mapa de componentes implementados

| Componente | Archivos clave | Estado |
|---|---|---|
| **Base y configuración** | `package.json`, `tsconfig.json`, `next.config.ts`, `vitest.config.ts`, `.env.example`, `lib/db.ts` | Completo. Node 22, SQLite WAL. |
| **Migraciones de base de datos** | `db/migrations/001_plataforma.sql`, `002_cartera.sql` | Completo. Incluye triggers append-only e índice único para el candado de ejecución. |
| **Esquema y repositorio** | `core/cartera/db/schema.ts`, `core/cartera/db/repo.ts` | Completo. Bloquea campos ajenos con `ErrorPropiedad`. |
| **Configuración editable** | `core/cartera/db/configuracion.ts`, `config/feriados_nacionales.ts` | Completo. Feriados 2026–2028 y umbrales editables con historial. |
| **Motor de plazos y semáforos** | `core/cartera/engine/deadlines.ts` | Completo. Días hábiles en America/Lima, exclusión de feriados y semáforo. |
| **Ciclo de vida de procesos** | `core/cartera/engine/lifecycle.ts`, `config/estados.json` | Completo. NULO no cierra por omisión, desierto busca reconvocatoria. |
| **Comparación y recálculo** | `core/cartera/engine/diff.ts`, `core/cartera/engine/recalculo.ts` | Completo. Idempotente, transaccional, genera avisos ante discrepancias. |
| **Cliente y resolución OCDS** | `core/cartera/ocds/client.ts`, `resolver.ts`, `mapper.ts`, `config/ocds_mapping.json` | Completo. 3 reintentos, timeout 20 s, coincidencia exacta y normalizada. |
| **Ejecución diaria programada** | `core/cartera/engine/run.ts`, `scripts/cartera-diario.ts` | Completo. Candado concurrente, modo `RESPALDO`, actualización transaccional. |
| **Notificaciones por correo** | `core/cartera/notify/email.ts`, `scripts/cartera-vista-correo.ts` | Completo. Formato HTML estricto con los 7 bloques del §9 y alertas por cobertura. |
| **Captura de ficha y Extensión** | `core/cartera/engine/ficha_parser.ts`, `app/api/cartera/captura-ficha/route.ts`, `extension/` | Completo. Extensión Chrome Manifest V3, parser de fechas/etapas y endpoint autenticado. |
| **Fixtures reales de prueba** | `tests/cartera/fixtures/ocds/` (87 archivos JSON) | Completo. Respuestas crudas de los 87 procesos de la cartera para pruebas sin red. |
| **Autenticación y rutas esqueleto** | `auth.ts`, `app/login/page.tsx`, `app/(plataforma)/...` | Completo. Auth.js v5 con contraseñas bcrypt. |

---

## 6. Qué sigue (En orden de prioridad)

### Etapa 4: Migración del Excel legado (Próximo trabajo)
El archivo fuente es `CARTERA_PROCESOS_30-10-2026_MAQB.xlsx` (1.1 MB, en la raíz del proyecto).
1. **Lector de Excel (`core/cartera/migration/excel_reader.ts`):**
   - Usar `exceljs` para recorrer las 10 hojas (`CARRETERAS`, `COLEGIOS`, `HOSPITALES`, `AGUA&SANEAMIENTO`, `INTERNACIONALES&EXPRESION `, `PROCESOS OXI`, `SERVICIOS_SUELOS y AFINES`, `OBRAS_CARRETERAS`, `OBRAS_HOSPITALES`, `OBRAS_EDUCACION`).
   - Ubicar columnas dinámicamente por encabezado (filas 2-3). Identificar bloques de proceso (número en columna A + fila siguiente con nomenclatura entre corchetes `[NOMENCLATURA]`).
   - Evaluar fórmulas de valor referencial (ej. `=+F4*0.9`).
   - Mapear hojas manuales (`PROCESOS OXI` e `INTERNACIONALES...`) con `origen = 'MANUAL'`.
2. **Emparejador determinista (`core/cartera/migration/parser.ts`):**
   - Separar etiquetas de la celda `Cronograma` (saltos de línea) y valores de la celda `Fecha`.
   - Emparejar cuando la cantidad coincida exactamente y las fechas sean válidas. Tratar rangos `dd/mm/aaaa al dd/mm/aaaa` tomando la fecha final.
   - Interpretar notas como `NO SE INTEGRA` o `*ESPERA RESULTADOS*`.
3. **Asistente de IA para bloques ambiguos (`core/cartera/migration/ai_assist.ts`):**
   - Para bloques con distinta cantidad de etiquetas y fechas (ej. 6 etiquetas y 7 valores): invocar al modelo con salida estructurada validada con `zod`.
   - Prohibido inventar fechas; ante duda registrar `null` y copiar el texto crudo.
4. **Almacenamiento temporal y punto de control:**
   - Guardar en la tabla `migracion_propuesta` (`metodo = 'PARSER'` o `'IA'`).
   - Crear la pantalla `/cartera/migracion` para que el administrador revise, ajuste la línea de los 3 procesos duplicados (`CP CON-SM-13-2026-CS/GRP-1`, `LP-SM-10-2026-GRJ-1` y `LP-SM-1-2026-INABIF-1`, Decisión 9) y apruebe en bloque.
   - **PUNTO DE CONTROL:** Detenerse y presentar los resultados de la migración propuesta antes de persistir definitivamente en `procesos` e `hitos`.

### Etapa 5: Tablero de control de la cartera
Desarrollar la interfaz de usuario en `app/(plataforma)/cartera/` según §8 de la especificación:
1. **Barra de estado compartida:** Muestra la última ejecución, resultado, cobertura y botón **«Revisar ahora»** (`POST /api/cartera/ejecutar`).
2. **Vista Plazos y calendario (`/cartera/plazos`):**
   - 5 tarjetas de conteo: ROJO, ÁMBAR, VERDE, SUSPENDIDO y **POR REVISAR**.
   - Tarjeta destacada de **«Por revisar en el SEACE»** (`revision_pendiente = 1`).
   - Próximos plazos ordenados cronológicamente con marcas de prórroga y confirmación requerida.
   - Calendario mensual en CSS grid con colores por semáforo.
3. **Vista Cartera con filtros (`/cartera/procesos`):**
   - Tabla con filtros combinables persistidos en la URL (línea, entidad, semáforo, decisión, responsable).
   - Botón **Exportar a Excel** vía `exceljs` (`GET /api/cartera/exportar`).
   - **Ficha lateral deslizante:** Datos SEACE en modo lectura; campos del equipo editables en línea con guardado explícito e historial.
4. **Vista Registrar licitación (`/cartera/nueva`):**
   - Botón **«Buscar en el SEACE»** que llama a `POST /api/cartera/consultar` para autocompletar datos OCDS en tiempo real antes de guardar.
   - Creación con `decision = 'POR_REVISAR'` y cálculo inmediato de semáforos.
5. **Configuración (`/admin/configuracion`):** Edición de umbrales, feriados y destinatarios de correo.

### Etapa 6: Puesta en marcha en servidor Ubuntu
1. Configuración de servicios y temporizadores de systemd:
   - `cartera-diario.timer` (12:00 m.).
   - `cartera-respaldo.timer` (13:00 p. m.).
2. Endpoint `/api/salud` para monitoreo de la última ejecución.
3. Script de copias de seguridad de la base de datos usando la API de backup en caliente de `better-sqlite3`.

### Etapa 7: Marcha en paralelo (Aceptación final)
- Ejecución durante 5 días hábiles comparando contra el Excel que el equipo siga llevando.
- Script `scripts/comparar-paralelo.ts` que valida el criterio: el sistema **avisa el 100 % de los cambios de plazo** que el equipo detecta a mano.

---

## 7. Preguntas abiertas para el usuario (Willy / GBO)

- **Credenciales SMTP:** Se requieren las credenciales definitivas del correo remitente (`SMTP_HOST`, `SMTP_USER`, `SMTP_APP_PASSWORD`) y la lista inicial de correos destinatarios para el resumen diario de las 12:15 p. m.
- **Servidor Ubuntu de GBO:** Confirmar si el servidor ya está provisto y qué dominio público apuntará a la aplicación (`APP_PUBLIC_URL`, por ejemplo `https://licitaciones.gbo.pe`).
- **Registro de participantes:** Confirmar si GBO o sus socios se registran formalmente como participantes en los procesos en evaluación, lo que permitiría activar a futuro la lectura opcional de notificaciones por correo (`CORREO_SEACE`).

---

## 8. Normas de comunicación y trabajo con el usuario

1. **Idioma y estilo:** Escribe siempre en **español**, con prosa técnica, segura y experta. Justifica las decisiones por su valor intrínseco, no negando alternativas que no se usan.
2. **Cero anglicismos:** La interfaz y los reportes están dirigidos a ingenieros civiles y especialistas en licitaciones del cliente. Prohibido usar términos como *dashboard*, *pipeline*, *flag* o *warning*. Usa siempre: propuesta técnica, propuesta económica, buena pro, convocatoria, cronograma, semáforo, advertencia.
3. **Nombre vetado:** **Nunca** menciones el nombre «BPTrends» en ningún documento ni pantalla.
4. **Puntos de control:** Respeta estrictamente los puntos de control de la especificación. Al llegar a la pantalla de migración del Excel, detén la ejecución y presenta los resultados antes de tocar las tablas definitivas.
5. **Registro de cambios:** Toda decisión de arquitectura o esquema debe anotarse inmediatamente en `docs/decisiones.md` y el progreso reflejarse en `docs/estado.md`.
