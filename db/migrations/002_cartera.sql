-- Módulo de seguimiento de la cartera de procesos (§4 de la especificación)
-- Ajustes de diseño respecto a la especificación original (ver docs/decisiones.md):
--   * Revisión asistida: el sistema marca los procesos que hay que mirar en el SEACE
--     (procesos.revision_pendiente, motivo_revision) y la extensión del navegador entrega el
--     cronograma de la ficha abierta por una persona (hitos.fuente = FICHA_SEACE, tabla capturas_ficha).
--   * hitos.fuente admite CORREO_SEACE (notificaciones del SEACE leídas del buzón, opcional).
--   * hitos.estado_dato admite REVISAR_EN_SEACE.
--   * procesos.participante_registrado indica si GBO o un socio recibe los correos del SEACE.

CREATE TABLE procesos (
  id                     TEXT PRIMARY KEY,                -- PRO-0001
  nomenclatura           TEXT UNIQUE,                     -- NULL para procesos fuera del SEACE
  origen                 TEXT NOT NULL CHECK (origen IN ('SEACE', 'MANUAL')),
  portal                 TEXT,
  ocid                   TEXT,
  -- seace
  entidad                TEXT,
  objeto                 TEXT,
  tipo                   TEXT,
  valor_referencial      REAL,
  moneda                 TEXT,
  estado                 TEXT,
  etapa                  TEXT,
  comite                 TEXT,
  ficha_url              TEXT,
  -- calculados
  proximo_hito           TEXT,
  proximo_plazo          TEXT,
  dias_habiles           INTEGER,
  semaforo               TEXT CHECK (semaforo IN ('ROJO', 'AMBAR', 'VERDE', 'SUSPENDIDO', 'GRIS', 'NO_VERIFICADO')),
  cambio_cronograma_en   TEXT,
  verificado             TEXT CHECK (verificado IN ('SI', 'NO', 'NO_ENCONTRADO')),
  ultima_verificacion    TEXT,
  ultima_revision_ficha  TEXT,
  cerrado_en             TEXT,
  revision_pendiente     INTEGER NOT NULL DEFAULT 0,
  motivo_revision        TEXT,
  proceso_anterior_id    TEXT REFERENCES procesos (id),
  -- equipo
  linea                  TEXT,
  cliente                TEXT,
  decision               TEXT NOT NULL DEFAULT 'POR_REVISAR'
                         CHECK (decision IN ('POR_REVISAR', 'EVALUANDO', 'PARTICIPAR', 'PRESENTADO', 'DESCARTADO')),
  responsable_id         TEXT REFERENCES users (id),
  experiencia_requerida  TEXT,
  observaciones          TEXT,
  enlace_bases           TEXT,
  participante_registrado INTEGER NOT NULL DEFAULT 0,
  -- trazabilidad
  origen_migracion       TEXT,
  creado_en              TEXT NOT NULL,
  creado_por             TEXT NOT NULL,
  actualizado_en         TEXT NOT NULL
);

CREATE TABLE hitos (
  id             INTEGER PRIMARY KEY,
  proceso_id     TEXT NOT NULL REFERENCES procesos (id),
  tipo           TEXT NOT NULL CHECK (tipo IN ('CONVOCATORIA', 'CONSULTAS', 'INTEGRACION', 'PRESENTACION', 'BUENA_PRO', 'CONSENTIMIENTO')),
  fecha          TEXT,
  hora           TEXT,
  valor_texto    TEXT,
  fuente         TEXT NOT NULL CHECK (fuente IN ('SEACE', 'FICHA_SEACE', 'CORREO_SEACE', 'MANUAL', 'MIGRACION')),
  estado_dato    TEXT NOT NULL CHECK (estado_dato IN ('CONFIRMADO', 'NO_VERIFICADO', 'MANUAL', 'CONFIRMAR_EN_SEACE', 'REVISAR_EN_SEACE')),
  confirmado_en  TEXT,
  autor          TEXT NOT NULL,
  UNIQUE (proceso_id, tipo)
);

CREATE TABLE historial (
  id              INTEGER PRIMARY KEY,
  fecha           TEXT NOT NULL,
  ejecucion_id    TEXT,
  autor           TEXT NOT NULL,                           -- 'sistema' o id de usuario
  proceso_id      TEXT,
  campo           TEXT,
  valor_anterior  TEXT,
  valor_nuevo     TEXT,
  tipo            TEXT NOT NULL CHECK (tipo IN ('ALTA', 'CAMBIO', 'EDICION', 'DIFERENCIA', 'MIGRACION', 'RECONVOCATORIA', 'REACTIVACION', 'AVISO', 'CONFIGURACION'))
);

