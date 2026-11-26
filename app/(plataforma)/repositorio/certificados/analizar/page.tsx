import { AnalizarCertificado } from '@/components/repositorio/AnalizarCertificado';
import { Volver } from '@/components/repositorio/ui';

export const dynamic = 'force-dynamic';

export default function Analizar() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Volver href="/repositorio#personal">Repositorio</Volver>
      <header>
        <h1 className="text-2xl font-semibold leading-tight text-[var(--marino)]">Analizar un certificado</h1>
        <p className="mt-1 text-sm text-[var(--suave)]">
          Para el papel que acaba de llegar y todavía no está en el repositorio. Dice qué leyó y dónde lo leyó, busca a
          la persona y la obra, y señala lo que impediría acreditarlo. Archivarlo es un paso aparte.
        </p>
      </header>
      <AnalizarCertificado />
    </div>
  );
}
