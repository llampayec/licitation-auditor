# Registro de evidencia

Lo que la plataforma ha demostrado, medido y con fecha. Este documento crece: cada vez que una
pieza queda construida y se puede medir contra el trabajo que hoy se hace a mano, se agrega aquí
una entrada. Al terminar la construcción, esto es el argumento, y no hace falta reconstruirlo de
memoria.

Regla de la casa: nada entra sin número, sin fecha y sin forma de repetirlo. Una afirmación que no
se puede volver a correr no es evidencia, es opinión.

Verificado por última vez: 2026-12-05.

> **Corregido el 2026-12-04.** Hubo una versión de este documento con un piso de monto de
> S/ 1 000 000 a nivel nacional y una sección que dejaba «fuera del perfil» a 360 obras. Las dos
> cosas eran invención, no criterio de GBO. El criterio está en `docs/criterio/prompt_gbo.md` y
> dice otra cosa: el umbral es **> S/ 900 000 fuera de Lima y sin piso en Lima Metropolitana y
> región Lima**, con un radar complementario entre S/ 200 000 y S/ 900 000; y el alcance incluye
> la ejecución de obras. Queda anotado porque los números equivocados llegaron a circular, y
> porque el error tiene una causa que conviene recordar: el criterio del cliente estaba escrito
> desde el principio y se construyó sin leerlo entero. Las secciones 3 y 4 son la versión buena.

---

## Lo que ya está demostrado, en una línea cada cosa

| | medida | fecha |
|---|---|---|
| Cobertura del radar que GBO produce a mano | 37% → 61% → **30 de 38** detectadas; **38 de 38** contando la cartera (§7) | 2026-12-05 |
| Ítems del radar fuera del SEACE (OxI, UNOPS, BID/UE118, KfW) que están en la base | **0 de 7**; ninguno era una convocatoria abierta (§7) | 2026-12-05 |
| Convocatorias detectadas por barrido | 440 → **1 216** procesos distintos | 2026-12-05 |
| Procedimientos abreviados con monto recuperado | 1 → **588** de 847 | 2026-12-04 |
| Montos coincidentes con el radar, al céntimo | 26 de 28 | 2026-12-03 |
| Convocatorias OxI fuera del SEACE, con enlace oficial | **14**, de 9 entidades | 2026-12-04 |
| Convocatorias OxI acreditadas por el radar manual | **0** | 2026-12-03 |
| Convocatorias que Mónica agregó a mano y el sistema ya tenía | **17 de 18** | 2026-12-04 |
| Convocatorias en el radar principal, con el umbral real de GBO | **294** de 1 216 | 2026-12-05 |
| Supervisiones del radar principal correctamente clasificadas | **52 de 52** | 2026-12-04 |
| Obras de GBO cuya supervisión el sistema ya detectó | **2 de 9** con CUI legible | 2026-12-04 |
| Radar principal con prueba publicada de cierre (muestra) | **~250 de 546** filas; un piso | 2026-12-05 |
| Falsas alarmas de cierre en convocatorias con presentación futura | **0 de 9** | 2026-12-05 |
| Integración y absolución del OCDS iguales a la ficha | **6 de 9** (las 3 restantes, procesos reintegrados) | 2026-12-05 |
| Convocatorias abiertas de la cartera de GBO presentes en perulicitaciones.com | **1 de 28** | 2026-12-05 |
| Obras por Licitación Pública Abreviada, oct–nov, que aceptan los criterios | **15 de 1 710** filas; 513 pasan S/ 900 mil en sectores del prompt (§9) | 2026-12-05 |
| Radar principal sin señal de cierre (vigente probable), consultoría | **84** de 562 filas (253 cerradas) (§11) | 2026-12-06 |

---

## 1 · Las decisiones de búsqueda (2026-12-03 y 04)

El criterio de búsqueda se llevó hasta su límite técnico. El estado de cada fuente y la regla que
decide cuándo se construye una nueva están en `docs/estado.md`. (Hasta el 2026-12-05 esto vivía en
documentos separados —el enunciado de la detección, el de los portales, el comparativo fuera del
SEACE y la escalera de fuentes—, retirados al integrarlos; siguen en el historial de git.)

Lo establecido, resumido:

La búsqueda a mano produce un radar cuyo propio texto declara, en su sección 11, que de ocho
portales «no se confirmó nueva licitación específica adicional de supervisión con ficha accesible
en este corte». Su cosecha fuera del SEACE son dos RFI que él mismo rotula «no licitación», dos
entradas tomadas del propio Excel de GBO, y tres «resultado no localizado». Convocatorias de Obras
por Impuestos acreditadas: cero.

Contra eso, la plataforma trae hoy 14 convocatorias OxI de 9 entidades distintas, cada una con su
enlace oficial en gob.pe, y lee el Banco Mundial y el BID por sus APIs documentadas en lugar de
raspar sus páginas. De los once portales evaluados, cinco quedaron activos, cinco se marcaron sin
utilidad porque contratan vía SEACE, uno está bloqueado por diseño del propio sitio y uno espera
decisión. Cada estado está en la tabla `fuentes_web` con su nota, no en la cabeza de nadie.

Dos errores encontrados por el camino valen tanto como los aciertos. Un piso de S/ 1 000 000
escrito en el criterio descartaba en silencio los procedimientos abreviados antes de guardarlos, y
una prueba afirmaba ese piso, de modo que el error estaba protegido. Corregidos ambos, los
abreviados con monto pasaron de 1 a 588. Y el barrido recorría un mes cuando el criterio pedía
noventa días.

**Cómo repetirlo:** `npm test` (55 archivos de prueba) y las corridas descritas en cada documento.

---

## 2 · Sistema contra búsqueda a mano (2026-12-04)

La prueba más limpia hasta ahora, porque no la diseñamos: la produjo el trabajo normal de GBO.

Entre el 16 de noviembre y el 1 de diciembre, Mónica agregó a mano 18 convocatorias a la cartera
en Excel. Comparando esa versión del archivo contra la base, **el sistema ya había detectado 17 de
esas 18**, cada una entre uno y doce días después de su publicación en el SEACE.

```
detectada   publicada        monto   nomenclatura
16 nov      12 nov      34 451 702   CP CON-SM-2-2026-MTC/10-1
16 nov       4 nov       2 990 808   CP CON-SM-4-2026-PRONIS-1
16 nov      10 nov       4 021 019   CP CON-SM-6-2026-SEDAPAL-1
16 nov       5 nov       1 017 901   CP CON-SM-51-2026-GRU-GR-C-1
16 nov       5 nov       2 169 189   CP CON-SM-53-2026-GRU-GR-C-1
16 nov      13 nov       3 890 469   CP CON-SM-20-2026-GRJ-1
18 nov      17 nov       4 223 703   CP CON-SM-18-2026-CS/GRP-1
18 nov      16 nov       1 847 819   CP CON-SM-27-2026-GRU-GR-C-1
18 nov      17 nov       3 405 203   CP CON-SM-55-2026-GRU-GR-C-1
23 nov      20 nov      18 803 013   CP CON-SM-17-2026-GRJ-1
23 nov      20 nov       1 185 936   CP CON-SM-16-2026-GRP-GRI-C-CPC-1
23 nov      20 nov       1 914 000   CP CON-SM-8-2026-GR.LAMB/C-1
23 nov      20 nov      sin publicar CP CON-SM-49-2026-GRU-GR-C-1
23 nov      20 nov      sin publicar CP-ABR-81-2026-GRJ--1
26 nov      24 nov       1 456 150   CP CON-SM-11-2026-GRC-C-1
 2 dic      25 nov       3 745 558   CP CON-SM-26-2026-GRU-GR-C-1
 2 dic      25 nov      15 504 826   CP CON-SM-5-2026-SEDAPAL-1
            —           no detectada CP CON-SM-4-2026-GRP-GRI-CS-1-1
```

