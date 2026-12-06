import type { DB } from '@/lib/db';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';

/**
 * Lo que cambió en la cartera desde la última vez que la persona miró el centro de control.
 *
 * La plataforma ya guardaba todo en el historial, pero solo se podía ver abriendo convocatoria por
 * convocatoria, y lo que escribía el sistema quedaba fuera. Aquí se lee ese mismo historial, se
 * traduce a una frase corta y se agrupa por convocatoria, que es como se lee una novedad: primero
 * cuál, después qué le pasó.
 *
 * La marca de «hasta dónde vi» es de cada persona y solo avanza cuando ella lo dice. Mientras no lo
 * haga, lo de ayer sigue estando: una novedad que desaparece porque alguien recargó la página no
 * sirve de aviso.
 */

export type TonoNovedad = 'AVISO' | 'FECHA' | 'DATO';

export interface Cambio {
  texto: string;
  tono: TonoNovedad;
  cuando: string;
  porPersona: boolean;
}

export interface Novedad {
  proceso: string;
  nomenclatura: string | null;
  titulo: string;
  cambios: Cambio[];
  /** Cambios que no entraron en la lista corta. */
  mas: number;
  ultima: string;
}

const NOMBRE_HITO: Record<string, string> = {
  CONVOCATORIA: 'Convocatoria',
  CONSULTAS: 'Consultas',
  INTEGRACION: 'Bases integradas',
  PRESENTACION: 'Presentación',
  BUENA_PRO: 'Buena pro',
};

/**
 * «2026-11-13» o «2026-11-13 10:00» → «13/11».
 *
 * El Excel traía notas donde iba la fecha —«NO SE INTEGRA», «ESPERA RESULTADOS»— y esas notas
 * quedaron guardadas como valor del hito. Recortar las posiciones de un texto que no es fecha
 * producía cosas como «TE/ I», así que lo que no tenga forma de fecha se muestra tal cual vino.
 */
const ES_FECHA = /^\d{4}-\d{2}-\d{2}/;
const corta = (f: string | null): string => (!f ? 'sin fecha' : ES_FECHA.test(f) ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : f);

const recorta = (t: string, n = 90): string => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

const llano = (t: string): string =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** El SEACE guarda la acción como «Postergación (2026-11-12): MOTIVO». */
const ACCION = /^(.+?)\s*\((\d{4}-\d{2}-\d{2})\):\s*(.*)$/;

const ACCION_EN_PALABRAS: { busca: RegExp; di: (f: string) => string }[] = [
  { busca: /integracion de bases|integración de bases/i, di: (f) => `Bases integradas el ${f}` },
  { busca: /postergaci/i, di: (f) => `Postergado el ${f}` },
  { busca: /elevaci/i, di: (f) => `Elevado al OECE el ${f}` },
  { busca: /nulidad|nulo/i, di: (f) => `Declarado nulo el ${f}` },
  { busca: /desierto/i, di: (f) => `Declarado desierto el ${f}` },
  { busca: /cancelaci/i, di: (f) => `Cancelado el ${f}` },
  { busca: /buena pro/i, di: (f) => `Buena pro el ${f}` },
  { busca: /consulta|observaci/i, di: (f) => `Consultas y observaciones el ${f}` },
];

interface Fila {
  id: number;
  proceso_id: string;
  campo: string | null;
  valor_anterior: string | null;
  valor_nuevo: string | null;
  tipo: string;
  fecha: string;
  autor: string;
  nomenclatura: string | null;
  objeto: string | null;
}

/**
 * Una línea del historial en una frase corta, o null si no es novedad para nadie.
 *
 * Va por lista blanca a propósito. El historial guarda también el andamiaje —que un paso arrancó,
 * que se creó cada ítem del checklist, de qué fila del Excel salió la convocatoria—, y eso es
 * trazabilidad, no noticia. Lo que entra acá es lo que haría que alguien cambie lo que iba a hacer hoy.
 */
