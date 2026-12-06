-- La clasificación completa de cada oportunidad, guardada en la fila (decidido por Willy el
-- 2026-12-05).
--
-- Hasta aquí se guardaba sólo el tramo. Rol, sector y vigencia los calculaba un script y nadie los
-- veía. Las reglas viven en core/postulaciones/engine/clasificacion.ts y no se repiten acá: las
-- columnas las llenan crearOportunidad al guardar y reclasificar() cada día.
--
-- La vigencia depende del día en que se mira (a los 90 días sin señal pasa a «Por confirmar»), así
-- que se recalcula a diario aunque la fila no cambie. La señal de cierre se lee del registro OCDS,
-- una consulta por fila; se guarda con su fecha y con la de la última revisión, para revisar cada
-- fila abierta de a poco y no todas cada día.
--
-- Nacen en NULL, que significa «todavía sin clasificar».

ALTER TABLE oportunidades ADD COLUMN rol TEXT
  CHECK (rol IN ('CONSULTORIA', 'EJECUCION', 'OTRO'));
ALTER TABLE oportunidades ADD COLUMN sector TEXT;
ALTER TABLE oportunidades ADD COLUMN vigencia TEXT
  CHECK (vigencia IN ('CERRADA', 'POR_CONFIRMAR', 'VIGENTE_PROBABLE'));
ALTER TABLE oportunidades ADD COLUMN senal_cierre TEXT
  CHECK (senal_cierre IN ('BUENA_PRO', 'CONTRATO', 'OTORGAMIENTO_PUBLICADO', 'EVALUACION_O_DESIERTO', 'PROPUESTAS_PRESENTADAS'));
ALTER TABLE oportunidades ADD COLUMN senal_cierre_en TEXT;   -- fecha que publica el registro, si la trae
ALTER TABLE oportunidades ADD COLUMN cierre_revisado_en TEXT; -- cuándo se consultó el registro por última vez

CREATE INDEX idx_oportunidades_vigencia ON oportunidades (tramo, vigencia);
CREATE INDEX idx_oportunidades_cierre ON oportunidades (cierre_revisado_en);
