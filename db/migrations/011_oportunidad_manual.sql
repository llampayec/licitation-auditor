-- Datos de una licitación registrada a mano que pasa primero por Oportunidades: cronograma, cliente, bases y
-- observaciones se guardan aquí y se aplican al proceso cuando se decide postular.
ALTER TABLE oportunidades ADD COLUMN manual TEXT;
