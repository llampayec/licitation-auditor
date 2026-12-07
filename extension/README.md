# Extensión de Chrome — Asistente de cartera Maximize

Apoya la **revisión asistida** (decisión 11). La persona hace la búsqueda en el SEACE; la extensión prepara los datos de búsqueda y, en la ficha, lee el cronograma y lo envía a la plataforma. **La extensión nunca pulsa «Buscar» ni toca el código de verificación.**

## Cómo funciona

1. En el tablero, «Revisar en el SEACE» abre el buscador público con la nomenclatura del proceso.
2. La extensión abre la pestaña «Buscador de Procedimientos de Selección» y escribe:
   - el año de la convocatoria;
   - el número de selección;
   - la sigla (en «Búsqueda Avanzada»).

   Por ejemplo, `CP CON-SM-5-2026-CS-GRP-1` da año 2026, número 5 y sigla CS-GRP.
   «Identificador Convocatoria» se deja vacío a propósito: con ese campo lleno el SEACE responde «No existen datos» aunque el proceso exista (comprobado el 10/11/2026). La extensión resalta en la lista la fila con la nomenclatura exacta.
3. La persona revisa los datos, pulsa **Buscar** y abre la ficha del proceso.
4. En la ficha aparece un recuadro con el proceso y la cantidad de etapas leídas. Con **«Enviar a la plataforma»**, el cronograma se guarda y queda en el historial a nombre de esa persona. También se quita la marca de revisión.

## Instalación

1. En Chrome, abrir `chrome://extensions/` y activar el **Modo de desarrollador**.
2. Pulsar **Cargar descomprimida** y elegir esta carpeta `extension`.
3. Generar la clave personal de quien va a usar la extensión. Puede ser con `npm run extension:clave -- correo@dominio` en el servidor, o desde la plataforma cuando exista la pantalla «Mi extensión».
4. Pulsar el icono de la extensión y escribir la dirección de la plataforma y la clave.

Si la plataforma usa una dirección distinta de `https://licitaciones.gbo.pe` o `http://localhost:3000`, se agrega en `host_permissions` de `manifest.json`.

## Estructura del SEACE que usa (comprobada el 05/11/2026)

| Uso | Elemento |
|---|---|
| Pestaña del buscador | `a[href="#tbBuscador:tab1"]` |
| Año | `tbBuscador:idFormBuscarProceso:anioConvocatoria_input` (y `_label`) |
| Número | `tbBuscador:idFormBuscarProceso:numeroSeleccion` |
| Sigla | `tbBuscador:idFormBuscarProceso:siglasEntidad` |
| Cronograma de la ficha | `tbFicha:dtCronograma_data` (columnas Etapa, Fecha Inicio, Fecha Fin) |
| Nomenclatura en la ficha | fila con la etiqueta «Nomenclatura:» |

Si el SEACE cambia estos identificadores, la extensión dejará de llenar o de leer, y lo avisará en el recuadro. En ese caso hay que actualizar esta tabla y `content.js`.

## Resultado de la buena pro (versión 1.5)

En el Centro de control, «Ver si salió en el SEACE» abre el buscador con `#gbo=<nomenclatura>&modo=buenapro`. La búsqueda se prepara igual. Al abrir la ficha, en lugar del envío del cronograma aparece el recuadro «Resultado de la buena pro»: la extensión busca en la ficha el estado del proceso, documentos de otorgamiento y la tabla de resultados, muestra lo que encontró y sugiere una respuesta. La persona confirma con un botón (Ganó GBO · Ganó otro · Desierto, o Nulo o cancelado según la ficha · Aún no sale) y el resultado queda registrado en la propuesta a su nombre. «Aún no sale» pospone el aviso al siguiente día hábil.

Las señales de buena pro se buscan por texto (estado «Adjudicado», «Consentido», «Desierto», «Nulo»; documentos de otorgamiento; tablas con postor y monto). Si el SEACE cambia su ficha, el recuadro lo dirá como «No se encontró» y la persona decide igual.

## Contraste de obras contra el registro oficial (versión 1.7)

El reporte de verificación de un profesional enlaza a Infobras y a Invierte.pe llevando la obra en
el fragmento de la dirección (`#gbo=…`, con el id de la experiencia, el nombre de la obra y el CUI
si ya se conoce). `oficial.js` lo lee y actúa según el portal, porque los dos no permiten lo mismo.

**Infobras.** No es una aplicación JSF: es ASP.NET MVC con un mapa Leaflet y una API JSON en su
propio origen. Comprobado el 21/11/2026:

```
GET /infobrasweb/Mapa/busqueda/obrasnombre?term=<nombre>
→ { Code, Description, Result: [ { Codigo, CodigoUnicoInversion, CodigoSnip,
                                   CodigoEntidadPublica, CodigoEstadoObra, NombreObra } ] }
```

Confirmado un candidato, se pide el detalle, que es lo que vuelve comprobable el certificado:

```
GET /InfobrasWeb/Mapa/MapaEstadistico/Obra?codigo=<Codigo>
→ Result: { CUI, NombreObra, Estado, FechaInicio, FechaFin, EmpresaContratista, EntidadNombre… }
```

Las fechas vienen como «9/09/2012 00:00:00» y se normalizan antes de enviarlas. Si el detalle falla,
se guardan igual los códigos y la caja lo dice: el detalle es un extra, no un requisito.

La extensión consulta sola con las palabras largas del nombre y ofrece hasta ocho candidatos.
Una persona confirma cuál es la obra: el nombre que trae el certificado casi nunca coincide con el
oficial, que está en mayúsculas y con la fórmula de la entidad. Confirmada una vez, la obra guarda
su `Codigo` y no se vuelve a preguntar.

Es un endpoint interno y sin documentar. Si cambia, la caja lo dice y señala el buscador de la
propia página: se degrada a buscar a mano, que es lo que había antes.

**Invierte.pe.** Pide un captcha, de modo que aquí la extensión asiste y no sustituye. Llena
`#txtCodigoFiltro` con el CUI cuando ya se conoce —buscar por código deja un solo captcha en vez de
una búsqueda por nombre— o `#txtNombreFiltro` si no, señala el campo del captcha con la flecha y
deja que la persona lo resuelva y pulse Buscar. Después escribe en la caja el CUI que vio y eso se
guarda. La tabla de resultados no se lee sola: está detrás del captcha y adivinar su estructura
sería frágil.

Campos comprobados el 21/11/2026: `#txtCodigoFiltro` (name `COD_UNICO`), `#txtNombreFiltro`
(name `DES_NOMBRE`), `#txtCaptchaText`, `#btnBuscar`, `#btnLimpiar`.

**Qué recibe la plataforma.** `POST /api/repositorio/obra-oficial` con la clave personal, y la
respuesta vuelve a la caja del portal: enviar un dato y no ver nada de vuelta es lo que hace dudar
de si se guardó. Cada fuente escribe lo que sabe sin pisar lo que sabía la otra, y queda registrada
la fecha de la consulta, porque un reporte de verificación sin fecha no acredita nada.

`oficial.js` repite la caja y la flecha de `content.js` en vez de compartirlas. Es a propósito por
ahora: son portales distintos y no vale la pena tocar el lector del SEACE, que está comprobado
contra fichas reales.
