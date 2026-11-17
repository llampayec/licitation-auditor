-- Control de calidad documental: compara las bases de un procedimiento con el expediente preparado para el cliente.
-- Decisión de diseño (docs/decisiones.md): los archivos originales viven en disco (DATA_ROOT/revisiones/REV-xxxx/originales,
-- de solo lectura) y el estado operativo (texto por página, requisitos, corridas, evaluaciones, correcciones) en SQLite,
-- igual que el resto de la plataforma. Las corridas no se sobrescriben: cada ejecución crea una corrida nueva.

CREATE TABLE qc_revisiones (
  id                       TEXT PRIMARY KEY,                -- REV-0001
  proceso_id               TEXT REFERENCES procesos (id),
  postulacion_id           TEXT REFERENCES postulaciones (id),
  nombre                   TEXT NOT NULL,                   -- nomenclatura o nombre libre
  cliente                  TEXT,
  entidad                  TEXT,
  objeto                   TEXT NOT NULL CHECK (objeto IN ('bienes', 'servicios', 'consultoria', 'obras')),
  fecha_presentacion       TEXT,
  creado_por               TEXT NOT NULL REFERENCES users (id),
  creado_en                TEXT NOT NULL,
  requisitos_aprobados_en  TEXT,
  requisitos_aprobados_por TEXT REFERENCES users (id)
);
CREATE INDEX idx_qc_revisiones_proceso ON qc_revisiones (proceso_id);

CREATE TABLE qc_documentos (
  id                INTEGER PRIMARY KEY,
  revision_id       TEXT NOT NULL REFERENCES qc_revisiones (id) ON DELETE CASCADE,
  codigo            TEXT NOT NULL,                          -- DOC-0001
  rol               TEXT NOT NULL CHECK (rol IN ('bases', 'expediente')),
  nombre_original   TEXT NOT NULL,
  ruta              TEXT NOT NULL,                          -- relativa a la carpeta de la revisión
  sha256            TEXT NOT NULL,
  bytes             INTEGER NOT NULL,
  mime              TEXT,
  paginas           INTEGER,
  paginas_legibles  INTEGER,
  legibilidad       TEXT CHECK (legibilidad IN ('legible', 'parcial', 'ilegible')),
  tipo              TEXT,
  fecha_doc         TEXT,
  emisor            TEXT,
  idioma            TEXT,                                   -- es | en | zh | otro
  traduccion_de     TEXT,                                   -- código del documento original
  discrepancias     TEXT,                                   -- JSON: diferencias entre original y traducción
  duplicado_de      TEXT,
  observaciones     TEXT,
  estado            TEXT NOT NULL DEFAULT 'registrado' CHECK (estado IN ('registrado', 'procesando', 'procesado', 'error')),
  error             TEXT,
  subido_por        TEXT NOT NULL REFERENCES users (id),
  subido_en         TEXT NOT NULL,
  UNIQUE (revision_id, codigo)
);

CREATE TABLE qc_paginas (
  documento_id  INTEGER NOT NULL REFERENCES qc_documentos (id) ON DELETE CASCADE,
  pagina        INTEGER NOT NULL,
  texto         TEXT NOT NULL,
  origen        TEXT NOT NULL CHECK (origen IN ('texto', 'ocr')),
  caracteres    INTEGER NOT NULL,
  legible       INTEGER NOT NULL,
  confianza_ocr REAL,
  PRIMARY KEY (documento_id, pagina)
);

CREATE TABLE qc_requisitos (
  revision_id          TEXT NOT NULL REFERENCES qc_revisiones (id) ON DELETE CASCADE,
  codigo               TEXT NOT NULL,                       -- REQ-001
  orden                INTEGER NOT NULL,
  categoria            TEXT NOT NULL CHECK (categoria IN ('admision', 'calificacion', 'factor_evaluacion', 'obligacion_ejecucion', 'informativo')),
  eliminatorio         INTEGER NOT NULL DEFAULT 0,
  peso                 REAL NOT NULL DEFAULT 1,
  descripcion          TEXT NOT NULL,
  condicion            TEXT NOT NULL DEFAULT '',
  evidencia_pedida     TEXT NOT NULL DEFAULT '',
  documentos_esperados TEXT NOT NULL DEFAULT '[]',          -- JSON
  criterio             TEXT NOT NULL DEFAULT '',
  numerico             TEXT,                                -- JSON { kind, value, unit, aggregation }
  vigencia             TEXT,                                -- JSON { must_be_valid_at }
  referencias          TEXT NOT NULL DEFAULT '[]',          -- JSON [{ documento, pagina, numeral }]
  version_bases        TEXT,
  estado_revision      TEXT NOT NULL DEFAULT 'borrador'
                       CHECK (estado_revision IN ('borrador', 'aprobado', 'editado', 'anadido_manual', 'eliminado')),
  PRIMARY KEY (revision_id, codigo)
);

