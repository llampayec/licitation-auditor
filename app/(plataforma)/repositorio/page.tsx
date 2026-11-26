import Link from 'next/link';
import { NOMBRE_SECTOR, SECTORES, leerSectores } from '@/core/cartera/clasificacion';
import { db } from '@/lib/db';
import { NOMBRE_ROL, listarDocumentos, listarEmpresas, listarFuentes, listarProfesionales, type FilaDocumento } from '@/core/repositorio/repo';
import { FormDocumento, FormEmpresa, FormProfesional } from '@/components/repositorio/formularios';
import { EnlacePdf, Plegable, millones, paginas } from '@/components/repositorio/ui';
import { Copiar } from '@/components/repositorio/Copiar';
import { FiltroCargo } from '@/components/repositorio/FiltroCargo';
import { reparosPorProfesional } from '@/core/repositorio/verificacion';
import { coberturaDeContraste } from '@/core/repositorio/oficial';
import { TablaPersonal, ordenar, type FilaPersonal, type Orden } from '@/components/repositorio/TablaPersonal';

export const dynamic = 'force-dynamic';

/**
 * El repositorio se usa al armar una propuesta, con tres preguntas: ¿qué empresa tiene la experiencia y sus papeles
 * al día?, ¿quién puede ocupar cada cargo del personal clave?, ¿dónde está ese documento en una oferta anterior?
 * La página responde a las tres en ese orden.
 */

// El orden importa: gana el primer patrón que calza, así que lo específico va antes que lo general.
// «Supervisor especialista en suelos» es un especialista en suelos, no un jefe de supervisión, y
// «Especialista en calidad (puentes)» es de calidad, no de estructuras.
const CARGOS: { nombre: string; patron: RegExp }[] = [
  { nombre: 'Calidad', patron: /calidad/i },
  { nombre: 'Arquitectura', patron: /arquitect/i },
  { nombre: 'Instalaciones sanitarias', patron: /sanitari/i },
  { nombre: 'Instalaciones eléctricas', patron: /el[eé]ctric/i },
  { nombre: 'Instalaciones mecánicas', patron: /mec[aá]nic/i },
  { nombre: 'Comunicaciones', patron: /comunicaci/i },
  { nombre: 'Equipamiento y mobiliario', patron: /equipamiento/i },
  { nombre: 'Estructuras y puentes', patron: /estructura|puente/i },
  { nombre: 'Suelos y pavimentos', patron: /suelo|pavimento/i },
  { nombre: 'Hidráulica e hidrología', patron: /hidr[aá]ul|hidrolog/i },
  { nombre: 'Topografía', patron: /topograf/i },
  { nombre: 'Planeamiento, metrados y costos', patron: /planeamiento|metrado|costo|presupuesto/i },
  { nombre: 'Seguridad y salud en el trabajo', patron: /seguridad/i },
  { nombre: 'Ambiental', patron: /ambient/i },
  { nombre: 'Social', patron: /social/i },
  { nombre: 'Arqueología', patron: /arqueolog/i },
  { nombre: 'Supervisor o jefe de supervisión', patron: /supervisor|jefe/i },
];
const cargoDe = (esp: string | null) => CARGOS.find((c) => c.patron.test(esp ?? ''))?.nombre ?? 'Otros cargos';

/** Los papeles que siempre se piden de una empresa postora. */
const CLAVE: { etiqueta: string; tipo: string; filtro?: RegExp }[] = [
  { etiqueta: 'RNP', tipo: 'RNP' },
  { etiqueta: 'Vigencia de poder', tipo: 'Vigencia de poder' },
  { etiqueta: 'ISO 9001', tipo: 'Certificado ISO', filtro: /9001|calidad/i },
  { etiqueta: 'ISO 14001', tipo: 'Certificado ISO', filtro: /14001|ambiental/i },
  { etiqueta: 'ISO 37001', tipo: 'Certificado ISO', filtro: /37001|antisoborno/i },
];

