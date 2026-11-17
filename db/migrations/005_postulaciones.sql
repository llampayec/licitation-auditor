-- Seguimiento de postulaciones (docs/specs/postulaciones) — decisión 35
--   * Búsqueda diaria de convocatorias nuevas con los criterios de GBO (criterios_busqueda, oportunidades).
--   * Avance de cada postulación por los 12 pasos de la cadena de valor de la hoja de ruta
--     (pasos_catalogo, postulaciones, pasos_postulacion, puntos_control).
--   * El historial de la cartera (tabla historial) registra también los cambios de los pasos.

CREATE TABLE criterios_busqueda (
  id            INTEGER PRIMARY KEY,
  nombre        TEXT NOT NULL,
  linea         TEXT,                               -- línea sugerida al postular
  tipos         TEXT NOT NULL,                      -- JSON: tipos de procedimiento admitidos
  incluir       TEXT NOT NULL,                      -- JSON: basta una palabra del objeto
  excluir       TEXT NOT NULL DEFAULT '[]',         -- JSON: descartan aunque haya coincidencia
  valor_min     REAL,                               -- se aplica solo si la fuente publica el valor
  valor_max     REAL,
  regiones      TEXT NOT NULL DEFAULT '[]',         -- JSON: vacío = todo el país
  activo        INTEGER NOT NULL DEFAULT 1,
  creado_en     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE oportunidades (
  id                TEXT PRIMARY KEY,               -- OPO-0001
  ocid              TEXT NOT NULL UNIQUE,
  nomenclatura      TEXT,
  entidad           TEXT,
  objeto            TEXT,
  tipo              TEXT,
  categoria         TEXT,
  region            TEXT,
  valor_referencial REAL,
  moneda            TEXT,
  publicada_en      TEXT,                           -- fecha de convocatoria (inicio del paso 1)
  detectada_en      TEXT NOT NULL,                  -- cuándo la encontró la búsqueda (fin del paso 1)
  presentacion      TEXT,
  criterio_id       INTEGER REFERENCES criterios_busqueda (id),
  linea_sugerida    TEXT,
  estado            TEXT NOT NULL DEFAULT 'NUEVA'
                    CHECK (estado IN ('NUEVA', 'EVALUANDO', 'POSTULAR', 'DESCARTADA')),
  motivo_descarte   TEXT,
  nota              TEXT,
  decidida_en       TEXT,
  decidida_por      TEXT REFERENCES users (id),
  proceso_id        TEXT REFERENCES procesos (id),
  ejecucion_id      TEXT REFERENCES ejecuciones (id)
);

CREATE INDEX idx_oportunidades_estado ON oportunidades (estado, detectada_en);

CREATE TABLE pasos_catalogo (
  numero                INTEGER PRIMARY KEY,
  nombre                TEXT NOT NULL,
  responsable_propuesto TEXT,
  condicion             TEXT NOT NULL
                        CHECK (condicion IN ('SIEMPRE', 'POSTULA', 'PRESENTADA', 'GANADA', 'GANADA_A', 'GANADA_B')),
  puntos_control        TEXT NOT NULL DEFAULT '[]'  -- JSON con los nombres
);

CREATE TABLE postulaciones (
  id               TEXT PRIMARY KEY,                -- POS-0001
  proceso_id       TEXT NOT NULL UNIQUE REFERENCES procesos (id),
  oportunidad_id   TEXT REFERENCES oportunidades (id),
  cliente_postor   TEXT,
  modalidad        TEXT CHECK (modalidad IN ('A', 'B')),
  situacion        TEXT NOT NULL DEFAULT 'EVALUANDO'
                   CHECK (situacion IN ('EVALUANDO', 'EN_PREPARACION', 'PRESENTADA', 'GANADA', 'NO_GANADA', 'NO_POSTULADA', 'CERRADA')),
  resultado        TEXT CHECK (resultado IN ('GANO', 'NO_GANO', 'DESCALIFICADO_ERROR_FORMAL', 'DESIERTO', 'NULO')),
  resultado_fuente TEXT CHECK (resultado_fuente IN ('SEACE', 'MANUAL')),
  resultado_nota   TEXT,
  resultado_por_confirmar TEXT,                     -- nombre publicado cuando gana un consorcio
  monto_adjudicado REAL,
  decidida_en      TEXT,                            -- fin del paso 2; define antes/después
  motivo_descarte  TEXT,
  reconstruida     INTEGER NOT NULL DEFAULT 0,
  creado_en        TEXT NOT NULL,
  actualizado_en   TEXT NOT NULL
);

CREATE TABLE pasos_postulacion (
  id             INTEGER PRIMARY KEY,
  postulacion_id TEXT NOT NULL REFERENCES postulaciones (id),
  numero         INTEGER NOT NULL REFERENCES pasos_catalogo (numero),
  estado         TEXT NOT NULL DEFAULT 'PENDIENTE'
                 CHECK (estado IN ('PENDIENTE', 'EN_CURSO', 'TERMINADO', 'NO_APLICA')),
  responsable_id TEXT REFERENCES users (id),
  inicio         TEXT,
  fin            TEXT,
  origen_inicio  TEXT CHECK (origen_inicio IN ('SISTEMA', 'EQUIPO', 'CORRECCION', 'RECONSTRUIDO')),
  origen_fin     TEXT CHECK (origen_fin IN ('SISTEMA', 'EQUIPO', 'CORRECCION', 'RECONSTRUIDO')),
  UNIQUE (postulacion_id, numero)
);

CREATE INDEX idx_pasos_postulacion_estado ON pasos_postulacion (estado, numero);

CREATE TABLE puntos_control (
  id          INTEGER PRIMARY KEY,
  paso_id     INTEGER NOT NULL REFERENCES pasos_postulacion (id),
  orden       INTEGER NOT NULL,
  marcado_en  TEXT NOT NULL,
  marcado_por TEXT REFERENCES users (id),
  UNIQUE (paso_id, orden)
);

-- Los 12 pasos de la cadena de valor validada con GBO (hoja de ruta v7, §3 y §4).
INSERT INTO pasos_catalogo (numero, nombre, responsable_propuesto, condicion, puntos_control) VALUES
  (1,  'Búsqueda de oportunidades',              'Asistente (alertas)',             'SIEMPRE',    '[]'),
  (2,  'Decisión de postular y cliente',          'Gerencia GBO',                    'SIEMPRE',    '[]'),
  (3,  'Coordinación con el cliente postor',      'Por definir',                     'POSTULA',    '["RNP vigente","Experiencia acreditada","Garantías confirmadas"]'),
  (4,  'Propuesta técnica',                       'Mónica',                          'POSTULA',    '["Estrategia inicial","Plantel y experiencia","Visto bueno final"]'),
  (5,  'Propuesta económica',                     'Marcos Q. / Ing. 2 (revisión)',   'POSTULA',    '["Revisión técnica de costos","Estrategia de precio"]'),
  (6,  'Control de calidad y envío',              'Fiorella / Maximize / Ingenieros','POSTULA',    '["Bases y propuesta cargadas","Auditoría con IA hecha","Revisión humana","Envío"]'),
  (7,  'Seguimiento hasta la buena pro',          'Por definir',                     'PRESENTADA', '[]'),
  (8,  'Apoyo a la firma del contrato',           'Por definir',                     'GANADA',     '[]'),
  (9,  'Expediente técnico',                      'Mónica',                          'GANADA_A',   '[]'),
  (10, 'Supervisión',                             'Mónica',                          'GANADA_A',   '[]'),
  (11, 'Ejecución de obra',                       'Mónica',                          'GANADA_B',   '[]'),
  (12, 'Liquidación y cierre',                    'Mónica',                          'GANADA',     '[]');

-- Criterios de búsqueda derivados de los 87 procesos de la cartera
-- (docs/specs/postulaciones/verificacion_busqueda.md, §4).
INSERT INTO criterios_busqueda (nombre, linea, tipos, incluir, excluir, valor_min) VALUES
  ('Consultoría de obra (tipos principales)', NULL,
   '["Concurso Público para Consultoría","Licitación Pública"]',
   '["SUPERVISION","SUPERVICION","CONSULTORIA DE OBRA","EXPEDIENTE TECNICO","ELABORACION DE EXPEDIENTE","TOPOGRAFIA","GEORREFERENCIACION","MEJORAMIENTO","CREACION","CONSTRUCCION","AMPLIACION","REHABILITACION","RECUPERACION","INSTALACION","RENOVACION","EJECUCION DE OBRA"]',
   '[]', NULL),
  ('Consultoría de obra (procedimientos abreviados)', NULL,
   '["Concurso Público Abreviado","Licitación Pública Abreviada","Concurso Público de Servicios"]',
   '["SUPERVISION","SUPERVICION","CONSULTORIA DE OBRA","EXPEDIENTE TECNICO","ELABORACION DE EXPEDIENTE","TOPOGRAFIA","GEORREFERENCIACION"]',
   '[]', 1000000),
  ('Suelos y afines', 'SUELOS',
   '["Concurso Público para Consultoría","Licitación Pública","Concurso Público Abreviado","Licitación Pública Abreviada","Concurso Público de Servicios"]',
   '["GEOTECNI","GEOLOGIC","DIAMANTINA","MECANICA DE SUELOS","ESTUDIO DE SUELOS","PERFORACION"]',
   '[]', NULL);

INSERT OR IGNORE INTO configuracion (clave, valor) VALUES
  ('postulacion_fecha_corte', '2026-11-10'),
  ('postulacion_ruc_clientes', '[]'),
  ('busqueda_categorias', '["services","works"]'),
  ('busqueda_dias_atras', '7');
