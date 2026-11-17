-- Personas que pueden responsabilizarse de un paso. Son nombres, no cuentas: quien responde de un paso
-- no tiene por qué ingresar a la plataforma. La lista se edita en Configuración.
CREATE TABLE responsables (
  id     INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL UNIQUE,
  activo INTEGER NOT NULL DEFAULT 1
);
INSERT INTO responsables (nombre) VALUES ('Mónica'), ('Marco'), ('Flavio'), ('Fiorella'), ('Maximize'), ('Ingenieros'), ('Gerencia GBO');

ALTER TABLE pasos_postulacion ADD COLUMN responsable_nombre TEXT;

-- Lo asignado antes a una cuenta pasa a ser el nombre de esa cuenta.
UPDATE pasos_postulacion
   SET responsable_nombre = (SELECT nombre FROM users WHERE users.id = pasos_postulacion.responsable_id)
 WHERE responsable_id IS NOT NULL;

-- Responsables propuestos como nombres de la lista (antes: «Marcos Q. / Ing. 2 (revisión)», «Fiorella / Maximize / Ingenieros»).
UPDATE pasos_catalogo SET responsable_propuesto = 'Marco'    WHERE numero = 5;
UPDATE pasos_catalogo SET responsable_propuesto = 'Fiorella' WHERE numero = 6;
