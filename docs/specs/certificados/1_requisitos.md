# Validación de certificados de experiencia — Requisitos

**Estado:** borrador para aprobación · 21/11/2026
**Fuente:** notas de Willy del 21/11/2026, Ley N.º 32069 y su reglamento (D.S. 009-2025-EF), y lo
construido el 20/11/2026 (ver `docs/repositorio.md`, «Validación de certificados»).
**Siguiente documento:** `2_diseno.md`.

## 1. El problema, en los términos de GBO

Antes de presentar una propuesta hay que revisar, certificado por certificado, si la experiencia
que acredita va a ser aceptada. Hoy eso se hace a mano y es el cuello de botella que GBO anunció.

El principio que gobierna todo lo demás: **no presentar información falsa.** No es una regla más de
la lista, es la razón de la lista. Un certificado que dice algo que los registros de la entidad no
dicen es un riesgo de descalificación, y en el marco nuevo el riesgo ya no es solo perder el
concurso.

De ahí se sigue el criterio de diseño de todo este módulo: el sistema **detecta y muestra
discrepancias**; no decide si una experiencia vale. Un traslape puede estar perfectamente
justificado y eso solo lo sabe quien estuvo en la obra.

## 2. Lo que ya está construido

Seis reglas corren sobre los datos propios (`core/repositorio/verificacion.ts`): sin colegiatura,
antes de la colegiatura, sin fecha de término, sin certificado que respalde, fechas que no coinciden
entre el papel y el cargo registrado, y traslapes. Los reparos se ven en la ficha del profesional
y contados en la lista del repositorio. Un certificado se ata a la obra que acredita y se le anota
el periodo que dice el papel.

Al 21/11/2026: 17 profesionales, 69 certificados · 56 atados, 13 sueltos · 0 con periodo anotado ·
17 sin fecha de colegiatura. Seis profesionales con al menos un reparo que bloquea.

Todo eso compara **los datos de GBO contra sí mismos**. Lo que sigue es contrastarlos contra la
fuente oficial, que es donde mira el comité.

## 3. Contrastar contra la fuente, no contra nosotros mismos

Las fechas del certificado de trabajo tienen que coincidir con lo que dice el registro de la obra.
Tres fuentes, en orden de a quién se le cree:

1. **La misma entidad**, en la constancia que ella emite.
2. **Infobras** (Contraloría), que registra la ejecución de la obra.
3. **Invierte.pe** (MEF), que registra la inversión.

Son dos páginas y dos códigos distintos, y conviene no confundirlos:

| Código | Qué identifica | Dónde se consulta |
|---|---|---|
| **CUI** | Código Único de Inversiones | `ofi5.mef.gob.pe/invierte/consultapublica/consultainversiones` |
| **SNIP** | El proyecto de inversión pública | `infobras.contraloria.gob.pe/InfobrasWeb/Mapa/Index` |

**La búsqueda no depende de tener el código.** Si el certificado no lo trae, el sistema lo busca
por el nombre de la obra, y busca primero en esas dos páginas antes que en cualquier otra. Hallar
el código es parte del trabajo, no un requisito previo.

**Decidido el 21/11 sobre cómo se leen los certificados.** El lector es el mismo del control de
calidad (`core/qc/extraccion.ts`): capa de texto con `pdftotext`, página escaneada rasterizada a
300 ppp y pasada por Tesseract, y un lector en JavaScript como respaldo. Un PDF «que no se puede
copiar» es una de dos cosas, y conviene medir cuántos son cada una: si es imagen escaneada hace
falta OCR, y si tiene capa de texto con la copia restringida, `pdftotext` lo lee igual, porque esa
restricción es un permiso del archivo y no un candado. Una fecha que salió de OCR con confianza
baja no entra como dato verificado: genera un reparo de falta de dato para que alguien la lea.

**Requisito del equipo, descubierto el 21/11 en la Mac de desarrollo.** Tener Tesseract instalado
no es tenerlo funcionando: sin `spa.traineddata` responde a `--version` y falla al reconocer. Como
el reconocimiento falla página por página dentro de un `try`, el resultado era un PDF escaneado que
volvía vacío *diciendo que se había leído bien* —peor que un error, porque nadie lo nota. Ahora el
modo nativo exige que los idiomas estén instalados (`tesseract --list-langs`) y, si falta uno, usa
el lector en JavaScript, que trae los suyos. Una página de la que no se sacó texto se declara
ilegible y bloquea, en vez de pasar por leída.

En la Mac: `brew install tesseract-lang`.

**El código se detecta por su etiqueta, no por su formato.** CUI y SNIP son ambos numéricos y de
largo parecido, de modo que un número suelto no dice cuál es. Se busca la etiqueta —«CUI», «Código
Único de Inversiones», «SNIP»— y se captura el número que va al lado; un número sin etiqueta es un
candidato, no un hallazgo. La confirmación no es el formato sino la consulta: si el código devuelve
una obra cuyo nombre se parece al de la experiencia, es ese.

