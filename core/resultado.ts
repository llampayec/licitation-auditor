import { ZodError } from 'zod';

/**
 * Lo que devuelve toda acción de servidor. Next.js reemplaza el mensaje de una excepción por un texto
 * genérico en producción, así que una acción que lanza deja al usuario sin saber qué pasó: escribe un
 * monto mal, pulsa Guardar, la pantalla no cambia y no hay explicación. Aquí el error viaja como dato.
 */
export type Resultado = { ok: true; mensaje?: string } | { ok: false; mensaje: string; campo?: string };

/**
 * Un error que el usuario puede corregir: un campo vacío, un formato equivocado, una sesión vencida.
 * Su texto se muestra tal cual, así que se escribe pensando en quien lo va a leer.
 */
export class ErrorDeUso extends Error {
  constructor(
    mensaje: string,
    readonly campo?: string,
  ) {
    super(mensaje);
    this.name = 'ErrorDeUso';
  }
}

/** El mismo error, en forma de función, para usarlo dentro de una expresión. */
export function errorDeUso(mensaje: string, campo?: string): never {
  throw new ErrorDeUso(mensaje, campo);
}

/** La sesión vencida es el error de uso más común: siempre se dice igual. */
export const SESION_VENCIDA = 'La sesión venció. Hay que volver a ingresar y repetir la operación.';

/**
 * `redirect()` y `notFound()` de Next.js funcionan lanzando una excepción con un `digest` propio:
 * si se atrapa, la navegación no ocurre. Se reconocen para dejarlas pasar.
 */
export function esControlDeNext(e: unknown): boolean {
  const d = (e as { digest?: unknown })?.digest;
  return typeof d === 'string' && (d.startsWith('NEXT_REDIRECT') || d === 'NEXT_NOT_FOUND' || d.startsWith('NEXT_HTTP_ERROR_FALLBACK'));
}

/** El nombre del campo y el motivo, en castellano, del primer problema que encontró Zod. */
export function mensajeDeZod(e: ZodError): { mensaje: string; campo?: string } {
  const p = e.issues[0];
  if (!p) return { mensaje: 'Hay un dato mal escrito en el formulario.' };
  const campo = p.path.filter((x) => typeof x === 'string').join('.') || undefined;
  // Un mensaje escrito a mano en el esquema está pensado para quien llena el formulario: se respeta.
  if (!ES_DE_ZOD.test(p.message)) return { mensaje: p.message, campo };
  const nombre = campo ? NOMBRES_DE_CAMPO[campo] ?? campo.replace(/_/g, ' ') : 'un dato';
  // Zod no marca aparte el campo que no llegó: lo dice en su mensaje («received undefined»).
  if (p.code === 'invalid_type' && /received undefined/i.test(p.message)) return { mensaje: `Falta ${nombre}.`, campo };
  if (p.code === 'too_big') return { mensaje: `${mayuscula(nombre)}: el texto es demasiado largo.`, campo };
  if (p.code === 'too_small') return { mensaje: `${mayuscula(nombre)}: falta completarlo.`, campo };
  return { mensaje: `${mayuscula(nombre)}: el valor no tiene el formato esperado.`, campo };
}

/** Los textos que trae Zod de fábrica, en inglés, que sí hay que traducir. */
const ES_DE_ZOD = /^(Invalid|Too (big|small)|Expected|Unrecognized|Required|Not a|Must )/;

const NOMBRES_DE_CAMPO: Record<string, string> = {
  valor_referencial: 'el valor referencial',
  nomenclatura: 'la nomenclatura',
  entidad: 'la entidad',
  objeto: 'el objeto',
  linea: 'la línea',
  familia: 'el tipo de trabajo',
  sector: 'el sector',
  canal: 'el canal',
  comite: 'el comité',
  cliente: 'el cliente o socio',
  decision: 'la decisión',
  observaciones: 'las observaciones',
  presentacion: 'la fecha de presentación',
  nombre: 'el nombre',
  ruc: 'el RUC',
  monto: 'el monto',
  pct: 'el porcentaje',
  empresa: 'la empresa',
  proceso: 'el proceso',
  responsable: 'el responsable',
};

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Una referencia corta para que el usuario pueda nombrar el error que vio y encontrarlo en el registro. */
const referencia = () => Math.random().toString(36).slice(2, 7).toUpperCase();

/**
 * Envuelve el cuerpo de una acción de servidor. Un `ErrorDeUso` o un error de Zod vuelven como mensaje
 * al formulario; cualquier otro se registra entero en el servidor y vuelve con una referencia, porque el
 * detalle técnico no le sirve a quien está llenando una ficha pero sí hace falta para encontrar la causa.
 * El cuerpo puede devolver un texto para decir cómo salió («Nada que cambiar», «3 fechas actualizadas»).
 */
export async function accion(cuerpo: () => void | string | Promise<void | string>, exito?: string): Promise<Resultado> {
  try {
    const propio = await cuerpo();
    const mensaje = typeof propio === 'string' ? propio : exito;
    return mensaje ? { ok: true, mensaje } : { ok: true };
  } catch (e) {
    if (esControlDeNext(e)) throw e;
    if (e instanceof ErrorDeUso) return { ok: false, mensaje: e.message, ...(e.campo ? { campo: e.campo } : {}) };
    if (e instanceof ZodError) {
      const { mensaje, campo } = mensajeDeZod(e);
      return { ok: false, mensaje, ...(campo ? { campo } : {}) };
    }
    const ref = referencia();
    console.error(`[accion ${ref}]`, e);
    const detalle = e instanceof Error ? e.message : String(e);
    return { ok: false, mensaje: `No se pudo completar la operación (${ref}): ${detalle.slice(0, 160)}` };
  }
}
