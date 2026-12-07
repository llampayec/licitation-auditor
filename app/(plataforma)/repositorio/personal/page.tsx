import Link from 'next/link';
import { NOMBRE_SECTOR, SECTORES, leerSectores } from '@/core/cartera/clasificacion';
import { db } from '@/lib/db';
import { cuentasRepositorio, listarDocumentos, listarProfesionales } from '@/core/repositorio/repo';
import { reparosPorProfesional } from '@/core/repositorio/verificacion';
import { coberturaDeContraste } from '@/core/repositorio/oficial';
import { ORDEN_CARGOS, cargoDe } from '@/core/repositorio/cargos';
import { FormProfesional } from '@/components/repositorio/formularios';
import { Plegable } from '@/components/repositorio/ui';
import { CabeceraRepositorio, botonCabecera, botonCabeceraPrincipal } from '@/components/repositorio/Cabecera';
import { ANIOS_MINIMOS, ORDENES, TablaPersonal, cumpleAnios, listoParaPresentar, ordenar, type FilaPersonal, type Orden } from '@/components/repositorio/TablaPersonal';

export const dynamic = 'force-dynamic';

/** Quien no tiene tipo de obra asignado: un filtro más, porque así se encuentra a quién completar. */
const SIN_SECTOR = 'sin';

/**
 * El personal clave. La pregunta al armar un plantel es «quiénes han hecho carreteras» y recién
 * después «cuál de ellos es el hidrólogo», así que la columna de la izquierda filtra en ese orden.
 */
