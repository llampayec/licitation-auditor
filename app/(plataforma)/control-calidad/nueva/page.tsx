import Link from 'next/link';
import { db } from '@/lib/db';
import { FormularioNueva } from '@/components/qc/Proceso';

export const dynamic = 'force-dynamic';

export default async function Nueva({ searchParams }: { searchParams: Promise<{ postulacion?: string }> }) {
  const sp = await searchParams;
  const filas = db()
    .prepare(`SELECT p.id, COALESCE(pr.nomenclatura, pr.id) AS nom, pr.entidad FROM postulaciones p JOIN procesos pr ON pr.id = p.proceso_id ORDER BY p.id DESC LIMIT 200`)
    .all() as { id: string; nom: string; entidad: string | null }[];
  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/control-calidad" className="text-sm text-[var(--acento)]">
        ← Control de calidad
      </Link>
      <h1 className="mb-4 mt-2 text-2xl font-semibold text-[var(--marino)]">Nueva revisión</h1>
      <FormularioNueva inicial={sp.postulacion} postulaciones={filas.map((f) => ({ id: f.id, titulo: `${f.nom}${f.entidad ? ` — ${f.entidad}` : ''}` }))} />
      <p className="mt-3 text-sm text-[var(--suave)]">Formatos admitidos: PDF, DOCX, XLSX, JPG y PNG. Los escaneos se leen con reconocimiento de texto (Tesseract).</p>
    </div>
  );
}
