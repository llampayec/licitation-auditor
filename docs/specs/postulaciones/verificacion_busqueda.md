# Verificación de la búsqueda abierta en el OECE (V1 y V2)

**Fecha:** 9 de noviembre de 2026 · **Fuente:** `https://contratacionesabiertas.oece.gob.pe/api/v1`, consultada desde el navegador.

## 1. Resumen

La búsqueda abierta es viable con la misma API pública que ya usa la cartera, sin clave, convenio ni costo. La ruta `/search` acepta filtros por año, mes y categoría, y devuelve lo necesario para decidir si una convocatoria interesa. Los criterios derivados de los 87 procesos de la cartera recuperan 84 de ellos (97 %), y 87 de 87 al agregar las palabras de la línea de suelos. El volumen por revisar queda entre 11 y 27 convocatorias por día hábil según cuánto se abra el filtro.

## 2. V1 — Rutas y retraso

### 2.1 Qué ruta sirve

| Ruta | Resultado de la prueba |
|---|---|
| `GET /search` | **Sirve.** Admite `year`, `month`, `category` (`services`, `works`), `search`, `page` y `paginateBy` (probado con 50). Devuelve `pagination` con `total_results` y `num_pages`. |
| `GET /recordsAfter`, `/releasesAfter` | Responden 200 pero **ignoran** cualquier parámetro de fecha (`date`, `since`, `publishedDate`, `fecha`): devuelven siempre los mismos 10 registros de 2024. No sirven. |
| `GET /records`, `/releases` | Listados de 20 por página **sin orden por fecha** sobre 2 768 742 registros. No sirven para una barrida diaria. |
| `GET /recordsYearFilter`, `…MonthFilter`, `…CategoryFilter`, `…ProcurementFilter`, `…StageFilter`, `…BuyerFilter` | Devuelven los valores disponibles de cada filtro con su conteo. Útiles para poblar los criterios en la configuración. |

Parámetros que **no** existen: `mes`, `año`, `anio`, `categoria`, `etapa`, `stage`, `procurement_method`, `source` (los dos últimos responden 200 pero no filtran). Se usan los nombres en inglés `year`, `month`, `category`.

### 2.2 Qué devuelve cada resultado de `/search`

`compiledRelease` reducido, con `ocid` (`ocds-dgv273-seacev3-<n>`), `date` (última actualización del registro), `tender.title` (nomenclatura), `tender.description` (objeto), `tender.procuringEntity.name`, `tender.procurementMethodDetails`, `tender.mainProcurementCategory`, `tender.value.amount` y `tender.tenderPeriod.startDate` (fecha de convocatoria). El valor viene vacío en 446 de 696 casos, así que el piso de valor se aplica después de consultar `/record/{ocid}`, que trae el registro completo.

### 2.3 Retraso medido

Para los 696 procesos de servicios y obras convocados entre el 2 y el 6 de noviembre, primera fecha en que el registro aparece en la fuente:

| Convocatoria | Primer registro visto | Retraso |
|---|---|---|
| lun 2 nov (109 procesos) | mar 3 nov | 1 día |
| mar 3 nov (151) | mié 4 nov | 1 día |
| mié 4 nov (130) | vie 6 nov | 2 días |
| jue 5 nov (96) | sáb 7 nov | 2 días |
| vie 6 nov (118) | dom 8 nov | 2 días |

**Veredicto:** entre 1 y 2 días calendario, es decir 1 día hábil en la mitad de los casos y 2 en el resto. El umbral que fijamos (la mayoría en 1 día hábil o menos, ninguna sobre 3) se cumple en el límite. Como el plazo entre convocatoria y presentación de propuestas rara vez baja de dos semanas, el retraso no compromete la preparación. Queda anotado para revisarlo en la marcha en paralelo.

## 3. V2 — Criterios derivados del historial

### 3.1 Qué muestran los 87 procesos de la cartera

