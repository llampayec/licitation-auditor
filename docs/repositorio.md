# Repositorio

Memoria reutilizable de GBO: empresas (clientes postores y socios), profesionales, su experiencia y los documentos que la sustentan.

- **Empresas**: la facturación acreditable se calcula sumando sus contratos en soles por su participación. No se escribe a mano.
- **Profesionales**: los años salen de la unión de los periodos de sus cargos (los traslapes no cuentan dos veces). Un cargo sin fecha de inicio y fin aparece "por completar" y no suma.
- **Documentos**: apuntan a un archivo (fuente) y a sus páginas; el enlace abre el PDF en esa página. Se puede subir un archivo nuevo o señalar páginas de una oferta ya cargada.

## Carga inicial

`docs/repositorio_semilla.json` tiene lo extraído de las ofertas técnicas CP 01-2026 (Huancavelica) y CP 04-2026 (Gobierno Regional de Áncash): 3 empresas, 17 profesionales, 71 experiencias y sus documentos con páginas.

```
npm run demo:repositorio            # base de demostración (data/demo.db)
npm run repositorio:cargar          # base real
```

Los PDF se leen de `data/repositorio/originales/` (o la carpeta que se pase como argumento) y se copian a `data/repositorio/fuentes/`. El comando se puede repetir: no duplica.

Datos que quedaron por confirmar en el escaneo (se ven en ámbar en la plataforma): periodos de algunos certificados, colegiatura de Carla Cruz Rojas y de Carlos Banda Quintana.

## Centro de control

Cada propuesta en curso muestra la lógica del Excel de cartera: valor referencial, oferta mínima (90 % del VR), experiencia exigida (por defecto, una vez el VR; se puede cambiar con el monto de las bases) y los candidatos a postor con su porcentaje. La suma de la facturación de los candidatos no descartados dice si alcanza o cuánto falta. Es una lectura para decidir; la verificación formal es el control de calidad.

## Validación de certificados (Ley 32069 · D.S. 009-2025-EF)

El cuello de botella que GBO anunció: antes de presentar hay que revisar certificado por
certificado si la experiencia que acredita es válida. La plataforma lo convierte en una lista de
reparos por profesional, que se arregla una vez y sirve para cualquier concurso.

**Decisiones tomadas:** se valida por profesional, no por plantel (el plantel se arma después, con
gente ya validada); el certificado se ata a la obra que acredita; los periodos de suspensión de
obra quedan para una etapa posterior.

`core/repositorio/verificacion.ts` corre seis reglas y devuelve reparos en tres gravedades
—lo que puede costar la propuesta, lo que resta años acreditables y lo que falta como dato:

| Reparo | Gravedad | Regla |
|---|---|---|
| `SIN_COLEGIATURA` | Falta el dato | Sin fecha de colegiatura no se computa nada: es el punto de partida del nuevo marco. |
| `ANTES_DE_COLEGIATURA` | Resta | Lo trabajado antes de colegiarse no cuenta, salvo que las bases digan otra cosa. |
| `SIN_FIN` | Falta el dato | Sin fecha de término no hay periodo que sumar. |
| `SIN_RESPALDO` | Bloquea, o Falta dato | Experiencia sin certificado ni constancia que la acredite. Baja a falta de dato si el profesional tiene certificados sin obra asignada: ahí el papel está y lo que falta es decir cuál acredita cuál, que no es lo mismo y no puede costar una propuesta. |
| `FECHAS_NO_COINCIDEN` | Bloquea | El papel dice un periodo y el cargo registrado dice otro. |
| `TRASLAPE` | Bloquea | Dos obras a la vez: cero tolerancia a traslapes sin justificar. |
| `CERTIFICADO_SIN_OBRA` | Falta el dato | Un certificado suelto no se puede contrastar hasta atarlo a su obra. |

Los reparos dicen qué pasa y sobre qué, nunca qué hacer: un traslape puede estar perfectamente
justificado y eso solo lo sabe quien estuvo en la obra.

**Dónde se ven.** En la ficha del profesional, arriba, ordenados por gravedad. En la lista de
`/repositorio` cada fila lleva un punto con la cuenta, y la cabecera dice cuántos tienen reparos
que pueden costar la propuesta.

**Atar un certificado a su obra.** Migración `028_certificados.sql` añadió a `rep_documentos` el
campo `experiencia_id` y el periodo que certifica el papel (`periodo_desde`, `periodo_hasta`). El
periodo se pide aparte del cargo a propósito: cuando no coinciden, esa diferencia es lo que hay
que revisar antes de presentar, no algo que convenga tapar copiando una fecha sobre la otra. En la
ficha del profesional cada certificado tiene «Atar a su obra».

```
npx tsx scripts/certificados-vincular.ts             # propone
npx tsx scripts/certificados-vincular.ts --aplicar   # ata
```

El script empareja el contratante del título del documento con el de la experiencia (coincidencia
exacta primero, parcial después). En la carga inicial ató 56 de 69 y dejó 13 para la mano.

**Estado de los datos al 20/11/2026:** 17 profesionales, 69 cargos, 69 certificados · 56 atados,
13 sueltos · 0 con periodo anotado · 13 cargos sin respaldo · 5 sin fecha de término · 17 sin
colegiatura. Seis profesionales tienen al menos un reparo que bloquea.

