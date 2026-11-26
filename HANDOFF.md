# Traspaso — LICITATION-AUDITOR

> **Antes que nada, leer `docs/HILO.md`.** Fija qué sistema se está construyendo y en qué orden (26/11/2026). Si algo de este traspaso lo contradice, manda el hilo.


**Fecha:** 19 de noviembre de 2026 · **Cliente:** GBO Ingenieros · **Consultora:** Maximize (Willy)
**Para:** el sistema de IA que continúe el desarrollo.

La versión anterior de este documento, del 5 de noviembre, quedó en `docs/handoff_2026-11-05_historico.md`.
Describe una hoja de ruta que ya se recorrió; sirve como historia, no como plan.

---

## 0. Lo primero, porque cambia todo lo demás

**Nadie ha preparado todavía una convocatoria completa dentro de la plataforma.**

Todo lo construido se validó contra documentos: el Excel que llevaba Mónica, dos ofertas ya
presentadas, las bases integradas de un concurso. Ninguna de esas tres cosas dice dónde se pierde
el tiempo, porque son el resultado del trabajo y no el trabajo. De ahí sale el riesgo principal del
proyecto: el sistema tiene orden jerárquico lógico en partes donde nadie demostró que haga falta.

La prueba pendiente es que Mónica prepare una convocatoria real de punta a punta acá, con una regla
—no abre su Excel ni su carpeta de Word salvo para el archivo final— mientras se graba la pantalla.
La única métrica que importa de esa grabación: **cuántas veces sale de la plataforma y para qué**.
Eso ordena el trabajo que sigue. Antes de construir una pantalla nueva, preguntá si la grabación ya
demostró esa fricción.

Si la grabación todavía no ocurrió, pedila antes de construir cualquier cosa de la sección 7.

---

## 1. Qué es el sistema y para quién

Aplicación web interna que reemplaza el Excel con el que GBO Ingenieros seguía sus licitaciones
públicas en el Perú (SEACE). Cubre el ciclo completo: detectar convocatorias, decidir si se postula,
preparar el expediente por pasos, revisar su calidad y registrar el resultado.

**La usuaria real es Mónica**, que lleva las licitaciones en GBO y hace este trámite cientos de
veces. Lleva años haciéndolo bien a mano: no necesita que el sistema le explique su oficio, necesita
que le saque trabajo mecánico y que no la deje perder un plazo. Willy (Maximize) dirige el proyecto.

Dos verdades operativas que explican casi todas las decisiones del código:

1. **Perder un plazo cuesta la licitación entera.** Una fecha que se mueve y nadie ve es el peor
   defecto posible del sistema, peor que cualquier pantalla fea.
2. **El cronograma vigente solo está en la ficha del SEACE, detrás de un reCAPTCHA.** Los datos
   abiertos del OECE no publican la fecha de presentación vigente. Esto condiciona toda la
   arquitectura de detección.

---

## 2. Normas de trabajo, no negociables

1. **Español siempre**, en el código, los comentarios, las pruebas, la interfaz y las respuestas al
   usuario. Nombres de funciones, variables y tablas en español.
2. **Cero anglicismos en la interfaz.** Quienes la usan son ingenieros civiles y especialistas en
   licitaciones. Nunca *dashboard*, *pipeline*, *flag*, *warning*, *deadline*. Siempre: propuesta
   técnica, propuesta económica, buena pro, convocatoria, cronograma, semáforo, advertencia, plazo.
   Tampoco lenguaje coloquial o que quiera sonar simpático: directo y comprensible.
3. **Nombre vetado:** nunca mencionar «BPTrends» en ningún documento ni pantalla.
4. **Los comentarios explican por qué, no qué.** El código ya dice qué hace. Un comentario que
   parafrasea la línea siguiente sobra; uno que explica la decisión o el caso real que lo motivó
   vale. Mirá `core/centro/alertas.ts` o `core/centro/novedades.ts` como referencia del registro.
5. **Las pruebas describen comportamiento en español**, con nombres que son frases:
   `it('una corrección escrita a mano no le avisa a quien la escribió')`. Una prueba que falla tiene
   que explicar el daño sin que haya que leer el código.
6. **Prosa segura al escribirle al usuario.** Se justifica lo que se hizo por su propio valor, sin
   negar alternativas que no se usaron («no usamos X porque…» sobra y se lee inseguro).
7. **El sistema no resuelve, no automatiza ni evade el reCAPTCHA del SEACE.** Nada de navegadores
   sin cabeza contra el buscador, servicios de resolución de captchas ni raspado clandestino. La
   persona resuelve el captcha; la extensión lee lo que queda en pantalla.
8. **`historial` es de solo agregado**, protegida con disparadores contra `UPDATE` y `DELETE`. Todo
   cambio queda con autor (`sistema` o el identificador de la persona), valor anterior, valor nuevo
   y fecha. Esta tabla es la fuente de la trazabilidad y de varias vistas; no se toca.
