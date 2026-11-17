-- Toda actividad nueva lleva fecha límite; las anteriores quedan sin fecha.
ALTER TABLE actividades ADD COLUMN fecha_limite TEXT;