Las diecisiete siguen en estado `NUEVA`: encontradas y nunca decididas, porque hoy nadie abre esa
lista. El hallazgo no es que el sistema busque mejor que una persona. Es que ya encontró el trabajo
que la persona hizo después, y lo dejó esperando.

**La que se escapó** es `CP CON-SM-4-2026-GRP-GRI-CS-1-1`, del Gobierno Regional de Piura. La base
tiene otras cuatro de esa misma gerencia —la 12, la 16, la 17 y la 22— pero no ésa. Queda abierta:
o se publicó antes del inicio del barrido, o es de las que no aparecen en los datos abiertos.

**Lo que esto comprueba sobre el umbral.** Las quince con monto publicado van de S/ 1 017 901 a
S/ 34 451 702, y las dos restantes no traían monto. Todas superan el umbral que fija el prompt de
GBO para fuera de Lima, S/ 900 000. La quincena confirma el umbral de ellos; no hace falta derivar
ninguno nuevo.

**Cómo repetirlo:** extraer las nomenclaturas entre corchetes de todas las hojas de
`docs/CARTERA_PROCESOS_01.12.2026_MAQB_1.xlsx` y cruzarlas contra `procesos.nomenclatura` y
`oportunidades.nomenclatura`.

---

## 3 · El umbral de GBO, aplicado (2026-12-04)

El umbral vive ahora en `core/postulaciones/engine/umbral.ts`, en un solo sitio y con sus pruebas.
Aplicado a las 1 304 convocatorias detectadas reparte así:

| | |
|---|---:|
| Radar principal | **294** |
| Radar complementario | 253 |
| Fuera de seguimiento ordinario | 317 |
| Sin monto publicado | 352 |
| Sin ubicación | 0 |

El barrido leyó 1 304 convocatorias, que son 1 216 procesos distintos. Esa diferencia no es un error de
lectura: el OECE publica una misma convocatoria bajo dos registros, y un proceso declarado desierto se
vuelve a convocar con el sufijo siguiente. Lo primero se descarta y lo segundo se consolida, y el
número que ve una persona es 294.

Aplicarlo exigió un dato que no se guardaba. El departamento de cada convocatoria no viaja en la
respuesta de `/search`, que es la que usa el barrido, sino en `/record`, dentro de `parties[].address`
y sólo en la parte que convoca. Se rellenaron 1 270 convocatorias leyendo un registro por cada una,
sin un solo fallo.

Hay una trampa en los nombres de esos campos que costó un intento: `locality` es el distrito,
`region` es la **provincia** y `department` es el departamento. Leer el campo llamado `region`
devuelve Padre Abad, Aija o Celendín. Usarlo habría dejado fuera de Lima a cualquier municipalidad
de Huaura o Cañete, que el criterio de GBO incluye.

La regla de Lima hace trabajo real: de las 43 convocatorias limeñas con monto, 21 están por debajo
de los S/ 900 000 y entran igual, porque en Lima no hay piso. Un piso nacional las perdía todas.

Queda una pregunta para GBO: el prompt dice «Lima Metropolitana y región Lima» y no nombra al
Callao, que en el OCDS es su propio departamento. Son 7 convocatorias y una línea de código.

**Cómo repetirlo:** `npm test -- umbral` y `npx tsx scripts/tramo-recalcular.ts` (retirado el 2026-12-06; hoy `scripts/clasificacion-recalcular.ts`).

---

## 4 · Comprobación a mano de lo que el sistema manda mirar (2026-12-04)

Antes de construir una vista encima de las 313, se revisaron una por una.

**La aritmética no falla.** Ningún caso examinado cae en el tramo equivocado. La convocatoria de
Lima por S/ 114 524 entra sin piso; la de Piura por S/ 992 944 entra por superar los 900 mil; el
corte estricto se respeta. De 313, una sola parece una resolución y no una convocatoria.

**Las 52 supervisiones están bien, todas.** Cada una es «consultoría de obra para la supervisión de
la ejecución de obra», que es literalmente el negocio de GBO. Cero mal clasificadas.

**Tres defectos encontrados, dos ya corregidos.** 36 convocatorias estaban contadas dos veces
porque el OECE publica la misma bajo dos `ocid` distintos y el deduplicado cruzaba sólo por ése;
15 ya eran procesos de la cartera; y 244 de las 313 son ejecución de obra, no supervisión.

Ese último no es un error de clasificación sino de presentación. El alcance del prompt incluye las
obras, pero su formato dice, en cada uno de sus catorce apartados, «primero consultorías,
supervisiones y estudios; después ejecución». Las ordena; nosotros las apilábamos. El campo que las
separa ya estaba guardado: de 244 `works`, ninguna menciona supervisión; de 69 `services`, 52 sí.

**Sobre las obras hay indicios, no regla.** GBO sigue obras a propósito: tres hojas dedicadas en su
Excel —carreteras, hospitales, educación— con 27 filas. Son grandes, de S/ 3,44 a 200 millones. Y
se ve para qué sirven: dos de sus nueve obras con CUI legible ya tienen su supervisión detectada por
el sistema, una de ellas por S/ 474 961 del Gobierno Regional de Lima, que entra sólo gracias a la
regla de Lima.

De las 244 que el sistema marca, 72 son de agua y saneamiento y 66 de sectores sueltos: 138, más de
la mitad, en materias donde GBO no mantiene hoja de obras. Y 201 vienen de entidades con las que
nunca ha trabajado.

Doce casos no sostienen un criterio, así que no se derivó ninguno. Lo que sí cambia es la pregunta
para GBO: ya no es «¿quieren obras?» sino «¿siguen las obras para anticipar su supervisión?». Si la
respuesta es sí, cruzar por CUI las supervisiones detectadas contra las obras que ya vigilan vale
más que listarles 244, y los dos casos de arriba demuestran que funciona.

**Cómo repetirlo:** las consultas por `tramo`, `categoria` y CUI sobre `oportunidades` y `procesos`.

---

## 5 · La identidad de un proceso (2026-12-05)

Mónica lo dijo en una frase: lo que identifica es la entidad, y el último número de la nomenclatura
dice qué número de convocatoria de esa entidad es, en ese año. De ahí salen dos cosas que el
detector no sabía.

**La nomenclatura no es única en el país.** `CP-ABR-1-2026-MDA/CS-1` pertenecía a cinco
municipalidades a la vez —Acochaca en Áncash, Andabamba en Cajamarca, Ajoyani en Puno y Apata en
Junín— porque «MDA» es cualquier Municipalidad Distrital de A-algo y cada entidad numera desde el
uno. De 102 nomenclaturas repetidas, 49 eran de entidades diferentes. Una versión del deduplicado
que cruzaba sólo por nomenclatura habría ido descartando convocatorias legítimas en silencio, que
es la peor clase de error que puede tener un detector; se detectó antes de aplicarla.

**Y el sufijo es la llamada, no el proceso.** 45 procesos estaban guardados como 92 oportunidades,
con números consecutivos y fechas separadas por semanas: primera convocatoria desierta, segunda
publicada. La cartera de GBO lo confirma desde el otro lado, con cero procesos con más de una
convocatoria: Mónica consolida en lugar de abrir fila nueva.

El detector ahora hace lo mismo. Cuando aparece una reconvocatoria de algo que ya está en la
bandeja, actualiza esa fila y deja la consolidación en el historial; cuando es de un proceso que GBO
ya sigue, no crea nada y lo marca para revisión. Al consolidar conserva el monto que la
reconvocatoria publica en cero, porque perder un dato que ya se sabía sería un retroceso: así
`LP-ABR-8-2026-ELECTROCENTRO S.A.-2` heredó S/ 4 736 672 y pasó de «sin monto» al radar principal.

Aplicado a lo ya guardado: 47 filas retiradas, 20 procesos con monto heredado, 47 entradas de
reconvocatoria en el historial. Y ese historial viaja al proceso cuando la oportunidad entra a la
cartera, para que al abrir una ficha se vea que hubo dos llamadas.