export function enPalabras(h: Fila, pasos?: Map<number, string>): { texto: string; tono: TonoNovedad } | null {
  const campo = h.campo ?? '';

  if (campo === 'accion_seace') {
    const m = ACCION.exec(h.valor_nuevo ?? '');
    if (!m) return h.valor_nuevo ? { texto: recorta(h.valor_nuevo), tono: 'AVISO' } : null;
    const [, accion, fecha, motivo] = m;
    const dia = corta(fecha!);
    const frase = ACCION_EN_PALABRAS.find((x) => x.busca.test(accion!));
    const base = frase ? frase.di(dia) : `${accion} el ${dia}`;
    // El SEACE repite el nombre de la acción como motivo («Motivo Elevacion de Observación»): eso no
    // agrega nada. Un motivo escrito por el comité sí, y es lo único que explica por qué pasó.
    const propio = llano((motivo ?? '').replace(/^motivo\s+/i, ''));
    const nombre = llano(accion ?? '');
    const util = propio.length > 12 && !nombre.includes(propio) && !propio.includes(nombre);
    return { texto: util ? `${base}: ${recorta(motivo!.replace(/^[Mm]otivo\s+/, ''), 70)}` : base, tono: 'AVISO' };
  }

  if (campo.startsWith('hito.')) {
    const nombre = NOMBRE_HITO[campo.slice(5)] ?? campo.slice(5);
    if (!h.valor_anterior) return { texto: `${nombre}: ${corta(h.valor_nuevo)}`, tono: 'FECHA' };
    if (corta(h.valor_anterior) === corta(h.valor_nuevo)) return null; // solo cambió la hora
    return { texto: `${nombre}: ${corta(h.valor_anterior)} → ${corta(h.valor_nuevo)}`, tono: 'FECHA' };
  }

  if (campo === 'captura_ficha') {
    // «5 fechas leídas, 0 cambiadas» no es novedad: lo interesante es cuando cambió algo.
    if (/,\s*0\s+cambiad/i.test(h.valor_nuevo ?? '')) return null;
    return { texto: h.valor_nuevo ?? 'Ficha revisada en el SEACE', tono: 'DATO' };
  }

  // Un paso que se cierra sí es noticia; que arranque, o que se creen sus ítems, es andamiaje.
  const fin = /^paso\.(\d+)\.fin$/.exec(campo);
  if (fin) {
    const n = Number(fin[1]);
    return { texto: `Terminado: ${pasos?.get(n) ?? `paso ${n}`}`, tono: 'DATO' };
  }

  if (campo === 'revision_pendiente') return h.valor_nuevo ? { texto: recorta(h.valor_nuevo), tono: 'AVISO' } : null;
  if (campo === 'decision')
    return { texto: h.valor_nuevo === 'PARTICIPAR' ? 'Se decidió postular' : `Decisión: ${h.valor_nuevo ?? 'sin definir'}`, tono: 'DATO' };
  if (campo === 'valor_referencial' || campo === 'experiencia_exigida') {
    const etiqueta = campo === 'valor_referencial' ? 'Valor referencial' : 'Experiencia exigida';
    return { texto: `${etiqueta}: ${h.valor_anterior ?? 'sin dato'} → ${h.valor_nuevo ?? 'sin dato'}`, tono: 'DATO' };
  }
  if (campo === 'postor') return { texto: `Postor: ${recorta(h.valor_nuevo ?? '', 70)}`, tono: 'DATO' };
  if (campo === 'responsable_id' || campo === 'responsable') return { texto: 'Cambió el responsable', tono: 'DATO' };
  if (campo === 'reinicio') return { texto: recorta(h.valor_nuevo ?? 'Proceso reiniciado'), tono: 'AVISO' };

  if (h.tipo === 'RECONVOCATORIA') return { texto: 'Reconvocado', tono: 'AVISO' };
  if (h.tipo === 'REACTIVACION') return { texto: 'Reactivado', tono: 'AVISO' };

  // Todo lo demás —el alta, la importación, el andamiaje de los pasos— queda en la ficha.
  return null;
}

