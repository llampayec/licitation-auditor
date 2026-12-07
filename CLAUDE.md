# CLAUDE.md — LICITATION-AUDITOR

Instrucciones para trabajar en este código. **El estado del sistema, el plan y las razones de cada
decisión están en `docs/estado.md`**: leerlo antes de empezar. Este archivo no repite el estado,
para que haya una sola versión.

## Qué es

Plataforma interna de **GBO Ingenieros** (consultora peruana de supervisión de obra), construida por
**Maximize** (Willy dirige). Reemplaza el Excel con el que GBO sigue licitaciones públicas del Perú.
Next.js 16 · React 19 · TypeScript estricto · SQLite (`better-sqlite3`) · Vitest · Auth.js ·
extensión de Chrome en `extension/`.

La especificación de la detección y la clasificación es `docs/criterio/prompt_gbo.md`, el prompt
que GBO corre a mano. No se edita; se discute con GBO.

## Documentos

- `docs/estado.md` — estado, plan y razones. Documento único; se actualiza al cerrar cada pieza.
- `docs/criterio/evidencia.md` — registro de mediciones, con fecha y comando para repetirlas. Se
  agrega; no se reescribe.
- `docs/criterio/prompt_gbo.md` — la especificación.
- `docs/respaldos.md` — respaldo y restauración de la base.

No crear documentos de estado, plan o traspaso nuevos: se actualiza `docs/estado.md`. Una medición
nueva va a `evidencia.md` y su conclusión, a `estado.md`. Después de cambiar `estado.md`: anotar el
cambio en su registro al final, correr `npm run estado:pagina` y republicar
`.publicar/estado/index.html` sobre el artefacto `401e3502-689a-4a72-a0d9-fa11369a23d9` (la
página para compartir; nunca se edita a mano).

## Antes de reportar una cifra

Los documentos viejos citan para «lo mismo» 440, 1 290, 1 216 y 2 241 oportunidades, y 294 o 561 en
radar principal. Son universos distintos, medidos mientras cambiaba la ventana del barrido, la
deduplicación y el clasificador. Todo número va con (a) fecha, (b) unidad —filas, procesos
distintos o códigos—, (c) clasificador y (d) si incluye obras y si incluye cerradas. Un número sin
eso no se compara con otro.

Hay un solo clasificador: `clasificacion.ts` → `clasificar()` da tramo, rol, sector y vigencia, y
corrige el lugar de la obra cuando una entidad nacional figura en Lima por su sede. Los cortes
siguen en `umbral.ts`. Se guarda en `oportunidades` (tramo, rol, sector, vigencia y la señal de
cierre) al detectar, y la corrida diaria lo mantiene: `reclasificacion.ts` revisa las señales de a
poco y recalcula la vigencia, que cambia con los días.

## Reglas firmes

- **El reCAPTCHA del SEACE no se resuelve, no se automatiza y no se evade.** Nada de navegadores
  sin cabeza contra el buscador ni servicios de captcha. La ficha la lee sólo la extensión que opera
  una persona, y la extensión nunca pulsa «Buscar» ni toca el código de verificación.
- Si un portal responde 403 a un cliente automático, no se disfraza el cliente: se busca la vía que
  el portal ofrece. No se desactiva la verificación TLS. Los clientes se identifican como lo que son.
- Lo que no se sabe se dice («Por confirmar», SIN_MONTO, SIN_UBICACION); nunca se supone. El
  defecto estructural de este proyecto ha sido **callar cuando no sabe**.
- Los datos abiertos nunca pisan un dato escrito por una persona o migrado del Excel: avisan.
- `historial` es de solo agregado (disparadores contra UPDATE/DELETE). Migraciones sólo hacia adelante.
- Una sola base: `data/licitation-auditor.db` (`DATABASE_PATH` en `.env`). **Respaldar antes de
  tocar datos reales:** `npm run respaldo` (local) o `npm run respaldo:github`.
- Español en todo: código, comentarios, pruebas (nombres que son frases), interfaz. Cero anglicismos
  en pantalla. Nunca mencionar «BPTrends». Los comentarios explican por qué, no qué.
- Cambios que forman datos (tabla, estado, relación) o cambian cómo trabaja Mónica: se consultan con
  Willy antes de construir.
- Los módulos de etapas anteriores (control de calidad, certificados, plantel) no se tocan salvo
  pedido explícito.

## Cómo se corre (en la Mac)

