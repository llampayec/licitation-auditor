import type { ObraReporte, CertificadoReporte, Reporte } from '@/core/repositorio/reporte';
import type { Gravedad } from '@/core/repositorio/verificacion';
import { NOMBRE_FUENTE } from '@/core/repositorio/oficial';
import { enlacePortal } from '@/core/repositorio/portales';
import { EnlacePdf } from '@/components/repositorio/ui';
import { Copiar } from '@/components/repositorio/Copiar';
import { FormAccion } from '@/components/FormAccion';
import { adoptarPeriodoDelPapel } from '@/app/(plataforma)/repositorio/acciones';
import { MarcaManual } from '@/components/repositorio/MarcaManual';
import { PropuestasOficiales } from '@/components/repositorio/PropuestasOficiales';
import type { ClaveManual } from '@/core/repositorio/comprobaciones';

/**
 * La hoja de verificación de un profesional.
 *
 * La misma hoja sirve en vivo y guardada. En vivo se trabaja con ella; guardada acredita qué se
 * revisó el día que se revisó, y por eso recibe el reporte en lugar de calcularlo: una hoja que se
 * recalcula al abrirla no puede decir qué decía antes de presentar.
 */

const f = (s: string | null) => (s ? s.split('-').reverse().join('/') : '—');

const TONO: Record<Gravedad, { texto: string; nombre: string }> = {
  BLOQUEA: { texto: 'text-[var(--rojo)]', nombre: 'Puede costar la propuesta' },
  RESTA: { texto: 'text-[var(--ambar)]', nombre: 'Resta años acreditables' },
  FALTA_DATO: { texto: 'text-[var(--suave)]', nombre: 'Falta el dato' },
};

const SELLO: Record<'CUMPLE' | 'FALLA' | 'NO_COMPROBABLE', { signo: string; color: string; nombre: string }> = {
  CUMPLE: { signo: '✓', color: 'text-[var(--verde)]', nombre: 'cumple' },
  FALLA: { signo: '✗', color: 'text-[var(--rojo)]', nombre: 'falla' },
  NO_COMPROBABLE: { signo: '○', color: 'text-[var(--suave)]', nombre: 'no se pudo comprobar' },
};


