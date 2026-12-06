# CLAUDE.md — LICITATION-AUDITOR

Contexto para Claude Code. Escrito el 2026-12-05. Si algo de acá contradice a `HANDOFF.md` o a
`docs/HILO.md`, manda este archivo y `docs/plan.md`: esos dos son de etapas anteriores.

## Qué es

Plataforma interna de **GBO Ingenieros** (consultora peruana de supervisión de obra), construida por
**Maximize** (Willy dirige). Reemplaza el Excel con el que GBO sigue licitaciones públicas del Perú.
Usuarios: **Mónica** (operativa, lleva la cartera) y **Johvany** (analista, corre a mano cada día un
prompt de búsqueda). Next.js 16 · React 19 · TypeScript estricto · SQLite (`better-sqlite3`) ·
Vitest · Auth.js · extensión de Chrome en `extension/`.

## Cómo llegamos acá (importante)

El sistema se avanzó con mucho ensayo y error: se construyeron muchos módulos (control de calidad,
verificación de certificados, plantel, cartera, centro de control) antes de saber cuál era el cuello
de botella. El 2026-12-02 el cliente fijó tres objetivos, en este orden:

1. **Detectar oportunidades** igual que el criterio de GBO. ← **en esto estamos**
2. Indexarlas en una base única (oportunidades + procesos, clave propia tipo LIC-nnn).
3. Detectar cambios de fechas, elevaciones y pronunciamientos.

Dentro del punto 1 hubo dos fases:

- **Afinar el radar** para que encuentre lo que GBO encuentra. Hecho en lo esencial para el SEACE:
  de los 38 códigos SEACE del radar manual del 19/11, el barrido detecta 30 y los otros 8 están en
  la cartera (el barrido los salta a propósito) — recontado el 2026-12-05, `evidencia.md` §7; el
  «61%» del 3/12 es viejo y tenía tres códigos mal copiados. Montos coincidentes al céntimo 26 de
  28. **Fuera del SEACE (OxI, UNOPS/UNGM, BID/UE118, KfW) el radar trae ítems que no detectamos.**
- **Clasificar** lo encontrado según el criterio de GBO. **En curso, y es la fuente de las cifras que
  no cuadran entre documentos.** Ver la sección siguiente antes de reportar cualquier número.

Los módulos de las otras etapas (QC, certificados, plantel) existen y funcionan; no se tocan salvo
pedido explícito.

## La especificación

`docs/criterio/prompt_gbo.md` — el prompt que Johvany corre a mano, guardado verbatim. **Es la
especificación de la detección y de la clasificación.** No se edita; se discute con GBO. Lo esencial:

- Umbral: fuera de Lima, radar principal **> S/ 900 000** (estricto); complementario **> 200 000 y
  ≤ 900 000**; ≤ 200 000 fuera de seguimiento ordinario. **Lima Metropolitana y región Lima: todos
  los montos.** Nada se excluye: el tramo decide dónde se muestra, no si se guarda.
- Alcance: consultoría/supervisión **y** ejecución de obras, pero en cada sector **primero
  consultorías, después ejecución**.
- Barrido de 90 días hacia atrás **para rescatar convocatorias viejas que todavía tengan fecha de
  presentación futura** — no para acumular todo lo de 90 días (este malentendido causó el inflado).
- Dato faltante → «Por confirmar» / REVISAR, nunca exclusión ni suposición.

## Por qué las cifras no cuadran — leer antes de reportar un número

Los documentos de `docs/` citan, para «lo mismo», 440, 1 290, 1 304, 1 216 y 2 241 oportunidades, y
294, 313 y 561 en radar principal. No son errores de cálculo: son **universos distintos** medidos en
días distintos mientras el sistema cambiaba. Las causas:

1. **La ventana del barrido cambió tres veces**: 1 mes → 3 meses → 4 meses (`MESES_DE_BARRIDO` en
   `core/postulaciones/engine/busqueda.ts`), y se quitó el tope de 40 páginas. Cada cambio
   multiplicó el universo. Hoy la base va de 2026-09-01 a 2026-12-03.
2. **Filas ≠ procesos.** El OECE publica a veces la misma convocatoria con dos `ocid`; y una
   reconvocatoria (sufijo -1, -2…) es el mismo proceso. Se deduplicó y consolidó el 2026-12-05
   (`scripts/consolidar-reconvocatorias.ts`). La nomenclatura **no** es única en el país
   (`MDA` = varias municipalidades): la identidad es entidad + raíz + año, nunca la nomenclatura sola.