CREATE TABLE qc_corridas (
  id             TEXT PRIMARY KEY,                          -- RUN-20261112-101200
  revision_id    TEXT NOT NULL REFERENCES qc_revisiones (id) ON DELETE CASCADE,
  iniciada_en    TEXT NOT NULL,
  terminada_en   TEXT,
  estado         TEXT NOT NULL CHECK (estado IN ('en_curso', 'terminada', 'fallida')),
  etapa          TEXT,
  progreso       TEXT,
  proveedor      TEXT NOT NULL,
  modelo         TEXT NOT NULL,
  usuario        TEXT NOT NULL REFERENCES users (id),
  uso            TEXT NOT NULL DEFAULT '{}',                -- JSON por etapa: llamadas, tokens, costo
  veredicto      TEXT,                                      -- JSON
  error          TEXT,
  versiones      TEXT NOT NULL DEFAULT '{}'                 -- JSON: instrucciones y reglas usadas
);

CREATE TABLE qc_evidencias (
  corrida_id      TEXT NOT NULL REFERENCES qc_corridas (id) ON DELETE CASCADE,
  codigo          TEXT NOT NULL,                            -- EVI-0001
  documento       TEXT NOT NULL,                            -- código DOC-xxxx
  pagina          INTEGER NOT NULL,
  extracto        TEXT NOT NULL,
  datos           TEXT NOT NULL DEFAULT '{}',               -- JSON normalizado
  fecha_doc       TEXT,
  emisor          TEXT,
  requisitos      TEXT NOT NULL DEFAULT '[]',               -- JSON de códigos REQ
  confianza       REAL,
  origen_ocr      INTEGER NOT NULL DEFAULT 0,
  contradicciones TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (corrida_id, codigo)
);

CREATE TABLE qc_evaluaciones (
  corrida_id        TEXT NOT NULL REFERENCES qc_corridas (id) ON DELETE CASCADE,
  requisito         TEXT NOT NULL,
  estado            TEXT NOT NULL CHECK (estado IN ('CUMPLE', 'NO CUMPLE', 'NO DETERMINABLE')),
  razon             TEXT NOT NULL DEFAULT '',
  evidencia         TEXT NOT NULL DEFAULT '[]',             -- JSON [{ evidence_id, documento, pagina, extracto }]
  faltante          TEXT NOT NULL DEFAULT '[]',
  contradicciones   TEXT NOT NULL DEFAULT '[]',
  chequeo_numerico  TEXT,
  chequeo_vigencia  TEXT,
  confianza         REAL,
  intentos          INTEGER NOT NULL DEFAULT 1,
  excepcion         TEXT,
  instruccion       TEXT,
  evaluada_en       TEXT NOT NULL,
  correccion_estado TEXT CHECK (correccion_estado IN ('CUMPLE', 'NO CUMPLE', 'NO DETERMINABLE')),
  correccion_motivo TEXT,
  correccion_autor  TEXT REFERENCES users (id),
  correccion_en     TEXT,
  analisis_falla    TEXT,                                   -- JSON del análisis bajo demanda
  PRIMARY KEY (corrida_id, requisito)
);

-- Bitácora de solo agregado: aprobaciones, ediciones de requisitos y correcciones de resultados.
CREATE TABLE qc_bitacora (
  id           INTEGER PRIMARY KEY,
  revision_id  TEXT NOT NULL REFERENCES qc_revisiones (id) ON DELETE CASCADE,
  corrida_id   TEXT,
  tipo         TEXT NOT NULL,
  entidad      TEXT,
  campo        TEXT,
  antes        TEXT,
  despues      TEXT,
  motivo       TEXT,
  autor        TEXT NOT NULL,
  en           TEXT NOT NULL
);

CREATE TRIGGER qc_bitacora_sin_cambios BEFORE UPDATE ON qc_bitacora
BEGIN SELECT RAISE(ABORT, 'La bitácora de control de calidad es de solo agregado'); END;