export default async function Personal({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; s?: string; o?: string; c?: string; r?: string; a?: string; l?: string; anadir?: string }>;
}) {
  const sp = await searchParams;
  const q = (sp.q ?? '').trim().slice(0, 100);
  const sector = sp.s === SIN_SECTOR || (sp.s && sp.s in NOMBRE_SECTOR) ? sp.s : '';
  const cargo = sp.c ?? '';
  const minimo = ANIOS_MINIMOS.find((m) => String(m) === sp.a) ?? 0;
  // Listos y con riesgo se excluyen: elegir uno suelta el otro.
  const listos = sp.l === '1';
  const soloRiesgo = !listos && sp.r === '1';
  // Por defecto, primero el riesgo de descalificación; las flechas de la tabla ordenan por otra columna.
  const orden: Orden = ORDENES.some((x) => x.id === sp.o) ? (sp.o as Orden) : 'reparos';

  /** Una dirección que cambia un filtro y conserva los demás. */
  const filtros = { q, s: sector, c: cargo, a: minimo ? String(minimo) : '', l: listos ? '1' : '', r: soloRiesgo ? '1' : '', o: sp.o && orden !== 'reparos' ? orden : '' };
  const enlace = (cambios: Record<string, string>) => {
    const p = new URLSearchParams({ ...filtros, ...cambios });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    const t = p.toString();
    return t ? `/repositorio/personal?${t}` : '/repositorio/personal';
  };

  const base = db();
  const profesionales = listarProfesionales(base, q);
  const docs = listarDocumentos(base);
  const reparos = reparosPorProfesional(base);
  const contraste = coberturaDeContraste(base, sector && sector !== SIN_SECTOR ? sector : undefined);

  const todas: FilaPersonal[] = profesionales.map((p) => {
    const ds = docs.filter((d) => d.profesional_id === p.id);
    const titulo = ds.find((d) => /t[ií]tulo|formaci|curr[ií]cul/i.test(d.tipo + d.titulo));
    const cuenta = reparos.get(p.id);
    return {
      id: p.id,
      nombres: p.nombres,
      profesion: p.profesion,
      colegiatura: p.colegiatura,
      cargo: cargoDe(p.especialidad),
      sectores: p.sectores,
      anios: p.anios,
      bloquean: cuenta?.bloquean ?? 0,
      reparos: cuenta?.total ?? 0,
      titulo: titulo ? { fuente: titulo.fuente_id, desde: titulo.pagina_desde, hasta: titulo.pagina_hasta } : null,
      certificados: ds.filter((d) => d !== titulo).length,
    };
  });

  // Cada filtro cuenta sobre lo que dejaron los anteriores: tipo de obra, cargo, experiencia y
  // estado. Así cada cifra dice cuántos quedarían al elegirlo. En la columna, cargo va al final
  // porque es la lista larga.
  const enSector = (f: FilaPersonal, s: string) => (s === SIN_SECTOR ? leerSectores(f.sectores).length === 0 : leerSectores(f.sectores).includes(s));
  const delSector = sector ? todas.filter((f) => enSector(f, sector)) : todas;
  const delCargo = cargo ? delSector.filter((f) => f.cargo === cargo) : delSector;
  const conAnios = minimo ? delCargo.filter((f) => cumpleAnios(f.anios, minimo)) : delCargo;
  const filas = listos ? conAnios.filter(listoParaPresentar) : soloRiesgo ? conAnios.filter((f) => f.bloquean > 0) : conAnios;

  const conRiesgo = conAnios.filter((f) => f.bloquean > 0).length;
  const sinSector = todas.filter((f) => leerSectores(f.sectores).length === 0).length;

  const porCargo = new Map<string, number>();
  for (const f of delSector) porCargo.set(f.cargo, (porCargo.get(f.cargo) ?? 0) + 1);

  const tiposDeObra = [
    { id: '', texto: 'Todos', n: todas.length },
    ...SECTORES.map(([id, texto]) => ({ id, texto, n: todas.filter((f) => enSector(f, id)).length })),
    { id: SIN_SECTOR, texto: 'Sin asignar', n: sinSector },
  ].filter((t) => t.n > 0 || t.id === sector || t.id === '');
  const cargos = [{ id: '', texto: 'Todos los cargos', n: delSector.length }, ...ORDEN_CARGOS.filter((c) => porCargo.has(c) || c === cargo).map((c) => ({ id: c, texto: c, n: porCargo.get(c) ?? 0 }))];

  const experiencia = [
    { id: '', texto: 'Cualquiera', n: delCargo.length },
    ...ANIOS_MINIMOS.map((m) => ({ id: String(m), texto: `${m} años o más`, n: delCargo.filter((f) => cumpleAnios(f.anios, m)).length })),
  ];
  const estados = [
    { id: '', texto: 'Todos', n: conAnios.length },
    { id: '1', texto: 'Listos para presentar', n: conAnios.filter(listoParaPresentar).length },
  ];

  const resumen = [
    filas.length === 1 ? '1 profesional' : `${filas.length} profesionales`,
    sector ? (sector === SIN_SECTOR ? 'sin tipo de obra' : `en ${NOMBRE_SECTOR[sector]?.toLowerCase()}`) : null,
    cargo ? `de ${cargo.toLowerCase()}` : null,
    minimo ? `con ${minimo} años o más` : null,
    listos ? 'listos para presentar' : null,
    soloRiesgo ? 'con riesgo de descalificación' : null,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="space-y-7">
      <CabeceraRepositorio actual="personal" cuentas={cuentasRepositorio(base)} buscar={{ q, texto: 'Nombre, profesión o colegiatura', conservar: { s: sector, c: cargo, a: filtros.a, l: filtros.l, o: filtros.o } }}>
        <Link href="/plantel" className={botonCabecera}>
          Armar plantel
        </Link>
        <Link href={`${enlace({ anadir: '1' })}#anadir`} className={botonCabeceraPrincipal}>
          + Añadir profesional
        </Link>
      </CabeceraRepositorio>

      <div className="flex flex-wrap items-start gap-7">
        <aside className="flex w-full min-w-0 flex-col gap-4 sm:w-56 sm:shrink-0 sm:gap-6">
          <ListaFiltro titulo="Tipo de obra" opciones={tiposDeObra.map((t) => ({ ...t, activo: t.id === sector, href: enlace({ s: t.id, c: '' }) }))} />
          <ListaFiltro titulo="Experiencia" opciones={experiencia.map((x) => ({ ...x, activo: x.id === filtros.a, href: enlace({ a: x.id }) }))} />
          <ListaFiltro
            titulo="Estado"
            ayuda="Listos: sin riesgo de descalificación y con el título cargado"
            opciones={estados.map((x) => ({ ...x, activo: x.id === filtros.l, href: enlace({ l: x.id, r: '' }) }))}
          />
          <ListaFiltro titulo="Cargo" opciones={cargos.map((c) => ({ ...c, activo: c.id === cargo, href: enlace({ c: c.id }) }))} />
        </aside>

        <div className="min-w-0 flex-[999_1_35rem] space-y-5">
          {(conRiesgo > 0 || contraste.total > contraste.contrastadas || sinSector > 0) && (
            <div className="flex flex-wrap gap-3">
              {conRiesgo > 0 && (
                <Cifra
                  href={enlace({ r: soloRiesgo ? '' : '1', l: '' })}
                  valor={conRiesgo}
                  texto={soloRiesgo ? 'con riesgo de descalificación · ver todos' : 'con riesgo de descalificación'}
                  tono="rojo"
                  activo={soloRiesgo}
                />
              )}
              {contraste.total > contraste.contrastadas && (
                <Cifra href="/repositorio/contraste/certificados" valor={contraste.total - contraste.contrastadas} texto="obras sin contrastar con el registro oficial" />
              )}
              {sinSector > 0 && (
                <Cifra href={enlace({ s: sector === SIN_SECTOR ? '' : SIN_SECTOR, c: '' })} valor={sinSector} texto="sin tipo de obra asignado" tono="ambar" activo={sector === SIN_SECTOR} />
              )}
            </div>
          )}

          <div>
            <p className="text-sm text-[var(--suave)]">
              {resumen}
              {(sector || cargo || minimo > 0 || listos || soloRiesgo) && (
                <>
                  {' · '}
                  <Link href={enlace({ s: '', c: '', a: '', l: '', r: '' })} className="text-[var(--acento)] hover:underline">
                    quitar filtros
                  </Link>
                </>
              )}
            </p>
          </div>

          <TablaPersonal filas={ordenar(filas, orden)} orden={orden} enlace={enlace} />

          <div id="anadir" className="scroll-mt-24">
            <Plegable titulo="Añadir profesional" abierto={sp.anadir === '1'}>
              <FormProfesional />
            </Plegable>
          </div>
          <p className="text-xs text-[var(--suave)]">Los certificados nuevos se suben desde el perfil de cada persona.</p>
        </div>
      </div>
    </div>
  );
}

