# Qué quedó suelto — auditoría del 24 de noviembre de 2026

Revisión del sistema después de varias semanas construyendo sobre la marcha. Son ~36 000 líneas
propias: core 14 098, app 7 406, componentes 5 686, pruebas 5 745, extensión 1 032, scripts 1 115,
migraciones 1 244.

## 1. Lo huérfano

**El módulo de plantel.** 474 líneas en `core/plantel`, una página, una ruta de Excel y enlaces
desde la ficha de proceso y el repositorio. Sus cuatro tablas —`planteles`, `plantel_filas`,
`plantel_plantillas`, `plantel_plantilla_cargos`— están en cero, y `crearCargo`, `editarCargo` y
`aplicarPlantilla` no las llama nadie. Está construido y nunca se usó.

**El pipeline de control de calidad.** 3 500 líneas en `core/qc`. Hay una revisión a medio correr:
463 páginas extraídas, 3 documentos, 4 líneas de bitácora, y cero requisitos, cero evaluaciones,
cero evidencias, cero corridas. No es código muerto —el lector de certificados se apoya en su
extracción y en su cliente de IA— pero todo lo que está por encima de esa base lleva semanas
detenido, y `procesarDocumento` y `guardarVeredicto` no se llaman desde ningún lado.

**Tablas de la era cartera que nunca se usaron:** `migracion_propuesta` y `notificaciones_seace`,
creadas en la migración 002, sin una sola referencia en el código.

**Seis componentes que nadie monta:** `Cabina`, `FechaDiscreta`, `LoQueCambio`, `EnlaceFicha`,
`MOTIVOS` (AccionesInmediatas) y `ETIQUETA_TIPO` (FichaLateral).

**Dos dependencias con cero usos:** `@napi-rs/canvas` y `pdf-lib`.

**Cincuenta y seis funciones y constantes exportadas que nadie llama.** Las que importan por
tamaño: `core/qc/almacen` (`raizDatos`, `carpetaRevision`, `nombreSeguro`), `core/qc/extraccion`
(`herramientasDisponibles`, `ocrImagen`, `leerArchivo`), `core/centro/plan` (`PLAN_POR_DEFECTO`,
`CORTO`, `motivoLlano`, `fechasSeaceDe`), `core/cartera/db/consultas` (`sqlActivo`,
`sqlEnEvaluacion`, `bandejaRevision`, `proximosPlazos`), `core/repositorio/repo` (`candidatosDe`,
`coberturaExperiencia`, `PISO_OFERTA`, `fijarExperienciaExigida`) y `costoUsd`, que calcula el
gasto de cada llamada a la IA y no se muestra en ninguna pantalla.

## 2. Los híbridos

**El lector de visión vive fuera del producto.** `/api/repositorio/analizar-certificado` llama a
`leerCertificado`, el lector local de expresiones regulares sobre el texto reconocido.
`leerCertificadoConIA` solo lo llaman dos scripts. Afinamos una instrucción versionada, montamos
una tabla de caché, medimos la precisión y pagamos 40 lecturas: nada de eso lo toca la plataforma.
Lo que GBO ve el jueves sale del lector local.

**El rasterizado está afinado para Tesseract y se reusa para el modelo.** `paginaComoPng` rinde a
200 ppp en escala de grises, con el comentario «suficiente para Tesseract y la mitad de pesado que
300 ppp». Esa misma imagen es la que se le manda al modelo de visión. La comparación 90 % local
contra 84 % visión se hizo, entonces, dándole al modelo una imagen degradada a propósito para otra
herramienta.

**Tres vocabularios de juicio conviven.** `CUMPLE / NO CUMPLE / NO DETERMINABLE` en
`core/qc/tipos`; `CUMPLE / FALLA / NO_COMPROBABLE` en el reporte del repositorio; y
`BLOQUEA / RESTA / FALTA_DATO` en los reparos. Tres escalas para decir qué tan mal está algo.

**Tres tablas de memoria para una funcionalidad, dos nunca escritas.** `rep_lecturas` tiene 40
filas; `rep_comprobaciones` y `rep_verificaciones` están en cero. Los caminos que las escriben
nunca corrieron fuera de las pruebas.

## 3. La rueda reinventada

Poco, y casi todo justificado: el parecido por fichas de palabras, el parseo de fechas en español,
la escalera de extracción y el corredor de migraciones existen por razones que están escritas.

Lo que sí sobra son **dos pilas completas de PDF**: `pdfjs-dist` para sacar texto y `mupdf` para
rasterizar, ambas en `lector_js.ts`, más `poppler` y `tesseract` nativos como camino preferido.
mupdf hace las dos cosas.

## Qué haría, y cuándo

Antes del jueves, **solo una**: subir la resolución y el color del rasterizado cuando la imagen va
al modelo. Es media hora y cambia el número con el que decidimos qué lector usa el producto.

Después del jueves, en este orden: decidir si el lector de visión entra a la plataforma o se queda
como herramienta de respaldo —hoy no es ninguna de las dos—; unificar los tres vocabularios de
juicio; y recién entonces la limpieza de lo huérfano, que no cambia nada de lo que GBO ve.

Lo del plantel y lo de control de calidad no se tocan hasta hablar con GBO: la pregunta no es si el
código sirve, es si esas dos funcionalidades siguen en el alcance.
