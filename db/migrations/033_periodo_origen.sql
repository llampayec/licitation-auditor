-- De dónde salió el periodo que dice el certificado.
--
-- Medido sobre los 56 certificados de GBO, el lector acierta el 95 % de lo que se atreve a leer.
-- Ese 5 % restante es la razón de esta columna: un periodo leído por máquina y no confirmado por
-- nadie no puede pesar lo mismo que uno que alguien verificó contra el papel, y sobre todo no puede
-- bloquear una propuesta por su cuenta.
ALTER TABLE rep_documentos ADD COLUMN periodo_origen TEXT;
