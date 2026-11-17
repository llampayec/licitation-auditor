'use client';

import { createContext, useActionState, useContext, useEffect, useRef } from 'react';
import type { Resultado } from '@/core/resultado';

const Estado = createContext<Resultado | null>(null);

/**
 * Formulario que muestra lo que respondió el servidor. Sin esto, una acción que falla no cambia nada en
 * pantalla: quien guardó se queda sin saber si el dato entró. El mensaje sale al final del formulario,
 * salvo que se coloque un <MensajeAccion /> en otro sitio.
 *
 * React vacía los campos de un formulario cuando su acción termina, también cuando termina mal. Como aquí
 * fallar es normal —un monto mal escrito, una fecha imposible—, lo escrito se devuelve a los campos para
 * que se pueda corregir en vez de volver a llenar la ficha entera.
 */
export function FormAccion({
  accion,
  children,
  className,
  silencioso,
  ...props
}: Omit<React.FormHTMLAttributes<HTMLFormElement>, 'action'> & {
  accion: (form: FormData) => Promise<Resultado>;
  /** No dibuja el mensaje al final: lo coloca quien use <MensajeAccion /> donde quiera. */
  silencioso?: boolean;
}) {
  const formulario = useRef<HTMLFormElement>(null);
  const enviado = useRef<FormData | null>(null);
  const [estado, enviar] = useActionState(async (_previo: Resultado | null, form: FormData) => {
    enviado.current = form;
    return accion(form);
  }, null);

  useEffect(() => {
    if (!estado || estado.ok) return;
    const form = formulario.current;
    const datos = enviado.current;
    if (form && datos) devolverValores(form, datos);
  }, [estado]);

  return (
    <Estado.Provider value={estado}>
      <form {...props} ref={formulario} action={enviar} className={className}>
        {children}
        {!silencioso && <MensajeAccion />}
      </form>
    </Estado.Provider>
  );
}

/** Vuelve a poner en los campos lo que la persona había escrito. */
function devolverValores(form: HTMLFormElement, datos: FormData) {
  for (const campo of Array.from(form.elements)) {
    if (!(campo instanceof HTMLInputElement || campo instanceof HTMLTextAreaElement || campo instanceof HTMLSelectElement)) continue;
    if (!campo.name || campo.type === 'file' || campo.type === 'password' || campo.type === 'submit' || campo.type === 'button') continue;
    const valores = datos.getAll(campo.name).filter((v): v is string => typeof v === 'string');
    if (campo instanceof HTMLInputElement && (campo.type === 'checkbox' || campo.type === 'radio')) {
      campo.checked = valores.includes(campo.value);
      continue;
    }
    const v = valores[0];
    if (v !== undefined) campo.value = v;
  }
}

/** El mensaje del último envío: rojo si falló, verde si el servidor tiene algo que confirmar. */
export function MensajeAccion({ className }: { className?: string }) {
  const estado = useContext(Estado);
  if (!estado) return null;
  if (estado.ok && !estado.mensaje) return null;
  const tono = estado.ok ? 'text-[var(--verde)]' : 'text-[var(--rojo)]';
  return (
    <p role={estado.ok ? 'status' : 'alert'} className={`text-xs ${tono} ${className ?? ''}`}>
      {estado.mensaje}
    </p>
  );
}

/** Si el último envío falló por este campo, para marcarlo en rojo. */
export function useCampoConError(nombre: string): boolean {
  const estado = useContext(Estado);
  return !!estado && !estado.ok && estado.campo === nombre;
}
