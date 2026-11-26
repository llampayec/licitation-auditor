-- En qué tipo de obra trabaja cada profesional.
--
-- `especialidad` dice el rol —supervisor, hidrólogo, especialista en suelos— y eso no alcanza para
-- armar un plantel: la pregunta real al buscar es «quiénes han hecho carreteras». Un profesional
-- puede haber hecho varias, así que se guardan los códigos separados por coma, los mismos que usan
-- las convocatorias.

ALTER TABLE rep_profesionales ADD COLUMN sectores TEXT;