9. **Propiedad de campos.** Los campos del SEACE y los calculados solo los escribe el sistema o el
   endpoint de captura; la interfaz y las rutas rechazan con `403 ErrorPropiedad` cualquier intento
   manual. Los campos del equipo (`linea`, `cliente`, `decision`, `responsable_id`,
   `experiencia_requerida`, `observaciones`, `enlace_bases`, `participante_registrado`) sí se editan.

---

## 3. Cómo se decide qué construir

El error de las últimas semanas fue discutir un cambio de nombre y un cambio de modelo de datos con
el mismo peso. Tres tipos, tres caminos:

| Tipo de cambio | Camino | Quién decide |
|---|---|---|
| Reversible y local: no toca datos ni hábitos (un texto, el orden de una columna, un filtro) | Se hace y se avisa | La IA, en el momento |
| Forma los datos: tabla nueva, estado nuevo, una relación | Entra al registro de decisiones antes de construirse, en tres renglones: qué se asume, qué tendría que ser cierto para que esté mal, qué cuesta migrarlo después | Willy el alcance |
| Cambia cómo trabaja Mónica: pantalla nueva, flujo nuevo, reemplaza una costumbre | No se construye hasta que el uso real muestre la fricción. Si hay que adelantarlo, la versión más chica posible en un día, y ella la usa esa semana | Mónica, usándolo |

Ante la duda, se trata como el segundo: una tabla mal pensada no se nota hasta que hay trescientas
convocatorias adentro.

El registro vivo de decisiones está fuera del repositorio, en un documento que lleva Willy
(«Decisiones de la plataforma GBO — registro y pendientes»). Las secciones 6 y 7 de acá son su
resumen al 19 de noviembre. Pedí el documento antes de tomar una decisión de las que forman datos.

---

## 4. Mapa del código

Next.js 16 (App Router, Server Actions) · React 19 · TypeScript estricto · Tailwind 4 ·
SQLite con `better-sqlite3` en modo WAL · Zod 4 · Vitest · Auth.js v5 con bcrypt · ExcelJS.
Node 22. Sin servicios externos: todo corre en un proceso.

```
app/(plataforma)/        páginas y server actions (19 rutas); acciones-centro.ts concentra las del centro
app/api/                 endpoints para la extensión (captura-ficha, acciones-seace) y exportaciones
core/                    la lógica, sin React (63 archivos). Es donde van las reglas y las pruebas
  cartera/               procesos, hitos, semáforos, OCDS, diferencias, recálculo, acciones del SEACE
  centro/                el centro de control: plan del día, novedades, alertas, dinero postulado
  postulaciones/         pasos, checklist, oportunidades, transiciones
  plantel/ repositorio/  equipo exigido por concurso; empresas y profesionales con sus certificados
  qc/                    control de calidad del expediente (incluye el proveedor de IA intercambiable)
  formato/               fechas, montos y textos para pantalla
components/              30 componentes; los de interacción usan FormAccion + BotonEnvio
db/migrations/           21 migraciones numeradas, aplicadas en orden y registradas en _migraciones
tests/                   30 archivos, 257 pruebas
extension/               extensión de Chrome (Manifest V3) que lee la ficha del SEACE
scripts/                 tareas de consola: respaldo, migrar, importar cartera, crear usuarios
docs/                    documentación; ver sección 9 sobre cuál vale
```

**Convenciones que conviene respetar porque el código entero las sigue:**

- La lógica vive en `core/` y se prueba sin React ni servidor, con `abrirBase(':memory:')`.
- Las páginas son componentes de servidor; la interactividad va en componentes marcados `'use client'`
  lo más chicos posible. `FormAccion` envuelve los formularios y devuelve lo escrito cuando la acción
  falla, porque fallar es normal (un monto mal escrito, una fecha imposible).
- Los colores salen de variables en `app/globals.css` (`--marino`, `--acento`, `--ambar`, `--suave`,
  `--borde`, `--fondo`). Nunca un color literal en un componente.
- Las migraciones son hacia adelante y no se editan una vez aplicadas. En desarrollo se aplican solas
  al abrir la base, sin reiniciar el servidor (`lib/db.ts`).

---

## 5. Cómo se corre

```bash
npm run dev          # desarrollo
npm run verificar    # tsc --noEmit + vitest run  ← correr esto antes de dar algo por hecho
npm run build        # producción (next build --webpack)
npm run db:migrar    # aplica migraciones pendientes
npm run respaldo     # copia comprimida a respaldos/
npm run usuarios:crear
```

- **La base vive en `data/licitation-auditor.db`**, y la ruta la fija `DATABASE_PATH` en `.env`.
  Hay una sola base y tiene que seguir siendo así (ver sección 8).
- **Respaldar antes de migrar sobre datos reales.** `npm run respaldo` tarda un segundo.
- **La extensión** se carga sin empaquetar desde `extension/` en Chrome. Cada persona tiene su propia
  clave, que se genera desde la plataforma; la extensión la manda en cada envío. Si responde «clave
  no válida», lo primero a revisar es contra qué base está corriendo el servidor.
