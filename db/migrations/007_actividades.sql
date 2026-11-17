-- Actividades que el equipo agrega a mano dentro de cada paso de una postulación.
CREATE TABLE actividades (
  id          INTEGER PRIMARY KEY,
  paso_id     INTEGER NOT NULL REFERENCES pasos_postulacion (id),
  nombre      TEXT NOT NULL,
  creada_en   TEXT NOT NULL,
  creada_por  TEXT REFERENCES users (id),
  hecha_en    TEXT,
  hecha_por   TEXT REFERENCES users (id)
);
CREATE INDEX idx_actividades_paso ON actividades (paso_id);
