-- Reglas del marcado diario de procesos a revisar en el SEACE (decisión 24, MVP).
INSERT OR IGNORE INTO configuracion (clave, valor) VALUES
  ('revision_dias_plazo', '5'),        -- plazo a este número de días hábiles o menos…
  ('revision_vigencia_dias', '2'),     -- …y ficha revisada hace más de estos días hábiles → revisar
  ('revision_periodica_dias', '10');   -- sin plazos cercanos: revisar la ficha cada este número de días hábiles
