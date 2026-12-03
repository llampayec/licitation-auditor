import { configIA, pedir } from '@/core/qc/ia/cliente';
import { Respuesta, type Lector } from './fuentesWeb';

/**
 * El lector de verdad: trae la página por HTTP y le pide al modelo configurado que extraiga las
 * convocatorias. Vive aparte del motor para que las pruebas no necesiten ni red ni modelo.
 */
export function lectorReal(): Lector {
  return {
    async traer(url) {
      const r = await fetch(url, {
        headers: { 'user-agent': 'LICITATION-AUDITOR/1.0 (GBO Ingenieros)', accept: 'text/html,application/xhtml+xml' },
        signal: AbortSignal.timeout(30_000),
      });
      if (!r.ok) throw new Error(`el portal respondió ${r.status}`);
      return await r.text();
    },
    async extraer(datos) {
      const { datos: v } = await pedir(configIA(), 'lector_portal', datos, Respuesta);
      return v;
    },
  };
}