## 3.bis Hallazgo del 21/11: Infobras tiene una API y responde por nombre

Inspeccionado el portal en el navegador. **Infobras no es una aplicación JSF**: es ASP.NET MVC con
un mapa Leaflet y una API JSON en el mismo origen, con campos de id estables (`#NombreEntidad`,
`#NombreObra`, `#inf-unified-q`, `#searchBtn`).

El endpoint que importa:

```
GET /infobrasweb/Mapa/busqueda/obrasnombre?term=<nombre de la obra>
```

Devuelve `{ Code, Description, Result: [ … ] }` y cada obra del `Result` trae, entre otros campos:

| Campo | Qué es |
|---|---|
| `Codigo` | el id de la obra en Infobras, con el que se pide el detalle |
| `CodigoUnicoInversion` | el **CUI** |
| `CodigoSnip` | el **código SNIP** |
| `CodigoEntidadPublica` | la entidad |
| `CodigoEstadoObra` | el estado de la obra |
| `NombreObra` | el nombre oficial |

**Esto cambia la estrategia de los códigos.** Lo decidido en la sección 3 —detectar el código en el
PDF por su etiqueta— deja de ser la vía de entrada: se busca por nombre de obra y la API devuelve
los dos códigos. El código que traiga el certificado pasa a ser una comprobación cruzada, que es
mejor papel para él: si el código del papel no es el que Infobras da para esa obra, eso mismo es un
reparo.

Y responde la pregunta de rellenar automáticamente: **para Infobras no hace falta señalar dónde
hacer clic.** La extensión puede pedir el dato con un GET desde el propio origen y llenar la línea
del reporte. Señalar dónde hacer clic queda como respaldo para lo que la API no conteste.

Dos cosas que el nombre no resuelve solo, y hay que diseñar en consecuencia:

- **El nombre casi nunca coincide exacto.** Los nombres de GBO salen de los certificados y los de
  Infobras son los oficiales en mayúsculas. La extensión propone candidatos, una persona confirma
  cuál es una vez, y desde ahí la obra guarda su `Codigo` y sus dos códigos. Es el mismo trato que
  se le dio al atado de certificados: atar lo inequívoco y dejar lo ambiguo para la mano.
- **Es un endpoint interno y sin documentar.** Puede cambiar sin aviso, de modo que la línea del
  reporte tiene que degradar sola: si la consulta falla, vuelve a mostrar «por consultar» con el
  nombre para copiar y el enlace, que es lo que ya hay.

**Invierte.pe, inspeccionado el mismo día: pide captcha.** Campos `#txtCodigoFiltro`
(name `COD_UNICO`, el CUI), `#txtNombreFiltro` (name `DES_NOMBRE`), `#txtCaptchaText` y `#btnBuscar`.
Eso reparte el trabajo de una manera que conviene: Infobras es automático y gratuito, y como
devuelve el CUI, el paso por Invierte.pe queda prellenado por código, de modo que a la persona le
toca un captcha y nada más. Resolver captchas por cuenta de la persona no se hace, y la tabla de
resultados no se lee sola porque está detrás de él.

Construido el 21/11: migración `029_obra_oficial.sql` (la obra guarda `oficial_codigo`,
`oficial_cui`, `oficial_snip`, `oficial_nombre`, `oficial_estado`, la fuente, y la fecha y el autor
de la consulta), `core/repositorio/oficial.ts`, `POST /api/repositorio/obra-oficial`, y
`extension/oficial.js` en la versión 1.7 de la extensión. Cada fuente escribe lo que sabe sin pisar
lo que sabía la otra.

**El detalle de la obra, hallado el 21/11.** La obra que se busca es la que nombra el certificado,
así que cualquier obra real sirve para dar con el endpoint:

```
GET /InfobrasWeb/Mapa/MapaEstadistico/Obra?codigo=<Codigo de la obra>
→ Result: { CUI, NombreObra, Estado, FechaInicio, FechaFin, AvanceFisicoReal,
            EmpresaContratista, EntidadNombre, MontoSoles_Contrato, Departamento… }
```

Con eso la verificación deja de comparar los datos de GBO contra sí mismos: el certificado dice un
periodo, la experiencia registrada dice otro y el registro de la obra dice un tercero. Migración
`031_obra_oficial_detalle.sql` y dos reglas nuevas:

- `FUERA_DEL_PLAZO_DE_OBRA` — **bloquea** si el periodo registrado no toca el plazo oficial (nadie
  supervisó una obra antes de que empezara) y **resta** si solo se desborda, porque el registro
  puede ser impreciso y no conviene bloquear por un margen.
