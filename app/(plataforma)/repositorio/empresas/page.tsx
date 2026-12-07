import Link from 'next/link';
import { db } from '@/lib/db';
import { NOMBRE_ROL, cuentasRepositorio, listarDocumentos, listarEmpresas, type FilaDocumento } from '@/core/repositorio/repo';
import { FormEmpresa } from '@/components/repositorio/formularios';
import { EnlacePdf, Plegable, millones, paginas } from '@/components/repositorio/ui';
import { Copiar } from '@/components/repositorio/Copiar';
import { CabeceraRepositorio, botonCabeceraPrincipal } from '@/components/repositorio/Cabecera';

export const dynamic = 'force-dynamic';

/** Los papeles que siempre se piden de una empresa postora. */
const CLAVE: { etiqueta: string; tipo: string; filtro?: RegExp }[] = [
  { etiqueta: 'RNP', tipo: 'RNP' },
  { etiqueta: 'Vigencia de poder', tipo: 'Vigencia de poder' },
  { etiqueta: 'ISO 9001', tipo: 'Certificado ISO', filtro: /9001|calidad/i },
  { etiqueta: 'ISO 14001', tipo: 'Certificado ISO', filtro: /14001|ambiental/i },
  { etiqueta: 'ISO 37001', tipo: 'Certificado ISO', filtro: /37001|antisoborno/i },
];

/**
 * Las empresas que se presentan con GBO. Al armar una propuesta la pregunta es «¿cuál tiene la
 * experiencia y los papeles al día?»: por eso la facturación va en grande y los cinco papeles que
 * siempre se piden, a la vista, con el hueco del que falta.
 */
