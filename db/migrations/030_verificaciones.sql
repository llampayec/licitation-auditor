-- Las verificaciones hechas, guardadas tal como salieron el día que se hicieron.
--
-- Hasta aquí el reporte se calculaba al abrirlo, y eso sirve para trabajar pero no para acreditar:
-- si mañana alguien corrige una fecha, el reporte de ayer cambia solo y ya no dice qué se revisó
-- antes de presentar. Una verificación es un acto con fecha, de modo que se guarda su contenido
-- completo y no se vuelve a calcular.
--
-- `documento_id` queda para verificar un certificado suelto en vez del profesional entero.
CREATE TABLE IF NOT EXISTS rep_verificaciones (
  id TEXT PRIMARY KEY,
  profesional_id TEXT NOT NULL REFERENCES rep_profesionales (id) ON DELETE CASCADE,
  documento_id TEXT REFERENCES rep_documentos (id) ON DELETE SET NULL,
  generado_en TEXT NOT NULL,
  generado_por TEXT,
  bloquean INTEGER NOT NULL DEFAULT 0,
  restan INTEGER NOT NULL DEFAULT 0,
  faltan INTEGER NOT NULL DEFAULT 0,
  contenido TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rep_verificaciones_profesional
  ON rep_verificaciones (profesional_id, generado_en DESC);
