-- Lo que se leyó de una página, guardado entero y para siempre.
--
-- Antes se guardaba solo el periodo y se tiraba el resto: el modelo también devuelve persona,
-- empleador, obra, cargo, colegiatura y los códigos de la obra. Guardar la lectura completa
-- convierte cada llamada en algo que se paga una vez en la vida de ese papel, y deja el dato
-- disponible para usos que todavía no existen.
--
-- La llave incluye la versión de la instrucción: al mejorar el prompt las lecturas viejas no se
-- borran ni se dan por buenas, simplemente dejan de ser la vigente.
CREATE TABLE IF NOT EXISTS rep_lecturas (
  id TEXT PRIMARY KEY,
  fuente_id TEXT NOT NULL REFERENCES rep_fuentes (id) ON DELETE CASCADE,
  pagina INTEGER NOT NULL,
  instruccion TEXT NOT NULL,
  modelo TEXT NOT NULL,
  datos TEXT NOT NULL,
  dudosos TEXT,
  leido_en TEXT NOT NULL,
  UNIQUE (fuente_id, pagina, instruccion)
);

CREATE INDEX IF NOT EXISTS idx_rep_lecturas_pagina ON rep_lecturas (fuente_id, pagina);
