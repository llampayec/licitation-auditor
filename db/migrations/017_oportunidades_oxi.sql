-- Oportunidades de Obras por Impuestos (Ley 29230): no están en el SEACE; se encuentran con una búsqueda en internet.
ALTER TABLE oportunidades ADD COLUMN fuente TEXT NOT NULL DEFAULT 'SEACE';
ALTER TABLE oportunidades ADD COLUMN url TEXT;
