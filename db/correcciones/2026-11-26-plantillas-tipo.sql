-- Plantillas tipo por tipología de obra, tomadas de las propuestas de GBO (26/11/2026).
-- Requiere la migración 037 (se aplica sola al abrir la app, o con npm run db:migrar).

BEGIN;
INSERT OR IGNORE INTO plantel_plantillas (id, nombre, notas, creado_en, creado_por, sector, origen) VALUES ('PLT-0001', 'Supervisión de obra vial', NULL, '2026-11-26T15:30:00Z', 'Revisión del 26/11/2026', 'CARRETERA', 'Anexo N° 15 de la oferta CP 04-2026-GRA-C (Gobierno Regional de Áncash), pp. 69-70');
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0001', 'PLT-0001', 10, 'Supervisor de obra', 'PRF-0006', NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0002', 'PLT-0001', 20, 'Especialista en calidad', 'PRF-0007', NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0003', 'PLT-0001', 30, 'Especialista ambiental', 'PRF-0008', NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0004', 'PLT-0001', 40, 'Especialista de seguridad en obra y salud en el trabajo', 'PRF-0009', NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0005', 'PLT-0001', 50, 'Especialista de suelos y pavimentos', 'PRF-0010', NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0006', 'PLT-0001', 60, 'Especialista social', 'PRF-0011', NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0007', 'PLT-0001', 70, 'Especialista en arqueología', 'PRF-0012', NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0008', 'PLT-0001', 80, 'Especialista en topografía', 'PRF-0013', NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0009', 'PLT-0001', 90, 'Ingeniero especialista en metrados, costos y presupuestos', 'PRF-0014', NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0010', 'PLT-0001', 100, 'Especialista hidráulico', 'PRF-0015', NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0011', 'PLT-0001', 110, 'Especialista en hidrología', 'PRF-0016', NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0012', 'PLT-0001', 120, 'Especialista en estructuras', 'PRF-0017', NULL);
INSERT OR IGNORE INTO plantel_plantillas (id, nombre, notas, creado_en, creado_por, sector, origen) VALUES ('PLT-0002', 'Supervisión de obra educativa', NULL, '2026-11-26T15:30:00Z', 'Revisión del 26/11/2026', 'COLEGIOS', 'Anexo N° 15 de la oferta CP 01-2026-GOB.REG.HVCA/C-1 (Gobierno Regional de Huancavelica), p. 75');
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0013', 'PLT-0002', 10, 'Supervisor de obra', 'PRF-0001', NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0014', 'PLT-0002', 20, 'Especialista en estructuras', 'PRF-0002', NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0015', 'PLT-0002', 30, 'Especialista en instalaciones sanitarias', 'PRF-0003', NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0016', 'PLT-0002', 40, 'Especialista en instalaciones de comunicación', 'PRF-0004', NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0017', 'PLT-0002', 50, 'Especialista en calidad de obras', 'PRF-0005', NULL);
INSERT OR IGNORE INTO plantel_plantillas (id, nombre, notas, creado_en, creado_por, sector, origen) VALUES ('PLT-0003', 'Supervisión de obra de salud', NULL, '2026-11-26T15:30:00Z', 'Revisión del 26/11/2026', 'HOSPITALES', 'Portadas B.1.1 a B.1.13 de la oferta CP 67-2025/GOB PUNO (Servicios de Salud, DIRESA Puno), pp. 127-192');
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0018', 'PLT-0003', 10, 'Jefe de supervisión', NULL, NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0019', 'PLT-0003', 20, 'Supervisor especialista en estructuras', NULL, NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0020', 'PLT-0003', 30, 'Supervisor arquitecto especialista en infraestructura hospitalaria', NULL, NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0021', 'PLT-0003', 40, 'Supervisor especialista en instalaciones sanitarias', NULL, NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0022', 'PLT-0003', 50, 'Supervisor especialista en instalaciones eléctricas', NULL, NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0023', 'PLT-0003', 60, 'Supervisor especialista en instalaciones mecánicas', NULL, NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0024', 'PLT-0003', 70, 'Supervisor especialista en instalaciones de comunicaciones', NULL, NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0025', 'PLT-0003', 80, 'Supervisor especialista en seguridad y salud', NULL, NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0026', 'PLT-0003', 90, 'Supervisor especialista en medio ambiente', NULL, NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0027', 'PLT-0003', 100, 'Supervisor especialista en equipamiento y mobiliario', NULL, NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0028', 'PLT-0003', 110, 'Supervisor especialista en planeamiento y costos', NULL, NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0029', 'PLT-0003', 120, 'Supervisor especialista en gestión y control de calidad', NULL, NULL);
INSERT OR IGNORE INTO plantel_plantilla_cargos (id, plantilla_id, orden, cargo, profesional_id, notas) VALUES ('PTC-0030', 'PLT-0003', 130, 'Supervisor especialista en suelos', NULL, NULL);

