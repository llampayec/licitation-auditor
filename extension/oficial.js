/**
 * Contrasta la obra de una experiencia contra el registro oficial, desde el portal mismo.
 *
 * El reporte de verificación enlaza aquí con la obra en el fragmento de la dirección
 * («#gbo=…»), de modo que la extensión sabe qué obra se está verificando sin que nadie
 * copie ni pegue nada.
 *
 * Los dos portales no se tratan igual, y la diferencia la impone cada uno:
 *
 *  - **Infobras** expone una API en su propio origen que responde por nombre de obra y devuelve el
 *    CUI y el código SNIP. Se consulta sola y se ofrecen los candidatos; una persona confirma cuál
 *    es la obra, porque el nombre del certificado casi nunca coincide con el oficial.
 *  - **Invierte.pe** pide un captcha. Ahí esto llena el código y señala dónde escribir y dónde
 *    pulsar, y nada más: resolver un captcha por cuenta de la persona no se hace.
 *
 * Igual que en el SEACE: la flecha solo señala, nunca pulsa. Y los textos de la página se ponen
 * siempre con textContent, nunca con innerHTML.
 */
(() => {
  const INFOBRAS = /infobras\.contraloria\.gob\.pe/i.test(location.host);

  /** La obra que se está verificando, puesta por el reporte en el fragmento de la dirección. */
  function obraDelEnlace() {
    const m = /#gbo=(.+)$/.exec(location.hash);
    if (!m) return null;
    try {
      const d = JSON.parse(decodeURIComponent(m[1]));
      return d && d.e && d.n ? { experiencia: String(d.e), nombre: String(d.n), cui: d.c ? String(d.c) : null } : null;
    } catch {
      return null;
    }
  }

  function aviso(lineas) {
    const previo = document.getElementById('gbo-aviso');
    if (previo) previo.remove();
    const caja = document.createElement('div');
    caja.id = 'gbo-aviso';
    caja.style.cssText =
      'position:fixed;top:12px;right:12px;z-index:999999;width:370px;max-height:80vh;overflow:auto;background:#001F3D;color:#fff;padding:12px 16px;border-radius:8px;font:13px/1.45 -apple-system,sans-serif;box-shadow:0 4px 10px rgba(0,0,0,.25)';
    const marca = document.createElement('div');
    marca.textContent = 'M';
    marca.style.cssText =
      'float:left;margin:0 10px 0 0;width:26px;height:26px;border-radius:6px;background:#fff;color:#001F3D;font:700 15px/26px -apple-system,sans-serif;text-align:center';
    caja.appendChild(marca);
    for (const l of lineas) linea(caja, l);
    document.body.appendChild(caja);
    return caja;
  }

  function linea(caja, texto, fuerte) {
    const p = document.createElement('div');
    p.textContent = texto; // nunca innerHTML: el texto viene del portal o de la dirección
    if (fuerte) p.style.fontWeight = '600';
    p.style.marginTop = '4px';
    caja.appendChild(p);
    return p;
  }

  function boton(caja, texto, alPulsar) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = texto;
    b.style.cssText =
      'margin-top:8px;width:100%;padding:8px;border:0;border-radius:6px;font-weight:600;cursor:pointer;background:#fff;color:#001F3D;text-align:left';
    b.addEventListener('click', alPulsar);
    caja.appendChild(b);
    return b;
  }

  /** Flecha que rebota sobre un elemento para indicar el siguiente paso. Solo señala: nunca pulsa. */
  let intervalo = null;
  function flechaSobre(obtener) {
    clearInterval(intervalo);
    document.getElementById('gbo-flecha')?.remove();
    if (!document.getElementById('gbo-flecha-estilo')) {
      const css = document.createElement('style');
      css.id = 'gbo-flecha-estilo';
      css.textContent =
        '@keyframes gbo-rebote{0%,100%{transform:translateY(0)}50%{transform:translateY(-12px)}}' +
        '#gbo-flecha svg{animation:gbo-rebote 0.9s ease-in-out infinite}' +
        '@media (prefers-reduced-motion: reduce){#gbo-flecha svg{animation:none}}';
      document.head.appendChild(css);
    }
    const flecha = document.createElement('div');
    flecha.id = 'gbo-flecha';
    flecha.style.cssText = 'position:absolute;z-index:999998;pointer-events:none;width:44px;height:44px';
    flecha.innerHTML =
      '<svg width="44" height="44" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21 3 10h5V3h8v7h5z" fill="#1D5FA8" stroke="#FFFFFF" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    document.body.appendChild(flecha);
    const colocar = () => {
      const e = obtener();
      if (!e || !e.isConnected || e.offsetParent === null) {
        flecha.style.display = 'none';
        return;
      }
      const r = e.getBoundingClientRect();
      flecha.style.display = '';
      flecha.style.left = `${window.scrollX + r.left + r.width / 2 - 22}px`;
      flecha.style.top = `${window.scrollY + r.top - 52}px`;
    };
    colocar();
    intervalo = setInterval(colocar, 500);
  }

  const enviar = (datos) =>
    new Promise((resolver) => chrome.runtime.sendMessage({ tipo: 'obra-oficial', datos }, (r) => resolver(r || { ok: false, error: 'Sin respuesta de la extensión.' })));

  const corto = (t, n = 64) => (t && t.length > n ? `${t.slice(0, n)}…` : t || '');

  // ------------------------------------------------------------------------------------- Infobras

  /** «9/09/2012 00:00:00» como lo escribe el portal, a la forma que guarda la plataforma. */
  function fechaIso(t) {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(t || '').trim());
    return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
  }

  /**
   * El detalle de una obra: fechas, estado y quién la ejecutó.
   *
   * Es lo que vuelve comprobable el certificado. Las fechas oficiales se contrastan contra las del
   * papel, y el ejecutor sirve para revisar los roles: GBO acredita supervisión, de modo que el
   * ejecutor del registro normalmente *no* es el consorcio del certificado, y eso no es un error
   * sino lo esperado. Por eso se guarda para mirarlo, no para reclamar.
   */
  async function detalleInfobras(codigo) {
    const r = await fetch(`/InfobrasWeb/Mapa/MapaEstadistico/Obra?codigo=${encodeURIComponent(codigo)}`, {
      headers: { Accept: 'application/json' },
      credentials: 'omit',
    });
    if (!r.ok) return null;
    const j = await r.json();
    const o = j && j.Result;
    if (!o) return null;
    return {
      cui: o.CUI != null ? String(o.CUI) : null,
      nombre: o.NombreObra || null,
      estado: o.Estado || null,
      fecha_inicio: fechaIso(o.FechaInicio),
      fecha_fin: fechaIso(o.FechaFin),
      contratista: (o.EmpresaContratista || '').trim() || null,
      entidad: (o.EntidadNombre || '').trim() || null,
    };
  }

  /** Las obras que Infobras devuelve para un nombre. Endpoint interno: si cambia, se avisa y no se rompe nada. */
  async function candidatosInfobras(nombre) {
    const r = await fetch(`/infobrasweb/Mapa/busqueda/obrasnombre?term=${encodeURIComponent(nombre)}`, {
      headers: { Accept: 'application/json' },
      credentials: 'omit',
    });
    if (!r.ok) throw new Error(`el portal respondió ${r.status}`);
    const j = await r.json();
    const lista = Array.isArray(j) ? j : j && Array.isArray(j.Result) ? j.Result : [];
    return lista.slice(0, 8).map((o) => ({
      codigo: o.Codigo != null ? String(o.Codigo) : null,
      // El buscador solo llena «Codigo» y «NombreObra»: el resto del objeto viene en null aunque
      // los campos existan. Lo demás se pide en el detalle, que sí los trae.
      cui: o.CodigoUnico != null ? String(o.CodigoUnico) : null,
      snip: o.CodigoSnip != null ? String(o.CodigoSnip) : null,
      nombre: o.NombreObra || null,
      estado: null,
    }));
  }

  /**
   * Palabras que aparecen en el nombre de media obra pública del país y no distinguen nada.
   *
   * No se descartan por ser comunes en español, sino porque el buscador tope en cinco resultados:
   * pedir «carretera» devuelve cinco obras cualesquiera que contienen esa palabra, y ninguna tiene
   * por qué ser la nuestra.
   */
  const GENERICAS = new Set([
    'obra', 'obras', 'proyecto', 'servicio', 'servicios', 'mejoramiento', 'creacion', 'construccion',
    'rehabilitacion', 'ampliacion', 'instalacion', 'reconstruccion', 'carretera', 'camino', 'vial',
    'puente', 'puentes', 'tramo', 'tramos', 'distrito', 'provincia', 'departamento', 'region',
    'supervision', 'consorcio', 'paquete', 'sector', 'centro', 'poblado', 'nuevo', 'nueva',
  ]);

  const sinTildes = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  /**
   * Los términos con que vale la pena preguntarle al registro, de más raro a menos.
   *
   * El buscador hace coincidencia **literal** sobre el nombre oficial: «Carretera Ingenio
   * Chachapoyas» devuelve cero porque esa frase exacta no está en ningún nombre, mientras que
   * «Chachapoyas» devuelve cinco. Buscar con la frase entera era pedir que el certificado y el
   * registro escribieran la obra igual, que es justo lo que nunca pasa. Se pregunta palabra por
   * palabra y se juntan los resultados.
   *
   * Más largo es, en la práctica, más raro: los topónimos que identifican una obra —Saramiriza,
   * Pucapampa, Menocucho— son largos, y lo corto y genérico ya está fuera por la lista de arriba.
   */
  function terminosDe(nombre) {
    const palabras = nombre
      .split(/[^\p{L}\p{N}]+/u)
      .filter((p) => p.length > 4 && !GENERICAS.has(sinTildes(p).toLowerCase()));
    const unicas = [...new Set(palabras)].sort((a, b) => b.length - a.length).slice(0, 4);
    if (unicas.length) return unicas;
    // Sin nada distintivo, el nombre entero es mejor que nada: al menos dirá que no hay resultados.
    const largas = nombre.split(/[^\p{L}\p{N}]+/u).filter((p) => p.length > 4);
    return largas.length ? [largas[0]] : [nombre];
  }

  /** Lo que devuelven todos los términos juntos, sin repetir obras. */
  async function buscarPorTerminos(nombre) {
    const vistos = new Map();
    const fallos = [];
    for (const t of terminosDe(nombre)) {
      let lista = [];
      try {
        lista = await candidatosInfobras(t);
      } catch (e) {
        fallos.push(`${t}: ${e.message}`);
        continue;
      }
      for (const c of lista) if (c.codigo && !vistos.has(c.codigo)) vistos.set(c.codigo, c);
      if (vistos.size >= 12) break;
    }
    if (!vistos.size && fallos.length) throw new Error(fallos[0]);
    return [...vistos.values()];
  }

  async function enInfobras(obra) {
    const caja = aviso(['Maximize — Contrastar la obra', `Obra: ${corto(obra.nombre, 90)}`]);
    const estado = linea(caja, 'Consultando el registro de Infobras…');
    let candidatos;
    try {
      candidatos = await buscarPorTerminos(obra.nombre);
    } catch (e) {
      estado.textContent = `No se pudo consultar el registro (${e.message}).`;
      linea(caja, 'Busque la obra a mano en esta página y vuelva a intentarlo.');
      flechaSobre(() => document.getElementById('searchBtn'));
      return;
    }
    if (!candidatos.length) {
      estado.textContent = 'El registro no devolvió ninguna obra con ese nombre.';
      linea(caja, 'Pruebe a buscarla a mano: el nombre oficial puede ser distinto al del certificado.');
      flechaSobre(() => document.getElementById('searchBtn'));
      return;
    }
    estado.textContent = `${candidatos.length} ${candidatos.length === 1 ? 'obra encontrada' : 'obras encontradas'}. Confirme cuál es:`;
    for (const c of candidatos) {
      const partes = [c.cui ? `CUI ${c.cui}` : null, c.snip ? `SNIP ${c.snip}` : null].filter(Boolean).join(' · ');
      boton(caja, `${corto(c.nombre, 70)}${partes ? `\n${partes}` : ''}`, async () => {
        const esperando = linea(caja, 'Pidiendo el detalle de la obra…');
        let detalle = null;
        try {
          detalle = c.codigo ? await detalleInfobras(c.codigo) : null;
        } catch {
          /* el detalle es un extra: sin él se guarda igual lo que ya se tiene */
        }
        esperando.remove();
        const r = await enviar({ experiencia: obra.experiencia, fuente: 'INFOBRAS', ...c, ...(detalle || {}) });
        linea(caja, r.ok ? r.mensaje : r.error, true);
        if (!detalle) linea(caja, 'No se pudo traer el detalle: quedaron los códigos, faltan las fechas de la obra.');
      }).style.whiteSpace = 'pre-line';
    }
    linea(caja, 'Ninguna de estas es la obra: búsquela a mano en la página.');
  }

  // ---------------------------------------------------------------------------------- Invierte.pe

  /**
   * Llena el filtro y señala el captcha.
   *
   * Lo que se escribe es el CUI si ya se conoce —lo da Infobras— porque buscar por código deja a la
   * persona un solo captcha en vez de una búsqueda por nombre. Después de buscar, la persona vuelve
   * aquí y escribe el código que vio: la tabla de resultados no se lee sola porque está detrás del
   * captcha, y adivinar su estructura sería frágil.
   */
  function enInvierte(obra) {
    const campoCodigo = document.getElementById('txtCodigoFiltro');
    const campoNombre = document.getElementById('txtNombreFiltro');
    const captcha = document.getElementById('txtCaptchaText');
    const caja = aviso(['Maximize — Contrastar la obra', `Obra: ${corto(obra.nombre, 90)}`]);

    if (obra.cui && campoCodigo) {
      campoCodigo.value = obra.cui;
      campoCodigo.dispatchEvent(new Event('input', { bubbles: true }));
      linea(caja, `Llenado el CUI ${obra.cui}.`);
    } else if (campoNombre) {
      campoNombre.value = terminosDe(obra.nombre)[0] || obra.nombre;
      campoNombre.dispatchEvent(new Event('input', { bubbles: true }));
      linea(caja, 'Llenado el nombre de la obra en el filtro.');
    } else {
      linea(caja, 'No se encontraron los campos del filtro en esta página.');
      return;
    }

    linea(caja, 'Escriba el código de la imagen y pulse Buscar. El captcha lo resuelve usted.');
    flechaSobre(() => (captcha && captcha.offsetParent ? captcha : document.getElementById('btnBuscar')));

    const estado = linea(caja, 'Esperando los resultados…');
    esperarResultados(caja, estado, obra);
  }

  /**
   * Lee la tabla de resultados cuando aparece, en vez de pedir que alguien copie el código.
   *
   * Antes esto pedía escribir a mano el CUI que mostraba el portal. Una oferta se descalifica por
   * información que no corresponde a la realidad, y un número transcrito a mano entre dos pantallas
   * es exactamente donde esa información se produce. El captcha lo sigue resolviendo la persona;
   * lo que ya no hace es copiar.
   *
   * Las columnas se buscan por su nombre y no por su posición: el portal puede reordenarlas sin
   * avisar, y leer la cuarta celda de cada fila es una suposición que algún día va a estar mal.
   */
  function esperarResultados(caja, estado, obra) {
    const COLS = {
      cui: /único de inversiones/i,
      snip: /c[óo]digo snip/i,
      nombre: /nombre de la inversi[óo]n/i,
      estadoInv: /estado de la inversi[óo]n/i,
      situacion: /situaci[óo]n/i,
      fase: /fase de ejecuci[óo]n/i,
    };

    const leer = () => {
      const tabla = document.getElementById('tblResultado');
      if (!tabla) return null;
      const cabeceras = [...tabla.querySelectorAll('thead th')].map((h) => h.textContent.trim());
      const indice = {};
      for (const [clave, patron] of Object.entries(COLS)) {
        const i = cabeceras.findIndex((h) => patron.test(h));
        if (i >= 0) indice[clave] = i;
      }
      if (indice.cui === undefined) return null;
      const filas = [];
      for (const tr of tabla.querySelectorAll('tbody tr')) {
        const celdas = [...tr.children].map((td) => td.textContent.trim().replace(/\s+/g, ' '));
        if (celdas.length < cabeceras.length) continue; // la fila de «ingrese un criterio…»
        const f = {};
        for (const [clave, i] of Object.entries(indice)) f[clave] = celdas[i] || null;
        if (/^\d{4,12}$/.test(f.cui || '')) filas.push(f);
      }
      return filas.length ? filas : null;
    };

    let intentos = 0;
    const reloj = setInterval(() => {
      const filas = leer();
      if (!filas) {
        if (++intentos > 600) {
          clearInterval(reloj);
          estado.textContent = 'No llegaron resultados. Busque a mano y vuelva a abrir este enlace.';
        }
        return;
      }
      clearInterval(reloj);
      clearInterval(intervalo);
      document.getElementById('gbo-flecha')?.remove();
      estado.textContent = `${filas.length} ${filas.length === 1 ? 'inversión encontrada' : 'inversiones encontradas'}. Confirme cuál es la obra:`;
      for (const f of filas.slice(0, 8)) {
        const detalle = [f.cui ? `CUI ${f.cui}` : null, f.snip ? `SNIP ${f.snip}` : null, f.estadoInv, f.fase]
          .filter(Boolean)
          .join(' · ');
        boton(caja, `${corto(f.nombre || 'Sin nombre', 70)}${detalle ? `\n${detalle}` : ''}`, async () => {
          const r = await enviar({
            experiencia: obra.experiencia,
            fuente: 'INVIERTE',
            cui: f.cui,
            snip: f.snip || null,
            nombre: f.nombre || null,
            estado: f.estadoInv || f.situacion || null,
          });
          linea(caja, r.ok ? r.mensaje : r.error, true);
        }).style.whiteSpace = 'pre-line';
      }
      linea(caja, 'Ninguna de estas es la obra: afine el filtro y busque otra vez.');
    }, 500);
  }

  // ------------------------------------------------------------------------------------- arranque

  function arrancar() {
    const obra = obraDelEnlace();
    if (!obra) return; // se llegó al portal por cuenta propia: la extensión no estorba
    if (INFOBRAS) enInfobras(obra);
    else enInvierte(obra);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arrancar);
  else arrancar();
  window.addEventListener('hashchange', arrancar);
})();
