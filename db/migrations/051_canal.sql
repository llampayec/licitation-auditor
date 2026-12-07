-- Tres preguntas, tres columnas, como clasifica GBO (Willy, 2026-12-07).
--
-- El Excel de Mónica cruza dos ejes en cada hoja: el tipo de trabajo (su columna CLASE: consultoría
-- de obra, obra, servicio) y el sector (carreteras, colegios, hospitales, agua). Dos hojas no son
-- ninguna de las dos cosas sino un canal: «PROCESOS OXI» y «INTERNACIONALES&EXPRESION» agrupan por
-- cómo se financia o se convoca la obra, y adentro hay vías, colegios y saneamiento. El prompt de
-- GBO dice lo mismo: cinco sectores, dentro de cada uno consultoría y después ejecución, y aparte
-- internacionales y Obras por Impuestos.
--
-- La 026 metió el canal donde no iba: OXI como tipo de trabajo (`familia`) e INTERNACIONAL como
-- sector. Aquí se pasa a su propia columna, `canal`, y esos procesos quedan sin tipo o sin sector
-- hasta que `completarClasificacion` (core/cartera/tipologia.ts) los llene desde la hoja, la clase
-- del Excel, el radar o el objeto, y deje rastro en el historial. Lo que no se pueda saber queda
-- sin tipo o sin sector, y la cartera lo dice.
--
-- SUELOS pasa a ENERGIA: el prompt pone estudios de suelos, geotecnia y servicios técnicos en
-- «Energía y otras infraestructuras». Ningún profesional ni plantilla usa SUELOS ni INTERNACIONAL.
--
-- `linea` no se toca: es la hoja del Excel y sirve de rastro.

ALTER TABLE procesos ADD COLUMN canal TEXT;

UPDATE procesos SET canal = CASE
    WHEN familia = 'OXI' OR linea = 'Obras por impuestos'         THEN 'OXI'
    WHEN sector = 'INTERNACIONAL' OR linea = 'Internacionales'    THEN 'INTERNACIONAL'
    ELSE 'NACIONAL' END;

UPDATE procesos SET familia = NULL WHERE familia = 'OXI';
UPDATE procesos SET sector = NULL WHERE sector = 'INTERNACIONAL';
UPDATE procesos SET sector = 'ENERGIA' WHERE sector = 'SUELOS';

CREATE INDEX IF NOT EXISTS idx_procesos_canal ON procesos (canal);
