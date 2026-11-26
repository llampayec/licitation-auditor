-- La promesa de consorcio.
--
-- Presentarse en consorcio obliga a adjuntar la promesa formal firmada por las partes. El checklist
-- tenía la tarea de buscar al consorciado y la de coordinar con el cliente postor, pero no el
-- documento que las cierra. Va como «si aplica»: GBO se presenta sola a menudo.
--
-- Entra al estándar y a las convocatorias vivas que todavía no la tienen, respetando el orden:
-- justo después de identificar al consorciado.

INSERT INTO actividades_catalogo (paso, nombre, opcional, orden, activo, padre_id)
SELECT 3, 'Promesa formal de consorcio, firmada por las partes', 1, 225, 1, c.id
  FROM actividades_catalogo c
 WHERE c.activo = 1 AND c.nombre = 'Conformación del postor'
   AND NOT EXISTS (
     SELECT 1 FROM actividades_catalogo x
      WHERE x.activo = 1 AND x.nombre = 'Promesa formal de consorcio, firmada por las partes'
   );

-- A las convocatorias que ya tienen cargado ese grupo y siguen en preparación.
INSERT INTO actividades (paso_id, catalogo_id, nombre, opcional, creada_en, creada_por, padre_id, orden)
SELECT padres.paso_id, nuevo.id, nuevo.nombre, 1, datetime('now'), NULL, padres.id, 225
  FROM actividades_catalogo nuevo
  JOIN actividades padres ON padres.catalogo_id = nuevo.padre_id
  JOIN pasos_postulacion pp ON pp.id = padres.paso_id
  JOIN postulaciones po ON po.id = pp.postulacion_id
 WHERE nuevo.activo = 1
   AND nuevo.nombre = 'Promesa formal de consorcio, firmada por las partes'
   AND po.situacion = 'EN_PREPARACION'
   AND NOT EXISTS (SELECT 1 FROM actividades y WHERE y.paso_id = padres.paso_id AND y.catalogo_id = nuevo.id);