- **API OCDS del OECE:** `https://contratacionesabiertas.oece.gob.pe/api/v1`, sin autenticación, pero
  el cortafuegos devuelve `403` a cualquier petición sin `User-Agent` de navegador. Siempre mandar uno.

---

## 6. Decisiones ya tomadas, y qué las volvería equivocadas

Ninguna se discutió como decisión: se tomaron resolviendo otra cosa. Van con la condición que las
volvería falsas, para poder reconocerlo cuando pase en vez de defenderlas.

| Decisión | Estaría mal si | Costo de cambiarla |
|---|---|---|
| Toda convocatoria recorre los mismos 12 pasos del catálogo | Los equipos saltean pasos y el estado del paso deja de describir la realidad | Medio: hay historial y plazos colgados de cada paso |
| El checklist del expediente es un estándar único (24 ítems en los pasos 3, 4 y 6), que se carga solo al abrirse el paso | Cada concurso pide anexos y letras distintas y hay que editar 24 renglones cada vez | Bajo: cada ítem guarda de qué ítem del catálogo salió |
| La cartera guarda todo lo que detecta el SEACE, decidido o no | Nadie mira las no decididas y solo hacen ruido. **Ya está pasando: 269 oportunidades detectadas sin decidir, contra 105 convocatorias seguidas** | Bajo |
| `historial` es la fuente única de lo que cambió; la interfaz lo traduce por lista blanca | La lista blanca tapa algo que importaba y nadie se entera de que se lo tapó | Bajo |
| El SEACE se lee desde el navegador de la persona, con la extensión | Nadie abre el SEACE y entonces no hay nada que detectar | **Alto: es otra pieza, en una máquina prendida siempre** |
| Una sola base SQLite en la Mac, sin servidor | Dos personas necesitan trabajar a la vez, o hace falta entrar desde el celular | **Alto: mudanza de datos y de despliegue** |
| El contenido de la propuesta vive en archivos adjuntos; la plataforma los sigue, no los escribe | Resulta que la mayor parte del armado es rellenar el mismo formulario con los mismos datos | **Alto: es la decisión más grande abierta** |

---

## 7. Decisiones abiertas, de más a menos irreversible

| Decisión | Opciones reales | Qué la decide |
|---|---|---|
| Dónde vive el contenido de la propuesta | Solo archivos, como hoy · datos en la base para lo que se repite (personal clave, experiencia, montos) y anexos generados · un editor completo adentro | La grabación: cuánto del armado es escribir texto nuevo y cuánto es rellenar lo mismo |
| Quién revisa el SEACE y cada cuánto | La extensión cuando una persona entra, como hoy · un proceso programado en una máquina siempre prendida · una lista tan corta que revisarla a mano no duela | Si el aviso tiene que llegar sin que nadie mire. El pedido de Mónica dice que sí |
| Una base en la Mac o un servicio con servidor | Como hoy · la misma base en un servidor chico, con acceso desde el celular | Si alguien necesita entrar desde otra parte, o dos personas a la vez |
| De dónde salen los anexos y requisitos de cada concurso | Leídos de las bases integradas al cargarlas · árbol estándar que Mónica ajusta a mano | La primera de esta tabla: si el contenido no vive en la base, leer las bases sirve de poco |
| Qué saca una convocatoria de la cartera sin decidirla | Vence sola por fecha · se archiva a mano · no entra si no pasa un filtro | Nada: ya sabemos que 225 sin decisión es ruido. Es la más barata |
| Si el expediente se reordena como árbol de tres bloques (admisión, calificación, facultativa) | Como está, la lista de Mónica · el árbol fiel a las bases · la lista con el folio al costado | La grabación. **En pausa a propósito:** es fiel a las bases y resuelve un problema que Mónica no nombró |

---

## 8. Lo que pidió Mónica, y qué decide cada pedido

Su lista del 19 de noviembre es la primera señal de uso real que tiene el proyecto. No menciona el
orden del expediente en ningún punto.

| Pedido | Qué está resolviendo | Estado |
|---|---|---|
| Alertas con sonido por cambios de fecha | Se entera tarde de una postergación y se le mueve la semana | **Construido** (ver sección 10), con el límite de abajo |
| Búsquedas más automatizadas, sin revisar todo a mano | Revisar 330 convocatorias es el trabajo | Abierto |
| Exportar los anexos en Word y PDF | Rellena a mano los mismos anexos en cada convocatoria | Abierto |
| Observaciones de la revisión editables en la plataforma | La revisión produce observaciones que hoy viven afuera | Abierto |
| Propuesta editable en la plataforma | Armar el expediente es escribir y rearmar documentos | Abierto |

**Los tres últimos son una sola decisión**, no tres: si el contenido de la propuesta vive en la base
o en archivos. Es la primera fila de la sección 7.

**El límite de la alerta construida, que hay que decirle al usuario cada vez que pregunte:** avisa
cuando *la plataforma* se entera de un cambio, no cuando el SEACE cambia. Hoy la plataforma se entera
cuando una persona abre la ficha con la extensión puesta. Cerrar esa brecha es la segunda fila de la
sección 7.

---

## 9. Trampas conocidas

