'use client';

import { useRef, useState } from 'react';

const ACEPTA = '.pdf,.docx,.xlsx,.md,.txt,.jpg,.jpeg,.png';
const EXT = ['pdf', 'docx', 'xlsx', 'jpg', 'jpeg', 'png'];

/** Zona para soltar archivos o elegirlos con un botón. Los archivos viajan en el formulario con el nombre dado. */
export function ZonaArchivos({ nombre, titulo, ayuda, compacta, lado, subtitulo, alCambiar }: { nombre: string; titulo: string; ayuda?: string; compacta?: boolean; lado?: 'concurso' | 'propuesta'; subtitulo?: string; alCambiar?: (n: number) => void }) {
  const entrada = useRef<HTMLInputElement>(null);
  const [archivos, setArchivos] = useState<File[]>([]);
  const [encima, setEncima] = useState(false);
  const [aviso, setAviso] = useState('');

  const aplicar = (lista: File[]) => {
    if (!entrada.current) return;
    const dt = new DataTransfer();
    lista.forEach((f) => dt.items.add(f));
    entrada.current.files = dt.files;
    setArchivos(lista);
    alCambiar?.(lista.length);
  };
  const agregar = (nuevos: File[]) => {
    const validos = nuevos.filter((f) => EXT.includes(f.name.split('.').pop()?.toLowerCase() ?? ''));
    const rechazados = nuevos.length - validos.length;
    setAviso(rechazados ? `${rechazados} archivo(s) omitido(s): solo PDF, DOCX, XLSX, JPG o PNG.` : '');
    const vistos = new Set(archivos.map((f) => `${f.name}:${f.size}`));
    aplicar([...archivos, ...validos.filter((f) => !vistos.has(`${f.name}:${f.size}`))]);
  };
  const kb = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

  return (
    <div className="min-w-0 text-sm">
      <div className="mb-2 flex flex-wrap items-center gap-x-2">
        {lado && <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: lado === 'concurso' ? 'var(--marino)' : 'var(--acento)' }} />}
        <span className="text-base font-semibold text-[var(--marino)]">{titulo}</span>
        {subtitulo && <span className="basis-full pl-[18px] text-xs text-[var(--suave)]">{subtitulo}</span>}
      </div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setEncima(true);
        }}
        onDragLeave={() => setEncima(false)}
        onDrop={(e) => {
          e.preventDefault();
          setEncima(false);
          agregar([...e.dataTransfer.files]);
        }}
        className={`flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 text-center transition-colors ${compacta ? 'py-4' : 'py-8'} ${
          encima ? 'border-[var(--acento)] bg-[var(--acento-suave)]' : lado === 'concurso' ? 'border-[var(--marino)]/25 bg-[#EAF0F8]' : lado === 'propuesta' ? 'border-[var(--acento)]/50 bg-[var(--acento-suave)]' : 'border-[var(--borde)] bg-[var(--fondo)]'
        }`}
      >
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--acento)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 16V4m0 0L7 9m5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
        </svg>
        <div className="text-[var(--suave)]">{encima ? 'Suelte los archivos aquí' : 'Arrastre los archivos aquí o'}</div>
        <button type="button" onClick={() => entrada.current?.click()} className="rounded-lg border border-[var(--acento)] bg-white px-4 py-1.5 font-medium text-[var(--acento)] hover:bg-[var(--acento-suave)]">
          Elegir archivos
        </button>
        {ayuda && <div className="text-xs text-[var(--suave)]">{ayuda}</div>}
        <input ref={entrada} name={nombre} type="file" multiple accept={ACEPTA} className="hidden" onChange={(e) => agregar([...(e.target.files ?? [])])} />
      </div>
      {aviso && <div className="mt-1 text-xs text-[var(--ambar)]">{aviso}</div>}
      {archivos.length > 0 && (
        <ul className="mt-2 space-y-1">
          {archivos.map((f, i) => (
            <li key={`${f.name}:${f.size}`} className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-[var(--borde)] bg-white px-3 py-1.5">
              <span className="min-w-0 truncate" title={f.name}>{f.name}</span>
              <span className="flex shrink-0 items-center gap-3 text-xs text-[var(--suave)]">
                {kb(f.size)}
                <button type="button" aria-label={`Quitar ${f.name}`} onClick={() => aplicar(archivos.filter((_, j) => j !== i))} className="text-[var(--rojo)]">
                  Quitar
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
