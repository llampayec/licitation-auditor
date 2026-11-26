'use client';

import { useState } from 'react';
import type { Analisis } from '@/core/repositorio/analisis';
import type { Gravedad } from '@/core/repositorio/verificacion';
import { archivarCertificado } from '@/app/(plataforma)/repositorio/acciones';
import { campo, etiqueta } from './ui';
import { FormAccion } from '@/components/FormAccion';

/**
 * Sube un certificado y muestra qué dice, antes de archivarlo.
 *
 * Es para el papel que llegó por correo y nadie sabe si vale. Lo que la pantalla nunca hace es dar
 * por bueno lo que leyó: cada dato se muestra con el fragmento donde se encontró, y archivarlo es
 * un acto aparte que una persona decide después de mirarlo.
 */

const TONO: Record<Gravedad, { texto: string; nombre: string }> = {
  BLOQUEA: { texto: 'text-[var(--rojo)]', nombre: 'Puede costar la propuesta' },
  RESTA: { texto: 'text-[var(--ambar)]', nombre: 'Resta años acreditables' },
  FALTA_DATO: { texto: 'text-[var(--suave)]', nombre: 'Falta el dato' },
};

const f = (s: string | null | undefined) => (s ? s.split('-').reverse().join('/') : '—');

interface Respuesta {
  ok?: true;
  fuente?: string;
  analisis?: Analisis;
  error?: string;
}

/**
 * Con `profesional`, el certificado se sube desde el perfil de esa persona: no se pregunta de quién
 * es, y si acredita una obra que todavía no tenía registrada, se puede crear ahí mismo.
 */
