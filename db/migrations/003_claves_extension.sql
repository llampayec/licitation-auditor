-- Claves personales de la extensión de Chrome (revisión asistida, decisión 11).
-- Solo se guarda el resumen SHA-256 de la clave; la clave se muestra una sola vez al crearla.
CREATE TABLE claves_extension (
  id           INTEGER PRIMARY KEY,
  usuario_id   TEXT NOT NULL REFERENCES users (id),
  prefijo      TEXT NOT NULL,                 -- primeros caracteres, para identificarla en pantalla
  resumen      TEXT NOT NULL UNIQUE,          -- SHA-256 hexadecimal de la clave completa
  creada_en    TEXT NOT NULL,
  usada_en     TEXT,
  revocada_en  TEXT
);
CREATE INDEX claves_extension_usuario ON claves_extension (usuario_id);
