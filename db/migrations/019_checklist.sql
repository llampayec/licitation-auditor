-- El checklist estándar del expediente técnico: lo que Mónica venía escribiendo a mano
-- en cada convocatoria, ahora como catálogo que se carga solo al decidir postular.

CREATE TABLE actividades_catalogo (
  id       INTEGER PRIMARY KEY,
  paso     INTEGER NOT NULL REFERENCES pasos_catalogo (numero),
  orden    INTEGER NOT NULL,
  nombre   TEXT NOT NULL,
  -- «Si aplica»: no toda convocatoria lo pide, así que no cuenta como pendiente.
  opcional INTEGER NOT NULL DEFAULT 0,
  activo   INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX idx_actividades_catalogo_paso ON actividades_catalogo (paso, orden);

-- De qué ítem del catálogo salió, para distinguir lo estándar de lo que se agrega en el momento.
ALTER TABLE actividades ADD COLUMN catalogo_id INTEGER REFERENCES actividades_catalogo (id);
ALTER TABLE actividades ADD COLUMN opcional INTEGER NOT NULL DEFAULT 0;
ALTER TABLE actividades ADD COLUMN no_aplica_en TEXT;

CREATE INDEX idx_actividades_catalogo_id ON actividades (catalogo_id);

-- Paso 3 · Coordinación con el cliente postor: con quién se postula y si calificamos.
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional) VALUES
  (3, 10, 'Revisar las bases', 0),
  (3, 20, 'Revisar si la experiencia del postor calza, o buscar un socio que cumpla lo que piden las bases', 0),
  (3, 30, 'Verificar si llegamos al monto facturado que exige la experiencia del postor, y si esa experiencia difiere del valor referencial', 0),
  (3, 40, 'Cerrar la coordinación con el cliente postor', 0);

-- Paso 4 · Propuesta técnica: el plantel, los anexos y el armado del expediente.
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional) VALUES
  (4, 10, 'Personal clave: confirmar a quién tenemos y buscar a quien falte', 0),
  (4, 20, 'Buscar en la red de contactos a los profesionales específicos', 0),
  (4, 30, 'Revisar los requisitos adicionales del personal clave: experiencia adicional, ISO y metodología', 0),
  (4, 40, 'Verificar que el personal clave cumpla la experiencia adicional: al menos el 50 % del equipo', 0),
  (4, 50, 'Iniciar el armado de la propuesta', 0),
  (4, 60, 'Armar los anexos', 0),
  (4, 70, 'Preparar los separadores', 0),
  (4, 80, 'Colocar los anexos en cada separador', 0),
  (4, 90, 'Vigencia de poder, DNI o carné de extranjería y RNP actualizado', 0),
  (4, 100, 'Experiencia del postor (anexo 10) del sector público: contratos, actas de conformidad y certificados', 0),
  (4, 110, 'Experiencia del postor del sector privado: contrato, acta de conformidad, comprobantes de pago, facturas, detracciones, extractos o depósitos bancarios', 0),
  (4, 120, 'Estudios, título, colegiatura y experiencia del personal clave, certificados y verificados internamente', 0),
  (4, 130, 'Experiencia adicional del personal clave: repetir el anexo 15', 0),
  (4, 140, 'ISO documentados', 1),
  (4, 150, 'Equipamiento estratégico, que se adjunta para el perfeccionamiento del contrato', 1),
  (4, 160, 'Metodología', 1),
  (4, 170, 'MYPE', 1);

-- Paso 6 · Control de calidad y envío: el cierre del expediente.
INSERT INTO actividades_catalogo (paso, orden, nombre, opcional) VALUES
  (6, 10, 'Comparar con las bases integradas o el TDR', 0),
  (6, 20, 'Carátula', 0),
  (6, 30, 'Numerar para la foliación', 0);

-- Lo que ya está en marcha también recibe el estándar, pero solo donde nadie escribió nada:
-- un paso con tareas propias se deja como está, para no mezclarle 24 renglones encima.
INSERT INTO actividades (paso_id, nombre, fecha_limite, creada_en, creada_por, catalogo_id, opcional)
SELECT pp.id, c.nombre, NULL, COALESCE(pp.inicio, '2026-11-18T00:00:00Z'), NULL, c.id, c.opcional
FROM pasos_postulacion pp
  JOIN actividades_catalogo c ON c.paso = pp.numero AND c.activo = 1
WHERE pp.estado IN ('PENDIENTE', 'EN_CURSO')
  AND NOT EXISTS (SELECT 1 FROM actividades a WHERE a.paso_id = pp.id);
