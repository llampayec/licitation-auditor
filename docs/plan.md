# Plan de trabajo — LICITATION-AUDITOR

Única lista vigente. Reemplaza al tablero de 75 ítems, que es de la etapa de interfaz
y quedó fuera de alcance. Se ordena por los tres puntos que fijó el cliente el 2026-12-02:
detectar oportunidades, indexarlas en una base general, detectar cambios en fechas y
elevaciones. Nada entra ni sale de esta lista sin que Willy lo decida.

Actualizado: 2026-12-03

---

## 1 · Detectar oportunidades — mismo resultado que el prompt

El prompt de GBO está guardado verbatim en `docs/criterio/prompt_gbo.md` y es la
especificación de la detección.

Hecho
- `core/postulaciones/engine/criterio.ts`: umbrales (900k / 200k estrictos), regla de Lima,
  ministerios nacionales exceptuados, sectores, rol consultoría/ejecución, `juzgar()`.
- 11 pruebas en `tests/postulaciones/criterio.test.ts`.
- Fallback de sector por entidad (`SECTOR_POR_ENTIDAD`); `tsc --noEmit` pasa.

Pendiente
- **1.1** Correr `npm test` y `npx tsx scripts/criterio-ver.ts` tras el fallback de sector.
- **1.2** Commit de `criterio.ts`, sus pruebas, `scripts/criterio-*` y `docs/criterio/prompt_gbo.md`.
- **1.3 BLOQUEANTE** — ¿los Concursos Públicos Abreviados publican bases con TDR al momento
  de convocar? Se contesta con una corrida de `scripts/bases-cronograma-prueba.mjs` sobre uno
  de los 214. De esto depende todo el punto siguiente.
- **1.4** Si 1.3 es sí: extraer del TDR el valor referencial y la experiencia exigida al postor.
  Entra marcado como dato extraído, con su página, en estado por confirmar — nunca al mismo
  nivel que un dato publicado por la fuente.
- **1.5** Cobertura de las 14 secciones del prompt. Hoy cubrimos sectores y umbrales. Faltan
  multilaterales y OxI/APP (BID, Banco Mundial, CAF, KfW, UNOPS, UNGM), que no están en OCDS
  y hoy los trae Mónica a mano.

Medición de referencia (2026-12-03)
- 440 detectadas en 22 días hábiles = 20 por día hábil.
- 280 sin monto publicado, de las cuales 214 son Concurso Público Abreviado.
- De las 160 con monto, 1 sola es abreviada y 98 son Licitación Pública (obra).

## 2 · Indexar en una base general

Pendiente
- **2.1** Unificar `oportunidades` y `procesos` en una sola lista con identificador propio
  y estado. Es la «sola fuente» que pidió GBO: sin apartado para lo que calza y lo que no,
  sin apartado para lo que tiene monto por publicar. El prompt ya lo resuelve dentro de la
  fila: dato faltante va como «Por confirmar» y la evaluación es REVISAR, no exclusión.
- **2.2** Cartera histórica como archivo que no se actualiza (sección 12 del prompt). Es lo
  que impide que la lista diaria crezca sin techo.

Dimensionamiento (2026-12-03)
- Ventana convocatoria → presentación en la cartera real: mediana 46 días calendario
  (p25 33, p75 69, n=92).
- Población abierta en régimen: 650 a 900 procesos simultáneos. Converge, no crece.
- El acumulado a tres meses (~1.700) es archivo, no carga diaria.

## 3 · Detectar cambios en fechas, elevaciones y otros

Hecho
- Motor de diferencias con la jerarquía de fuentes corregida: los datos abiertos ya no
  sobrescriben un dato humano ni uno migrado del Excel; avisan y lo cuentan.
- Reversión de la corrida del 2026-12-02 aplicada; la segunda corrida no movió ninguna fecha.
- 588 pruebas pasando.

Pendiente
- **3.1** Medir la tasa de cambio en régimen: una semana de corridas diarias seguidas.
  Tenemos dos corridas y ambas son de primer contacto, donde todo parece cambio (la segunda
  tocó 92 de 105 procesos). Sin este número no se puede prometer cuántos minutos de clics
  al día cuesta operar la plataforma.
- **3.2** Cola diaria derivada: qué fichas se abren hoy. Entra el proceso con release nuevo
  en datos abiertos, el que tiene presentación dentro de la banda de urgencia, y el que
  lleva demasiados días sin verificar con la fecha acercándose. Clasificación del prompt:
  ≤72 h URGENTE, 4–7 días PRÓXIMO, >7 días PLANIFICAR.
- **3.3** Elevaciones y pronunciamientos del OECE: sin verificar si gob.pe se puede barrer.
  Rechaza los pedidos desde el contenedor; hay que probarlo desde la Mac.

## Hechos establecidos que no hay que volver a discutir

- La fecha de presentación de ofertas no está en los datos abiertos: 0% de cobertura.
  `tender.tenderPeriod` repite la fecha de convocatoria. Verificado tres veces.
- El único lugar donde vive esa fecha es la ficha del SEACE, detrás de reCAPTCHA invisible.
  El sistema no lo resuelve, no lo automatiza y no lo evade.
- Un agregador republica `tenderPeriod` rotulado «presentación de ofertas» y se contradice
  en su propia página. Es el mecanismo por el cual un chatbot devuelve fechas falsas.
- No tenemos ni un solo caso comprobado de una fecha equivocada en un archivo de GBO.
  Ningún proceso tiene fecha de presentación de la ficha y del Excel a la vez, así que nunca
  se comparó. Queda un caso verificable: CP CON-SM-1-2026-GRSM-PEAM-CS-1, el Excel dice 16/12.

## Deuda fuera de los tres objetivos — no tocar sin decisión

- Destino de los 87 fixtures modificados en `tests/cartera/fixtures/ocds/`.
- PRO-0080 quedó con `valor_referencial = 0` donde antes estaba vacío.
- Tres preguntas abiertas a GBO: dónde vive la corrida diaria; si las obras entran a la
  lista principal; cuáles de las 16 fuentes del prompt importan de verdad.
