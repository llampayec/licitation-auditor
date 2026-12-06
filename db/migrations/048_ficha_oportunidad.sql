-- La ficha del SEACE también para lo detectado (paso 4 de docs/estado.md, decidido por Willy el
-- 2026-12-05: cola diaria de fichas del radar principal, consultoría primero).
--
-- La presentación de ofertas sólo la trae la ficha, y la ficha la lee una persona con la extensión:
-- el reCAPTCHA del SEACE no se automatiza. Hasta ahora la extensión sólo aceptaba procesos de la
-- cartera; una oportunidad detectada devolvía «no hay en la cartera ningún proceso».
--
-- Cada lectura queda guardada tal como llegó, igual que capturas_ficha para la cartera. Es otra
-- tabla porque aquélla exige un proceso, y una oportunidad no lo tiene hasta que se postula.
--
-- Después de una lectura, las fechas de la fila (consultas_fin, integracion, presentacion) son las
-- de la ficha y los datos abiertos dejan de escribirlas: la ficha es la fuente que manda.

CREATE TABLE capturas_ficha_oportunidad (
  id              INTEGER PRIMARY KEY,
  oportunidad_id  TEXT NOT NULL REFERENCES oportunidades (id),
  capturado_en    TEXT NOT NULL,
  usuario         TEXT NOT NULL,
  nomenclatura    TEXT NOT NULL,
  cronograma      TEXT NOT NULL,          -- JSON: [{etapa, inicio, fin}], tal como lo leyó la extensión
  html_hash       TEXT
);
CREATE INDEX idx_capturas_ficha_oportunidad ON capturas_ficha_oportunidad (oportunidad_id, capturado_en);

ALTER TABLE oportunidades ADD COLUMN presentacion_hora TEXT;  -- HH:MM, de la ficha
ALTER TABLE oportunidades ADD COLUMN ficha_leida_en TEXT;     -- ISO; NULL = nunca se leyó la ficha
