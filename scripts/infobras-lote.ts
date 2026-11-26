/**
 * Busca en Infobras, por lote, las obras que todavía nadie contrastó, y deja los candidatos
 * esperando confirmación.
 *
 * El contraste contra el registro público es lo único que responde a lo que el Tribunal corrobora,
 * y no se hacía nunca por una razón práctica: buscar cuarenta obras a mano, una por una, con un
 * buscador que devuelve cinco resultados por término y exige elegir, es media jornada. Esto hace
 * la parte mecánica —preguntar y traer el detalle— y deja intacta la que no debe automatizarse:
 * decir cuál de los candidatos es la obra. Eso lo confirma una persona, con su nombre y la fecha.
 *
 * Tres cosas aprendidas probando el portal en vivo, que explican por qué está escrito así:
 *
 *  - El buscador hace coincidencia **literal** sobre el nombre oficial. Preguntar con la frase
 *    entera devuelve cero casi siempre, porque el certificado y el registro nunca escriben la obra
 *    igual. Se pregunta término por término y se juntan los resultados.
 *  - Devuelve **cinco** como máximo. Por eso las palabras genéricas —carretera, puente,
 *    mejoramiento— no sirven de término: entregan cinco obras cualesquiera que las contienen.
 *  - La búsqueda solo llena `Codigo` y `NombreObra`. El CUI, el plazo, la contratista y la entidad
 *    salen del detalle, que hay que pedir obra por obra.
 *
 *   npx tsx scripts/infobras-lote.ts              busca y guarda los candidatos
 *   npx tsx scripts/infobras-lote.ts --sector=COLEGIOS
 *   npx tsx scripts/infobras-lote.ts --todos      incluye las que ya se contrastaron
 */
import { cargarEnv } from '../lib/env';
import { abrirBase } from '../lib/db';
import { guardarCandidatos, type NuevoCandidato } from '../core/repositorio/candidatos';
import { leerSectores } from '../core/cartera/clasificacion';
import { loQueDiceElPapel } from '../core/repositorio/papel';
import { sello } from '../core/repositorio/lecturaIA';

cargarEnv();
const sector = process.argv.find((a) => a.startsWith('--sector='))?.split('=')[1] ?? 'CARRETERA';
const todos = process.argv.includes('--todos');
const db = abrirBase(process.env.DATABASE_PATH ?? './data/licitation-auditor.db');

const BASE = 'https://infobras.contraloria.gob.pe';
const CABECERAS = { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' };

/**
 * Palabras que están en el nombre de media obra pública del país.
 *
 * No se descartan por comunes sino por el tope de cinco: preguntar «carretera» devuelve cinco
 * obras cualesquiera, y ninguna tiene por qué ser la nuestra.
 */
const GENERICAS = new Set(
  ('obra obras proyecto servicio servicios mejoramiento creacion construccion rehabilitacion ampliacion ' +
   'instalacion reconstruccion carretera camino vial puente puentes tramo tramos distrito provincia ' +
   'departamento region supervision consorcio paquete sector centro poblado nuevo nueva saldo accesos ' +
   'contrato descentralizado segundo periodo gobierno regional nivel base asfalto ejecucion total ' +
   'longitud incluido nuevas paso desnivel frontera subtramo provincias').split(' '),
);

const sinTildes = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '');
const clave = (t: string) => sinTildes(t).toLowerCase();

/** Los términos con que vale la pena preguntar, de más distintivo a menos. */
function terminosDe(...nombres: (string | null)[]): string[] {
  const vistos = new Set<string>();
  const out: { propio: number; largo: number; palabra: string }[] = [];
  for (const n of nombres) {
    if (!n) continue;
    for (const w of n.split(/[^\p{L}\p{N}]+/u)) {
      const k = clave(w);
      if (w.length < 4 || GENERICAS.has(k) || vistos.has(k) || /^\d+$/.test(k)) continue;
      vistos.add(k);
      out.push({ propio: /^\p{Lu}/u.test(w) ? 0 : 1, largo: -w.length, palabra: w });
    }
  }
  out.sort((a, b) => a.propio - b.propio || a.largo - b.largo);
  return out.slice(0, 4).map((x) => x.palabra);
}

/** Lo que el portal escribe como «9/09/2012 00:00:00», en la forma que guarda la plataforma. */
function fechaIso(t: unknown): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(t ?? '').trim());
  return m ? `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}` : null;
}

interface Hallada { codigo: string; nombre: string }

async function buscar(termino: string): Promise<Hallada[]> {
  const u = `${BASE}/infobrasweb/Mapa/busqueda/obrasnombre?term=${encodeURIComponent(termino)}`;
  const r = await fetch(u, { headers: CABECERAS });
  if (!r.ok) throw new Error(`el portal respondió ${r.status}`);
  const j = (await r.json()) as { Result?: { Codigo?: number; NombreObra?: string }[] };
  return (j.Result ?? [])
    .filter((o) => o.Codigo != null && o.NombreObra)
    .map((o) => ({ codigo: String(o.Codigo), nombre: o.NombreObra! }));
}

