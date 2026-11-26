-- El checklist del expediente pasa a tener dos niveles.
--
-- La lista plana que escribió Mónica ya tenía la estructura adentro: los cuatro primeros ítems de la
-- propuesta técnica son el equipo, los siguientes el armado, después los documentos que acreditan, y
-- los cuatro «si aplica» del final no eran tareas opcionales sino los factores de evaluación, que son
-- el capítulo que da puntaje. Esto la dibuja, le pone nombre a las familias y parte los ítems que
-- juntaban varios documentos en uno solo, para que cada cosa que hay que conseguir se pueda tildar.
--
-- Un ítem con hijos es un título: no se tilda, su avance es el de sus hijos.

ALTER TABLE actividades_catalogo ADD COLUMN padre_id INTEGER REFERENCES actividades_catalogo (id);
ALTER TABLE actividades ADD COLUMN padre_id INTEGER REFERENCES actividades (id);
ALTER TABLE actividades ADD COLUMN orden INTEGER NOT NULL DEFAULT 0;

CREATE INDEX idx_actividades_padre ON actividades (padre_id);
CREATE INDEX idx_actividades_catalogo_padre ON actividades_catalogo (padre_id);

-- Las convocatorias que ya están en marcha conservan su lista; el orden sale del id.
UPDATE actividades SET orden = id WHERE orden = 0;

-- El catálogo viejo se desactiva: lo que ya se cargó en una convocatoria no se toca.
UPDATE actividades_catalogo SET activo = 0;

-- ---------------------------------------------------------------- paso 3
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo) VALUES
  (3, 100, 'Las bases', 0, 1),
  (3, 200, 'Con quién nos presentamos', 0, 1);

INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 3, 110, 'Revisar las bases', 0, 1, id FROM actividades_catalogo WHERE paso = 3 AND nombre = 'Las bases' AND activo = 1;
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 3, 120, 'Anotar qué experiencia exigen y por qué monto', 0, 1, id FROM actividades_catalogo WHERE paso = 3 AND nombre = 'Las bases' AND activo = 1;
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 3, 130, 'Comprobar si la experiencia exigida difiere del valor referencial', 0, 1, id FROM actividades_catalogo WHERE paso = 3 AND nombre = 'Las bases' AND activo = 1;

INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 3, 210, 'Revisar si nuestra experiencia alcanza lo que piden', 0, 1, id FROM actividades_catalogo WHERE paso = 3 AND nombre = 'Con quién nos presentamos' AND activo = 1;
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 3, 220, 'Buscar un socio que cubra lo que falta', 0, 1, id FROM actividades_catalogo WHERE paso = 3 AND nombre = 'Con quién nos presentamos' AND activo = 1;
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 3, 230, 'Verificar que el monto facturado llegue al exigido', 0, 1, id FROM actividades_catalogo WHERE paso = 3 AND nombre = 'Con quién nos presentamos' AND activo = 1;
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 3, 240, 'Cerrar la coordinación con el cliente postor', 0, 1, id FROM actividades_catalogo WHERE paso = 3 AND nombre = 'Con quién nos presentamos' AND activo = 1;

-- ---------------------------------------------------------------- paso 4
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo) VALUES
  (4, 100, 'El equipo', 0, 1),
  (4, 200, 'El armado del expediente', 0, 1),
  (4, 300, 'Los documentos del postor', 0, 1),
  (4, 400, 'Los documentos del personal clave', 0, 1),
  (4, 500, 'Lo que da puntaje', 1, 1);

INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 4, 110, 'Confirmar qué profesionales del plantel ya tenemos', 0, 1, id FROM actividades_catalogo WHERE paso = 4 AND nombre = 'El equipo' AND activo = 1;
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 4, 120, 'Buscar en la red de contactos a los que faltan', 0, 1, id FROM actividades_catalogo WHERE paso = 4 AND nombre = 'El equipo' AND activo = 1;
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 4, 130, 'Revisar los requisitos adicionales que pide cada puesto', 0, 1, id FROM actividades_catalogo WHERE paso = 4 AND nombre = 'El equipo' AND activo = 1;
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 4, 140, 'Verificar que al menos la mitad del equipo cumpla la experiencia adicional', 0, 1, id FROM actividades_catalogo WHERE paso = 4 AND nombre = 'El equipo' AND activo = 1;

INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 4, 210, 'Iniciar el armado de la propuesta', 0, 1, id FROM actividades_catalogo WHERE paso = 4 AND nombre = 'El armado del expediente' AND activo = 1;
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 4, 220, 'Armar los anexos', 0, 1, id FROM actividades_catalogo WHERE paso = 4 AND nombre = 'El armado del expediente' AND activo = 1;
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 4, 230, 'Preparar los separadores', 0, 1, id FROM actividades_catalogo WHERE paso = 4 AND nombre = 'El armado del expediente' AND activo = 1;
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 4, 240, 'Colocar cada anexo en su separador', 0, 1, id FROM actividades_catalogo WHERE paso = 4 AND nombre = 'El armado del expediente' AND activo = 1;

INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 4, 310, 'Vigencia de poder del representante', 0, 1, id FROM actividades_catalogo WHERE paso = 4 AND nombre = 'Los documentos del postor' AND activo = 1;
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 4, 320, 'DNI o carné de extranjería', 0, 1, id FROM actividades_catalogo WHERE paso = 4 AND nombre = 'Los documentos del postor' AND activo = 1;
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 4, 330, 'RNP vigente', 0, 1, id FROM actividades_catalogo WHERE paso = 4 AND nombre = 'Los documentos del postor' AND activo = 1;
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 4, 340, 'Experiencia en el sector público: contratos, actas de conformidad y certificados (anexo 10)', 0, 1, id FROM actividades_catalogo WHERE paso = 4 AND nombre = 'Los documentos del postor' AND activo = 1;
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 4, 350, 'Experiencia en el sector privado: contratos y actas de conformidad', 0, 1, id FROM actividades_catalogo WHERE paso = 4 AND nombre = 'Los documentos del postor' AND activo = 1;
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 4, 360, 'Respaldo de pago de la experiencia privada: comprobantes, facturas, detracciones y depósitos', 0, 1, id FROM actividades_catalogo WHERE paso = 4 AND nombre = 'Los documentos del postor' AND activo = 1;

INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 4, 410, 'Estudios, título y colegiatura de cada profesional', 0, 1, id FROM actividades_catalogo WHERE paso = 4 AND nombre = 'Los documentos del personal clave' AND activo = 1;
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 4, 420, 'Experiencia de cada profesional, certificada y verificada internamente', 0, 1, id FROM actividades_catalogo WHERE paso = 4 AND nombre = 'Los documentos del personal clave' AND activo = 1;
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 4, 430, 'Experiencia adicional del personal clave (anexo 15)', 0, 1, id FROM actividades_catalogo WHERE paso = 4 AND nombre = 'Los documentos del personal clave' AND activo = 1;

INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 4, 510, 'Certificados ISO', 1, 1, id FROM actividades_catalogo WHERE paso = 4 AND nombre = 'Lo que da puntaje' AND activo = 1;
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 4, 520, 'Equipamiento estratégico', 1, 1, id FROM actividades_catalogo WHERE paso = 4 AND nombre = 'Lo que da puntaje' AND activo = 1;
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 4, 530, 'Metodología', 1, 1, id FROM actividades_catalogo WHERE paso = 4 AND nombre = 'Lo que da puntaje' AND activo = 1;
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 4, 540, 'Condición de MYPE', 1, 1, id FROM actividades_catalogo WHERE paso = 4 AND nombre = 'Lo que da puntaje' AND activo = 1;

-- ---------------------------------------------------------------- paso 6
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo) VALUES
  (6, 100, 'La revisión', 0, 1),
  (6, 200, 'El cierre', 0, 1);

INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 6, 110, 'Comparar el expediente contra las bases integradas o el TDR', 0, 1, id FROM actividades_catalogo WHERE paso = 6 AND nombre = 'La revisión' AND activo = 1;
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 6, 210, 'Armar la carátula', 0, 1, id FROM actividades_catalogo WHERE paso = 6 AND nombre = 'El cierre' AND activo = 1;
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 6, 220, 'Numerar para la foliación', 0, 1, id FROM actividades_catalogo WHERE paso = 6 AND nombre = 'El cierre' AND activo = 1;
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional, activo, padre_id)
SELECT 6, 230, 'Enviar la propuesta', 0, 1, id FROM actividades_catalogo WHERE paso = 6 AND nombre = 'El cierre' AND activo = 1;

-- Los pasos abiertos cuyo checklist nadie tocó todavía cambian a la lista nueva: se borra la vieja y
-- se carga el árbol. No se pierde trabajo hecho —si alguien tildó o descartó algo, el paso se deja
-- como está— y las convocatorias que arrancaron esta semana no se quedan con la lista plana.
CREATE TEMP TABLE _pasos_limpios AS
SELECT a.paso_id AS id FROM actividades a
GROUP BY a.paso_id
HAVING SUM(a.hecha_en IS NOT NULL) = 0 AND SUM(a.no_aplica_en IS NOT NULL) = 0 AND SUM(a.catalogo_id IS NULL) = 0;

DELETE FROM actividades WHERE paso_id IN (SELECT id FROM _pasos_limpios);

-- Primero los títulos, para que los hijos encuentren a su padre ya creado en ese mismo paso.
INSERT INTO actividades (paso_id, nombre, creada_en, catalogo_id, opcional, padre_id, orden)
SELECT pp.id, c.nombre, COALESCE(pp.inicio, strftime('%Y-%m-%dT%H:%M:%SZ', 'now')), c.id, c.opcional, NULL, c.orden
FROM pasos_postulacion pp
  JOIN actividades_catalogo c ON c.paso = pp.numero AND c.activo = 1 AND c.padre_id IS NULL
WHERE pp.id IN (SELECT id FROM _pasos_limpios);

INSERT INTO actividades (paso_id, nombre, creada_en, catalogo_id, opcional, padre_id, orden)
SELECT pp.id, c.nombre, COALESCE(pp.inicio, strftime('%Y-%m-%dT%H:%M:%SZ', 'now')), c.id, c.opcional,
       (SELECT a.id FROM actividades a WHERE a.paso_id = pp.id AND a.catalogo_id = c.padre_id), c.orden
FROM pasos_postulacion pp
  JOIN actividades_catalogo c ON c.paso = pp.numero AND c.activo = 1 AND c.padre_id IS NOT NULL
WHERE pp.id IN (SELECT id FROM _pasos_limpios);

DROP TABLE _pasos_limpios;