Cosas que ya mordieron. Vale la pena leerlas antes de tocar las áreas respectivas.

1. **Dos bases de datos a la vez.** Hubo un `data/demo.db` junto a la base real. Un servidor que
   arrancó antes de corregir el `.env` siguió escribiendo en la vieja durante horas, y la extensión
   respondía «clave no válida» porque esa base no tenía usuarios. Síntomas: datos que aparecen y
   desaparecen, páginas vacías, claves rechazadas. **Que haya una sola base en `data/`.** La vieja
   quedó archivada en `data/_archivo/`, y los scripts `demo:*` apuntan ahí. `abrirBase` avisa por
   consola si encuentra más de un `.db` en la carpeta que abre; es solo un aviso, nunca impide
   arrancar.
2. **La pestaña vieja que pisa datos.** La ficha enviaba todos sus campos al guardar, así que una
   pestaña abierta desde hacía horas devolvía valores viejos encima de los nuevos. La ficha ahora
   manda también los valores con los que se dibujó y el servidor descarta los que no cambiaron
   (`core/cartera/ficha.ts`). Cualquier formulario largo nuevo necesita la misma defensa.
3. **Tablas anidadas en el SEACE.** La ficha tiene tablas dentro de tablas y el primer lector tomaba
   la de afuera, que no tiene filas. `extension/content.js` elige por encabezado y se queda con la
   más interna que tenga datos. Si el SEACE cambia su maquetación, es el primer lugar a mirar.
4. **OCDS no publica la fecha de presentación vigente.** `tenderPeriod` repite la de convocatoria y
   `enquiryPeriod` conserva la original para siempre. Las prórrogas solo están en la ficha. Nunca
   usar datos abiertos para decidir un plazo.
5. **Borrar archivos en la Mac del usuario** requiere permiso explícito por sesión. Si `rm` responde
   «Operation not permitted», hay que pedirlo; mientras tanto, mover a una carpeta aparte.
6. **Nunca correr `npm` desde otra plataforma sobre esta carpeta.** El proyecto vive en una Mac. Si
   `npm install` o `npm ci` se ejecuta desde un Linux montado sobre la misma carpeta —por ejemplo el
   puente que usa un asistente de IA para trabajar los archivos—, npm reconstruye el árbol para
   *esa* plataforma y se lleva puestos los binarios nativos de macOS: `@next/swc-darwin-x64`,
   `@tailwindcss/oxide-darwin-x64` y la compilación de `better-sqlite3`. El síntoma es que
   `npm run dev` cae a WASM y Turbopack se niega a arrancar, y la base deja de abrirse. La
   reparación es `rm -rf node_modules && npm ci` **desde la Mac**. Pasó el 19 de noviembre.
   Corolario: las pruebas corridas desde Linux fallan en los dos archivos que usan
   `@napi-rs/canvas`; eso se acepta y se reporta, no se arregla instalando nada.
7. **Un cambio de fecha hacia atrás** (una consulta que pasa del 16 al 7 de octubre) suele ser una
   corrección del dato importado del Excel, no una postergación del comité. Hoy se muestran igual.
   Distinguirlos es barato y está sin hacer.

---

## 10. Lo último que se construyó (19 de noviembre)

**Alerta de cambio de fechas.** Un aviso que se pone delante de todas las pantallas cuando una fecha
del cronograma se mueve, y que no se cierra solo, ni con Escape, ni tocando afuera: está dibujado en
el servidor y la única salida es el botón «Entendido», que escribe el acuse en la base.

- `db/migrations/021_alertas.sql` — `alertas_vistas (usuario_id, historial_id, cerrada_en)`. El acuse
  se guarda contra la línea del historial, así que si la misma fecha vuelve a moverse mañana es una
  alerta nueva. La migración siembra como cerradas las anteriores a 24 horas, para que el primer día
  no se abran decenas de avisos viejos de golpe.
- `core/centro/alertas.ts` — `alertasAbiertas` y `cerrarAlertas`. Deja fuera las correcciones escritas
  a mano, los cambios de hora que no mueven el día, las convocatorias cerradas y las fechas que se
  completan por primera vez.
- `components/AlertaCambios.tsx` y `components/SonidoAlerta.tsx` — el aviso y el sonido. El tono se
  genera con WebAudio, sin archivo; si el navegador lo bloquea por falta de interacción, espera el
  primer clic o tecla y suena ahí. Hay un «Silenciar» que se recuerda por máquina.
- La marca persiste después del acuse: «Cronograma cambiado» en la ficha, aviso en la cartera y un
  filtro propio en Convocatorias, al lado de «Elevados». Se apaga al confirmar las fechas contra el
  SEACE (`confirmarFichaSeace` limpia `cambio_cronograma_en`).

---

## 10 bis. Lo que se avanzó la tarde del 19

Dos cambios que entraron después de lo anterior, ambos en commits propios.

