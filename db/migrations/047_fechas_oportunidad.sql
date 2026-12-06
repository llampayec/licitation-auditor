-- Las fechas del cronograma que publican los datos abiertos, guardadas en cada oportunidad
-- (paso 3 de docs/estado.md, 2026-12-06).
--
-- Salen del mismo registro OCDS que ya se lee para la señal de cierre, así que no cuestan una
-- consulta más. Son lo que dicen los datos abiertos, no la ficha: en procesos reintegrados o con
-- elevación el registro se queda con la primera fecha. La presentación no está porque el registro
-- no la publica; la trae la ficha. Ver core/postulaciones/engine/fechasRegistro.ts.
--
-- `cierre_revisado_en` pasa a llamarse `registro_revisado_en`: la lectura ya no busca sólo el
-- cierre, y un nombre que dice menos de lo que hace invita a leer mal la columna.

ALTER TABLE oportunidades ADD COLUMN consultas_fin TEXT;   -- AAAA-MM-DD, enquiryPeriod.endDate
ALTER TABLE oportunidades ADD COLUMN absolucion TEXT;      -- AAAA-MM-DD, publicación del pliego
ALTER TABLE oportunidades ADD COLUMN integracion TEXT;     -- AAAA-MM-DD, publicación de las bases integradas
ALTER TABLE oportunidades RENAME COLUMN cierre_revisado_en TO registro_revisado_en;
