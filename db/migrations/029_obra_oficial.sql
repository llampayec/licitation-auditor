-- La obra de una experiencia, contrastada contra el registro oficial.
--
-- Hasta aquí la plataforma comparaba los datos de GBO contra sí mismos. Esto guarda lo que dicen
-- Infobras y el MEF sobre la misma obra: los dos códigos, el nombre oficial y el estado. Se guarda
-- con la fecha de la consulta y quién la hizo, porque un reporte de verificación sin fecha no
-- acredita nada: el registro de una obra cambia y hay que poder decir cuándo se miró.
--
-- `oficial_codigo` es el id de la obra en Infobras, con el que se pide el detalle sin volver a
-- buscar por nombre. Una vez que una persona confirma a qué obra corresponde, no se vuelve a
-- preguntar.
ALTER TABLE rep_experiencias ADD COLUMN oficial_codigo TEXT;
ALTER TABLE rep_experiencias ADD COLUMN oficial_cui TEXT;
ALTER TABLE rep_experiencias ADD COLUMN oficial_snip TEXT;
ALTER TABLE rep_experiencias ADD COLUMN oficial_nombre TEXT;
ALTER TABLE rep_experiencias ADD COLUMN oficial_estado TEXT;
ALTER TABLE rep_experiencias ADD COLUMN oficial_fuente TEXT;
ALTER TABLE rep_experiencias ADD COLUMN oficial_consultado_en TEXT;
ALTER TABLE rep_experiencias ADD COLUMN oficial_consultado_por TEXT;

CREATE INDEX IF NOT EXISTS idx_rep_experiencias_oficial ON rep_experiencias (oficial_codigo);