**Orden de «Próximas a vencer» por fecha de presentación** (`b0a5f0b`). La lista se ordenaba por la
fecha más cercana de cualquier hito, así que una convocatoria con bases integradas mañana y
presentación recién en dos semanas se mostraba arriba de otra que presenta pasado mañana. Ahora
ordena por la presentación, desempata poniendo primero las propuestas en preparación y después por
nomenclatura —que la deja estable entre recargas—, y la etiqueta de la tarjeta muestra la
presentación en vez del hito intermedio. Las ya presentadas se ordenan por su buena pro. Hay prueba
en `tests/centro/ficha.test.ts`, incluido el caso de la convocatoria sin fecha de presentación, que
va al final.

**Menos falsos positivos al detectar la buena pro desde la extensión** (`a0a5756`,
`extension/content.js`). Ignora las tablas contenedor con tablas anidadas adentro —el mismo
maquetado JSF que ya había roto la lectura del cronograma—, descarta filas de postores
descalificados o no admitidos, y deja de confundir la nomenclatura del propio concurso con el
nombre del ganador.

> **Dos riesgos abiertos en esa detección, sin resolver:**
> 1. La condición `enTramite` incluye `publicad` y `vigente`. Un estado que diga «Buena Pro
>    Publicada» la activa y el resultado pasa a *no publicada*. Además se sacó `buena pro` del
>    conjunto de estados que confirman adjudicación. El caso más literal posible queda mal leído, y
>    un falso negativo acá pasa callado, mientras que un falso positivo se ve y se corrige.
> 2. `esAdjudicado` exige que «adjudicado», «ganador» o «buena pro» esté en la fila misma. En muchas
>    tablas del SEACE esa palabra está en el encabezado y la fila solo trae número, postor y monto.
>    El código ya validó el encabezado unas líneas antes; no usa ese dato.
>
> Y de método: son 94 líneas de heurística en el único archivo que escribe sobre la base real, sin
> una sola prueba. Esa lógica debería vivir en `core/` y probarse contra fichas guardadas, como ya
> se hace con `ficha_parser`. Sin esa red, cada ajuste que tapa un falso positivo puede abrir un
> falso negativo sin que nadie se entere.

**Nota de entorno.** `tests/qc/lector_js.test.ts` y `tests/qc/pipeline.test.ts` importan
`@napi-rs/canvas`, que es un binario nativo por plataforma. En la Mac está el de macOS y pasan. Si
las pruebas se corren desde Linux sobre la misma carpeta, los dos archivos fallan al cargar con
«Cannot find native binding». No es una regresión: se instala el binario de Linux solo dentro de
`node_modules`, sin tocar `package.json` ni el lock.

---

## 10 ter. El checklist en dos niveles (20 de noviembre)

El checklist era una lista plana de treinta y tantas líneas por paso: imposible de leer de un vistazo
y, peor, imposible de adaptar a un concurso que pide algo distinto. Ahora son **dos niveles y se
edita en el lugar**.

**Modelo.** `actividades` ganó `padre_id` y `orden` (migración `022_checklist_jerarquia.sql`). No hay
una columna «es título»: **un ítem es título cuando algo cuelga de él**, y se calcula en la consulta
(`EXISTS (SELECT 1 FROM actividades h WHERE h.padre_id = a.id)`). Así no hay dos verdades que se
puedan contradecir. Un título no se tilda y no cuenta en el avance; lo que cuenta son sus tareas.
Son **dos niveles y punto**: `sangrarActividad` se niega a hacer un tercero, porque un árbol más
hondo nadie lo lee de un vistazo.

**Catálogo nuevo.** El viejo quedó desactivado; el nuevo son 9 títulos y 32 tareas, y los ítems
largos del Excel se partieron en varios.

La redacción se niveló en `023_checklist_redaccion.sql`. Antes convivían dos registros: las
secciones de documentos ya estaban en lenguaje del sector («Vigencia de poder del representante»),
las de acción estaban escritas como se habla («Buscar un socio que cubra lo que falta»). Leídas
juntas parecían dos documentos pegados. El criterio ahora es uno solo: **las tareas son infinitivo
más el término del sector** («Identificar al consorciado que cubra la experiencia faltante») y **los
títulos describen el trabajo con el vocabulario de las bases** sin exigir la nomenclatura legal
—*Conformación del postor*, *Personal clave*, *Documentación del postor*, *Documentación que otorga
puntaje (factores de evaluación)*, *Cierre y presentación*—. La migración renombra el catálogo y,
con él, las tareas ya cargadas en las convocatorias vivas, pero solo las que siguen con el nombre
estándar: lo que alguien escribió a mano no se toca.

**Esto hay que validarlo con Mónica**: ningún nombre salió de su Excel tal cual, son una propuesta.

**Edición.** El texto se escribe encima —`contentEditable`, Enter guarda, Escape deshace— y el
orden se arrastra desde el `⠿` que aparece al pasar por encima. La primera versión tenía botones
`↑ ↓ → ← ✎`; el usuario pidió lo otro y tenía razón: dos botones para subir una línea es una forma
pobre de ordenar una lista.

