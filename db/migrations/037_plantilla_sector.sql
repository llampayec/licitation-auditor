-- La tipología de obra de una plantilla de plantel, y de dónde salió.
--
-- Cada tipología de obra —carreteras, colegios, hospitales— lleva un plantel tipo, y es la misma
-- clasificación que usa la cartera de procesos (`procesos.sector`). Con la tipología en la plantilla,
-- un plantel nuevo para un proceso de la cartera nace con los cargos de su tipología. El origen dice
-- de qué propuesta se tomaron los cargos, para que se pueda ir a mirar.
ALTER TABLE plantel_plantillas ADD COLUMN sector TEXT;
ALTER TABLE plantel_plantillas ADD COLUMN origen TEXT;