**Cómo repetirlo:** `npm test -- nomenclatura busqueda` y
`npx tsx scripts/consolidar-reconvocatorias.ts --ensayo`.

---

## 6 · Qué dice el registro OCDS sobre si una convocatoria ya cerró (2026-12-05)

La fecha de presentación no está en los datos abiertos, así que la pregunta era si el registro
publica algún hecho posterior al cierre: buena pro, contrato, informe de evaluación o de desierto,
acta de presentación de propuestas. La regla vive en `core/postulaciones/engine/cierre.ts`, con
pruebas sobre registros reales. Se midió en dos frentes.

**Contra la cartera de GBO**, donde la presentación se conoce (88 procesos con `ocid`; las fechas
son del Excel de Mónica salvo 9 confirmadas en la ficha):

| presentación | procesos | con señal de cierre |
|---|---:|---:|
| todavía futura | 9 | **0** |
| hace 0 a 15 días | 15 | 2 |
| hace más de 15 días | 64 | 16 (25%) |

- **Cero falsas alarmas**: ninguna convocatoria con presentación futura trae señal. La muestra es
  chica (9), pero es lo que importa: una falsa alarma escondería algo vivo.
- **La señal llega tarde o no llega.** En los 48 presentados sin señal, el registro se detiene en
  bases, absolución y bases integradas, con el último documento *anterior* a la presentación. 17
  de ellos ya están cerrados según la cartera (6 cancelados, 10 nulos, 1 desierto) y el OCDS no lo
  refleja. Cuando la señal aparece, lo hace con mediana de 11 días tras la presentación, p75 43,
  p90 84 (n=18).

Conclusión: **con señal, cerrada es un hecho; sin señal, no se sabe**. La ausencia no prueba que
siga abierta.

**Sobre el radar principal** (546 sin decidir; 10 al azar por tramo de 15 días, semilla fija):

| días desde la convocatoria | en el radar | con señal en la muestra |
|---|---:|---:|
| 0–14 | 38 | 1 de 10 |
| 15–29 | 69 | 1 de 10 |
| 30–44 | 81 | 0 de 10 |
| 45–59 | 82 | 3 de 10 |
| 60–74 | 98 | 9 de 10 |
| 75–89 | 120 | 7 de 10 |
| 90–104 | 58 | 7 de 10 |

Extrapolado, **unas 250 de las 546 ya traen prueba publicada de cierre** (filas del radar principal,
clasificador `tramoDe()`, consultoría y obras juntas, al 2026-12-05). Con 10 por tramo el margen es
amplio: tómese como «cerca de la mitad», no como 249. Y es un piso: lo que no tiene señal puede
haber cerrado igual. El corte coincide con lo que la cartera dice del ciclo (mediana 46 días de la
convocatoria a la presentación): hasta los 45 días casi nada trae señal; desde los 60, casi todo.

Una primera corrida del sondeo tomaba las primeras filas de cada tramo en el orden de la base, y el
tramo «más de 60 días» salió todo entre 61 y 66: sesgado. Ésta es la corregida.

**Cómo repetirlo:** `npm test -- cierre` y `npx tsx scripts/cierre-sondeo.ts [por_tramo]`.

---

## 7 · El radar del 19/11, recontado (2026-12-05)

El 61% del 3/12 se midió antes de quitar el tope de páginas y de ampliar la ventana, y tres de
los ocho «faltantes» se habían buscado con el código mal copiado del PDF: `SM-28` por `SM-2`
(GR-CUSCO-GRTC), `SM-11` por `SM-1` (MDCH-C) y `LP-SM-25` por `LP-SM-65` (CS/GR PUNO). De los
otros cinco, el diagnóstico del 3/12 encontró que tres estaban más allá de la página 40 de la
búsqueda y dos se habían convocado antes de la ventana; las dos causas se corrigieron ese día.
Recontado con los 38 códigos del SEACE tal como los trae el PDF:

| sección del radar | códigos | detectados por el barrido | sólo en la cartera | faltan |
|---|---:|---:|---:|---:|
| Nuevos del día | 11 | 10 | 1 | 0 |
| Secciones por sector (2 a 6) | 22 | 15 | 7 | 0 |
| Ejecución de obras (8) | 5 | 5 | 0 | 0 |
| **Total SEACE** | **38** | **30** | **8** | **0** |

«Sólo en la cartera» no es un faltante: el barrido salta a propósito lo que GBO ya sigue, para no
duplicarlo. De esos ocho, cuatro se convocaron antes de la ventana de 90 días (junio y agosto); el
radar tampoco los encontró buscando, los tomó del Excel maestro de GBO («Maestro: oferta 24/11»).

**Fuera del SEACE**, los 7 ítems del radar no están en la base: la Entidad Privada Supervisora
OxI de Santa Rosa (GR Cusco), la selección Ley 29230 del colegio Simón Bolívar (Moquegua), dos RFI
de UNOPS en UNGM, dos procesos BID/UE118 y una precalificación KfW/PNSU. Pero ninguno era una
convocatoria abierta a la que presentarse: el radar rotula las RFI «no licitación», las dos de
UE118 salen del propio archivo de GBO, Santa Rosa vencía el 17/11, Moquegua es la selección del
financiador y no de la supervisora, y KfW «no es convocatoria nueva». En sentido contrario, el
sistema tenía al 4/12 nueve convocatorias OxI vigentes, de nueve entidades, que el radar no trae.
UNGM responde 403 a clientes automáticos, UE118 quedó «sin utilidad» y CAF y KfW no tienen fuente.

El radar declara además que no abrió fichas del SEACE: sus fechas vienen de «fichas indexadas» de
agregadores o del Excel maestro, y las que no pudo acreditar quedan «POR CONFIRMAR».

**Cómo repetirlo:** `npx tsx scripts/radar-cobertura.ts` (lista en
`docs/criterio/radar_2026-11-19_codigos.txt`).

---

## 8 · De dónde se puede sacar cada fecha: ficha contra datos abiertos y contra agregadores (2026-12-05)

**Ficha del SEACE contra datos abiertos.** Las 9 fichas que leyó la extensión (16 a 26/11),
etapa por etapa, contra el registro OCDS del mismo proceso:

| etapa | igual | distinto |
|---|---:|---:|
| convocatoria (`tenderPeriod.startDate`) | 8 | 1 |
| fin de consultas (`enquiryPeriod.endDate`) | 8 | 1 |
| absolución (fecha de publicación del pliego) | 6 | 3 |
| integración (fecha de publicación de las bases integradas) | 6 | 3 |
| presentación (`tenderPeriod.endDate`) | **0** | 9 |

Las tres diferencias tienen causa, y las tres son de procesos con historia:

- `CP CON-SM-1-2026-GRL/UELS/CS-1`: **la cartera apunta al `ocid` de la convocatoria de marzo**
  (`…-1193764`, anulada), no a la de septiembre, que repite la nomenclatura. De ahí sale nuestro
  monto S/ 2 499 125,80; el radar trae S/ 2 311 691,38, que sería el de la convocatoria vigente.
  Es la causa probable de una de las dos discrepancias de monto abiertas. Sin corregir.
- `CP CON-SM-1-2026-GR-CUSCO-GRTC-1`: tras la nulidad se reintegró el 13/11; el OCDS sólo tiene
  la integración original del 12/08.
- `CP CON-SM-15-2026-GRP-GRI-C-CP-1`: la ficha leída el 17/11 decía integración el 05/11; el OCDS
  publicó bases integradas el 25/11. O se rehízo, o se publicó tarde.

Conclusión: convocatoria y fin de consultas, confiables; absolución e integración, confiables
salvo en procesos reintegrados o con elevación, donde el OCDS se queda con la primera; la
presentación no está, como ya se sabía. La fecha de documento del OCDS sirve como «según datos
abiertos», nunca como la fecha.