La regla del arrastre, que es lo único que se puede equivocar en silencio: **al soltar una tarea, su
título pasa a ser el del renglón que le quedó encima**. El mismo gesto mueve y agrupa, y no hace
falta un control aparte para sangrar. **Un título viaja con todas sus tareas y solo cae entre
grupos**: el corte se pega al límite de grupo más cercano, porque partir un grupo en dos con otro
grupo en medio no es algo que nadie quiera hacer sin darse cuenta. Eso vive en
`core/postulaciones/orden.ts` —`acomodar`, `bloqueDe`, `sitioValido`— aparte de la pantalla y con
sus pruebas, que es donde se puede verificar sin navegador.

El navegador manda la lista entera ya acomodada; `reordenarChecklist` (en `checklist.ts`) verifica
que sea legítima —los mismos ítems, ninguno de otro paso, ninguno colgado de un hijo— antes de
tocar nada, y reescribe `padre_id` y `orden` en una transacción. Así un arrastre que mueve un
título con cinco tareas es una operación y no seis. Las acciones de servidor son
`acomodarActividad`, `nuevaTareaChecklist` y `reordenarPasoChecklist`, las tres con guardia de
propiedad.

Accesibilidad: con el foco en el nombre, **Alt+↑/↓** mueve el renglón y **Alt+→/←** lo sangra o lo
saca; en el `⠿`, las flechas solas mueven. Es la única forma de ordenar sin mouse.

**Lo que falta.** Renombrar y mover **no dejan rastro en `historial`** —marcar hecho sí—. Si importa
saber quién cambió el texto de una tarea, hay que agregarlo.

## 10 quater. La convocatoria como tubería (20 de noviembre)

Los pasos del expediente eran una pila de acordeones y el que estaba abierto era el que alguien
había abierto, no el que se está trabajando —de ahí el «no encuentro la ventana de avance por pasos
y eso nos dice todo»—. Ahora la página de la convocatoria abre con un **riel de etapas**: un tramo
por paso, el terminado lleno, el que está abierto lleno hasta donde llegue su checklist, los que
faltan vacíos. La barra no decora: es cuánto del expediente está hecho.

Debajo del riel se dibuja **una sola etapa**, abierta de par en par. El riel elige cuál
(`?paso=N`, con la etapa en curso por omisión), así que el acordeón desapareció: pedir un clic para
ver lo único que la pantalla vino a mostrar no tenía sentido.

Dos cosas que conviene saber antes de tocarlo:

**Los pasos 3, 4 y 5 se abren a la vez** al decidir postular —coordinación, propuesta técnica y
económica corren en paralelo—. Por eso el riel pinta por **estado** y no por selección: en curso va
en azul, terminado en marino, y la etapa que se está mirando se marca con el fondo claro y el
subrayado. Pintar la seleccionada de azul haría ver las otras dos abiertas como si estuvieran
hechas.

**`PasosPostulacion` sirve a las dos vistas.** Con `soloPaso` filtra a una etapa, la abre sin
acordeón y le agrega la barra de avance; sin él sigue siendo la lista de siempre, que es lo que usan
`/postulaciones` y la ficha de cartera. Una sola fuente para el cuerpo de la etapa: si se duplica,
se desincroniza.

El cálculo vive en `core/postulaciones/tuberia.ts` —`etapas`, `llenadoDe`, `etapaActual`— con sus
pruebas. La etiqueta corta de cada paso (*Buena pro* por *Seguimiento hasta la buena pro*) es una
columna del catálogo, `pasos_catalogo.corto`, y no una abreviatura en el componente: así renombrar
un paso no obliga a tocar código.

## 10 quinquies. La cartera por tipo, y las acciones dentro de ella (20 de noviembre, tarde)

**Las pestañas eran estados, ahora son tipos.** Había nueve categorías inventadas por la plataforma
—«Evaluando o por revisar», «Vencidas sin decidir»— que describían en qué parte del flujo estaba
cada convocatoria. Eso ya lo dice la columna Estado. Lo que no se podía pedir era «todas las
supervisiones de colegios», que es como GBO reparte el trabajo. `026_familia_sector.sql` parte la
columna `linea` en dos: **familia** (CONSULTORIA, OXI, OBRA, SERVICIO) y **sector** (CARRETERA,
COLEGIOS, HOSPITALES, SANEAMIENTO, SUELOS, INTERNACIONAL). `linea` queda intacta: es lo que vino del
Excel y lo que dicen los informes viejos. Las 105 convocatorias quedaron clasificadas; lo que no
tiene familia son las 269 **oportunidades** detectadas, que es otra cosa.

**Lo que no se decidió no compite con lo que se trabaja.** La cartera traía mezcladas las
oportunidades detectadas, que ya tienen su propia pantalla, y además 91 de las 105 convocatorias
están en EVALUANDO. Sumadas, una convocatoria que nadie miró se veía tan urgente como un expediente
a dos días de entregarse. Ahora la cartera son solo convocatorias, el filtro de estado abre en «En
curso» —preparando y presentadas, catorce— y «Sin decidir» es su propio filtro, a un clic y nunca
el que se abre solo. En «Todas», lo decidido va primero.

