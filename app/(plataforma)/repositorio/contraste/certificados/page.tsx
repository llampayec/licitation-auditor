import Link from 'next/link';
import { db } from '@/lib/db';
import { contrasteDeCertificados, type Contraste, type Plazo, type Resultado } from '@/core/repositorio/contrasteCertificados';
import { PORTALES } from '@/core/repositorio/portales';
import { Volver } from '@/components/repositorio/ui';
import { DecisionContraste } from '@/components/repositorio/DecisionContraste';

export const dynamic = 'force-dynamic';

/** '2016-05-02' → '02/05/2016'. Fechas de obra de hace años: el año no puede faltar. */
const fecha = (f: string | null | undefined) => (f ? f.split('-').reverse().join('/') : '—');

const GRUPOS: { resultado: Resultado; titulo: string; explica: string; tono: string; marca: string }[] = [
  {
    resultado: 'CORRESPONDE',
    titulo: 'Corresponde al registro oficial',
    explica: 'Misma obra, misma entidad y periodo dentro del plazo oficial.',
    tono: 'bg-[var(--verde-suave)] text-[var(--verde)]',
    marca: 'Corresponde',
  },
  {
    resultado: 'OBSERVACION',
    titulo: 'Corresponde, con una observación',
    explica: 'La obra es la misma, pero hay un dato que conviene aclarar antes de presentarlo.',
    tono: 'bg-[var(--ambar-suave)] text-[var(--ambar)]',
    marca: 'Observación',
  },
  {
    resultado: 'OTRA_OBRA',
    titulo: 'El registro encontrado es otra obra',
    explica: 'El nombre se parece, pero el tramo o el contrato no son los del certificado. Falta ubicar el registro correcto.',
    tono: 'bg-[var(--acento-suave)] text-[var(--acento)]',
    marca: 'Otra obra',
  },
];

function TextoPlazo({ plazo }: { plazo: Plazo }) {
  switch (plazo.tipo) {
    case 'DENTRO':
      return <span className="text-[var(--verde)]">Dentro del plazo oficial</span>;
    case 'FUERA': {
      const partes = [
        plazo.antes > 0 ? `empieza ${plazo.antes} días antes del inicio oficial` : null,
        plazo.despues > 0 ? `sigue ${plazo.despues} días después del cierre oficial` : null,
      ].filter(Boolean);
      return <span className="text-[var(--ambar)]">El certificado {partes.join(' y ')}</span>;
    }
    case 'SIN_PLAZO':
      return <span className="text-[var(--ambar)]">El registro no trae plazo para comparar</span>;
    case 'NO_SE_COMPARA':
      return <span className="text-[var(--suave)]">No se compara: el registro es de otra obra</span>;
  }
}

function Dato({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[6.5rem_1fr] gap-x-3 text-sm">
      <dt className="text-xs text-[var(--suave)] pt-0.5">{k}</dt>
      <dd className="text-[var(--texto)]">{children}</dd>
    </div>
  );
}

