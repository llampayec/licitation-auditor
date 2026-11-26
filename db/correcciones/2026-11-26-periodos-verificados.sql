-- Periodos de certificados verificados contra la página del expediente, 26/11/2026.
--
-- El OCR anterior guardó en rep_documentos periodos que no son los del papel: tomó la fecha de
-- emisión como término, la fecha del contrato como inicio o el lapso de suspensión como periodo.
-- Cada valor de abajo se leyó en la página indicada. Los que estaban bien quedan iguales y pasan
-- a verificados; los que estaban mal se corrigen; el que no cabe en un solo periodo se borra.

BEGIN;

-- Corregidos: lo que dice el papel.
UPDATE rep_documentos SET periodo_desde = '2016-07-13', periodo_hasta = '2017-09-21', periodo_origen = 'PERSONA',
  notas = COALESCE(notas || char(10), '') || 'Periodo verificado contra la p. 173 el 26/11/2026 (el OCR había tomado el término como inicio y la emisión como término).'
  WHERE id = 'RDO-0067';
UPDATE rep_documentos SET periodo_desde = '2024-11-12', periodo_hasta = '2026-02-28', periodo_origen = 'PERSONA',
  notas = COALESCE(notas || char(10), '') || 'Periodo verificado contra la p. 116 el 26/11/2026 (el OCR había tomado la fecha del contrato con COVINCA).'
  WHERE id = 'RDO-0082';
UPDATE rep_documentos SET periodo_desde = '2023-05-05', periodo_hasta = '2024-03-28', periodo_origen = 'PERSONA',
  notas = COALESCE(notas || char(10), '') || 'Periodo verificado contra la p. 123 el 26/11/2026 (el OCR había tomado la fecha de emisión como término).'
  WHERE id = 'RDO-0084';
UPDATE rep_documentos SET periodo_desde = '2022-11-23', periodo_hasta = '2023-05-14', periodo_origen = 'PERSONA',
  notas = COALESCE(notas || char(10), '') || 'Periodo verificado contra la p. 134 el 26/11/2026. El certificado declara suspensión de la obra del 26/12/2022 al 01/04/2023 (el OCR había guardado la suspensión como periodo).'
  WHERE id = 'RDO-0089';
UPDATE rep_documentos SET periodo_desde = '2010-06-01', periodo_hasta = '2011-07-31', periodo_origen = 'PERSONA',
  notas = COALESCE(notas || char(10), '') || 'Periodo verificado contra la p. 152 el 26/11/2026 (el OCR había tomado la fecha de emisión).'
  WHERE id = 'RDO-0102';
UPDATE rep_documentos SET periodo_desde = '2016-05-02', periodo_hasta = '2018-06-05', periodo_origen = 'PERSONA',
  notas = COALESCE(notas || char(10), '') || 'Periodo verificado contra la p. 154 el 26/11/2026 (el OCR había tomado la fecha de emisión como término).'
  WHERE id = 'RDO-0103';
UPDATE rep_documentos SET periodo_desde = '2011-02-08', periodo_hasta = '2011-12-30', periodo_origen = 'PERSONA',
  notas = COALESCE(notas || char(10), '') || 'Periodo verificado contra la p. 159 el 26/11/2026 (el OCR había tomado el término como inicio y la emisión como término).'
  WHERE id = 'RDO-0108';

-- Dos periodos en el mismo certificado: se guarda el de supervisión y se anota el otro.
UPDATE rep_documentos SET periodo_desde = '2016-03-16', periodo_hasta = '2018-02-18', periodo_origen = 'PERSONA',
  notas = COALESCE(notas || char(10), '') || 'Periodo de supervisión verificado contra la p. 146 el 26/11/2026. El certificado declara además una etapa de revisión del estudio del 13/11/2015 al 12/12/2015.'
  WHERE id = 'RDO-0098';

-- No cabe en un solo periodo: dos tramos con un mes sin trabajo en medio. Se borra para no mostrar
-- un periodo continuo que el papel no dice.
UPDATE rep_documentos SET periodo_desde = NULL, periodo_hasta = NULL, periodo_origen = NULL,
  notas = COALESCE(notas || char(10), '') || 'Verificado contra la p. 135 el 26/11/2026: dos periodos, del 26/09/2024 al 28/02/2025 y del 01/04/2025 al 25/04/2025, con 50 % de participación. Se dejó sin periodo único porque ninguno lo representa.'
  WHERE id = 'RDO-0090';

-- Estaban bien: se marcan verificados.
UPDATE rep_documentos SET periodo_origen = 'PERSONA',
  notas = COALESCE(notas || char(10), '') || 'Periodo verificado contra la página el 26/11/2026.'
  WHERE id IN ('RDO-0063', 'RDO-0068', 'RDO-0070', 'RDO-0071', 'RDO-0074', 'RDO-0075', 'RDO-0076', 'RDO-0077', 'RDO-0114')
    AND periodo_origen = 'OCR';


-- Colegiaturas: las 17 fechas y números se volvieron a leer en cada diploma el 26/11/2026 y coinciden.
-- La diferencia de Porta (ficha 177995, diploma 177495) es de la oferta y sigue anotada.
UPDATE rep_profesionales SET notas = COALESCE(notas || char(10), '') || 'Colegiatura verificada contra el diploma el 26/11/2026 (segunda lectura).'
 WHERE fecha_colegiatura IS NOT NULL;

COMMIT;

-- Comprobación: debe listar 18 filas, ninguna con origen OCR.
SELECT id, periodo_desde, periodo_hasta, periodo_origen FROM rep_documentos
 WHERE id IN ('RDO-0063','RDO-0067','RDO-0068','RDO-0070','RDO-0071','RDO-0074','RDO-0075','RDO-0076','RDO-0077',
              'RDO-0082','RDO-0084','RDO-0089','RDO-0090','RDO-0098','RDO-0102','RDO-0103','RDO-0108','RDO-0114')
 ORDER BY id;
