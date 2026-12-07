# Estado del sistema — LICITATION-AUDITOR

Documento único y vivo: dónde está el sistema, qué sigue y por qué se trabaja así. Reemplaza al
plan, a los traspasos, a los reportes y a los enunciados de problemas que había hasta el
2026-12-05 (ver «Documentación»). Se actualiza cada vez que cambia algo importante —una medición,
una decisión, una pieza terminada— y cada cambio se anota al final.

**Última actualización: 2026-12-07.**

Regla para las cifras: cada número dice cuándo se midió y qué cuenta —filas, procesos distintos o
códigos—, con qué clasificador, si incluye obras y si incluye cerradas. El detalle de cada
medición y la forma de repetirla están en `docs/criterio/evidencia.md`.

---

## En una línea

El sistema ya encuentra en el SEACE todo lo que encontró el radar manual de GBO, y ya separa lo
cerrado de lo vivo y la consultoría de la obra: del radar principal quedan 84 consultorías sin
señal de cierre. Falta mostrarlo así en pantalla y sostener la fecha de presentación con una
lectura diaria de fichas que hace una persona.

---

## Qué es

Plataforma interna de **GBO Ingenieros**, consultora peruana de supervisión de obra, construida
por **Maximize** (dirige Willy). Reemplaza el Excel con el que GBO sigue licitaciones públicas.
Usuarios: **Mónica** (operativa, lleva la cartera) y **Johvany** (analista, corre cada mañana un
prompt de búsqueda en ChatGPT).

La especificación es ese prompt, guardado sin cambios en `docs/criterio/prompt_gbo.md`. Lo
esencial: radar principal fuera de Lima por encima de S/ 900 000; complementario entre S/ 200 000
y S/ 900 000; en Lima Metropolitana y región Lima, todos los montos. Consultoría y obras, pero en
cada sector primero la consultoría. Barrido de 90 días hacia atrás para rescatar convocatorias
viejas con presentación futura. Dato faltante, «Por confirmar»; nunca exclusión ni suposición.

El cliente fijó el 2026-12-02 tres objetivos, en este orden:

| Objetivo | Estado |
|---|---|
| 1. Detectar oportunidades con el criterio de GBO | **En curso.** Búsqueda en el SEACE: hecha. Clasificación: hecha y guardada. Fuentes fuera del SEACE: a medias. |
| 2. Indexarlas en una base única | **En curso.** Una sola cartera desde el 6/12: el radar principal entra solo, «Por evaluar», y sale solo cuando se cierra sin GBO. Falta la cartera histórica (punto 11). |
| 3. Detectar cambios de fechas, elevaciones y pronunciamientos | Hecho para la cartera de GBO; no para lo detectado. |

Los módulos de etapas anteriores —control de calidad documental, verificación de certificados,
plantel— existen y funcionan; no se tocan salvo pedido explícito.

---

## Lo que ya funciona

- **Búsqueda diaria en los datos abiertos del OECE**, 90 días hacia atrás y sin tope de páginas.
  Al 2026-12-05 la base tiene 2 241 convocatorias detectadas, publicadas entre el 1/09 y el 3/12.
- **Clasificación guardada en cada fila** (`clasificacion.ts`, desde el 2026-12-06): tramo, rol,
  sector y vigencia, con la señal de cierre leída del registro OCDS. Al 2026-12-06, en filas, con
  obras: 562 en radar principal, 573 en complementario, 696 fuera de seguimiento, 429 sin monto y
  3 sin ubicación. Del radar principal, 253 tienen señal publicada de cierre, 17 están «Por
  confirmar» y 292 «Vigentes probables»: **84 de consultoría y 208 de obra**. La corrida diaria
  revisa las señales de a poco (cada fila abierta, una vez por semana, hasta 300 consultas por
  día) y recalcula la vigencia.
- **Identidad del proceso**: una reconvocatoria (-1, -2…) es el mismo proceso, y la nomenclatura
  sola no alcanza porque se repite entre entidades: la identidad es entidad más raíz.
- **Montos**: iguales al céntimo con el radar manual en 26 de 28 casos.
- **Cartera de GBO** importada del Excel, con ficha, fechas, historial y aviso de cambio de
  cronograma. Los datos abiertos nunca pisan un dato escrito por una persona o migrado del Excel.
- **Señal de cierre**: si los datos abiertos publican buena pro, contrato o desierto, la
  convocatoria cerró. Ninguna falsa alarma en 9 convocatorias con presentación futura. Leída en
  las 1 554 filas abiertas de los tramos que se siguen el 2026-12-06: 738 con señal.
- **Fuentes fuera del SEACE** activas: Obras por Impuestos por el buscador de gob.pe (9
  convocatorias vigentes de 9 entidades al 4/12), BID y Banco Mundial por sus datos abiertos.
- **Obras por Impuestos en la búsqueda diaria** (2026-12-06, pedido de Willy; `diaria.ts`,
  `fuentesWeb.ts`). La búsqueda diaria lee las tres búsquedas de gob.pe con el modelo que ya
  estaba configurado (Groq): el código abre la página y el modelo sólo extrae las convocatorias.
  Antes le pedía a Claude que buscara en internet (`oxi.ts`, retirado) y, sin esa clave, se saltaba
  todos los días; la última detección OxI era del 4/12. El plan gratuito de Groq rechaza un pedido
  de más de 8 000 tokens, así que el trozo rechazado por tamaño se parte en dos. El Centro dice
  cuántas de las tres páginas fallaron. Sin modelo configurado no se busca y se dice (evidencia §21).
- **Respaldos** del código y de la base en dos repositorios privados de GitHub
  (`docs/respaldos.md`).
- **Una sola cartera** (2026-12-06, decidido por Willy; `incorporacion.ts`, migración 049). Lo que
  el radar principal detecta entra solo a la cartera como proceso «Por evaluar»: nadie pulsa
  «Postular». En la ficha se elige «Preparar propuesta» o «Descartar», y nadie está obligado a
  elegir: una «Por evaluar» no pide nada ni genera acciones inmediatas. Si se cierra sin GBO —el registro publica buena pro, evaluación o desierto, o la
  presentación del proceso pasó hace más de 7 días— pasa sola al histórico con la línea «Cerrada
  sin GBO» en el historial; lo que está en preparación o presentado no se toca. Corre al encender
  la plataforma, cada 15 minutos y después de la búsqueda diaria. La tabla `oportunidades` queda
  como «Registro del barrido»: lo que el barrido vio y quedó fuera (complementario, sin monto,
  menores), con un solo botón, «Llevar a la cartera». Desde el 7/12 se entra desde Configuración. La cola de fichas por leer sale de la
  cartera. La nomenclatura dejó de ser única por sí sola (la comparten entidades distintas): es
  única con la entidad, y la extensión 1.9.0 manda la entidad de la fila del buscador para
  desempatar. Al 6/12, sobre una copia: 289 procesos nuevos, 12 detecciones enlazadas a procesos
  que ya existían, 50 filas del Excel vencidas pasan al histórico; quedan 347 abiertos, 326 por
  evaluar (evidencia §17).
- **Centro de control según el boceto de Willy** (2026-12-06; `core/centro/inicio.ts`). Arriba a
  la izquierda, las presentaciones por fecha, con un gráfico bajo y, encima, lo que vence en el
  período, con una franja de cuántos vencen en 3 días o menos, junto a los procesos sin
  actualizar, cuántos están al día y su «Ver lista»: siguen al mismo filtro. A la derecha, dos
  cifras en su recuadro: propuestas en preparación con la suma de sus montos y una franja con la
  parte de cada una, y convocatorias que el radar trajo a la cartera en los últimos 7 días, con
  una barra por día. Su «Ver lista» abre
  `/convocatorias/detectadas`: una fila por proceso, de mayor a menor monto por omisión o agrupadas
  por día de detección, con «Ver proceso». El gráfico tiene el filtro 7 días / 14 días / 1 mes (14 por omisión), que manda
  también sobre la tabla. Abajo, la tabla de procesos (nombre, nomenclatura, entidad, monto,
  estado, fecha de presentación, botón «Revisión» que abre la ficha del SEACE y la última
  revisión), que se ordena por fecha (por omisión) o por monto, y las notificaciones de los últimos 14 días: elevaciones, pronunciamientos, bases
  integradas, buena pro, lo que detiene un proceso y las fechas movidas, cada una con «Ver
  proceso». «Qué hay que hacer» y «Marcar visto» salieron del Centro. El aviso emergente resume
  las notificaciones nuevas y se cierra con la X, Escape o un clic afuera; cerrarlo de cualquier
  forma lo da por visto. Al 2026-12-06: 19 presentaciones en 14 días (todas de la cartera), 8 en
  preparación por S/ 53,6 M (4 con la fecha ya pasada, y la cifra lo dice), 6 notificaciones
  (evidencia §16).