CREATE TRIGGER historial_sin_update BEFORE UPDATE ON historial
BEGIN SELECT RAISE(ABORT, 'historial es de solo agregado'); END;
CREATE TRIGGER historial_sin_delete BEFORE DELETE ON historial
BEGIN SELECT RAISE(ABORT, 'historial es de solo agregado'); END;

CREATE TABLE ejecuciones (
  id              TEXT PRIMARY KEY,
  inicio          TEXT NOT NULL,
  fin             TEXT,
  resultado       TEXT NOT NULL CHECK (resultado IN ('OK', 'ERROR', 'OMITIDA_POR_RESPALDO', 'EN_CURSO')),
  modo            TEXT NOT NULL CHECK (modo IN ('PROGRAMADA', 'RESPALDO', 'A_PEDIDO')),
  usuario         TEXT,
  consultados     INTEGER NOT NULL DEFAULT 0,
  actualizados    INTEGER NOT NULL DEFAULT 0,
  sin_cambios     INTEGER NOT NULL DEFAULT 0,
  no_verificados  INTEGER NOT NULL DEFAULT 0,
  no_encontrados  INTEGER NOT NULL DEFAULT 0,
  diferencias     INTEGER NOT NULL DEFAULT 0,
  cobertura       REAL,
  errores         TEXT
);
-- Candado: solo puede existir una ejecución EN_CURSO a la vez.
CREATE UNIQUE INDEX ejecuciones_una_en_curso ON ejecuciones (resultado) WHERE resultado = 'EN_CURSO';

CREATE TABLE configuracion (
  clave  TEXT PRIMARY KEY,
  valor  TEXT NOT NULL
);

CREATE TABLE notificaciones_seace (
  id             INTEGER PRIMARY KEY,
  mensaje_id     TEXT NOT NULL UNIQUE,                     -- Message-ID del correo
  recibido_en    TEXT NOT NULL,
  remitente      TEXT,
  asunto         TEXT,
  nomenclatura   TEXT,
  proceso_id     TEXT REFERENCES procesos (id),
  tipo           TEXT,                                     -- PRORROGA, ABSOLUCION, INTEGRACION, BUENA_PRO, OTRO
  resultado      TEXT NOT NULL CHECK (resultado IN ('APLICADA', 'SIN_CAMBIOS', 'POR_REVISAR', 'DESCARTADA')),
  detalle        TEXT,
  cuerpo         TEXT
);

-- Cada lectura de ficha entregada por la extensión, tal como llegó (trazabilidad).
CREATE TABLE capturas_ficha (
  id             INTEGER PRIMARY KEY,
  proceso_id     TEXT NOT NULL REFERENCES procesos (id),
  capturado_en   TEXT NOT NULL,
  usuario        TEXT NOT NULL,
  nomenclatura   TEXT NOT NULL,
  cronograma     TEXT NOT NULL,                           -- JSON: [{etapa, inicio, fin}]
  html_hash      TEXT,
  cambios        INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE migracion_propuesta (
  id              INTEGER PRIMARY KEY,
  origen          TEXT NOT NULL,                           -- 'HOSPITALES!B12'
  nomenclatura    TEXT,
  linea           TEXT,
  metodo          TEXT NOT NULL CHECK (metodo IN ('PARSER', 'IA')),
  texto_original  TEXT NOT NULL,
  propuesta       TEXT NOT NULL,                           -- JSON
  diferencias     TEXT,                                    -- JSON contra la fuente OCDS
  estado          TEXT NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE', 'APROBADA', 'DESCARTADA')),
  revisado_por    TEXT,
  revisado_en     TEXT
);

CREATE INDEX procesos_proximo_plazo ON procesos (proximo_plazo);
CREATE INDEX procesos_semaforo ON procesos (semaforo);
CREATE INDEX procesos_revision ON procesos (revision_pendiente);
CREATE INDEX hitos_proceso ON hitos (proceso_id);
CREATE INDEX historial_proceso_fecha ON historial (proceso_id, fecha);

INSERT INTO configuracion (clave, valor) VALUES
  ('umbral_rojo', '2'),
  ('umbral_ambar', '5'),
  ('destinatarios', '[]'),
  ('revision_tarde', 'false'),
  ('hora_ejecucion', '12:00'),
  ('hora_correo', '12:15');