```bash
npm run dev          # http://localhost:3000
npm run verificar    # tsc --noEmit + vitest — correr antes de dar algo por hecho
npm test -- umbral busqueda nomenclatura cierre   # pruebas del radar
npm run respaldo:github                    # respaldo verificado, subido al repositorio privado
npx tsx scripts/radar-cobertura.ts         # cobertura del radar manual del 19/11 (sin red)
npx tsx scripts/cierre-sondeo.ts           # señal de cierre: validación y muestra (con red)
npx tsx scripts/fechas-contraste.ts        # fichas leídas contra datos abiertos (con red)
npx tsx scripts/clasificacion-recalcular.ts  # recalcula la clasificación guardada (con red; --sin-red)
npx tsx scripts/clasificacion-cartera.ts      # tipo, sector y canal de la cartera: ensayo; --aplicar escribe (sin red)
```

- Código en `github.com/llampayec/licitation-auditor` (privado); respaldos de la base en
  `llampayec/licitation-auditor-respaldos` (privado, aparte porque trae datos de GBO).
- API de datos abiertos: `https://contratacionesabiertas.oece.gob.pe/api/v1`. El cliente se
  identifica como `GBO-Cartera/1.0` con un contacto. Se alcanza desde la Mac, no desde
  contenedores ni máquinas virtuales.
- En el OCDS: `locality` = distrito, `region` = **provincia**, `department` = departamento, y sólo en
  la parte que convoca (`/record`, no `/search`). `tenderPeriod.endDate` repite la fecha de
  convocatoria: nunca usarlo como presentación. `numberOfTenderers` son participantes registrados:
  nunca usarlo como señal de cierre.
- Si un asistente trabaja esta carpeta desde Linux montado, **no debe correr `npm`**: reemplaza los
  binarios nativos de macOS.

## Mapa del radar

```
core/postulaciones/engine/busqueda.ts      barrido OCDS (ventana, páginas, criterios de entrada)
core/postulaciones/engine/umbral.ts        tramo guardado (único sitio de los cortes)
core/postulaciones/engine/clasificacion.ts clasificar(): tramo, rol, sector, vigencia (90 días)
core/postulaciones/engine/reclasificacion.ts señales de cierre de a poco y reclasificación diaria
core/postulaciones/engine/radar.ts         qué es el radar y su orden (primero el monto): registro del barrido y entrada a la cartera
core/postulaciones/engine/incorporacion.ts pasada de 15 min: el radar principal entra a la cartera, lo que cierra sin GBO sale, la vencida en preparación pasa a Presentada
core/postulaciones/engine/colaFichas.ts    procesos sin actualizar: fichas del SEACE por leer hoy, sacadas de la cartera (pantalla /convocatorias/sin-actualizar)
core/postulaciones/engine/fichaOportunidad.ts la ficha leída aplicada a una oportunidad detectada
core/postulaciones/engine/cierre.ts        señal de cierre en el registro OCDS
core/postulaciones/engine/ubicacion.ts     departamento desde /record
core/postulaciones/engine/fuentesWeb.ts    portales fuera del SEACE (tabla fuentes_web)
core/postulaciones/engine/montoBases.ts    monto leído de las bases (abreviados sin monto)
core/postulaciones/db/repo.ts              alta y actualización de oportunidades; la propuesta en preparación y sus tareas
core/postulaciones/engine/transiciones.ts  sincronizarPostulacion: abre la propuesta al preparar la propuesta y le carga la lista de tareas
core/postulaciones/checklist.ts            la lista de tareas (pantalla: components/postulaciones/ListaTareas.tsx)
core/centro/inicio.ts                      Centro de control: presentaciones por fecha, en preparación, detectadas en 7 días y su lista, notificaciones
core/cartera/tipologia.ts                  tipo de trabajo, sector y canal de cada proceso (hoja del Excel, clase, radar, objeto)
core/cartera/estado.ts                     el único estado (Por evaluar, En preparación, Presentada, Cerrada), desde decision y cerrado_en
core/cartera/decision.ts                   Preparar propuesta / Descartar / Volver a evaluar, el resultado que cierra, y la vencida en preparación que pasa sola a Presentada
core/cartera/cronograma.ts                 corregir y confirmar las fechas desde la ficha; color de la última revisión
extension/                                 lectura de la ficha del SEACE, operada por una persona
scripts/                                   sondeos y recálculos
```