| Rasgo | Distribución |
|---|---|
| Tipo de procedimiento | Concurso Público para Consultoría 62 · Licitación Pública 18 · Concurso Público Abreviado 5 · Concurso Público de Servicios 2 |
| Categoría | Servicios 69 · Obras 18 |
| Palabras del objeto | supervisión 56 · consultoría de obra 45 · ejecución de obra 13 · expediente técnico 13 · elaboración 10 |
| Valor referencial | mínimo S/ 103 613 · decil 10 S/ 1 218 645 · mediana S/ 2 615 352 · máximo S/ 299 596 763 (80 de 87 con valor publicado) |

El objeto aparece con errores de tipeo frecuentes («supervición»), así que la comparación ignora tildes y mayúsculas y las variantes mal escritas entran como palabras propias.

### 3.2 Criterios propuestos

**Tipos principales** — Concurso Público para Consultoría y Licitación Pública: entran con cualquiera de las palabras de consultoría o de obra.

**Tipos secundarios** — Concurso Público Abreviado, Licitación Pública Abreviada y Concurso Público de Servicios: entran solo con las palabras de consultoría, y con un piso de valor referencial de S/ 1 000 000 cuando la fuente publica el valor. Si el valor no está publicado, la convocatoria entra igual y se decide al revisarla.

| Grupo de palabras | Contenido |
|---|---|
| Consultoría | supervisión, supervición, consultoría de obra, expediente técnico, elaboración de expediente, topografía, georreferenciación |
| Obra | mejoramiento, creación, construcción, ampliación, rehabilitación, recuperación, instalación, renovación, ejecución de obra |
| Suelos | geotecnia, geológico, diamantina, mecánica de suelos, estudio de suelos, perforación |

**Líneas sugeridas** por palabras del objeto: hospitales (hospital, salud, posta), carreteras (carretera, vial, camino, transitabilidad, puente), colegios (educativa, colegio, instituto, universidad), saneamiento (saneamiento, agua potable, alcantarillado, desagüe), suelos (las del grupo suelos). Las que no caen en ninguna quedan sin línea y se asigna al postular.

### 3.3 Cobertura y volumen

| Medida | Resultado | Meta |
|---|---|---|
| Procesos de la cartera que la búsqueda habría encontrado | 84 de 87 (97 %) con los grupos consultoría y obra; **87 de 87 (100 %)** agregando el grupo suelos | ≥ 90 % |
| Convocatorias por revisar al día (solo tipos principales) | 11 | que se revisen en menos de 15 minutos |
| Convocatorias por revisar al día (principales + secundarios) | 27 | ídem |
| Convocatorias por revisar al día (principales + secundarios con piso de S/ 1 M) | 17 | ídem |

Medido sobre los 696 procesos de servicios y obras convocados del 2 al 6 de noviembre de 2026.

Los tres procesos que se perdían sin el grupo suelos: `CP SER-SM-20-2026-GRTC-1` (perforación diamantina), `CP-ABR-2-2025-MIDAGRI-PSI-3` (investigaciones geológico-geotécnicas) y `CP-ABR-12-2026-PRORRIDRE/DEC-1` (instrumentación geotécnica).

## 4. Qué se carga en la plataforma

La migración `005` crea estos criterios activos, editables desde Configuración:

| Criterio | Tipos | Palabras | Piso de valor |
|---|---|---|---|
| Consultoría de obra (principal) | CP para Consultoría, Licitación Pública | consultoría + obra | — |
| Consultoría de obra (abreviados) | CP Abreviado, LP Abreviada, CP de Servicios | consultoría | S/ 1 000 000 |
| Suelos y afines | los cinco tipos | suelos | — |

## 5. Para conversar con GBO

1. El piso de S/ 1 000 000 en los procedimientos abreviados es una propuesta: baja el volumen diario de 27 a 17 sin perder ninguno de los 87 del historial. GBO decide si lo deja, lo sube o lo quita.
2. Las palabras de obra (mejoramiento, creación, construcción…) solo se aplican a los dos tipos principales. Aplicadas a todos los tipos, el volumen diario sube a más de 70.
3. Si GBO trabaja solo en ciertas regiones, agregar ese filtro reduce todavía más el volumen. Hoy no está restringido.
