-- Base común de la plataforma LICITATION-AUDITOR
CREATE TABLE users (
  id          TEXT PRIMARY KEY,
  email       TEXT NOT NULL UNIQUE COLLATE NOCASE,
  nombre      TEXT NOT NULL,
  hash        TEXT NOT NULL,
  rol         TEXT NOT NULL CHECK (rol IN ('ADMIN', 'USUARIO')) DEFAULT 'USUARIO',
  activo      INTEGER NOT NULL DEFAULT 1,
  creado_en   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
