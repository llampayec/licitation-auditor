import Link from 'next/link';
import type { Contraste, Estado, Plazo } from '@/core/repositorio/contrasteCertificados';
import { avance } from '@/core/repositorio/contrasteCertificados';
import { enlacePortal, PORTALES } from '@/core/repositorio/portales';
import { DecisionContraste } from '@/components/repositorio/DecisionContraste';

/**
 * Los certificados frente al registro oficial, como lista y como tarjeta.
 *
 * La misma pieza sirve al perfil de una persona y a una propuesta: lo que cambia es qué
 * certificados entran, no cómo se miran. Así lo que se confirma en un lado se ve igual en el otro.
 */

/** '2016-05-02' → '02/05/2016'. Fechas de obra de hace años: el año no puede faltar. */
const fecha = (f: string | null | undefined) => (f ? f.split('-').reverse().join('/') : '—');

const GRUPOS: { estado: Estado; titulo: string; explica: string }[] = [
  {
    estado: 'POR_CONFIRMAR',
    titulo: 'Por confirmar',
    explica: 'El registro oficial ya está al lado. Falta que una persona diga si es la obra del certificado.',
  },
  {
    estado: 'SIN_REGISTRO',
    titulo: 'Sin registro oficial todavía',
    explica: 'Falta encontrar la obra en el registro oficial.',
  },
  {
    estado: 'CONFIRMADO',
    titulo: 'Confirmados',
    explica: 'Una persona miró el certificado y el registro, y dejó su decisión.',
  },
];

