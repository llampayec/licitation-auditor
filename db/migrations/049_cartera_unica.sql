-- claves-foraneas: apagadas
--
-- Una sola cartera (decisión de Willy, 2026-12-06): el radar principal entra solo a la cartera,
-- sin que nadie pulse «Postular». Dos cambios lo permiten.
--
-- 1. La nomenclatura deja de ser única por sí sola. En el SEACE es única dentro de una entidad,
--    no entre entidades: «LP-SM-1-2026-MDQ-1» la usan Quiruvilca y Quinches, y al 6/12 hay 8
--    pares así entre las 301 convocatorias abiertas del radar principal. Pasa a ser única junto
--    con la entidad. La entidad vacía cuenta como un valor: dos filas sin entidad con la misma
--    nomenclatura siguen chocando, como antes.
--
-- 2. La decisión que el Excel nunca tomó se dice como tal. La importación ponía «EVALUANDO» a toda
--    fila que no dijera «próximo a presentar»: era el valor por omisión, no una evaluación. Con
--    GO / REVISAR / NO GO, «EVALUANDO» pasa a significar REVISAR, y dejarlas así diría que alguien
--    pidió revisar 106 convocatorias. Vuelven a «POR_REVISAR» («Por evaluar») las que nunca tuvieron
--    una decisión escrita por una persona; la única que sí la tuvo queda como estaba.
--
-- La tabla se reconstruye porque SQLite no deja quitar un UNIQUE. Con las claves foráneas apagadas
-- (lo hace `migrar`, por la primera línea de este archivo): con ellas encendidas, borrar la tabla
-- vieja borraría en cascada los planteles y los candidatos a postor. El orden es el de la
-- migración 044: tabla nueva con nombre provisional, copia, borrar la vieja, renombrar.

CREATE TABLE procesos_nueva (
  id                     TEXT PRIMARY KEY,                -- PRO-0001
  nomenclatura           TEXT,                            -- NULL para procesos fuera del SEACE
  origen                 TEXT NOT NULL CHECK (origen IN ('SEACE', 'MANUAL')),
  portal                 TEXT,
  ocid                   TEXT,
  entidad                TEXT,
  objeto                 TEXT,
  tipo                   TEXT,
  valor_referencial      REAL,
  moneda                 TEXT,
  estado                 TEXT,
  etapa                  TEXT,
  comite                 TEXT,
  ficha_url              TEXT,
  proximo_hito           TEXT,
  proximo_plazo          TEXT,
  dias_habiles           INTEGER,
  semaforo               TEXT CHECK (semaforo IN ('ROJO', 'AMBAR', 'VERDE', 'SUSPENDIDO', 'GRIS', 'NO_VERIFICADO')),
  cambio_cronograma_en   TEXT,
  verificado             TEXT CHECK (verificado IN ('SI', 'NO', 'NO_ENCONTRADO')),
  ultima_verificacion    TEXT,
  ultima_revision_ficha  TEXT,
  cerrado_en             TEXT,
  revision_pendiente     INTEGER NOT NULL DEFAULT 0,
  motivo_revision        TEXT,
  proceso_anterior_id    TEXT REFERENCES procesos (id),
  linea                  TEXT,
  cliente                TEXT,
  -- POR_REVISAR = Por evaluar · EVALUANDO = REVISAR · PARTICIPAR = GO · DESCARTADO = NO GO.
  decision               TEXT NOT NULL DEFAULT 'POR_REVISAR'
                         CHECK (decision IN ('POR_REVISAR', 'EVALUANDO', 'PARTICIPAR', 'PRESENTADO', 'DESCARTADO')),
  responsable_id         TEXT REFERENCES users (id),
  experiencia_requerida  TEXT,
  observaciones          TEXT,
  enlace_bases           TEXT,
  participante_registrado INTEGER NOT NULL DEFAULT 0,
  origen_migracion       TEXT,
  creado_en              TEXT NOT NULL,
  creado_por             TEXT NOT NULL,
  actualizado_en         TEXT NOT NULL,
  experiencia_exigida    REAL,
  acciones_leidas_en     TEXT,
  familia                TEXT,
  sector                 TEXT
);

INSERT INTO procesos_nueva SELECT
  id, nomenclatura, origen, portal, ocid, entidad, objeto, tipo, valor_referencial, moneda, estado, etapa, comite,
  ficha_url, proximo_hito, proximo_plazo, dias_habiles, semaforo, cambio_cronograma_en, verificado,
  ultima_verificacion, ultima_revision_ficha, cerrado_en, revision_pendiente, motivo_revision, proceso_anterior_id,
  linea, cliente, decision, responsable_id, experiencia_requerida, observaciones, enlace_bases,
  participante_registrado, origen_migracion, creado_en, creado_por, actualizado_en, experiencia_exigida,
  acciones_leidas_en, familia, sector
FROM procesos;

DROP TABLE procesos;
ALTER TABLE procesos_nueva RENAME TO procesos;

CREATE INDEX procesos_proximo_plazo ON procesos (proximo_plazo);
CREATE INDEX procesos_semaforo ON procesos (semaforo);
CREATE INDEX procesos_revision ON procesos (revision_pendiente);
CREATE INDEX idx_procesos_familia ON procesos (familia);
CREATE INDEX idx_procesos_sector ON procesos (sector);
CREATE INDEX procesos_nomenclatura ON procesos (nomenclatura);
CREATE UNIQUE INDEX procesos_nomenclatura_entidad ON procesos (nomenclatura, IFNULL(entidad, ''));

-- La decisión por omisión del Excel, dicha como lo que es. Primero el rastro, después el cambio.
INSERT INTO historial (fecha, autor, proceso_id, campo, valor_anterior, valor_nuevo, tipo)
SELECT strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 'sistema', p.id, 'decision', 'EVALUANDO', 'POR_REVISAR', 'MIGRACION'
FROM procesos p
WHERE p.decision = 'EVALUANDO'
  AND NOT EXISTS (SELECT 1 FROM historial h WHERE h.proceso_id = p.id AND h.campo = 'decision' AND h.tipo <> 'MIGRACION');

UPDATE procesos SET decision = 'POR_REVISAR'
WHERE decision = 'EVALUANDO'
  AND NOT EXISTS (SELECT 1 FROM historial h WHERE h.proceso_id = procesos.id AND h.campo = 'decision' AND h.tipo <> 'MIGRACION');