- **Un solo estado y menos acciones** (2026-12-06, aprobado por Willy; `core/cartera/estado.ts` y
  `decision.ts`). Cada convocatoria está en uno de cuatro estados, que salen de la decisión y la
  fecha de cierre: Por evaluar, En preparación, Presentada y Cerrada. GO / REVISAR / NO GO se
  retiraron el mismo día (Willy: eran otra forma de decir «postular» y sumaban ruido; migración
  050): la ficha ofrece «Preparar propuesta», «Descartar» y «Volver a evaluar», con el nombre del
  estado al que llevan. El resultado (ganada, no ganada, descalificada, desierto, nulo) es el
  motivo del cierre. Descartar la manda al histórico en el acto; las otras dos la reabren. Una en
  preparación pasa sola a Presentada el día siguiente a su presentación, salvo que esté elevada al
  OECE sin pronunciamiento; si GBO no llegó a presentarla, se descarta en la ficha. Anotar el
  resultado la cierra. El filtro de estado de la cartera son esos cuatro estados, con el nombre y
  el color de la pastilla de la tabla; cada uno se prende o se apaga y la lista se abre con los
  tres abiertos. «Falta el resultado» salió: una presentada cuya buena pro pasó sin resultado
  anotado se cierra sola al día siguiente, y el resultado se puede anotar igual en su ficha; si la
  buena pro se posterga, vuelve sola a Presentada. Sin fecha de buena pro queda Presentada. Lo único pendiente que la ficha
  señala es terminar la lista de tareas de una en preparación. Los textos de la plataforma son
  impersonales y nombran de qué hablan: nada de «usted» ni de «le falta». Los 12 pasos, los puntos de control, el tiempo en cancha y el responsable se
  retiraron: queda una lista de tareas de tres grupos. Se retiraron cinco pantallas, con
  redirección, y la configuración de responsables y de la medición de la consultoría (los datos
  quedan en la base). Registrar una licitación a mano la deja directo en la cartera con el estado
  que se elija. Al 6/12, sobre una copia: de las 4 en preparación con la fecha pasada, 3 pasaron a
  Presentadas y la elevada se quedó (evidencia §18).
- 647 pruebas automáticas, todas pasando (2026-12-06, `npm run verificar`, 56 archivos). Son
  menos que las 768 de antes porque se borraron las de los módulos retirados.
- **Lo que cierra GBO no lo deshace el registro** (2026-12-06; `recalculo.ts`). La corrida diaria
  reabre sólo lo que el propio registro cerró (consentida, desierta, cancelada) o lo que el registro
  retrotrae, nunca algo con resultado, y no reabre por retrotracción lo que GBO no tomó y ya
  terminó. «Volver a evaluar» tampoco reabre lo que ya terminó en el registro o por fecha: la ficha
  sólo ofrece «Preparar propuesta», que dice que GBO la presentó. La extensión no anota resultado en lo que no figura presentado
  (responde con un error que dice qué hacer).

## Lo que todavía no funciona

- **La plataforma hay que servirla compilada** (`npm run build` y `npm run start`): en modo
  desarrollo es entre 5 y 40 veces más lenta en el servidor (evidencia §13). Desde el 6/12 se
  enciende compilada. Ojo: recompilar con la plataforma encendida la deja sin estilos hasta
  reiniciarla; primero se apaga, después se compila.
- **La cartera única no la ha usado nadie todavía.** Se probó contra una copia de la base y en
  pantalla; entra en la base real al encender la plataforma compilada (migración 049). Lo que
  queda por cuidar: los procesos abiertos sin sector (42 al 7/12, después de la clasificación
  por tipo, sector y canal; evidencia §22): el objeto no dice la obra y nadie la anotó. Lo que se descartó en la
  bandeja antes del 6/12 no entra solo: era una decisión de una persona (al 6/12, ninguno seguía
  abierto). `scripts/cartera-diario.ts`, que no está programado, puede reabrir un proceso cerrado
  sólo si lo había cerrado el propio registro o si el registro lo retrotrae (2026-12-06). La extensión necesita pasar a 1.9.0 para desempatar por
  entidad la buena pro y las acciones del SEACE; sin ella, ante dos entidades con la misma
  nomenclatura, la plataforma avisa en vez de elegir.
- **El Centro de control nuevo no lo han visto Willy ni Mónica.** Se probó en pantalla a 1440 y
  a 400 px contra una copia de la base; falta que lo usen.
- **Una en preparación elevada al OECE sin pronunciamiento se queda en preparación con la fecha
  pasada**: no pasa sola a Presentada hasta el pronunciamiento, y el Centro la cuenta aparte. Al
  6/12 es una, PRO-0042. Si GBO no llegó a presentarla, se descarta en la ficha.
- **«Vigente probable» no es «abierta»**: que no haya señal publicada no prueba que siga abierta;
  la buena pro se publica días o semanas después de la presentación. Lo cierra la ficha (paso 4).
- **Por fila falta** el derecho de participación. La presentación de lo detectado depende de que
  se lean las fichas de la cola (paso 4).
- **La corrida diaria no está programada.** Corre si la plataforma está encendida en la Mac a las
  08:00 o si alguien la lanza a mano: no corrió el 24, 25, 27, 28 y 29/11 ni el 1/12. Se resuelve
  con el despliegue (ver «Puesta en línea» en Preguntas abiertas). Obras por Impuestos además se
  salta si falta `ANTHROPIC_API_KEY`.
- **Monto de los abreviados sin monto publicado**: el lector de bases existe y acierta (12 de 13
  lecturas firmes en una muestra), pero no está conectado.
- **Las obras convocadas por Licitación Pública Abreviada no entran.** Los criterios aceptan los
  abreviados sólo con palabras de consultoría, porque así era el historial de GBO. Pero en octubre
  y noviembre se convocaron por esa vía 1 710 obras (filas del OCDS), cinco veces las 341 de
  Licitación Pública; 513 pasan los S/ 900 000 en los sectores del prompt, entre ellas un hospital
  de S/ 237 millones. Los criterios aceptan 15. Lo que se haga depende de si GBO quiere ver obras
  (ver Preguntas abiertas).

## Problemas conocidos

- **Auditoría del 6/12 (pasos 1 a 4).** Lo que se revisó contra el código y la base, no contra este
  documento: (a) ninguna fila sin clasificar; ninguna «Cerrada» con presentación futura ni
  «Vigente» con presentación pasada; todas las abiertas con registro leído; (b) la corrida diaria
  y la búsqueda desde la plataforma llaman a la reclasificación; (c) la compilación de producción
  pasa con la pantalla nueva. Defectos encontrados y corregidos el mismo día: una reconvocatoria
  heredaba la presentación vencida de la llamada anterior y nacía «Cerrada»;
  `scripts/ubicacion-rellenar.ts` escribía el departamento sin recalcular el tramo; la vista de
  cartera deducía consultoría u obra de la categoría OCDS en vez del rol guardado; dos filas de
  OxI tenían el departamento sin normalizar. **Queda:** `linea_sugerida` (vocabulario de líneas
  de GBO: Hospitales, Carreteras…) y `sector` (vocabulario del prompt) son dos clasificaciones del
  mismo hecho; se unifican en el paso 5, cuando la pantalla muestre el sector. Y la fuente OxI
  escribe el distrito como departamento («La Matanza»); con monto nulo no cambia el tramo.

- PRO-0042 (GRL/UELS) y PRO-0015 (GRU-GR-C) siguen marcados para revisión con avisos que venían
  de la convocatoria anulada (corregida el 5/12). Ya no aplican; los cierra Mónica.
