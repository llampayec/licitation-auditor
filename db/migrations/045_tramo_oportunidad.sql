-- El tramo del umbral de GBO, guardado en la fila.
--
-- La regla vive en core/postulaciones/engine/umbral.ts y no se repite acá a propósito: si estuviera
-- escrita en SQL y en TypeScript, al primer cambio de corte una de las dos quedaría vieja. La
-- columna la llena scripts/tramo-recalcular.ts, que usa la función.
--
-- Nace en NULL, que significa «todavía sin clasificar», distinto de SIN_MONTO y de SIN_UBICACION,
-- que son respuestas.

ALTER TABLE oportunidades ADD COLUMN tramo TEXT
  CHECK (tramo IN ('PRINCIPAL', 'COMPLEMENTARIO', 'FUERA_DE_SEGUIMIENTO', 'SIN_MONTO', 'SIN_UBICACION'));

CREATE INDEX idx_oportunidades_tramo ON oportunidades (tramo, detectada_en);
