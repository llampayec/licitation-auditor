-- Lo que una persona revisó a mano, con su nombre y la fecha.
--
-- La plataforma comprueba lo que puede y deja anotado el resto. Hasta aquí ese resto no tenía dónde
-- registrarse: alguien consultaba Infobras, confirmaba que las fechas cuadraban, cerraba la pestaña,
-- y el reporte seguía diciendo «sin consultar». El siguiente lo repetía y nadie veía el avance.
--
-- Una marca por ítem y por obra: se reemplaza al volver a marcar, porque lo que importa es el
-- estado actual y quién lo dejó así.
CREATE TABLE IF NOT EXISTS rep_comprobaciones (
  id TEXT PRIMARY KEY,
  experiencia_id TEXT NOT NULL REFERENCES rep_experiencias (id) ON DELETE CASCADE,
  clave TEXT NOT NULL,
  estado TEXT NOT NULL,
  nota TEXT,
  autor TEXT,
  fecha TEXT NOT NULL,
  UNIQUE (experiencia_id, clave)
);

CREATE INDEX IF NOT EXISTS idx_rep_comprobaciones_experiencia ON rep_comprobaciones (experiencia_id);
