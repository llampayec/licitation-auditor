import { redirect } from 'next/navigation';

/** La verificación pasó a ser una pestaña de la ficha; los enlaces viejos siguen llegando. */
export default async function Verificacion({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/repositorio/profesionales/${id}?t=verificacion`);
}
