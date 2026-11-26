'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { BotonEnvio } from '@/components/BotonEnvio';
import { FormAccion } from '@/components/FormAccion';
import { fechaHora } from '@/components/cartera/ui';
import {
  acomodarActividad,
  cambiarActividad,
  cambiarLimiteActividad,
  nuevaTareaChecklist,
  reordenarPasoChecklist,
} from '@/app/(plataforma)/postulaciones/acciones';
import { acomodar, sitioValido } from '@/core/postulaciones/orden';
import { DateAuto } from './DateAuto';

/**
 * El checklist del paso: dos niveles, el texto se edita donde está y el orden se arrastra.
 *
 * Un ítem con tareas debajo es un título: no se tilda y no cuenta, porque una cabecera marcada con
 * cosas pendientes adentro no significa nada.
 *
 * Al soltar una tarea, su título pasa a ser el del renglón que le quedó encima —el mismo gesto
 * mueve y agrupa—. Un título se arrastra con todas sus tareas y solo cae entre grupos: partir un
 * grupo en dos con otro grupo en medio no es algo que nadie quiera hacer sin darse cuenta.
 */

export interface ItemChecklist {
  id: number;
  nombre: string;
  fecha_limite: string | null;
  hecha_en: string | null;
  hecha_por: string | null;
  delChecklist: boolean;
  opcional: boolean;
  no_aplica_en: string | null;
  padreId: number | null;
  esTitulo: boolean;
}

const BOTON = 'rounded px-1.5 py-0.5 text-[11px] leading-none text-[var(--suave)] hover:bg-[var(--fondo)] hover:text-[var(--marino)]';
const OCULTO = 'opacity-0 transition group-hover/act:opacity-100 focus-within:opacity-100';

/** El nombre se escribe encima. Enter guarda, Escape deshace, salir del campo guarda. */
function Nombre({ item, guardar, mover }: { item: ItemChecklist; guardar: (n: string) => void; mover: (que: 'ARRIBA' | 'ABAJO' | 'SANGRAR' | 'DESANGRAR') => void }) {
  const caja = useRef<HTMLSpanElement>(null);
  return (
    <span
      ref={caja}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      role="textbox"
      aria-label={`Nombre de ${item.nombre}`}
      spellCheck={false}
      onKeyDown={(e) => {
        if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
          e.preventDefault();
          mover(e.key === 'ArrowUp' ? 'ARRIBA' : e.key === 'ArrowDown' ? 'ABAJO' : e.key === 'ArrowRight' ? 'SANGRAR' : 'DESANGRAR');
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          caja.current?.blur();
        }
        if (e.key === 'Escape') {
          if (caja.current) caja.current.textContent = item.nombre;
          caja.current?.blur();
        }
      }}
      onPaste={(e) => {
        e.preventDefault();
        document.execCommand('insertText', false, e.clipboardData.getData('text/plain').replace(/\s+/g, ' '));
      }}
      onBlur={() => {
        const t = caja.current?.textContent?.trim() ?? '';
        if (!t || t === item.nombre) {
          if (caja.current) caja.current.textContent = item.nombre;
          return;
        }
        guardar(t.slice(0, 200));
      }}
      className={`inline-block max-w-full cursor-text rounded px-1 outline-none focus:bg-[var(--acento-suave)] ${
        item.esTitulo ? 'text-[13px] font-semibold text-[var(--marino)]' : ''
      } ${!item.esTitulo && (item.hecha_en || item.no_aplica_en) ? 'text-[var(--suave)] line-through' : ''}`}
    >
      {item.nombre}
    </span>
  );
}

