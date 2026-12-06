import type { DB } from '@/lib/db';
import type { ClienteOcds } from '@/core/cartera/ocds/client';
import { clasificarFila, type FilaClasificable } from './clasificacion';
import { fechaDeSenal, senalDeCierre } from './cierre';
import { fechasDelRegistro } from './fechasRegistro';

/**
 * La clasificación guardada, al día.
 *
 * Dos trabajos distintos. `reclasificar` vuelve a aplicar las reglas a lo que ya está en la base,
 * sin red: hace falta cada día porque la vigencia depende de la fecha (a los 90 días sin señal pasa
 * a «Por confirmar») y cuando cambia una regla. `revisarRegistros` lee el registro OCDS de las
 * filas todavía abiertas para ver si publicaron buena pro, contrato o desierto, y de paso guarda
 * las fechas del cronograma: cuesta una llamada por fila, así que se hace de a poco.
 */

interface Fila extends FilaClasificable {
  id: string;
  tramo: string | null;
  rol: string | null;
  sector: string | null;
  vigencia: string | null;
}

export interface ResultadoReclasificacion {
  filas: number;
  cambiadas: number;
  /** Cuántas cambiaron de tramo, de vigencia, de rol o de sector, por par «antes → después». */
  movimientos: Record<'tramo' | 'vigencia' | 'rol' | 'sector', Record<string, number>>;
}

/** Aplica las reglas a todas las filas, o a las indicadas, y guarda lo que cambió. */
export function reclasificar(db: DB, hoy: string, ids?: string[]): ResultadoReclasificacion {
  const filas = (
    ids
      ? ids.map((id) => db.prepare('SELECT * FROM oportunidades WHERE id = ?').get(id)).filter(Boolean)
      : db.prepare('SELECT * FROM oportunidades').all()
  ) as Fila[];
  const escribir = db.prepare('UPDATE oportunidades SET tramo = ?, rol = ?, sector = ?, vigencia = ? WHERE id = ?');
  const r: ResultadoReclasificacion = { filas: filas.length, cambiadas: 0, movimientos: { tramo: {}, vigencia: {}, rol: {}, sector: {} } };
  const anotar = (campo: keyof ResultadoReclasificacion['movimientos'], antes: string | null, despues: string | null) => {
    if (antes === despues) return false;
    const clave = `${antes ?? '(vacío)'} → ${despues ?? '(sin sector)'}`;
    r.movimientos[campo][clave] = (r.movimientos[campo][clave] ?? 0) + 1;
    return true;
  };

  db.transaction(() => {
    for (const f of filas) {
      const c = clasificarFila(f, hoy);
      const cambia = [
        anotar('tramo', f.tramo, c.tramo),
        anotar('vigencia', f.vigencia, c.vigencia),
        anotar('rol', f.rol, c.rol),
        anotar('sector', f.sector, c.sector),
      ].some(Boolean);
      if (cambia) {
        escribir.run(c.tramo, c.rol, c.sector, c.vigencia, f.id);
        r.cambiadas++;
      }
    }
  })();
  return r;
}

export interface OpcionesRevision {
  hoy: string;
  /** Tope de consultas por corrida. */
  maximo?: number;
  /** Días que pasan antes de volver a leer una fila abierta. */
  cadaDias?: number;
  /** Lo mismo para el radar principal, que se mira más seguido. */
  cadaDiasPrincipal?: number;
  /** Para mostrar el avance en una corrida larga. */
  alAvanzar?: (hechas: number, total: number) => void;
}

export interface ResultadoRevision {
  consultadas: number;
  cerradas: number;
  /** Filas a las que la lectura les dio al menos una fecha que no tenían o que cambió. */
  con_fechas_nuevas: number;
  errores: number;
  /** Filas abiertas que quedaron para otra corrida por el tope. */
  pendientes: number;
}

/**
 * Tramos cuya vigencia importa. Lo «fuera de seguimiento» no se revisa: GBO no lo sigue, y son
 * casi un tercio de las filas.
 */
const TRAMOS_REVISADOS = ['PRINCIPAL', 'COMPLEMENTARIO', 'SIN_MONTO', 'SIN_UBICACION'];

