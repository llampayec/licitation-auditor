-- Hasta dónde vio cada persona el centro de control. Sin esto, «lo que cambió» no tiene
-- contra qué compararse y la franja de novedades mostraría siempre lo mismo.
CREATE TABLE centro_visto (
  usuario_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  visto_en   TEXT NOT NULL
);

CREATE INDEX idx_historial_fecha ON historial (fecha);
