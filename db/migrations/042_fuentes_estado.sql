-- Estado explícito de cada fuente.
--
-- `activo` valía 0 tanto si decidimos no usar una fuente como si se rompió sola, y son cosas
-- distintas: una caída se reintenta, una decisión no. Peor: una fuente que devuelve cero sin
-- explicación es indistinguible de una que nadie revisó.
--
-- Ahora manda `estado` y cada fila dice por qué está donde está:
--   ACTIVA               se lee en cada corrida.
--   CAIDA_ORIGEN         el sitio está caído; se reintenta.
--   BLOQUEADA_POR_DISENO el portal rechaza clientes automáticos; no se rodea esa decisión.
--   SIN_UTILIDAD         se leyó y no aporta nada que no tengamos por otra vía.
--   PENDIENTE_DECISION   hay un camino identificado pero falta decidir si se construye.
-- `activo` queda sincronizada por compatibilidad; nadie debería leerla.
ALTER TABLE fuentes_web ADD COLUMN estado TEXT NOT NULL DEFAULT 'ACTIVA';
ALTER TABLE fuentes_web ADD COLUMN nota TEXT;

UPDATE fuentes_web SET estado = 'ACTIVA', nota = NULL WHERE activo = 1;
UPDATE fuentes_web SET estado = 'SIN_UTILIDAD', nota = ultimo_error WHERE activo = 0;

UPDATE fuentes_web
   SET estado = 'BLOQUEADA_POR_DISENO',
       nota = 'Devuelve 403 a cualquier cliente automatico. El portal declara que no quiere automatizacion y esa decision se respeta. Vias legitimas, ambas con registro de proveedor: la UNGM Notice API (OData v4, con OAuth2 previa aprobacion en su Developer Center) y el Tender Alert Service, que manda avisos por correo filtrados por codigos UNSPSC y viene con la cuenta Pro. Es una decision de GBO, no de ingenieria.'
 WHERE nombre LIKE 'UNGM%';

UPDATE fuentes_web
   SET estado = 'SIN_UTILIDAD',
       nota = 'Certificado TLS autofirmado en la cadena (X509_V_ERR_SELF_SIGNED_CERT_IN_CHAIN). No se desactiva la verificacion. ProInversion ademas movio su portal a investinperu.pe, asi que este dominio es legado.'
 WHERE nombre LIKE 'ProInversión — Obras%';

UPDATE fuentes_web
   SET nombre = 'ProInversión — convocatorias OxI (investinperu)',
       url = 'https://www.investinperu.pe/inversiones-convocatorias-oxi/',
       estado = 'PENDIENTE_DECISION',
       nota = 'Portal nuevo de ProInversion, verificado el 2026-12-04. La pagina solo trae los filtros: el listado se pide al pulsar APLICAR, con un POST a /wp-content/themes/hello-elementor-child/__api/service/oxi/oxiPortfolioSelectionServicePRD.php, cuyo cuerpo no esta documentado. Para leerla haria falta que el lector sepa hacer POST con un cuerpo guardado, contra un archivo interno del tema que puede cambiar sin aviso. Hoy no se justifica: las OxI ya entran por el buscador de gob.pe, que es donde las entidades las publican, con enlaces publicos y estables.'
 WHERE nombre LIKE 'ProInversión — procesos%';

UPDATE fuentes_web
   SET estado = 'SIN_UTILIDAD',
       nota = 'Su contratacion ordinaria va por el SEACE, que ya cubrimos, y sus expresiones de interes de banca multilateral salen por las APIs del BID y del Banco Mundial. La portada institucional no lista convocatorias: de OSITRAN salio un falso positivo, una resolucion que aprueba un expediente de contratacion tomada por convocatoria.'
 WHERE nombre LIKE 'OSITRAN%' OR nombre LIKE 'PNSU%' OR nombre LIKE 'PNSR%' OR nombre LIKE 'UE118%';

UPDATE fuentes_web SET activo = CASE WHEN estado = 'ACTIVA' THEN 1 ELSE 0 END;
