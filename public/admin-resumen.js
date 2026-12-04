// Panel admin — pestaña "Resumen del mes": números del bot y de las reservas, comparados con el mes anterior.
// Todo se arma con textContent (los títulos de anuncios vienen de Meta, nunca se insertan como HTML).
(function () {
  const $ = (id) => document.getElementById(id);
  const bodyEl = $("resumenBody");
  const mesEl = $("resumenMes");
  const csvEl = $("resumenCsv");
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

  let mesElegido = "";

  function el(tag, cls, texto) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (texto !== undefined && texto !== null) e.textContent = texto;
    return e;
  }
  const num = (n) => Number(n || 0).toLocaleString("es-AR");
  const plata = (n) => "$" + num(n);
  const nombreMes = (mes) => {
    const [a, m] = mes.split("-").map(Number);
    return `${MESES[m - 1]} ${a}`;
  };
  const pct = (parte, total) => (total ? Math.round((parte / total) * 100) + "%" : "–");

  // "+3 vs. oct" / "−2 vs. oct". En plata, la diferencia en pesos.
  function delta(actual, anterior, { esPlata } = {}) {
    if (anterior === undefined) return null;
    const d = actual - anterior;
    const cls = d > 0 ? "delta--sube" : d < 0 ? "delta--baja" : "delta--igual";
    const signo = d > 0 ? "+" : d < 0 ? "−" : "=";
    const valor = d === 0 ? "" : esPlata ? plata(Math.abs(d)) : num(Math.abs(d));
    return el("span", "delta " + cls, `${signo}${valor}`);
  }

  function stat(label, valor, { anterior, detalle, esPlata, destacado } = {}) {
    const card = el("div", "stat" + (destacado ? " stat--destacado" : ""));
    card.append(el("div", "stat__label", label));
    const v = el("div", "stat__valor", esPlata ? plata(valor) : num(valor));
    const d = delta(valor, anterior, { esPlata });
    if (d) v.append(d);
    card.append(v);
    if (detalle) card.append(el("div", "stat__detalle", detalle));
    return card;
  }

  function pintar(data) {
    const r = data.actual;
    const p = data.anterior; // null si el mes anterior no tuvo movimiento
    const ant = (get) => (p ? get(p) : undefined);
    const comparacion = el("p", "hint", p ? `Los +/− comparan con ${nombreMes(p.mes)}.` : "Todavía no hay datos del mes anterior para comparar.");
    comparacion.style.marginTop = "0";
    comparacion.style.marginBottom = "0.8rem";

    const cuadros = el("div", "stats");
    cuadros.append(
      stat("Conversaciones", r.conversaciones, {
        anterior: ant((x) => x.conversaciones),
        detalle: `WhatsApp ${r.por_canal.WhatsApp} · Instagram ${r.por_canal.Instagram} · Messenger ${r.por_canal.Messenger}`,
      }),
      stat("Reservas confirmadas", r.reservas.confirmadas, {
        anterior: ant((x) => x.reservas.confirmadas),
        detalle: `${plata(r.confirmado_monto)} · de ${r.reservas.total} pedidas`,
        destacado: true,
      }),
      stat("Pidieron reservar", r.reservas.total, {
        anterior: ant((x) => x.reservas.total),
        detalle: `${r.reservas.pendientes} pendiente${r.reservas.pendientes === 1 ? "" : "s"} · ${r.reservas.caidas} no se concretó`,
      }),
      stat("Plata cotizada", r.cotizado, { anterior: ant((x) => x.cotizado), esPlata: true, detalle: "en los pedidos de reserva" }),
      stat("Calificados", r.calificados, {
        anterior: ant((x) => x.calificados),
        detalle: `${pct(r.calificados, r.conversaciones)} de las charlas (reservar o visitar)`,
      }),
      stat("Curiosos", r.curiosos, {
        anterior: ant((x) => x.curiosos),
        detalle: `${pct(r.curiosos, r.conversaciones)} · el bot los resolvió solo`,
      }),
      stat("Fuera de horario", r.fuera_de_horario, {
        anterior: ant((x) => x.fuera_de_horario),
        detalle: "escribieron entre las 22 y las 8",
      }),
      stat("Intervino el dueño", r.intervino, {
        anterior: ant((x) => x.intervino),
        detalle: "charlas donde escribiste a mano",
      }),
    );

    const avisos = el("p", "hint");
    avisos.textContent = `Avisos del mes: ${r.avisos.reservar} reservar · ${r.avisos.visitar} visitar · ${r.avisos.consulta} consulta · ` +
      `${r.avisos.descuento} descuento · ${r.avisos.queja} queja`;

    const titulo = el("h3", "resumen__titulo", "Por anuncio");
    const wrap = el("div", "tabla-wrap");
    if (!r.por_anuncio.length) {
      wrap.append(el("p", "vacio", "Sin conversaciones este mes."));
    } else {
      const tabla = el("table", "tabla");
      const head = el("tr");
      for (const h of ["Anuncio", "Consultas", "Calificados", "Confirmadas", "Confirmado"]) head.append(el("th", null, h));
      const thead = el("thead");
      thead.append(head);
      const tbody = el("tbody");
      for (const a of r.por_anuncio) {
        const tr = el("tr");
        const nombre = el("td", null, a.nombre);
        if (a.id) nombre.title = "Id del anuncio: " + a.id;
        const celda = (label, valor) => {
          const td = el("td", null, valor);
          td.dataset.label = label; // en el celular cada anuncio se ve como tarjeta con su etiqueta
          return td;
        };
        tr.append(nombre, celda("Consultas", num(a.consultas)), celda("Calificados", num(a.calificados)),
          celda("Confirmadas", num(a.confirmadas)), celda("Confirmado", plata(a.confirmado_monto)));
        tbody.append(tr);
      }
      tabla.append(thead, tbody);
      wrap.append(tabla);
    }
    const nota = el("p", "hint", "Los anuncios se empiezan a registrar desde esta versión del panel: las charlas anteriores aparecen como \"Sin anuncio\".");

    bodyEl.replaceChildren(comparacion, cuadros, avisos, titulo, wrap, nota);
  }

  function pintarMeses(meses, actual) {
    const opciones = meses.map((m) => {
      const o = el("option", null, nombreMes(m).replace(/^./, (c) => c.toUpperCase()));
      o.value = m;
      o.selected = m === actual;
      return o;
    });
    mesEl.replaceChildren(...opciones);
  }

  async function cargar() {
    bodyEl.replaceChildren(el("p", "vacio", "Cargando…"));
    try {
      const url = "/api/admin/resumen" + (mesElegido ? "?mes=" + encodeURIComponent(mesElegido) : "");
      const res = await fetch(url, { cache: "no-store" });
      if (res.status === 401) throw new Error("Sesión vencida, volvé a entrar.");
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "No se pudo cargar el resumen.");
      mesElegido = data.actual.mes;
      pintarMeses(data.meses, mesElegido);
      csvEl.href = "/api/admin/resumen.csv?mes=" + encodeURIComponent(mesElegido);
      pintar(data);
    } catch (e) {
      bodyEl.replaceChildren(el("p", "vacio", e.message));
    }
  }

  mesEl.addEventListener("change", () => {
    mesElegido = mesEl.value;
    cargar();
  });

  window.QLPResumen = { cargar };
})();