**Agregadores.** Tres sitios copian el SEACE:

- **todolicitaciones.pe** usa el mismo `ocid` en la dirección: es una copia de los datos
  abiertos. Rotula «Cierre» y «Plazo cerrado el» con la fecha de convocatoria —es el
  `tenderPeriod.endDate`—, no tiene presentación, y corre algunas fechas un día (fin de consultas
  20/06 contra 19/06 del OECE; absolución 14/11 contra 13/11). Es el agregador que «se
  contradice» anotado en el plan.
- **perupymes.com** muestra «Cierre de postulación» sin hora y sin decir de dónde la toma.
- **perulicitaciones.com** (Infosicoes, privada) lista convocatorias abiertas con fecha y hora de
  presentación. Leídas el 5/12 sus 25 páginas por departamento: 550 abiertas, con una cobertura muy
  desigual (Áncash 275, Lima 35; Piura, Puno, Cusco, San Martín y Ucayali, cero). **De las 28
  convocatorias de la cartera de GBO con presentación futura sólo tiene una** (exacta en la fecha:
  LP-SM-11-2026-GRA-1, 11/12). La hora que muestra (00:01) es la apertura de la presentación, no el
  cierre (23:59). La página de detalle no trae el cronograma. No sirve como fuente para lo que sigue
  GBO. Sí sirvió para encontrar un faltante del detector: `LP-ABR-14-2026-GRLL-GRCO-1` (obra, GR
  La Libertad, publicada el 07/11), explicado en §9.

**El radar de ChatGPT, contra la ficha.** Para los tres procesos del radar del 19/11 que tienen
ficha leída, sus fechas coinciden con la ficha vigente a la hora del corte, incluidas las horas
(GRL/UELS: oferta 19/11 23:59, buena pro 23/11 08:30; CP-ABR-66: buena pro 19/11 16:00, que la
entidad movió al 20/11 después del corte; GR-CUSCO-GRTC: integración 13/11, oferta 24/11, tomadas
del Excel maestro). Tres de tres, muestra mínima. No se identificó de dónde saca esas horas:
ninguno de los tres agregadores las publica en abierto.

**Cómo repetirlo:** `npx tsx scripts/fechas-contraste.ts` para la primera parte. La lectura de
perulicitaciones.com se hizo con un script de un solo uso (curl con pausa de 2 s; `robots.txt`
permite todo); no quedó en el repositorio porque no se propone como fuente.

---

## 9 · Las obras convocadas por Licitación Pública Abreviada (2026-12-05)

**Por qué no entró `LP-ABR-14-2026-GRLL-GRCO-1`.** Está en los datos abiertos (dos ocid,
`ocds-dgv273-seacev3-1264024` y `-1265732`), con tipo «Licitación Pública Abreviada», categoría
obras, S/ 555 433.13: «Ejecución del saldo de obra: remodelación de ambiente de aislamiento en las
celdas de la carceleta judicial… Corte Superior de Justicia de La Libertad». Ninguno de los tres
criterios activos la acepta:

- «Consultoría de obra (tipos principales)» tiene las palabras de obra (MEJORAMIENTO, CREACION,
  EJECUCION DE OBRA…) pero sólo para Concurso Público para Consultoría y Licitación Pública, no
  para la abreviada.
- «Consultoría de obra (procedimientos abreviados)» acepta la abreviada, pero sólo con palabras de
  consultoría (SUPERVISION, EXPEDIENTE TECNICO…).
- «Suelos y afines», por palabras de suelos.

No es un error del barrido sino una decisión del criterio (`docs/specs/postulaciones/verificacion_busqueda.md`:
los abreviados «entran solo con las palabras de consultoría»), tomada del historial de 87 procesos
de GBO, donde no había obras abreviadas. Este caso en particular, además, queda fuera del alcance
del prompt aunque se aceptaran las obras abreviadas: S/ 555 mil, fuera de Lima, sector justicia.

**El hueco que destapa es otro y es grande.** Desde la Ley 32069 la mayoría de las obras se convoca
por Licitación Pública Abreviada, incluidas obras grandes. Obras convocadas en octubre y noviembre
de 2026, en filas del OCDS (algunos procesos aparecen con dos ocid, así que los procesos distintos
son algo menos), medido el 2026-12-05:

| Tipo de procedimiento | filas |
|---|---|
| Licitación Pública Abreviada | **1 710** |
| Licitación Pública | 341 |
| Contratación Directa | 128 |
| Otros | 31 |

De las 1 710 abreviadas, los criterios activos aceptan 15. Por tramo y por sector del alcance del
prompt (asignado por palabras del objeto, aproximado):

| | Salud | Educación | Transportes | Saneamiento | Riego | Energía | Fuera del alcance |
|---|---|---|---|---|---|---|---|
| Más de S/ 900 mil | 9 | 84 | 257 | 108 | 54 | 1 | 268 |
| S/ 200 a 900 mil | 12 | 104 | 88 | 64 | 38 | 5 | 296 |
| Menos de S/ 200 mil | 2 | 11 | 4 | 8 | 3 | 0 | 41 |
| Sin monto | 5 | 28 | 69 | 32 | 10 | 0 | 109 |

Más de S/ 900 mil y dentro de los sectores del prompt: **513 filas en dos meses**, unas 250 al
mes. Entre ellas, `LP-ABR-29-2026-GRJ-2` (hospital, S/ 237.7 millones), `LP-ABR-58-2026-GRJ-1`
(vial, S/ 70.3 millones), `LP-ABR-1-2026-CS/MPQ-3` (salud, S/ 60.9 millones) y
`LP-ABR-20-2026-CS/GR PUNO-2` (educación superior, S/ 51.5 millones). La cartera de GBO sigue dos
procesos LP-ABR, así que no le son ajenos.

**Qué significa.** El «30 de 38» del radar del 19/11 (§7) no lo mostraba porque las cinco obras
del radar eran Licitaciones Públicas (LP-SM). Si GBO quiere ver obras para anticipar su
supervisión, hoy el sistema le muestra las convocadas por Licitación Pública y no las abreviadas,
que son cinco veces más. Abrirlas sin filtro sumaría unas 250 filas al mes al radar principal.
Decide GBO; ver la pregunta abierta sobre obras en `docs/estado.md`.

**Cómo repetirlo:** `npx tsx scripts/obras-abreviadas.ts` (con red; acepta meses `AAAA-MM`).

---

## 10 · El clasificador único contra el tramo guardado (2026-12-05)

Las 2 263 filas de `oportunidades` (con obras y con cerradas) clasificadas con `clasificar()` y
comparadas con `oportunidades.tramo`. **Cambian 4 filas**, todas de entidades nacionales con sede
en Lima y por debajo de S/ 900 000:

| Código | Guardado | Nuevo | Por qué |
|---|---|---|---|
| CP-ABR-13-2026-PNSR-1 | Principal | Complementario | El objeto dice Ucayali; S/ 255 535 |
| CP CON-SM-11-2026-PNSR-1 | Principal | Sin ubicación | Objeto truncado antes de la provincia (Lircay) |
| CP-ABR-21-2026-RE-1 | Principal | Sin ubicación | El objeto no nombra departamento |
| CP-ABR-15-2026-PNSR-1 | Principal | Sin ubicación | Comunidad campesina sin departamento en el texto |

Tramos con el clasificador nuevo: 562 principal, 573 complementario, 696 fuera de seguimiento,
429 sin monto, 3 sin ubicación. Rol: 1 803 consultoría, 448 ejecución, 12 otro. En el radar
principal: 200 de consultoría y 362 de ejecución. La vigencia sin la señal de cierre (no se
guarda) da 154 «Por confirmar» de 2 263; es una cota, porque con la señal parte de las vigentes
pasaría a cerradas (§6).

