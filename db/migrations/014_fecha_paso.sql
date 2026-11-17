-- Fecha objetivo de cada paso del plan, fijada por el equipo en el Centro de control.
-- Si está vacía, el plan la calcula hacia atrás desde la presentación (días hábiles por paso).
ALTER TABLE pasos_postulacion ADD COLUMN fecha_objetivo TEXT;