Estado y sector pasaron a ser filtros a la vista, fuera del cajón de «Más filtros», con su conteo.
El sector solo ofrece los que esa pestaña tiene de verdad: un filtro que siempre devuelve cero es
peor que no estar.

**Acciones inmediatas vive en la cartera, no en una pantalla aparte.** Una convocatoria con el
cronograma movido, con la fecha pasada sin decisión o con la buena pro sin anotar aparece en la
primera pestaña con lo que pasó, lo que conviene mirar y sus botones. `accionInmediata` en
`core/cartera/vista.ts` decide eso a partir de hechos verificables, nunca de decisiones: **que una
fecha venciera no implica postular ni descartar**. Por eso «la fecha cambió», «decidir si va» y
«descartar» son tres caminos distintos y ninguno viene marcado como el esperado. La primera versión
tenía una fila de a una con un sí/no forzado; el usuario la rechazó con razón.

**La fila quedó solo para decidir.** Es la única acción que gana con una pantalla de a una:
cincuenta convocatorias que se resuelven con un sí o un no. Todo lo demás es trabajo sobre una
convocatoria concreta y se ve mejor junto al resto.

**El cajón lateral de la convocatoria se fue.** Un clic en la lista abre `/convocatorias/[id]`, y
los enlaces viejos `?id=` y `?ficha=` redirigen ahí.

**`FormAccion` acepta `confirmacion`.** Sin eso, guardar bien no se veía: la pantalla se rehacía
sola y quien apretó el botón no sabía si pasó algo.

## 10 sexies. Revisión del texto de la interfaz (20 de noviembre)

La plataforma estaba llena de indicaciones, frases explicativas y botones con nombre coloquial. La
regla que se aplicó, y que vale para lo que se escriba de ahora en adelante:

**Un botón nombra su acción con un verbo, y la misma acción se llama igual en todas partes.** Se
fueron «Entendido» (→ Cerrar el aviso), «Ya lo vi» (→ Marcar visto), «Las fechas coinciden» y
«Revisada, sin cambios» (ambos → Confirmar las fechas), «Sí, se postula» y «No va» (→ Postular y
Descartar, que ya era como se llamaban en la ficha), «Venció, descartar» (→ Descartar). Queda en
pie un par de respuestas, «Se presentó» / «No se presentó», porque ahí el botón nombra el hecho que
se registra y la pregunta está encima.

**Lo que el botón ya dice no se explica debajo.** Las tarjetas de acciones inmediatas dicen el
hecho —«El SEACE movió el cronograma»— y nada más: la instrucción estaba repetida en el botón de al
lado. Lo mismo con «Si alguna cambió, corríjala arriba», «Ajústelos si hace falta y vuelva a
analizar», «Cree la primera con Nueva revisión».

**Un título nombra su contenido, no hace una pregunta ni usa posesivos.** El registro que ya tenía
la mayoría de la app —*Cronograma*, *Postor*, *Repositorio*, *Ofertas presentadas*— se extendió al
resto: *Dónde está el dinero* → **Monto postulado** (que ya existía en otro componente), *El
equipo* → **Plantel** (su propio botón decía «Abrir el plantel»), *Quién la lleva* → **Responsable**,
*¿Venció de verdad?* → **Vencidas sin decisión**, *Se presentó o no* → **Presentación sin
confirmar**, *Por decidir* → **Sin decidir**, *Decidir si va* → **Decidir**. En un gráfico, una
leyenda que dice «nuestras» no dice nada: ahora son *las que presentamos* y *las que vencen sin
decisión*.

**Quedan por revisar unos 30 párrafos de ayuda**, casi todos en pantallas de administración y
repositorio, donde explicar un campo que se configura una vez es legítimo. El inventario se saca
con un recorrido de los `.tsx` por texto visible: 213 cadenas, 40 etiquetas de botón. Los que
cargan una regla que nadie puede deducir —«Solo los montos en soles suman a la facturación
acreditable»— se quedan.

## 10 septies. Dos clasificadores, dos cuentas distintas (20 de noviembre)

El tablero decía «4 vencidas sin decisión» y la cartera mostraba 1, sobre las mismas convocatorias.
La causa: **dos clasificadores independientes con prioridades invertidas**. El tablero reparte por
el orden de `veredictoDe` en `faltantes.ts`, donde las fechas van al final; la cartera lo hacía por
el orden de `accionInmediata` en `vista.ts`, donde el cronograma iba primero. De las 4 vencidas, 3
tenían además el cronograma movido, así que la cartera las contaba ahí y el tablero acá.

**El arreglo de fondo está hecho: `core/cartera/clasificacion.ts` es el único dueño del criterio.**
Tiene la lista de prioridad (`PRIORIDAD`, `clasificar`), la ventana de gracia (`GRACIA_DIAS = 7`,
corridos) y `diasVencida`. `vista.ts` le pide la clave y solo le pone las palabras; `faltantes.ts`
le pide la constante. Lo que cada pantalla agrega son los botones, no el criterio.

