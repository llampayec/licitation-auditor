-- Lista definitiva de personas responsables.
UPDATE pasos_postulacion SET responsable_nombre = NULL WHERE responsable_nombre IN ('Maximize','Ingenieros','Gerencia GBO');
UPDATE pasos_catalogo SET responsable_propuesto = NULL
 WHERE responsable_propuesto NOT IN ('Mónica','Marco','Flavio','Fiorella');
DELETE FROM responsables;
INSERT INTO responsables (nombre) VALUES ('Mónica'), ('Marco'), ('Flavio'), ('Fiorella'), ('Carlos'), ('Héctor'), ('Giovanni'), ('Yahaira');
