/**
 * Los dos portales donde una obra declarada se contrasta contra el registro oficial.
 *
 * El enlace lleva la obra en el fragmento de la dirección, y así la extensión sabe qué obra se está
 * verificando sin que nadie copie ni pegue nada: en Infobras consulta el registro sola y ofrece los
 * candidatos, porque el nombre del certificado casi nunca coincide con el oficial; en Invierte.pe
 * llena el filtro y señala el captcha, que lo resuelve la persona. Quien no tenga la extensión
 * instalada abre el portal igual y busca a mano.
 *
 * Vive aparte de la hoja de verificación porque la cola de pendientes enlaza a los mismos sitios y
 * una sola forma de armar la dirección evita que las dos se separen.
 */
export const PORTALES = {
  INFOBRAS: 'https://infobras.contraloria.gob.pe/InfobrasWeb/Mapa/Index',
  INVIERTE: 'https://ofi5.mef.gob.pe/invierte/consultapublica/consultainversiones',
} as const;

export type Portal = keyof typeof PORTALES;

export function enlacePortal(portal: Portal, o: { id: string; objeto: string }, cui?: string | null): string {
  const carga = encodeURIComponent(JSON.stringify({ e: o.id, n: o.objeto, c: cui ?? undefined }));
  return `${PORTALES[portal]}#gbo=${carga}`;
}
