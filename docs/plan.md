# Plan de trabajo — LICITATION-AUDITOR

Única lista vigente. La arquitectura de fuentes está en `docs/arquitectura/escalera_de_fuentes.md`:
antes de construir una fuente o un lector nuevo, se decide contra ese documento. Lo que cada
pieza terminada demostró, con número y fecha, se anota en `docs/criterio/evidencia.md`; ese
registro es el argumento a favor de la plataforma y crece con la construcción. Reemplaza al tablero de 75 ítems, que es de la etapa de interfaz
y quedó fuera de alcance. Se ordena por los tres puntos que fijó el cliente el 2026-12-02:
detectar oportunidades, indexarlas en una base general, detectar cambios en fechas y
elevaciones. Nada entra ni sale de esta lista sin que Willy lo decida.

Actualizado: 2026-12-05

Estado: todo lo hecho hasta el 5/12 está comprometido (0a39c8d, b2c1b43, 13036fb). 660 pruebas
en 58 archivos, todas pasando. `CLAUDE.md` resume el estado y manda junto con este archivo.

## Al 2026-12-05 — lo siguiente, en orden

Las secciones de abajo son el registro por objetivo; este es el orden de trabajo vigente.

1. **HECHO (2026-12-05) — sondeo de cierre.** Resultado en `docs/criterio/evidencia.md` §6:
   con señal en el OCDS, cerrada es un hecho (0 falsas alarmas en 9); sin señal no se sabe (25%
   de lo ya presentado en la cartera la trae). ~250 de 546 del radar principal ya tienen prueba
   de cierre. Regla en `core/postulaciones/engine/cierre.ts`, con pruebas.
   **Decisión pendiente de Willy:** qué estado lleva lo que no tiene señal (ver paso 2).
2. **Unificar la clasificación** en un solo módulo que guarde tramo + rol + sector + vigencia.
   Hoy `umbral.ts` → `tramoDe()` es lo que se guarda y no exceptúa entidades nacionales;
   `criterio.ts` → `juzgar()` sí, y calcula rol y sector, pero sólo lo usa un script. Medido el
   2026-12-05: de 561 PRINCIPAL, 14 son entidades nacionales que entran por la regla de Lima.
   Con pruebas, y recalcular con `scripts/tramo-recalcular.ts`.
3. Mostrar el radar como lo pide el prompt: por sector, consultoría primero, vivas primero.
4. Recién después: base única (objetivo 2) y cambios de fechas (objetivo 3).

Hecho desde el 3/12: tramo guardado (`umbral.ts`, migración 045); departamento desde `/record`
(`ubicacion.ts`); reconvocatorias consolidadas por entidad + raíz; estados de oportunidad
reducidos a NUEVA / EN_CARTERA / DESCARTADA (migración 044); una sola cartera con lo
detectado en radar principal; portales fuera del SEACE con navegador y adaptadores (041–043).

Cifras: antes de comparar dos números, leer «Por qué las cifras no cuadran» en `CLAUDE.md`.
Las de las secciones de abajo son del 3/12 y de otro universo (barrido de 3 meses, sin
consolidar).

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
- **1.1 HECHO** — pruebas tras el fallback de sector (al 5/12, 660 pasando).
- **1.2 HECHO** — `criterio.ts` y sus pruebas comprometidos en 94b0556.
- **1.3 RESUELTO (2026-12-03)** — Sí publican. CP-ABR-2-2026-MDSRO/CS-1 publicó «Bases
  Administrativas» el mismo día de la convocatoria, como PDF directo, y el monto está en el
  punto 1.4 del Capítulo I, página 19 de 107: «CUANTÍA DE LA CONTRATACIÓN … S/ 111,145.08».
  Pero el PDF es un escaneo (Epson Scan 2, 58 MB, sin capa de texto: pdftotext saca 462
  caracteres de 107 páginas y son los sellos de foliación). El escaneo es limpio y legible,
  así que el OCR lo leerá bien. Falta instalar el idioma español de Tesseract: las pruebas
  reportan «Failed loading language 'spa'».
- **1.4 EN CURSO** — Extracción del monto desde las bases. Hecho el núcleo:
  `core/postulaciones/engine/montoBases.ts`, función pura con 9 pruebas sobre el texto real de
  los dos documentos. Corrección respecto de lo anotado más temprano hoy: **los dos usan
  «cuantía de la contratación»**, con la misma frase declarativa «asciende a la suma de». Lo
  que decía «valor referencial» era el TDR, no las bases, y ahí aparece solo como título de
  tabla. El lugar correcto a leer son las bases, que además son el documento que se publica el
  día de la convocatoria. «Valor referencial» queda como ancla secundaria para documentos
  viejos, y lo que sale de un título de tabla se marca como no firme.
  Falta la parte que baja el PDF y le pasa las páginas: texto si hay capa, OCR si no, cortando
  en cuanto aparezca el ancla. Corre en la Mac, porque el contenedor no alcanza la red del
  OECE y el OCR vive ahí.
