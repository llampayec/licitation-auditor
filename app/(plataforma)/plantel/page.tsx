import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import { filas, plantillas } from '@/core/plantel/repo';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';
import { dia } from '@/core/formato/fecha';
import { BotonEnvio } from '@/components/BotonEnvio';
import { Chip } from '@/components/ui/Boton';
import { FormAccion } from '@/components/FormAccion';
import { Plegable } from '@/components/repositorio/ui';
import { nuevoPlantel } from './acciones';

export const dynamic = 'force-dynamic';

const campo = 'rounded-lg border border-[var(--borde)] bg-white px-3 py-1.5 text-sm';

export default async function Planteles({ searchParams }: { searchParams: Promise<{ proceso?: string }> }) {
  const s = await requerirSesion();
  if (!s) notFound();
  const { proceso } = await searchParams;
  const base = db();

  const lista = base
    .prepare(
      `SELECT p.id, p.nombre, p.creado_en, p.proceso_id, pr.nomenclatura, pr.objeto
       FROM planteles p LEFT JOIN procesos pr ON pr.id = p.proceso_id
       ORDER BY p.creado_en DESC`,
    )
    .all() as { id: string; nombre: string; creado_en: string; proceso_id: string | null; nomenclatura: string | null; objeto: string | null }[];

  const abiertos = base
    .prepare(
      // Los que presentan antes primero: la fecha vive en la tabla de hitos, no en el proceso.
      `SELECT p.id, p.nomenclatura, p.objeto,
              (SELECT h.fecha FROM hitos h WHERE h.proceso_id = p.id AND h.tipo = 'PRESENTACION' ORDER BY h.fecha DESC LIMIT 1) AS presenta
       FROM procesos p
       WHERE p.id NOT IN (SELECT proceso_id FROM planteles WHERE proceso_id IS NOT NULL)
         AND p.cerrado_en IS NULL
       ORDER BY presenta IS NULL, presenta LIMIT 80`,
    )
    .all() as { id: string; nomenclatura: string | null; objeto: string | null; presenta: string | null }[];

  const pls = plantillas(base);
  const preseleccion = proceso && abiertos.some((x) => x.id === proceso) ? proceso : '';
  const procesoElegido = abiertos.find((x) => x.id === preseleccion);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-[var(--marino)]">Planteles</h1>
        <p className="mt-1 text-sm text-[var(--suave)]">
          El equipo que pide cada concurso, con quién lo cubre y de quién falta. Se arma antes de decidir si se postula.
        </p>
      </div>

      <Plegable titulo="Armar un plantel nuevo" abierto={lista.length === 0 || !!preseleccion}>
        <FormAccion accion={nuevoPlantel} className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <select name="proceso" defaultValue={preseleccion} aria-label="Convocatoria" className={`${campo} min-w-72 flex-1`}>
              <option value="">Sin convocatoria, solo para tener la lista</option>
              {abiertos.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nomenclatura ?? x.id} · {(tituloConvocatoria(x.objeto) ?? x.objeto ?? '').slice(0, 70)}
                </option>
              ))}
            </select>
            <select name="plantilla" defaultValue="" aria-label="Plantilla" className={`${campo} w-64`}>
              <option value="">Empezar en blanco</option>
              {pls.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nombre} · {t.cargos} {t.cargos === 1 ? 'cargo' : 'cargos'}
                </option>
              ))}
            </select>
          </div>
          <input
            name="nombre"
            required
            defaultValue={procesoElegido ? ((tituloConvocatoria(procesoElegido.objeto) ?? procesoElegido.nomenclatura ?? '') as string).slice(0, 90) : ''}
            placeholder="Nombre del plantel"
            className={`${campo} w-full`}
          />
          <BotonEnvio enCurso="Creando…" className="rounded-lg bg-[var(--marino)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--marino-2)]">
            Armar el plantel
          </BotonEnvio>
          {pls.length === 0 && (
            <p className="text-xs text-[var(--suave)]">
              Todavía no hay plantillas. Se crean guardando un plantel ya armado, para que el siguiente concurso del mismo tipo arranque con los cargos
              puestos.
            </p>
          )}
        </FormAccion>
      </Plegable>

      {lista.length === 0 ? (
        <p className="panel px-5 py-8 text-center text-sm text-[var(--suave)]">Aún no hay planteles.</p>
      ) : (
        <ul className="space-y-3">
          {lista.map((p) => {
            const fs = filas(base, p.id);
            const faltan = fs.filter((f) => !f.persona).length;
            return (
              <li key={p.id} className="panel flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4">
                <div className="min-w-0 flex-1 basis-80">
                  <Link href={`/plantel/${p.id}`} className="font-semibold text-[var(--marino)] hover:underline">
                    {p.nombre}
                  </Link>
                  <p className="mt-0.5 truncate text-xs text-[var(--suave)]">
                    {[p.nomenclatura, `armado el ${dia(p.creado_en.slice(0, 10))}`].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <span className="text-sm text-[var(--suave)]">
                  {fs.length} {fs.length === 1 ? 'puesto' : 'puestos'}
                </span>
                {faltan > 0 ? (
                  <Chip tono="rojo">
                    {faltan} por cubrir
                  </Chip>
                ) : fs.length > 0 ? (
                  <Chip tono="verde">Completo</Chip>
                ) : (
                  <Chip tono="neutro">Vacío</Chip>
                )}
                <Link href={`/api/plantel/${p.id}/excel`} className="text-sm text-[var(--acento)] hover:underline">
                  Excel
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
