'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ZonaArchivos } from './ZonaArchivos';

interface Estado {
  trabajo: { tipo: string; detalle: string; terminado: boolean; error: string | null } | null;
  documentos: { total: number; procesando: number };
  corrida: { id: string; estado: string; etapa: string | null; progreso: string | null } | null;
}

/** Muestra el avance del trabajo en segundo plano y refresca la pantalla cuando termina. */
export function Proceso({ revision }: { revision: string }) {
  const router = useRouter();
  const [e, setE] = useState<Estado | null>(null);
  useEffect(() => {
    let vivo = true;
    let ultimoActivo = false;
    const tick = async () => {
      try {
        const r = await fetch(`/api/qc/revisiones/${revision}/estado`, { cache: 'no-store' });
        if (!r.ok) return;
        const d: Estado = await r.json();
        if (!vivo) return;
        setE(d);
        const activo = !!d.trabajo && !d.trabajo.terminado;
        if (ultimoActivo && !activo) router.refresh();
        ultimoActivo = activo;
      } catch {
        /* sin conexión: se reintenta */
      }
    };
    void tick();
    const h = setInterval(tick, 1500);
    return () => {
      vivo = false;
      clearInterval(h);
    };
  }, [revision, router]);

  const t = e?.trabajo;
  if (!t) return null;
  return (
    <div className="panel mb-4 flex items-center gap-3 px-4 py-3 text-sm" style={t.error ? { borderColor: 'var(--rojo)', background: 'var(--rojo-suave)' } : undefined}>
      {!t.terminado && <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-[var(--acento)] border-t-transparent" />}
      <div>
        <strong>{t.error ? 'El proceso se detuvo' : t.terminado ? 'Proceso terminado' : 'Procesando…'}</strong>{' '}
        <span className="text-[var(--suave)]">{t.error ?? t.detalle}</span>
      </div>
    </div>
  );
}

/** Botón que lanza una acción de segundo plano. */
export function BotonAccion({ revision, accion, texto, reanudar, deshabilitado }: { revision: string; accion: 'leer' | 'requisitos' | 'analisis' | 'completo'; texto: string; reanudar?: string; deshabilitado?: boolean }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  return (
    <span>
      <button
        type="button"
        disabled={deshabilitado || enviando}
        className="rounded-lg bg-[var(--marino)] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        onClick={async () => {
          setEnviando(true);
          setError('');
          const r = await fetch(`/api/qc/revisiones/${revision}/accion`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accion, reanudar }) });
          setEnviando(false);
          if (!r.ok) setError((await r.json().catch(() => ({}))).error ?? 'No se pudo iniciar');
          else router.refresh();
        }}
      >
        {texto}
      </button>
      {error && <span className="ml-3 text-sm text-[var(--rojo)]">{error}</span>}
    </span>
  );
}

/** Subida de archivos a una revisión existente. */
export function SubirArchivos({ revision }: { revision: string }) {
  const router = useRouter();
  const [clave, setClave] = useState(0);
  const [msg, setMsg] = useState('');
  const [enviando, setEnviando] = useState(false);
  return (
    <form
      key={clave}
      className="flex flex-wrap items-end gap-3"
      onSubmit={async (ev) => {
        ev.preventDefault();
        const formulario = ev.currentTarget;
        const fd = new FormData(formulario);
        setEnviando(true);
        setMsg('');
        const r = await fetch(`/api/qc/revisiones/${revision}/archivos`, { method: 'POST', body: fd });
        setEnviando(false);
        const d = await r.json().catch(() => ({}));
        const malos = (d.archivos ?? []).filter((a: { ok: boolean }) => !a.ok) as { nombre: string; error?: string; duplicado_de?: string }[];
        setMsg(malos.length ? malos.map((m) => `${m.nombre}: ${m.error ?? 'duplicado'}`).join(' · ') : r.ok ? 'Archivos cargados.' : (d.error ?? 'Error'));
        void formulario;
        if (r.ok) {
          setClave((k) => k + 1);
          router.push(`/control-calidad/${revision}?t=resultados`);
        }
        router.refresh();
      }}
    >
      <div className="grid w-full gap-4 sm:grid-cols-2">
        <ZonaArchivos compacta nombre="bases" titulo="Documentos del concurso" ayuda="Bases, absolución de consultas, anexos." />
        <ZonaArchivos compacta nombre="expediente" titulo="Nuestra propuesta" ayuda="Propuesta técnica y económica." />
      </div>
      <button disabled={enviando} className="rounded-lg border border-[var(--borde)] bg-white px-4 py-2 text-sm font-medium disabled:opacity-50">
        {enviando ? 'Cargando…' : 'Cargar y analizar'}
      </button>
      {msg && <span className="text-sm text-[var(--suave)]">{msg}</span>}
    </form>
  );
}