function Tarjeta({ c, marca, tono }: { c: Contraste; marca: string; tono: string }) {
  const o = c.oficial;
  return (
    <article className="panel overflow-hidden">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--borde)] px-5 py-3">
        <div>
          <Link href={`/repositorio/profesionales/${c.profesional_id}`} className="font-semibold text-[var(--marino)] hover:underline">
            {c.profesional}
          </Link>
          <span className="text-sm text-[var(--suave)]"> · {c.certificado.cargo}</span>
        </div>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${tono}`}>{marca}</span>
      </header>

      <div className="grid gap-px bg-[var(--borde)] md:grid-cols-2">
        <section className="space-y-2 bg-[var(--superficie)] px-5 py-4">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--suave)]">Lo que dice el certificado</h3>
            <a
              href={`/api/repositorio/fuentes/${c.fuente_id}#page=${c.pagina}`}
              target="_blank"
              rel="noreferrer"
              className="whitespace-nowrap text-xs text-[var(--acento)] hover:underline"
            >
              Ver p. {c.pagina}
            </a>
          </div>
          <dl className="space-y-1.5">
            <Dato k="Obra">{c.certificado.obra}</Dato>
            <Dato k="Lo emite">{c.certificado.emite}</Dato>
            {c.certificado.entidad && <Dato k="Entidad">{c.certificado.entidad}</Dato>}
            {c.certificado.monto && <Dato k="Monto">{c.certificado.monto}</Dato>}
            <Dato k="Periodo">
              {c.certificado.periodos.map((p) => (
                <span key={p.desde} className="block tabular-nums">
                  {p.etapa && <span className="text-[var(--suave)]">{p.etapa}: </span>}
                  {fecha(p.desde)} – {fecha(p.hasta)}
                </span>
              ))}
            </Dato>
          </dl>
        </section>

        <section className="space-y-2 bg-[var(--superficie)] px-5 py-4">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--suave)]">Lo que dice Infobras</h3>
            <a href={PORTALES.INFOBRAS} target="_blank" rel="noreferrer" className="whitespace-nowrap text-xs text-[var(--acento)] hover:underline">
              Abrir Infobras
            </a>
          </div>
          {o ? (
            <dl className="space-y-1.5">
              <Dato k="Obra">{o.nombre}</Dato>
              <Dato k="Código">
                <span className="tabular-nums">
                  Infobras {o.codigo ?? '—'}
                  {o.cui && o.cui !== '0' ? ` · CUI ${o.cui}` : ''}
                </span>
              </Dato>
              {o.entidad && <Dato k="Entidad">{o.entidad}</Dato>}
              {o.contratista && <Dato k="Contratista">{o.contratista}</Dato>}
              {o.ubicacion && <Dato k="Ubicación">{o.ubicacion}</Dato>}
              <Dato k="Plazo">
                <span className="tabular-nums">
                  {o.fecha_inicio || o.fecha_fin ? `${fecha(o.fecha_inicio)} – ${fecha(o.fecha_fin)}` : 'sin plazo registrado'}
                </span>
                {o.estado && <span className="text-[var(--suave)]"> · {o.estado}</span>}
              </Dato>
            </dl>
          ) : (
            <p className="text-sm text-[var(--suave)]">Sin registro.</p>
          )}
        </section>
      </div>

      <footer className="space-y-3 border-t border-[var(--borde)] bg-[var(--fondo)] px-5 py-3 text-sm">
        <div className="space-y-1">
          <p className="font-medium">
            <TextoPlazo plazo={c.plazo} />
          </p>
          <p className="text-[var(--suave)]">{c.nota}</p>
        </div>
        <DecisionContraste
          experiencia={c.experiencia_id}
          candidato={c.candidato_id}
          sugerido={c.resultado}
          nota={c.nota}
          confirmado={c.confirmado}
        />
      </footer>
    </article>
  );
}

export default async function CertificadosContraOficial() {
  const todos = contrasteDeCertificados(db());
  const cuenta = (r: Resultado) => todos.filter((c) => c.resultado === r).length;
  const confirmados = todos.filter((c) => c.confirmado).length;

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <Volver href="/repositorio/contraste">Contraste oficial</Volver>

      <header className="space-y-3">
        <h1 className="text-2xl font-semibold text-[var(--marino)]">Certificados frente al registro oficial</h1>
        <p className="max-w-2xl text-sm text-[var(--suave)]">
          Cada certificado al lado del registro de su obra en Infobras. Lo que se corrobora es que el papel corresponda a
          la realidad: la misma obra, el mismo tramo, la misma entidad y un periodo que cabe en el plazo oficial.
        </p>

        <div className="grid gap-3 sm:grid-cols-3">
          {GRUPOS.map((g) => (
            <a key={g.resultado} href={`#${g.resultado}`} className="panel block px-5 py-4 hover:shadow-md">
              <p className="text-3xl font-semibold tabular-nums text-[var(--marino)]">{cuenta(g.resultado)}</p>
              <p className="mt-1 text-sm text-[var(--suave)]">{g.titulo.toLowerCase()}</p>
            </a>
          ))}
        </div>
        <p className="text-xs text-[var(--suave)]">
          {todos.length} certificados del personal clave · oferta CP 04-2026, Gobierno Regional de Áncash ·{' '}
          <span className="font-medium text-[var(--marino)]">
            {confirmados} de {todos.length} confirmados por una persona
          </span>
        </p>
      </header>

      {GRUPOS.map((g) => {
        const lista = todos.filter((c) => c.resultado === g.resultado);
        if (lista.length === 0) return null;
        return (
          <section key={g.resultado} id={g.resultado} className="scroll-mt-6 space-y-3">
            <div>
              <h2 className="text-lg font-semibold text-[var(--marino)]">
                {g.titulo} <span className="font-normal text-[var(--suave)]">· {lista.length}</span>
              </h2>
              <p className="text-sm text-[var(--suave)]">{g.explica}</p>
            </div>
            <div className="space-y-4">
              {lista.map((c) => (
                <Tarjeta key={c.experiencia_id} c={c} marca={g.marca} tono={g.tono} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
