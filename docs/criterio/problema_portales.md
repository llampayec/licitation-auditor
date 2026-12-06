# El problema de los portales que no publican en el SEACE — enunciado

Para entregar a quien vaya a atacarlo. Todo lo de acá está medido entre el 2026-12-03 y el
2026-12-04; nada es supuesto salvo donde dice.

---

## Qué tiene que lograr el sistema

El prompt de GBO (`docs/criterio/prompt_gbo.md`) nombra dieciséis fuentes obligatorias. Los
datos abiertos del OECE cubren una, el SEACE. Las demás —Obras por Impuestos y APP, banca
multilateral, programas nacionales— publican cada una por su lado, y hoy las trae una persona
a mano.

## Cómo está construido lo que ya funciona

Tabla `fuentes_web` (migración 040): una fila por portal, con su URL y una línea en castellano
de qué mirar ahí. `core/postulaciones/engine/fuentesWeb.ts` abre cada una en Chromium con
Playwright, convierte el HTML a texto conservando el enlace de los títulos largos, lo reparte
en trozos que entren en una llamada al modelo, le pide a Groq que extraiga las convocatorias,
descarta lo vencido y guarda el resto como oportunidad con su portal por fuente y su enlace,
en estado por confirmar. Agregar un portal es agregar una fila; no se toca código.

**Funciona y está en producción:** Obras por Impuestos, por el buscador de gob.pe. Tres
búsquedas —«empresa privada supervisora», «entidad privada supervisora» y «Ley 29230 proceso
de selección»— devolvieron nueve convocatorias vigentes de nueve entidades distintas, cada una
con su enlace a la publicación oficial. Es la sección donde el radar que GBO usa hoy devuelve
«resultado no localizado» en tres de cinco renglones.

## Los tres que faltan

### 1. UNGM — devuelve 403 a cualquier cliente automático

`https://www.ungm.org/Public/Notice` muestra la tabla de avisos en un Chrome normal. Con
`fetch` devuelve 12.524 caracteres que son solo el menú. Con Chromium sin cabeza devuelve
**403 Forbidden**, diecisiete caracteres en total.

**Descartado, y no por imposible sino por indebido:** presentar el navegador sin cabeza como
si no lo fuera —apagar la bandera de automatización, mandar un agente de usuario fingido—. El
portal está declarando que no quiere clientes automáticos y esa decisión se respeta.

**Por explorar:** UNGM entrega avisos por canales propios a proveedores registrados. Si GBO se
registra, hay una vía legítima y además mejor, porque llega ya estructurada. Es una decisión
de GBO, no de ingeniería. Conviene averiguar qué entrega ese canal y en qué formato antes de
pedirles que se registren.

### 2. Banco Mundial — no hay forma de acotar a Perú

`https://projects.worldbank.org/en/projects-operations/procurement` renderiza bien y el lector
la lee entera: 27.075 caracteres, siete convocatorias extraídas correctamente. El problema es
que lista **429.329 avisos del mundo entero** y la primera página trae lo que haya: en la
corrida del 2026-12-04 fueron Turquía, Serbia, Guinea, Burkina Faso e India. Ninguna de Perú.

**Probado y descartado:** `countrycode_exact=PE` (lo ignora) y `countryshortname_exact=Peru`
(rompe la página, no muestra ni el bloque de filtros).

**Por explorar, en orden:**
- Abrir la página en un navegador, aplicar el filtro de país desde la interfaz y mirar en qué
  se convierte la URL o qué petición dispara. Eso contesta de un golpe.
- La API: `https://datacatalogapi.worldbank.org/dexapps/fone/api/apiservice?datasetId=DS00979&resourceId=RS00909&top=100&type=json`.
  Responde y devuelve JSON con los campos `bid_description`, `country_name`, `deadline_date`,
  `notice_type`, `publication_date`, `project_id`, `sector` y `url`. Su documentación en
  `financesone.worldbank.org/api-explorer?id=DS00979` describe los filtros en prosa —valores
  separados por `|`, fechas en DD-MMM-YYYY— pero **no publica la sintaxis de la URL**, y
  `country_name=Peru` como parámetro suelto se ignora. Dar con esa sintaxis resuelve el portal
  y además evita el modelo, porque el JSON ya viene estructurado.

### 3. BID — el sitio está caído

`https://projectprocurement.iadb.org/es/procurement-notices` responde 503 al lector y, en un
Chrome normal, muestra «Este sitio no está disponible temporalmente». Lleva así desde el
2026-12-03. No hay nada que arreglar de nuestro lado: hay que reintentarlo y, si la caída se
prolonga, buscar dónde más publica el BID sus avisos para Perú.

## Restricciones

- **No se rodean los controles de acceso de un sitio.** Si un portal responde 403 a un cliente
  automático, la respuesta es buscar la vía que ese portal ofrece, no disfrazar el cliente.
- No se desactiva la verificación de certificados TLS. Por eso quedó fuera
  `obrasporimpuestos.pe`, cuyo certificado es inválido.
- El reCAPTCHA del SEACE no se resuelve, no se automatiza y no se evade.
- Lo que entra por estos portales es **dato extraído, no publicado**: viaja con su enlace y en
  estado por confirmar, y no sobrescribe nada.

## Qué cuenta como resuelto

Para cada portal, o bien una corrida que traiga convocatorias de Perú verificables contra su
enlace, o bien una razón documentada de por qué no se puede, escrita en la fila de
`fuentes_web`. Las dos respuestas valen. Lo que no vale es dejarlo en silencio: una fuente que
devuelve cero sin explicación es indistinguible de una que nadie revisó.

## Lo que conviene no volver a investigar

- Los portales institucionales de gob.pe de OSITRAN, PNSU, PNSR y UE118 no tienen listado
  propio de convocatorias. Esas entidades contratan por el SEACE, que ya cubrimos; lo único
  suyo que no pasa por ahí son expresiones de interés de banca multilateral. De la portada de
  OSITRAN salió un falso positivo —una resolución que aprueba un expediente de contratación,
  tomada por convocatoria— y por eso la instrucción ahora excluye resoluciones, noticias y
  adjudicaciones de forma explícita.
- ProInversión: `obrasporimpuestos.pe` tiene el certificado vencido y `proinversion.gob.pe` no
  termina de cargar ni en Chrome. Las OxI ya entran por gob.pe, que es donde las entidades las
  publican de verdad.
