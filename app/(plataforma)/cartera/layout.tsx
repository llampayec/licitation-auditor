import { PestanasConvocatorias } from '@/components/centro/PestanasConvocatorias';
import { db } from '@/lib/db';
import { ultimaEjecucion } from '@/core/cartera/db/consultas';
import { fechaHora } from '@/components/cartera/ui';

export default function CarteraLayout({ children }: { children: React.ReactNode }) {
  const ultima = ultimaEjecucion(db());
  const demo = process.env.CARTERA_DEMO === '1';
  return (
    <>
      <PestanasConvocatorias />
      <div className={`mb-6 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border px-4 py-2.5 text-sm ${demo ? 'border-transparent bg-[var(--acento-suave)] text-[var(--marino)]' : 'border-transparent bg-white text-[var(--suave)] shadow-sm'}`}>
        {demo ? (
          <span>
            <strong>Demostración</strong> · cronogramas del Excel del 30/10/2026 y estados de los datos abiertos del OECE al 05/11/2026. La revisión diaria automática se activa con el servidor.
          </span>
        ) : ultima ? (
          <span>
            Última revisión automática: {fechaHora(ultima.inicio)} · {ultima.resultado === 'OK' ? 'sin errores' : ultima.resultado} · {ultima.consultados} procesos
            {ultima.cobertura !== null ? ` · cobertura ${Math.round(ultima.cobertura * 100)} %` : ''}
          </span>
        ) : (
          <span>Aún no hay revisiones automáticas registradas.</span>
        )}
      </div>
      {children}
    </>
  );
}