El «14» citado antes como diferencia entre clasificadores medía contra `juzgar()`, que deducía
Lima del nombre de la entidad en vez de usar el departamento del registro.

**Cómo repetirlo:** `npx tsx scripts/clasificacion-comparar.ts 2026-12-05` (sin red).

---

## 11 · La clasificación guardada, con la señal de cierre (2026-12-06)

Recálculo con red el 2026-12-06, después del respaldo. Se consultó el registro OCDS de las 1 554
filas de los tramos que se siguen (principal, complementario, sin monto, sin ubicación); las 696
«fuera de seguimiento» no se consultan. Errores: 0. **Con señal de cierre: 738** (buena pro 625,
evaluación o desierto 73, propuestas presentadas 40).

Radar principal, 562 filas con obras:

| | Consultoría | Obra | Total |
|---|---|---|---|
| Cerrada (señal publicada) | 109 | 144 | 253 |
| Por confirmar (más de 90 días, sin señal) | 7 | 10 | 17 |
| Vigente probable | **84** | 208 | 292 |

El estimado de §6 (unas 250 de 546 con señal, sobre una muestra) se confirma: 253 de 562 contadas
una por una. Complementario: 400 cerradas, 7 por confirmar, 166 vigentes probables. «Vigente
probable» es una cota superior de lo abierto: la señal llega días o semanas después de la
presentación.

**Cómo repetirlo:** `npx tsx scripts/clasificacion-recalcular.ts` (con red, unos minutos) y la
consulta `SELECT tramo, vigencia, rol, COUNT(*) FROM oportunidades GROUP BY 1, 2, 3`.

---

## 12 · Fechas de los datos abiertos en lo detectado (2026-12-06)

Lectura del registro OCDS de las filas abiertas (sin señal de cierre) de los tramos seguidos, el
2026-12-06: 816 consultadas, 0 errores, ninguna señal de cierre nueva respecto de §11. De las 829
filas abiertas:

| Fecha | Filas con la fecha | Del radar principal, consultoría (91 abiertas) |
|---|---|---|
| Fin de consultas | 815 | 91 |
| Absolución | 341 | 37 |
| Integración | 395 | 42 |

Que falten absolución o integración no distingue entre «todavía no ocurrió» y «el registro no lo
publicó»: eso lo dice la ficha. Hay más integraciones que absoluciones porque una convocatoria
sin consultas publica las bases integradas sin pliego. La precisión de estas fechas contra la
ficha es la de §8: fin de consultas 8 de 9, absolución e integración 6 de 9 (fallan en los
reintegrados).

**Cómo repetirlo:** `npx tsx scripts/clasificacion-recalcular.ts` y
`SELECT COUNT(*), SUM(consultas_fin IS NOT NULL), SUM(absolucion IS NOT NULL), SUM(integracion IS NOT NULL) FROM oportunidades WHERE senal_cierre IS NULL AND tramo IN ('PRINCIPAL','COMPLEMENTARIO','SIN_MONTO','SIN_UBICACION')`.

---

## 13 · Dónde se va el tiempo de la plataforma (2026-12-06)

Willy dice que la plataforma «corre tan lento que se cuelga». Se midió en la Mac, con la base
real (4,7 MB; 2 263 oportunidades, 130 procesos), de tres maneras: las consultas de cada
pantalla directo contra la base, el servidor tal como lo usa Mónica (`next dev`, modo
desarrollo), y el mismo código compilado para producción (`next build` + `next start`, en el
puerto 3001, con las tareas automáticas apagadas). Las peticiones se hicieron sin sesión:
responden 307, pero el servidor renderiza igual y el tiempo y el peso son reales.

| Pantalla | Consultas a la base | Servidor en desarrollo | Servidor en producción |
|---|---|---|---|
| Inicio `/` | 63–103 ms (`centroDeControl`), 17 ms (`tablero`), el resto < 5 ms | 0,5–0,6 s · 100 KB | 0,11–0,25 s · 76 KB |
| Bandeja `/oportunidades` | **10 ms** (2 245 filas) | **37–38 s · 15,2 MB** | **1,0 s · 12,8 MB** |
| Fichas por leer | 1–2 ms (294 filas) | 0,6–1,5 s · 890 KB | 0,08 s · 720 KB |
| Cartera `/convocatorias` | — | 0,65 s · 223 KB | 0,07–0,09 s · 183 KB |

Lo que dice: la base no es la causa de nada (la consulta más lenta tarda una décima de
segundo). Hay dos causas, que se suman:

1. **La bandeja manda las 2 245 tarjetas al navegador**, cada una con sus formularios y
   selectores: 5,7 KB por fila aun en producción. 12,8 MB que el navegador tiene que analizar e
   hidratar es lo que lo cuelga; en desarrollo además el servidor tarda 37 s en producirlos.
   `centroDeControl` arma 2 271 «decisiones» (814 KB) de las que el inicio muestra 6.
2. **La plataforma corre en modo desarrollo** (`npm run dev`): entre 5 y 40 veces más lenta en
   el servidor que compilada, para cualquier pantalla.

**Después del paso 5 (mismo día):** la bandeja abre en el radar principal, de 50 en 50. Compilada:

| Pantalla | Antes | Después |
|---|---|---|
| Bandeja, radar principal | 1,0 s · 12,8 MB | 0,04–0,09 s · 0,3 MB |
| Bandeja, menores a S/ 200 mil | (no existía) | 0,05 s · 0,3 MB |

**Cómo repetirlo:** `npx tsx scripts/perfil-pantallas.ts` (consultas); con la plataforma
encendida, `for r in / /oportunidades /oportunidades/fichas /convocatorias; do curl -s -o /dev/null -w "$r %{time_total}s %{size_download} bytes\n" "http://localhost:3000$r"; done`;
para producción, `npx next build --webpack && BUSQUEDA_DIARIA=no RESPALDO_DIARIO=no npx next start -p 3001`
y el mismo bucle contra el puerto 3001.

---

## 14 · Dos correcciones del clasificador (2026-12-06)

Aprobadas por Willy después de ordenar el radar por monto. Medidas en seco contra lo guardado y
aplicadas con respaldo previo (filas, todas las detectadas, con obras y con cerradas):

| Corrección | Filas que cambian | Del radar abierto |
|---|---|---|
| «SANITARI» deja de ser palabra de salud | 205 de sector (185 + 18 a saneamiento, 1 a carreteras, 1 a colegios) | 18 |
| Entidades nacionales con sede en Lima: PSI, SERFOR, SERNANP, INIA, Banco de la Nación, Electroperú, Agencia de Compras de las FF. AA., Sunat y las superintendencias nacionales, Osinergmin, OEFA, ONP, Activos Mineros, Adinelsa, Bomberos, EsSalud | 11 de tramo (5 a complementario, 2 a menores, 4 a sin ubicación) | 6 |

Lo que sale de salud dice «agua potable y disposición sanitaria de excretas»: es saneamiento.
Quedan fuera de la lista de nacionales la SBS y FONAFE: sus contratos medidos eran en Lima (un
servicio de la SBS; una obra de FONAFE en San Isidro). Con la regla, una nacional cuyo objeto no
nombra departamento queda «Sin ubicación» y no «Lima»: se dice que no se sabe.

Radar principal del SEACE abierto después: 288 filas (59 consultoría, 229 obra); salud pasa de 36
a 18.

**Cómo repetirlo:** `npx tsx scripts/clasificacion-comparar.ts` antes de recalcular, y
`npx tsx scripts/clasificacion-recalcular.ts --sin-red` para aplicar.

---

## 15 · El Centro de control nuevo (2026-12-06)

Rehecho desde cero con el concepto aprobado por Willy: qué vence pronto, qué hay que hacer y qué
cambió. Medido contra la base real el 2026-12-06, en procesos de la cartera salvo donde dice radar.