- Monto de `CP-ABR-1-2026-MDP/C-1` distinto del radar. Sin explicar.
- **Una presentada sin fecha de buena pro no se cierra sola**: queda Presentada hasta que la
  ficha traiga la fecha o el registro cierre el proceso. Al 6/12 son 6 (PRO-0003, PRO-0029,
  PRO-0065, PRO-0066, PRO-0067 y PRO-0069). PRO-0027 figura NULO en el registro y sigue
  Presentada: se cierra anotando el resultado «Nulo» en su ficha.
- **Una en preparación sin fecha de presentación no pasa nunca sola a Presentada**: la pasada
  necesita la fecha. Al 6/12, ninguna de las 5 en preparación está sin fecha.
- `core/repositorio/semilla.ts` (módulo del repositorio, que no se toca en esta etapa) todavía
  escribe `postulaciones.situacion`, que ya nadie lee. No hace daño; queda anotado.
- El historial anota varias veces por día la misma línea RECONVOCATORIA para una oportunidad. Es
  ruido anterior a este cambio; no altera ningún estado.
- 87 respuestas grabadas del OECE en `tests/cartera/fixtures/ocds/` fueron regeneradas; falta
  decidir si quedan así. PRO-0080 quedó con monto 0 donde antes estaba vacío.

---

## Lo que sigue

En orden. Lo marcado **decide Willy** cambia datos o la forma en que trabaja Mónica, y no se
construye sin su visto bueno.

### Objetivo 1 · Detectar

1. **Estados de vigencia — decidido por Willy el 5/12: corte a 90 días.** «Cerrada» si hay señal
   publicada de cierre; «Por confirmar» si no hay señal y pasaron más de 90 días desde la
   convocatoria; «Vigente probable» si no. Nada se oculta; cambia el orden. Se eligió 90 y no 60
   porque en la cartera una de cada cuatro presenta después de los 69 días: menos abiertas mal
   marcadas, a cambio de más cerradas sin marcar. Hecho el 6/12, dentro del paso 2.
2. **Hecho el 6/12 (aprobado por Willy): clasificación única, guardada.** Módulo del 5/12 (`core/postulaciones/engine/clasificacion.ts`,
   con pruebas; `criterio.ts` retirado). **Tramo:** los cortes de `umbral.ts`, aplicados al lugar
   de la obra; si quien convoca es una entidad nacional y el registro la ubica en Lima, que es su
   sede, el departamento se toma del objeto, y si el objeto no nombra uno solo se dice «Sin
   ubicación». Por encima de S/ 900 000 el lugar no cambia nada: es principal sin importar dónde.
   **Rol y sector:** las reglas de antes. **Vigencia:** la señal de cierre o la presentación
   conocida mandan; si no hay ninguna, a los 90 días pasa a «Por confirmar».
   Guardado el 6/12 (migración 046, con respaldo previo): columnas rol, sector, vigencia y la
   señal de cierre con su fecha. Se calcula al detectar; `reclasificacion.ts` revisa las señales
   cada día y recalcula la vigencia. Cambiaron de tramo 4 filas: CP CON-SM-11-2026-PNSR-1,
   CP-ABR-21-2026-RE-1 y CP-ABR-15-2026-PNSR-1 pasan a «Sin ubicación», y CP-ABR-13-2026-PNSR-1 a
   complementario (obra en Ucayali). El «14» que se citaba antes era la diferencia con el
   criterio viejo, que deducía Lima del nombre de la entidad. Una reconvocatoria borra la señal
   de la llamada anterior. Cifras en evidencia §11.
3. **Hecho el 6/12: fechas automáticas en lo detectado.** Convocatoria, fin de consultas,
   absolución e integración, leídas del mismo registro OCDS que ya se consulta para la señal de
   cierre (sin consultas extra) y guardadas en columnas propias de la oportunidad (migración 047),
   como dato de los datos abiertos: en procesos reintegrados el registro se queda con la primera
   fecha y la ficha, cuando se lea, manda. La presentación no: sólo la trae la ficha, y las bases
   remiten a la ficha. El radar principal se relee cada 3 días, el resto cada 7. Al 6/12, de las
   829 filas abiertas de los tramos seguidos: fin de consultas en 815, absolución en 341,
   integración en 395 (evidencia §12).
4. **Hecho el 6/12 (decidido por Willy): la extensión también para lo detectado.** Pantalla
   «Fichas por leer» (desde el 7/12, «Procesos sin actualizar», en `/convocatorias/sin-actualizar`
   y con su cuenta en el Centro, debajo de lo próximo a vencer): radar principal sin decidir y sin señal de
   cierre, consultoría primero y, dentro, la urgencia —desde el 7/12 tres, por decisión de Willy:
   URGENTE hasta 3 días, PRÓXIMO desde el cuarto día y SIN FECHA; el prompt separa además
   PLANIFICAR, más de 7 días, que en pantalla queda dentro de PRÓXIMO—. «Revisar en el SEACE» abre el buscador con
   la nomenclatura; la persona busca y abre la ficha y la extensión la manda. La captura ya acepta
   oportunidades: guarda la lectura (tabla nueva, migración 048), la presentación con hora, el fin
   de consultas y la integración, y desde ahí los datos abiertos dejan de escribir esas fechas. Una
   ficha leída vuelve a la cola cada día si es urgente, cada 3 si es próxima, cada 7 si no: las
   entidades prorrogan. Si dos entidades comparten la nomenclatura desempata la entidad de la fila
   del buscador; si no alcanza, no se elige y se avisa. Primer día: 294 fichas sin leer (76 de
   consultoría, 218 de obra); se lee de arriba hacia abajo y lo que no se alcance sigue mañana.
   **Falta:** que Mónica actualice la extensión a la versión 1.8.0 (recargarla en Chrome), y verla
   funcionar contra una ficha real: la pantalla no se probó en el navegador.
5. **Hecho el 6/12 (decidido por Willy): el radar, primero por monto.** GBO vio una convocatoria de
   S/ 75 mil encabezando la bandeja: la bandeja no usaba la clasificación y, como nada detectado
   tiene presentación conocida, ordenaba por fecha de publicación. Willy decidió: **primero
   siempre el monto, de mayor a menor**. Una sola definición del radar (`radar.ts`) para la
   bandeja, la cola de fichas, la cartera y el inicio. La bandeja abre en «Radar principal»
   (307 filas: 294 del SEACE y 13 de Obras por Impuestos) y lo demás queda a un clic y contado:
   complementario 173, sin monto o sin lugar 333, menores a S/ 200 mil 695, cerradas 737; cada
   fila sin decidir cae en una sola vista y las cuentas suman todo. Filtros por tipo (consultoría
   u obra) y por sector en lugar del filtro «Línea», que estaba roto (buscaba «Carreteras» y la
   base guarda «CARRETERAS»). De 50 en 50: pasó de 12,8 MB a 0,3 MB (evidencia §13). La cola de
   fichas, a igual urgencia, también va por monto. La cartera y el inicio dejaron de contar las
   cerradas como «por revisar». Corregido además el rol: los contratos de diseño y construcción
   («elaboración del expediente técnico y ejecución de obra») figuraban como consultoría y, al
   ordenar por monto, encabezaban la consultoría con hasta S/ 168 millones; son obra (31 filas,
   recalculadas con respaldo previo). El prompt pide ordenar por sector con la consultoría
   antes que la obra; el sector y el tipo quedan como filtros. Después, aprobadas por Willy, dos
   correcciones del clasificador (evidencia §14): «sanitari» ya no es salud (205 filas pasan a
   saneamiento: «disposición sanitaria de excretas») y quince entidades nacionales con sede en Lima
   dejan de contarse como limeñas (11 filas cambian de tramo). El radar del SEACE queda en 288:
   59 de consultoría y 229 de obra. **Pendiente:** verla en el navegador con sesión. La etiqueta de línea
   al postular ya no sale de `linea_sugerida`: desde el 7/12 la cartera se reparte por tipo de
   trabajo, sector y canal, y la línea queda sólo como rastro del Excel.