- `OBRA_PARALIZADA` — si el `Estado` dice paralizada, avisa que hay tiempo que descontar. El
  registro da el estado actual, no los periodos de paralización, así que eso sigue a mano.

**El ejecutor no se compara: se muestra.** `EmpresaContratista` es quien ejecutó la obra, y GBO
acredita supervisión, de modo que normalmente *no* será el consorcio del certificado. Marcar esa
diferencia como reparo sería ruido en todas las fichas. El reporte muestra el ejecutor y pide
confirmar que el consorcio del certificado fue el supervisor, que es la pregunta verdadera.

Aviso de cobertura: en la obra con que se probó, `EmpresaContratista` venía vacío. El dato existe
pero no está en todas.

## 4. Reglas nuevas que hay que agregar

### 4.1 Paralizaciones: el tiempo parado no suma

La experiencia se computa por **participación efectiva**. Si la obra estuvo paralizada, ese periodo
se descuenta, aunque el certificado abarque de punta a punta. Los dos casos que GBO ya identificó:

- **COVID.** Las paralizaciones de 2020 son el caso frecuente y están documentadas.
- **Resolución de contrato.** Si el contrato se resolvió, lo que viene después no es del mismo
  contratista.

Esto obliga a modelar periodos de suspensión por obra, que es lo que quedó aplazado el 20/11.

### 4.2 El rol en el consorcio tiene que coincidir

Una obra tiene **ejecutor** y **supervisor**, y son consorcios distintos. La experiencia que GBO
acredita es de supervisión, de modo que el consorcio que figure en el certificado tiene que ser el
supervisor de esa obra, no el ejecutor. En carreteras, en particular, debe ser el supervisor.

Un certificado correcto en fechas y falso en rol es igual de inútil, y más difícil de ver.

## 5. El reporte de verificación

La verificación final la hace una persona. El requisito es que **no tenga que buscar nada**: todo
lo que sustenta la verificación de un profesional, junto y en un solo documento.

Por cada experiencia: el certificado con su archivo y sus páginas exactas, el periodo que dice el
papel, el periodo registrado, lo que dicen la entidad / Infobras / Invierte.pe con su código y la
fecha de la consulta, las paralizaciones descontadas, el rol en el consorcio, y los reparos
pendientes con su gravedad.

Eso sirve dos veces: para revisar antes de presentar, y como respaldo si el comité pregunta.

**Decidido el 21/11.** La vista en pantalla es el instrumento y el PDF es una salida de ella. Es
interactiva: cada certificado se abre en su página exacta, el nombre de la obra se copia con un
clic para pegarlo en Infobras o en Invierte.pe, y lo que el análisis automático no puede concluir
queda ahí anotado como pendiente con todo a la mano para resolverlo. Se guarda en PDF con el
diálogo del navegador, que conserva los enlaces vivos en el archivo entregado.

El reporte es por profesional. **El de un plantel completo se construye después**, junto con la
sección que genera la propuesta, que es el momento en que se usa.

Construido el 21/11: `core/repositorio/reporte.ts` y la hoja en
`/repositorio/profesionales/[id]/verificacion`, con el botón «Reporte de verificación» en la ficha.
Agrupa por obra y no por regla, porque un reparo suelto obliga a reconstruir de qué obra hablaba.
Las tres cosas que todavía se verifican a mano —fuente oficial, paralizaciones y rol en el
consorcio— aparecen obra por obra como pendientes, nunca en blanco.

## 6. Preguntas abiertas para GBO

1. **¿Dónde averigua el comité?** Es la pregunta que fija la vara. Si el comité consulta Infobras,
   contrastar contra Infobras es suficiente; si pide constancia de la entidad, hay que pedirla
   antes. Todo el alcance de la sección 3 depende de esta respuesta.
2. **¿Qué incidencias han causado rechazos?** GBO tiene la lista por experiencia propia; las reglas
   de la sección 4 salieron de dos casos y seguramente hay más.
3. **¿Qué dicen las bases cuando difieren de la norma** en el cómputo desde la colegiatura?

## 7. Fuera de este módulo

De las mismas notas, lo que no es validación de certificados:

- **Detectar si van a faltar especialistas** antes de que falten. Es del armado de plantel: mirar
  los concursos próximos contra la gente disponible y avisar qué cargo no se va a poder cubrir.
- **Recuperar las actualizaciones de buena pro.** Ya está pendiente en el módulo de cartera.
- **Feedback en tiempo real al enviar un cambio desde el SEACE**, con sonido y acuse en pantalla.
  El acuse existe (`components/AlertaCambios.tsx`, montado en el layout); el sonido no, y el envío
  de la extensión no lo dispara.
- **Páginas individuales de convocatoria.** La vista de convocatorias ya lleva a la página propia,
  pero quedan cuatro enlaces que abren la lateral del diseño anterior: en la ficha de empresa, en
  `AlertaCambios` y dos en `LoQueCambio`.
