-- Las Obras por Impuestos, por el buscador de gob.pe.
--
-- Estas tres filas se habian insertado a mano en la base de trabajo el 2026-12-04 y por eso no
-- existian en una instalacion nueva: las pruebas, que arrancan de una base limpia, lo
-- destaparon. Van acá para que esten en todas partes.
--
-- Cada entidad publica su proceso de seleccion de supervisora en su propia pagina de gob.pe, y
-- el buscador de la plataforma las alcanza a todas. Es la seccion del criterio de GBO donde el
-- radar que usan hoy devuelve «resultado no localizado»: estas tres busquedas trajeron nueve
-- convocatorias vigentes de nueve entidades distintas, cada una con su enlace oficial.
INSERT OR IGNORE INTO fuentes_web (nombre, url, clase, busca, adaptador, estado, activo) VALUES
  ('OxI — buscador gob.pe: empresa privada supervisora',
   'https://www.gob.pe/busquedas?term=empresa%20privada%20supervisora&sort_by=recent', 'OXI',
   'Procesos de seleccion de la empresa privada supervisora bajo Ley 29230, publicados por cada entidad en su pagina de gob.pe.',
   'PAGINA', 'ACTIVA', 1),
  ('OxI — buscador gob.pe: entidad privada supervisora',
   'https://www.gob.pe/busquedas?term=entidad%20privada%20supervisora&sort_by=recent', 'OXI',
   'Procesos de seleccion de la entidad privada supervisora, incluidos los de proyectos IOARR.',
   'PAGINA', 'ACTIVA', 1),
  ('OxI — buscador gob.pe: Ley 29230',
   'https://www.gob.pe/busquedas?term=Ley%2029230%20proceso%20de%20seleccion&sort_by=recent', 'OXI',
   'Convocatorias de Obras por Impuestos bajo Ley 29230: seleccion de empresa ejecutora y de supervisora.',
   'PAGINA', 'ACTIVA', 1);