**Qué vence pronto (14 días):** 25 fechas: 19 presentaciones, 4 integraciones, 1 fin de consultas
y 1 buena pro. 10 son de propuestas que GBO decidió presentar. Sólo 2 de las 25 tienen la fecha
confirmada por el SEACE o la ficha; las otras 23 vienen del Excel y la pantalla lo dice. Fuera de
la lista, contadas: 9 convocatorias activas sin fecha de presentación, 6 propuestas presentadas
sin fecha de buena pro y 288 convocatorias del radar principal (SEACE, abiertas, con obras) sin
fecha de presentación, porque nadie leyó su ficha, más 13 procesos de Obras por Impuestos del
radar, que no tienen ficha en el SEACE. Ninguna oportunidad del radar entra todavía a la lista:
ninguna tiene presentación leída.

**Qué hay que hacer:** 3 presentaciones sin confirmar, 8 sin resultado anotado, 4 vencidas esta
semana sin decisión, 4 en preparación y 24 sin decidir (43 pendientes), más 288 fichas del radar
por leer. En una línea cada una: 49 convocatorias que vencieron hace más de una semana sin
decisión, y 2 elevadas al OECE sin pronunciamiento, con el plazo en suspenso (listadas).

**Qué cambió:** para la cuenta de Mónica, cuya marca es del 19/11, la lista vieja traía 15
convocatorias con líneas como «Valor referencial: sin dato → 0», 47 acciones de una sola
convocatoria (la ficha trae la lista entera cada vez que se lee) y una limpieza de pruebas. La
nueva trae 8: cinco con fechas movidas, una con avisos del SEACE y dos con una buena pro que
apareció. Las reglas, medidas sobre esos datos:

- Fechas y montos se dicen netos, del valor que regía en la marca al que rige hoy. Tres montos
  que los datos abiertos cambiaron el 2/12 y una corrección devolvió a su cifra el 5/12 no aparecen.
- De las acciones del SEACE se muestra la última y el resto se cuenta aparte: 43, 7 y 6 acciones
  anteriores en las tres convocatorias cuya ficha se leyó.
- 46 fechas cambiaron sólo porque el 4/12 se reimportó el Excel de GBO. Se dicen en una línea con
  su cuenta y no se listan: las escribió GBO.
- Del radar, en una línea: 224 convocatorias nuevas en el radar principal y 7 que ya estaban y
  muestran ahora señal de cierre. El cierre se cuenta por el día en que se anotó la señal
  (`registro_revisado_en`), desde el día siguiente al de la marca. Un cierre anotado el mismo día
  después de marcar no se ve: para eso haría falta guardar la hora (pregunta abierta a Willy).

**Dos revisiones independientes** (tres ángulos cada una, cada hallazgo verificado aparte): 16
hallazgos confirmados de 17 en la primera y 13 de 13 en la segunda, corregidos antes de cerrar.
Los de fondo: se anunciaban cambios ya deshechos; los cierres del radar se contaban por la fecha
de la buena pro y no por cuándo se supo (53 contados, ninguno a la vista de la persona, y 7 reales
callados); una propuesta elevada al OECE no salía en ninguna lista y otra se daba por vencida; una
buena pro recién publicada de una propuesta decidida no se decía; y tres enlaces llevaban a vistas
que no contenían lo anunciado. Queda sin tocar `docs/specs/certificados/1_requisitos.md`, que
todavía describe el aviso emergente retirado.

**El aviso emergente, como resumen** (mismo día, a pedido de Willy): para la cuenta de Mónica
diría «Cambiaron 8 convocatorias de la cartera»: 5 con fechas movidas, 1 con avisos del SEACE y 2
con otros cambios, y en una línea las 224 nuevas y las 7 con señal de cierre del radar. Cuadra con
la lista del Centro, que cuenta lo mismo. Calcularlo agrega 4 a 9 ms a cada pantalla.
Una revisión independiente confirmó cinco defectos, corregidos. El de fondo: una reimportación
del Excel, una reversión o una edición propia sobre una fecha ya listada reabría el aviso sin nada
nuevo, porque la fecha del aviso salía de la última fila y no de la última que cuenta como cambio.

**Tiempo y peso**, compilada, sin sesión (como en §13):

| | Antes | Después |
|---|---|---|
| Consultas del inicio | 63–103 ms (`centroDeControl`) + 17 ms (`tablero`) | 35–48 ms (`hayQueHacer`), el resto < 10 ms |
| Lo que arma el servidor | 814 KB de «decisiones» para mostrar 6 | 24 KB |
| Inicio `/` | 0,11–0,25 s · 76 KB | 0,08 s · 83 KB |

El inicio ya era liviano en el navegador; lo que cambia es qué responde, no cuánto tarda.

**Cómo repetirlo:** `npx tsx scripts/perfil-pantallas.ts` y `npm test -- inicio`.

---

## 16 · El Centro de control del boceto (2026-12-06)

Rehecho según el boceto de Willy. Medido contra la base real el 2026-12-06, cuenta de Mónica.
Unidad: procesos de la cartera u oportunidades del radar, una fila por proceso; incluye obras;
excluye cerrados, descartados y presentados.

**Presentaciones próximas a vencer:** 5 en 7 días, 19 en 14 y 28 en 30. Todas de la cartera:
ninguna oportunidad del radar principal tiene presentación leída en esas ventanas. Sin fecha, y
por eso fuera del gráfico: 9 activas de la cartera, 288 del radar (SEACE) y 13 de Obras por
Impuestos. De las 19 de 14 días, 2 tienen la ficha revisada alguna vez; las demás dicen «Nunca
revisada», y la mayoría tiene la fecha del Excel, marcada en pantalla.

**En preparación:** 8 propuestas, S/ 53,6 M, todas con monto y en soles. 4 tienen la fecha de
presentación ya pasada (19/11, elevada al OECE; 24/11; 30/11; 3/12): antes las sacaba de ahí la
pregunta «¿se presentó?», que ya no existe. Siguen contando y la cifra lo dice.

**Detectadas en el radar principal:** 0 hoy (la búsqueda del día no trajo nuevas), 88 ayer, 202
en los últimos 7 días, contadas por el día de Lima de `detectada_en`. La bandeja filtrada por
«ayer» muestra las mismas 88.

**Notificaciones de los últimos 14 días:** 6 en 3 convocatorias: 3 con fechas movidas, 2
integraciones de bases y 1 elevación. Las acciones se toman de `acciones_seace` por la primera
vez que la plataforma las vio (`leida_en`), sin postergaciones ni publicaciones de rutina, y sólo
si se publicaron en los últimos 30 días. Las fechas, netas y con las mismas exclusiones que §15
(migración del Excel, reversiones, diferencias de los datos abiertos, ediciones propias). El
motivo que sólo repite el nombre de la acción («Integración de Bases») se calla.

**El aviso emergente:** con el acuse borrado, resumía las 6. Un clic fuera de la caja lo cerró y
anotó el acuse; otra pestaña ya no lo mostró. Calcularlo cuesta 1 a 3 ms por pantalla.

**Tiempo**, sin compilar, contra la base real: `presentaciones` 2 a 7 ms, `notificaciones` 1 a
3 ms, `enPreparacion` y `detectadas` menos de 1 ms. El Centro anterior gastaba 35 a 48 ms en
`hayQueHacer`.

**Cómo repetirlo:** `npx tsx scripts/perfil-pantallas.ts` y `npm test -- inicio aviso`.

---

## 17 · Una sola cartera (2026-12-06)

Medido el 2026-12-06 sobre una copia de la base real, con la migración 049 y la entrada del radar
principal a la cartera (`incorporacion.ts`) aplicadas como lo hará la plataforma al encender.
Clasificador: `clasificacion.ts` del 6/12, con las dos correcciones de §14. Unidad: procesos de la
cartera, salvo donde dice «detecciones» (filas de `oportunidades`). Incluye obras.