function ListaFiltro({ titulo, ayuda, opciones }: { titulo: string; ayuda?: string; opciones: { id: string; texto: string; n: number; activo: boolean; href: string }[] }) {
  return (
    <nav aria-label={titulo}>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--suave)]">{titulo}</p>
      <ul className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-col sm:gap-0.5 sm:overflow-visible sm:px-0 sm:pb-0">
        {opciones.map((o) => (
          <li key={o.id || 'todos'}>
            <Link
              href={o.href}
              aria-current={o.activo ? 'true' : undefined}
              className={`flex justify-between gap-3 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[13.5px] sm:whitespace-normal ${o.activo ? 'bg-[var(--marino)] font-semibold text-white' : 'bg-white text-[var(--texto)] sm:bg-transparent sm:hover:bg-white'}`}
            >
              <span>{o.texto}</span>
              <span className="tabular-nums opacity-70">{o.n}</span>
            </Link>
          </li>
        ))}
      </ul>
      {ayuda && <p className="mt-1.5 hidden px-2.5 text-[11.5px] leading-snug text-[var(--suave)] sm:block">{ayuda}</p>}
    </nav>
  );
}

const TONOS = {
  rojo: 'bg-[var(--rojo-suave)] text-[var(--rojo)]',
  ambar: 'bg-[var(--ambar-suave)] text-[var(--ambar)]',
  normal: 'bg-white text-[var(--marino)] ring-1 ring-[var(--borde)]',
};

function Cifra({ href, valor, texto, tono = 'normal', activo }: { href: string; valor: number; texto: string; tono?: keyof typeof TONOS; activo?: boolean }) {
  return (
    <Link href={href} className={`min-w-52 flex-1 rounded-xl px-4 py-3 hover:brightness-[0.98] ${TONOS[tono]} ${activo ? 'outline-2 outline-current' : ''}`}>
      <span className="block text-[26px] font-bold leading-tight tabular-nums">{valor}</span>
      <span className={`text-[13px] ${tono === 'normal' ? 'text-[var(--suave)]' : ''}`}>{texto}</span>
    </Link>
  );
}