export function AnalizarCertificado({ profesional }: { profesional?: { id: string; nombres: string } } = {}) {
  const [cargando, setCargando] = useState(false);
  const [r, setR] = useState<Respuesta | null>(null);
  const [persona, setPersona] = useState(profesional?.id ?? '');
  const [obra, setObra] = useState('');

  async function analizar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    setCargando(true);
    setR(null);
    try {
      const res = await fetch('/api/repositorio/analizar-certificado', { method: 'POST', body: datos });
      const j = (await res.json()) as Respuesta;
      setR(j);
      setPersona(profesional?.id ?? j.analisis?.personas[0]?.valor.id ?? '');
      setObra(j.analisis?.obras[0]?.valor.id ?? (profesional ? 'NUEVA' : ''));
    } catch {
      setR({ error: 'No se pudo enviar el archivo.' });
    } finally {
      setCargando(false);
    }
  }

  const a = r?.analisis;

  return (
    <div className="space-y-6">
      <form onSubmit={analizar} className="panel flex flex-wrap items-end gap-4 px-5 py-4">
        <label className={`${etiqueta} min-w-0 flex-1 basis-72`}>
          Certificado en PDF
          <input type="file" name="archivo" accept=".pdf,.png,.jpg,.jpeg" required className={campo} />
        </label>
        <button
          type="submit"
          disabled={cargando}
          className="rounded-lg bg-[var(--marino)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--marino-2)] disabled:opacity-60"
        >
          {cargando ? 'Leyendo el papel…' : 'Analizar'}
        </button>
      </form>

      {r?.error && <p className="panel px-5 py-4 text-sm text-[var(--rojo)]">{r.error}</p>}

      {a && (
        <>
          <section className="panel overflow-hidden">
            <h2 className="border-b border-[var(--borde)] px-5 py-2.5 text-sm font-semibold text-[var(--marino)]">Lo que dice el papel</h2>
            <dl className="divide-y divide-[var(--borde)] text-sm">
              <Dato termino="¿Es un certificado?">
                {a.lectura.esCertificado ? 'Sí, se presenta como certificado o constancia de trabajo' : 'No se presenta como tal: puede ser otro documento'}
              </Dato>
              <Dato termino="Persona" d={a.lectura.persona} />
              <Dato termino="Empleador" d={a.lectura.empleador} />
              <Dato termino="Obra" d={a.lectura.obra} />
              <Dato termino="Periodo que certifica">
                {a.lectura.desde || a.lectura.hasta ? `${f(a.lectura.desde?.valor)} – ${f(a.lectura.hasta?.valor)}` : 'no se pudo leer'}
              </Dato>
              {a.lectura.cui && <Dato termino="CUI" d={a.lectura.cui} />}
              {a.lectura.snip && <Dato termino="Código SNIP" d={a.lectura.snip} />}
              <Dato termino="Cómo se leyó">
                {[
                  a.legibilidad.paginas - a.legibilidad.porOcr - (a.legibilidad.ilegibles ?? 0) > 0
                    ? `${a.legibilidad.paginas - a.legibilidad.porOcr - (a.legibilidad.ilegibles ?? 0)} con capa de texto`
                    : null,
                  a.legibilidad.porOcr > 0
                    ? `${a.legibilidad.porOcr} por reconocimiento de imagen${a.legibilidad.confianza !== null ? ` al ${Math.round(a.legibilidad.confianza)} % de confianza` : ''}`
                    : null,
                  a.legibilidad.ilegibles ? `${a.legibilidad.ilegibles} sin poder leer` : null,
                ]
                  .filter(Boolean)
                  .join(' · ') || 'no se pudo leer nada'}
                <span className="block text-xs text-[var(--suave)]">
                  de {a.legibilidad.paginas} {a.legibilidad.paginas === 1 ? 'página' : 'páginas'}
                </span>
              </Dato>
            </dl>
          </section>

          {a.hallazgos.length > 0 && (
            <section className="panel overflow-hidden">
              <h2 className="border-b border-[var(--borde)] px-5 py-2.5 text-sm font-semibold text-[var(--marino)]">
                Hallazgos <span className="font-normal text-[var(--suave)]">{a.hallazgos.length}</span>
              </h2>
              <ul className="divide-y divide-[var(--borde)]">
                {a.hallazgos.map((h, i) => (
                  <li key={i} className="px-5 py-2.5 text-sm">
                    <span className={TONO[h.gravedad].texto}>{h.que}</span>
                    <span className="block text-xs text-[var(--suave)]">{TONO[h.gravedad].nombre}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {a.hallazgos.length === 0 && (
            <p className="panel border-l-[3px] border-l-[var(--verde)] px-5 py-4 text-sm text-[var(--verde)]">
              Sin hallazgos: el papel está completo y coincide con lo registrado.
            </p>
          )}

          <FormAccion accion={archivarCertificado} className="panel space-y-4 px-5 py-4">
            <h2 className="text-sm font-semibold text-[var(--marino)]">Archivar en el repositorio</h2>
            <input type="hidden" name="fuente" value={r.fuente ?? ''} />
            <input type="hidden" name="paginas" value={a.legibilidad.paginas} />
            <input type="hidden" name="periodo_desde" value={a.lectura.desde?.valor ?? ''} />
            <input type="hidden" name="periodo_hasta" value={a.lectura.hasta?.valor ?? ''} />
            <input type="hidden" name="obra_leida" value={a.lectura.obra?.valor ?? ''} />
            {profesional && <input type="hidden" name="profesional" value={profesional.id} />}

            {!profesional && a.personas.length === 0 ? (
              <p className="text-sm text-[var(--ambar)]">
                Ninguna persona del repositorio se parece a la del certificado. Créela primero y vuelva a analizarlo.
              </p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {profesional ? (
                  <p className={etiqueta}>
                    De quién es
                    <span className="mt-1 block text-sm font-medium text-[var(--marino)]">{profesional.nombres}</span>
                  </p>
                ) : (
                <label className={etiqueta}>
                  ¿De quién es?
                  <select name="profesional" required value={persona} onChange={(e) => setPersona(e.target.value)} className={campo}>
                    {a.personas.map((c) => (
                      <option key={c.valor.id} value={c.valor.id}>
                        {c.valor.nombres} · se parece {Math.round(c.parecido * 100)} %
                      </option>
                    ))}
                  </select>
                </label>
                )}
                <label className={etiqueta}>
                  ¿Qué obra acredita?
                  <select name="experiencia" value={obra} onChange={(e) => setObra(e.target.value)} className={campo}>
                    {profesional && a.lectura.obra && <option value="NUEVA">Es una obra nueva: {a.lectura.obra.valor.slice(0, 50)}</option>}
                    <option value="">Sin identificar</option>
                    {a.obras.map((c) => (
                      <option key={c.valor.id} value={c.valor.id}>
                        {c.valor.objeto.slice(0, 60)} · se parece {Math.round(c.parecido * 100)} %
                      </option>
                    ))}
                  </select>
                </label>
                <label className={`${etiqueta} sm:col-span-2`}>
                  Título del documento
                  <input
                    name="titulo"
                    required
                    defaultValue={`Certificado de trabajo${a.lectura.empleador ? ` · ${a.lectura.empleador.valor}` : ''}`}
                    className={campo}
                  />
                </label>
              </div>
            )}

            {(profesional || a.personas.length > 0) && (
              <button type="submit" className="rounded-lg bg-[var(--marino)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--marino-2)]">
                Archivar el certificado
              </button>
            )}
          </FormAccion>
        </>
      )}
    </div>
  );
}

function Dato({ termino, d, children }: { termino: string; d?: { valor: string; donde: string } | null; children?: React.ReactNode }) {
  return (
    <div className="grid gap-x-6 gap-y-1 px-5 py-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
      <dt className="text-xs font-medium text-[var(--suave)]">{termino}</dt>
      <dd className="min-w-0">
        {children ?? (d ? <span className="text-[var(--marino)]">{d.valor}</span> : <span className="text-[var(--suave)]">no se pudo leer</span>)}
        {d && <span className="mt-0.5 block text-xs italic text-[var(--suave)]">…{d.donde}…</span>}
      </dd>
    </div>
  );
}