**Antes:** 130 procesos, 108 abiertos; 107 con decisión EVALUANDO, de los cuales 106 eran el valor
por omisión del importador del Excel y 1 tenía una decisión escrita por una persona. Del radar
principal abierto (301 detecciones: 288 del SEACE y 13 de Obras por Impuestos), 17 habían
pasado por «Postular» en un mes.

**La migración:** 106 procesos vuelven de EVALUANDO a «Por evaluar», cada uno con su línea
MIGRACION en el historial; el que decidió una persona queda en REVISAR. Los 58 candidatos a
postor y el plantel sobreviven a la reconstrucción de la tabla. 22 ms.

**La entrada del radar:** 301 detecciones; 289 procesos nuevos «Por evaluar» y 12 enlazadas a un
proceso que ya existía (la misma convocatoria detectada dos veces, o ya en la cartera). 464 ms.
Una segunda pasada no cambia nada. Ninguna detección del radar principal abierto queda fuera, y
ninguna descartada por una persona estaba abierta.

**El cierre sin GBO:** 50 procesos pasan al histórico, todos del Excel y todos por la
presentación pasada hace más de 7 días (ninguno del radar: la señal de cierre ya los había dejado
fuera del radar). Uno de los 50 es el que estaba en REVISAR. Ya se veían como vencidos fuera de la
lista abierta; ahora además lo dice `cerrado_en` y queda la línea «Cerrada sin GBO» en el
historial.

**Después:** 419 procesos, 347 abiertos: 326 «Por evaluar», 8 GO en preparación, 13 presentadas.
La cartera abre en «Abiertas» con 352 filas (las 347 más las vencidas dentro de la semana de
gracia). Por familia, de los abiertos: 224 de obra, 88 de consultoría, 12 de Obras por Impuestos
y 23 sin familia (del Excel). 147 abiertos no tienen línea: el objeto no delató ninguna y nadie
la eligió. 82 no tienen sector: Energía no tiene sector en la cartera, y parte del Excel no lo
traía.

**Lo que no se volvió ruido:** las acciones inmediatas siguen siendo 18 (7 de cronograma, 3 de
mirar la ficha, 8 de anotar el resultado), porque una «Por evaluar» no pide nada. Las
notificaciones de 14 días siguen en 5. La cola de fichas por leer pasa a salir de la cartera: 306
(4 próximas, 281 nunca leídas, 21 para planificar; 64 de consultoría). El Centro: 19
presentaciones en 14 días (4 en preparación, 15 por evaluar); sin fecha, 281 del SEACE y 17
manuales u Obras por Impuestos. Detectadas: 0 hoy, 88 ayer, 192 en 7 días, contadas como
procesos por el día de su primera detección (§16 decía 202 detecciones: la diferencia son las
detecciones repetidas de una misma convocatoria).

**Cómo repetirlo:** copiar la base (`sqlite3 data/licitation-auditor.db ".backup '/tmp/copia.db'"`)
y `npx tsx scripts/cartera-unica-medir.ts /tmp/copia.db 2026-12-06`. Las pruebas:
`npm test -- incorporacion colaFichas inicio fila`.

---

## 18 · Un solo estado y menos acciones (2026-12-06)

Medido el 2026-12-06 sobre la base real (sólo lectura) y sobre una copia con la plataforma de
prueba encendida, que corrió una vez la pasada de 15 minutos. Unidad: procesos de la cartera.
Incluye obras y cerradas donde se dice. Clasificador: el de §17, sin cambios.

**El código, antes y después.** El estado de una convocatoria salía de tres sitios: cinco
decisiones, siete situaciones de la postulación y siete estados calculados. Ahora sale de dos
columnas (`decision` y `cerrado_en`) y son cinco: Por evaluar, REVISAR, GO · en preparación,
Presentada y Cerrada; el resultado es el motivo del cierre (`core/cartera/estado.ts`). Las
acciones inmediatas pasan de cinco a una (falta el resultado). Los faltantes, de nueve a dos
(decidir una REVISAR y terminar la lista de tareas de una GO). Los 12 pasos, sus puntos de
control y el tiempo en cancha quedan en una lista de tareas de tres grupos. Las acciones del
servidor de la cartera, el Centro y la configuración pasan de 30 a 18. Cinco pantallas retiradas,
con redirección: `/postulaciones`, `/cartera/procesos`, `/cartera/plazos`, `/cartera/migracion` y
`/fila/…`. El cambio quita 9 164 líneas y agrega 2 020, contadas con `git diff HEAD --shortstat` antes de confirmar.

**La base real, por estado:** 419 procesos: 326 Por evaluar, 0 REVISAR abiertos, 8 GO, 13
Presentadas y 72 Cerradas. De las 8 GO, 4 tienen la presentación ya pasada.

**La copia, después de una pasada:** 3 de esas 4 GO pasan a Presentada, con la línea del sistema
en el historial (PRO-0033, PRO-0037, PRO-0045). La cuarta, PRO-0042
(`CP CON-SM-1-2026-GRL/UELS/CS-1`), queda en GO porque está elevada al OECE desde el 18/11 sin
pronunciamiento. Quedan 5 GO por S/ 47,9 M. Ninguna convocatoria se cerró ni entró en esa pasada.

**La base real:** la plataforma compilada a las 19:00 del 6/12 hizo la misma pasada a las 19:02
(hora de Lima) sobre la base real, con el mismo resultado: tres líneas `decision` del sistema en
el historial, PARTICIPAR a PRESENTADO, y ningún otro cambio. «Falta el resultado» pasa de 8 a 11
presentadas: las tres que acaban de pasar ya tienen la buena pro publicada (1, 3 y 4 de
diciembre). Dos de las 11 están cerradas por el registro (PRO-0079 y PRO-0098).

**Lo que no cambia:** `postulaciones.situacion` sigue en la tabla (las migraciones sólo van
hacia adelante) pero nada la lee ni la escribe fuera del repositorio. Las 29 postulaciones
que el flujo anterior abrió para procesos que hoy están «Por evaluar» y abiertos quedan donde
están: nada las muestra, porque la lista de tareas sólo aparece con GO.

**Cómo repetirlo:** `sqlite3 -readonly data/licitation-auditor.db "SELECT CASE WHEN cerrado_en IS
NOT NULL THEN 'CERRADA' ELSE decision END, COUNT(*) FROM procesos GROUP BY 1"`. Para la pasada,
copiar la base y correr `incorporarRadar` sobre la copia (lo hace
`npx tsx scripts/cartera-unica-medir.ts /tmp/copia.db 2026-12-06`, que ahora informa también
`presentadas`). Las pruebas: `npm test -- estado faltantes cronograma incorporacion inicio importar_excel`.

**Revisión antes de cerrar.** Dos revisiones independientes y después una tercera de cuatro
miradas (estado, pantallas, acoples, documentos), con un escéptico por hallazgo: 20 hallazgos, 18
confirmados y corregidos. Los de fondo: la corrida diaria reabría cada mañana lo que la pasada sin
GBO cerraba (42 procesos de la base real expuestos; todavía no había pasado); la extensión podía
anotar un resultado en una convocatoria que GBO no presentó; REVISAR reabría lo que el registro ya
dio por terminado; una presentada cerrada por el registro sin resultado no se podía marcar NO GO;
el Excel dejaba una GO escondida en Cerradas.

---

## 19 · Sin GO / REVISAR / NO GO (2026-12-06)

Medido sobre una copia de la base real del 6/12 a las 19:40, con la migración 050 aplicada al
abrirla (`sqlite3 data/licitation-auditor.db ".backup copia.db"` y la plataforma contra la copia).
Unidad: procesos de la cartera, cerrados incluidos.

- Antes: EVALUANDO (REVISAR) 2 (PRO-0130 abierta, PRO-0047 cerrada), PARTICIPAR 5, POR_REVISAR 394,
  PRESENTADO 18, DESCARTADO 0.
