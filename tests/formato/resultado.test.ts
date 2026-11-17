import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { accion, ErrorDeUso, errorDeUso, esControlDeNext, mensajeDeZod } from '@/core/resultado';

describe('resultado de una acción', () => {
  it('devuelve ok cuando el cuerpo termina', async () => {
    expect(await accion(() => {})).toEqual({ ok: true });
    expect(await accion(() => {}, 'Guardado')).toEqual({ ok: true, mensaje: 'Guardado' });
  });

  it('devuelve el texto de un error de uso tal cual', async () => {
    const r = await accion(() => errorDeUso('Elija el archivo Excel de la cartera.', 'excel'));
    expect(r).toEqual({ ok: false, mensaje: 'Elija el archivo Excel de la cartera.', campo: 'excel' });
  });

  it('traduce el error de Zod nombrando el campo', async () => {
    const esquema = z.object({ valor_referencial: z.number(), nomenclatura: z.string().max(5) });
    const r = await accion(() => {
      esquema.parse({ nomenclatura: 'demasiado largo' });
    });
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.mensaje).toBe('Falta el valor referencial.');
    expect(r.ok === false && r.campo).toBe('valor_referencial');
  });

  it('nombra el campo cuando el texto pasa del máximo', () => {
    const e = (() => {
      try {
        z.object({ nomenclatura: z.string().max(5) }).parse({ nomenclatura: 'demasiado largo' });
        throw new Error('no lanzó');
      } catch (x) {
        return x as z.ZodError;
      }
    })();
    expect(mensajeDeZod(e)).toEqual({ mensaje: 'La nomenclatura: el texto es demasiado largo.', campo: 'nomenclatura' });
  });

  it('respeta el mensaje que escribió quien definió el esquema', async () => {
    const r = await accion(() => {
      z.object({ linea: z.string().min(1, 'Elija una línea') }).parse({ linea: '' });
    });
    expect(r.ok === false && r.mensaje).toBe('Elija una línea');
  });

  it('registra el error inesperado y devuelve una referencia', async () => {
    const espia = vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await accion(() => {
      throw new Error('SQLITE_CONSTRAINT: FOREIGN KEY failed');
    });
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.mensaje).toMatch(/^No se pudo completar la operación \([A-Z0-9]{5}\): SQLITE_CONSTRAINT/);
    expect(espia).toHaveBeenCalledOnce();
    espia.mockRestore();
  });

  it('deja pasar el redirect de Next.js', async () => {
    const salto = Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;replace;/convocatorias;307;' });
    expect(esControlDeNext(salto)).toBe(true);
    await expect(
      accion(() => {
        throw salto;
      }),
    ).rejects.toBe(salto);
  });

  it('no confunde un error normal con el control de Next.js', () => {
    expect(esControlDeNext(new Error('cualquier cosa'))).toBe(false);
    expect(esControlDeNext(new ErrorDeUso('falta el monto'))).toBe(false);
  });
});
