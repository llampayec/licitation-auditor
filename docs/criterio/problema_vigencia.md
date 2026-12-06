# ¿Cuántas oportunidades hay de verdad? — enunciado para una segunda opinión

Para entregar a otro sistema que lo mire sin haber participado en construirlo. Todo lo de acá está
medido el 2026-12-05 contra la base real del proyecto; nada es supuesto salvo donde dice. Lo que se
busca no es una solución técnica sino un juicio: creemos haber estado contando mal, y queremos que
alguien ajeno diga si la corrección que proponemos es la correcta o si es un error peor.

---

## El contexto en cinco líneas

GBO Ingenieros es una consultora peruana de supervisión de obra. Dos personas buscan a mano, cada
día, convocatorias públicas a las que postular: una operativa que mantiene la cartera en Excel y un
analista que ejecuta un prompt de búsqueda contra el SEACE y otras quince fuentes. Estamos
construyendo una plataforma que reproduzca ese trabajo sin que una persona lo ejecute.

La especificación es el prompt que ellos ya usan, guardado verbatim en `docs/criterio/prompt_gbo.md`.
Su umbral: radar principal fuera de Lima por encima de S/ 900 000, en Lima Metropolitana y región
Lima todos los montos, complementario entre S/ 200 000 y S/ 900 000.

---

## Lo que el sistema encuentra hoy

El barrido lee los datos abiertos del OECE —el estándar OCDS— con una ventana de noventa días hacia
atrás, que es lo que el prompt pide. Sobre 2 241 convocatorias leídas:

| | |
|---|---:|
| Radar principal | 561 |
| Radar complementario | 570 |
| Fuera de seguimiento ordinario | 688 |
| Sin monto publicado | 422 |

De las 561 del radar principal, 546 no están todavía en la cartera de GBO: 163 son consultoría de
obra —el negocio de GBO— y 383 son ejecución de obra, que su alcance incluye pero su cartera apenas
sigue (12 de 111 procesos abiertos).

La cartera real de GBO, importada de su Excel: 111 procesos abiertos, 33 con alguna fecha futura, 28
con presentación futura.

---

## La contradicción

Cuando se les preguntó si era posible presentarse a diecisiete licitaciones en una semana,
respondieron que **ni siquiera existe ese número de licitaciones para presentar en una semana**.

El sistema dice 546.

Esa distancia no se explica por la capacidad de dos personas buscando a mano. Es demasiado grande.

---

## Lo que medimos al revisarlo

**Antigüedad de las 546 del radar principal**, contada desde la fecha de convocatoria:

| | |
|---|---:|
| 0 a 15 días | 42 |
| 16 a 30 | 76 |
| 31 a 45 | 83 |
| 46 a 60 | 88 |
| más de 60 | 257 |

**Sólo las 163 de supervisión:** 15 tienen menos de quince días, 16 están entre quince y treinta, y
132 pasan de treinta.

**Cuánto dura un proceso.** En la cartera histórica de GBO, el trayecto de convocatoria a
presentación tiene mediana de **46 días** sobre 116 casos con las dos fechas registradas. El rango
va de 9 a 357 días.

**Ninguna de las 546 tiene fecha de presentación.** El registro OCDS no la publica: su
`tenderPeriod.endDate` viene igual al `startDate`, y el `enquiryPeriod` es la ventana de consultas.
La fecha de presentación vive únicamente en la ficha del SEACE, que sólo se lee cuando una persona
la abre con una extensión de navegador. Automatizar contra el buscador del SEACE está prohibido por
decisión del proyecto, y esa decisión no está en discusión.

---

## El diagnóstico que proponemos

No estamos encontrando oportunidades. Estamos encontrando **registros de convocatorias publicadas
en los últimos noventa días**, y con una mediana de 46 días hasta la presentación, la mayoría ya
cerró. Lo que queda vivo son entre 15 y 31 supervisiones, que es del orden de lo que GBO afirma.

El propio prompt lo decía y se leyó mal. Su último párrafo se titula «BARRIDO DE CONVOCATORIAS
ANTIGUAS CON OFERTA FUTURA» y pide revisar noventa días hacia atrás *para identificar las que
todavía tengan fecha futura de presentación de ofertas*. La ventana no era para acumular todo lo de
noventa días; era para rescatar las viejas que siguen abiertas.

La corrección propuesta: agregar un criterio de **vigencia**. Sin fecha de presentación confirmada,
una convocatoria con más de sesenta días desde su publicación se presume cerrada y sale del radar
activo, sin borrarse.

---

## Dónde esa corrección puede estar mal

Esto es lo que más nos interesa que un tercero evalúe.

**La mediana de 46 días sale de la cartera de GBO**, que son consultorías que ellos siguieron. Puede
no describir a los procedimientos abreviados, que son 847 de los 2 241 y podrían tener plazos más
cortos. El corte de sesenta días está calibrado sobre una muestra sesgada.

**El rango llega a 357 días.** Un corte duro deja fuera procesos largos que siguen vivos. No sabemos
qué proporción son.

**Una reconvocatoria revive una raíz vieja.** Un proceso declarado desierto hace cuatro meses puede
volver a convocarse mañana con el sufijo siguiente. El sistema ya detecta esto, pero la regla de
antigüedad podría esconder la llamada nueva si se aplica a la raíz en vez de a la llamada.

**Estamos infiriendo el cierre de la edad.** El hecho real está en la ficha. La inferencia convierte
un dato duro en una estimación, y una estimación que esconde cosas es peligrosa en un sistema cuyo
propósito es que no se escape nada.

**Y la objeción de fondo:** estamos tomando la afirmación de GBO —«no existen ni diecisiete»— como
verdad de referencia y ajustando el sistema para coincidir con ella. Pero el sistema existe
precisamente porque la búsqueda manual se pierde cosas: está medido que de 18 convocatorias que la
operativa agregó a mano en una quincena, **17 ya estaban detectadas por la plataforma**, esperando
sin que nadie las mirara. Si su percepción del volumen está formada por lo que alcanzan a encontrar,
calibrar el sistema contra esa percepción equivale a reproducir su punto ciego, que es exactamente
lo contrario de lo que se contrató.

---

## Las preguntas

1. ¿El criterio de vigencia por antigüedad es la corrección correcta, o hay una forma mejor de
   distinguir lo vivo de lo cerrado sin la fecha de presentación?
2. ¿Cómo se calibra un corte así sin caer en el punto ciego del cliente ni en el ruido propio?
3. ¿Hay alguna señal en el estándar OCDS, o en el comportamiento de los datos del OECE, que indique
   que un proceso cerró, aparte de la fecha que no publican? Cambios de estado, apariciones de
   `awards`, `tenderers`, `numberOfTenderers`, desaparición del registro.
4. Dado que la fecha sólo se obtiene abriendo fichas a mano y eso tiene un techo diario,
   ¿qué estrategia de priorización de lectura maximiza lo que no se escapa?
5. ¿Qué otra cosa estamos contando mal y no hemos notado?