- Después: POR_REVISAR 396, PARTICIPAR 5, PRESENTADO 18; ningún EVALUANDO. Dos filas nuevas en el
  historial (`campo = 'decision'`, EVALUANDO → POR_REVISAR, tipo MIGRACION); PRO-0047 sigue
  cerrada.
- Pantallas revisadas a 1440 px: ficha de una Por evaluar («Preparar propuesta», «Descartar»),
  ficha de una en preparación («Volver a evaluar», «Descartar», recuadro «Pendiente»), cartera
  (filtros Abiertas 347, Por evaluar 326, En preparación 5, Presentadas 16, Falta el resultado 11,
  Histórico 72) y Centro (19 próximos a vencer: 4 en preparación, 15 por evaluar).
- `npm run verificar`: 636 pruebas, 56 archivos. Una menos que en §18: las dos pruebas de REVISAR
  en `faltantes.test.ts` quedaron en una: una Por evaluar no pide nada aparte.

## 20 · La presentada sin resultado se cierra sola (2026-12-06)

Medido sobre una copia de la base real del 6/12 a las 21:15 (`sqlite3 .backup` y una pasada de
`incorporarRadar` con hoy = 2026-12-06 contra la copia). Unidad: procesos con decisión PRESENTADO.

- Antes: 16 abiertas y 2 cerradas.
- La pasada cerró 8 cuya buena pro ya pasó sin resultado anotado: PRO-0006, PRO-0012, PRO-0013,
  PRO-0032, PRO-0033, PRO-0037, PRO-0045 y PRO-0048. Después: 8 abiertas y 10 cerradas.
- De las 8 que siguen Presentadas: PRO-0005 tiene la buena pro el 15/12; PRO-0027 figura NULO en
  el registro (una primera versión la cerraba por fecha; la revisión independiente pidió no cerrar
  por la fecha de una retrotraída, suspendida o anulada, porque la corrida diaria la reabriría cada
  día); 6 no tienen fecha de buena pro (PRO-0003, PRO-0029, PRO-0065, PRO-0066, PRO-0067, PRO-0069).
- `npm run verificar`: 644 pruebas, 56 archivos.

## 21 · Obras por Impuestos con Groq en la búsqueda diaria (2026-12-06)

Medido desde la Mac contra gob.pe y Groq (`openai/gpt-oss-120b`, plan gratuito), sobre copias de
la base real del 6/12. Unidad: convocatorias extraídas (`halladas`, vigentes según `vigentes()`) y
oportunidades OXI nuevas.

- Primera corrida, la búsqueda diaria entera (`buscarHoy`, 513 s, SEACE incluido): la búsqueda
  «empresa privada supervisora» dio 7 halladas y 1 nueva; las otras dos fallaron con «Groq rechazó
  la llamada por tamaño».
- Diagnóstico con llamadas directas a Groq: el límite es de 8 000 tokens por minuto y un trozo de
  6 858 a 6 992 caracteres más las instrucciones pedía 8 633 tokens. Groq responde 413 y rechaza el
  pedido entero: esperar no sirve. Con el límite gastado responde 429 con el tiempo de espera, que
  el cliente ya respeta.
- Arreglo: el trozo rechazado por tamaño se parte en dos, hasta tres veces. Además, la portada
  «https://www.gob.pe» ya no sirve de llave de un hallazgo: el modelo la puso como enlace de un
  aviso y habría juntado avisos distintos en uno.
- Segunda corrida, sólo Obras por Impuestos (234 s): las tres páginas leídas sin error; 3 halladas
  en la primera, 0 en las otras dos, 0 nuevas (ya estaban en la base). La primera búsqueda dio 7
  halladas en la corrida anterior y 3 en ésta: lo que extrae el modelo varía entre corridas.
- `npm run verificar`: 647 pruebas, 56 archivos.

## 22 · Tipo de trabajo, sector y canal en la cartera (2026-12-07)

Base real, 7/12. Unidad: filas de `procesos`, todas / abiertas (sin `cerrado_en`), obras incluidas.
Clasificador: `core/cartera/tipologia.ts` (`completarClasificacion`). Repetir con
`npx tsx scripts/clasificacion-cartera.ts` (ensayo; `--aplicar` escribe). Sin red.

- **Cómo entró.** La migración 051 no la aplicó el script: la aplicó el servidor de desarrollo
  encendido a las 14:44:14Z (9:44 en Lima), al recargar el código, y la pasada de 15 minutos llenó
  97 campos en 66 procesos a las 14:45:08Z (historial 3722 a 3818). El respaldo diario del 7/12
  (09:45) ya trae la 051; la última copia anterior es la del 6/12 a las 23:25.
- **Lo que la 051 cambió sin rastro.** Contra el respaldo del 6/12 (419 procesos): 19 con tipo
  OXI, 6 con sector INTERNACIONAL y 5 con SUELOS. La 051 los cambió sin historial, y la pasada
  anotó después «vacío → valor»: el historial de esos campos dice vacío donde había OXI o
  INTERNACIONAL. No se pierde el dato: el canal guarda OXI e INTERNACIONAL y SUELOS pasó a ENERGIA.
  PRO-0321, PRO-0324 y PRO-0326 perdieron el tipo OXI y ninguna fuente les da otro: quedan «Sin
  tipo de trabajo». Desde la corrección, un valor de antes que aparezca se cambia con su valor
  anterior en el historial.
- **Antes de la pasada** (con la 051 ya aplicada): tipo OBRA 243/224, CONSULTORIA 127/80,
  SERVICIO 5/0, vacío 45/36; sector vacío 98/89; canal NACIONAL 388/316, OXI 23/15,
  INTERNACIONAL 9/9.
- **Después**, con la corrección de dos revisiones independientes aplicada a las 15:05Z: tipo
  OBRA 245/226, CONSULTORIA 166/110, SERVICIO 6/1, vacío 3/3; sector CARRETERA 149/110, COLEGIOS
  91/71, SANEAMIENTO 79/75, HOSPITALES 35/24, ENERGIA 23/18, vacío 43/42; canal sin cambios. La
  corrección escribió un solo campo: PRO-0065 de CONSULTORIA a SERVICIO, que es la CLASE de Mónica
  (la 026 le había puesto consultoría a toda la hoja de internacionales).
- **Sin resolver.** PRO-0125 dice «PIASAR EJECUCIÓN DE OBRA» en el objeto y CONSULTORIA DE OBRA en
  la CLASE: queda consultoría, como lo anotó Mónica; hay que preguntárselo. Los 42 abiertos sin
  sector no nombran la obra en el objeto.
- `npm run verificar`: 678 pruebas, 57 archivos.

## Pendiente de medir

Son los huecos conocidos, anotados para que nadie los descubra en la reunión.

El cambio diario en régimen. Una semana de corridas consecutivas dice cuántas filas cambian de
verdad cada día, y sin ese número cualquier promesa sobre el volumen de alertas es una conjetura.

El techo de la detección automática. Tres códigos del radar no están en los datos abiertos del
OECE, lo que sitúa el techo cerca del 92%.

Un monto que no coincide con el radar, en MDP/C-1. (El de GRL/UELS venía de una convocatoria
anulada; corregido el 2026-12-05, ver `docs/estado.md`, paso 6.)

La convocatoria de Piura que se escapó.

Si los campos de ubicación del OCDS describen a la entidad convocante o al lugar de la obra. Al
2026-12-04 la diferencia afecta a 15 convocatorias de 1 304, y a una sola por debajo del umbral.

Si el Callao cuenta como Lima para el umbral. Son 7 convocatorias.

Si GBO sigue las obras para anticipar su supervisión, que decide si se listan 244 o se cruzan por CUI.

22 grupos de filas que comparten entidad, raíz y número de convocatoria pero difieren en
completitud: una trae el monto y la otra cero, o la misma convocatoria republicada con otra fecha.
Elegir cuál sobrevive es fusionar, no limpiar, y no se hizo.
