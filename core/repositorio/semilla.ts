import { existsSync } from 'node:fs';
import path from 'node:path';
import type { DB } from '@/lib/db';
import { crearProceso, procesoPorNomenclatura } from '@/core/cartera/db/repo';
import { crearPostulacion } from '@/core/postulaciones/db/repo';
import { crearDocumento, crearEmpresa, crearExperiencia, crearProfesional, guardarCandidato, registrarFuente } from './repo';

/**
 * Carga inicial del repositorio desde ofertas ya presentadas (docs/repositorio_semilla.json).
 * Es idempotente: si una empresa (por RUC), un profesional (por nombre) o una fuente (por nombre) ya existe, la reutiliza
 * y no duplica sus documentos ni su experiencia.
 */

export interface Semilla {
  fuentes: { clave: string; archivo: string; nombre: string; descripcion?: string; paginas?: number; proceso?: string }[];
  empresas: { clave: string; nombre: string; ruc?: string | null; pais?: string | null; rol?: 'CLIENTE' | 'GBO' | 'SOCIO' | 'OTRO'; representante?: string | null; domicilio?: string | null; notas?: string | null }[];
  profesionales: { clave: string; nombres: string; profesion?: string | null; colegiatura?: string | null; especialidad?: string | null; notas?: string | null }[];
  documentos: { fuente: string; tipo: string; titulo: string; desde?: number; hasta?: number; empresa?: string | null; profesional?: string | null }[];
  experiencias: {
    fuente: string;
    desde?: number;
    hasta?: number;
    objeto: string;
    empresa?: string | null;
    profesional?: string | null;
    contratante?: string | null;
    cargo?: string | null;
    monto?: number | null;
    moneda?: string | null;
    participacion_pct?: number | null;
    fecha_inicio?: string | null;
    fecha_fin?: string | null;
    sustento?: string | null;
    notas?: string | null;
  }[];
  procesos?: { fuente: string; nomenclatura: string; entidad: string; objeto: string; linea: string; cliente?: string; presentacion: string; consorcio: string; observaciones?: string }[];
  candidaturas?: { fuente: string; proceso_like: string; consorcio: string; integrantes: [string, number][] }[];
}

export interface ResultadoSemilla {
  fuentes: number;
  empresas: number;
  profesionales: number;
  documentos: number;
  experiencias: number;
  candidatos: number;
  procesos: number;
  avisos: string[];
}

