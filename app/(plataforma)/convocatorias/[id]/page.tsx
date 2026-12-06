import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { obtenerProceso } from '@/core/cartera/db/repo';
import { usuariosActivos } from '@/core/cartera/db/consultas';
import { leerConfiguracion } from '@/core/cartera/db/configuracion';
import { diasHabiles, hoyLima } from '@/core/cartera/engine/deadlines';
import { veredictoDe, type ClaveFaltante } from '@/core/cartera/faltantes';
import { estadoRevision } from '@/core/centro/plan';
import { tituloConvocatoria } from '@/core/postulaciones/engine/titulo';
import { listarEmpresas, resumenPostor } from '@/core/repositorio/repo';
import { filas as filasDelPlantel, plantelDe } from '@/core/plantel/repo';
import { PasosPostulacion } from '@/components/postulaciones/FichaPostulacion';
import { Tuberia } from '@/components/postulaciones/Tuberia';
import { etapas as etapasDe } from '@/core/postulaciones/tuberia';
import { BloquePostor } from '@/components/cartera/BloquePostor';
import { enlaceSeace, faltanTexto, fechaCorta, fechaHora, soles } from '@/components/cartera/ui';
import { BotonEnvio } from '@/components/BotonEnvio';
import { FormAccion } from '@/components/FormAccion';
import { Chip } from '@/components/ui/Boton';
import { decidir } from '@/app/(plataforma)/convocatorias/acciones';
import { fichaConfirmada } from '@/app/(plataforma)/acciones-centro';

/**
 * La convocatoria, con página propia.
 *
 * Preparar una licitación de millones durante tres semanas no es el detalle de una fila de una
 * lista, así que deja de vivir en un cajón que se abre encima de otra pantalla: tiene dirección,
 * se puede dejar abierta, mandar por correo y volver sabiendo dónde se quedó.
 *
 * El reparto es el del trabajo: a la izquierda lo que se hace —el expediente, que crece— y a la
 * derecha lo que hay que saber mientras se hace, cada bloque diciendo su propio vacío en voz alta
 * y terminando en una acción. «El plantel no está armado» con el botón al lado no se puede
 * ignorar; la ausencia de un dato en otra pantalla, sí.
 */

const NOMBRE_HITO: [string, string][] = [
  ['CONSULTAS', 'Consultas'],
  ['INTEGRACION', 'Integración'],
  ['PRESENTACION', 'Presentación'],
  ['BUENA_PRO', 'Buena pro'],
];

