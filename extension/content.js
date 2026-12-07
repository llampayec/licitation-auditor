/**
 * GBO — Asistente de cartera en el SEACE.
 * Principio 5: la extensión NUNCA pulsa «Buscar» ni interactúa con el código de verificación.
 * En el buscador solo escribe los datos de búsqueda y resalta en la lista el proceso exacto. En la ficha lee el cronograma y lo
 * envía cuando la persona pulsa «Enviar a la plataforma»; después abre sola «Ver acciones generales al procedimiento» (único clic
 * que hace la extensión, autorizado por GBO el 16/11/2026) y envía las acciones: elevación, pronunciamiento, postergaciones.
 * Estructura comprobada en el SEACE el 05/11/2026.
 */
(function () {
  'use strict';

  const ID = {
    pestanaProcedimientos: 'tbBuscador:tab1',
    anio: 'tbBuscador:idFormBuscarProceso:anioConvocatoria_input',
    anioEtiqueta: 'tbBuscador:idFormBuscarProceso:anioConvocatoria_label',
    numero: 'tbBuscador:idFormBuscarProceso:numeroSeleccion',
    sigla: 'tbBuscador:idFormBuscarProceso:siglasEntidad',
    convocatoria: 'tbBuscador:idFormBuscarProceso:numeroConvocatoria',
    cronograma: 'tbFicha:dtCronograma_data',
  };

  function aviso(lineas, color) {
    const previo = document.getElementById('gbo-aviso');
    if (previo) previo.remove();
    const caja = document.createElement('div');
    caja.id = 'gbo-aviso';
    caja.style.cssText = `position:fixed;top:12px;right:12px;z-index:999999;max-width:360px;background:${color || '#001F3D'};color:#fff;padding:12px 16px;border-radius:8px;font:13px/1.45 -apple-system,sans-serif;box-shadow:0 4px 10px rgba(0,0,0,.25)`;
    const marca = document.createElement('div');
    marca.textContent = 'M';
    marca.style.cssText = 'float:left;margin:0 10px 0 0;width:26px;height:26px;border-radius:6px;background:#fff;color:#001F3D;font:700 15px/26px -apple-system,sans-serif;text-align:center';
    caja.appendChild(marca);
    for (const l of lineas) {
      const p = document.createElement('div');
      p.textContent = l; // nunca innerHTML: los textos vienen de la dirección o de la página
      caja.appendChild(p);
    }
    document.body.appendChild(caja);
    return caja;
  }

  /** Flecha que rebota sobre «Buscar» para indicar el siguiente paso. Solo señala: nunca pulsa el botón. */
  let flechaIntervalo = null;
  function quitarFlecha() {
    clearInterval(flechaIntervalo);
    flechaIntervalo = null;
    const f = document.getElementById('gbo-flecha');
    if (f) f.remove();
  }
  const ID_BOTON_BUSCAR = 'tbBuscador:idFormBuscarProceso:btnBuscarSelToken';
  const flechaSobreBuscar = () => flechaSobre(() => document.getElementById(ID_BOTON_BUSCAR));
  /** Flecha sobre cualquier elemento de la página; `obtener` se consulta de nuevo cada vez porque la página se redibuja. */
  function flechaSobre(obtener) {
    quitarFlecha();
    if (!document.getElementById('gbo-flecha-estilo')) {
      const css = document.createElement('style');
      css.id = 'gbo-flecha-estilo';
      css.textContent = '@keyframes gbo-rebote{0%,100%{transform:translateY(0)}50%{transform:translateY(-12px)}}'
        + '#gbo-flecha svg{animation:gbo-rebote 0.9s ease-in-out infinite}'
        + '@media (prefers-reduced-motion: reduce){#gbo-flecha svg{animation:none}}';
      document.head.appendChild(css);
    }
    const flecha = document.createElement('div');
    flecha.id = 'gbo-flecha';
    flecha.style.cssText = 'position:absolute;z-index:999998;pointer-events:none;width:44px;height:44px';
    flecha.innerHTML = '<svg width="44" height="44" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21 3 10h5V3h8v7h5z" fill="#1D5FA8" stroke="#FFFFFF" stroke-width="1.4" stroke-linejoin="round"/></svg>'; // texto fijo, sin datos de la página
    document.body.appendChild(flecha);
    // Se recoloca cada medio segundo porque la página cambia de altura (p. ej. al abrir «Búsqueda Avanzada»).
    const colocar = () => {
      const boton = obtener();
      if (!boton || !boton.isConnected || boton.offsetParent === null) { flecha.style.display = 'none'; return; }
      const r = boton.getBoundingClientRect();
      flecha.style.display = 'block';
      flecha.style.left = `${r.left + window.scrollX + r.width / 2 - 22}px`;
      flecha.style.top = `${r.top + window.scrollY - 52}px`;
    };
    colocar();
    flechaIntervalo = setInterval(colocar, 500);
  }

  /** 'CP CON-SM-5-2026-CS-GRP-1' → { numero: '5', anio: '2026', sigla: 'CS-GRP', convocatoria: '1' } */
  function partesNomenclatura(nom) {
    const m = nom.match(/(\d+)\s*-\s*((?:19|20)\d{2})\s*-\s*(.+?)\s*-\s*(\d+)\s*$/);
    if (!m) return null;
    return { numero: String(parseInt(m[1], 10)), anio: m[2], sigla: m[3], convocatoria: m[4] };
  }

  /** «06/11/2026 12:31» → instante comparable. Devuelve null si la fila no trae fecha de publicación. */
  const REGEX_FECHA_HORA = /(\d{2})\/(\d{2})\/(\d{4})\s+(\d{1,2}):(\d{2})/;
  function fechaPublicacion(tr) {
    for (const c of tr.cells) {
      const m = c.textContent.match(REGEX_FECHA_HORA);
      if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]);
    }
    return null;
  }
  /** Lee de una fila de resultados lo que la ficha no muestra: cuándo se publicó y desde qué etapa se reinició. */
  function datosDeFila(tr) {
    const tabla = tr.closest('table');
    const cabeceras = tabla ? [...tabla.querySelectorAll('thead th')] : [];
    let col = cabeceras.findIndex((th) => /reiniciado/i.test(th.textContent));
    if (col < 0) col = 4; // posición comprobada el 10/11/2026: N°, Entidad, Fecha, Nomenclatura, Reiniciado Desde
    const reiniciado = (tr.cells[col] ? tr.cells[col].textContent : '').replace(/\s+/g, ' ').trim();
    let publicado = null;
    for (const c of tr.cells) {
      const m = c.textContent.match(REGEX_FECHA_HORA);
      if (m) { publicado = `${m[1]}/${m[2]}/${m[3]} ${m[4].padStart(2, '0')}:${m[5]}`; break; }
    }
    const nomCelda = [...tr.cells].map((c) => c.textContent.replace(/\s+/g, ' ').trim()).find((t) => /-\d{4}-/.test(t) && /^[A-ZÑ]{2,10}[\s-]/.test(t));
    // La entidad desempata: la misma nomenclatura la usan municipalidades distintas.
    let colEnt = cabeceras.findIndex((th) => /entidad/i.test(th.textContent));
    if (colEnt < 0) colEnt = 1;
    const entidad = (tr.cells[colEnt] ? tr.cells[colEnt].textContent : '').replace(/\s+/g, ' ').trim();
    return { nomenclatura: nomCelda || null, reiniciado_desde: reiniciado || null, publicado, entidad: entidad || null };
  }

  /** Deja solo en primer plano la fila cuya nomenclatura coincide exactamente; las demás se atenúan. */
  const clave = (t) => t.toUpperCase().replace(/[\s\-\/_.]/g, '');
  // Entidad de la fila del buscador desde la que se abrió esta ficha (si es del mismo proceso y reciente).
  // Desempata en la plataforma cuando dos entidades usan la misma nomenclatura.
  function entidadDeLaFila(nomenclatura) {
    return new Promise((resolver) => {
      try {
        chrome.storage.local.get('gbo_contexto', (v) => {
          const c = v && v.gbo_contexto;
          const fresco = c && Date.now() - c.ts < 30 * 60 * 1000;
          const mismo = c && c.nomenclatura && nomenclatura && clave(c.nomenclatura) === clave(nomenclatura);
          resolver(fresco && mismo ? c.entidad || null : null);
        });
      } catch (_) { resolver(null); }
    });
  }
  function vigilarResultados(nomenclatura) {
    const buscada = clave(nomenclatura);
    let pendiente = null;
    // La extensión no emite ningún veredicto hasta que la persona pulsa «Buscar» y el SEACE responde.
    let buscado = false;
    let firmaAntes = '';
    let tBuscar = 0;
    let filaConFlecha = null;
    let respondio = false; // el SEACE vuelve a dibujar la tabla de resultados al responder, aunque el contenido sea idéntico
    const firmaFilas = () => {
      const campo = document.getElementById(ID.numero);
      const panel = (campo && campo.closest('.ui-tabs-panel')) || document;
      return [...panel.querySelectorAll('tbody tr')].filter((tr) => tr.offsetParent !== null && tr.cells.length >= 8 && /^\d+$/.test(tr.cells[0].textContent.trim()))
        .map((tr) => tr.textContent.replace(/\s+/g, ' ').trim()).join('¦');
    };
    document.addEventListener('click', (e) => {
      const boton = e.target && e.target.closest && e.target.closest('button');
      if (!boton || !/btnBuscarSel/.test(boton.id || '')) return;
      buscado = true;
      quitarFlecha();
      firmaAntes = firmaFilas(); // resultados que ya estaban en pantalla: no cuentan como respuesta a esta búsqueda
      tBuscar = Date.now();
      respondio = false;
      const previo = document.getElementById('gbo-aviso');
      if (previo) previo.remove();
      clearTimeout(pendiente);
      pendiente = setTimeout(marcar, 1500);
    }, true);
    function marcar() {
      pendiente = null;
      if (!buscado) return;
      // Si la lista sigue igual que antes de pulsar «Buscar», el SEACE aún no respondió: se espera (máximo 8 segundos).
      if (!respondio && firmaFilas() === firmaAntes && Date.now() - tBuscar < 8000) {
        pendiente = setTimeout(marcar, 1000);
        return;
      }
      // Solo la pestaña «Procedimientos de Selección» y solo filas visibles: otras pestañas también tienen tablas.
      const campo = document.getElementById(ID.numero);
      const panel = (campo && campo.closest('.ui-tabs-panel')) || document;
      // Fila de resultado = visible, con muchas columnas y número de orden en la primera celda (las filas del formulario no lo tienen).
      const filas = [...panel.querySelectorAll('tbody tr')].filter((tr) => tr.offsetParent !== null && tr.cells.length >= 8 && /^\d+$/.test(tr.cells[0].textContent.trim()));
      const conNomenclatura = filas.filter((tr) => [...tr.cells].some((c) => /^[A-ZÑ]{2,10}[\s-]/.test(c.textContent.trim())));
      if (!conNomenclatura.length) {
        aviso(['Maximize: el SEACE no devolvió resultados con estos datos.', 'Conviene revisar lo escrito en el formulario y pulsar «Buscar» de nuevo.'], '#b54708');
        return;
      }
      // Un proceso puede aparecer varias veces (cada reinicio o reconvocatoria crea otra fila): se elige la versión más reciente.
      const coincidentes = conNomenclatura.filter((tr) => [...tr.cells].some((c) => clave(c.textContent) === buscada));
      let hallada = null;
      for (const tr of coincidentes) {
        if (!hallada || (fechaPublicacion(tr) || 0) > (fechaPublicacion(hallada) || 0)) hallada = tr;
      }
      const total = conNomenclatura.length;
      for (const tr of conNomenclatura) {
        const esLaElegida = tr === hallada;
        const esVersionAnterior = !esLaElegida && coincidentes.includes(tr);
        tr.style.opacity = esLaElegida ? '1' : esVersionAnterior ? '0.6' : '0.3';
        tr.style.outline = esLaElegida ? '3px solid #1D5FA8' : esVersionAnterior ? '2px dashed #8A97A8' : '';
        tr.style.background = esLaElegida ? '#E8F0FA' : '';
      }
      if (hallada) {
        hallada.scrollIntoView({ block: 'center', behavior: 'smooth' });
        const datos = datosDeFila(hallada);
        const lineas = [`Maximize: proceso encontrado entre ${total} resultados`];
        if (coincidentes.length > 1) {
          lineas.push(`Aparece ${coincidentes.length} veces. Se señala la versión más reciente${datos.publicado ? `, publicada el ${datos.publicado}` : ''}; las anteriores quedan atenuadas.`);
        }
        if (datos.reiniciado_desde) lineas.push(`Reiniciado desde: ${datos.reiniciado_desde}.`);
        lineas.push('La flecha azul señala el icono de la ficha del proceso; el reloj abre solo el cronograma.');
        aviso(lineas);
        // Flecha sobre el icono de la ficha (imagen «fichaSeleccion»); solo señala, la persona hace el clic.
        if (!document.getElementById('gbo-flecha') || filaConFlecha !== hallada) {
          filaConFlecha = hallada;
          flechaSobre(() => hallada.querySelector('img[id$="grafichaSel"]') || hallada.cells[hallada.cells.length - 1]);
        }
      } else {
        aviso([`Maximize: ${nomenclatura} no aparece entre estos ${total} resultados`, 'Conviene revisar la nomenclatura, el año o la entidad, o buscar en otra página de resultados.'], '#b54708');
      }
    }
    new MutationObserver((cambios) => {
      // El propio aviso de la extensión también cambia la página: no cuenta como cambio de resultados.
      // Lo mismo vale para la flecha y su estilo: si no se ignoraran, cada flecha dispararía otra revisión y otra flecha.
      const propio = (n) => typeof n.id === 'string' && n.id.startsWith('gbo-');
      const ajeno = cambios.some((c) => ![...c.addedNodes, ...c.removedNodes].every(propio));
      if (!ajeno) return;
      if (buscado && !respondio) {
        respondio = cambios.some((c) => [...c.addedNodes].some((n) => n.nodeType === 1 && n.id !== 'gbo-aviso' && n.id !== 'gbo-flecha'
          && (n.matches('table, tbody, tr') || n.querySelector('table, tbody, tr'))));
      }
      clearTimeout(pendiente);
      pendiente = setTimeout(marcar, 400);
    }).observe(document.body, { childList: true, subtree: true });
  }

  // 1. Buscador: el tablero abre buscadorPublico.xhtml#gbo=<nomenclatura>
  if (location.pathname.endsWith('/buscadorPublico.xhtml')) {
    // Al abrir la ficha de cualquier fila se guarda de qué fila vino (reinicio y fecha de publicación), para enviarlo con el cronograma.
    document.addEventListener('click', (e) => {
      const icono = e.target && e.target.closest && (e.target.matches('img[id$="grafichaSel"]') ? e.target : (e.target.closest('a') || document.createElement('a')).querySelector('img[id$="grafichaSel"]'));
      const fila = icono && icono.closest('tr');
      if (!fila) return;
      try {
        chrome.storage.local.set({ gbo_contexto: { ...datosDeFila(fila), ts: Date.now() } });
      } catch (_) { /* sin contexto: la ficha se envía igual */ }
    }, true);
    const hash = new URLSearchParams(location.hash.slice(1));
    const nom = hash.get('gbo');
    if (!nom) return;
    // «modo=buenapro»: se viene a ver si ya salió la buena pro. La ficha lo sabrá por este registro.
    const modo = hash.get('modo') === 'buenapro' ? 'buenapro' : 'cronograma';
    try {
      chrome.storage.local.set({ gbo_modo: { modo, nomenclatura: nom, ts: Date.now() } });
    } catch (_) { /* sin registro: la ficha muestra el envío del cronograma */ }
    const partes = partesNomenclatura(nom);
    if (!partes) {
      aviso([`Maximize: no se pudo interpretar la nomenclatura «${nom}». La búsqueda se completa a mano.`], '#b54708');
      return;
    }
    const TEXTO_PESTANA = 'Procedimientos de Selección';
    const pestanaActiva = () => {
      const li = document.querySelector('.ui-tabs-nav li.ui-tabs-selected, .ui-tabs-nav li.ui-state-active');
      return Boolean(li && li.textContent.includes(TEXTO_PESTANA));
    };
    const visible = (el) => Boolean(el && el.offsetParent !== null);
    /** Abre la pestaña por su nombre (no por su posición) y confirma que quedó activa y con el formulario visible. */
    function abrirPestana(intentos, cuando) {
      const numero = document.getElementById(ID.numero);
      if (pestanaActiva() && visible(numero)) return cuando(true);
      const enlace = [...document.querySelectorAll('.ui-tabs-nav a')].find((a) => a.textContent.includes(TEXTO_PESTANA))
        || document.querySelector(`a[href="#${ID.pestanaProcedimientos}"]`);
      if (enlace) enlace.click();
      if (intentos <= 0) return cuando(false);
      setTimeout(() => abrirPestana(intentos - 1, cuando), 500);
    }
    setTimeout(() => {
      abrirPestana(6, (abierta) => {
      if (!abierta) {
        aviso([
          `Maximize: no se pudo abrir la pestaña «Buscador de ${TEXTO_PESTANA}».`,
          'Hay que hacer clic en esa pestaña y volver a pulsar «Revisar en el SEACE». La extensión no escribió nada en otra pestaña.',
        ], '#b54708');
        return;
      }
      setTimeout(() => {
        const anio = document.getElementById(ID.anio);
        const etiqueta = document.getElementById(ID.anioEtiqueta);
        const numero = document.getElementById(ID.numero);
        const sigla = document.getElementById(ID.sigla);
        if (anio && [...anio.options].some((o) => o.value === partes.anio || o.text === partes.anio)) {
          const op = [...anio.options].find((o) => o.value === partes.anio || o.text === partes.anio);
          anio.value = op.value;
          if (etiqueta) etiqueta.textContent = op.text;
          anio.dispatchEvent(new Event('change', { bubbles: true }));
        }
        // «Identificador Convocatoria» NO se escribe: con ese campo lleno el SEACE responde «No existen datos»
        // aunque el proceso exista (comprobado el 10/11/2026). El proceso exacto se reconoce por la nomenclatura completa en la lista.
        if (numero) numero.value = partes.numero;
        if (sigla) sigla.value = partes.sigla;
        // «Sigla Nomenclatura» vive en «Búsqueda Avanzada»: se abre para que se vea lo que se escribió.
        if (sigla && !visible(sigla)) {
          const abrir = [...document.querySelectorAll('.ui-fieldset-legend, legend, a, span')].find((e) => e.children.length === 0 && /^\s*B[uú]squeda Avanzada\s*$/i.test(e.textContent));
          if (abrir) abrir.click();
        }
        aviso([
          modo === 'buenapro' ? `Maximize: resultado de la buena pro de ${nom}` : `Maximize: búsqueda preparada para ${nom}`,
          `Año ${partes.anio} · N.° ${partes.numero} · Sigla de nomenclatura ${partes.sigla}`,
          'Siguiente paso: pulsar «Buscar». En la lista se resaltará el proceso exacto.',
        ]);
        flechaSobreBuscar();
        vigilarResultados(nom);
      }, 300);
      });
    }, 400);
    return;
  }

  // 2. Ficha: lectura del cronograma (tabla tbFicha:dtCronograma)
  if (location.pathname.endsWith('/fichaSeleccion.xhtml')) {
    function leerNomenclatura() {
      const etiqueta = [...document.querySelectorAll('span, label, td')].find(
        (e) => e.children.length === 0 && /^Nomenclatura:?$/.test(e.textContent.trim()),
      );
      const fila = etiqueta && etiqueta.closest('tr');
      const celda = fila && fila.cells[1];
      return celda ? celda.textContent.trim() : null;
    }

    function leerCronograma() {
      const cuerpo = document.getElementById(ID.cronograma);
      if (!cuerpo) return [];
      return [...cuerpo.rows]
        .filter((r) => r.cells.length >= 3)
        .map((r) => ({
          etapa: r.cells[0].innerText.trim(),
          inicio: r.cells[1].innerText.trim() || null,
          fin: r.cells[2].innerText.trim() || null,
        }))
        .filter((f) => f.etapa && !/no se encontraron/i.test(f.etapa));
    }

    async function huella(texto) {
      const bytes = new TextEncoder().encode(texto);
      const r = await crypto.subtle.digest('SHA-256', bytes);
      return [...new Uint8Array(r)].map((b) => b.toString(16).padStart(2, '0')).join('');
    }

    /** Busca en la ficha señales de que la buena pro ya se publicó: estado del proceso, documentos y tabla de resultados. */
    function leerBuenaPro(nomenclatura) {
      const limpio = (t) => (t || '').replace(/\s+/g, ' ').trim();
      const sinTildes = (t) => limpio(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const nomNorm = nomenclatura ? sinTildes(nomenclatura).replace(/[^a-z0-9]/g, '') : '';
      const evidencias = [];
      let estado = null;

      // 1. Estado del proceso en la ficha (etiqueta «Estado» o «Estado del proceso»).
      const etiquetaEstado = [...document.querySelectorAll('span, label, td, th')].find(
        (e) => e.children.length === 0 && /^Estado( del (procedimiento|proceso))?:?$/i.test(limpio(e.textContent)),
      );
      const filaEstado = etiquetaEstado && etiquetaEstado.closest('tr');
      if (filaEstado && filaEstado.cells.length >= 2) {
        const celdas = [...filaEstado.cells];
        const idx = celdas.indexOf(etiquetaEstado.closest('td, th') || etiquetaEstado);
        const valor = celdas[idx >= 0 ? idx + 1 : 1];
        if (valor) estado = limpio(valor.textContent) || null;
      }

      // Si el estado explícito indica que el proceso sigue en trámite (ej. «Convocado», «En Selección»),
      // no hay buena pro otorgada aún.
      const enTramite = Boolean(estado && /convocad|en evaluaci[oó]n|en selecci[oó]n|en integraci[oó]n|publicad|vigente/i.test(estado));

      // 2. Documentos publicados de la buena pro (acta de calificación, otorgamiento, consentimiento).
      // Deben estar fuera de la tabla del cronograma y de los bloques informativos iniciales.
      const elCronograma = document.getElementById(ID.cronograma) || document.querySelector('[id*="dtCronograma"]');
      for (const tr of document.querySelectorAll('tr')) {
        if (elCronograma && elCronograma.contains(tr)) continue;
        const trTexto = limpio(tr.textContent);
        const trNorm = sinTildes(trTexto);
        // Descartar encabezados o filas de información general / acuerdos comerciales
        if (/nomenclatura|normativa aplicable|acuerdo(s)? comercial(es)?|cuantia|derecho de participacion/.test(trNorm)) continue;
        // Debe ser un documento formal de otorgamiento/acta con fecha o enlace de descarga
        const esDocumentoOtorgamiento = /acta de (otorgamiento|calificaci[oó]n|evaluaci[oó]n)|consentimiento de (la )?buena pro|cuadro comparativo de ofertas/i.test(trTexto);
        const tieneEnlace = Boolean(tr.querySelector('a, img[src*="pdf"], img[src*="descarga"], input[type="image"]'));
        const tieneFecha = /\d{2}\/\d{2}\/\d{4}/.test(trTexto);
        if (esDocumentoOtorgamiento && (tieneEnlace || tieneFecha) && trTexto.length < 300) {
          evidencias.push(trTexto.slice(0, 160));
        }
      }

      // 3. Tabla de resultados / postores adjudicados.
      let ganador = null;
      let monto = null;

      for (const tabla of document.querySelectorAll('table')) {
        // Ignorar tablas contenedor que tienen otras tablas anidadas dentro (maquetado JSF).
        if (tabla.querySelector('table')) continue;
        // Ignorar cronograma
        if (elCronograma && elCronograma.contains(tabla)) continue;
        if (tabla.id && /cronograma/i.test(tabla.id)) continue;

        // Ignorar tablas de información general del procedimiento o acuerdos comerciales
        const textoTabla = sinTildes(tabla.textContent);
        if (/nomenclatura|normativa aplicable|entidad convocante|acuerdos comerciales/.test(textoTabla)) continue;

        // La tabla debe tener cabecera propia que mencione postores y resultados/adjudicación
        const propias = [...tabla.rows].filter((r) => r.closest('table') === tabla);
        if (propias.length < 2) continue;
        const cabecera = sinTildes(propias[0].textContent);
        const tieneColumnasResultado =
          (/postor|ganador|adjudicatario|razon social|proveedor/.test(cabecera) &&
            /adjudicad|buena pro|monto|resultado|calificacion|puntaje/.test(cabecera));
        if (!tieneColumnasResultado) continue;

        for (const tr of propias.slice(1)) {
          const celdas = [...tr.cells].map((c) => limpio(c.textContent));
          // Una fila de tabla de resultados tiene al menos 3 columnas (N°, Postor, Resultado/Monto)
          if (celdas.length < 3) continue;

          const filaNorm = sinTildes(celdas.join(' '));
          // Descartar postores no admitidos, descalificados o rechazados
          if (/descalificad|no admitid|no califica|rechazad/.test(filaNorm)) continue;

          // Extraer candidato a postor: texto que no sea número, ni fecha, ni nomenclatura
          const candidatos = celdas.filter((c) => {
            const s = sinTildes(c);
            const soloAlfanum = s.replace(/[^a-z0-9]/g, '');
            if (s.length < 4) return false;
            if (/^\d+$/.test(c)) return false; // Nro o RUC
            if (/^\d{2}\/\d{2}\/\d{4}/.test(c)) return false; // Fecha
            if (/^\d{1,3}([,.]\d{3})*([,.]\d{2})?$/.test(c.replace(/^(s\/|soles|\$)/i, '').trim())) return false; // Monto
            if (nomNorm && soloAlfanum.includes(nomNorm)) return false; // Es la nomenclatura de esta licitación
            if (/^(lp|cp|as|adj|res|sie|sm|amc|adp|ads)[-\s]/i.test(c)) return false; // Es otra nomenclatura
            if (/^(adjudicado|ganador|califica|admitido|desierto|nulo|no)/i.test(s)) return false; // Es un estado
            return /[A-ZÁÉÍÓÚÑ]{3,}/.test(c);
          });

          // Elegir preferentemente el que tenga formato de empresa (Consorcio, S.A.C., S.R.L., etc.)
          const nombre =
            candidatos.find((c) => /consorcio|s\.?a\.?c\.?|s\.?a\.?|s\.?r\.?l\.?|e\.?i\.?r\.?l\.?/i.test(c)) ||
            candidatos.sort((a, b) => b.length - a.length)[0];

          const dinero = celdas.find((c) => /\d{1,3}([,.]\d{3})+([,.]\d{2})?/.test(c));

          // Solo cuenta como ganador si la fila o el contexto confirma adjudicación
          const esAdjudicado = /ganador|adjudicad|buena pro|obtuvo la buena pro/i.test(filaNorm);
          if (nombre && esAdjudicado && !ganador) {
            ganador = nombre;
            if (dinero) monto = Number(dinero.replace(/[^\d.,]/g, '').replace(/,(?=\d{3})/g, '').replace(',', '.')) || null;
            evidencias.push(`Resultado: ${celdas.join(' · ').slice(0, 160)}`);
          }
        }
      }

      // 4. Conclusión:
      // Se considera publicada solo si el estado es de adjudicación/desierto/nulo,
      // o si hay un ganador confirmado o un acta de otorgamiento encontrada (y el estado no dice «en trámite»).
      const estadoAdjudicado = Boolean(estado && /adjudicad|consentid|contratad|desiert|nul|cancel/i.test(estado) && !enTramite);
      const tieneGanadorOActa = Boolean((ganador || evidencias.length) && !enTramite);
      const publicada = Boolean(estadoAdjudicado || tieneGanadorOActa);

      return { publicada, estado, ganador, monto, evidencias };
    }

    function panelBuenaPro(nomenclatura) {
      const r = leerBuenaPro(nomenclatura);
      const lineas = ['Maximize — Resultado de la buena pro', `Proceso: ${nomenclatura || 'no identificado'}`];
      if (r.estado) lineas.push(`Estado en la ficha: ${r.estado}`);
      lineas.push(r.publicada ? 'La ficha muestra señales de buena pro publicada:' : 'No se encontró publicada la buena pro en esta ficha.');
      if (r.ganador) lineas.push(`Ganador: ${r.ganador}`);
      if (r.monto) lineas.push(`Monto: S/ ${r.monto.toLocaleString('es-PE')}`);
      for (const e of r.evidencias.slice(0, 3)) lineas.push(`· ${e}`);
      lineas.push('Confirmar lo que muestra la ficha:');
      const caja = aviso(lineas);
      caja.style.top = 'auto';
      caja.style.bottom = '20px';
      const estado = document.createElement('div');
      estado.style.marginTop = '8px';
      const fila = document.createElement('div');
      fila.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:10px';
      const nulo = r.estado && /nul|cancel/i.test(r.estado);
      const opciones = [
        ['GANAMOS', 'Ganó GBO'],
        ['NO_GANAMOS', 'Ganó otro'],
        [nulo ? 'NULO' : 'DESIERTO', nulo ? 'Nulo o cancelado' : 'Desierto'],
        ['AUN_NO', 'Aún no sale'],
      ];
      for (const [decision, texto] of opciones) {
        const b = document.createElement('button');
        b.textContent = texto;
        const sugerido = (decision === 'AUN_NO' && !r.publicada) || (decision === 'DESIERTO' && r.estado && /desiert/i.test(r.estado)) || (decision === 'NULO' && nulo);
        b.style.cssText = `padding:7px;border:0;border-radius:6px;font-weight:600;cursor:pointer;background:${sugerido ? '#3FD0F0' : '#fff'};color:#001F3D`;
        b.disabled = !nomenclatura;
        b.addEventListener('click', async () => {
          for (const x of fila.querySelectorAll('button')) x.disabled = true;
          estado.textContent = 'Enviando…';
          const entidad = await entidadDeLaFila(nomenclatura);
          chrome.runtime.sendMessage(
            { tipo: 'buena-pro', datos: { nomenclatura, entidad, decision, estado_ficha: r.estado, ganador: r.ganador, monto: r.monto, evidencia: r.evidencias.join(' | ').slice(0, 480) || null } },
            (resp) => {
              if (resp && resp.ok) estado.textContent = resp.mensaje || 'Registrado en la plataforma.';
              else {
                estado.textContent = (resp && resp.error) || 'No hubo respuesta de la extensión.';
                for (const x of fila.querySelectorAll('button')) x.disabled = false;
              }
            },
          );
        });
        fila.appendChild(b);
      }
      caja.append(fila, estado);
    }

    const limpio = (t) => (t || '').replace(/\s+/g, ' ').trim();
    const sinTildes = (t) => limpio(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

    /** Filas que son de esta tabla y no de una anidada dentro suyo. */
    function filasPropias(tabla) {
      return [...tabla.rows].filter((r) => r.closest('table') === tabla);
    }

    /**
     * Tabla «Listado de acciones del procedimiento» (página «Ver acciones generales al procedimiento»).
     *
     * El SEACE la dibuja dentro de otras tablas de maquetado. Como el texto de una tabla incluye el de
     * las que tiene adentro, la de afuera también parece la buena: por eso se mira solo el encabezado
     * propio de cada una y, entre las que calzan, se toma la más interna.
     */
    function tablaAcciones() {
      // El encabezado puede venir partido en varias filas: una con el título y otra con las columnas.
      const encabezado = (t) => {
        const propias = filasPropias(t);
        const conTh = propias.filter((r) => r.querySelector(':scope > th'));
        const cab = conTh.length ? conTh : propias.slice(0, 2);
        return sinTildes(cab.map((r) => [...r.cells].map((c) => c.textContent).join(' ')).join(' '));
      };
      const calzan = [...document.querySelectorAll('table')].filter((t) => {
        const cab = encabezado(t);
        return /accion/.test(cab) && /motivo de la accion/.test(cab) && /fecha/.test(cab);
      });
      // De afuera hacia adentro, la buena es la más interna; y entre ellas, la que de verdad da filas.
      const porDentro = calzan.slice().sort((a, b) => (a.contains(b) ? 1 : b.contains(a) ? -1 : 0));
      return porDentro.find((t) => leerAcciones(t).length > 0) || porDentro[0];
    }

    function leerAcciones(tabla) {
      return filasPropias(tabla)
        .map((r) => [...r.cells].map((c) => limpio(c.innerText || c.textContent)))
        .filter((c) => c.length >= 4 && /^\d+$/.test(c[0]))
        .map((c) => ({ nro: Number(c[0]), accion: c[1], fecha: c[2] || null, motivo: c[3] || null }));
    }

    /** El enlace «Ver acciones generales al procedimiento» de la ficha (el ícono o el texto, el que sea pulsable). */
    function enlaceAcciones() {
      const texto = [...document.querySelectorAll('a, span, label, td, div')].find(
        (e) => e.children.length === 0 && /ver acciones generales al procedimiento/.test(sinTildes(e.textContent)),
      );
      if (!texto) return null;
      const directo = texto.closest('a, button, [onclick]');
      if (directo) return directo;
      // Texto y botón en celdas distintas de la misma columna: se busca el pulsable en la misma posición de la fila de arriba.
      const celda = texto.closest('td');
      const fila = celda && celda.parentElement;
      const previa = fila && fila.previousElementSibling;
      const arriba = previa && previa.cells[celda.cellIndex];
      return (arriba && arriba.querySelector('a, button, [onclick], img')) || null;
    }

    function enviarAcciones(nomenclatura, acciones, previo) {
      const caja = aviso(['Maximize — Acciones del procedimiento', `Proceso: ${nomenclatura || 'no identificado'}`, `Acciones leídas: ${acciones.length}`]);
      caja.style.top = 'auto';
      caja.style.bottom = '20px';
      const estado = document.createElement('div');
      estado.style.marginTop = '8px';
      const linea = (t, negrita) => {
        const e = document.createElement('div');
        e.textContent = t;
        if (negrita) e.style.fontWeight = '600';
        estado.appendChild(e);
      };
      if (previo && previo.length) {
        linea('Cronograma:', true);
        for (const l of previo) linea(l);
      }
      caja.appendChild(estado);
      const mandar = async () => {
        const cargando = document.createElement('div');
        cargando.textContent = 'Enviando acciones…';
        estado.appendChild(cargando);
        const entidad = await entidadDeLaFila(nomenclatura);
        chrome.runtime.sendMessage({ tipo: 'acciones-seace', datos: { nomenclatura, entidad, acciones } }, (r) => {
          cargando.remove();
          if (r && r.ok) {
            linea(`Acciones: ${r.mensaje}`, true);
            for (const l of r.lineas || []) linea(l);
            if (!(r.lineas || []).length) linea('Sin elevación, suspensión ni postergaciones.');
          } else {
            linea((r && r.error) || 'No hubo respuesta de la extensión.');
          }
        });
      };
      if (!nomenclatura || !acciones.length) {
        linea('No se pudieron leer las acciones en esta página.');
        return;
      }
      if (previo) mandar();
      else {
        const boton = document.createElement('button');
        boton.textContent = 'Enviar acciones a la plataforma';
        boton.style.cssText = 'margin-top:10px;width:100%;padding:8px;border:0;border-radius:6px;font-weight:600;cursor:pointer;background:#fff;color:#001F3D';
        boton.addEventListener('click', () => {
          boton.remove();
          mandar();
        });
        caja.insertBefore(boton, estado);
      }
    }

    setTimeout(async () => {
      const nomenclatura = leerNomenclatura();
      // Página «Ver acciones generales al procedimiento»: se leen las acciones (elevación, pronunciamiento, postergaciones).
      const tAcciones = tablaAcciones();
      if (tAcciones) {
        const previo = await new Promise((resolver) => {
          try {
            chrome.storage.local.get('gbo_acciones', (v) => {
              const m = v && v.gbo_acciones;
              const fresco = m && Date.now() - m.ts < 5 * 60 * 1000;
              const mismo = m && nomenclatura && clave(m.nomenclatura) === clave(nomenclatura);
              chrome.storage.local.remove('gbo_acciones');
              resolver(fresco && mismo ? m.previo || [] : null);
            });
          } catch (_) { resolver(null); }
        });
        enviarAcciones(nomenclatura, leerAcciones(tAcciones), previo);
        return;
      }
      // ¿Se llegó a esta ficha desde «Ver si salió en el SEACE»? Entonces se revisa la buena pro en lugar del cronograma.
      const modo = await new Promise((resolver) => {
        try {
          chrome.storage.local.get('gbo_modo', (v) => {
            const m = v && v.gbo_modo;
            const fresco = m && Date.now() - m.ts < 30 * 60 * 1000;
            const mismo = m && nomenclatura && clave(m.nomenclatura) === clave(nomenclatura);
            resolver(fresco && mismo ? m.modo : 'cronograma');
          });
        } catch (_) { resolver('cronograma'); }
      });
      if (modo === 'buenapro') {
        panelBuenaPro(nomenclatura);
        return;
      }
      const cronograma = leerCronograma();
      const tabla = document.getElementById(ID.cronograma);
      const html_hash = tabla ? await huella(tabla.outerHTML) : null;

      const caja = aviso([
        'Maximize — Cartera de procesos',
        `Proceso: ${nomenclatura || 'no identificado'}`,
        `Etapas leídas del cronograma: ${cronograma.length}`,
      ]);
      caja.style.top = 'auto';
      caja.style.bottom = '20px';

      const listo = Boolean(nomenclatura && cronograma.length);
      const boton = document.createElement('button');
      boton.textContent = listo ? 'Enviar a la plataforma' : 'No se puede enviar: falta información';
      boton.disabled = !listo;
      boton.style.cssText = 'margin-top:10px;width:100%;padding:8px;border:0;border-radius:6px;font-weight:600;cursor:pointer;background:#fff;color:#001F3D';
      const estado = document.createElement('div');
      estado.style.marginTop = '8px';
      caja.append(boton, estado);

      boton.addEventListener('click', async () => {
        boton.disabled = true;
        estado.textContent = 'Enviando…';
        // Contexto de la fila de la que se abrió esta ficha (si es del mismo proceso y reciente): reinicio y fecha de publicación.
        const contexto = await new Promise((resolver) => {
          try {
            chrome.storage.local.get('gbo_contexto', (v) => {
              const c = v && v.gbo_contexto;
              const fresco = c && Date.now() - c.ts < 30 * 60 * 1000;
              const mismo = c && c.nomenclatura && nomenclatura && clave(c.nomenclatura) === clave(nomenclatura);
              resolver(fresco && mismo ? { reiniciado_desde: c.reiniciado_desde || null, publicado: c.publicado || null, entidad: c.entidad || null } : null);
            });
          } catch (_) { resolver(null); }
        });
        chrome.runtime.sendMessage({ tipo: 'captura-ficha', datos: { nomenclatura, cronograma, html_hash, contexto } }, (r) => {
          if (r && r.ok && r.destino === 'OPORTUNIDAD') {
            // Oportunidad detectada (cola de fichas): no hay marca de revisión ni acciones que leer.
            const fmt = (v) => (v ? v.replace(/^(\d{4})-(\d{2})-(\d{2})/, '$3/$2/$1') : '—');
            estado.textContent = '';
            const linea = (t, negrita) => {
              const e = document.createElement('div');
              e.textContent = t;
              if (negrita) e.style.fontWeight = '600';
              estado.appendChild(e);
            };
            linea('Oportunidad detectada: ficha guardada.', true);
            linea(r.presentacion ? `Presentación: ${fmt(r.presentacion)}` : 'La ficha no trae fecha de presentación.');
            for (const d of (r.detalle || []).filter((x) => x.clase === 'CAMBIO')) linea(`${d.tipo === 'PRESENTACION' ? 'Presentación' : d.tipo === 'INTEGRACION' ? 'Integración' : 'Consultas'}: ${fmt(d.antes)} → ${fmt(d.despues)}`);
            if (r.etapas_no_reconocidas && r.etapas_no_reconocidas.length) linea(`Etapas no reconocidas: ${r.etapas_no_reconocidas.join(', ')}.`);
            boton.textContent = 'Enviado';
          } else if (r && r.ok) {
            const NOMBRE = { CONVOCATORIA: 'Convocatoria', CONSULTAS: 'Consultas', INTEGRACION: 'Integración', PRESENTACION: 'Presentación', BUENA_PRO: 'Buena pro', CONSENTIMIENTO: 'Consentimiento' };
            const fmt = (v) => (v ? v.replace(/^(\d{4})-(\d{2})-(\d{2})/, '$3/$2/$1') : '—');
            const reales = (r.detalle || []).filter((d) => d.clase === 'CAMBIO' || d.clase === 'DIFERENCIA');
            estado.textContent = '';
            const linea = (t, negrita) => {
              const e = document.createElement('div');
              e.textContent = t;
              if (negrita) e.style.fontWeight = '600';
              estado.appendChild(e);
            };
            if (reales.length) {
              linea(`${reales.length} ${reales.length === 1 ? 'fecha actualizada' : 'fechas actualizadas'}:`, true);
              for (const d of reales) linea(`${NOMBRE[d.tipo] || d.tipo}: ${fmt(d.antes)} → ${fmt(d.despues)}`);
            } else {
              linea('Sin cambios en las fechas: coinciden con la plataforma.', true);
            }
            if (r.fechas_nuevas) linea(`${r.fechas_nuevas} ${r.fechas_nuevas === 1 ? 'fecha nueva agregada' : 'fechas nuevas agregadas'}.`);
            if (r.bases_integradas) linea('Bases integradas: el proceso se reinició desde la integración de las bases.', true);
            else if (r.reinicio) linea(r.reinicio, true);
            linea('Se quitó la marca de revisión.');
            if (r.etapas_no_reconocidas && r.etapas_no_reconocidas.length) linea(`Etapas no reconocidas: ${r.etapas_no_reconocidas.join(', ')}.`);
            if (r.advertencia) linea(r.advertencia);
            boton.textContent = 'Enviado';
            // Siguiente lectura: las acciones del procedimiento (elevación, pronunciamiento). La extensión abre esa página sola.
            const enlace = enlaceAcciones();
            if (enlace) {
              const previo = [...estado.children].map((e) => e.textContent).filter((t) => t && !/^Se quit/.test(t));
              chrome.storage.local.set({ gbo_acciones: { nomenclatura, ts: Date.now(), previo } }, () => {
                linea('Abriendo «Ver acciones generales al procedimiento»…', true);
                setTimeout(() => enlace.click(), 900);
              });
            } else {
              linea('Esta ficha no muestra «Ver acciones generales al procedimiento»: para leer las elevaciones hay que abrirlo a mano.');
            }
          } else {
            boton.disabled = false;
            estado.textContent = (r && r.error) || 'No hubo respuesta de la extensión.';
          }
        });
      });
    }, 800);
  }
})();
