-- Las obras que el registro oficial propone para una experiencia, a la espera de que alguien
-- confirme cuál es.
--
-- Separado de las columnas `oficial_*` de rep_experiencias a propósito: aquellas significan «esto
-- se consultó y alguien lo dio por bueno», y una propuesta sin confirmar no es eso. Meterlas en el
-- mismo sitio haría que el reporte diera por contrastada una obra que nadie miró, que es
-- exactamente lo que el Acuerdo de Sala Plena 004-2026 castiga.
--
-- Se llenan por lote antes de la revisión, para que quien verifica confirme en vez de buscar.
CREATE TABLE IF NOT EXISTS rep_oficial_candidatos (
  id             TEXT PRIMARY KEY,
  experiencia_id TEXT NOT NULL REFERENCES rep_experiencias(id) ON DELETE CASCADE,
  fuente         TEXT NOT NULL CHECK (fuente IN ('INFOBRAS', 'INVIERTE', 'ENTIDAD')),
  codigo         TEXT,
  cui            TEXT,
  snip           TEXT,
  nombre         TEXT NOT NULL,
  entidad        TEXT,
  estado         TEXT,
  fecha_inicio   TEXT,
  fecha_fin      TEXT,
  contratista    TEXT,
  ubicacion      TEXT,
  -- Cuánto se parece al nombre que declara la oferta: ordena la lista, no decide nada.
  parecido       REAL NOT NULL DEFAULT 0,
  termino        TEXT,
  buscado_en     TEXT NOT NULL,
  UNIQUE (experiencia_id, fuente, codigo)
);

CREATE INDEX IF NOT EXISTS ix_oficial_candidatos_exp ON rep_oficial_candidatos(experiencia_id);