export default async function ConvocatoriaPagina({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ paso?: string }>;
}) {
  const { id } = await params;
  const { paso: pasoPedido } = await searchParams;
  const base = db();
  const p = obtenerProceso(base, id);
  if (!p) notFound();

  const hoy = hoyLima();
  const cfg = leerConfiguracion(base);
  const v = veredictoDe(base, id, hoy);
  const revision = estadoRevision(base, id, hoy, cfg.feriadosSet);
  const revisadaHoy = revision.ultima !== null && revision.ultima.slice(0, 10) >= hoy;
  const hitos = new Map(
    (base.prepare('SELECT tipo, fecha FROM hitos WHERE proceso_id = ?').all(id) as { tipo: string; fecha: string | null }[]).map((h) => [h.tipo, h.fecha]),
  );
  const presentacion = hitos.get('PRESENTACION') ?? null;
  const faltan = presentacion && presentacion >= hoy ? diasHabiles(hoy, presentacion, cfg.feriadosSet) : null;
  const postor = resumenPostor(base, id);
  const empresas = listarEmpresas(base);
  const plantel = plantelDe(base, id);
  const puestos = plantel ? filasDelPlantel(base, plantel.id) : [];
  const porCubrir = puestos.filter((f) => !f.persona).length;
  const responsable = p.responsable_id ? (usuariosActivos(base).find((u) => u.id === p.responsable_id)?.nombre ?? p.responsable_id) : null;
  const decidida = p.decision === 'PARTICIPAR' || p.decision === 'PRESENTADO';

  // El riel manda: elige la etapa que se mira, y por omisión la que se está trabajando.
  // Solo lo que es preparar y esperar la buena pro: firma, expediente, supervisión y cierre no son
  // parte de armar una propuesta y en el riel solo ocupan lugar.
  const tub = decidida ? etapasDe(base, id, hoy, cfg.feriadosSet) : null;
  const pedido = Number(pasoPedido);
  const abierta = tub?.etapas.some((e) => e.numero === pedido) ? pedido : (tub?.actual ?? null);

  // Dónde lleva el botón principal del veredicto: cada faltante se resuelve en un sitio distinto.
  const donde: Record<ClaveFaltante, string> = {
    DECIDIR: '#decidir',
    POSTOR: '#postor',
    RESPONSABLE: `/convocatorias?id=${id}`,
    PLANTEL: plantel ? `/plantel/${plantel.id}` : `/plantel?proceso=${id}`,
    EXPEDIENTE: '#expediente',
    REVISAR_SEACE: enlaceSeace(p.nomenclatura),
    VERIFICAR_VENCIDA: enlaceSeace(p.nomenclatura),
    CONFIRMAR_FECHAS: '#cronograma',
  };

  return (
    <div className="space-y-6">
      <Link href="/convocatorias" className="text-sm text-[var(--acento)] hover:underline">
        ← Convocatorias
      </Link>

      <header>
        <h1 className="max-w-[52ch] text-[27px] leading-snug font-bold text-[var(--marino)]">
          {tituloConvocatoria(p.objeto) ?? p.nomenclatura ?? p.id}
        </h1>
        <p className="mt-1.5 text-sm text-[var(--suave)]">
          {[p.nomenclatura, p.entidad, p.valor_referencial ? `Valor referencial ${soles(p.valor_referencial, p.moneda)}` : null].filter(Boolean).join(' · ')}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
                      <a
              href={enlaceSeace(p.nomenclatura)}
              target="_blank"
              rel="noreferrer"
              className={`order-last inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium sm:order-none ${
                revisadaHoy
                  ? 'border border-[var(--borde)] bg-white text-[var(--marino)] hover:bg-[var(--fondo)]'
                  : 'bg-[var(--marino)] text-white hover:opacity-90'
              }`}
            >
              {p.nomenclatura ? 'Abrir la ficha en el SEACE ↗' : 'Buscar en el SEACE ↗'}
            </a>
          {presentacion && (
            <Chip tono={faltan !== null && faltan <= 3 ? 'ambar' : 'neutro'}>
              Se presenta el {fechaCorta(presentacion)}
              {faltan !== null ? ` · ${faltanTexto(faltan)}` : ''}
            </Chip>
          )}
          {p.cambio_cronograma_en && <Chip tono="ambar">Cronograma cambiado</Chip>}
          {revision.ultima ? <Chip>Revisada {fechaHora(revision.ultima)}</Chip> : <Chip tono="ambar">Nunca revisada</Chip>}
        </div>
      </header>

      {tub && abierta !== null && (
        <Tuberia etapas={tub.etapas} abierta={abierta} hoy={hoy} href={(n) => `/convocatorias/${id}?paso=${n}#expediente`} />
      )}

      {v.advertencias.map((a) => (
        <p key={a} className="panel border-l-[3px] border-l-[var(--ambar)] px-6 py-4 text-[var(--marino)]">
          {a}
        </p>
      ))}

      {v.texto && v.siguiente && (
        <section className="panel flex flex-wrap items-center gap-x-6 gap-y-3 border-l-[3px] border-l-[var(--ambar)] px-6 py-5">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-[var(--suave)]">Le falta</p>
            <p className="mt-1 max-w-[60ch] text-[17px] leading-relaxed text-[var(--marino)]">{v.texto}</p>
          </div>
          <Link
            href={donde[v.siguiente.clave]}
            className="rounded-full bg-[var(--marino)] px-6 py-2.5 text-sm font-medium text-white hover:opacity-90"
          >
            {v.siguiente.accion}
          </Link>
        </section>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_23rem] lg:items-start">
        <div id="expediente" className="space-y-5">
          {decidida ? (
            <PasosPostulacion procesoId={id} soloPaso={abierta ?? undefined} />
          ) : (
            <section id="decidir" className="panel space-y-3 p-6">
              <h2 className="font-semibold text-[var(--marino)]">
                {p.decision === 'DESCARTADO' ? 'NO GO' : p.decision === 'EVALUANDO' ? 'En revisión' : 'Por evaluar'}
              </h2>
              <p className="text-sm text-[var(--suave)]">
                {p.decision === 'DESCARTADO'
                  ? 'GBO decidió no presentarse. Si cambia de idea, márquela GO o REVISAR.'
                  : 'GO abre la preparación de la propuesta con su checklist. REVISAR la marca como que alguien la está mirando. Nadie está obligado a evaluarla: si GBO no la toma, pasa sola al histórico cuando se cierra.'}
              </p>
              <FormAccion accion={decidir} className="flex flex-wrap gap-2 pt-1">
                <input type="hidden" name="id" value={id} />
                {(
                  [
                    ['PARTICIPAR', 'GO'],
                    ['EVALUANDO', 'REVISAR'],
                    ['DESCARTADO', 'NO GO'],
                  ] as const
                ).map(([valor, texto]) => {
                  // La decisión vigente se muestra marcada y no se vuelve a enviar.
                  if (p.decision === valor)
                    return (
                      <span key={valor} className="rounded-full bg-[var(--fondo)] px-5 py-2 text-sm font-medium text-[var(--suave)] ring-1 ring-inset ring-[var(--borde)]">
                        {texto} ✓
                      </span>
                    );
                  return (
                    <BotonEnvio
                      key={valor}
                      name="decision"
                      value={valor}
                      enCurso="Guardando…"
                      className={`rounded-full px-5 py-2 text-sm font-medium ${
                        valor === 'PARTICIPAR'
                          ? 'bg-[var(--marino)] text-white hover:opacity-90'
                          : 'border border-[var(--borde)] bg-white text-[var(--marino)] hover:bg-[var(--fondo)]'
                      }`}
                    >
                      {texto}
                    </BotonEnvio>
                  );
                })}
              </FormAccion>
            </section>
          )}
        </div>

        <aside className="space-y-4">
          <section id="cronograma" className="panel p-5">
            <h2 className="text-sm font-semibold text-[var(--marino)]">Cronograma</h2>
            <dl className="mt-2">
              {NOMBRE_HITO.map(([tipo, nombre]) => (
                <div key={tipo} className="flex items-baseline gap-3 py-1 text-sm">
                  <dt className="w-28 shrink-0 text-[var(--suave)]">{nombre}</dt>
                  <dd className="font-medium tabular-nums text-[var(--marino)]">{hitos.get(tipo) ? fechaCorta(hitos.get(tipo)!) : '—'}</dd>
                </div>
              ))}
            </dl>
            {/* El aviso de «nunca revisada» tiene que traer su salida al lado: avisar sin ofrecer el
                camino deja a quien lee buscando dónde se hace. Estas fechas solo son ciertas si
                alguien abrió la ficha del SEACE, así que el botón vive junto a ellas. */}
            {!revisadaHoy && (
              <div className="mt-3 border-t border-[var(--borde)] pt-3">
                <p className="text-xs text-[var(--suave)]">
                  {p.cambio_cronograma_en
                    ? 'El SEACE movió el cronograma y las fechas nuevas todavía no se confirmaron.'
                    : revision.ultima
                      ? `Estas fechas son las de la última revisión, del ${fechaHora(revision.ultima)}. El cronograma vigente solo está en el SEACE.`
                      : `Nadie abrió todavía la ficha del SEACE. Estas fechas vienen ${p.creado_por === 'sistema' && !p.origen_migracion ? 'de los datos abiertos' : 'del Excel o de quien la registró'} y pueden no ser las vigentes: la presentación sólo está en la ficha.`}
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                                      <a
                      href={enlaceSeace(p.nomenclatura)}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-full bg-[var(--marino)] px-4 py-1.5 text-sm font-medium text-white hover:opacity-90"
                    >
                      {p.nomenclatura ? 'Abrir la ficha en el SEACE ↗' : 'Buscar en el SEACE ↗'}
                    </a>
                  {p.cambio_cronograma_en && (
                    <FormAccion accion={fichaConfirmada} confirmacion="Confirmado." className="contents">
                      <input type="hidden" name="id" value={id} />
                      <BotonEnvio
                        enCurso="…"
                        className="rounded-full border border-[var(--borde)] bg-white px-4 py-1.5 text-sm font-medium text-[var(--marino)] hover:bg-[var(--fondo)]"
                      >
                        Confirmar las fechas
                      </BotonEnvio>
                    </FormAccion>
                  )}
                </div>
              </div>
            )}
          </section>

          <section id="postor" className="panel overflow-hidden">
            <BloquePostor proceso={id} p={postor} empresas={empresas} editable />
          </section>

          <section className="panel p-5">
            <h2 className="text-sm font-semibold text-[var(--marino)]">Plantel</h2>
            {!plantel ? (
              <p className="mt-1.5 text-sm text-[var(--ambar)]">El plantel no está armado.</p>
            ) : porCubrir > 0 ? (
              <p className="mt-1.5 text-sm text-[var(--ambar)]">
                {porCubrir} de {puestos.length} {puestos.length === 1 ? 'puesto' : 'puestos'} sin cubrir.
              </p>
            ) : (
              <p className="mt-1.5 text-sm text-[var(--verde)]">Los {puestos.length} puestos están cubiertos.</p>
            )}
            <Link
              href={plantel ? `/plantel/${plantel.id}` : `/plantel?proceso=${id}`}
              className="mt-3 inline-block rounded-full border border-[var(--borde)] px-4 py-1.5 text-sm font-medium text-[var(--marino)] hover:bg-[var(--fondo)]"
            >
              {plantel ? 'Abrir el plantel' : 'Armar el plantel'}
            </Link>
          </section>

          <section className="panel p-5">
            <h2 className="text-sm font-semibold text-[var(--marino)]">Responsable</h2>
            <p className={`mt-1.5 text-sm ${responsable ? 'text-[var(--marino)]' : 'text-[var(--ambar)]'}`}>{responsable ?? 'Sin responsable.'}</p>
            <Link
              href={`/convocatorias?id=${id}`}
              className="mt-3 inline-block rounded-full border border-[var(--borde)] px-4 py-1.5 text-sm font-medium text-[var(--marino)] hover:bg-[var(--fondo)]"
            >
              {responsable ? 'Cambiar' : 'Asignar'}
            </Link>
          </section>
        </aside>
      </div>
    </div>
  );
}
