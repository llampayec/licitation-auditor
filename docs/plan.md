# Plan de trabajo — LICITATION-AUDITOR

Única lista vigente. Reemplaza al tablero de 75 ítems, que es de la etapa de interfaz
y quedó fuera de alcance. Se ordena por los tres puntos que fijó el cliente el 2026-12-02:
detectar oportunidades, indexarlas en una base general, detectar cambios en fechas y
elevaciones. Nada entra ni sale de esta lista sin que Willy lo decida.

Actualizado: 2026-12-03

Estado: criterio comprometido en e1b692b. 589 pruebas en 52 archivos, todas pasando.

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
- **1.3 RESUELTO (2026-12-03)** — Sí publican. CP-ABR-2-2026-MDSRO/CS-1 publicó «Bases
  Administrativas» el mismo día de la convocatoria, como PDF directo, y el monto está en el
  punto 1.4 del Capítulo I, página 19 de 107: «CUANTÍA DE LA CONTRATACIÓN … S/ 111,145.08».
  Pero el PDF es un escaneo (Epson Scan 2, 58 MB, sin capa de texto: pdftotext saca 462
  caracteres de 107 páginas y son los sellos de foliación). El escaneo es limpio y legible,
  así que el OCR lo leerá bien. Falta instalar el idioma español de Tesseract: las pruebas
  reportan «Failed loading language 'spa'».
- **1.4** Extracción del monto desde las bases. Dos cosas que cambian el diseño respecto de
  lo estimado el 2026-12-02:
  · El vocabulario cambió con la ley nueva. Bajo la Ley 32069 y el DS 009-2025-EF el campo se
    llama «cuantía de la contratación»; el documento del MTC que leímos ayer, de régimen
    anterior, decía «valor referencial». Anclar en un solo término pierde el otro régimen.
  · Las bases mandan. Nota al pie 8 de las bases: si la cuantía de las bases contradice a la
    de la ficha del SEACE, prima la de las bases. No es una fuente de reemplazo, es la fuente
    que legalmente gana.
  · El monto vive en el Capítulo I, temprano. Conviene reconocer por páginas hasta encontrar
    el ancla, no procesar las 107.
  · Entra marcado como dato extraído, con su página, en estado por confirmar.
- **1.4b** Resultado del primer caso: S/ 111,145.08, por debajo del piso de S/ 200,000, o sea
  FUERA del seguimiento comercial. No todos los 214 abreviados son oportunidades perdidas;
  parte son supervisiones municipales chicas. La proporción no se sabe sin leerlos.
- **1.5 HECHO (2026-12-03)** — Vocabulario de sectores ampliado sobre las redacciones reales
  que se perdían: movilidad urbana, vías locales, calles, avenidas, pavimento, asfalto, berma,
  peatonal, vehicular y trocha para Carreteras; «I.E» para Colegios; «sub estación» separado,
  eléctrico, electromecánico, energético, alumbrado, luminaria, red secundaria y transmisión
  para Energía; biomédico para Salud. Resultado medido sobre las 440: **111 → 61 sin sector**.
  Los 61 que quedan son obras que de verdad no caen en los seis sectores de GBO —complejos y
  campos deportivos, espacios públicos, mercados municipales, centros culturales, defensas
  ribereñas— y según el prompt van a la sección 9, obras en general. Que queden sin sector es
  el resultado correcto, no un hueco.
  Queda anotado en el código que el orden de la lista decide los casos de frontera: una
  subestación eléctrica dentro de un campus universitario cae en Educación porque Educación
  va antes que Energía. Si GBO lo quiere al revés, se cambia el orden de la lista y nada más.
- **1.6** Cobertura de las 14 secciones del prompt. Faltan multilaterales y OxI/APP (BID,
  Banco Mundial, CAF, KfW, UNOPS, UNGM), que no están en OCDS y hoy los trae Mónica a mano.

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
