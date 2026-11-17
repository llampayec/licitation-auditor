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

1. En Chrome, abre `chrome://extensions/` y activa el **Modo de desarrollador**.
2. Pulsa **Cargar descomprimida** y elige esta carpeta `extension`.
3. Genera tu clave personal. Puede ser con `npm run extension:clave -- tu@correo` en el servidor, o desde la plataforma cuando exista la pantalla «Mi extensión».
4. Pulsa el icono de la extensión y escribe la dirección de la plataforma y tu clave.

Si la plataforma usa una dirección distinta de `https://licitaciones.gbo.pe` o `http://localhost:3000`, agrégala en `host_permissions` de `manifest.json`.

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

En el Centro de control, «Ver si salió en el SEACE» abre el buscador con `#gbo=<nomenclatura>&modo=buenapro`. La búsqueda se prepara igual. Al abrir la ficha, en lugar del envío del cronograma aparece el recuadro «Resultado de la buena pro»: la extensión busca en la ficha el estado del proceso, documentos de otorgamiento y la tabla de resultados, muestra lo que encontró y sugiere una respuesta. La persona confirma con un botón (Ganamos · Otro ganó · Desierto o Nulo · Aún no sale) y el resultado queda registrado en la propuesta a su nombre. «Aún no sale» pospone el aviso al siguiente día hábil.

Las señales de buena pro se buscan por texto (estado «Adjudicado», «Consentido», «Desierto», «Nulo»; documentos de otorgamiento; tablas con postor y monto). Si el SEACE cambia su ficha, el recuadro lo dirá como «No se encontró» y la persona decide igual.