export function cargarSemilla(db: DB, s: Semilla, carpetaPdfs: string, usuario: string | null): ResultadoSemilla {
  const r: ResultadoSemilla = { fuentes: 0, empresas: 0, profesionales: 0, documentos: 0, experiencias: 0, candidatos: 0, procesos: 0, avisos: [] };
  const fuentes = new Map<string, string | null>();
  const nuevasFuentes = new Set<string>();
  const empresas = new Map<string, string>();
  const profesionales = new Map<string, string>();

  db.transaction(() => {
    for (const f of s.fuentes) {
      const ya = db.prepare('SELECT id FROM rep_fuentes WHERE nombre = ?').get(f.nombre) as { id: string } | undefined;
      if (ya) {
        fuentes.set(f.clave, ya.id);
        continue;
      }
      const origen = path.resolve(carpetaPdfs, f.archivo);
      if (!existsSync(origen)) {
        r.avisos.push(`No encontré ${f.archivo} en ${carpetaPdfs}: los documentos de esa oferta quedan sin enlace al PDF.`);
        fuentes.set(f.clave, null);
        nuevasFuentes.add(f.clave);
        continue;
      }
      fuentes.set(f.clave, registrarFuente(db, origen, f, usuario));
      nuevasFuentes.add(f.clave);
      r.fuentes++;
    }

    for (const e of s.empresas) {
      const ya = (e.ruc ? db.prepare('SELECT id FROM rep_empresas WHERE ruc = ?').get(e.ruc) : db.prepare('SELECT id FROM rep_empresas WHERE nombre = ?').get(e.nombre)) as { id: string } | undefined;
      if (ya) empresas.set(e.clave, ya.id);
      else {
        empresas.set(e.clave, crearEmpresa(db, e, usuario));
        r.empresas++;
      }
    }

    for (const p of s.profesionales) {
      const ya = db.prepare('SELECT id FROM rep_profesionales WHERE nombres = ?').get(p.nombres) as { id: string } | undefined;
      if (ya) profesionales.set(p.clave, ya.id);
      else {
        profesionales.set(p.clave, crearProfesional(db, p, usuario));
        r.profesionales++;
      }
    }

    const emp = (c?: string | null) => (c ? (empresas.get(c) ?? null) : null);
    const prf = (c?: string | null) => (c ? (profesionales.get(c) ?? null) : null);

    // Documentos y experiencia solo para las ofertas que se cargan por primera vez: así no se duplican.
    for (const d of s.documentos) {
      if (!nuevasFuentes.has(d.fuente)) continue;
      crearDocumento(
        db,
        { tipo: d.tipo, titulo: d.titulo, empresa_id: emp(d.empresa), profesional_id: prf(d.profesional), fuente_id: fuentes.get(d.fuente) ?? null, pagina_desde: d.desde ?? null, pagina_hasta: d.hasta ?? d.desde ?? null },
        usuario,
      );
      r.documentos++;
    }

    for (const x of s.experiencias) {
      if (!nuevasFuentes.has(x.fuente)) continue;
      const empresaId = emp(x.empresa);
      const profesionalId = prf(x.profesional);
      if (!empresaId && !profesionalId) {
        r.avisos.push(`Experiencia sin titular: ${x.objeto}`);
        continue;
      }
      const docId = crearDocumento(
        db,
        {
          tipo: empresaId ? 'Contrato' : (x.sustento ?? 'Certificado de trabajo').replace(/ y conformidad$/, ''),
          titulo: `${x.sustento ?? 'Sustento'} · ${x.contratante ?? x.objeto}`.slice(0, 200),
          empresa_id: empresaId,
          profesional_id: profesionalId,
          fuente_id: fuentes.get(x.fuente) ?? null,
          pagina_desde: x.desde ?? null,
          pagina_hasta: x.hasta ?? x.desde ?? null,
        },
        usuario,
      );
      r.documentos++;
      crearExperiencia(
        db,
        {
          empresa_id: empresaId,
          profesional_id: profesionalId,
          contratante: x.contratante ?? null,
          objeto: x.objeto,
          cargo: x.cargo ?? null,
          monto: x.monto ?? null,
          moneda: x.moneda ?? 'PEN',
          participacion_pct: x.participacion_pct ?? null,
          fecha_inicio: x.fecha_inicio ?? null,
          fecha_fin: x.fecha_fin ?? null,
          sustento: x.sustento ?? null,
          documento_id: docId,
          notas: x.notas ?? null,
        },
        usuario,
      );
      r.experiencias++;
    }

    // Las convocatorias de las ofertas entran a la cartera como presentadas, con su plan cerrado.
    for (const p of s.procesos ?? []) {
      const marca = `Oferta presentada por ${p.consorcio}`;
      const previo = procesoPorNomenclatura(db, p.nomenclatura);
      if (previo?.observaciones?.includes(marca)) continue;
      const nota = [marca, p.observaciones].filter(Boolean).join('. ');
      let id: string;
      if (previo) {
        id = previo.id;
        db.prepare(`UPDATE procesos SET decision = 'PRESENTADO', observaciones = CASE WHEN observaciones IS NULL THEN ? ELSE ? || char(10) || observaciones END, actualizado_en = ? WHERE id = ?`).run(
          nota,
          nota,
          new Date().toISOString(),
          id,
        );
      } else {
        id = crearProceso(
          db,
          { nomenclatura: p.nomenclatura, origen: 'MANUAL', entidad: p.entidad, objeto: p.objeto, linea: p.linea, cliente: p.cliente ?? null, decision: 'PRESENTADO', observaciones: nota, moneda: 'PEN' },
          usuario ?? 'sistema',
        );
      }
      // La fecha de presentación del cronograma (Excel o SEACE) prevalece; la de la oferta solo si no hay otra.
      if (!db.prepare(`SELECT 1 FROM hitos WHERE proceso_id = ? AND tipo = 'PRESENTACION'`).get(id))
        db.prepare(`INSERT INTO hitos (proceso_id, tipo, fecha, fuente, estado_dato, autor) VALUES (?, 'PRESENTACION', ?, 'MANUAL', 'MANUAL', ?)`).run(id, p.presentacion, usuario ?? 'sistema');
      const post = crearPostulacion(db, id, { cliente_postor: p.consorcio });
      db.prepare(`UPDATE postulaciones SET situacion = 'PRESENTADA', cliente_postor = COALESCE(cliente_postor, ?), decidida_en = COALESCE(decidida_en, ?) WHERE id = ?`).run(
        p.consorcio,
        `${p.presentacion}T12:00:00.000Z`,
        post.id,
      );
      db.prepare(`UPDATE pasos_postulacion SET estado = 'TERMINADO', fin = COALESCE(fin, ?), origen_fin = COALESCE(origen_fin, 'RECONSTRUIDO') WHERE postulacion_id = ? AND numero <= 6`).run(
        `${p.presentacion}T17:00:00.000Z`,
        post.id,
      );
      r.procesos++;
    }

    // Si la convocatoria ya está en la cartera, deja registrados los integrantes del consorcio como candidatos.
    for (const c of s.candidaturas ?? []) {
      const proc = db.prepare('SELECT id FROM procesos WHERE nomenclatura LIKE ? ORDER BY id DESC').get(c.proceso_like) as { id: string } | undefined;
      if (!proc) continue;
      // Quienes figuraban como posibles socios y no entraron al consorcio presentado quedan descartados.
      const dentro = c.integrantes.map(([clave]) => emp(clave)).filter(Boolean) as string[];
      db.prepare(
        `UPDATE candidatos_postor SET estado = 'DESCARTADO', nota = 'No integró el consorcio presentado' WHERE proceso_id = ? AND empresa_id NOT IN (${dentro.map(() => '?').join(',') || "''"})`,
      ).run(proc.id, ...dentro);
      for (const [clave, pct] of c.integrantes) {
        const id = emp(clave);
        if (!id) continue;
        guardarCandidato(db, proc.id, id, pct, 'CONFIRMADO', usuario, c.consorcio);
        r.candidatos++;
      }
    }
  })();

  return r;
}