export function Avance({ lista }: { lista: Contraste[] }) {
  const { confirmados, total } = avance(lista);
  const pct = total === 0 ? 0 : Math.round((confirmados / total) * 100);
  return (
    <div className="panel space-y-2 px-5 py-4">
      <p className="text-sm">
        <span className="text-2xl font-semibold tabular-nums text-[var(--marino)]">{confirmados}</span>
        <span className="text-[var(--suave)]"> de {total} certificados confirmados contra el registro oficial</span>
      </p>
      <div className="h-1.5 overflow-hidden rounded-full bg-[var(--fondo)]" role="img" aria-label={`${pct}% confirmado`}>
        <div className="h-full rounded-full bg-[var(--verde)]" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function ListaContraste({ lista, conPersona = true }: { lista: Contraste[]; conPersona?: boolean }) {
  if (lista.length === 0) {
    return <p className="panel px-5 py-8 text-center text-sm text-[var(--suave)]">No hay certificados aquí todavía.</p>;
  }
  return (
    <div className="space-y-8">
      {GRUPOS.map((g) => {
        const grupo = lista.filter((c) => c.estado === g.estado);
        if (grupo.length === 0) return null;
        return (
          <section key={g.estado} id={g.estado} className="scroll-mt-6 space-y-3">
            <div>
              <h2 className="text-lg font-semibold text-[var(--marino)]">
                {g.titulo} <span className="font-normal text-[var(--suave)]">· {grupo.length}</span>
              </h2>
              <p className="text-sm text-[var(--suave)]">{g.explica}</p>
            </div>
            <div className="space-y-4">
              {grupo.map((c) => (
                <Tarjeta key={c.experiencia_id} c={c} conPersona={conPersona} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

const MARCA: Record<string, { texto: string; tono: string }> = {
  CORRESPONDE: { texto: 'Corresponde', tono: 'bg-[var(--verde-suave)] text-[var(--verde)]' },
  OBSERVACION: { texto: 'Observación', tono: 'bg-[var(--ambar-suave)] text-[var(--ambar)]' },
  OTRA_OBRA: { texto: 'Otra obra', tono: 'bg-[var(--acento-suave)] text-[var(--acento)]' },
  SIN_REGISTRO: { texto: 'Sin registro', tono: 'bg-[var(--fondo)] text-[var(--suave)]' },
};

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
    case 'SIN_PERIODO':
      return <span className="text-[var(--ambar)]">El certificado no tiene un periodo único para comparar</span>;
    case 'NO_SE_COMPARA':
      return <span className="text-[var(--suave)]">No se compara: el registro es de otra obra</span>;
  }
}

function Dato({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[6.5rem_1fr] gap-x-3 text-sm">
      <dt className="pt-0.5 text-xs text-[var(--suave)]">{k}</dt>
      <dd className="text-[var(--texto)]">{children}</dd>
    </div>
  );
}

function Tarjeta({ c, conPersona }: { c: Contraste; conPersona: boolean }) {
  const o = c.oficial;
  const clave = c.confirmado?.decision ?? (c.estado === 'SIN_REGISTRO' ? 'SIN_REGISTRO' : c.sugerencia?.resultado ?? 'SIN_REGISTRO');
  const marca = MARCA[clave]!;
  const nota = c.confirmado?.nota ?? c.sugerencia?.nota ?? null;

  return (
    <article className="panel overflow-hidden">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--borde)] px-5 py-3">
        <div className="min-w-0">
          {conPersona && (
            <Link href={`/repositorio/profesionales/${c.profesional_id}?t=certificados`} className="font-semibold text-[var(--marino)] hover:underline">
              {c.profesional}
            </Link>
          )}
          <span className={conPersona ? 'text-sm text-[var(--suave)]' : 'text-sm font-medium text-[var(--marino)]'}>
            {conPersona ? ' · ' : ''}
            {c.certificado.cargo ?? c.objeto ?? 'Certificado'}
          </span>
        </div>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${marca.tono}`}>
          {c.confirmado ? marca.texto : c.estado === 'SIN_REGISTRO' ? marca.texto : `Sugerido: ${marca.texto.toLowerCase()}`}
        </span>
      </header>

      <div className="grid gap-px bg-[var(--borde)] md:grid-cols-2">
        <section className="space-y-2 bg-[var(--superficie)] px-5 py-4">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--suave)]">Lo que dice el certificado</h3>
            {c.documento?.fuente_id && c.documento.pagina && (
              <a
                href={`/api/repositorio/fuentes/${c.documento.fuente_id}#page=${c.documento.pagina}`}
                target="_blank"
                rel="noreferrer"
                className="whitespace-nowrap text-xs text-[var(--acento)] hover:underline"
              >
                Ver p. {c.documento.pagina}
              </a>
            )}
          </div>
          {!c.documento ? (
            <p className="text-sm text-[var(--suave)]">Esta experiencia no tiene certificado archivado. Obra declarada: {c.objeto ?? '—'}</p>
          ) : !c.certificado.leido ? (
            <p className="text-sm text-[var(--suave)]">El certificado todavía no se ha leído. Obra declarada: {c.objeto ?? '—'}</p>
          ) : (
            <dl className="space-y-1.5">
              <Dato k="Obra">{c.certificado.obra ?? '—'}</Dato>
              <Dato k="Lo emite">{c.certificado.emite ?? '—'}</Dato>
              <Dato k="Cargo">{c.certificado.cargo ?? '—'}</Dato>
              <Dato k="Periodo">
                {c.certificado.periodos.length > 0
                  ? c.certificado.periodos.map((p) => (
                      <span key={p.desde} className="block tabular-nums">
                        {fecha(p.desde)} – {fecha(p.hasta)}
                      </span>
                    ))
                  : '—'}
                {c.certificado.nota && <span className="block text-xs text-[var(--suave)]">{c.certificado.nota}</span>}
              </Dato>
            </dl>
          )}
        </section>

        <section className="space-y-2 bg-[var(--superficie)] px-5 py-4">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--suave)]">Lo que dice el registro oficial</h3>
            <a
              href={c.objeto ? enlacePortal('INFOBRAS', { id: c.experiencia_id, objeto: c.certificado.obra ?? c.objeto }, o?.cui) : PORTALES.INFOBRAS}
              target="_blank"
              rel="noreferrer"
              className="whitespace-nowrap text-xs text-[var(--acento)] hover:underline"
            >
              {o ? 'Abrir Infobras' : 'Buscar en Infobras'}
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
            <p className="text-sm text-[var(--suave)]">
              {c.confirmado?.decision === 'OTRA_OBRA'
                ? 'El registro que se propuso era otra obra. Falta ubicar el correcto.'
                : 'Todavía no se ha encontrado la obra en el registro oficial.'}
            </p>
          )}
        </section>
      </div>

      <footer className="space-y-3 border-t border-[var(--borde)] bg-[var(--fondo)] px-5 py-3 text-sm">
        {(o || nota) && (
          <div className="space-y-1">
            {o && (
              <p className="font-medium">
                <TextoPlazo plazo={c.plazo} />
              </p>
            )}
            {nota && <p className="text-[var(--suave)]">{nota}</p>}
          </div>
        )}
        {c.historial.length > 1 && (
          <details className="text-xs text-[var(--suave)]">
            <summary className="cursor-pointer text-[var(--acento)]">Historial de decisiones · {c.historial.length}</summary>
            <ul className="mt-1 space-y-0.5">
              {c.historial.map((h, i) => (
                <li key={i}>
                  {h.fecha.slice(0, 10).split('-').reverse().join('/')} · {h.autor ?? 'sin autor'} ·{' '}
                  {h.estado === 'CONFORME' ? 'corresponde' : h.estado === 'OBSERVADA' ? 'con observación u otra obra' : 'deshizo la decisión'}
                  {h.nota && <span> — {h.nota}</span>}
                </li>
              ))}
            </ul>
          </details>
        )}
        <DecisionContraste
          experiencia={c.experiencia_id}
          candidato={c.sugerencia?.candidato_id ?? null}
          sugerido={c.sugerencia?.resultado ?? null}
          nota={c.sugerencia?.nota ?? ''}
          confirmado={c.confirmado}
          hayRegistro={Boolean(o)}
        />
      </footer>
    </article>
  );
}