export default async function Empresas({ searchParams }: { searchParams: Promise<{ q?: string; anadir?: string }> }) {
  const sp = await searchParams;
  const q = (sp.q ?? '').trim().slice(0, 100);
  const base = db();
  const empresas = listarEmpresas(base, q).sort((a, b) => (b.facturacion ?? 0) - (a.facturacion ?? 0) || b.n_documentos - a.n_documentos || a.nombre.localeCompare(b.nombre));
  const docs = listarDocumentos(base);
  const conDatos = empresas.filter((e) => e.n_documentos > 0 || e.n_experiencias > 0);
  const sinDatos = empresas.filter((e) => e.n_documentos === 0 && e.n_experiencias === 0);

  return (
    <div className="space-y-7">
      <CabeceraRepositorio actual="empresas" cuentas={cuentasRepositorio(base)} buscar={{ q, texto: 'Nombre o RUC' }}>
        <Link href="/repositorio/empresas?anadir=1#anadir" className={botonCabeceraPrincipal}>
          + Añadir empresa
        </Link>
      </CabeceraRepositorio>

      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm text-[var(--suave)]">Con documentos o contratos cargados, de mayor a menor facturación acreditable</p>
        <p className="flex gap-4 text-xs text-[var(--suave)]">
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="h-3 w-3 rounded-[3px] bg-[var(--verde)]" />
            Cargado
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="h-3 w-3 rounded-[3px] border-[1.5px] border-dashed border-[var(--gris)]" />
            Falta
          </span>
        </p>
      </div>

      {conDatos.length === 0 && <p className="panel px-5 py-6 text-sm text-[var(--suave)]">{q ? 'Ninguna empresa coincide.' : 'Aún no hay empresas con documentos o contratos.'}</p>}

      <ul className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(22rem,1fr))]">
        {conDatos.map((e) => {
          const propios = docs.filter((d) => d.empresa_id === e.id);
          const datos = [e.nombre, e.ruc ? `RUC ${e.ruc}` : null, e.domicilio, e.representante ? `Representante: ${e.representante}` : null].filter(Boolean).join('\n');
          return (
            <li key={e.id} className="panel flex flex-col gap-4 p-5">
              <div className="flex items-start gap-3.5">
                <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--marino)] text-[17px] font-bold text-white">
                  {sigla(e.nombre)}
                </span>
                <div className="min-w-0 flex-1">
                  <Link href={`/repositorio/empresas/${e.id}`} className="block font-semibold leading-snug text-[var(--marino)] hover:underline">
                    {e.nombre}
                  </Link>
                  <span className="text-xs text-[var(--suave)]">{[NOMBRE_ROL[e.rol], e.ruc ? `RUC ${e.ruc}` : null, e.pais].filter(Boolean).join(' · ')}</span>
                </div>
              </div>
              <div className="flex items-end gap-5">
                <div>
                  <span className="block text-xs text-[var(--suave)]">Facturación acreditable</span>
                  {e.facturacion ? (
                    <span className="text-[28px] font-bold leading-tight tabular-nums text-[var(--marino)]">{millones(e.facturacion)}</span>
                  ) : (
                    <span className="font-semibold text-[var(--suave)]">Sin contratos</span>
                  )}
                </div>
                {e.n_experiencias > 0 && (
                  <span className="pb-1 text-[13px] text-[var(--suave)]">
                    {e.n_experiencias} {e.n_experiencias === 1 ? 'contrato' : 'contratos'}
                  </span>
                )}
              </div>
              <div>
                <span className="mb-2 block text-xs text-[var(--suave)]">Papeles que siempre se piden</span>
                <div className="grid grid-cols-5 gap-1.5">
                  {CLAVE.map((c) => {
                    const d = ultimo(propios.filter((x) => x.tipo === c.tipo && (!c.filtro || c.filtro.test(x.titulo))));
                    const caja = 'flex h-full items-center justify-center rounded-lg px-1 py-2 text-center text-[11.5px] leading-tight';
                    return d ? (
                      <EnlacePdf key={c.etiqueta} fuente={d.fuente_id} desde={d.pagina_desde} hasta={d.pagina_hasta}>
                        <span className={`${caja} whitespace-normal bg-[var(--verde-suave)] font-semibold text-[var(--verde)] hover:brightness-95`} title={`${d.titulo} · ${paginas(d.pagina_desde, d.pagina_hasta) ?? ''}`}>
                          {c.etiqueta}
                        </span>
                      </EnlacePdf>
                    ) : (
                      <span key={c.etiqueta} className={`${caja} border-[1.5px] border-dashed border-[#C9D2DE] text-[var(--suave)]`} title={`Falta ${c.etiqueta}`}>
                        {c.etiqueta}
                      </span>
                    );
                  })}
                </div>
              </div>
              <div className="mt-auto flex items-center justify-between border-t border-[var(--borde)] pt-3.5 text-[13.5px]">
                <Link href={`/repositorio/empresas/${e.id}`} className="text-[var(--acento)] hover:underline">
                  Ver ficha de la empresa
                </Link>
                <Copiar texto={datos} />
              </div>
            </li>
          );
        })}
      </ul>

      {sinDatos.length > 0 && (
        <section className="panel px-5 py-4">
          <h2 className="mb-2.5 text-sm font-semibold text-[var(--marino)]">
            Sin documentos ni contratos todavía <span className="font-normal text-[var(--suave)]">{sinDatos.length}</span>
          </h2>
          <ul className="flex flex-wrap gap-2">
            {sinDatos.map((e) => (
              <li key={e.id}>
                <Link href={`/repositorio/empresas/${e.id}`} className="block rounded-lg bg-[var(--fondo)] px-3 py-1.5 text-[13px] text-[var(--marino)] hover:bg-[var(--acento-suave)]">
                  {e.nombre}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div id="anadir" className="scroll-mt-24">
        <Plegable titulo="Añadir empresa" abierto={sp.anadir === '1'}>
          <FormEmpresa />
        </Plegable>
      </div>
    </div>
  );
}

const ultimo = (ds: FilaDocumento[]) => ds.sort((a, b) => (b.creado_en ?? '').localeCompare(a.creado_en ?? ''))[0];

/** Dos letras para el distintivo: las iniciales de las dos primeras palabras que no son siglas de sociedad. */
function sigla(nombre: string): string {
  const palabras = nombre
    .replace(/[(),.&]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !/^(S|A|C|SAC|SA|SRL|EIRL|Co|Ltd|de|del|la|y)$/i.test(w));
  if (palabras.length === 1) return palabras[0]!.slice(0, 2).toUpperCase();
  return palabras.slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || nombre.slice(0, 2).toUpperCase();
}
