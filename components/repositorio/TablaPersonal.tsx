import Link from 'next/link';
import { NOMBRE_SECTOR, leerSectores } from '@/core/cartera/clasificacion';
import { EnlacePdf } from './ui';

/**
 * El personal clave como una tabla y no como una rejilla de tarjetas.
 *
 * Armar un plantel es comparar: quién tiene más años, a quién le falta papel, quién ha hecho
 * carreteras. Las tarjetas lo impiden —no se puede recorrer una columna de años con la vista— y
 * además desperdician la pantalla: cinco de las nueve tarjetas contenían una sola fila.
 *
 * La tabla ordena por el riesgo de descalificación, de modo que quien tiene un problema
 * aparece arriba sin que nadie lo busque.
 */

export interface FilaPersonal {
  id: string;
  nombres: string;
  profesion: string | null;
  colegiatura: string | null;
  cargo: string;
  sectores: string | null;
  anios: number | null;
  bloquean: number;
  reparos: number;
  titulo: { fuente: string | null; desde: number | null; hasta: number | null } | null;
  certificados: number;
}

export type Orden = 'reparos' | 'anios' | 'nombre' | 'cargo';

const ORDENES: { id: Orden; texto: string }[] = [
  { id: 'reparos', texto: 'Lo que bloquea' },
  { id: 'anios', texto: 'Años' },
  { id: 'cargo', texto: 'Cargo' },
  { id: 'nombre', texto: 'Nombre' },
];

/** Los mínimos de experiencia que más piden las bases para el personal clave. */
export const ANIOS_MINIMOS = [2, 3, 5] as const;

/**
 * Si cumple un mínimo de años, con la misma cifra que muestra la tabla (un decimal): quien ve 3,0
 * entra en «3 años o más». Quien no tiene fechas no lo cumple: no se sabe.
 */
export const cumpleAnios = (anios: number | null, minimo: number) => anios != null && Math.round(anios * 10) / 10 >= minimo;

/** Listo para presentar: nada con riesgo de descalificación y el título cargado. */
export const listoParaPresentar = (f: Pick<FilaPersonal, 'bloquean' | 'titulo'>) => f.bloquean === 0 && f.titulo !== null;

export function ordenar(filas: FilaPersonal[], orden: Orden): FilaPersonal[] {
  const porNombre = (a: FilaPersonal, b: FilaPersonal) => a.nombres.localeCompare(b.nombres, 'es');
  return [...filas].sort((a, b) => {
    if (orden === 'anios') return (b.anios ?? -1) - (a.anios ?? -1) || porNombre(a, b);
    if (orden === 'nombre') return porNombre(a, b);
    if (orden === 'cargo') return a.cargo.localeCompare(b.cargo, 'es') || porNombre(a, b);
    return b.bloquean - a.bloquean || b.reparos - a.reparos || porNombre(a, b);
  });
}

export function TablaPersonal({
  filas,
  orden,
  enlace,
}: {
  filas: FilaPersonal[];
  orden: Orden;
  /** Arma la dirección conservando los demás filtros de la página. */
  enlace: (cambios: Record<string, string>) => string;
}) {
  if (filas.length === 0) {
    return <p className="panel px-5 py-6 text-sm text-[var(--suave)]">Ningún profesional coincide.</p>;
  }

  return (
    <div className="panel overflow-hidden">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-[var(--borde)] bg-[var(--fondo)]/60 text-left">
            <Th>
              Profesional <Ordenar actual={orden} por="nombre" enlace={enlace} />
            </Th>
            <Th>
              Cargo <Ordenar actual={orden} por="cargo" enlace={enlace} />
            </Th>
            <Th>Tipo de obra</Th>
            <Th derecha>
              Años <Ordenar actual={orden} por="anios" enlace={enlace} />
            </Th>
            <Th>
              Pendiente <Ordenar actual={orden} por="reparos" enlace={enlace} />
            </Th>
            <Th derecha>Documentos</Th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--borde)]">
          {filas.map((p) => (
            <tr key={p.id} className="hover:bg-[var(--fondo)]/50">
              <td className="px-4 py-2.5">
                <Link href={`/repositorio/profesionales/${p.id}`} className="font-medium text-[var(--marino)] hover:underline">
                  {p.nombres}
                </Link>
                <span className="block text-xs text-[var(--suave)]">
                  {[p.profesion, p.colegiatura].filter(Boolean).join(' · ') || 'Profesión por registrar'}
                </span>
              </td>
              <td className="px-4 py-2.5 text-[var(--suave)]">{p.cargo}</td>
              <td className="px-4 py-2.5 text-xs text-[var(--suave)]">
                {leerSectores(p.sectores).map((s) => NOMBRE_SECTOR[s] ?? s).join(' · ') || (
                  <span className="text-[var(--ambar)]">sin asignar</span>
                )}
              </td>
              <td className={`whitespace-nowrap px-4 py-2.5 text-right tabular-nums ${p.anios ? 'font-semibold text-[var(--marino)]' : 'text-[var(--ambar)]'}`}>
                {p.anios ? p.anios.toLocaleString('es-PE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : 'sin fechas'}
              </td>
              <td className="px-4 py-2.5">
                {/* Solo se marca lo que exige acción: lo que está en orden no necesita adorno. */}
                {p.bloquean > 0 ? (
                  <Link
                    href={`/repositorio/profesionales/${p.id}?t=verificacion`}
                    className="whitespace-nowrap rounded-md bg-[var(--rojo)]/10 px-2 py-0.5 text-xs font-medium text-[var(--rojo)] hover:underline"
                  >
                    {p.bloquean} con riesgo de descalificación
                  </Link>
                ) : p.reparos > 0 ? (
                  <Link
                    href={`/repositorio/profesionales/${p.id}?t=verificacion`}
                    className="text-xs text-[var(--suave)] hover:underline"
                  >
                    {p.reparos} por revisar
                  </Link>
                ) : (
                  <span className="text-xs text-[var(--verde)]">sin reparos</span>
                )}
              </td>
              <td className="whitespace-nowrap px-4 py-2.5 text-right text-xs">
                {p.titulo && (
                  <EnlacePdf fuente={p.titulo.fuente} desde={p.titulo.desde} hasta={p.titulo.hasta}>
                    Título
                  </EnlacePdf>
                )}
                <span className="ml-3 text-[var(--suave)] tabular-nums">{p.certificados} cert.</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Th({ children, derecha }: { children: React.ReactNode; derecha?: boolean }) {
  return (
    <th scope="col" className={`px-4 py-2 text-xs font-medium text-[var(--suave)] ${derecha ? 'text-right' : ''}`}>
      {children}
    </th>
  );
}

/** La flecha que ordena por esta columna; la activa se marca y no enlaza a sí misma. */
function Ordenar({ actual, por, enlace }: { actual: Orden; por: Orden; enlace: (c: Record<string, string>) => string }) {
  if (actual === por) return <span className="text-[var(--marino)]">↓</span>;
  return (
    <Link href={enlace({ o: por })} aria-label={`Ordenar por ${por}`} className="text-[var(--gris)] hover:text-[var(--acento)]">
      ↓
    </Link>
  );
}

export { ORDENES };
