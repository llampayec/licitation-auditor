# Lo que se esperaba, lo que había, y lo que se construyó

Sobre las fuentes que no publican en el SEACE. Todo lo que sigue está medido entre el
2026-12-03 y el 2026-12-04, y cada afirmación remite a un documento o a una corrida que se
puede repetir.

---

## El punto de partida

El prompt que el área operativa de GBO ejecuta cada mañana nombra dieciséis fuentes
obligatorias. Una es el SEACE. Las otras quince —ProInversión y las Obras por Impuestos, la
banca multilateral del BID, el Banco Mundial, la CAF y el KfW, los programas nacionales de
saneamiento, la Unidad Ejecutora 118, OSITRAN, UNGM— publican cada una por su lado.

La expectativa, razonable y muy extendida, era que bastaba con darle esos enlaces a un modelo
con acceso a internet para que los leyera y trajera las convocatorias. Es lo que parece que
hace un chatbot cuando se le pasa una dirección.

## Lo que el radar automatizado entrega hoy

El «Radar integral de oportunidades GBO» del 19/11/2026, generado como tarea programada en
ChatGPT, es el documento de referencia. Su propia sección de fuentes y limitaciones dice, para
ocho de esos portales:

> PNSR, PNSU, ProInversión, OSITRAN, BID, CAF, Banco Mundial y KfW considerados; no se confirmó
> nueva licitación específica adicional de supervisión con ficha accesible en este corte.

Y lo que sí aparece en sus secciones no-SEACE, leído con cuidado, es esto. Dos avisos de UNGM,
que el propio radar rotula «RFI, no licitación»: pedidos de información, no convocatorias a
las que un postor pueda presentarse. Dos entradas de la UE118 con código del BID, cuya nota las
identifica —«Historial GBO: invitación 04/11 y aceptación 11/11»— como salidas del archivo
histórico de GBO y no del portal. Una del KfW con la aclaración «no es convocatoria nueva de
supervisión». Y en Obras por Impuestos y APP, cinco renglones de los cuales tres dicen
«resultado no localizado» o «no se acreditó».

**El resultado neto fuera del SEACE es cero convocatorias abiertas a las que presentarse.**

Conviene agregar dos datos del mismo documento, porque calibran qué se le puede pedir. En su
resumen ejecutivo, la fila «GO acreditadas» dice **0**, con la razón al lado: «No hay validación
completa de bases y ficha oficial». Y en su nota de validación declara que no logró reabrir
fichas del SEACE, que sus fechas son referencias de datos abiertos o de agregadores, y que
quedan sujetas a confirmación. El radar es honesto sobre sus límites; lo que faltaba era que
alguien leyera esa letra.

## Por qué daba cero

No es que el modelo sea débil. Entre el enlace y el dato hay cuatro obstáculos distintos, y los
medimos uno por uno.

**El listado no está en la página.** UNGM y el Banco Mundial arman su tabla de avisos con
JavaScript después de cargar. A una descarga simple, UNGM devuelve 12.524 caracteres que son el
menú y el selector de idiomas; el Banco Mundial devuelve 467 caracteres cuyo texto dice
literalmente «Loading…» y «Please click here to see the Current Opportunities». Quien lea esas
páginas sin ejecutar su JavaScript no encuentra nada, porque no hay nada que encontrar.

**La página correcta no existe.** Las portadas institucionales de OSITRAN, PNSU, PNSR y UE118
no tienen listado de convocatorias, y no por descuido: esas entidades contratan por el SEACE.
Pedirle a un agente que busque ahí es pedirle que encuentre algo que no está. De la portada de
OSITRAN salió, previsiblemente, un falso positivo: una resolución que aprueba un expediente de
contratación, confundida con una convocatoria.

**El sitio no se deja abrir.** El dominio de Obras por Impuestos de ProInversión tiene un
certificado autofirmado en la cadena, de modo que cualquier cliente que verifique certificados
—como corresponde— se niega a entrar. Su portal nuevo carga el listado solo después de pulsar
un botón, con un pedido a un archivo interno sin documentar.

**El filtro no filtra.** La página de avisos del Banco Mundial lista 429.329 convocatorias del
mundo entero y ningún parámetro de la dirección acota por país: probamos dos. La primera página
trae lo que haya. En nuestra corrida fueron Turquía, Serbia, Guinea, Burkina Faso e India.

## Lo que se construyó

Seis piezas, cada una contra uno de esos obstáculos.

**Se abre la página en un navegador de verdad.** El lector usa Chromium y espera a que la red
se calme antes de leer. Con eso, el Banco Mundial pasó de 467 caracteres a 27.075: la tabla de
avisos aparece.

