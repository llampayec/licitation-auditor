import Link from 'next/link';
import { NOMBRE_SECTOR, leerSectores } from '@/core/cartera/clasificacion';
import { EnlacePdf } from './ui';
import type { FilaPersonal } from './TablaPersonal';

/**
 * El personal clave en tarjetas: la vista de entrada del repositorio, para recorrer a la gente y
 * reconocerla. Comparar años o cargos de muchos a la vez sigue siendo más fácil en la tabla, que
 * queda a un clic con «Tabla».
 */
export function TarjetasPersonal({ filas }: { filas: FilaPersonal[] }) {
  if (filas.length === 0) return <p className="panel px-5 py-6 text-sm text-[var(--suave)]">Ningún profesional coincide.</p>;
  return (
    <ul className="grid gap-3.5 [grid-template-columns:repeat(auto-fill,minmax(17.5rem,1fr))]">
      {filas.map((p) => {
        const sectores = leerSectores(p.sectores);
        return (
          <li key={p.id} className="panel flex flex-col gap-3 p-4">
            <div className="flex items-start gap-3">
              <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--acento-suave)] text-[15px] font-bold text-[var(--marino)]">
                {iniciales(p.nombres)}
              </span>
              <div className="min-w-0 flex-1">
                <Link href={`/repositorio/profesionales/${p.id}`} className="block font-semibold leading-snug text-[var(--marino)] hover:underline">
                  {p.nombres}
                </Link>
                <span className="block text-xs text-[var(--suave)]">{[p.profesion, p.colegiatura].filter(Boolean).join(' · ') || 'Profesión por registrar'}</span>
              </div>
              <div className="shrink-0 text-right">
                {p.anios ? (
                  <>
                    <span className="block text-[22px] font-bold leading-none tabular-nums text-[var(--marino)]">
                      {p.anios.toLocaleString('es-PE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                    </span>
                    <span className="text-[11px] text-[var(--suave)]">años</span>
                  </>
                ) : (
                  <span className="text-xs text-[var(--ambar)]">sin fechas</span>
                )}
              </div>
            </div>
            <p className="text-sm font-medium text-[var(--texto)]">{p.cargo}</p>
            <div className="flex flex-wrap gap-1.5">
              {sectores.length === 0 && <span className="rounded-md bg-[var(--ambar-suave)] px-2 py-0.5 text-[11.5px] text-[var(--ambar)]">Tipo de obra sin asignar</span>}
              {sectores.map((s) => (
                <span key={s} className="rounded-md bg-[var(--fondo)] px-2 py-0.5 text-[11.5px] text-[var(--suave)]">
                  {NOMBRE_SECTOR[s] ?? s}
                </span>
              ))}
            </div>
            <div className="mt-auto flex items-center justify-between gap-2 border-t border-[var(--borde)] pt-3 text-xs">
              {p.bloquean > 0 ? (
                <Link href={`/repositorio/profesionales/${p.id}?t=verificacion`} className="rounded-md bg-[var(--rojo-suave)] px-2 py-0.5 font-semibold text-[var(--rojo)] hover:underline">
                  {p.bloquean} con riesgo de descalificación
                </Link>
              ) : p.reparos > 0 ? (
                <Link href={`/repositorio/profesionales/${p.id}?t=verificacion`} className="text-[var(--suave)] hover:underline">
                  {p.reparos} por revisar
                </Link>
              ) : (
                <span className="font-semibold text-[var(--verde)]">Sin reparos</span>
              )}
              <span className="whitespace-nowrap text-[var(--suave)]">
                {p.titulo && (
                  <>
                    <EnlacePdf fuente={p.titulo.fuente} desde={p.titulo.desde} hasta={p.titulo.hasta}>
                      Título
                    </EnlacePdf>
                    {' · '}
                  </>
                )}
                <span className="tabular-nums">{p.certificados} cert.</span>
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const iniciales = (nombre: string) =>
  nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((x) => x[0]!.toUpperCase())
    .join('');
