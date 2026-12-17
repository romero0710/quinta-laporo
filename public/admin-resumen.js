// Panel admin — pestaña "Resumen del mes": números del bot y de las reservas, comparados con el mes anterior.
// Todo se arma con textContent (los títulos de anuncios vienen de Meta, nunca se insertan como HTML).
(function () {
  const $ = (id) => document.getElementById(id);
  const bodyEl = $("resumenBody");
  const mesEl = $("resumenMes");
  const csvEl = $("resumenCsv");
  const ingresosEl = $("ingresosBody");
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
    const comparacion = el("p", "hint", p ? (p.hasta_dia ? `Los +/− comparan con los mismos días de ${nombreMes(p.mes)} (del 1 al ${p.hasta_dia}), porque este mes todavía no terminó.` : `Los +/− comparan con ${nombreMes(p.mes)}.`) : "Todavía no hay datos del mes anterior para comparar.");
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

    // Web pública: cuántos entraron, cuántos calcularon precio y cuántos tocaron WhatsApp.
    const w = r.web || { visitas: 0, personas: 0, calculos: 0, whatsapp: 0, fuentes: {} };
    const tituloWeb = el("h3", "resumen__titulo", "Tu web");
    const cuadrosWeb = el("div", "stats");
    cuadrosWeb.append(
      stat("Personas que entraron", w.personas, { anterior: ant((x) => x.web && x.web.personas), detalle: `${num(w.visitas)} ${w.visitas === 1 ? "visita" : "visitas"} en total` }),
      stat("Calcularon el precio", w.calculos, { anterior: ant((x) => x.web && x.web.calculos), detalle: `${pct(w.calculos, w.personas)} de los que entraron` }),
      stat("Tocaron WhatsApp", w.whatsapp, { anterior: ant((x) => x.web && x.web.whatsapp), detalle: `${pct(w.whatsapp, w.personas)} de los que entraron`, destacado: true }),
    );
    const fuentes = Object.entries(w.fuentes || {}).sort((a, b) => b[1] - a[1]);
    const deDonde = el("p", "hint", fuentes.length ? "De dónde vinieron: " + fuentes.map(([f, n]) => `${f} ${n}`).join(" · ") : "Todavía no hay visitas registradas este mes.");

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

    bodyEl.replaceChildren(comparacion, cuadros, avisos, tituloWeb, cuadrosWeb, deDonde, titulo, wrap, nota);
  }

  // Ingresos del mes: sale de las reservas (señas y saldos cobrados), no de lo que cotizó el bot.
  const MES_C = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const fd = (f) => { const [, m, d] = f.split("-").map(Number); return `${d} ${MES_C[m - 1]}`; };
  function tabla(columnas, filas, total) {
    const t = el("table", "tabla");
    const th = el("tr");
    for (const c of columnas) th.append(el("th", null, c));
    const thead = el("thead");
    thead.append(th);
    const tb = el("tbody");
    for (const f of filas) {
      const tr = el("tr");
      f.forEach((v, i) => {
        const td = el("td", null, v);
        if (i) td.dataset.label = columnas[i];
        tr.append(td);
      });
      tb.append(tr);
    }
    t.append(thead, tb);
    if (total !== undefined) {
      const tf = el("tfoot");
      const tr = el("tr");
      tr.append(el("td", null, "Total"));
      for (let i = 1; i < columnas.length - 1; i++) tr.append(el("td"));
      const td = el("td", null, plata(total));
      td.dataset.label = columnas[columnas.length - 1];
      tr.append(td);
      tf.append(tr);
      t.append(tf);
    }
    return t;
  }
  function tarjetaTabla(titulo, ayuda, contenido) {
    const c = el("div", "card");
    c.append(el("h2", null, titulo), el("p", "hint", ayuda));
    const w = el("div", "tabla-wrap tabla-wrap--plana");
    w.append(contenido);
    c.append(w);
    return c;
  }
  function pintarIngresos(i) {
    const cuadros = el("div", "kpis");
    const pct = i.cobrado + i.falta_cobrar ? Math.round((i.cobrado / (i.cobrado + i.falta_cobrar)) * 100) : 0;
    const heroe = stat(`Entró en ${nombreMes(i.mes).split(" ")[0]}`, i.cobrado, { esPlata: true, destacado: true,
      detalle: `${i.entradas.length} pago${i.entradas.length === 1 ? "" : "s"} entre señas y saldos${i.falta_cobrar ? ` · ${pct}% de lo del mes` : ""}` });
    const medidor = el("div", "medidor");
    const barra = el("i");
    barra.style.width = pct + "%";
    medidor.append(barra);
    if (i.cobrado + i.falta_cobrar) heroe.append(medidor);
    cuadros.append(
      heroe,
      stat("Falta cobrar", i.falta_cobrar, { esPlata: true,
        detalle: `saldos de ${i.falta.length} estadía${i.falta.length === 1 ? "" : "s"} del mes` + (i.senas_esperando_n ? ` · y ${plata(i.senas_esperando)} en ${i.senas_esperando_n} seña${i.senas_esperando_n === 1 ? "" : "s"} que esperás` : "") }),
      stat("Depósitos en tu poder", i.depositos_en_poder, { esPlata: true, detalle: "se devuelven, no son ingreso" }),
    );
    const dos = el("div", "dos");
    dos.append(
      tarjetaTabla("Lo que entró", "Señas y saldos cobrados en el mes. Los depósitos no cuentan.",
        i.entradas.length ? tabla(["Huésped", "Fecha", "Concepto", "Monto"], i.entradas.map((e) => [e.nombre, fd(e.fecha), e.concepto, plata(e.monto)]), i.cobrado)
          : el("p", "vacio", "Todavía no registraste pagos este mes.")),
      tarjetaTabla("Falta cobrar", "Saldos de las estadías del mes, que se cobran al llegar.",
        i.falta.length ? tabla(["Huésped", "Llega", "Saldo"], i.falta.map((e) => [e.nombre, fd(e.entrada), plata(e.monto)]), i.falta_cobrar)
          : el("p", "vacio", "No falta cobrar nada este mes.")),
    );
    ingresosEl.replaceChildren(cuadros, dos);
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
      const ing = await fetch("/api/admin/ingresos?mes=" + encodeURIComponent(mesElegido), { cache: "no-store" }).then((r) => r.json()).catch(() => null);
      if (ing && ing.ok) pintarIngresos(ing);
      else ingresosEl.replaceChildren(el("p", "vacio", "No se pudieron cargar los ingresos."));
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
