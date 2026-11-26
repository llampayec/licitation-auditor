-- La cartera dividida como la divide GBO, y no como la inventó la plataforma.
--
-- `linea` mezclaba dos cosas en un solo campo: qué clase de trabajo es —consultoría de obra, OXI,
-- obra, servicio— y sobre qué sector —carretera, colegios, hospitales, saneamiento—. Por eso las
-- pestañas eran categorías de la plataforma («Evaluando o por revisar») y no categorías del
-- negocio, y por eso no había forma de pedir «todas las supervisiones de colegios».
--
-- Se separan en dos columnas. `linea` queda tal cual: es lo que vino del Excel y lo que dicen los
-- informes viejos; borrarla rompería la trazabilidad con la cartera de Mónica.

ALTER TABLE procesos ADD COLUMN familia TEXT;
ALTER TABLE procesos ADD COLUMN sector TEXT;

UPDATE procesos SET familia = CASE
    WHEN linea = 'Obras por impuestos'            THEN 'OXI'
    WHEN linea LIKE 'Obras de %'                  THEN 'OBRA'
    WHEN linea LIKE 'Servicios%'                  THEN 'SERVICIO'
    WHEN linea IN ('Carreteras', 'Colegios', 'Hospitales', 'Agua y saneamiento', 'Internacionales')
                                                  THEN 'CONSULTORIA'
    ELSE NULL END;

UPDATE procesos SET sector = CASE
    WHEN linea IN ('Carreteras', 'Obras de carreteras')     THEN 'CARRETERA'
    WHEN linea IN ('Colegios', 'Obras de educación')        THEN 'COLEGIOS'
    WHEN linea IN ('Hospitales', 'Obras de hospitales')     THEN 'HOSPITALES'
    WHEN linea = 'Agua y saneamiento'                       THEN 'SANEAMIENTO'
    WHEN linea = 'Servicios de suelos y afines'             THEN 'SUELOS'
    WHEN linea = 'Internacionales'                          THEN 'INTERNACIONAL'
    ELSE NULL END;

CREATE INDEX IF NOT EXISTS idx_procesos_familia ON procesos (familia);
CREATE INDEX IF NOT EXISTS idx_procesos_sector ON procesos (sector);