6. **Hecho el 5/12 (decidido por Willy): procesos enlazados a convocatorias anuladas.** No era sólo
   GRL/UELS. Cuando una entidad anula y vuelve a convocar con la misma nomenclatura, el
   resolvedor se quedaba con la primera que devolvía la API: GRL/UELS (PRO-0042) y GRU-GR-C
   (PRO-0015) quedaron atados a las de marzo y abril, con su monto y estado NULO. Y los datos
   abiertos pisaban montos del Excel, contra la regla: cuatro el 2/12. Corregido el resolvedor
   (elige la más reciente), protegido el monto como las fechas (rellena si falta, avisa si
   difiere), reenlazados los dos procesos y devueltos tres montos del Excel
   (`scripts/corregir-vinculos-20261205.ts`, con respaldo previo). PASLC (PRO-0061) queda con
   aviso: el Excel dice 8 930 060.19 y los datos abiertos 9 187 023.36; decide Mónica. Pendiente:
   un proceso ya enlazado no se vuelve a resolver si la entidad anula después.
7. **Decide GBO — obras abreviadas.** Si la respuesta a la pregunta sobre obras es sí, abrir el
   criterio de abreviados a las palabras de obra, sólo en los sectores del prompt y con el umbral:
   unas 250 filas al mes en el radar principal. Si es no, se deja como está y se anota. (Hecho el
   5/12: `LP-ABR-14-2026-GRLL-GRCO-1` no entró por esta regla, y además queda fuera del alcance:
   S/ 555 mil, sector justicia. Evidencia §9.)
8. **Conectar el lector de bases** a los abreviados sin monto, acotado a las páginas 8 a 25. Sirve
   para limpiar, no para encontrar: en la muestra ninguno pasó los S/ 900 000.
9. **Fuentes fuera del SEACE pendientes**: UNGM (ver la tabla de fuentes), CAF, KfW; y leer monto
   y plazo de las OxI desde sus bases.

### Objetivo 2 · Base única

10. **Hecho el 6/12 (decidido por Willy): una sola cartera.** Las cuatro respuestas de Willy: entra
    el radar principal; las detecciones se vuelven procesos y `oportunidades` queda como registro
    del barrido; la decisión es GO / REVISAR / NO GO y toda fila nace «Por evaluar»; lo que se
    cierra sin GBO pasa solo al histórico. La clave sigue siendo la del proceso (PRO-nnnn), no una
    nueva. GO / REVISAR / NO GO se retiraron ese mismo día (ver «Un solo estado y menos
    acciones»). Ver «Lo que ya funciona» y evidencia §17. **Pendiente:** que Mónica recargue la
    extensión 1.9.0, y verla con sesión contra la base real.
11. Cartera histórica como archivo que no se actualiza (sección 12 del prompt), para que la lista
    diaria no crezca sin techo. Dimensión esperada: entre 650 y 900 procesos abiertos a la vez,
    con una vida mediana de 46 días; el acumulado de tres meses es archivo, no carga diaria.

### Objetivo 3 · Cambios

12. Medir cuántos procesos cambian de verdad por día: una semana de corridas diarias seguidas.
    Sin ese número no se puede decir cuántos minutos al día cuesta operar la plataforma.
13. Llevar el aviso de cambios de la cartera a lo detectado, usando la cola del punto 4.
14. Elevaciones y pronunciamientos del OECE: comprobar si gob.pe se puede consultar desde la Mac.

### Preguntas abiertas a GBO

- **Puesta en línea (decide Willy).** Hoy la plataforma vive sólo en la Mac. Propuesta: un
  servidor pequeño en la nube con la plataforma, la base, la corrida diaria a las 07:00 y el
  respaldo diario; un subdominio de GBO (p. ej. `licitaciones.gboingenieros.com`) con HTTPS; una
  cuenta por persona (Willy ADMIN, Mónica y Johvany USUARIO). Antes: probar desde el servidor que
  la API del OECE responde (la nota de que sólo se alcanza desde la Mac no está verificada), y
  endurecer el acceso (intentos de inicio de sesión, cookies, revisión de seguridad). Plan B si el
  OECE no responde: una máquina de GBO o la Mac con un túnel seguro. Para mostrarla fuera de GBO,
  una instancia aparte con la base de demostración. Falta decidir: dónde corre, de quién es la
  cuenta del servidor, quién administra `gboingenieros.com`, y si GBO acepta sus datos ahí. El
  dominio `licitaciones.gbo.pe` que trae la extensión parece un supuesto.
- Si la CLASE de la hoja de internacionales es fiable (a Mónica). PRO-0125 dice «ejecución de
  obra» en el objeto y «consultoría de obra» en la CLASE; queda consultoría, como lo anotó.
- Dónde se corrige el tipo de trabajo, el sector y el canal de un proceso (decide Willy): hoy sólo
  se eligen al registrarlo a mano, y lo que dedujo una regla no se puede cambiar desde la pantalla.
- Si el Callao cuenta como Lima (mueve 7 convocatorias).
- Si siguen obras para anticipar su supervisión: listar las 383 o cruzarlas por CUI. La respuesta
  ahora pesa más: hoy sólo se ven las obras por Licitación Pública, y las abreviadas son cinco
  veces más (unas 250 al mes por encima de S/ 900 000 en sus sectores).
- Cuáles de las 16 fuentes del prompt importan de verdad.
- Si se registran como proveedor en UNGM, que es la vía legítima a esos avisos.

### Higiene

- Decidir si el respaldo a GitHub se hace solo cada día (hoy es `npm run respaldo:github` a mano).
- Borrar la copia del historial anterior a la limpieza del 5/12
  (`../LICITATION-AUDITOR-git-antes-de-limpiar-20261205.tgz`): contiene lo que se quitó.

---

## Fuentes: de dónde sale cada cosa

| Fuente | Estado | Nota |
|---|---|---|
| Datos abiertos del OECE (SEACE) | Activa | Cubre el SEACE entero. Una consulta por mes y categoría, sin tope de páginas. |
| Ficha del SEACE | Sólo por la extensión | Única fuente de la fecha de presentación. Detrás de reCAPTCHA. |
| Obras por Impuestos (buscador de gob.pe) | Activa, en la búsqueda diaria | Cada entidad publica su selección en su página de gob.pe; tres búsquedas las alcanzan. El código abre la página y Groq sólo extrae. Sin monto ni plazo: viven en las bases. |
| BID | Activa por datos abiertos | Su portal de avisos estuvo caído; el almacén de datos sigue publicando. |
| Banco Mundial | Activa por su interfaz de datos | La página web lista avisos del mundo entero y no filtra por país. |
| UNGM | Bloqueada por diseño | Responde 403 a cualquier cliente automático. No se disfraza el cliente: la vía es que GBO se registre como proveedor (avisos por correo o interfaz estructurada). |
| ProInversión | Sin utilidad | `obrasporimpuestos.pe` tiene el certificado inválido y no se desactiva la verificación. Las OxI ya entran por gob.pe. |
| OSITRAN, PNSU, PNSR, UE118 | Sin utilidad | No tienen listado propio: contratan por el SEACE, que ya está cubierto. |
| CAF, KfW | Sin fuente | Pendiente. |
| Agregadores privados | Descartados | Ver «Por qué se descartan los agregadores». |

Agregar un portal es agregar una fila en la tabla `fuentes_web`; cada fila declara su estado y, si
no está activa, por qué. Lo que entra por un portal entra como hallazgo por confirmar, con su
enlace, y no pisa nada.

### Cómo se consigue cada dato

Cada dato tiene una lista de fuentes ordenada por costo. Se sube un peldaño sólo si el anterior no
contestó, se registra qué peldaño contestó, y nunca se presenta un dato de un peldaño alto como si
viniera de uno bajo. **Y se sube sólo si el dato cambia una decisión de hoy**: una convocatoria
fuera del umbral no necesita fecha nunca; una del radar principal a punto de vencer necesita todo.
Esa regla es la diferencia entre una cola de diez fichas diarias y una de cien.