async function detalle(codigo: string) {
  const r = await fetch(`${BASE}/InfobrasWeb/Mapa/MapaEstadistico/Obra?codigo=${encodeURIComponent(codigo)}`, { headers: CABECERAS });
  if (!r.ok) return null;
  const j = (await r.json()) as { Result?: Record<string, unknown> };
  const o = j.Result;
  if (!o) return null;
  const txt = (k: string) => (o[k] != null && String(o[k]).trim() ? String(o[k]).trim() : null);
  return {
    cui: txt('CUI'),
    nombre: txt('NombreObra'),
    estado: txt('Estado'),
    fecha_inicio: fechaIso(o.FechaInicio),
    fecha_fin: fechaIso(o.FechaFin),
    contratista: txt('EmpresaContratista'),
    entidad: txt('EntidadNombre'),
    ubicacion: [txt('Departamento'), txt('Provincia'), txt('Distrito')].filter(Boolean).join(' / ') || null,
  };
}

/**
 * Una obra vial no se confunde con un colegio, aunque compartan el topónimo.
 *
 * Sin esto, buscar «Santiago de Chuco» para una carretera proponía tres obras municipales del
 * mismo distrito —un inicial, un colegio, unos rodales—. Proponer eso es peor que no proponer
 * nada: invita a confirmar la equivocada, que es justo lo que el Acuerdo 004-2026 castiga.
 */
const VIAL = /carretera|camino|trocha|v[ií]a\b|vial|puente|pont[oó]n|desnivel|intercambio|autopista|carrozable/i;

async function main() {
  interface Fila {
    id: string;
    objeto: string;
    sectores: string | null;
    nombres: string;
    fuente_id: string | null;
    pagina_desde: number | null;
    pagina_hasta: number | null;
    periodo_desde: string | null;
    periodo_hasta: string | null;
    periodo_origen: string | null;
  }

  const filas = db
    .prepare(
      `SELECT e.id, e.objeto, p.sectores, p.nombres, d.fuente_id, d.pagina_desde, d.pagina_hasta,
              d.periodo_desde, d.periodo_hasta, d.periodo_origen
         FROM rep_experiencias e
         JOIN rep_profesionales p ON p.id = e.profesional_id
         LEFT JOIN rep_documentos d ON d.experiencia_id = e.id
        WHERE ${todos ? '1=1' : 'e.oficial_consultado_en IS NULL'}
        GROUP BY e.id ORDER BY e.id`,
    )
    .all() as Fila[];

  const instruccion = sello();
  const obras = filas
    .filter((f) => leerSectores(f.sectores).includes(sector))
    .map((f) => {
      // El papel trae el nombre oficial casi completo; el repositorio, una abreviatura. Buscar con
      // los dos juntos es lo que encuentra «Chuquicara – Puente Quiroz – Tauca», que el nombre
      // registrado no contiene.
      const papel = f.fuente_id ? loQueDiceElPapel(db, f, instruccion, f.nombres) : null;
      return { id: f.id, objeto: f.objeto, delPapel: papel?.obra ?? null };
    });

  console.log(`${obras.length} obras de ${sector} por contrastar\n`);
  let conPropuesta = 0;
  let total = 0;

  for (const o of obras) {
    const terminos = terminosDe(o.delPapel, o.objeto);
    const vistos = new Map<string, { h: Hallada; parecido: number; termino: string }>();
    for (const t of terminos) {
      let lista: Hallada[] = [];
      try {
        lista = await buscar(t);
      } catch (e) {
        console.log(`   ${o.id}  no se pudo preguntar por «${t}»: ${e instanceof Error ? e.message : e}`);
        continue;
      }
      for (const h of lista) {
        if (vistos.has(h.codigo)) continue;
        const n = clave(h.nombre);
        const aciertos = terminos.filter((q) => n.includes(clave(q))).length;
        vistos.set(h.codigo, { h, parecido: aciertos / terminos.length, termino: t });
      }
    }

    const utiles = [...vistos.values()]
      .filter((c) => c.parecido >= 0.5 && VIAL.test(c.h.nombre))
      .sort((a, b) => b.parecido - a.parecido)
      .slice(0, 3);

    if (!utiles.length) {
      console.log(`   ${o.id}  sin candidatos  [${terminos.join(', ')}]`);
      continue;
    }

    const nuevos: NuevoCandidato[] = [];
    for (const c of utiles) {
      const d = await detalle(c.h.codigo);
      nuevos.push({
        experiencia_id: o.id,
        fuente: 'INFOBRAS',
        codigo: c.h.codigo,
        cui: d?.cui ?? null,
        snip: null,
        nombre: d?.nombre ?? c.h.nombre,
        entidad: d?.entidad ?? null,
        estado: d?.estado ?? null,
        fecha_inicio: d?.fecha_inicio ?? null,
        fecha_fin: d?.fecha_fin ?? null,
        contratista: d?.contratista ?? null,
        ubicacion: d?.ubicacion ?? null,
        parecido: c.parecido,
        termino: c.termino,
      });
    }
    guardarCandidatos(db, o.id, 'INFOBRAS', nuevos);
    conPropuesta++;
    total += nuevos.length;
    console.log(`   ${o.id}  ${nuevos.length} propuesta(s)`);
    for (const n of nuevos) {
      console.log(`        ${n.nombre.slice(0, 66)}`);
      console.log(`        CUI ${n.cui ?? '—'} · ${n.estado ?? 'sin estado'} · ${n.fecha_inicio ?? '—'} a ${n.fecha_fin ?? '—'} · ${n.ubicacion ?? ''}`);
    }
  }

  console.log(`\n${conPropuesta} de ${obras.length} obras quedaron con propuesta · ${total} candidatos guardados`);
  console.log('Nadie confirmó nada todavía: eso se hace desde el perfil de cada especialista.');
}

await main();