**Lo que falta, en orden:** la fecha de colegiatura de los 17 (dato de Mónica; el campo ya existe y
es el que destraba el cómputo), atar los 13 certificados sueltos y anotar los periodos que dicen
los papeles. Después: leer los datos de la obra en Invierte.pe e Infobras con la extensión, y
modelar los periodos de suspensión.

## Lo comprobado y lo revisado a mano

La hoja de verificación abre con **lo que se comprobó**, no con lo que falló: seis líneas con su
veredicto —colegiatura, respaldo documental, traslapes, periodos completos, fechas del papel contra
lo registrado, plazo oficial de la obra—. Un reporte que solo lista fallas parece no haber hecho
nada cuando todo pasa, y el trabajo real quedaba invisible.

Las tres señales son distintas y conviene no confundirlas: **cumple**, **falla** y **no se pudo
comprobar**. Que nadie haya consultado el registro oficial no es un aprobado.

Lo que se verifica fuera de la plataforma —registro oficial, paralizaciones, rol en el consorcio—
se marca por obra como **conforme** o **con observación**, guardando el nombre de quien revisó y la
fecha (`rep_comprobaciones`, migración `032`). Marcar no es aprobar: una observación pesa igual, y
cabe en el reporte en vez de quedarse fuera por no ser un sí. Se guarda el nombre y no el
identificador, porque el reporte acredita ante alguien y un UUID no acredita nada.

Al imprimir desaparecen los botones y queda lo que dice la marca, que es lo que vale como respaldo.

## Cuánto acierta el lector de certificados

Medido el 23/11/2026 contra los 56 certificados reales de GBO, usando como patrón las 27 obras que
ya tenían fechas registradas por ellos: **18 coinciden exacto, 1 difiere, 8 no se pudieron leer.
95 % de acierto sobre lo que el lector se atreve a informar.**

Ese «se atreve» es el punto. La primera medición dio 82 %, y al revisar las cuatro discrepancias
tres no eran hallazgos sino errores propios: un mes 71, un año 2081 y dos periodos de cero días
—la misma fecha repetida— que el extractor aceptaba sin más. Un sistema que grita en falso se deja
de mirar, de modo que ahora descarta la fecha imposible y el periodo que no avanza, y prefiere
decir «no se pudo leer». Las no legibles subieron de 5 a 8 y el acierto de 82 % a 95 %: es el
cambio correcto.

La discrepancia que queda es de mirar: Henrry Porta, inicio idéntico y fin que difiere en dos días.

**Lo leído no pesa como lo confirmado.** `rep_documentos.periodo_origen` vale `OCR` cuando lo leyó
la plataforma y `PERSONA` cuando alguien lo escribió. Una discrepancia basada en una lectura sin
confirmar no bloquea la propuesta: manda a mirar el papel. Escribir el periodo a mano en «Atar a su
obra» lo da por confirmado y ahí sí pesa.

Al 23/11 hay 37 certificados con periodo, los 37 por lectura automática y ninguno confirmado.

## Leer el certificado mirando la página

El lector local llegó a su techo: 90 % de acierto sobre lo que se atreve a informar, y 13 de 56
páginas que no logra leer. El cuello no era el reconocimiento de caracteres sino la capa de
expresiones regulares que adivinaba cuál de las fechas de la página era el periodo trabajado —el
error típico fue tomar la fecha de emisión del papel.

`core/repositorio/lecturaIA.ts` manda la imagen de la página a un modelo que la ve y devuelve los
campos ya separados: persona, empleador, obra, cargo, periodo, colegiatura y los códigos. La
instrucción está en `prompt_systems/certificados/certificate_reader.md` y lleva escrito lo que
aprendimos de los papeles reales de GBO: que la fecha del pie no es el periodo, que el nombre de la
obra lleva «Tramo:» adentro, que un consorcio incluye esa palabra, y que la página puede estar al
revés. Lo que el papel no dice vuelve en null, y lo que se leyó a medias vuelve en `dudosos`.

Usa Groq con `qwen/qwen3.8-27b`, que acepta imagen y modo JSON a la vez. Se configura con
`GROQ_VISION_MODEL`; el modelo de texto del control de calidad no cambia.

**Cada página se paga una vez.** `rep_lecturas` (migración `034`) guarda la lectura completa con el
modelo y la versión de la instrucción. Una página escaneada no cambia nunca, de modo que la
segunda corrida no cuesta nada. Al mejorar el prompt sube su versión y las lecturas viejas dejan de
ser las vigentes sin borrarse: siguen siendo lo que se leyó entonces.

Tres decisiones deliberadas en contra de lo obvio. No se agrupan varias imágenes en una llamada
aunque el modelo lo permita: ahorra un tercio y arriesga cruzar los datos de dos personas. No se le
pasa al extractor la lista de profesionales y obras del repositorio: lo invitaría a confirmar lo que
ya tenemos en vez de leer el papel, y el cruce lo hace después `parecido()` en local, proponiendo
candidatos sin decidir. Y la escalera se mantiene: capa de texto, luego OCR local, y recién después
el modelo.

### Actuar sobre lo leído

En la hoja, una obra sin fechas cuyo certificado sí las trae muestra el periodo del papel con un
botón para adoptarlo. Solo aparece donde no hay fechas propias: el papel completa lo que falta y
nunca pisa lo que GBO registró. Adoptarlo da el periodo por confirmado, porque ese clic es
justamente el acto de darlo por bueno.