| Dato | Peldaños, del más barato al más caro |
|---|---|
| Existencia del proceso | Datos abiertos del OECE → portales fuera del SEACE → alta manual |
| Monto | Datos abiertos → cartera o Excel → bases con texto (páginas 8 a 25) → bases escaneadas con reconocimiento de texto → ficha o persona. Si bases y ficha difieren, mandan las bases. |
| Convocatoria, fin de consultas | Datos abiertos (iguales a la ficha en 8 de 9) |
| Absolución, integración | Datos abiertos (6 de 9; fallan en procesos reintegrados) → ficha |
| Presentación | **Sólo la ficha**, por la extensión. Ni datos abiertos ni bases: las bases remiten a la ficha. |
| Cierre | Señal en datos abiertos (buena pro, contrato, desierto) → ficha |
| Cambio de fecha | Entrega nueva en datos abiertos (avisa que algo se movió) → ficha (dice en qué quedó) |

Piso legal útil para inferir: la presentación no puede ser antes de tres días hábiles desde la
integración en los abreviados, ni de siete en los ordinarios. Sirve como «no antes de», nunca
como la fecha.

---

## Por qué este sistema y no automatizar el prompt de ChatGPT

Hoy Johvany corre cada mañana un prompt en ChatGPT que produce el «Radar integral de oportunidades
GBO». La pregunta natural es por qué no automatizar eso mismo. Comparado contra el radar del
19/11/2026, la única salida real de ese proceso que tenemos:

**Encuentra lo mismo, y de forma comprobable.** De los 38 códigos del SEACE que trae ese radar, el
sistema detectó 30 por su cuenta y los otros 8 ya estaban en la cartera, que la búsqueda salta a
propósito para no duplicar (medido el 2026-12-05). Entre el 16/11 y el 1/12, Mónica agregó a mano
18 convocatorias a su Excel, y el sistema ya tenía 17, entre uno y doce días después de su
publicación. Cada una de estas cifras se repite con un comando; el resultado de un chatbot no se
puede auditar así.

**Lee todo, no lo que encuentra esa mañana.** El sistema recorre todas las convocatorias del
período, unas 2 200, y les aplica la misma regla. El chatbot busca en la web y lo dice: el radar
del 19/11 avisa que no pudo abrir las fichas del SEACE, que no pudo leer ninguno de los tres
libros de la cartera histórica de GBO que se le pasaron, y empieza disculpándose por una entrega
omitida.

**Da el mismo resultado todos los días.** La misma base y la misma regla dan la misma lista. El
chatbot da una respuesta distinta en cada sesión, y por eso el prompt tiene que pedirle que no
invente códigos, montos ni fechas.

**Cada dato dice de dónde viene.** El monto sale del registro oficial del OECE (26 de 28 iguales al
céntimo con el radar), la fecha de la ficha queda a nombre de quien la leyó, y un dato escrito por
una persona nunca lo pisa uno automático. El radar cita «fichas indexadas» sin decir de dónde, y
mezcla lo que encontró con lo que le contaron: dos de sus entradas fuera del SEACE salen del propio
archivo de GBO.

**Fuera del SEACE, también rinde más.** Ese radar trae 7 ítems fuera del SEACE y ninguno es una
convocatoria abierta a la que presentarse: dos pedidos de información de UNOPS que él mismo
rotula «no licitación», dos entradas del archivo de GBO, una precalificación de KfW que «no es
convocatoria nueva», y Obras por Impuestos vencidas o «no localizadas». El sistema tenía al 4/12
nueve convocatorias de Obras por Impuestos vigentes, de nueve entidades, cada una con su enlace
oficial. La diferencia no es el modelo: es abrir la página como la abre una persona, leerla
entera, ir donde las entidades publican de verdad, y dejar escrito por qué una fuente no dio nada.

**Recuerda.** Compara cada día contra la cartera y contra lo ya visto, guardado en la base. El
chatbot depende de poder leer, esa mañana, el Excel que le suban.

**Dónde el chatbot todavía hace algo que el sistema no**, para no exagerar:

- Trae fecha y hora de presentación. En los tres casos que pudimos comparar coincidieron con la
  ficha vigente a la hora del radar, pero no sabemos de dónde las saca y él mismo las marca «por
  confirmar». El sistema la tendrá por la extensión (pasos 3 y 4).
- Arma una evaluación GO / REVISAR / NO GO; aunque en el radar del 19/11 no acreditó ningún GO,
  «por falta de validación de bases y ficha oficial».

---

## Por qué se descartan los agregadores

Se llama agregador a un sitio privado que copia las convocatorias del SEACE. Se revisaron tres el
2026-12-05, contra las fichas oficiales y contra la cartera de GBO:

- **todolicitaciones.pe** es una copia de los mismos datos abiertos que el sistema ya lee: no
  agrega nada. Rotula como «Cierre» la fecha de convocatoria y corre algunas fechas un día. Ese
  rótulo es la forma en que un chatbot termina entregando una fecha de cierre falsa.
- **perupymes.com** muestra una fecha de «cierre de postulación» sin hora y sin decir de dónde
  sale.
- **perulicitaciones.com** sí publica fecha y hora de presentación, pero de las 28 convocatorias
  abiertas de la cartera de GBO tiene **una**. No muestra ninguna abierta en Ucayali, Piura, Puno,
  Cusco ni San Martín. La hora que publica es la apertura de la presentación, no el cierre.

O repiten lo que el sistema ya tiene, o no cubren lo que GBO sigue. Depender de ellos sería además
depender de un tercero que puede cambiar, cerrar o cobrar sin aviso, y cuyo dato no se puede
atribuir a una fuente oficial. Se usan, como mucho, para revisar el detector: perulicitaciones
dejó ver un faltante real.

---

## Por qué la fecha de presentación la lee una persona con la extensión

**La fecha está en un solo lugar.** Se buscó tres veces en los datos abiertos y no está: el campo
que parece serlo repite la fecha de convocatoria y no coincidió con la ficha en ninguno de 9 casos.
Tampoco está en las bases, que dicen textualmente que el cronograma es el de la ficha publicada en
el SEACE. La única fuente oficial es la ficha.

**La ficha está detrás de un reCAPTCHA, y eso no se esquiva.** El reCAPTCHA es el control con el
que el Estado decide que esa página la consulta una persona. Resolverlo con un programa, con un
navegador automático o con un servicio que lo resuelva por encargo es eludir ese control. Es una
decisión del proyecto y no está en discusión. Tampoco le conviene a GBO: una consultora que postula
al Estado no puede apoyar su herramienta diaria en saltarse un control del sistema en el que
postula, y una automatización así se rompe cada vez que el portal cambia.

**Lo que sí se automatiza, y cómo eso achica el trabajo de la persona:**

- El sistema trae solo la convocatoria y el fin de consultas, y también la absolución y la
  integración. Cuando estas dos no coinciden con la ficha, es porque el proceso se anuló o se
  volvió a integrar, y la diferencia misma es un aviso.
- Sabe solo cuándo una convocatoria cerró: con señal publicada de cierre no hace falta abrir la
  ficha.
- Sabe cuándo algo cambió: el OECE publica una entrega nueva cada vez que un proceso se mueve, y
  eso dice qué ficha volver a mirar.
- Con eso arma la cola del día: sólo las fichas que cambian una decisión de hoy. La persona abre
  cada una y, con un clic en la extensión, el cronograma completo queda guardado a su nombre. La
  extensión nunca pulsa «Buscar» ni toca el código de verificación.

El resultado es una tarea de pocos minutos sobre una lista corta, en lugar de una búsqueda completa
cada mañana, y cada fecha de presentación queda con fuente oficial y responsable.

---

## Hechos establecidos que no hay que volver a discutir

- La fecha de presentación no está en los datos abiertos ni en las bases. Sólo en la ficha.
- El reCAPTCHA del SEACE no se resuelve, no se automatiza y no se evade.
- Si un portal responde 403 a un cliente automático, no se disfraza el cliente. No se desactiva
  la verificación TLS.
- `numberOfTenderers` en los datos abiertos son participantes registrados, no ofertas: aparece
  antes del cierre y no sirve como señal de cierre.
- En los datos abiertos: `locality` es el distrito, `region` la provincia y `department` el
  departamento, y sólo en la parte que convoca (`/record`, no `/search`).
- La nomenclatura no es única en el país; la identidad es entidad más raíz.
- El umbral es el del prompt de GBO. Hubo una versión con un piso nacional de S/ 1 000 000 que era
  invención; quedó corregida el 2026-12-04.

---

## Documentación

Lo que vale, y nada más:

| Documento | Qué es |
|---|---|
| `docs/estado.md` | Este. Estado, plan y razones. Tiene una página para compartir que se genera desde acá (ver abajo). |
| `docs/criterio/prompt_gbo.md` | La especificación: el prompt de GBO, sin cambios. No se edita; se discute con GBO. |
| `docs/criterio/evidencia.md` | Registro de mediciones, con fecha y forma de repetirlas. Crece; no se reescribe. |
| `docs/criterio/radar_2026-11-19_codigos.txt` | Los códigos del radar del 19/11, para `scripts/radar-cobertura.ts`. |
| `docs/respaldos.md` | Cómo se respalda y se restaura la base. |
| `CLAUDE.md` | Instrucciones para trabajar en el código con Claude. Remite acá para el estado. |
| `docs/decisiones.md`, `docs/specs/`, `docs/control-calidad.md`, `docs/repositorio.md`, `docs/probar_verificacion.md`, `docs/plan_analisis_y_reporte.md`, `docs/interfaz_repositorio.md`, `docs/infobras_plomeria.md`, `docs/colegiaturas_propuestas.md`, `docs/evaluacion_informacion_inexacta.md` | Documentación de los módulos de etapas anteriores (control de calidad, certificados, postulaciones). Referencia de esos módulos, no estado del proyecto. |
| Excel y JSON en `docs/`, `docs/qc/`, `docs/vista_correo_preview.html` | Datos de entrada y salidas que usan scripts y pruebas. |

**La página para compartir** es una vista de este documento, privada hasta que su dueño la
comparta: `https://claude.ai/artifact/8vDgf8eVGAKr9LmRyqgXM2` (artefacto
`401e3502-689a-4a72-a0d9-fa11369a23d9`). No se edita a mano: se cambia este documento, se corre
`npm run estado:pagina`, que escribe `.publicar/estado/index.html`, y se republica ese archivo
sobre el mismo artefacto.

Retirados el 2026-12-05 por estar superados por este documento: `HANDOFF.md`, `docs/plan.md`,
`docs/HILO.md`, los traspasos (`docs/handoff_*`), la revisión del 5/11, la auditoría del 24/11, el
reporte del 30/11, la guía de la reunión del 26/11, los guiones de demostración, la verificación
de la fuente de la etapa 0, el diagnóstico de la detección del 3/12, los enunciados de los
problemas de detección, portales y vigencia, el comparativo fuera del SEACE y la escalera de
fuentes. Siguen en el historial de git y en GitHub; lo vigente de cada uno está integrado arriba.

---

## Registro de cambios de este documento

- **2026-12-07 (filtros del personal).** Personal suma dos filtros en la columna izquierda, encima
  de Cargo: experiencia («2, 3 o 5 años o más», con la cifra que muestra la tabla; quien no tiene
  fechas no cumple ninguno) y estado («Listos para presentar»: sin riesgo de descalificación y con
  el título cargado). Cada opción dice cuántos quedarían. Medido el 7/12 en la base real, sobre 29
  profesionales: 23 con 2 años o más, 16 con 3, 3 con 5. Profesión quedó fuera: 7 de 29 dicen sólo
  «Ingeniero» o «Ingeniera» y el filtro los escondería. Disponibilidad también: los 29 figuran
  disponibles.

- **2026-12-07 (personal sólo en tabla).** Personal se muestra sólo como tabla: salen las tarjetas,
  el selector «Ver como» y los botones de orden (Willy). Sigue abriendo con el riesgo de
  descalificación primero, y las flechas de las columnas ordenan por nombre, cargo o años.

- **2026-12-07 (repositorio en tres secciones).** El repositorio deja de ser una sola página larga
  y parecida a la cartera (Willy). Al pasar el cursor sobre «Repositorio» se despliegan Personal,
  Propuestas presentadas y Empresas con su cifra; un clic en «Repositorio» abre una portada con
  las tres como tarjetas y un buscador que busca en todo. Cada sección es su pantalla
  (`/repositorio/personal`, `/propuestas`, `/empresas`) con su buscador y pestañas a las otras.
  Personal: tipo de obra y cargo en una columna a la izquierda, las cifras de riesgo y de obras
  sin contrastar arriba (filtran al pulsarlas), el personal en tarjetas y la tabla a un clic.
  Propuestas presentadas: cada oferta como documento, con el código en la portada y atajos al
  Anexo 1, la promesa y la experiencia. Empresas: tarjetas con la facturación y los cinco papeles
  que siempre se piden, con el hueco del que falta. Las direcciones viejas con filtros llevan a
  Personal. Sin cambios en los datos.

- **2026-12-07 (nombres de los reparos).** Los tres niveles de reparo de un certificado se llaman
  «Riesgo de descalificación», «Acredita menos años» y «Por confirmar» (Willy). Antes: «Puede costar
  la propuesta», «Resta años acreditables» y «Falta el dato». Cambia sólo el texto en el
  repositorio, la hoja de verificación y el análisis de un certificado.

- **2026-12-07 (segunda reversión de una prueba).** Willy pidió revertir lo que probó entre 10:43
  y 10:47: la lectura de la ficha de PRO-0025 y de PRO-0104, y «Preparar propuesta» en PRO-0104,
  que le cargó 42 tareas sin marcar. Se restauró desde el respaldo de las 10:04, con filas
  `reversion` en el historial: PRO-0104 vuelve a por evaluar, sin esas tareas, y PRO-0025 a las
  fechas del Excel. Sólo cambiaron esos dos procesos. La ficha de PRO-0025 decía otra cosa: bases
  integradas el 2/12, presentación el 18/12 a las 23:59 y buena pro el 21/12 a las 08:30. La de
  PRO-0104 no cambiaba ninguna fecha.

- **2026-12-07 (franjas, no puntos).** Los puntos de urgencia y los tramos redondeados de las
  propuestas se leían como cuentas sueltas (Willy). Pasan a franjas sólidas: lo que vence, con la
  parte que vence en 3 días o menos en rojo, y la suma de las propuestas, con la parte de cada una
  y la mayor en el tono fuerte.

- **2026-12-07 (vence arriba del gráfico).** La cifra de lo que vence y la línea de procesos sin
  actualizar pasan de la tarjeta de la derecha a una franja encima del gráfico, que sigue al mismo
  filtro; a la derecha quedan en preparación y detectadas. El gráfico es más bajo para que el
  panel quede del alto de esas dos cifras: a 1440 × 900 la fila mide 357 px y la tabla de
  procesos empieza a 544 px, antes a 592.

- **2026-12-07 (la cola se vacía sola).** En procesos sin actualizar, «Revisar en el SEACE»
  reemplaza a «Ver proceso» en cada fila; el título sigue llevando al proceso. Al pulsarlo, la fila
  queda esperando la ficha, y cuando la extensión la manda se pone en verde («Ficha recibida: sale
  de la cola») y se pliega; las cuentas bajan solas. Usa el mismo aviso de lecturas, sin tabla
  nueva.

- **2026-12-07 (resumen con gráficos).** Cada cifra de la tarjeta de resumen del Centro va en su
  propio recuadro, separado por aire y no por una línea fina, con un gráfico mínimo: un punto por
  presentación próxima (rojo lleno si vence en 3 días o menos), una barra de cuántos procesos
  del SEACE tienen la ficha al día, la parte de cada propuesta en la suma, y lo detectado cada uno
  de los últimos 7 días. La tarjeta no creció: medía 405 px de alto a 1440 × 900 y mide 398.

- **2026-12-07 (detectadas por monto).** `/convocatorias/detectadas` abre ordenada por monto, de
  mayor a menor y en una sola lista, con el día de detección en cada fila; «Ordenar por fecha»
  vuelve a agruparla por día. Lo grande de ayer quedaba debajo de lo chico de hoy.

