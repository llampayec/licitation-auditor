import { redirect } from 'next/navigation';

// «Fichas por leer» pasó a llamarse «Procesos sin actualizar» y se entra desde el Centro (Willy,
// 2026-12-07). La dirección vieja sigue en marcadores y lleva a la nueva.
export default function FichasPorLeer() {
  redirect('/convocatorias/sin-actualizar');
}
