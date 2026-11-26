-- Un solo registro para todo el checklist.
--
-- Las secciones de documentos ya estaban en lenguaje del sector («Vigencia de poder del
-- representante»); las de acción estaban escritas como se habla («Buscar un socio que cubra lo que
-- falta»). Leídas juntas, el checklist parecía dos documentos distintos pegados.
--
-- Ahora las tareas son infinitivo + término del sector, y los títulos describen el trabajo con el
-- vocabulario de las bases, sin obligar a nadie a saber qué es la «capacidad legal del postor».
--
-- Se renombra el catálogo y, con él, las tareas ya cargadas en las convocatorias vivas —pero solo
-- las que siguen con el nombre estándar: lo que alguien escribió a mano no se toca.

CREATE TEMP TABLE _redaccion (viejo TEXT PRIMARY KEY, nuevo TEXT NOT NULL);

INSERT INTO _redaccion (viejo, nuevo) VALUES
  -- Paso 3
  ('Las bases',                                                    'Requisitos del procedimiento'),
  ('Revisar las bases',                                            'Revisar las bases integradas y sus absoluciones'),
  ('Anotar qué experiencia exigen y por qué monto',                'Registrar la experiencia exigida y el monto mínimo'),
  ('Comprobar si la experiencia exigida difiere del valor referencial',
                                                                   'Contrastar la experiencia exigida con el valor referencial'),
  ('Con quién nos presentamos',                                    'Conformación del postor'),
  ('Revisar si nuestra experiencia alcanza lo que piden',          'Contrastar la experiencia de GBO con la exigida en las bases'),
  ('Buscar un socio que cubra lo que falta',                       'Identificar al consorciado que cubra la experiencia faltante'),
  ('Verificar que el monto facturado llegue al exigido',           'Verificar que el monto facturado alcance el mínimo exigido'),
  ('Cerrar la coordinación con el cliente postor',                 'Formalizar la coordinación con el cliente postor'),

  -- Paso 4
  ('El equipo',                                                    'Personal clave'),
  ('Confirmar qué profesionales del plantel ya tenemos',           'Confirmar los profesionales del plantel que cumplen el perfil'),
  ('Buscar en la red de contactos a los que faltan',               'Convocar a los profesionales faltantes de la red de contactos'),
  ('Revisar los requisitos adicionales que pide cada puesto',      'Revisar los requisitos adicionales de cada cargo'),
  ('Verificar que al menos la mitad del equipo cumpla la experiencia adicional',
                                                                   'Verificar que al menos la mitad del personal clave cumpla la experiencia adicional'),
  ('El armado del expediente',                                     'Armado del expediente'),
  ('Armar los anexos',                                             'Elaborar los anexos'),
  ('Los documentos del postor',                                    'Documentación del postor'),
  ('Vigencia de poder del representante',                          'Vigencia de poder del representante legal'),
  ('DNI o carné de extranjería',                                   'DNI o carné de extranjería del representante legal'),
  ('Respaldo de pago de la experiencia privada: comprobantes, facturas, detracciones y depósitos',
                                                                   'Sustento de pago de la experiencia privada: comprobantes, facturas, detracciones y depósitos'),
  ('Los documentos del personal clave',                            'Documentación del personal clave'),
  ('Lo que da puntaje',                                            'Documentación que otorga puntaje (factores de evaluación)'),

  -- Paso 6
  ('La revisión',                                                  'Revisión final'),
  ('Comparar el expediente contra las bases integradas o el TDR',  'Contrastar el expediente con las bases integradas o el TDR'),
  ('El cierre',                                                    'Cierre y presentación'),
  ('Armar la carátula',                                            'Elaborar la carátula'),
  ('Numerar para la foliación',                                    'Foliar el expediente'),
  ('Enviar la propuesta',                                          'Presentar la propuesta');

UPDATE actividades_catalogo
   SET nombre = (SELECT nuevo FROM _redaccion WHERE viejo = actividades_catalogo.nombre)
 WHERE activo = 1
   AND nombre IN (SELECT viejo FROM _redaccion);

-- Solo lo que sigue siendo el estándar: un nombre que alguien cambió a mano ya no coincide.
UPDATE actividades
   SET nombre = (SELECT nuevo FROM _redaccion WHERE viejo = actividades.nombre)
 WHERE catalogo_id IS NOT NULL
   AND nombre IN (SELECT viejo FROM _redaccion);

DROP TABLE _redaccion;
