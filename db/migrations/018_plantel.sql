-- Plantel: armar la lista de personas de un concurso y poder sacarla.
--
-- Para cada tipo de convocatoria el plantel se repite y solo varían los especialistas, así que el
-- punto de partida es una plantilla y el resto se agrega a mano. El insumo son los requisitos de
-- personal de las bases, no las bases enteras: eso llega mucho antes y es lo que hace falta para
-- decidir si se postula o si falta alguien.

-- Datos de contacto. Sin esto no se puede «editar los datos de contacto» de nadie: no hay dónde.
ALTER TABLE rep_profesionales ADD COLUMN dni            TEXT;
ALTER TABLE rep_profesionales ADD COLUMN correo         TEXT;
ALTER TABLE rep_profesionales ADD COLUMN telefono       TEXT;
-- El cargo que la persona ocupa normalmente. Hasta ahora el cargo solo salía de sus experiencias,
-- así que alguien recién registrado no aparecía en ningún grupo, que es justo cuando más falta hace.
ALTER TABLE rep_profesionales ADD COLUMN cargo_habitual TEXT;
ALTER TABLE rep_profesionales ADD COLUMN disponible     INTEGER NOT NULL DEFAULT 1;

-- Los cargos, con sus variantes. En los datos de GBO el mismo puesto aparece como «Especialista de
-- estructuras» y «Especialista en estructuras», y cada variante abre su propio grupo en pantalla.
CREATE TABLE cargos (
  id        TEXT PRIMARY KEY,                   -- CAR-0001
  nombre    TEXT NOT NULL UNIQUE,               -- el nombre canónico
  alias     TEXT NOT NULL DEFAULT '[]',         -- JSON: las otras formas de escribirlo
  orden     INTEGER NOT NULL DEFAULT 100,       -- para listarlos como se arma un plantel
  activo    INTEGER NOT NULL DEFAULT 1,
  creado_en TEXT NOT NULL
);

-- La parte fija del plantel de un tipo de convocatoria. Se crea guardando un plantel ya armado,
-- no llenando un formulario de configuración.
CREATE TABLE plantel_plantillas (
  id         TEXT PRIMARY KEY,                  -- PLT-0001
  nombre     TEXT NOT NULL,                     -- «Supervisión de obra vial»
  notas      TEXT,
  creado_en  TEXT NOT NULL,
  creado_por TEXT
);

CREATE TABLE plantel_plantilla_cargos (
  id             TEXT PRIMARY KEY,              -- PTC-0001
  plantilla_id   TEXT NOT NULL REFERENCES plantel_plantillas(id) ON DELETE CASCADE,
  orden          INTEGER NOT NULL,
  cargo          TEXT NOT NULL,
  profesional_id TEXT REFERENCES rep_profesionales(id) ON DELETE SET NULL,  -- quien suele ocuparlo
  notas          TEXT
);
CREATE INDEX idx_ptc_plantilla ON plantel_plantilla_cargos(plantilla_id, orden);

-- El plantel de un concurso concreto.
CREATE TABLE planteles (
  id           TEXT PRIMARY KEY,                -- PLA-0001
  proceso_id   TEXT REFERENCES procesos(id) ON DELETE CASCADE,
  nombre       TEXT NOT NULL,
  plantilla_id TEXT REFERENCES plantel_plantillas(id) ON DELETE SET NULL,
  requisitos   TEXT,                            -- el texto de personal que se pegó, tal cual
  creado_en    TEXT NOT NULL,
  creado_por   TEXT
);
CREATE INDEX idx_planteles_proceso ON planteles(proceso_id);

-- Una fila por puesto: lo que piden las bases y a quién se le asigna.
CREATE TABLE plantel_filas (
  id             TEXT PRIMARY KEY,              -- PLF-0001
  plantel_id     TEXT NOT NULL REFERENCES planteles(id) ON DELETE CASCADE,
  orden          INTEGER NOT NULL,
  cargo          TEXT NOT NULL,
  perfil         TEXT,                          -- profesión, años y experiencia que exigen las bases
  anios_min      REAL,
  profesional_id TEXT REFERENCES rep_profesionales(id) ON DELETE SET NULL,
  estado         TEXT NOT NULL DEFAULT 'por_cubrir'
                 CHECK (estado IN ('por_cubrir', 'propuesto', 'confirmado', 'descartado')),
  origen         TEXT NOT NULL DEFAULT 'manual'
                 CHECK (origen IN ('plantilla', 'requisitos', 'manual')),
  notas          TEXT
);
CREATE INDEX idx_plantel_filas ON plantel_filas(plantel_id, orden);

-- Los cargos con los que GBO viene trabajando, agrupando las variantes que traía el histórico: el
-- mismo puesto figuraba como «Especialista de estructuras» y «Especialista en estructuras», y cada
-- forma de escribirlo abría su propio grupo. Esta lista se edita en Configuración.
INSERT INTO cargos (id, nombre, alias, orden, creado_en) VALUES
  ('CAR-0001', 'Jefe de supervisión',                        '["Supervisor","Supervisor de obras civiles"]', 10, datetime('now')),
  ('CAR-0002', 'Residente de obra',                          '["Ingeniero residente"]', 20, datetime('now')),
  ('CAR-0003', 'Especialista en estructuras',                '["Especialista de estructuras","Especialista en estructuras y obras de arte"]', 30, datetime('now')),
  ('CAR-0004', 'Especialista en instalaciones sanitarias',   '["Especialista sanitario","Especialista de instalaciones sanitarias"]', 40, datetime('now')),
  ('CAR-0005', 'Especialista en instalaciones eléctricas',   '["Ingeniero electricista"]', 50, datetime('now')),
  ('CAR-0006', 'Especialista en calidad',                    '["Responsable de calidad","Ingeniera de calidad","Especialista de calidad","Especialista en control de calidad"]', 60, datetime('now')),
  ('CAR-0007', 'Especialista en seguridad y salud',          '["Responsable de seguridad y salud ocupacional","Ingeniero de seguridad de obra","Especialista en seguridad","Especialista en seguridad y medio ambiente"]', 70, datetime('now')),
  ('CAR-0008', 'Especialista en suelos y pavimentos',        '[]', 80, datetime('now')),
  ('CAR-0009', 'Especialista en hidrología y drenaje',       '["Especialista en hidrología y drenaje vial"]', 90, datetime('now')),
  ('CAR-0010', 'Especialista en puentes y obras de arte',    '["Especialista en puentes, obras de arte y drenaje"]', 100, datetime('now')),
  ('CAR-0011', 'Especialista en metrados, costos y valorizaciones', '["Ingeniero de metrados, costos y valorizaciones","Especialista en metrados, costos y presupuestos","Especialista de planeamiento y costos"]', 110, datetime('now')),
  ('CAR-0012', 'Especialista en trazo y topografía',         '["Especialista en trazo, topografía y diseño vial","Especialista en topografía"]', 120, datetime('now')),
  ('CAR-0013', 'Especialista en impacto ambiental',          '["Ingeniera en impacto ambiental","Especialista socioambiental"]', 130, datetime('now')),
  ('CAR-0014', 'Especialista social',                        '[]', 140, datetime('now')),
  ('CAR-0015', 'Especialista en arqueología',                '[]', 150, datetime('now'));
