-- Fuentes que publican datos estructurados.
--
-- Cuando un portal ofrece una interfaz de datos se usa esa y no el navegador con el modelo:
-- filtra por país en el servidor, no gasta llamadas y da el mismo resultado dos veces.
-- `adaptador` dice con qué lector se lee esa fila; PAGINA es el camino del navegador.
ALTER TABLE fuentes_web ADD COLUMN adaptador TEXT NOT NULL DEFAULT 'PAGINA';

-- Banco Mundial: la pagina lista 429.000 avisos del mundo y ningun parametro de URL filtra por
-- pais. Su API si: project_ctry_name=Peru deja 3.224. Verificado el 2026-12-04.
UPDATE fuentes_web
   SET url = 'https://search.worldbank.org/api/v2/procnotices?format=json&project_ctry_name=Peru&rows=100',
       adaptador = 'BANCO_MUNDIAL',
       activo = 1,
       ultimo_error = NULL,
       busca = 'Avisos de adquisiciones del Banco Mundial para Peru. Se descartan las adjudicaciones.'
 WHERE nombre LIKE 'Banco Mundial%';

-- BID: projectprocurement.iadb.org lleva dias en 503. Su almacen de datos abiertos publica los
-- mismos avisos y se actualiza a diario: 237 registros de Peru en 2026, con plazos hasta enero.
UPDATE fuentes_web
   SET url = 'https://data.iadb.org/api/3/action/datastore_search?resource_id=856aabfd-2c6a-48fb-a8b8-19f3ff443618&filters=%7B%22countryname%22%3A%22PERU%22%7D&sort=publicationdate%20desc&limit=100',
       adaptador = 'BID',
       activo = 1,
       ultimo_error = NULL,
       busca = 'Avisos de adquisiciones del BID para Peru. Se descartan las adjudicaciones.'
 WHERE nombre LIKE 'BID%';
