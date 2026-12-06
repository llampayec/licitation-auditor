-- Una oportunidad responde una sola pregunta: ¿entra a la cartera o no entra?
--
-- Hasta aquí llevaba cuatro estados —NUEVA, EVALUANDO, POSTULAR, DESCARTADA— y los dos del medio
-- duplicaban lo que el proceso ya sabía. Al evaluar una oportunidad se creaba el proceso con
-- decision='EVALUANDO' y además se marcaba la oportunidad 'EVALUANDO'; al postularla, el proceso
-- pasaba a 'PARTICIPAR' y la oportunidad a 'POSTULAR'. El mismo hecho escrito en dos tablas, que es
-- exactamente la forma en que dos tablas se desincronizan.
--
-- Quedan tres: NUEVA mientras nadie decide, EN_CARTERA cuando pasó y tiene proceso, DESCARTADA con
-- su motivo. Lo que ocurre después es asunto de procesos.decision, que ya tiene el vocabulario
-- completo: POR_REVISAR, EVALUANDO, PARTICIPAR, PRESENTADO, DESCARTADO.
--
-- La tabla se reconstruye porque SQLite no deja alterar un CHECK, y el orden importa. Renombrar
-- primero la tabla vieja hace que SQLite reescriba la clave foránea de postulaciones para que
-- apunte al nombre nuevo, y al borrarla queda colgando; PRAGMA legacy_alter_table no lo evita
-- dentro de la transacción en que corren las migraciones. El orden correcto es crear la tabla
-- nueva con nombre provisional, copiar, borrar la vieja y recién entonces renombrar: el único
-- renombre es hacia «oportunidades», y nada apunta al nombre provisional.

CREATE TABLE oportunidades_nueva (
  id                TEXT PRIMARY KEY,               -- OPO-0001
  ocid              TEXT NOT NULL UNIQUE,
  nomenclatura      TEXT,
  entidad           TEXT,
  objeto            TEXT,
  tipo              TEXT,
  categoria         TEXT,
  region            TEXT,
  valor_referencial REAL,
  moneda            TEXT,
  publicada_en      TEXT,                           -- fecha de convocatoria (inicio del paso 1)
  detectada_en      TEXT NOT NULL,                  -- cuándo la encontró la búsqueda (fin del paso 1)
  presentacion      TEXT,
  criterio_id       INTEGER REFERENCES criterios_busqueda (id),
  linea_sugerida    TEXT,
  estado            TEXT NOT NULL DEFAULT 'NUEVA'
                    CHECK (estado IN ('NUEVA', 'EN_CARTERA', 'DESCARTADA')),
  motivo_descarte   TEXT,
  nota              TEXT,
  decidida_en       TEXT,
  decidida_por      TEXT REFERENCES users (id),
  proceso_id        TEXT REFERENCES procesos (id),
  ejecucion_id      TEXT REFERENCES ejecuciones (id),
  manual            TEXT,
  fuente            TEXT NOT NULL DEFAULT 'SEACE',
  url               TEXT
);

INSERT INTO oportunidades_nueva (
  id, ocid, nomenclatura, entidad, objeto, tipo, categoria, region, valor_referencial, moneda,
  publicada_en, detectada_en, presentacion, criterio_id, linea_sugerida, estado,
  motivo_descarte, nota, decidida_en, decidida_por, proceso_id, ejecucion_id, manual, fuente, url)
SELECT
  id, ocid, nomenclatura, entidad, objeto, tipo, categoria, region, valor_referencial, moneda,
  publicada_en, detectada_en, presentacion, criterio_id, linea_sugerida,
  CASE estado WHEN 'EVALUANDO' THEN 'EN_CARTERA' WHEN 'POSTULAR' THEN 'EN_CARTERA' ELSE estado END,
  motivo_descarte, nota, decidida_en, decidida_por, proceso_id, ejecucion_id, manual, fuente, url
FROM oportunidades;

DROP TABLE oportunidades;

ALTER TABLE oportunidades_nueva RENAME TO oportunidades;

CREATE INDEX idx_oportunidades_estado ON oportunidades (estado, detectada_en);

-- Las que ya existen en las dos tablas quedan enlazadas.
--
-- La importación del Excel del 01-12 creó como procesos diecisiete convocatorias que el barrido ya
-- había detectado, y las dejó contadas dos veces: en la cartera y en la bandeja de detectadas. El
-- cruce es por nomenclatura, y sólo cuando es inequívoca: una nomenclatura que apunte a más de un
-- proceso se deja sin enlazar para que la resuelva una persona.
--
-- decidida_por queda en NULL a propósito: la decisión no se tomó en la plataforma sino en el Excel,
-- y atribuírsela a un usuario sería inventar un dato. La fecha es la de creación del proceso.

UPDATE oportunidades
   SET proceso_id = (
         SELECT p.id FROM procesos p
          WHERE p.nomenclatura = oportunidades.nomenclatura
          LIMIT 1),
       estado = 'EN_CARTERA',
       decidida_en = COALESCE(decidida_en, (
         SELECT p.creado_en FROM procesos p
          WHERE p.nomenclatura = oportunidades.nomenclatura
          LIMIT 1))
 WHERE estado = 'NUEVA'
   AND nomenclatura IS NOT NULL
   AND (SELECT COUNT(*) FROM procesos p WHERE p.nomenclatura = oportunidades.nomenclatura) = 1;
