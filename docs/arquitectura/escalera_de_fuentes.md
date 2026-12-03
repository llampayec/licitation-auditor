# La escalera de fuentes

Documento de arquitectura. Fija cómo el sistema consigue cada dato y, sobre todo, cuándo deja
de intentarlo. Antes de construir una fuente nueva o un lector nuevo, se decide contra este
documento.

Redactado el 2026-12-03 con mediciones propias. Cada número de acá se midió; los que no,
están marcados como no verificados.

## El principio

Cada dato tiene una lista de fuentes ordenada por costo. El sistema sube un peldaño solo si el
anterior no contestó, registra qué peldaño contestó, y nunca presenta un dato de un peldaño
alto como si viniera de uno bajo.

Esto ya existía a medias: el motor de diferencias respeta que `FICHA_SEACE` gana sobre `SEACE`
y `SEACE` sobre `MIGRACION`, y un dato automático no sobrescribe uno humano. La escalera
generaliza esa precedencia a todos los campos y le agrega lo que faltaba, que es la regla de
parada.

## La regla de parada

**Se sube un peldaño solo si el dato que trae cambia una decisión de hoy.**

Un proceso que ya quedó FUERA por monto no necesita fecha, nunca. Uno en el radar principal con
presentación dentro de la banda de urgencia necesita todo. Con la población abierta en régimen
—entre 650 y 900 procesos simultáneos, calculado sobre una llegada de 20 por día hábil y una
vida mediana de 46 días calendario— esta regla es la diferencia entre una cola de diez fichas
diarias y una de cien.

## Existencia del proceso

1. **Barrido de datos abiertos del OECE**, tres meses hacia atrás. Cubre el SEACE entero.
   El prompt de GBO pide «como mínimo los últimos 90 días» para encontrar convocatorias viejas
   con fecha de presentación todavía futura.
2. **Portales multilaterales y de banca**: BID, Banco Mundial, CAF, KfW, UNOPS, UNGM, UE118,
   ProInversión, OSITRAN. No están construidos. Hoy los trae Mónica a mano, y son seis de los
   siete procesos sin monto de su cartera.
3. **Alta manual.**

## Monto del servicio

1. **`tender.value` de los datos abiertos.** Gratis y diario.
2. **Registro propio**: lo que ya está en cartera o vino del Excel.
3. **Bases, páginas 8 a 25, con capa de texto.** Una descarga y una extracción. Sobre una
   muestra de 15 abreviados sin monto publicado: los 15 publicaron documento, 11 traen capa de
   texto, 3 son escaneos y 1 llegó corrupto. El monto apareció en la página 19 o 20 en 11 de
   13 lecturas.
4. **Las mismas páginas con reconocimiento óptico.** El caso escaneado, uno de cada cinco.
5. **Ficha o persona.**

El ancla es «cuantía de la contratación», que es como la nombra la Ley 32069. «Valor
referencial» queda como ancla secundaria del régimen anterior. Una cifra que sale de un título
de tabla o de un formulario de anexo se marca como no firme: en la muestra, un documento traía
S/ 200,000 dentro de la plantilla «[CONSIGNAR EL N° DEL ÍTEM CUYA CUANTÍA NO SUPERA LOS
DOSCIENTOS MIL SOLES]», que no es un monto declarado.

Las bases mandan sobre la ficha. Nota al pie del punto de la cuantía: si las dos difieren,
prima la de las bases.

Todo lo que entra por los peldaños 3 y 4 es **dato extraído**, viaja con su página y su frase,
y queda en estado por confirmar.

## Fecha de presentación de ofertas

1. ~~Datos abiertos~~. **Cerrado.** Cobertura 0%, verificado tres veces. `tender.tenderPeriod`
   repite la fecha de convocatoria; un agregador que lo republica rotulado «presentación de
   ofertas» se contradice en su propia página.
2. ~~Bases~~. **Cerrado.** La sección 2.1 de las bases dice: «Según el cronograma de la ficha de
   selección de la convocatoria publicada en el SEACE de la Pladicop». Es texto de plantilla.
3. **Ficha del SEACE, por la extensión.** Único peldaño que existe.

Que el peldaño 3 sea el único no es una limitación del sistema: es que el documento oficial
remite a la ficha, y la ficha está detrás del verificador. El sistema no lo resuelve, no lo
automatiza y no lo evade.

Piso legal, para cualquier inferencia de fechas: la presentación no puede fijarse antes de
**tres** días hábiles desde la integración de bases en los procedimientos abreviados, y de
**siete** en los ordinarios. Depende de la modalidad.

## Cambio de fecha

Conviene separarlo del dato anterior, porque detectar que algo se movió no cuesta lo mismo que
saber en qué quedó.

1. **Entrega nueva en datos abiertos.** El OECE publica una entrega diaria por cada proceso que
   cambió. Gratis, y dice que algo pasó.
2. **Acciones del procedimiento**, por el clic autorizado de la extensión.
3. **Lectura de ficha.**

El primer peldaño es el que decide cuándo gastar el tercero. Esa es la cola diaria.

## Lo que la escalera deja a la vista

- Los portales multilaterales son el único peldaño de existencia sin construir, y no son un
  retoque de la detección: son otra fuente.
- Para la fecha hay un solo peldaño y es manual. Cualquier promesa de automatización total
  choca contra eso, y ahora se puede mostrar con la frase de las bases en la mano.
- El reconocimiento óptico es un caso de borde, uno de cada cinco documentos, no el camino
  principal.