/** Formulario de nueva revisión. */
export function FormularioNueva({ postulaciones, inicial }: { postulaciones: { id: string; titulo: string }[]; inicial?: string }) {
  const router = useRouter();
  const [nBases, setNBases] = useState(0);
  const [nProp, setNProp] = useState(0);
  const listo = nBases > 0 && nProp > 0;
  const [msg, setMsg] = useState('');
  const [enviando, setEnviando] = useState(false);
  return (
    <form
      className="panel grid gap-4 p-6 sm:grid-cols-2"
      onSubmit={async (ev) => {
        ev.preventDefault();
        setEnviando(true);
        setMsg('');
        let r: Response;
        try {
          r = await fetch('/api/qc/revisiones', { method: 'POST', body: new FormData(ev.currentTarget) });
        } catch (e) {
          setEnviando(false);
          setMsg(`No se pudo enviar los archivos al servidor (${e instanceof Error ? e.message : 'sin conexión'}). Compruebe que la plataforma sigue en marcha.`);
          return;
        }
        const d = await r.json().catch(() => ({}));
        if (!r.ok) {
          setEnviando(false);
          setMsg(d.error ?? `El servidor respondió con error ${r.status}${r.status === 401 ? ': la sesión venció, vuelva a ingresar' : ''}.`);
          return;
        }
        router.push(`/control-calidad/${d.id}?t=resultados`);
      }}
    >
      <Campo nombre="nombre" texto="Nombre del concurso" requerido />
      <label className="text-sm">
        Propuesta vinculada (opcional)
        <select name="postulacion" defaultValue={inicial ?? ''} className="mt-1 w-full rounded-lg border border-[var(--borde)] px-3 py-2">
          <option value="">Ninguna</option>
          {postulaciones.map((p) => (
            <option key={p.id} value={p.id}>
              {p.titulo}
            </option>
          ))}
        </select>
      </label>
      <Campo nombre="cliente" texto="Cliente" />
      <Campo nombre="entidad" texto="Entidad convocante" />
      <label className="text-sm">
        Objeto
        <select name="objeto" defaultValue="consultoria" className="mt-1 w-full rounded-lg border border-[var(--borde)] px-3 py-2">
          <option value="bienes">Bienes</option>
          <option value="servicios">Servicios</option>
          <option value="consultoria">Consultoría</option>
          <option value="obras">Obras</option>
        </select>
      </label>
      <Campo nombre="fecha_presentacion" texto="Fecha de presentación" tipo="date" />
      <div className="grid items-stretch gap-4 sm:col-span-2 md:grid-cols-[minmax(0,1fr)_7rem_minmax(0,1fr)]">
        <ZonaArchivos lado="concurso" nombre="bases" titulo="Documentos del concurso" subtitulo="Contra lo que se compara" ayuda="Bases integradas, absolución de consultas, anexos y formatos." alCambiar={setNBases} />
        <div className="flex flex-row items-center justify-center gap-2 md:flex-col" aria-hidden>
          <span className={`hidden h-full min-h-6 w-px flex-1 md:block ${listo ? 'bg-[var(--cian)]' : 'bg-[var(--borde)]'}`} />
          <span
            className={`flex h-12 w-12 items-center justify-center rounded-full border-2 text-lg transition-all duration-300 ${
              listo ? 'border-[var(--cian)] bg-[var(--marino)] text-[var(--cian)] shadow-[0_0_0_6px_rgba(63,208,240,0.18)]' : 'border-[var(--borde)] bg-white text-[var(--gris)]'
            }`}
          >
            ⇄
          </span>
          <span className={`text-center text-xs ${listo ? 'font-semibold text-[var(--marino)]' : 'text-[var(--suave)]'}`}>{listo ? 'Listo para comparar' : 'Se comparan'}</span>
          <span className={`hidden h-full min-h-6 w-px flex-1 md:block ${listo ? 'bg-[var(--cian)]' : 'bg-[var(--borde)]'}`} />
        </div>
        <ZonaArchivos lado="propuesta" nombre="expediente" titulo="Nuestra propuesta" subtitulo="Técnica y económica juntas" ayuda="Con todos sus documentos de sustento." alCambiar={setNProp} />
      </div>
      <div className="sm:col-span-2 flex items-center gap-3">
        <button disabled={enviando} className="rounded-lg bg-[var(--marino)] px-5 py-2 text-sm font-medium text-white disabled:opacity-50">
          {enviando ? 'Cargando…' : 'Cargar y analizar'}
        </button>
        {msg && <span className="text-sm text-[var(--rojo)]">{msg}</span>}
      </div>
    </form>
  );
}

function Campo({ nombre, texto, tipo = 'text', requerido }: { nombre: string; texto: string; tipo?: string; requerido?: boolean }) {
  return (
    <label className="text-sm">
      {texto}
      <input name={nombre} type={tipo} required={requerido} className="mt-1 w-full rounded-lg border border-[var(--borde)] px-3 py-2" />
    </label>
  );
}
