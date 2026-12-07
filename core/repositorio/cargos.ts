/**
 * El cargo del personal clave, deducido de su especialidad.
 *
 * El orden importa: gana el primer patrón que calza, así que lo específico va antes que lo general.
 * «Supervisor especialista en suelos» es un especialista en suelos, no un jefe de supervisión, y
 * «Especialista en calidad (puentes)» es de calidad, no de estructuras.
 */
export const CARGOS: { nombre: string; patron: RegExp }[] = [
  { nombre: 'Calidad', patron: /calidad/i },
  { nombre: 'Arquitectura', patron: /arquitect/i },
  { nombre: 'Instalaciones sanitarias', patron: /sanitari/i },
  { nombre: 'Instalaciones eléctricas', patron: /el[eé]ctric/i },
  { nombre: 'Instalaciones mecánicas', patron: /mec[aá]nic/i },
  { nombre: 'Comunicaciones', patron: /comunicaci/i },
  { nombre: 'Equipamiento y mobiliario', patron: /equipamiento/i },
  { nombre: 'Estructuras y puentes', patron: /estructura|puente/i },
  { nombre: 'Suelos y pavimentos', patron: /suelo|pavimento/i },
  { nombre: 'Hidráulica e hidrología', patron: /hidr[aá]ul|hidrolog/i },
  { nombre: 'Topografía', patron: /topograf/i },
  { nombre: 'Planeamiento, metrados y costos', patron: /planeamiento|metrado|costo|presupuesto/i },
  { nombre: 'Seguridad y salud en el trabajo', patron: /seguridad/i },
  { nombre: 'Ambiental', patron: /ambient/i },
  { nombre: 'Social', patron: /social/i },
  { nombre: 'Arqueología', patron: /arqueolog/i },
  { nombre: 'Supervisor o jefe de supervisión', patron: /supervisor|jefe/i },
];

export const OTROS_CARGOS = 'Otros cargos';

export const cargoDe = (especialidad: string | null) => CARGOS.find((c) => c.patron.test(especialidad ?? ''))?.nombre ?? OTROS_CARGOS;

/** Los cargos en el orden de la lista, y «Otros cargos» al final. */
export const ORDEN_CARGOS = [...CARGOS.map((c) => c.nombre), OTROS_CARGOS];
