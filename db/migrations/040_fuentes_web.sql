-- Portales que no publican en el SEACE.
--
-- El prompt de GBO nombra dieciséis fuentes obligatorias. Los datos abiertos del OECE cubren
-- una, el SEACE. Las demás —OxI y APP, banca multilateral, programas nacionales— publican cada
-- una en su propia página, y hoy las trae una persona a mano. Lo que el área operativa hace es
-- darle unos enlaces a un chatbot y pedirle que los lea; esto es eso mismo, con los enlaces en
-- una tabla y el resultado cayendo en la plataforma.
--
-- Agregar un portal es agregar una fila. `busca` es lo que hay que mirar en esa página, en
-- lenguaje llano, y viaja al modelo junto con el texto.
CREATE TABLE IF NOT EXISTS fuentes_web (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre        TEXT    NOT NULL UNIQUE,
  url           TEXT    NOT NULL,
  clase         TEXT    NOT NULL,            -- OXI | MULTILATERAL | PROGRAMA | REGULADOR
  busca         TEXT,                        -- qué mirar en esa página, en lenguaje llano
  activo        INTEGER NOT NULL DEFAULT 1,
  revisada_en   TEXT,
  ultimo_error  TEXT,
  halladas      INTEGER NOT NULL DEFAULT 0,  -- cuántas convocatorias dejó la última lectura
  creado_en     TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS ix_fuentes_web_activo ON fuentes_web (activo, revisada_en);

INSERT OR IGNORE INTO fuentes_web (nombre, url, clase, busca) VALUES
  ('ProInversión — Obras por Impuestos', 'https://www.obrasporimpuestos.pe/0/0/modulos/JER/PlantillaStandard.aspx?ARE=0&PFL=0&JER=57', 'OXI',
   'Convocatorias para seleccionar Entidad Privada Supervisora y proyectos OxI en cartera.'),
  ('ProInversión — procesos en marcha', 'https://www.proinversion.gob.pe/modulos/LAN/landing.aspx?ARE=0&PFL=1&LAN=13', 'OXI',
   'Procesos de promoción, APP y OxI con su etapa y sus plazos.'),
  ('UNGM — avisos', 'https://www.ungm.org/Public/Notice', 'MULTILATERAL',
   'Avisos de UNOPS y agencias de Naciones Unidas en Perú: EOI, RFI, RFP e ITB de supervisión e ingeniería.'),
  ('BID — avisos de adquisiciones', 'https://projectprocurement.iadb.org/es/procurement-notices', 'MULTILATERAL',
   'Avisos de adquisiciones de proyectos en Perú: SBCC, SDP, listas cortas y expresiones de interés de consultoría.'),
  ('Banco Mundial — avisos', 'https://projects.worldbank.org/en/projects-operations/procurement?countrycode_exact=PE', 'MULTILATERAL',
   'Avisos de adquisiciones de proyectos en Perú, consultoría y supervisión.'),
  ('UE118 — Mejoramiento de la Calidad Educativa', 'https://www.gob.pe/institucion/minedu/campa%C3%B1as/19745', 'PROGRAMA',
   'Convocatorias y expresiones de interés de supervisión de obra y expediente técnico de la UE118.'),
  ('PNSU — Programa Nacional de Saneamiento Urbano', 'https://www.gob.pe/institucion/pnsu/campa%C3%B1as', 'PROGRAMA',
   'Expresiones de interés y convocatorias de supervisión de obras de saneamiento.'),
  ('PNSR — Programa Nacional de Saneamiento Rural', 'https://www.gob.pe/institucion/pnsr/campa%C3%B1as', 'PROGRAMA',
   'Expresiones de interés y convocatorias de supervisión de obras de saneamiento rural.'),
  ('OSITRAN', 'https://www.ositran.gob.pe/', 'REGULADOR',
   'Convocatorias de supervisión de infraestructura de transporte de uso público.');
