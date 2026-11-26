-- Atar cada certificado a la obra que acredita, y guardar el periodo que certifica.
--
-- La Ley 32069 obliga a comprobar que las fechas del certificado coincidan con las de la licitación.
-- Eso era imposible: había 60 certificados de trabajo y 69 experiencias cargadas sin ningún vínculo
-- entre sí, así que la plataforma no sabía cuál acreditaba cuál ni qué periodo decía cada uno.
--
-- `periodo_desde` y `periodo_hasta` son lo que el papel afirma, que no siempre es lo que dice la
-- experiencia registrada: la diferencia entre ambos es justamente uno de los reparos a detectar.

ALTER TABLE rep_documentos ADD COLUMN experiencia_id TEXT REFERENCES rep_experiencias (id) ON DELETE SET NULL;
ALTER TABLE rep_documentos ADD COLUMN periodo_desde TEXT;
ALTER TABLE rep_documentos ADD COLUMN periodo_hasta TEXT;

CREATE INDEX IF NOT EXISTS idx_rep_documentos_experiencia ON rep_documentos (experiencia_id);
