-- Un cambio de fecha no puede depender de que alguien entre a la ficha a verlo. Queda como alerta
-- abierta, delante de todo, hasta que una persona la cierre a mano. El acuse es de cada persona:
-- que Mónica lo haya visto no significa que lo haya visto quien venga después.

CREATE TABLE alertas_vistas (
  usuario_id   TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  historial_id INTEGER NOT NULL REFERENCES historial (id) ON DELETE CASCADE,
  cerrada_en   TEXT    NOT NULL,
  PRIMARY KEY (usuario_id, historial_id)
);

CREATE INDEX idx_alertas_vistas_usuario ON alertas_vistas (usuario_id);

-- Arranque limpio: lo anterior a las últimas 24 horas entra como cerrado. Si no, el primer día
-- se abrirían decenas de avisos viejos de golpe y el aviso dejaría de significar algo.
INSERT INTO alertas_vistas (usuario_id, historial_id, cerrada_en)
SELECT u.id, h.id, strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
FROM historial h
  CROSS JOIN users u
WHERE h.campo LIKE 'hito.%'
  AND h.fecha < strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 day');
