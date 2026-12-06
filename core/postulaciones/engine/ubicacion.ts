/**
 * De dónde es una convocatoria.
 *
 * El umbral de GBO separa Lima del resto del país, así que sin esto no hay umbral que aplicar. El
 * dato existe en el registro OCDS pero no en la respuesta de /search, que es la que usa el barrido:
 * viaja en `parties[].address`, y sólo en la parte que convoca. Los postores aparecen en el mismo
 * arreglo sin dirección, de modo que tomar el primer elemento devuelve cualquier cosa; hay que
 * elegir por rol.
 *
 * Cuidado con los nombres de los campos, porque no dicen lo que parecen (verificado contra cinco
 * registros el 2026-12-04):
 *
 *     locality    distrito        IRAZOLA, HUACLLAN, CORTEGANA
 *     region      PROVINCIA       PADRE ABAD, AIJA, CELENDIN
 *     department  departamento    UCAYALI, ANCASH, CAJAMARCA
 *
 * El que corresponde a lo que GBO llama «región» —las veinticinco divisiones de primer nivel, donde
 * «región Lima» es una de ellas— es `department`. Usar `region` devuelve la provincia, y entonces
 * una municipalidad de Huaura o Cañete queda fuera de Lima cuando el criterio de GBO la incluye.
 * Por eso no hay respaldo a `region`: antes nulo que una provincia haciéndose pasar por región.
 *
 * Lo que se obtiene es el departamento de la ENTIDAD, no el de la obra. El registro no publica el
 * segundo. Para un gobierno regional coinciden; para un ministerio o un programa nacional, no:
 * todos están domiciliados en Lima. Al 2026-12-04 eso afecta a 15 de 1 304 convocatorias, y a una
 * sola por debajo del umbral. Queda anotado en docs/criterio/evidencia.md como pregunta para GBO.
 */
import type { OcdsCompiledRelease, OcdsParty } from '@/core/cartera/ocds/client';

/** Normaliza a mayúsculas sin tildes ni espacios sobrantes, que es como las compara el criterio. */
export function normalizarLugar(v: string | null | undefined): string | null {
  if (!v) return null;
  const limpio = v
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
  return limpio || null;
}

/** La parte que convoca: `procuringEntity`, y `buyer` si aquélla no está. Nunca por posición. */
export function convocante(c: OcdsCompiledRelease): OcdsParty | null {
  const partes = c.parties ?? [];
  const porRol = (rol: string) => partes.find((p) => (p.roles ?? []).includes(rol) && p.address);
  return porRol('procuringEntity') ?? porRol('buyer') ?? null;
}

export interface Lugar {
  departamento: string | null;
  provincia: string | null;
  distrito: string | null;
}

/** Los tres niveles de quien convoca, cada uno en su sitio. Para mostrar y para depurar. */
export function lugarDeConvocante(c: OcdsCompiledRelease): Lugar {
  const a = convocante(c)?.address;
  return {
    departamento: normalizarLugar(a?.department),
    provincia: normalizarLugar(a?.region),
    distrito: normalizarLugar(a?.locality),
  };
}

/**
 * El departamento de quien convoca, que es lo que el umbral compara.
 *
 * Se llama «departamento» y no «región» a propósito: el campo del OCDS que se llama `region` es la
 * provincia, y confundirlos es exactamente el error que esto evita.
 */
export function departamentoDeConvocante(c: OcdsCompiledRelease): string | null {
  return lugarDeConvocante(c).departamento;
}