3. **Dos clasificadores que no aplican la misma regla:**
   - `core/postulaciones/engine/umbral.ts` → `tramoDe()`. Es el que se **guarda** en
     `oportunidades.tramo` y el que ve la interfaz. Usa el departamento de la entidad convocante
     según el OCDS (columna `region`, que en realidad guarda el **departamento**).
   - `core/postulaciones/engine/criterio.ts` → `juzgar()`. Sólo lo usa `scripts/criterio-ver.ts`.
     Infiere Lima por el nombre de la entidad, **exceptúa ministerios y programas nacionales** (sede
     en Lima, obra en provincia) y calcula rol (consultoría/ejecución) y sector.
   - Divergencia medida el 2026-12-05: de 561 PRINCIPAL, 119 entran por la regla de Lima y 14 de
     ésas son entidades nacionales que `juzgar()` no trataría como limeñas. **Pendiente: unificar en
     un solo módulo** (el que se guarda debe incluir la excepción de nacionales, rol y sector).
4. **Consultoría y ejecución se apilan.** De 561 PRINCIPAL, 178 son `services` y 383 `works`. El
   negocio de GBO es la supervisión; el prompt incluye obras pero las ordena después. Un número de
   «radar principal» sin separar rol no es comparable con lo que GBO percibe.
5. **No se distingue vivo de cerrado.** Ninguna oportunidad tiene fecha de presentación (no está en
   los datos abiertos). Con mediana de 46 días convocatoria→presentación, la mayoría de lo detectado
   en 90 días ya cerró. GBO dice que no hay ni 17 licitaciones por semana; el sistema dice 561.
   Planteo completo: `docs/criterio/problema_vigencia.md`.

**Regla para reportar cifras:** todo número va con (a) fecha de la medición, (b) unidad — filas,
procesos distintos o convocatorias —, (c) qué clasificador y (d) si incluye obras o sólo
consultoría, y si incluye cerradas. Un número sin eso no se compara con otro.

## Lo siguiente, en orden

1. **Hecho el 2026-12-05: sondeo de cierre** (`docs/criterio/evidencia.md` §6). Regla en
   `core/postulaciones/engine/cierre.ts`: `awards`, `contracts`, `awardNotice`,
   `evaluationReports` o título «Presentación de propuestas». **`numberOfTenderers` es una
   trampa**: son participantes registrados y aparece antes del cierre. Con señal, cerrada es un
   hecho (0 falsas alarmas en 9). Sin señal **no se sabe**: el OCDS suele dejar de publicar antes de
   la presentación, y 17 procesos cancelados, nulos o desiertos de la cartera no muestran nada.
   ~250 de 546 del radar principal ya traen prueba de cierre. Falta que Willy decida el estado de
   lo que no tiene señal.
2. **Unificar la clasificación** en un solo módulo que guarde tramo + rol + sector + vigencia, con
   pruebas, y recalcular (`scripts/tramo-recalcular.ts`).
3. Mostrar el radar como lo pide el prompt: por sector, consultoría primero, vivas primero.
4. Recién después: base única (objetivo 2) y cambios de fechas (objetivo 3).

Preguntas abiertas a GBO (no decidir por ellos): si el Callao cuenta como Lima (7 convocatorias); si
siguen obras para anticipar su supervisión (listar 383 o cruzar por CUI); dos montos que discrepan
del radar (CP-ABR-1-2026-MDP/C-1 sin explicar; CP CON-SM-1-2026-GRL/UELS/CS-1 explicado el 5/12:
la cartera apunta al `ocid` de la convocatoria anulada de marzo, ver `evidencia.md` §8).

Fechas (medido el 5/12, `evidencia.md` §8): convocatoria y fin de consultas salen confiables del
OCDS; absolución e integración también, salvo en procesos reintegrados; la presentación sólo está
en la ficha. Los agregadores (todolicitaciones.pe, perupymes.com, perulicitaciones.com) no sirven
como fuente de presentación: copian el OCDS o no cubren lo que sigue GBO (1 de 28).

## Reglas firmes

- **El reCAPTCHA del SEACE no se resuelve, no se automatiza y no se evade.** Nada de navegadores
  sin cabeza contra el buscador ni servicios de captcha. La ficha la lee sólo la extensión que opera
  una persona. La fecha de presentación vive únicamente ahí (verificado tres veces: no está en los
  datos abiertos ni en las bases).
