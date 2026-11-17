import { requerirSesion } from '@/auth';
import { db } from '@/lib/db';
import { generarExcelPlantel } from '@/core/plantel/excel';

/** Baja el plantel como Excel: el equipo con sus contactos y los papeles que hay que juntar. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const s = await requerirSesion();
  if (!s) return new Response('Sesión vencida', { status: 401 });
  const { id } = await ctx.params;
  try {
    const { archivo, nombre } = await generarExcelPlantel(db(), id);
    return new Response(new Uint8Array(archivo), {
      headers: {
        'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'content-disposition': `attachment; filename="${nombre}"`,
      },
    });
  } catch (e) {
    return new Response(e instanceof Error ? e.message : 'No se pudo generar el archivo', { status: 400 });
  }
}
