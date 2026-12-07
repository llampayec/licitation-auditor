-- REVISAR se funde con Por evaluar (decisión de Willy, 2026-12-06).
--
-- GO / REVISAR / NO GO eran otra forma de decir «postular» y sumaban ruido. En la ficha quedan
-- «Preparar propuesta» (PARTICIPAR), «Descartar» (DESCARTADO) y «Volver a evaluar» (POR_REVISAR).
-- Al 6/12 había 2 convocatorias marcadas REVISAR, una abierta y una cerrada: pasan a Por evaluar,
-- cerradas o abiertas como estaban.
--
-- El CHECK de la columna sigue admitiendo «EVALUANDO»: quitarlo obliga a reconstruir la tabla y el
-- historial lo nombra. Nada lo escribe ya.

-- Primero el rastro, después el cambio.
INSERT INTO historial (fecha, autor, proceso_id, campo, valor_anterior, valor_nuevo, tipo)
SELECT strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 'sistema', p.id, 'decision', 'EVALUANDO', 'POR_REVISAR', 'MIGRACION'
FROM procesos p
WHERE p.decision = 'EVALUANDO';

UPDATE procesos SET decision = 'POR_REVISAR' WHERE decision = 'EVALUANDO';
