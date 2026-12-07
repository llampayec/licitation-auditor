import Link from 'next/link';
import { db } from '@/lib/db';
import { cuentasRepositorio, listarDocumentos, listarEmpresas, listarFuentes, listarProfesionales, type FilaDocumento } from '@/core/repositorio/repo';
import { leerOferta, ordenarOfertas } from '@/core/repositorio/ofertas';
import { FormDocumento } from '@/components/repositorio/formularios';
import { EnlacePdf, Plegable, paginas } from '@/components/repositorio/ui';
import { CabeceraRepositorio, botonCabeceraPrincipal } from '@/components/repositorio/Cabecera';
import { IconoSeccion } from '@/components/repositorio/Secciones';

export const dynamic = 'force-dynamic';

/**
 * Las ofertas ya entregadas. Se vuelve a ellas para copiar un anexo o la experiencia del postor,
 * así que cada una trae atajos que abren el PDF en la página de ese documento.
 */
export default async function PropuestasPresentadas({ searchParams }: { searchParams: Promise<{ q?: string; anadir?: string }> }) {
  const sp = await searchParams;
  const q = (sp.q ?? '').trim().slice(0, 100);
  const base = db();
  const fuentes = listarFuentes(base);
  const docs = listarDocumentos(base);
  const coincide = (texto: string | null) => !q || (texto ?? '').toLocaleLowerCase('es').includes(q.toLocaleLowerCase('es'));
  const ofertas = ordenarOfertas(
    fuentes.filter((f) => coincide(f.nombre) || coincide(f.descripcion) || docs.some((d) => d.fuente_id === f.id && coincide(d.titulo))).map(leerOferta),
  );

  return (
    <div className="space-y-7">
      <CabeceraRepositorio actual="propuestas" cuentas={cuentasRepositorio(base)} buscar={{ q, texto: 'Entidad, consorcio o documento' }}>
        <Link href="/repositorio/propuestas?anadir=1#anadir" className={botonCabeceraPrincipal}>
          + Añadir propuesta
        </Link>
      </CabeceraRepositorio>

      <p className="text-sm text-[var(--suave)]">Las ofertas ya entregadas, de la más reciente a la más antigua. Cada atajo abre el PDF en la página del documento.</p>

      {ofertas.length === 0 && <p className="panel px-5 py-6 text-sm text-[var(--suave)]">{q ? 'Ninguna propuesta coincide.' : 'Aún no hay propuestas cargadas.'}</p>}

      <ul className="space-y-4">
        {ofertas.map((o) => {
          const propios = docs.filter((d) => d.fuente_id === o.id && d.pagina_desde);
          const buscar = (prueba: (d: FilaDocumento) => boolean) => propios.filter(prueba).sort((a, b) => a.pagina_desde! - b.pagina_desde!);
          const atajos = [
            { texto: 'Anexo 1', docs: buscar((d) => /^Anexo 1 /.test(d.titulo)) },
            { texto: 'Promesa de consorcio', docs: buscar((d) => d.tipo === 'Promesa de consorcio') },
            { texto: 'Experiencia del postor', docs: buscar((d) => d.tipo === 'Contrato') },
          ].filter((x) => x.docs.length);
          return (
            <li key={o.id} className="panel flex flex-wrap overflow-hidden p-0!">
              <div className="flex w-full flex-col justify-between gap-4 bg-[var(--marino)] p-5 text-white sm:w-44">
                <IconoSeccion clave="propuestas" tamano={28} />
                <div>
                  <span className="block text-[22px] font-bold leading-tight">{o.codigo ?? 'Sin código'}</span>
                  <span className="mt-1 block text-xs text-white/75">{o.fecha ? `Presentada el ${o.fecha}` : 'Fecha por confirmar'}</span>
                </div>
              </div>
              <div className="flex min-w-0 flex-[1_1_26rem] flex-col gap-3 px-6 py-5">
                <div className="flex flex-wrap justify-between gap-4">
                  <div className="min-w-0 flex-[1_1_22rem]">
                    <h2 className="text-[17px] font-semibold text-[var(--marino)]">{o.entidad}</h2>
                    {o.objeto && <p className="mt-1 text-[13.5px] leading-relaxed text-[var(--suave)]">{o.objeto}</p>}
                  </div>
                  <EnlacePdf fuente={o.id} desde={null}>
                    <span className="flex h-9 items-center rounded-lg bg-[var(--acento-suave)] px-3.5 text-sm font-semibold text-[var(--marino)]">Abrir PDF</span>
                  </EnlacePdf>
                </div>
                <div className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-[var(--suave)]">
                  {o.postor && (
                    <span>
                      Postor: <span className="text-[var(--texto)]">{o.postor}</span>
                    </span>
                  )}
                  {o.paginas && <span>{o.paginas} páginas</span>}
                </div>
                <div className="flex flex-wrap gap-2 border-t border-[var(--borde)] pt-3">
                  {atajos.length === 0 && <span className="text-[13px] text-[var(--ambar)]">Sin documentos marcados: sólo se abre completo</span>}
                  {atajos.map((x) => (
                    <EnlacePdf key={x.texto} fuente={o.id} desde={x.docs[0]!.pagina_desde} hasta={x.docs.at(-1)!.pagina_hasta}>
                      <span className="inline-block rounded-lg px-3 py-1.5 text-[13px] ring-1 ring-[var(--borde)] hover:bg-[var(--fondo)]">
                        {x.texto} <span className="text-[var(--suave)]">{paginas(x.docs[0]!.pagina_desde, x.docs.at(-1)!.pagina_hasta)}</span>
                      </span>
                    </EnlacePdf>
                  ))}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <div id="anadir" className="scroll-mt-24">
        <Plegable titulo="Añadir documento o propuesta" abierto={sp.anadir === '1'}>
          <FormDocumento empresas={listarEmpresas(base)} profesionales={listarProfesionales(base)} fuentes={fuentes} />
        </Plegable>
      </div>
    </div>
  );
}
