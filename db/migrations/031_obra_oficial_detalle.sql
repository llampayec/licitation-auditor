-- El detalle de la obra en el registro oficial: fechas, estado y quién la ejecutó.
--
-- Con esto la verificación deja de comparar los datos de GBO contra sí mismos. El certificado dice
-- un periodo, la experiencia registrada dice otro y el registro de la obra dice un tercero: recién
-- con los tres se puede saber cuál no cuadra.
--
-- `oficial_contratista` sirve para lo que GBO pidió revisar: que el consorcio del certificado sea
-- el que corresponde, y no el ejecutor cuando lo que se acredita es supervisión.
ALTER TABLE rep_experiencias ADD COLUMN oficial_fecha_inicio TEXT;
ALTER TABLE rep_experiencias ADD COLUMN oficial_fecha_fin TEXT;
ALTER TABLE rep_experiencias ADD COLUMN oficial_contratista TEXT;
ALTER TABLE rep_experiencias ADD COLUMN oficial_entidad TEXT;