La ventana quedó en **días corridos**, decisión del usuario: el plazo del SEACE no espera a los
feriados, y una convocatoria que venció el viernes está igual de vencida el lunes. Antes
`faltantes.ts` comparaba contra 7 pensados como hábiles y `vista.ts` restaba 7 corridos; con los
datos de ese día daban 4 y 9.

## 10 octies. La cola del SEACE, viva en el tablero (20 de noviembre)

Revisar fichas es la rutina diaria sobre decenas de convocatorias: se abre una en el SEACE, la
extensión lee el cronograma y lo manda, y se vuelve. El tablero mostraba un contador y un botón que
llevaba a otra pantalla a buscarlas; ahora muestra **las cinco más próximas** con su «ABRIR ↗», y
cuando una se revisa desaparece y sube la siguiente.

Lo que lo hace funcionar sin sondeo: `ColaSeace` refresca la ruta cuando la pestaña **recupera el
foco**. Ese es exactamente el momento en que la persona vuelve del SEACE y la captura ya llegó. Un
temporizador cada pocos segundos para algo que cambia cuando el usuario regresa es gasto puro.

Las filas salen de `porRevisar` en `core/centro/hoy.ts` —mismo criterio que `sinRevisarHoy`, la más
próxima arriba, cinco— con cinco pruebas.

## 10 nonies. El cuello de botella que anunció GBO: validar certificados (20 de noviembre)

GBO pidió sistematizar la validación de los certificados de sus profesionales contra la Ley 32069 y
su reglamento (D.S. 009-2025-EF). Lo que la norma obliga a comprobar, y qué tan lejos está cada
cosa:

| Regla | Dónde se comprueba | Estado |
| --- | --- | --- |
| La experiencia cuenta desde la colegiatura | `rep_profesionales.fecha_colegiatura` contra `rep_experiencias.fecha_inicio` | El campo existe; **ninguno de los 17 lo tiene lleno** |
| Solo participación efectiva, descontando suspensiones | No modelado: haría falta registrar periodos de suspensión por obra | Falta |
| Sin traslapes injustificados | `aniosDe` ya no suma dos veces los periodos cruzados | Hecho a medias: descuenta, pero no avisa |
| Las fechas del certificado coinciden con las de la licitación | Fuera de la plataforma: MEF Invierte.pe e Infobras | Falta |
| Sustituir personal tras la buena pro exige experiencia igual o mayor | No modelado | Falta |

**Medido el 20 de noviembre sobre sus 69 experiencias cargadas:** 17 de 17 profesionales sin fecha
de colegiatura —o sea, la primera regla de la norma es hoy incomprobable para todo el plantel—, 5
experiencias sin fecha de fin (no se puede calcular el tiempo) y 3 pares de experiencias que se
traslapan.

**Las dos fuentes que GBO consulta a mano:** `ofi5.mef.gob.pe/invierte/consultapublica` e
`infobras.contraloria.gob.pe`. Ninguna está en el feed OCDS que la plataforma ya usa. El camino
probado para traerlas es el mismo de la ficha del SEACE: la extensión lee la página que la persona
abre y la manda a un endpoint. Raspar esos portales desde el servidor no se recomienda —se rompen
al primer cambio y no está permitido—.

**Por dónde empezar, en orden:** (1) llenar las fechas de colegiatura, que desbloquea la regla más
citada y no necesita código; (2) un verificador en `core/repositorio` que corra las tres reglas que
ya se pueden comprobar con lo que hay y liste los reparos por profesional; (3) recién después, la
lectura de Invierte.pe e Infobras por extensión.

## 11. Estado medido, 19 de noviembre

- 258 pruebas en verde, 30 archivos; chequeo de tipos sin errores; las 19 rutas compilan y responden.
- 105 convocatorias en `procesos` y 269 oportunidades detectadas que nadie decidió.
- 18 convocatorias abiertas con presentación de hoy en adelante. **16 nunca pasaron por «Revisar en
  el SEACE».** Ocho presentan el mismo martes y siete de esas ocho nunca se revisaron. Ninguna de las
  18 tiene responsable asignado.
- La única revisada esa mañana —SEDAPAL, S/ 6.8 M— tenía cuatro de sus cinco fechas movidas, la
  presentación entre ellas, por postergaciones publicadas cinco semanas antes.

Ese último dato es el argumento más fuerte del proyecto y conviene no perderlo de vista: el sistema
encuentra lo que nadie estaba mirando.

---

## 12. Qué documentos valen

| Documento | Vigencia |
|---|---|
| Este archivo | Al día |
| «Decisiones de la plataforma GBO» (lo lleva Willy, fuera del repositorio) | Al día. Pedirlo antes de decidir algo que forme datos |
| `docs/control-calidad.md`, `docs/repositorio.md` | Vigentes para sus módulos |
| `docs/cartera_verificacion.md` | Vigente como informe de la fuente OCDS |
| `docs/estado.md`, `docs/decisiones.md` | **Desactualizados.** Describen etapas ya recorridas |
| `docs/handoff_2026-11-05_historico.md`, `docs/revision_2026-11-05.md`, `docs/demo_guion.md` | Historia |