-- El cargo con que cada persona fue propuesta, según el Anexo N° 15 de su oferta. Ordena a los candidatos al armar un plantel.
UPDATE rep_profesionales SET cargo_habitual = 'Supervisor de obra' WHERE id = 'PRF-0006' AND cargo_habitual IS NULL;
UPDATE rep_profesionales SET cargo_habitual = 'Especialista en calidad' WHERE id = 'PRF-0007' AND cargo_habitual IS NULL;
UPDATE rep_profesionales SET cargo_habitual = 'Especialista ambiental' WHERE id = 'PRF-0008' AND cargo_habitual IS NULL;
UPDATE rep_profesionales SET cargo_habitual = 'Especialista de seguridad en obra y salud en el trabajo' WHERE id = 'PRF-0009' AND cargo_habitual IS NULL;
UPDATE rep_profesionales SET cargo_habitual = 'Especialista de suelos y pavimentos' WHERE id = 'PRF-0010' AND cargo_habitual IS NULL;
UPDATE rep_profesionales SET cargo_habitual = 'Especialista social' WHERE id = 'PRF-0011' AND cargo_habitual IS NULL;
UPDATE rep_profesionales SET cargo_habitual = 'Especialista en arqueología' WHERE id = 'PRF-0012' AND cargo_habitual IS NULL;
UPDATE rep_profesionales SET cargo_habitual = 'Especialista en topografía' WHERE id = 'PRF-0013' AND cargo_habitual IS NULL;
UPDATE rep_profesionales SET cargo_habitual = 'Ingeniero especialista en metrados, costos y presupuestos' WHERE id = 'PRF-0014' AND cargo_habitual IS NULL;
UPDATE rep_profesionales SET cargo_habitual = 'Especialista hidráulico' WHERE id = 'PRF-0015' AND cargo_habitual IS NULL;
UPDATE rep_profesionales SET cargo_habitual = 'Especialista en hidrología' WHERE id = 'PRF-0016' AND cargo_habitual IS NULL;
UPDATE rep_profesionales SET cargo_habitual = 'Especialista en estructuras' WHERE id = 'PRF-0017' AND cargo_habitual IS NULL;
UPDATE rep_profesionales SET cargo_habitual = 'Supervisor de obra' WHERE id = 'PRF-0001' AND cargo_habitual IS NULL;
UPDATE rep_profesionales SET cargo_habitual = 'Especialista en estructuras' WHERE id = 'PRF-0002' AND cargo_habitual IS NULL;
UPDATE rep_profesionales SET cargo_habitual = 'Especialista en instalaciones sanitarias' WHERE id = 'PRF-0003' AND cargo_habitual IS NULL;
UPDATE rep_profesionales SET cargo_habitual = 'Especialista en instalaciones de comunicación' WHERE id = 'PRF-0004' AND cargo_habitual IS NULL;
UPDATE rep_profesionales SET cargo_habitual = 'Especialista en calidad de obras' WHERE id = 'PRF-0005' AND cargo_habitual IS NULL;
UPDATE rep_profesionales SET sectores = 'CARRETERA' WHERE id = 'PRF-0012' AND sectores IS NULL;
UPDATE rep_profesionales SET notas = COALESCE(notas || char(10), '') || '⚠ El Anexo N° 15 de la oferta de Áncash (p. 70) lo nombra «Franz López Campos»; su diploma y sus certificados dicen «López Ocampo». Revisar antes de presentar.' WHERE id = 'PRF-0015';
COMMIT;

SELECT p.id, p.sector, COUNT(c.id) FROM plantel_plantillas p LEFT JOIN plantel_plantilla_cargos c ON c.plantilla_id = p.id GROUP BY p.id;