/** Lo que cambió después de `desde`, agrupado por convocatoria y de lo más reciente a lo más viejo. */
export function novedades(
  db: DB,
  desde: string,
  opciones: {
    convocatorias?: number;
    porConvocatoria?: number;
    /** Solo lo que detectó la extensión al leer el SEACE: fuera lo que escribió una persona acá. */
    soloSeace?: boolean;
  } = {},
): Novedad[] {
  const { convocatorias = 6, porConvocatoria = 3, soloSeace = false } = opciones;
  const filas = db
    .prepare(
      `SELECT h.id, h.proceso_id, h.campo, h.valor_anterior, h.valor_nuevo, h.tipo, h.fecha, h.autor,
              p.nomenclatura, p.objeto
       FROM historial h JOIN procesos p ON p.id = h.proceso_id
       WHERE h.fecha > ? AND h.proceso_id IS NOT NULL
       ORDER BY h.id DESC LIMIT 600`,
    )
    .all(desde) as Fila[];

  const pasos = new Map(
    (db.prepare('SELECT numero, nombre FROM pasos_catalogo').all() as { numero: number; nombre: string }[]).map((x) => [x.numero, x.nombre]),
  );
  const porProceso = new Map<string, Novedad>();
  const vistos = new Set<string>();
  for (const f of filas) {
    if (soloSeace && f.tipo === 'EDICION') continue;
    const dicho = enPalabras(f, pasos);
    if (!dicho) continue;
    // El mismo cambio contado dos veces (el sistema y la persona) se cuenta una.
    const huella = `${f.proceso_id}|${dicho.texto}`;
    if (vistos.has(huella)) continue;
    vistos.add(huella);

    let n = porProceso.get(f.proceso_id);
    if (!n) {
      n = {
        proceso: f.proceso_id,
        nomenclatura: f.nomenclatura,
        titulo: tituloConvocatoria(f.objeto) ?? f.objeto ?? f.nomenclatura ?? f.proceso_id,
        cambios: [],
        mas: 0,
        ultima: f.fecha,
      };
      porProceso.set(f.proceso_id, n);
    }
    // La extensión escribe con la clave de quien la usa, así que el autor no distingue: lo hace el tipo.
    if (n.cambios.length < porConvocatoria) n.cambios.push({ ...dicho, cuando: f.fecha, porPersona: f.tipo === 'EDICION' });
    else n.mas++;
  }

  // Varios pasos cerrados de corrido son un solo hecho, no cinco renglones.
  for (const n of porProceso.values()) {
    const terminados = n.cambios.filter((c) => c.texto.startsWith('Terminado: '));
    if (terminados.length > 1) {
      const resto = n.cambios.filter((c) => !c.texto.startsWith('Terminado: '));
      const total = terminados.length + n.mas;
      n.cambios = [...resto, { texto: `${total} pasos terminados`, tono: 'DATO', cuando: terminados[0]!.cuando, porPersona: false }];
      n.mas = 0;
    }
  }

  // Primero lo que vino del SEACE, que es lo que nadie puede adivinar; después las fechas; al final
  // lo que alguien de GBO hizo y ya sabe. Dentro de cada grupo, lo más reciente arriba.
  const peso = (n: Novedad) => (n.cambios.some((c) => c.tono === 'AVISO') ? 0 : n.cambios.some((c) => c.tono === 'FECHA') ? 1 : 2);
  return [...porProceso.values()]
    .sort((a, b) => peso(a) - peso(b) || (a.ultima < b.ultima ? 1 : -1))
    .slice(0, convocatorias);
}

/** Cuántas convocatorias tienen algo nuevo, sin recortar a las que se muestran. */
export function cuantasConNovedad(db: DB, desde: string): number {
  return novedades(db, desde, { convocatorias: 1000, porConvocatoria: 1 }).length;
}

const HACE_UNA_SEMANA = 7;

/** Desde cuándo contar para esta persona. La primera vez, la última semana. */
export function desdeCuando(db: DB, usuario: string): string {
  const r = db.prepare('SELECT visto_en FROM centro_visto WHERE usuario_id = ?').get(usuario) as { visto_en: string } | undefined;
  if (r) return r.visto_en;
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - HACE_UNA_SEMANA);
  return d.toISOString();
}

/** Si esta persona marcó alguna vez. Sin marca, «desde que miró» sería una afirmación sin dato. */
export function tieneMarca(db: DB, usuario: string): boolean {
  return !!db.prepare('SELECT 1 FROM centro_visto WHERE usuario_id = ?').get(usuario);
}

export function marcarVisto(db: DB, usuario: string, cuando: string): void {
  db.prepare('INSERT INTO centro_visto (usuario_id, visto_en) VALUES (?, ?) ON CONFLICT (usuario_id) DO UPDATE SET visto_en = excluded.visto_en').run(usuario, cuando);
}
