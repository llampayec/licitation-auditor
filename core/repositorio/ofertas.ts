import type { Fuente } from './repo';

/**
 * Una oferta presentada, leída de su fuente para mostrarla como documento: el código del concurso
 * en la portada, la entidad como título, y el postor, la obra y la fecha por separado.
 *
 * La fuente guarda todo en dos textos libres («Oferta técnica · CP 04-2026 Gobierno Regional de
 * Áncash» y una descripción de frases). Lo que no se pueda separar se muestra entero, y la fecha
 * que no figura se dice: «Fecha por confirmar».
 */
export interface Oferta {
  id: string;
  codigo: string | null;
  entidad: string;
  postor: string | null;
  objeto: string | null;
  /** dd/mm/aaaa, como la escribe la descripción. */
  fecha: string | null;
  paginas: number | null;
}

export function leerOferta(f: Fuente): Oferta {
  const nombre = f.nombre.includes(' · ') ? f.nombre.split(' · ').slice(1).join(' · ') : f.nombre;
  const m = nombre.match(/^([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ.]*\s+[\d][\d-]*)\s*(.*)$/);
  const codigo = m ? m[1]! : null;
  const entidad = (m ? m[2]! : nombre).trim() || nombre;

  // Una frase termina en punto seguido de mayúscula: así «XDY S.A.C. 20 %» no se corta en dos.
  const frases = (f.descripcion ?? '')
    .split(/\.\s+(?=[A-ZÁÉÍÓÚÑ¿])/)
    .map((x) => x.trim().replace(/\.$/, ''))
    .filter(Boolean);
  const fecha = frases.map((x) => x.match(/Presentada el (\d{2}\/\d{2}\/\d{4})/)?.[1]).find(Boolean) ?? null;
  const resto = frases.filter((x) => !/^Presentada el /.test(x));
  const [postor, ...obra] = resto;

  return {
    id: f.id,
    codigo,
    entidad,
    postor: obra.length ? postor! : null,
    objeto: obra.length ? obra.join('. ') : (postor ?? null),
    fecha,
    paginas: f.paginas,
  };
}

/** De la más reciente a la más antigua; las de fecha desconocida, al final. */
export function ordenarOfertas(ofertas: Oferta[]): Oferta[] {
  const clave = (o: Oferta) => (o.fecha ? o.fecha.split('/').reverse().join('-') : '');
  return [...ofertas].sort((a, b) => clave(b).localeCompare(clave(a)));
}
