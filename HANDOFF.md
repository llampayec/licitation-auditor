# Traspaso — LICITATION-AUDITOR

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
   quedó archivada en `data/_archivo/`.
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
6. **Un cambio de fecha hacia atrás** (una consulta que pasa del 16 al 7 de octubre) suele ser una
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

## 11. Estado medido, 19 de noviembre

- 257 pruebas en verde, 30 archivos; chequeo de tipos sin errores; las 19 rutas compilan y responden.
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