export function Checklist({ items, postulacion, numero, hoy }: { items: ItemChecklist[]; postulacion: string; numero: number; hoy: string }) {
  const [lista, setLista] = useState(items);
  const [arrastra, setArrastra] = useState<number | null>(null);
  const [corte, setCorte] = useState<number | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [agregandoEn, setAgregandoEn] = useState<number | null>(null);
  const [enCurso, empezar] = useTransition();

  const huella = items.map((x) => `${x.id}:${x.padreId ?? 0}:${x.nombre}`).join('|');
  useEffect(() => setLista(items), [huella]); // eslint-disable-line react-hooks/exhaustive-deps

  const pedir = (form: FormData, accion: (f: FormData) => Promise<{ ok: boolean; mensaje?: string }>) => {
    form.set('postulacion', postulacion);
    form.set('numero', String(numero));
    empezar(async () => {
      const r = await accion(form);
      if (!r.ok) {
        setLista(items);
        setAviso(r.mensaje ?? 'No se pudo guardar. Recargue la página.');
      } else setAviso(null);
    });
  };

  const renombrar = (id: number, nombre: string) => {
    setLista((l) => l.map((x) => (x.id === id ? { ...x, nombre } : x)));
    const f = new FormData();
    f.set('id', String(id));
    f.set('que', 'RENOMBRAR');
    f.set('nombre', nombre);
    pedir(f, acomodarActividad);
  };

  const teclado = (id: number, que: 'ARRIBA' | 'ABAJO' | 'SANGRAR' | 'DESANGRAR') => {
    const f = new FormData();
    f.set('id', String(id));
    f.set('que', que);
    pedir(f, acomodarActividad);
  };

  const soltar = () => {
    const id = arrastra;
    setArrastra(null);
    if (id === null || corte === null) return setCorte(null);
    const nueva = acomodar(lista, id, corte);
    setCorte(null);
    const sello = (l: ItemChecklist[]) => l.map((x) => `${x.id}:${x.padreId ?? 0}`).join('|');
    if (sello(nueva) === sello(lista)) return;
    setLista(nueva);
    const f = new FormData();
    f.set('orden', JSON.stringify(nueva.map((x) => ({ id: x.id, padre: x.padreId }))));
    pedir(f, reordenarPasoChecklist);
  };

  if (lista.length === 0) {
    return (
      <>
        <p className="rounded-xl border border-dashed border-[var(--borde)] px-4 py-4 text-center text-xs text-[var(--suave)]">
          Este paso no tiene checklist. Agregue abajo lo que haga falta.
        </p>
        <Agregar postulacion={postulacion} numero={numero} />
      </>
    );
  }

  const marca = arrastra !== null && corte !== null ? sitioValido(lista, corte, lista.find((x) => x.id === arrastra)!.esTitulo) : null;

  return (
    <div className={enCurso ? 'opacity-70 transition' : 'transition'}>
      <ul
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setCorte(null);
        }}
      >
        {lista.map((a, i) => {
          const separa = a.esTitulo ? i > 0 : a.padreId === null && i > 0 && lista[i - 1]!.padreId !== null;
          const hijos = lista.filter((h) => h.padreId === a.id);
          const hechos = hijos.filter((h) => h.hecha_en && !h.no_aplica_en).length;
          const vivos = hijos.filter((h) => !h.no_aplica_en).length;
          return (
            <li
              key={a.id}
              draggable={arrastra === a.id}
              onDragOver={(e) => {
                if (arrastra === null) return;
                e.preventDefault();
                const r = e.currentTarget.getBoundingClientRect();
                setCorte(e.clientY < r.top + r.height / 2 ? i : i + 1);
              }}
              onDrop={(e) => {
                e.preventDefault();
                soltar();
              }}
              onDragEnd={soltar}
              style={
                marca === i
                  ? { boxShadow: 'inset 0 2px 0 var(--acento)' }
                  : marca === lista.length && i === lista.length - 1
                    ? { boxShadow: 'inset 0 -2px 0 var(--acento)' }
                    : undefined
              }
              className={`group/act flex gap-2 text-sm ${a.esTitulo ? 'items-baseline' : 'items-center'} ${
                a.padreId !== null ? 'pl-5' : ''
              } ${separa ? 'mt-3 border-t border-[var(--borde)] pt-2.5' : ''} ${arrastra === a.id ? 'opacity-40' : ''}`}
            >
              <button
                type="button"
                aria-label={`Mover ${a.nombre}`}
                title="Arrastrar para mover"
                onMouseDown={() => setArrastra(a.id)}
                onMouseUp={() => setArrastra(null)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                    e.preventDefault();
                    teclado(a.id, e.key === 'ArrowUp' ? 'ARRIBA' : 'ABAJO');
                  }
                }}
                className={`-ml-4 cursor-grab text-[13px] leading-none text-[var(--gris)] hover:text-[var(--marino)] active:cursor-grabbing ${OCULTO}`}
              >
                ⠿
              </button>

              {a.esTitulo ? null : (
                <FormAccion accion={cambiarActividad} silencioso>
                  <Campos postulacion={postulacion} numero={numero} id={a.id} />
                  <input type="hidden" name="accion" value={a.hecha_en ? 'PENDIENTE' : 'HECHA'} />
                  <button
                    className={`flex h-5 w-5 items-center justify-center rounded-md border text-[11px] ${
                      a.hecha_en ? 'border-[var(--acento)] bg-[var(--marino)] text-white' : 'border-[var(--borde)] hover:border-[var(--acento)]'
                    }`}
                    aria-label={a.hecha_en ? 'Desmarcar' : 'Marcar como hecha'}
                  >
                    {a.hecha_en ? '✓' : ''}
                  </button>
                </FormAccion>
              )}

              <span className="-mx-1 flex-1">
                <Nombre item={a} guardar={(n) => renombrar(a.id, n)} mover={(q) => teclado(a.id, q)} />
              </span>

              {a.esTitulo && vivos > 0 && (
                <span className={`text-xs ${hechos === vivos ? 'text-[var(--verde)]' : 'text-[var(--suave)]'}`}>
                  {hechos} de {vivos}
                </span>
              )}

              {!a.esTitulo && a.opcional && !a.hecha_en && !a.no_aplica_en && (
                <span className="rounded-full bg-[var(--fondo)] px-2 py-0.5 text-[11px] text-[var(--suave)]">si aplica</span>
              )}

              {a.hecha_en && !a.esTitulo && (
                <span className="text-xs text-[var(--suave)]">
                  {fechaHora(a.hecha_en)}
                  {a.hecha_por ? ` · ${a.hecha_por}` : ''}
                </span>
              )}

              {!a.esTitulo && !a.delChecklist && !a.hecha_en && (
                <FormAccion accion={cambiarLimiteActividad} className="flex items-center gap-1 text-xs text-[var(--suave)]" silencioso>
                  <Campos postulacion={postulacion} numero={numero} id={a.id} />
                  Límite
                  <DateAuto
                    name="fecha_limite"
                    defaultValue={a.fecha_limite ?? ''}
                    label={`Fecha límite de ${a.nombre}`}
                    className={`rounded-lg border px-2 py-0.5 text-xs outline-none focus:border-[var(--acento)] ${
                      a.fecha_limite && a.fecha_limite < hoy
                        ? 'border-[var(--rojo)]/30 bg-[var(--rojo-suave)] text-[var(--rojo)]'
                        : 'border-[var(--borde)] bg-white text-[var(--texto)]'
                    }`}
                  />
                </FormAccion>
              )}

              <div className={`ml-auto flex items-center gap-1 ${OCULTO}`}>
                {a.esTitulo ? (
                  agregandoEn === a.id ? (
                    <FormAccion accion={nuevaTareaChecklist} className="flex items-center gap-1" silencioso>
                      <input type="hidden" name="postulacion" value={postulacion} />
                      <input type="hidden" name="numero" value={numero} />
                      <input type="hidden" name="padre" value={a.id} />
                      <input
                        name="nombre"
                        required
                        autoFocus
                        maxLength={200}
                        placeholder={`Nueva tarea en ${a.nombre}…`}
                        onKeyDown={(e) => e.key === 'Escape' && setAgregandoEn(null)}
                        onBlur={(e) => !e.currentTarget.value && setAgregandoEn(null)}
                        className="w-56 rounded-lg border border-[var(--borde)] px-2 py-0.5 text-xs outline-none focus:border-[var(--acento)]"
                      />
                      <BotonEnvio enCurso="…" className={BOTON}>
                        Agregar
                      </BotonEnvio>
                    </FormAccion>
                  ) : (
                    <button type="button" onClick={() => setAgregandoEn(a.id)} className={BOTON}>
                      + tarea
                    </button>
                  )
                ) : (
                  <FormAccion accion={cambiarActividad} silencioso>
                    <Campos postulacion={postulacion} numero={numero} id={a.id} />
                    <input type="hidden" name="accion" value={a.delChecklist ? (a.no_aplica_en ? 'APLICA' : 'NO_APLICA') : 'QUITAR'} />
                    <BotonEnvio enCurso="…" className={BOTON}>
                      {a.delChecklist ? (a.no_aplica_en ? 'Sí aplica' : 'No aplica') : '✕'}
                    </BotonEnvio>
                  </FormAccion>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {aviso && <p className="mt-2 rounded-lg bg-[var(--rojo-suave)] px-3 py-1.5 text-xs text-[var(--rojo)]">{aviso}</p>}
      <Agregar postulacion={postulacion} numero={numero} />
    </div>
  );
}

function Campos({ postulacion, numero, id }: { postulacion: string; numero: number; id: number }) {
  return (
    <>
      <input type="hidden" name="postulacion" value={postulacion} />
      <input type="hidden" name="numero" value={numero} />
      <input type="hidden" name="id" value={id} />
    </>
  );
}

function Agregar({ postulacion, numero }: { postulacion: string; numero: number }) {
  return (
    <FormAccion accion={nuevaTareaChecklist} className="mt-3 flex flex-wrap gap-2">
      <input type="hidden" name="postulacion" value={postulacion} />
      <input type="hidden" name="numero" value={numero} />
      <input
        name="nombre"
        required
        maxLength={200}
        placeholder="Agregar una tarea a este paso…"
        className="min-w-48 flex-1 rounded-lg border border-[var(--borde)] bg-white px-4 py-1.5 text-sm outline-none focus:border-[var(--acento)]"
      />
      <BotonEnvio enCurso="Agregando…" className="rounded-lg bg-[var(--marino)] px-4 py-1.5 text-sm font-medium text-white hover:bg-[var(--marino-2)]">
        Agregar
      </BotonEnvio>
    </FormAccion>
  );
}