- **2026-12-07 (tipo, sector y canal).** La cartera se reparte como el Excel de Mónica y el
  prompt de GBO: tres ejes. Tipo de trabajo (la CLASE del Excel: consultoría de obra, ejecución de
  obra, servicio) son las pestañas; sector (los cinco del prompt, con «Energía y otras
  infraestructuras», donde van también suelos y geotecnia) y canal (nacional, Obras por Impuestos,
  internacional) van en «Más filtros», con su cifra y la opción «Sin sector». Sale el filtro
  Línea: era la hoja del Excel tal cual más lo que escribía el radar en mayúsculas, con 14
  opciones repetidas. OXI deja de ser tipo de trabajo e Internacionales deja de ser sector
  (migración 051); sus procesos ganan su tipo y su sector real. `core/cartera/tipologia.ts` llena
  lo vacío desde la hoja, la clase del Excel, el radar o el objeto, con rastro en el historial, al
  importar, al enlazar y en la pasada de 15 minutos. El alta manual pide los tres en lugar de la
  línea. Se clasificaron 25 procesos del Excel del 4/12 que no tenían tipo ni sector y 18 de
  energía (evidencia §22). Cambió también la lista de sectores del repositorio y del plantel; ningún
  profesional usaba los sectores que salieron. Dos revisiones independientes llevaron a
  corregir: lo que dice el Excel (hoja y CLASE, también SERVICIO) corrige lo que dedujo una regla,
  también en un proceso que el radar trajo antes; el alta manual deja su elección en el historial
  y ninguna regla la pisa («Por confirmar» sí se deja completar; «Ninguno de estos» no); el Excel
  sí la corrige, y avisa; el canal de un banco multilateral es internacional y el de una fuente
  desconocida queda por confirmar; los estudios de suelos del radar son servicio; el plantel con
  sector energía ya no pliega todos los certificados; los enlaces guardados con OXI, Internacional,
  Suelos o Línea llevan al filtro de ahora; la fila dice «Sin tipo de trabajo». La 051 la aplicó el
  servidor de desarrollo al recargar el código, antes del respaldo y del ensayo; cambió 30 valores
  sin historial (evidencia §22). Queda pendiente dónde corregir el tipo, el sector y el canal
  desde la plataforma: hoy no hay pantalla.

- **2026-12-07 (centro arriba).** Las tres tarjetas de cifras pasan a una sola tarjeta de resumen
  arriba a la derecha, con el ancho de las notificaciones, y el gráfico de presentaciones sube
  arriba a la izquierda. A 1440 × 900 la tabla de procesos y las notificaciones empiezan a la vista
  al entrar, a 592 px; antes quedaban debajo del pliegue.

- **2026-12-07 (reversión de una prueba).** Willy pidió revertir lo que probó entre 08:40 y 08:45
  sobre PRO-0044: una lectura real de la ficha, 8 tareas marcadas y el aviso cerrado. Se restauró
  desde el respaldo del 6/12, con filas `reversion` en el historial, y PRO-0044 volvió a las fechas
  del Excel. La ficha decía presentación el 7/12 a las 23:59. Al revertir apareció un defecto en las
  «fechas movidas»: la fecha de antes era la anterior a cualquier fila del período, también la de la
  migración del Excel, que no se anuncia. Ahora es la anterior al primer cambio que sí se anuncia.
  Medido el 7/12 en la base real: de 3 procesos con fechas movidas quedan 2. PRO-0044 ya no aparece,
  y PRO-0049 dice 07/12 → 18/12 en vez de 04/11 → 18/12.

- **2026-12-07 (aviso de la ficha recibida).** La plataforma abierta avisa cuando llega una ficha
  que la persona acaba de leer con la extensión: un aviso abajo a la derecha con el proceso y cada
  fecha de antes a después, la página se pone al día sola y lo que cambió destella. La ficha del
  proceso queda «esperando» al pulsar «Actualizar fechas en el SEACE» y dice qué recibió. Sale de
  `capturas_ficha` y del historial, sin tabla nueva. Pregunta cada 5 s sólo con la pestaña a la
  vista. El modal de notificaciones calla la tanda que traen sólo las fechas de esa lectura. Las
  fichas leídas de convocatorias que todavía no están en la cartera no se avisan.

- **2026-12-07 (cronograma y lista de tareas).** El cronograma de la ficha deja dos acciones:
  «Actualizar fechas en el SEACE» y «Editar fechas». Sale «Confirmar las fechas»: leer la ficha o
  editarlas a mano ya apaga «Cronograma cambiado». En la lista de tareas la casilla no mostraba la
  marca al hacer clic: la página no volvía a dibujar la lista porque su huella no incluía si la
  tarea estaba hecha. Ahora se marca, se tacha y se desmarca al instante, y el conteo baja. 654
  pruebas.

- **2026-12-07 (tres urgencias).** En procesos sin actualizar la etiqueta queda en Urgente (3 días
  o menos), Próximo (4 o más) y Sin fecha. Salen «Sin leer» y «Planificar»: la etiqueta mezclaba
  cuándo presenta con si alguien leyó la ficha, y «Sin leer» hacía creer que las demás se habían
  leído (las tres «Planificar» de la captura de Willy tenían la fecha del Excel y la ficha nunca
  leída). Si se leyó lo dice siempre la columna de la derecha. Es una desviación consciente del
  prompt, que separa PLANIFICAR. El orden pasa a ser urgente, próximo por cercanía y al final lo
  sin fecha; antes lo nunca leído sin fecha iba antes de lo que presenta en más de 7 días.

- **2026-12-07 (filtros de fecha).** Las dos listas que abre el Centro se filtran por fecha.
  Detectadas, por el día de detección: Hoy, Ayer, 7 días (por omisión, igual que la cifra), 30
  días o dos fechas. Procesos sin actualizar, por la presentación: Todas, Esta semana, 2 semanas,
  30 días, Sin fecha o dos fechas; con un período puesto se dice cuántas sin fecha quedaron fuera.

- **2026-12-07 (detectadas y ver proceso).** La cifra de detectadas del Centro pasa a los últimos 7
  días (hoy y ayer debajo), y «Ver lista» abre una pantalla nueva, `/convocatorias/detectadas`,
  agrupada por día. En esa pantalla y en la de procesos sin actualizar el botón de cada fila es
  «Ver proceso», que abre la ficha del proceso en la plataforma; ahí el botón del SEACE se llama
  «Actualizar fechas en el SEACE». 648 pruebas.

- **2026-12-07 (sin actualizar, revertido).** Se probó contar como «sin actualizar» sólo las
  fichas leídas a las que les toca volver (306 pasaba a 1) y Willy lo revirtió: hay que saber
  cuántas convocatorias nunca se revisaron. La cifra vuelve a contar las nunca leídas.

- **2026-12-07 (navegación).** Willy pidió simplificar Convocatorias. Salen las pestañas Cartera /
  Registro del barrido / Fichas por leer. El registro del barrido se entra desde Configuración.
  «Fichas por leer» pasa a llamarse «Procesos sin actualizar» (`/convocatorias/sin-actualizar`; la
  dirección vieja lleva ahí), y el Centro muestra su cuenta debajo de los próximos a vencer, con
  «Ver lista». En la cartera, Estado y Sector pasan a «Más filtros»; afuera queda una pastilla con
  ✕ por cada uno puesto fuera de lo de siempre, y la cifra de cada pestaña cuenta con todos los
  filtros, para que coincida con la lista. Buscar ya no borra lo puesto en «Más filtros».
  Configuración se abre para todos: sin ser administrador muestra sólo el registro del barrido,
  porque Mónica y Johvany van a tener cuentas de usuario y necesitan «Llevar a la cartera».

- **2026-12-06 (sin deslizador).** Willy pidió quitar el deslizador «Monto desde» de la tabla de
  procesos del Centro; queda el orden por fecha o por monto.

- **2026-12-06 (Obras por Impuestos diaria).** La búsqueda diaria lee Obras por Impuestos en las
  tres búsquedas de gob.pe con Groq, ya configurado, y se retira `oxi.ts`, que dependía de una clave
  de Claude que no había. Medido contra gob.pe y Groq de verdad sobre una copia (evidencia §21). 647
  pruebas.

- **2026-12-06 (sin «Falta el resultado»).** A pedido de Willy, la presentada cuya buena pro pasó
  sin resultado anotado se cierra sola al día siguiente, en la pasada de 15 minutos, y deja de
  pedir el resultado. Sale la categoría «Falta el resultado» de la cartera. El resultado se puede
  anotar igual desde la ficha, y si la buena pro se posterga después del cierre, la convocatoria
  vuelve sola a Presentada. No se cierra por fecha una elevada, retrotraída, suspendida o anulada.
  Sobre una copia de la base real: 8 presentadas se cierran; quedan 8 Presentadas, 6 de ellas sin
  fecha de buena pro (evidencia §20). Revisión independiente: 2 defectos corregidos. 644 pruebas.

