-- Cada decisión sobre una obra, para siempre.
--
-- `rep_comprobaciones` guarda el estado actual y se reemplaza al volver a marcar: es lo que se
-- muestra. Esta tabla guarda cada marca y cada «deshacer» como una fila nueva, y nunca se edita ni
-- se borra. La plataforma existe para responder quién dijo qué y cuándo; con solo el estado
-- actual, el primer juicio desaparecía en cuanto alguien lo cambiaba.
CREATE TABLE IF NOT EXISTS rep_comprobaciones_historial (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  experiencia_id TEXT NOT NULL,
  clave TEXT NOT NULL,
  -- CONFORME, OBSERVADA o QUITADA (alguien deshizo la marca).
  estado TEXT NOT NULL,
  nota TEXT,
  autor TEXT,
  fecha TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rep_comprobaciones_historial ON rep_comprobaciones_historial (experiencia_id, fecha);

-- Lo que ya estaba marcado entra al historial con su fecha original.
INSERT INTO rep_comprobaciones_historial (experiencia_id, clave, estado, nota, autor, fecha)
SELECT experiencia_id, clave, estado, nota, autor, fecha FROM rep_comprobaciones
 WHERE NOT EXISTS (SELECT 1 FROM rep_comprobaciones_historial);