const restarDias = (hoy: string, n: number) => new Date(Date.parse(`${hoy}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

/**
 * Lee el registro OCDS de las filas abiertas que hace tiempo no se miran, y guarda dos cosas de la
 * misma lectura: la señal de cierre y las fechas del cronograma (fechasRegistro.ts).
 *
 * El radar principal se relee cada 3 días y el resto cada 7: la absolución y la integración caen
 * en las primeras semanas, y para lo principal una semana de atraso pesa. Una vez que aparece la
 * señal la fila no se vuelve a leer: el cierre es un hecho publicado y no se deshace (una
 * reconvocatoria entra como llamada nueva y borra la señal; ver consolidarReconvocatoria). Primero
 * van las nunca leídas y después las leídas hace más tiempo, así el tope reparte las consultas.
 *
 * Una fecha que el registro deja de traer no borra la que ya estaba, y una vez leída la ficha, el
 * fin de consultas y la integración son los de la ficha: el registro ya no los escribe. Sólo filas del SEACE: las de
 * OxI y portales no tienen registro OCDS.
 */
export async function revisarRegistros(db: DB, cliente: ClienteOcds, o: OpcionesRevision): Promise<ResultadoRevision> {
  const maximo = o.maximo ?? 300;
  const limite = restarDias(o.hoy, o.cadaDias ?? 7);
  const limitePrincipal = restarDias(o.hoy, o.cadaDiasPrincipal ?? 3);
  const marcadores = TRAMOS_REVISADOS.map(() => '?').join(', ');
  const abiertas = db
    .prepare(
      `SELECT id, ocid, publicada_en, consultas_fin, absolucion, integracion FROM oportunidades
       WHERE senal_cierre IS NULL
         AND COALESCE(fuente, 'SEACE') = 'SEACE'
         AND tramo IN (${marcadores})
         AND (registro_revisado_en IS NULL
              OR registro_revisado_en <= CASE WHEN tramo = 'PRINCIPAL' THEN ? ELSE ? END)
       ORDER BY registro_revisado_en IS NOT NULL, registro_revisado_en, publicada_en`,
    )
    .all(...TRAMOS_REVISADOS, limitePrincipal, limite) as {
    id: string; ocid: string; publicada_en: string | null; consultas_fin: string | null; absolucion: string | null; integracion: string | null;
  }[];

  const r: ResultadoRevision = { consultadas: 0, cerradas: 0, con_fechas_nuevas: 0, errores: 0, pendientes: Math.max(0, abiertas.length - maximo) };
  const guardar = db.prepare(
    `UPDATE oportunidades SET
       senal_cierre = @senal, senal_cierre_en = @senal_en, registro_revisado_en = @hoy,
       publicada_en = COALESCE(publicada_en, @convocatoria),
       consultas_fin = CASE WHEN ficha_leida_en IS NULL THEN COALESCE(@consultas_fin, consultas_fin) ELSE consultas_fin END,
       absolucion = COALESCE(@absolucion, absolucion),
       integracion = CASE WHEN ficha_leida_en IS NULL THEN COALESCE(@integracion, integracion) ELSE integracion END
     WHERE id = @id`,
  );
  const releer: string[] = [];

  const lote = abiertas.slice(0, maximo);
  for (const [i, f] of lote.entries()) {
    o.alAvanzar?.(i, lote.length);
    try {
      const registro = (await cliente.obtenerRecord(f.ocid)).records?.[0]?.compiledRelease;
      r.consultadas++;
      const senal = registro ? senalDeCierre(registro) : null;
      const fechas = registro ? fechasDelRegistro(registro) : { convocatoria: null, consultas_fin: null, absolucion: null, integracion: null };
      guardar.run({ id: f.id, hoy: o.hoy, senal, senal_en: senal && registro ? fechaDeSenal(registro) : null, ...fechas });
      const nuevas =
        (!f.publicada_en && fechas.convocatoria) ||
        (fechas.consultas_fin && fechas.consultas_fin !== f.consultas_fin) ||
        (fechas.absolucion && fechas.absolucion !== f.absolucion) ||
        (fechas.integracion && fechas.integracion !== f.integracion);
      if (nuevas) r.con_fechas_nuevas++;
      if (senal) r.cerradas++;
      // La fecha de convocatoria rellenada mueve la vigencia por edad; la señal, a cerrada.
      if (senal || (!f.publicada_en && fechas.convocatoria)) releer.push(f.id);
    } catch {
      // Una consulta fallida no marca la fila como revisada: vuelve a la cola de mañana.
      r.errores++;
    }
  }
  if (releer.length > 0) reclasificar(db, o.hoy, releer);
  return r;
}

/** Lo que corre cada día después del barrido: registros abiertos releídos y vigencia al día. */
export async function mantenerClasificacion(
  db: DB,
  cliente: ClienteOcds,
  hoy: string,
): Promise<{ revision: ResultadoRevision; reclasificacion: ResultadoReclasificacion }> {
  const revision = await revisarRegistros(db, cliente, { hoy });
  const reclasificacion = reclasificar(db, hoy);
  return { revision, reclasificacion };
}