- **2026-12-06 (filtro de estado).** El filtro de estado de la cartera queda en los cuatro estados,
  con el nombre y el color de la pastilla: salen «Abiertas», «Todas» e «Histórico», que no eran
  estados. Cada estado se prende o se apaga; por omisión, los tres abiertos. «Falta el resultado»
  va aparte (salió después, ver arriba). En el Centro, la tabla de procesos se ordena por fecha (por omisión) o por monto, con
  un deslizador de monto mínimo, y la cifra de próximos a vencer ya no repite el desglose por estado.

- **2026-12-06 (sin GO / REVISAR / NO GO).** Willy retiró la clasificación: era otra forma de
  decir «postular». Quedan cuatro estados (Por evaluar, En preparación, Presentada, Cerrada) y
  tres acciones en la ficha (Preparar propuesta, Descartar, Volver a evaluar); el filtro
  «Cerradas» pasa a «Histórico». Migración 050: las 2 convocatorias en REVISAR pasan a Por
  evaluar, con rastro en el historial. La ficha deja de pedir «decir GO o NO GO». Todos los textos
  de la plataforma pasan a voz impersonal con el sujeto dicho, a pedido de Willy. Revisado por
  cinco agentes en paralelo y una revisión adversarial por grupo. 636 pruebas (evidencia §19).

- **2026-12-06 (un solo estado).** Hecha la reducción que Willy aprobó: cinco estados desde dos
  columnas, NO GO cierra y GO o REVISAR reabren, la GO vencida pasa sola a Presentada salvo
  elevada, el resultado cierra, una sola acción inmediata («Falta el resultado»), dos faltantes y
  una lista de tareas en lugar de los 12 pasos. Retirados el responsable, cinco pantallas (con
  redirección), los módulos del Centro anterior y su configuración: 9 164 líneas quitadas y 2 020 agregadas. El
  correo diario apunta a la cartera nueva. Probado en pantalla contra una copia de la base; dos
  revisiones independientes y una tercera de cuatro miradas con un escéptico por hallazgo: 18
  defectos confirmados y corregidos antes de cerrar. La plataforma compilada a las 19:00 ya hizo
  la pasada sobre la base real: 3 GO pasaron a Presentadas. 637 pruebas (evidencia §18).
- **2026-12-06 (cartera única).** Una sola cartera, con las cuatro respuestas de Willy: el radar
  principal entra solo como «Por evaluar», GO / REVISAR / NO GO, y lo que se cierra sin GBO pasa
  solo al histórico. Migración 049: la nomenclatura es única con la entidad, y las 106 decisiones
  EVALUANDO que puso el importador del Excel por omisión vuelven a «Por evaluar». La bandeja pasa a
  «Registro del barrido» con «Llevar a la cartera»; la cola de fichas y el Centro salen de la
  cartera; extensión 1.9.0. Medido sobre una copia y probado en pantalla. 768 pruebas (evidencia
  §17).

- **2026-12-06 (boceto).** Centro de control rehecho según el boceto a mano de Willy: tres cifras,
  presentaciones por fecha con filtro de 7, 14 y 30 días que manda sobre la tabla de procesos, y
  notificaciones del SEACE (elevaciones, bases, buena pro, fechas movidas). Salen «qué hay que
  hacer», «Marcar visto» y la pregunta «¿se presentó?» en todas sus formas (acción inmediata,
  faltante, grupo del tablero, botones). El aviso emergente resume las notificaciones y se cierra
  como cualquier ventana. La bandeja de oportunidades filtra por día de detección. Retiradas 10
  acciones del servidor que ninguna pantalla usaba. Probado en pantalla contra una copia de la
  base. 744 pruebas (evidencia §16).
- **2026-12-06 (tablero).** Willy pidió replantear el diseño del Centro de control: tablero
  moderno, no tablón de mensajes. Mismo motor y mismas reglas; cambia cómo se ve: cinco cifras
  arriba que llevan a su detalle, gráfico de los próximos 15 días sobre la agenda (la semana
  siguiente plegada), «qué cambió» como línea de tiempo y lo pendiente en tarjetas. Probado en
  pantalla a 1440 y a 390 px contra una copia de la base. Una revisión independiente encontró 10
  defectos, corregidos; el de fondo: «En juego» sumaba 11 de las 15 propuestas sin decirlo (4 no
  tienen valor referencial) y ahora avisa que el total es un piso.
- **2026-12-06 (aviso).** Willy pidió mantener el aviso emergente, pero como resumen con un
  enlace a la lista y no como la lista misma. Vuelve así (`core/centro/aviso.ts`): cuenta las
  convocatorias que cambiaron por tipo, lleva a «Cambió desde que usted miró» y aparece sólo si
  hay un cambio de la cartera posterior a la última vez que la persona lo cerró. Lo nuevo del radar
  no lo dispara. Una revisión independiente encontró cinco defectos, corregidos (evidencia §15).
  755 pruebas.
- **2026-12-06 (centro de control).** Centro de control rehecho alrededor de tres preguntas, con
  el concepto aprobado por Willy. Retirados el aviso emergente de cambio de fechas (tres
  componentes, su motor y su prueba), ocho componentes del centro anterior, la «sala» oscura y,
  con ellos, el selector de responsable desde la tabla del centro (el responsable se asigna en la
  ficha). La tabla `alertas_vistas` queda sin uso. El aviso emergente volvió el mismo día, a
  pedido de Willy, como resumen: ver la entrada siguiente. En la cartera, una propuesta elevada al OECE ya
  no pregunta si se presentó. Dos revisiones independientes encontraron 29 defectos, corregidos
  antes de cerrar (evidencia §15). 749 pruebas.
- **2026-12-06 (correcciones).** Aprobadas por Willy y aplicadas con respaldo: «sanitari» fuera de
  salud y entidades nacionales con sede en Lima (evidencia §14). 732 pruebas.
- **2026-12-06 (paso 5).** Paso 5 hecho con la decisión de Willy: el radar, primero por
  monto, con vistas que suman todo lo detectado. Corregido el rol de los contratos de diseño y
  construcción. Medido dónde se va el tiempo de la plataforma (evidencia §13). Anotado el pedido
  de rehacer el Centro de control. 728 pruebas.
- **2026-12-06 (auditoría).** Revisados los pasos 1 a 4 contra código y base; cuatro defectos
  corregidos (ver Problemas conocidos). 723 pruebas.
- **2026-12-06 (noche).** Paso 4 hecho: cola de fichas por leer y captura de fichas para
  oportunidades detectadas; extensión 1.8.0.
- **2026-12-06 (tarde).** Paso 3 hecho: fechas de los datos abiertos en lo detectado. Anotado
  que la corrida diaria no está programada y la propuesta de puesta en línea.
- **2026-12-06.** Clasificación guardada y recalculada con la señal de cierre (paso 2 hecho,
  aprobado por Willy). El radar principal queda en 292 vigentes probables: 84 de consultoría.
- **2026-12-05 (cierre).** Clasificador único hecho, con pruebas (`clasificacion.ts`); retirados
  `criterio.ts` y `scripts/criterio-ver.ts`. Sin guardar: el paso 2 queda en la decisión de
  guardar y recalcular.
- **2026-12-05 (noche).** Willy decidió los pasos 1 (vigencia, corte a 90 días), 4 (extensión
  para el radar principal) y 6 (corregir). El paso 6 destapó dos defectos —enlace a
  convocatorias anuladas y montos del Excel pisados— y quedó hecho.
- **2026-12-05 (tarde).** Explicado por qué no entró `LP-ABR-14-2026-GRLL-GRCO-1`, y medido el
  hueco que destapa: las obras por Licitación Pública Abreviada no entran (evidencia §9). El
  paso 7 pasa a ser una decisión de GBO.
- **2026-12-05.** Reescrito como documento único y vivo. Integra el plan, la escalera de fuentes,
  el estado de los portales y el comparativo fuera del SEACE; retira los documentos superados.
