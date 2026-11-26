-- El contraste de cada certificado contra el registro oficial, antes de que una persona lo confirme.
--
-- Una obra del repositorio tiene a lo sumo un contraste vigente: qué registro oficial se propone
-- como su obra, qué se sugiere (corresponde, corresponde con observación, es otra obra) y por qué.
-- La confirmación de la persona sigue guardándose donde ya se guardaba —la marca de revisión del
-- registro oficial y los datos oficiales pegados a la obra—; esto es lo que se le pone delante para
-- que decida.
--
-- Vive en la base y no en el código para que el mismo contraste se vea desde el perfil de la
-- persona y desde la propuesta en la que se presentó, y para que un certificado nuevo entre igual.
CREATE TABLE IF NOT EXISTS rep_contraste (
  experiencia_id TEXT PRIMARY KEY REFERENCES rep_experiencias (id) ON DELETE CASCADE,
  candidato_id TEXT REFERENCES rep_oficial_candidatos (id) ON DELETE SET NULL,
  sugerido TEXT NOT NULL CHECK (sugerido IN ('CORRESPONDE', 'OBSERVACION', 'OTRA_OBRA')),
  nota TEXT,
  sugerido_por TEXT,
  fecha TEXT NOT NULL
);
