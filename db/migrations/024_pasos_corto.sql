-- Una etiqueta corta para cada paso.
--
-- «Seguimiento hasta la buena pro» no entra en un riel de cinco columnas, y abreviarlo en el
-- componente obligaría a tocar código cada vez que alguien renombre un paso. El nombre largo sigue
-- siendo el que se lee en la etapa abierta; el corto es solo para el riel.

ALTER TABLE pasos_catalogo ADD COLUMN corto TEXT;

UPDATE pasos_catalogo SET corto = CASE numero
  WHEN 1  THEN 'Búsqueda'
  WHEN 2  THEN 'Decisión'
  WHEN 3  THEN 'Coordinación'
  WHEN 4  THEN 'Propuesta técnica'
  WHEN 5  THEN 'Propuesta económica'
  WHEN 6  THEN 'Calidad y envío'
  WHEN 7  THEN 'Buena pro'
  WHEN 8  THEN 'Firma'
  WHEN 9  THEN 'Expediente'
  WHEN 10 THEN 'Supervisión'
  WHEN 11 THEN 'Ejecución'
  WHEN 12 THEN 'Cierre'
  ELSE nombre END;