- **1.4b MEDIDO (2026-12-03)** — Muestra de 15 de los 214 abreviados sin monto. Los 15
  publicaron documento. El extractor leyó 13, con 12 lecturas firmes, sobre documentos que no
  lo diseñaron. Comercialmente es flojo: **3 de 13 pasan los S/ 200,000 y ninguno los
  S/ 900,000**, con mediana de S/ 144,997. Extrapolado a los 214, unos cincuenta
  complementarios y nada para el radar principal. Leer las bases sirve para **limpiar**, no
  para encontrar: convierte 214 REVISAR permanentes en unos 160 FUERA fundamentados y unos 50
  complementarios reales. Aprobado como trabajo posterior, acotado a las páginas 8 a 25.


- **1.6 EN CURSO** — Los portales que no publican en el SEACE. El prompt nombra dieciséis
  fuentes obligatorias y los datos abiertos del OECE cubren una.
  Estado anterior: existía `oxi.ts`, que cubría solo OxI, y estaba muerto por tres razones a la
  vez — exigía `ANTHROPIC_API_KEY` (vacía; el proveedor configurado es Groq), dependía de la
  herramienta de búsqueda web de Claude, que Groq no tiene, y la corrida diaria nunca lo
  llamaba. Cero oportunidades con fuente OXI en la base.
  Construido el 2026-12-03: tabla `fuentes_web` (migración 040) con los nueve portales del
  prompt; `core/postulaciones/engine/fuentesWeb.ts`, que **navega por nuestra cuenta y deja al
  modelo solo la extracción**, de modo que sirve cualquier proveedor y la misma página da el
  mismo resultado; la instrucción `lector_portal`; y el enganche en `run.ts`, al lado del
  barrido del SEACE. Nueve pruebas, sin red ni modelo. Agregar un portal es agregar una fila.
  Pendiente: correrlo contra los portales de verdad y ver qué devuelve cada uno; y retirar
  `oxi.ts`, que queda superado pero sigue colgado de un botón de la interfaz.

## 2 · Indexar en una base general

No empieza hasta que el detector encuentre también lo que no es del SEACE: una base unificada
a la que le falta una clase entera de oportunidad nace incompleta.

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

## Defecto encontrado el 2026-12-03 con el radar de Johvany

El radar del 19/11 es la primera vez que tenemos el resultado real del prompt para comparar.
Lista 38 códigos del SEACE. Nuestra detección automática tenía 14; otros 7 estaban en la
cartera importada del Excel de Mónica; 17 no estaban en ninguna parte. La detección
reproducía el **37%** de lo que él ve. De los montos que compartimos, 18 de 19 coinciden al
céntimo (difiere CP CON-SM-1-2026-GRL/UELS/CS-1: radar 2,311,691.38 contra nuestro
2,499,125.80, sin resolver).

Dos defectos lo explican entero.

1. **Piso de monto al ingresar.** El criterio de abreviados tenía `valor_min = 1,000,000`:
   todo abreviado con monto publicado por debajo del millón se descartaba sin dejar rastro.
   Los diez abreviados que faltaban están todos por debajo del millón. Borraba la banda
   complementaria (200k–900k) y la regla de Lima (cualquier monto). Y explica por qué los 214
   abreviados detectados venían todos sin monto: eran los únicos que sobrevivían al filtro.
   Corregido en `db/migrations/039_sin_piso_de_monto.sql`, con prueba que lo guarda.
2. **Barrido de un solo mes.** El prompt pide «como mínimo los últimos 90 días». El barrido
   traía el mes en curso. Los siete procesos restantes, todos por encima del millón, pasan el
   filtro y quedaron fuera por la ventana. Corregido: `MESES_DE_BARRIDO = 3`.

**Medido tras corregir (2026-12-03, corrida EJEC-20261203-1545-IUYD):**

- Oportunidades: **440 → 1.290**. Octubre 629, noviembre 627, diciembre 34.
- Abreviados con monto publicado: **1 → 588**. El piso descartaba 587 procesos cuyo monto los
  datos abiertos ya publicaban, sin leer ningún PDF.
- Cobertura del radar del 19/11: la detección pasa de **37% a 61%**; con la cartera importada,
  79%.

Quedan ocho de los 38 sin aparecer. Dos pertenecen a entidades de las que no tenemos ni un
solo proceso (GRP-PECHP y GR-CUSCO-GRTC); los otros seis son de entidades que sí cubrimos, así
que se perdieron uno a uno, por palabra del objeto o por quedar antes de octubre.

Dos montos discrepan con el radar y hay que resolverlos leyendo las bases, que legalmente
priman: CP CON-SM-1-2026-GRL/UELS/CS-1 (radar 2.311.691,38 contra nuestro 2.499.125,80) y
CP-ABR-1-2026-MDP/C-1 (132.531,89 contra 270.943,40).

**Hallazgo para la fase 2:** el número final de la nomenclatura es el número de convocatoria.
`CP-ABR-11-2026-MDL/CH-1` y `CP-ABR-11-2026-MDL/CH-2` son el mismo procedimiento reconvocado,
con el mismo monto. La base unificada tiene que indexar por la raíz, no por la nomenclatura
completa, o contará dos veces lo que es uno y perderá el hilo entre convocatorias.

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
