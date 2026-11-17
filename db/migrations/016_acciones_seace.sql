-- Acciones del procedimiento publicadas en el SEACE («Ver acciones generales al procedimiento»):
-- elevaciones, pronunciamientos, integración de bases, postergaciones, suspensiones, nulidades.
CREATE TABLE acciones_seace (
  id          INTEGER PRIMARY KEY,
  proceso_id  TEXT NOT NULL REFERENCES procesos (id),
  nro         INTEGER,
  accion      TEXT NOT NULL,
  fecha       TEXT,             -- fecha y hora de publicación en el SEACE (AAAA-MM-DD HH:MM:SS)
  motivo      TEXT,
  categoria   TEXT NOT NULL,
  leida_en    TEXT NOT NULL,
  autor       TEXT NOT NULL,
  UNIQUE (proceso_id, accion, fecha, motivo)
);
CREATE INDEX acciones_seace_proceso ON acciones_seace (proceso_id);
ALTER TABLE procesos ADD COLUMN acciones_leidas_en TEXT;