export function HojaVerificacion({ r, generadoEn, acciones }: { r: Reporte; generadoEn?: string; acciones?: React.ReactNode }) {
  const emitido = new Date(generadoEn ?? Date.now()).toLocaleDateString('es-PE', { day: '2-digit', month: 'long', year: 'numeric' });
  const { BLOQUEA, RESTA, FALTA_DATO } = r.resumen;

  // Quien abre esto no viene a contar reparos: viene a saber si puede presentar a esta persona.
  // Y con el Acuerdo de Sala Plena 004-2026, «nada impide presentarla» no significa lo mismo si
  // ninguna de sus obras se contrastó contra el registro público, porque eso es justamente lo que
  // el Tribunal corrobora. El veredicto lo dice en vez de dejarlo para que el lector lo deduzca.
  const contrastadas = r.obras.filter((o) => o.oficial).length;
  const veredicto =
    BLOQUEA > 0
      ? { tono: 'rojo', texto: `No conviene presentarlo así: ${BLOQUEA} ${BLOQUEA === 1 ? 'reparo puede costar' : 'reparos pueden costar'} la propuesta` }
      : contrastadas === 0
        ? { tono: 'ambar', texto: 'Nada se contradice dentro de la oferta, pero ninguna de sus obras se ha contrastado todavía contra el registro público' }
        : FALTA_DATO > 0
          ? { tono: 'ambar', texto: `Nada bloquea, y quedan ${FALTA_DATO} ${FALTA_DATO === 1 ? 'cosa' : 'cosas'} por confirmar contra el papel` }
          : { tono: 'verde', texto: `Comprobado: ${contrastadas} de ${r.obras.length} ${r.obras.length === 1 ? 'obra contrastada' : 'obras contrastadas'} contra el registro público y nada se contradice` };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {acciones}

      <header className="border-b border-[var(--borde)] pb-4">
        <p className="text-xs uppercase tracking-wide text-[var(--suave)]">Reporte de verificación de certificados</p>
        <h1 className="mt-1 text-2xl font-semibold leading-tight text-[var(--marino)]">{r.profesional.nombres}</h1>
        <p className="mt-1 text-sm text-[var(--suave)]">
          {[r.profesional.profesion, r.profesional.especialidad].filter(Boolean).join(' · ') || 'Profesión por registrar'}
        </p>
        <dl className="mt-3 grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
          <div className="flex gap-2">
            <dt className="text-[var(--suave)]">Colegiatura</dt>
            <dd className={r.profesional.fecha_colegiatura ? 'text-[var(--marino)]' : 'text-[var(--rojo)]'}>
              {r.profesional.colegiatura ?? 'sin número'}
              {r.profesional.fecha_colegiatura ? ` · desde el ${f(r.profesional.fecha_colegiatura)}` : ' · sin fecha: la experiencia no se puede computar'}
            </dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-[var(--suave)]">Años acreditables</dt>
            <dd className="text-[var(--marino)]">
              {r.anios ? `${r.anios.toLocaleString('es-PE')}, sin contar dos veces los periodos que se cruzan` : 'no calculables aún'}
            </dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-[var(--suave)]">Obras registradas</dt>
            <dd className="text-[var(--marino)]">{r.obras.length}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-[var(--suave)]">Emitido</dt>
            <dd className="text-[var(--marino)]">{emitido}</dd>
          </div>
        </dl>
      </header>

      <p
        className={`rounded-xl px-5 py-3 text-sm font-medium ${
          veredicto.tono === 'rojo'
            ? 'bg-[var(--rojo-suave)] text-[var(--rojo)]'
            : veredicto.tono === 'ambar'
              ? 'bg-[var(--ambar-suave)] text-[var(--ambar)]'
              : 'bg-[var(--verde-suave)] text-[var(--verde)]'
        }`}
      >
        {veredicto.texto}
      </p>

      <section className="panel hoja-bloque overflow-hidden">
        <h2 className="border-b border-[var(--borde)] px-5 py-2.5 text-sm font-semibold text-[var(--marino)]">
          Lo que se comprobó
        </h2>
        {/*
          Dos bloques y no uno. Lo que compara los papeles de GBO entre sí dice que la oferta es
          coherente; lo que la compara contra el registro público dice que corresponde a la realidad.
          El Acuerdo de Sala Plena 004-2026 corrobora lo segundo, de modo que presentarlos mezclados
          haría pasar por acreditado algo que nadie contrastó fuera de casa.
        */}
        {(['INTERNO', 'EXTERNO'] as const).map((contraste) => {
          const grupo = r.comprobado.filter((c) => c.contraste === contraste);
          if (grupo.length === 0) return null;
          const externo = contraste === 'EXTERNO';
          const ninguna = externo && grupo.every((c) => c.estado === 'NO_COMPROBABLE');
          return (
            <div key={contraste}>
              <p className="border-b border-[var(--borde)] bg-[var(--fondo)]/60 px-5 py-1.5 text-xs text-[var(--suave)]">
                {externo ? 'Contra el registro público' : 'Entre los papeles de la propia oferta'}
                {ninguna && <b className="text-[var(--ambar)]"> · ninguna obra contrastada todavía</b>}
              </p>
              <ul className="divide-y divide-[var(--borde)]">
                {grupo.map((c) => (
                  <li key={c.titulo} className="grid gap-x-4 gap-y-0.5 px-5 py-2.5 text-sm sm:grid-cols-[1.4rem_14rem_minmax(0,1fr)]">
                    <span className={SELLO[c.estado].color} aria-hidden="true">{SELLO[c.estado].signo}</span>
                    <span className="font-medium text-[var(--marino)]">{c.titulo}</span>
                    <span className={c.estado === 'CUMPLE' ? 'text-[var(--suave)]' : SELLO[c.estado].color}>
                      {c.detalle}
                      <span className="sr-only"> — {SELLO[c.estado].nombre}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        {r.generales.length > 0 && (
          <ul className="border-t border-[var(--borde)] bg-[var(--fondo)]/60 px-5 py-2.5 text-sm">
            {r.generales.map((x, i) => (
              <li key={i} className={TONO[x.gravedad].texto}>{x.que}</li>
            ))}
          </ul>
        )}
        <p className="border-t border-[var(--borde)] px-5 py-2.5 text-xs text-[var(--suave)]">
          Tres cosas se verifican fuera de la plataforma y van obra por obra, cada una con su marca de
          quién la revisó: el <b>registro oficial</b>, las <b>paralizaciones</b> —si la obra estuvo parada,
          ese tiempo no suma— y el <b>rol en el consorcio</b>, porque lo que se acredita es supervisión y hay
          que confirmar que el consorcio del certificado fue el supervisor y no el ejecutor.
        </p>
      </section>

      {/*
        Mónica revisa las cinco obras aunque el sistema las dé por buenas, y eso es lo correcto:
        confirmar sin mirar no acredita nada. Lo que no puede es perderse. Esta barra le da las dos
        cosas que faltaban —en qué punto va y cómo saltar a la siguiente— sin convertir la hoja en
        un asistente, porque la misma hoja es el documento que se imprime.
      */}
      <Avance obras={r.obras} />

      {r.obras.map((o, i) => (
        <Obra key={o.id} o={o} n={i + 1} siguiente={r.obras[i + 1]?.id ?? null} />
      ))}

      {r.sueltos.length > 0 && (
        <section className="panel hoja-bloque overflow-hidden">
          <h2 className="border-b border-[var(--borde)] px-5 py-2.5 text-sm font-semibold text-[var(--ambar)]">
            Certificados sin obra identificada <span className="font-normal">{r.sueltos.length}</span>
          </h2>
          <ul className="divide-y divide-[var(--borde)]">
            {r.sueltos.map((c) => (
              <li key={c.id} className="flex flex-wrap items-baseline gap-x-4 px-5 py-2.5 text-sm">
                <span className="min-w-0 flex-1 text-[var(--marino)]">{c.titulo}</span>
                <EnlacePdf fuente={c.fuente_id} desde={c.pagina_desde} hasta={c.pagina_hasta} />
              </li>
            ))}
          </ul>
          <p className="border-t border-[var(--borde)] px-5 py-2.5 text-xs text-[var(--suave)]">
            No acreditan nada hasta saber a qué obra corresponden. Se atan desde la ficha del
            profesional, en «Atar a su obra».
          </p>
        </section>
      )}

      {r.obras.length === 0 && (
        <p className="panel px-5 py-6 text-sm text-[var(--suave)]">Sin obras registradas: no hay nada que verificar todavía.</p>
      )}
    </div>
  );
}

const marca = (o: ObraReporte, clave: ClaveManual) => o.manuales?.find((m) => m.clave === clave);

/** El certificado de esta obra cuyo papel trae un periodo completo, si hay alguno. */
const conPeriodo = (o: ObraReporte) => o.certificados.find((c) => c.papel.desde && c.papel.hasta);

/**
 * Cuántas decisiones quedan abiertas en una obra.
 *
 * Es lo que decide si la obra se abre sola. Una hoja con cinco obras por seis puntos cada una es
 * imposible de recorrer si todo pesa igual: lo resuelto se pliega y queda a la vista lo que espera
 * a alguien. Se cuenta lo que una persona tiene que decidir, no lo que el sistema ya sabe.
 */
function pendientesDe(o: ObraReporte): number {
  const sinMarca = (c: ClaveManual) => (o.manuales?.some((m) => m.clave === c) ? 0 : 1);
  return (
    (o.oficial ? 0 : 1) +
    sinMarca('NOMBRE_DEL_PAPEL') +
    sinMarca('CARGO_DEL_PAPEL') +
    sinMarca('ROL_CONSORCIO') +
    (o.oficial ? sinMarca('PARALIZACIONES') : 0)
  );
}

/** Dónde va la revisión y cómo seguir, fijo arriba mientras se recorre la hoja. */
function Avance({ obras }: { obras: ObraReporte[] }) {
  const estados = obras.map((o) => ({
    o,
    pendientes: pendientesDe(o),
    bloquean: o.reparos.filter((r) => r.gravedad === 'BLOQUEA').length,
  }));
  const listas = estados.filter((e) => e.pendientes === 0).length;
  const siguiente = estados.find((e) => e.pendientes > 0)?.o.id;

  return (
    <div data-no-imprimir className="sticky top-0 z-10 -mx-1 rounded-xl border border-[var(--borde)] bg-white/95 px-4 py-2.5 backdrop-blur dark:bg-[var(--fondo)]/95">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="text-sm text-[var(--marino)]">
          <span className="font-semibold tabular-nums">{listas}</span>
          <span className="text-[var(--suave)]"> de {obras.length} {obras.length === 1 ? 'obra verificada' : 'obras verificadas'}</span>
        </p>
        {siguiente ? (
          <a href={`#obra-${siguiente}`} className="text-sm font-medium text-[var(--acento)] hover:underline">
            Ir a la siguiente por confirmar ↓
          </a>
        ) : (
          <span className="text-sm text-[var(--verde)]">Todas revisadas</span>
        )}
      </div>
      <ol className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs">
        {estados.map((e, i) => (
          <li key={e.o.id}>
            <a
              href={`#obra-${e.o.id}`}
              title={e.o.objeto}
              className={`hover:underline ${
                e.bloquean > 0
                  ? 'text-[var(--rojo)]'
                  : e.pendientes > 0
                    ? 'text-[var(--ambar)]'
                    : 'text-[var(--verde)]'
              }`}
            >
              {i + 1}. {e.o.objeto.length > 26 ? `${e.o.objeto.slice(0, 26)}…` : e.o.objeto}
            </a>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Obra({ o, n, siguiente }: { o: ObraReporte; n: number; siguiente: string | null }) {
  const pendientes = pendientesDe(o);
  const bloquean = o.reparos.filter((r) => r.gravedad === 'BLOQUEA').length;

  return (
    <details id={`obra-${o.id}`} open={pendientes > 0 || bloquean > 0} className="panel hoja-bloque scroll-mt-28 overflow-hidden">
      <summary className="cursor-pointer list-none border-b border-[var(--borde)] bg-[var(--fondo)]/60 px-5 py-3 marker:hidden">
        <p className="text-xs text-[var(--suave)]">
          Obra {n}
          {' · '}
          {bloquean > 0 ? (
            <span className="font-medium text-[var(--rojo)]">{bloquean} {bloquean === 1 ? 'reparo puede costar la propuesta' : 'reparos pueden costar la propuesta'}</span>
          ) : pendientes > 0 ? (
            <span className="text-[var(--ambar)]">{pendientes} {pendientes === 1 ? 'cosa por confirmar' : 'cosas por confirmar'}</span>
          ) : (
            <span className="text-[var(--verde)]">verificada</span>
          )}
        </p>
        <h2 className="mt-0.5 font-semibold leading-snug text-[var(--marino)]">{o.objeto}</h2>
        <p className="mt-1 text-sm text-[var(--suave)]">
          {[o.cargo, o.contratante].filter(Boolean).join(' · ') || 'Cargo y contratante por registrar'}
        </p>
      </summary>

      <dl className="divide-y divide-[var(--borde)] text-sm">
        <Linea termino="Periodo registrado">
          {o.fecha_inicio || o.fecha_fin ? (
            <span className={o.fecha_inicio && o.fecha_fin ? '' : 'text-[var(--ambar)]'}>
              {f(o.fecha_inicio)} – {f(o.fecha_fin)}
            </span>
          ) : (
            <>
              <span className="text-[var(--ambar)]">Sin registrar: no suma años</span>
              {conPeriodo(o) && (
                <FormAccion accion={adoptarPeriodoDelPapel} className="mt-1" silencioso>
                  <input type="hidden" name="experiencia" value={o.id} />
                  <input type="hidden" name="documento" value={conPeriodo(o)!.id} />
                  <span className="text-xs text-[var(--suave)]">
                    El certificado dice {f(conPeriodo(o)!.papel.desde)} – {f(conPeriodo(o)!.papel.hasta)}.{' '}
                  </span>
                  <button type="submit" data-no-imprimir className="text-xs text-[var(--acento)] hover:underline">
                    Usar esas fechas
                  </button>
                </FormAccion>
              )}
            </>
          )}
        </Linea>

        <Linea termino="Certificado que la acredita">
          {o.certificados.length === 0 ? (
            <span className="text-[var(--rojo)]">Ninguno: sin certificado ni constancia no se puede presentar</span>
          ) : (
            <ul className="space-y-1.5">
              {o.certificados.map((c) => (
                <Certificado key={c.id} c={c} obra={o} />
              ))}
            </ul>
          )}
        </Linea>

        <Linea termino="Registro oficial de la obra">
          {o.oficial ? (
            <>
              <p className="text-[var(--marino)]">{o.oficial.nombre ?? 'Obra identificada en el registro'}</p>
              <p className="mt-0.5 text-xs text-[var(--suave)]">
                {[o.oficial.cui ? `CUI ${o.oficial.cui}` : null, o.oficial.snip ? `SNIP ${o.oficial.snip}` : null]
                  .filter(Boolean)
                  .join(' · ') || 'sin códigos en el registro'}
                {' · '}
                {NOMBRE_FUENTE[o.oficial.fuente]}, consultado el {f(o.oficial.consultado_en?.slice(0, 10) ?? null)}
              </p>
              {(o.oficial.fecha_inicio || o.oficial.fecha_fin) && (
                <p className="mt-1 text-sm text-[var(--marino)]">
                  Según el registro, la obra fue del {f(o.oficial.fecha_inicio ?? null)} al {f(o.oficial.fecha_fin ?? null)}
                  {o.oficial.estado ? ` · ${o.oficial.estado}` : ''}
                </p>
              )}
              {o.oficial.contratista && (
                <p className="mt-1 text-xs text-[var(--suave)]">
                  Ejecutor según el registro: {o.oficial.contratista}. GBO acredita supervisión, de modo que no tiene
                  por qué coincidir con el consorcio del certificado; lo que hay que confirmar es que ese consorcio
                  fue el supervisor.
                </p>
              )}
            </>
          ) : null}

          {/*
            Con propuestas en pantalla hay una sola decisión que tomar —cuál de estas obras es— y
            todo lo demás estorba. Antes convivían aquí los tres enlaces a los portales, el copiar
            y las marcas de conforme/observada: trece cosas pulsables, varias haciendo lo mismo, y
            ninguna que dijera qué se estaba decidiendo. Confirmar una propuesta ya deja la marca.
          */}
          {!o.oficial && o.candidatos.length > 0 ? (
            <PropuestasOficiales experiencia={o.id} obra={o.objeto} candidatos={o.candidatos} />
          ) : (
            <>
              {!o.oficial && <p className="text-[var(--suave)]">Sin consultar todavía.</p>}
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
                <a href={enlacePortal('INFOBRAS', o, o.oficial?.cui)} target="_blank" rel="noreferrer" className="text-xs text-[var(--acento)] hover:underline">
                  {o.oficial ? 'Volver a consultar en Infobras' : 'Buscarla en Infobras'}
                </a>
                <a href={enlacePortal('INVIERTE', o, o.oficial?.cui)} target="_blank" rel="noreferrer" className="text-xs text-[var(--acento)] hover:underline">
                  Invierte.pe <span className="text-[var(--suave)]">· pide captcha</span>
                </a>
                <Copiar texto={o.objeto} etiqueta="Copiar el nombre" className="text-xs text-[var(--acento)] underline hover:no-underline" />
              </div>
              <MarcaManual experiencia={o.id} clave="REGISTRO_OFICIAL" marca={marca(o, 'REGISTRO_OFICIAL')} />
            </>
          )}
        </Linea>

        {/*
          El nombre, el cargo y el empleador salen del mismo papel y se confirman abriendo la misma
          página: separarlos en dos filas obligaba a leer dos veces lo mismo.
        */}
        <Linea termino="Lo que dice el papel">
          {(() => {
            const p = o.certificados.find((c) => c.papel.persona || c.papel.cargo)?.papel;
            if (!p) return <span className="text-[var(--suave)]">Sin leer todavía</span>;
            return (
              <>
                <span className="text-[var(--marino)]">Nombra a {p.persona ?? '—'}</span>
                {p.cargo && <span className="block text-xs text-[var(--suave)]">Como {p.cargo}</span>}
              </>
            );
          })()}
          <MarcaManual experiencia={o.id} clave="NOMBRE_DEL_PAPEL" marca={marca(o, 'NOMBRE_DEL_PAPEL')} />
          <MarcaManual experiencia={o.id} clave="CARGO_DEL_PAPEL" marca={marca(o, 'CARGO_DEL_PAPEL')} />
        </Linea>

        <Linea termino={`Rol en ${o.contratante ?? 'el consorcio'}`}>
          <span className="text-xs text-[var(--suave)]">
            {o.contratante ? 'Confirmar que fue el supervisor y no el ejecutor' : 'Sin consorcio registrado'}
          </span>
          <MarcaManual experiencia={o.id} clave="ROL_CONSORCIO" marca={marca(o, 'ROL_CONSORCIO')} />
        </Linea>

        {/*
          Las paralizaciones solo se saben después de contrastar: antes, la fila decía «por
          consultar a mano» en todas las obras y no era una tarea, era ruido.
        */}
        {o.oficial && (
          <Linea termino="Paralizaciones">
            <span className="text-xs text-[var(--suave)]">
              {o.oficial.estado ? `El registro la da como «${o.oficial.estado}»` : 'Descontar el tiempo parado, si lo hubo'}
            </span>
            <MarcaManual experiencia={o.id} clave="PARALIZACIONES" marca={marca(o, 'PARALIZACIONES')} />
          </Linea>
        )}

        {o.reparos.length > 0 && (
          <Linea termino="Reparos">
            <ul className="space-y-1">
              {o.reparos.map((x, i) => (
                <li key={i} className={TONO[x.gravedad].texto}>
                  {x.que} <span className="text-xs text-[var(--suave)]">· {TONO[x.gravedad].nombre}</span>
                </li>
              ))}
            </ul>
          </Linea>
        )}
      </dl>
      {siguiente && (
        <div data-no-imprimir className="border-t border-[var(--borde)] px-5 py-2 text-right">
          <a href={`#obra-${siguiente}`} className="text-xs text-[var(--acento)] hover:underline">
            Siguiente obra ↓
          </a>
        </div>
      )}
    </details>
  );
}

/** El papel, con lo que dice y de dónde salió: la misma fuente que usan las reglas. */
function Certificado({ c, obra }: { c: CertificadoReporte; obra: ObraReporte }) {
  const { desde, hasta, persona, cargo, periodoDe, sinLeer } = c.papel;
  const dice = desde || hasta;
  const difiere = (desde && obra.fecha_inicio && desde !== obra.fecha_inicio) || (hasta && obra.fecha_fin && hasta !== obra.fecha_fin);
  const automatica = periodoDe === 'AUTOMATICA';
  const PROCEDENCIA: Record<string, string> = {
    PERSONA: 'confirmado contra el papel',
    REGISTRADA: 'anotado al armar el repositorio',
    AUTOMATICA: 'leído por la plataforma, sin confirmar contra el papel',
  };
  return (
    <li>
      <span className="text-[var(--marino)]">{c.titulo}</span>{' '}
      <EnlacePdf fuente={c.fuente_id} desde={c.pagina_desde} hasta={c.pagina_hasta} />
      <span className={`block text-xs ${difiere ? (automatica ? 'text-[var(--ambar)]' : 'text-[var(--rojo)]') : 'text-[var(--suave)]'}`}>
        {dice ? `El papel dice ${f(desde)} – ${f(hasta)}` : 'Sin el periodo del papel: no se puede contrastar'}
        {difiere ? ' y no coincide con el periodo registrado' : ''}
        {dice && periodoDe && <span className="text-[var(--suave)]"> · {PROCEDENCIA[periodoDe]}</span>}
      </span>
      {(persona || cargo) && (
        <span className="block text-xs text-[var(--suave)]">
          Nombra a {persona ?? '—'}
          {cargo ? `, como ${cargo.length > 46 ? `${cargo.slice(0, 46)}…` : cargo}` : ''}
        </span>
      )}
      {sinLeer.length > 0 && (
        <span className="block text-xs text-[var(--ambar)]">
          {sinLeer.length === 1 ? 'Queda 1 página del documento sin leer' : `Quedan ${sinLeer.length} páginas del documento sin leer`}
        </span>
      )}
    </li>
  );
}

function Linea({ termino, children }: { termino: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-x-6 gap-y-1 px-5 py-3 sm:grid-cols-[13rem_minmax(0,1fr)]">
      <dt className="text-xs font-medium text-[var(--suave)]">{termino}</dt>
      <dd className="min-w-0 text-[var(--marino)]">{children}</dd>
    </div>
  );
}