export default async function Repositorio({ searchParams }: { searchParams: Promise<{ q?: string; s?: string; o?: string; c?: string }> }) {
  const sp = await searchParams;
  const q = (sp.q ?? '').trim().slice(0, 100);
  const sector = sp.s && sp.s in NOMBRE_SECTOR ? sp.s : '';
  const o = sp.o ?? '';
  const cargo = sp.c ?? '';

  /** Una dirección que cambia un filtro y conserva los demás. */
  const conFiltros = (cambios: Record<string, string>) => {
    const p = new URLSearchParams({ ...(q ? { q } : {}), ...(sector ? { s: sector } : {}), ...(o ? { o } : {}), ...(cargo ? { c: cargo } : {}), ...cambios });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    const t = p.toString();
    return t ? `/repositorio?${t}` : '/repositorio';
  };
  const base = db();
  const empresas = listarEmpresas(base, q).sort((a, b) => (b.facturacion ?? 0) - (a.facturacion ?? 0) || b.n_documentos - a.n_documentos || a.nombre.localeCompare(b.nombre));
  const profesionales = listarProfesionales(base, q);
  const fuentes = listarFuentes(base);
  const todosProf = q ? listarProfesionales(base) : profesionales;
  const docs = listarDocumentos(base);
  const docsDeEmpresa = (id: string) => docs.filter((d) => d.empresa_id === id);
  const docsDeProfesional = (id: string) => docs.filter((d) => d.profesional_id === id).sort((a, b) => (a.pagina_desde ?? 0) - (b.pagina_desde ?? 0));
  const docsQ = q ? listarDocumentos(base, { q }) : [];
  const conDatos = empresas.filter((e) => e.n_documentos > 0 || e.n_experiencias > 0);
  const sinDatos = empresas.filter((e) => e.n_documentos === 0 && e.n_experiencias === 0);

  // Filtrar por sector antes de repartir por cargo: la pregunta al armar un plantel es «quiénes han
  // hecho carreteras», y recién después «cuál de ellos es el hidrólogo».
  const delSector = sector ? profesionales.filter((p) => leerSectores(p.sectores).includes(sector)) : profesionales;
  const sinSector = profesionales.filter((p) => leerSectores(p.sectores).length === 0).length;
  const reparos = reparosPorProfesional(base);
  const contraste = coberturaDeContraste(base, sector || undefined);
  const conBloqueo = profesionales.filter((p) => (reparos.get(p.id)?.bloquean ?? 0) > 0).length;

  const orden: Orden = (['reparos', 'anios', 'nombre', 'cargo'] as const).includes(o as Orden) ? (o as Orden) : 'reparos';
  const enPreparacion = (base.prepare('SELECT COUNT(*) AS n FROM planteles').get() as { n: number }).n;
  // Después de la tipología, el cargo: «de los que han hecho carreteras, ¿quién es el hidrólogo?».
  const delCargo = cargo ? delSector.filter((p) => cargoDe(p.especialidad) === cargo) : delSector;
  const filasPersonal: FilaPersonal[] = delCargo.map((p) => {
    const ds = docsDeProfesional(p.id);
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

  const porCargo = new Map<string, typeof profesionales>();
  for (const p of delSector) {
    const c = cargoDe(p.especialidad);
    porCargo.set(c, [...(porCargo.get(c) ?? []), p]);
  }
  const ordenCargos = [...CARGOS.map((c) => c.nombre), 'Otros cargos'].filter((c) => porCargo.has(c));

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--marino)]">Repositorio</h1>
          <p className="text-sm text-[var(--suave)]">Lo que se reutiliza de una propuesta a otra: el personal clave y sus certificados, las propuestas, las ofertas ya presentadas y las empresas.</p>
        </div>
        <form action="/repositorio" className="flex gap-2">
          <input
            name="q"
            defaultValue={q}
            placeholder="Profesional, cargo, empresa o documento…"
            aria-label="Buscar en el repositorio"
            className="w-80 rounded-lg border border-[var(--borde)] bg-white px-3 py-2 text-sm focus:border-[var(--acento)] focus:outline-none"
          />
          {q && (
            <Link href="/repositorio" className="self-center text-xs text-[var(--suave)] hover:text-[var(--acento)]">
              Limpiar
            </Link>
          )}
        </form>
      </header>

      <nav aria-label="Secciones" className="flex flex-wrap gap-x-6 gap-y-1 border-b border-[var(--borde)] pb-2 text-sm">
        <a href="#personal" className="font-medium text-[var(--marino)] hover:text-[var(--acento)]">Personal clave <span className="font-normal text-[var(--suave)]">{profesionales.length}</span></a>
        <Link href="/repositorio/contraste/certificados" className="font-medium text-[var(--marino)] hover:text-[var(--acento)]">Propuestas <span className="font-normal text-[var(--suave)]">{enPreparacion} en preparación</span></Link>
        <a href="#ofertas" className="font-medium text-[var(--marino)] hover:text-[var(--acento)]">Ofertas presentadas <span className="font-normal text-[var(--suave)]">{fuentes.length}</span></a>
        <a href="#empresas" className="font-medium text-[var(--marino)] hover:text-[var(--acento)]">Empresas <span className="font-normal text-[var(--suave)]">{empresas.length}</span></a>
        {q && <a href="#documentos" className="font-medium text-[var(--marino)] hover:text-[var(--acento)]">Documentos que coinciden <span className="font-normal text-[var(--suave)]">{docsQ.length}</span></a>}
      </nav>

      {/* ------------------------------------------------------------------ personal clave */}
      <section id="personal" className="scroll-mt-20 space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-semibold text-[var(--marino)]">Personal clave</h2>
          <p className="text-xs text-[var(--suave)]">
            los certificados nuevos se suben desde el perfil de cada persona ·{' '}
            <Link href="/plantel" className="text-[var(--acento)] hover:underline">
              armar el plantel de un concurso
            </Link>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-xs text-[var(--suave)]">Tipo de obra</span>
            <div role="group" aria-label="Tipo de obra" className="inline-flex overflow-hidden rounded-lg border border-[var(--borde)] bg-white">
              {[['', 'Todos'] as const, ...SECTORES]
                .map(([id, texto]) => ({ id, texto, n: id ? profesionales.filter((p) => leerSectores(p.sectores).includes(id)).length : profesionales.length }))
                .filter((t) => t.n > 0 || t.id === sector)
                .map((t, i) => {
                  const activo = t.id === sector;
                  return (
                    <Link
                      key={t.id || 'todos'}
                      href={conFiltros({ s: t.id, c: '' })}
                      aria-current={activo ? 'true' : undefined}
                      className={`px-3 py-1.5 ${i > 0 ? 'border-l border-[var(--borde)]' : ''} ${activo ? 'bg-[var(--marino)] font-medium text-white' : 'text-[var(--marino)] hover:bg-[var(--fondo)]'}`}
                    >
                      {t.texto} <span className="text-xs opacity-60 tabular-nums">{t.n}</span>
                    </Link>
                  );
                })}
            </div>
          </div>
          <FiltroCargo
            actual={cargo}
            opciones={[
              { id: '', texto: 'Todos los cargos', n: delSector.length, href: conFiltros({ c: '' }) },
              ...ordenCargos.map((c) => ({ id: c, texto: c, n: porCargo.get(c)?.length ?? 0, href: conFiltros({ c }) })),
            ]}
          />
          {(sector || cargo) && (
            <Link href={conFiltros({ s: '', c: '' })} className="text-xs text-[var(--suave)] hover:text-[var(--acento)]">
              Quitar filtros
            </Link>
          )}
        </div>
        {(conBloqueo > 0 || contraste.total > contraste.contrastadas || sinSector > 0) && (
          <p className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
            {conBloqueo > 0 && (
              <span className="text-[var(--rojo)]">
                {conBloqueo} con reparos que pueden costar la propuesta ·{' '}
                <Link href={conFiltros({ o: 'reparos' })} className="underline hover:no-underline">ver primero</Link>
              </span>
            )}
            {contraste.total > contraste.contrastadas && (
              <span className="text-[var(--suave)]">
                {contraste.total - contraste.contrastadas} obras sin contrastar con el registro oficial ·{' '}
                <Link href="/repositorio/contraste/certificados" className="text-[var(--acento)] underline hover:no-underline">ver por propuesta</Link>
              </span>
            )}
            {sinSector > 0 && <span className="text-[var(--ambar)]">{sinSector} sin tipo de obra asignado</span>}
          </p>
        )}
        <TablaPersonal filas={ordenar(filasPersonal, orden)} orden={orden} enlace={conFiltros} />
        <Plegable titulo="Añadir profesional">
          <FormProfesional />
        </Plegable>
      </section>

      {/* ------------------------------------------------------------------ ofertas */}
      <section id="ofertas" className="scroll-mt-20 space-y-3">
        <h2 className="text-lg font-semibold text-[var(--marino)]">Ofertas presentadas</h2>
        {fuentes.length === 0 && <p className="panel px-5 py-6 text-sm text-[var(--suave)]">Aún no hay ofertas cargadas.</p>}
        {fuentes.length > 0 && (
          <ul className="panel divide-y divide-[var(--borde)]">
            {fuentes.map((f) => {
              const propios = docs.filter((d) => d.fuente_id === f.id && d.pagina_desde);
              const buscar = (prueba: (d: FilaDocumento) => boolean) => propios.filter(prueba).sort((a, b) => a.pagina_desde! - b.pagina_desde!);
              const atajos = [
                { texto: 'Anexo 1', docs: buscar((d) => /^Anexo 1 /.test(d.titulo)) },
                { texto: 'Promesa de consorcio', docs: buscar((d) => d.tipo === 'Promesa de consorcio') },
                { texto: 'Experiencia del postor', docs: buscar((d) => d.tipo === 'Contrato') },
              ].filter((x) => x.docs.length);
              const consorcio = f.descripcion?.split(' (')[0];
              const fecha = f.descripcion?.match(/Presentada el ([\d/]+)/)?.[1];
              return (
                <li key={f.id} className="flex flex-wrap items-baseline gap-x-6 gap-y-1 px-5 py-3 text-sm">
                  <span className="min-w-0 flex-1 basis-72">
                    <span className="block font-medium text-[var(--marino)]">{f.nombre}</span>
                    <span className="text-xs text-[var(--suave)]">{[consorcio, fecha ? `presentada el ${fecha}` : null].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                    {atajos.map((x) => (
                      <EnlacePdf key={x.texto} fuente={f.id} desde={x.docs[0]!.pagina_desde} hasta={x.docs.at(-1)!.pagina_hasta}>
                        {x.texto}
                      </EnlacePdf>
                    ))}
                    <EnlacePdf fuente={f.id} desde={null}>
                      <span className="font-semibold">Abrir PDF</span>
                    </EnlacePdf>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <Plegable titulo="Añadir documento u oferta">
          <FormDocumento empresas={listarEmpresas(base)} profesionales={listarProfesionales(base)} fuentes={fuentes} />
        </Plegable>
      </section>

      {/* ------------------------------------------------------------------ empresas */}
      <section id="empresas" className="scroll-mt-20 space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-semibold text-[var(--marino)]">Empresas</h2>
          <p className="text-xs text-[var(--suave)]">Ordenadas por facturación acreditable</p>
        </div>
        <div className="panel overflow-x-auto">
          <table className="w-full min-w-[56rem] text-sm">
            <thead className="whitespace-nowrap text-left text-xs text-[var(--suave)]">
              <tr className="border-b border-[var(--borde)]">
                <th className="px-5 py-2.5 font-medium">Empresa</th>
                <th className="px-3 py-2.5 text-right font-medium">Facturación</th>
                <th className="px-3 py-2.5 font-medium">Documentos</th>
                <th className="px-5 py-2.5 font-medium" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--borde)]">
              {conDatos.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-5 py-6 text-[var(--suave)]">{q ? 'Ninguna empresa coincide.' : 'Aún no hay empresas.'}</td>
                </tr>
              )}
              {conDatos.map((e) => {
                const propios = docsDeEmpresa(e.id);
                const datos = [e.nombre, e.ruc ? `RUC ${e.ruc}` : null, e.domicilio, e.representante ? `Representante: ${e.representante}` : null].filter(Boolean).join('\n');
                return (
                  <tr key={e.id} className="align-top">
                    <td className="px-5 py-3">
                      <Link href={`/repositorio/empresas/${e.id}`} className="font-semibold text-[var(--marino)] hover:underline">
                        {e.nombre}
                      </Link>
                      <span className="block text-xs text-[var(--suave)]">
                        {[NOMBRE_ROL[e.rol], e.ruc ? `RUC ${e.ruc}` : null, e.pais].filter(Boolean).join(' · ')}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right">
                      <span className={`block font-semibold tabular-nums ${e.facturacion ? 'text-[var(--marino)]' : 'text-[var(--suave)]'}`}>{e.facturacion ? millones(e.facturacion) : 'Sin contratos'}</span>
                      {e.n_experiencias > 0 && <span className="text-xs text-[var(--suave)]">{e.n_experiencias} {e.n_experiencias === 1 ? 'contrato' : 'contratos'}</span>}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {CLAVE.map((c) => {
                          const d = ultimo(propios.filter((x) => x.tipo === c.tipo && (!c.filtro || c.filtro.test(x.titulo))));
                          return d ? (
                            <EnlacePdf key={c.etiqueta} fuente={d.fuente_id} desde={d.pagina_desde} hasta={d.pagina_hasta}>
                              <span className="inline-block rounded-full bg-[var(--verde-suave)] px-2.5 py-0.5 text-xs font-medium text-[var(--verde)] hover:brightness-95" title={`${d.titulo} · ${paginas(d.pagina_desde, d.pagina_hasta) ?? ''}`}>
                                ✓ {c.etiqueta}
                              </span>
                            </EnlacePdf>
                          ) : (
                            <span key={c.etiqueta} className="rounded-full border border-dashed border-[var(--borde)] px-2.5 py-0.5 text-xs text-[var(--gris)]">
                              {c.etiqueta}
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right">
                      <Copiar texto={datos} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {sinDatos.length > 0 && (
          <p className="text-sm text-[var(--suave)]">
            Sin documentos ni contratos cargados todavía:{' '}
            {sinDatos.map((e, i) => (
              <span key={e.id}>
                {i > 0 && ' · '}
                <Link href={`/repositorio/empresas/${e.id}`} className="text-[var(--marino)] hover:underline">
                  {e.nombre}
                </Link>
              </span>
            ))}
          </p>
        )}
        <Plegable titulo="Añadir empresa">
          <FormEmpresa />
        </Plegable>
      </section>


      {q && (
        <section id="documentos" className="scroll-mt-20 space-y-3">
          <h2 className="text-lg font-semibold text-[var(--marino)]">Documentos que coinciden con «{q}»</h2>
          <ul className="panel divide-y divide-[var(--borde)]">
            {docsQ.length === 0 && <li className="px-5 py-4 text-sm text-[var(--suave)]">Ninguno.</li>}
            {docsQ.map((d) => (
              <li key={d.id} className="flex flex-wrap items-baseline gap-x-4 px-5 py-2.5 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="text-[var(--marino)]">{d.titulo}</span>
                  <span className="text-xs text-[var(--suave)]"> · {d.tipo}{d.empresa ? ` · ${d.empresa}` : d.profesional ? ` · ${d.profesional}` : ''}</span>
                </span>
                <span className="text-xs"><EnlacePdf fuente={d.fuente_id} desde={d.pagina_desde} hasta={d.pagina_hasta} /></span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

const ultimo = (ds: FilaDocumento[]) => ds.sort((a, b) => (b.creado_en ?? '').localeCompare(a.creado_en ?? ''))[0];