**Se lee la página entera.** El texto se reparte en trozos que entren en una llamada al modelo,
cortando por renglón para no partir una convocatoria al medio. Importa más de lo que parece:
los primeros 12.000 caracteres de la página del Banco Mundial son la lista de países del filtro
lateral, y recortar desde el principio garantiza perderse la tabla. Cuando truncábamos, una
búsqueda que tenía doce convocatorias devolvía una.

**Cada hallazgo trae su enlace.** Al convertir el HTML a texto se conserva la dirección de cada
título, de modo que la convocatoria apunta a su propia publicación y no al buscador. Sin eso,
el dato es cierto y a la vez inservible, porque nadie puede abrirlo.

**Donde hay datos, se leen datos.** El Banco Mundial y el BID publican interfaces de datos. Se
usan esas: filtran por Perú en el servidor, devuelven campos con nombre, no gastan llamadas al
modelo, no abren navegador y dan el mismo resultado dos veces. El BID además lleva días con su
portal de avisos caído, y su almacén de datos abiertos sigue publicando los mismos avisos,
actualizado al día.

**Para las Obras por Impuestos se encontró la puerta correcta.** No es ProInversión: es que
cada entidad publica su proceso de selección de supervisora en su propia página de gob.pe, y el
buscador de la plataforma del Estado las alcanza a todas. Tres búsquedas —«empresa privada
supervisora», «entidad privada supervisora» y «Ley 29230 proceso de selección»— devolvieron
nueve convocatorias vigentes de nueve entidades distintas, cada una con su enlace oficial:
Rioja, Sullana, Jenaro Herrera, el MIDAGRI, Quiches, Mañazo, Santa Catalina de Mossa, La
Matanza y el Gobierno Regional de Junín.

**Cada fuente declara su estado.** Activa, caída en origen, bloqueada por diseño, sin utilidad,
o pendiente de decisión, y las que no están activas explican por qué. Una fuente que devuelve
cero sin explicación es indistinguible de una que nadie revisó, y ese era exactamente el
problema del radar.

## La comparación, en el mismo alcance

| | Radar en ChatGPT (19/11) | Sistema (04/12) |
|---|---|---|
| Convocatorias OxI abiertas | 0 (tres de cinco renglones dicen «no localizado») | 9, con enlace oficial a la publicación de cada entidad |
| Banco Mundial | «no se confirmó» | avisos de Perú filtrados en origen, con plazo |
| BID | «no se confirmó» | avisos de Perú por su almacén de datos, pese al portal caído |
| UNGM | 2 pedidos de información, rotulados «no licitación» | sin acceso, con la vía legítima documentada |
| Trazabilidad | prosa en un PDF | fila en base de datos, con fuente, enlace y estado |
| Reproducible | no (falló una entrega y no pudo leer dos de tres archivos) | sí: misma página, mismo resultado |

## Lo que sigue sin resolverse, dicho de frente

UNGM responde 403 a cualquier cliente automático. Es una decisión del portal y no se rodea. La
vía legítima existe y es que GBO se registre como proveedor: su Notice API entrega JSON
estructurado previa aprobación, y su servicio de alertas manda los avisos por correo filtrados
por rubro. Es una decisión comercial de GBO, no un problema de ingeniería.

Las Obras por Impuestos no tienen un listado central. El buscador de gob.pe es la mejor puerta
disponible, y es indirecta: devuelve lo que cada entidad haya publicado y escrito a su manera.

De las convocatorias de OxI tenemos el objeto, la entidad, la fecha de publicación y el enlace,
pero no el monto ni la fecha de presentación: esos viven dentro del PDF de bases que cada aviso
enlaza. La pieza que lee bases ya existe, construida para el SEACE, y apuntarla a estos enlaces
es trabajo conocido.

## Lo que conviene que GBO entienda de todo esto

La expectativa de que un modelo con cuatro enlaces encuentra las oportunidades es falsa para
estos portales, y el radar que hoy se usa lo confirma sin proponérselo: declara que consideró
ocho fuentes y no confirmó ninguna convocatoria en ellas. La diferencia no está en qué modelo
se usa. Está en abrir la página como la abre una persona, leerla entera, ir a la puerta donde
las entidades efectivamente publican, y dejar escrito por qué una fuente no dio nada.

Y hay un segundo aprendizaje, menos cómodo y más útil: parte de lo que el radar presenta como
hallazgo no lo es. Dos de sus entradas no-SEACE salieron del propio archivo de GBO. Un sistema
que no distingue lo que encontró de lo que le contaron produce una sensación de cobertura que
no existe. Por eso acá cada dato viaja con su fuente y su enlace, y lo que entra por un portal
entra como hallazgo por confirmar, no como hecho.
