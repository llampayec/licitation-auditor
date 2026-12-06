import type { DB } from '@/lib/db';
import type { ClienteOcds } from '@/core/cartera/ocds/client';
import { clasificarFila, type FilaClasificable } from './clasificacion';
import { fechaDeSenal, senalDeCierre } from './cierre';

/**
 * La clasificación guardada, al día.
 *
 * Dos trabajos distintos. `reclasificar` vuelve a aplicar las reglas a lo que ya está en la base,
 * sin red: hace falta cada día porque la vigencia depende de la fecha (a los 90 días sin señal pasa
 * a «Por confirmar») y cuando cambia una regla. `revisarCierres` consulta el registro OCDS de las
 * filas todavía abiertas para ver si publicaron buena pro, contrato o desierto: cuesta una llamada
 * por fila, así que se hace de a poco.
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

export interface OpcionesCierres {
  hoy: string;
  /** Tope de consultas por corrida. */
  maximo?: number;
  /** Días que pasan antes de volver a consultar una fila sin señal. */
  cadaDias?: number;
  /** Para mostrar el avance en una corrida larga. */
  alAvanzar?: (hechas: number, total: number) => void;
}

export interface ResultadoCierres {
  consultadas: number;
  cerradas: number;
  errores: number;
  /** Filas abiertas que quedaron para otra corrida por el tope. */
  pendientes: number;
}

/**
 * Tramos cuya vigencia importa. Lo «fuera de seguimiento» no se revisa: GBO no lo sigue, y son
 * casi un tercio de las filas.
 */
const TRAMOS_REVISADOS = ['PRINCIPAL', 'COMPLEMENTARIO', 'SIN_MONTO', 'SIN_UBICACION'];

/**
 * Consulta el registro OCDS de las filas abiertas que hace más de `cadaDias` no se miran.
 *
 * Una vez que aparece la señal la fila no se vuelve a consultar: el cierre es un hecho publicado y
 * no se deshace (una reconvocatoria entra como llamada nueva y borra la señal; ver
 * consolidarReconvocatoria). Primero van las nunca revisadas y después las revisadas hace más
 * tiempo, así el tope reparte las consultas a lo largo de la semana.
 *
 * Sólo filas del SEACE: las de OxI y portales no tienen registro OCDS.
 */
export async function revisarCierres(db: DB, cliente: ClienteOcds, o: OpcionesCierres): Promise<ResultadoCierres> {
  const maximo = o.maximo ?? 300;
  const cadaDias = o.cadaDias ?? 7;
  const limite = new Date(Date.parse(`${o.hoy}T00:00:00Z`) - cadaDias * 86_400_000).toISOString().slice(0, 10);
  const marcadores = TRAMOS_REVISADOS.map(() => '?').join(', ');
  const abiertas = db
    .prepare(
      `SELECT id, ocid FROM oportunidades
       WHERE senal_cierre IS NULL
         AND COALESCE(fuente, 'SEACE') = 'SEACE'
         AND tramo IN (${marcadores})
         AND (cierre_revisado_en IS NULL OR cierre_revisado_en <= ?)
       ORDER BY cierre_revisado_en IS NOT NULL, cierre_revisado_en, publicada_en`,
    )
    .all(...TRAMOS_REVISADOS, limite) as { id: string; ocid: string }[];

  const r: ResultadoCierres = { consultadas: 0, cerradas: 0, errores: 0, pendientes: Math.max(0, abiertas.length - maximo) };
  const guardar = db.prepare('UPDATE oportunidades SET senal_cierre = ?, senal_cierre_en = ?, cierre_revisado_en = ? WHERE id = ?');
  const cerradas: string[] = [];

  const lote = abiertas.slice(0, maximo);
  for (const [i, f] of lote.entries()) {
    o.alAvanzar?.(i, lote.length);
    try {
      const registro = (await cliente.obtenerRecord(f.ocid)).records?.[0]?.compiledRelease;
      r.consultadas++;
      if (!registro) {
        guardar.run(null, null, o.hoy, f.id);
        continue;
      }
      const senal = senalDeCierre(registro);
      guardar.run(senal, senal ? fechaDeSenal(registro) : null, o.hoy, f.id);
      if (senal) {
        r.cerradas++;
        cerradas.push(f.id);
      }
    } catch {
      // Una consulta fallida no marca la fila como revisada: vuelve a la cola de mañana.
      r.errores++;
    }
  }
  if (cerradas.length > 0) reclasificar(db, o.hoy, cerradas);
  return r;
}

/** Lo que corre cada día después del barrido: señales de cierre nuevas y vigencia al día. */
export async function mantenerClasificacion(
  db: DB,
  cliente: ClienteOcds,
  hoy: string,
): Promise<{ cierres: ResultadoCierres; reclasificacion: ResultadoReclasificacion }> {
  const cierres = await revisarCierres(db, cliente, { hoy });
  const reclasificacion = reclasificar(db, hoy);
  return { cierres, reclasificacion };
}