- Si un portal responde 403 a un cliente automático, no se disfraza el cliente: se busca la vía que
  el portal ofrece. No se desactiva la verificación TLS.
- Lo que no se sabe se dice («Por confirmar», SIN_MONTO, SIN_UBICACION); nunca se supone. El
  defecto estructural de este proyecto ha sido **callar cuando no sabe**.
- Los datos abiertos nunca pisan un dato escrito por una persona o migrado del Excel: avisan.
- `historial` es de solo agregado (disparadores contra UPDATE/DELETE). Migraciones sólo hacia adelante.
- Una sola base: `data/licitation-auditor.db` (`DATABASE_PATH` en `.env`). **Respaldar antes de
  tocar datos reales:** `npm run respaldo`.
- Español en todo: código, comentarios, pruebas (nombres que son frases), interfaz. Cero anglicismos
  en pantalla. Nunca mencionar «BPTrends». Los comentarios explican por qué, no qué.
- Cambios que forman datos (tabla, estado, relación) o cambian cómo trabaja Mónica: se consultan con
  Willy antes de construir.

## Cómo se corre (en la Mac)

```bash
npm run dev          # http://localhost:3000
npm run verificar    # tsc --noEmit + vitest — correr antes de dar algo por hecho
npm test -- umbral busqueda nomenclatura   # pruebas del radar
npm run respaldo
npx tsx scripts/criterio-ver.ts            # juzgar() sobre la base
npx tsx scripts/tramo-recalcular.ts        # recalcula oportunidades.tramo
```

- API de datos abiertos: `https://contratacionesabiertas.oece.gob.pe/api/v1`. Exige `User-Agent` de
  navegador (si no, 403). Sólo se alcanza desde la Mac, no desde contenedores ni VMs.
- En el OCDS: `locality` = distrito, `region` = **provincia**, `department` = departamento, y sólo en
  la parte que convoca (`/record`, no `/search`). `tenderPeriod.endDate` repite la fecha de
  convocatoria: nunca usarlo como presentación.
- Si un asistente trabaja esta carpeta desde Linux montado, **no debe correr `npm`**: reemplaza los
  binarios nativos de macOS.

## Mapa del radar

```
core/postulaciones/engine/busqueda.ts      barrido OCDS (meses, páginas, criterios de entrada)
core/postulaciones/engine/umbral.ts        tramo guardado (único sitio de los cortes)
core/postulaciones/engine/criterio.ts      juzgar(): Lima/nacionales, rol, sector — por unificar
core/postulaciones/engine/ubicacion.ts     departamento desde /record
core/postulaciones/engine/fuentesWeb.ts    portales fuera del SEACE (tabla fuentes_web)
core/postulaciones/engine/montoBases.ts    monto leído de las bases (abreviados sin monto)
core/postulaciones/db/repo.ts              alta y actualización de oportunidades
scripts/                                   sondeos y recálculos (cierre-sondeo, tramo-recalcular…)
```

## Documentos que valen

- `docs/plan.md` — lista de trabajo vigente.
- `docs/criterio/prompt_gbo.md` — la especificación.
- `docs/criterio/evidencia.md` — lo medido, con fecha y cómo repetirlo (algunas cifras quedaron
  viejas; ver «Por qué las cifras no cuadran»).
- `docs/criterio/problema_vigencia.md`, `problema_deteccion.md`, `problema_portales.md`.
- `docs/arquitectura/escalera_de_fuentes.md` — de dónde sale cada dato y cuándo dejar de buscarlo.
- `HANDOFF.md`, `docs/HILO.md`, `docs/handoff_*` — historia; útiles para contexto, no son el plan.

## Pendientes de higiene

- Hecho el 2026-12-05: todo comprometido; `.gitignore` excluye `.env*` salvo `.env.example`.
- 2026-12-05: se quitaron del historial `_to_delete/`, `.transferencia/` y `cinco-correcciones.tgz`
  (PDF de certificados, bases de demostración); los hashes anteriores a esa fecha cambiaron. Copia
  del `.git` previo en `../LICITATION-AUDITOR-git-antes-de-limpiar-20261205.tgz`. El historial sí
  lleva, por decisión del usuario, los Excel de la cartera de GBO.
- Código y respaldos van a dos repositorios privados de GitHub: ver `docs/respaldos.md`.
  `npm run respaldo:github` respalda y sube.
- `core/postulaciones/engine/oxi.ts` está superado por `fuentesWeb.ts` pero sigue colgado de un botón.
