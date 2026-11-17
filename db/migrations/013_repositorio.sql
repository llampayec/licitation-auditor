-- Repositorio de GBO: empresas (clientes postores y socios), profesionales, experiencia acreditable y documentos.
-- Es la memoria que se reutiliza de una propuesta a otra: lo que hoy se busca en ofertas anteriores.

CREATE TABLE rep_empresas (
  id            TEXT PRIMARY KEY,               -- EMP-0001
  nombre        TEXT NOT NULL,
  ruc           TEXT,
  pais          TEXT,
  rol           TEXT NOT NULL DEFAULT 'CLIENTE' CHECK (rol IN ('CLIENTE', 'GBO', 'SOCIO', 'OTRO')),
  representante TEXT,
  domicilio     TEXT,
  notas         TEXT,
  creado_en     TEXT NOT NULL,
  creado_por    TEXT
);
CREATE UNIQUE INDEX rep_empresas_ruc ON rep_empresas(ruc) WHERE ruc IS NOT NULL;

CREATE TABLE rep_profesionales (
  id                TEXT PRIMARY KEY,           -- PRF-0001
  nombres           TEXT NOT NULL,
  profesion         TEXT,
  colegiatura       TEXT,                       -- p. ej. CIP 123456
  fecha_colegiatura TEXT,
  especialidad      TEXT,
  notas             TEXT,
  creado_en         TEXT NOT NULL,
  creado_por        TEXT
);

-- Fuentes: archivos completos (ofertas presentadas, carpetas de un cliente). Los documentos apuntan a sus páginas.
CREATE TABLE rep_fuentes (
  id          TEXT PRIMARY KEY,                 -- FTE-0001
  nombre      TEXT NOT NULL,
  descripcion TEXT,
  ruta        TEXT NOT NULL,                    -- relativa a DATA_ROOT/repositorio
  paginas     INTEGER,
  sha256      TEXT,
  proceso     TEXT,                             -- nomenclatura del concurso, si la hay
  creado_en   TEXT NOT NULL,
  creado_por  TEXT
);

CREATE TABLE rep_documentos (
  id             TEXT PRIMARY KEY,              -- RDO-0001
  tipo           TEXT NOT NULL,                 -- RNP, contrato, conformidad, título, colegiatura, certificado de trabajo…
  titulo         TEXT NOT NULL,
  empresa_id     TEXT REFERENCES rep_empresas(id) ON DELETE SET NULL,
  profesional_id TEXT REFERENCES rep_profesionales(id) ON DELETE SET NULL,
  fuente_id      TEXT REFERENCES rep_fuentes(id) ON DELETE SET NULL,
  pagina_desde   INTEGER,
  pagina_hasta   INTEGER,
  vigencia_hasta TEXT,
  notas          TEXT,
  creado_en      TEXT NOT NULL,
  creado_por     TEXT
);
CREATE INDEX rep_documentos_empresa ON rep_documentos(empresa_id);
CREATE INDEX rep_documentos_profesional ON rep_documentos(profesional_id);

-- Experiencia: de una empresa (contratos que suman facturación) o de un profesional (cargos que suman tiempo).
CREATE TABLE rep_experiencias (
  id                TEXT PRIMARY KEY,           -- EXP-0001
  empresa_id        TEXT REFERENCES rep_empresas(id) ON DELETE CASCADE,
  profesional_id    TEXT REFERENCES rep_profesionales(id) ON DELETE CASCADE,
  contratante       TEXT,                       -- entidad o empresa que contrató
  objeto            TEXT NOT NULL,
  cargo             TEXT,                       -- para profesionales: jefe de supervisión, especialista…
  monto             REAL,
  moneda            TEXT DEFAULT 'PEN',
  participacion_pct REAL,                       -- en consorcio; la facturación acreditable es monto × participación
  fecha_inicio      TEXT,
  fecha_fin         TEXT,
  sustento          TEXT,                       -- contrato, conformidad, constancia, certificado
  documento_id      TEXT REFERENCES rep_documentos(id) ON DELETE SET NULL,
  notas             TEXT,
  creado_en         TEXT NOT NULL,
  creado_por        TEXT,
  CHECK ((empresa_id IS NULL) <> (profesional_id IS NULL))
);
CREATE INDEX rep_experiencias_empresa ON rep_experiencias(empresa_id);
CREATE INDEX rep_experiencias_profesional ON rep_experiencias(profesional_id);

-- Candidatos a postor de una convocatoria: quién puede presentarse y con qué participación (la lógica del Excel de cartera).
CREATE TABLE candidatos_postor (
  proceso_id        TEXT NOT NULL REFERENCES procesos(id) ON DELETE CASCADE,
  empresa_id        TEXT NOT NULL REFERENCES rep_empresas(id) ON DELETE CASCADE,
  participacion_pct REAL,
  estado            TEXT NOT NULL DEFAULT 'POR_CONFIRMAR' CHECK (estado IN ('POR_CONFIRMAR', 'CONFIRMADO', 'DESCARTADO')),
  nota              TEXT,
  creado_en         TEXT NOT NULL,
  creado_por        TEXT,
  PRIMARY KEY (proceso_id, empresa_id)
);

-- Experiencia que exigen las bases (por defecto, una vez el valor referencial).
ALTER TABLE procesos ADD COLUMN experiencia_exigida REAL;
