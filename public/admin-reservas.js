// Panel admin — "Reservas": cada reserva avanza por etapas, desde el pedido hasta la devolución del depósito.
// La ficha de cada una guarda fechas, pagos, depósito, comprobantes y notas.
// Todo se arma con textContent / value (nombres y notas vienen de la gente), nunca como HTML.
(function () {
  const $ = (id) => document.getElementById(id);
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const MES_C = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const ETAPAS = [
    ["pide", "Pidió reservar", "tag--info"],
    ["sena", "Esperando seña", "tag--amb"],
    ["confirmada", "Confirmada", "tag--lime"],
    ["en_curso", "En curso", "tag--ink"],
    ["terminada", "Terminada", ""],
    ["cerrada", "Depósito devuelto", ""],
  ];
  const ETIQUETA = Object.fromEntries(ETAPAS.map(([k, l, c]) => [k, [l, c]]));
  ETIQUETA.cancelada = ["Cancelada", "tag--pausa"];
  const ACTIVAS = ["pide", "sena", "confirmada", "en_curso", "terminada"];
  const BLOQUEAN = ["confirmada", "en_curso", "terminada", "cerrada"];

  let lista = [];
  let opciones = { senaPorcentaje: 50, deposito: 0 };
  let hoy = "";
  let filtro = "activas";
  let abierta = null; // id de la reserva en la ficha
  let seguroCancelar = false;
  let seguroEliminar = false;
  // "Nueva reserva" abre una ficha en blanco que recién se guarda al tocar Guardar.
  let borrador = null;
  const NUEVA = "nueva";
  let onUnauthorized = () => {};
  let alCambiar = () => {};
  let abrirChat = () => {};
  let cargada = false;

  function el(tag, cls, texto) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (texto !== undefined && texto !== null) e.textContent = texto;
    return e;
  }
  function boton(texto, cls, alHacerClic) {
    const b = el("button", cls, texto);
    b.type = "button";
    if (alHacerClic) b.addEventListener("click", alHacerClic);
    return b;
  }
  const plata = (n) => "$" + Math.round(Number(n) || 0).toLocaleString("es-AR");
  const numero = (v) => Number(String(v ?? "").replace(/[^\d]/g, "")) || 0;
  const saldo = (r) => Math.max(0, (r.total || 0) - (r.sena || 0));
  const fd = (f) => { if (!f) return ""; const [, m, d] = f.split("-").map(Number); return `${d} ${MES_C[m - 1]}`; };
  const diasEntre = (a, b) => Math.round((new Date(b + "T12:00:00Z") - new Date(a + "T12:00:00Z")) / 864e5);
  const sumarDias = (f, n) => { const d = new Date(f + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

  function rango(r) {
    if (!r.entrada) return "Sin fechas";
    const [, m1, d1] = r.entrada.split("-").map(Number);
    const [, m2, d2] = (r.salida || r.entrada).split("-").map(Number);
    if (r.entrada === r.salida) return `${d1} de ${MESES[m1 - 1]}`;
    const une = diasEntre(r.entrada, r.salida) === 1 ? " y " : " al ";
    return m1 === m2 ? `${d1}${une}${d2} de ${MESES[m2 - 1]}` : `${d1} de ${MESES[m1 - 1]} al ${d2} de ${MESES[m2 - 1]}`;
  }
  function vence(f) {
    if (!f) return "";
    const n = diasEntre(hoy, f);
    return n < 0 ? "venció" : n === 0 ? "vence hoy" : n === 1 ? "vence mañana" : `vence el ${fd(f)}`;
  }
  function siguientePaso(r) {
    // La llegada se registra desde el día de entrada, no antes.
    if (r.estado === "confirmada" && hoy && r.entrada && r.entrada > hoy) return null;
    return {
      pide: "Pedir la seña",
      sena: "Registrar seña",
      confirmada: "Registrar llegada",
      en_curso: "Registrar salida",
      terminada: r.deposito && r.depositoEstado === "recibido" ? "Depósito devuelto" : "Cerrar reserva",
    }[r.estado] || null;
  }
  const claseBoton = (r) => (["pide", "sena"].includes(r.estado) ? "btn btn--sm btn--lime" : "btn btn--sm btn--primary");

  async function api(url, opcionesFetch = {}) {
    const res = await fetch(url, { cache: "no-store", ...opcionesFetch });
    if (res.status === 401) {
      onUnauthorized();
      throw new Error("Sesión vencida, volvé a entrar.");
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(data.error || "Algo falló. Reintentá.");
    return data;
  }
  const post = (url, cuerpo) => api(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo || {}) });

  const toastEl = $("toast");
  let toastTimer;
  // Como "popover", el cartel queda por encima de la ficha abierta (que también va en la capa de arriba).
  const conPopover = typeof toastEl.showPopover === "function";
  if (conPopover) toastEl.setAttribute("popover", "manual");
  function toast(texto, error) {
    toastEl.textContent = texto;
    toastEl.classList.toggle("toast--error", Boolean(error));
    toastEl.hidden = false;
    if (conPopover) {
      try { toastEl.hidePopover(); } catch (e) { /* no estaba abierto */ }
      toastEl.showPopover();
    }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (conPopover) try { toastEl.hidePopover(); } catch (e) { /* ya cerrado */ }
      toastEl.hidden = true;
    }, 4200);
  }

  async function cargar() {
    try {
      const data = await api("/api/admin/reservas");
      lista = data.reservas;
      opciones = data.opciones || opciones;
      hoy = data.hoy;
      cargada = true;
    } catch (e) {
      $("resLista").replaceChildren(el("p", "vacio card", e.message));
      return;
    }
    pintar();
    alCambiar();
  }

  function guardarEnLista(r) {
    const i = lista.findIndex((x) => x.id === r.id);
    if (i >= 0) lista[i] = r; else lista.push(r);
    pintar();
    alCambiar();
  }

  // Lo que hay que hacer con la plata en cada etapa, en una línea.
  function lineaPlata(r) {
    const s = saldo(r);
    switch (r.estado) {
      case "pide": return [`Cotizado `, [plata(r.total)], ` · seña a pedir ${plata(r.sena)}`];
      case "sena": return [`Total ${plata(r.total)} · seña ${plata(r.sena)} sin pagar · `, [vence(r.senaVence), r.senaVence && diasEntre(hoy, r.senaVence) <= 1]];
      case "confirmada": return [`Seña pagada ${plata(r.sena)} · saldo al llegar `, [plata(s)], r.deposito ? ` · depósito ${plata(r.deposito)}` : ""];
      case "en_curso": return [r.saldoCobrado ? `Saldo cobrado ${plata(s)}` : "Saldo a cobrar ", r.saldoCobrado ? "" : [plata(s)], r.deposito ? ` · depósito ${r.depositoEstado === "recibido" ? "recibido" : "sin recibir"}` : ""];
      case "terminada": return r.deposito && r.depositoEstado === "recibido" ? ["Devolver depósito ", [plata(r.deposito), true], ` · salió el ${fd(r.salida)}`] : [`Cobrado ${plata((r.senaPagada ? r.sena : 0) + (r.saldoCobrado ? s : 0))}`];
      case "cerrada": return [`Cobrado ${plata((r.senaPagada ? r.sena : 0) + (r.saldoCobrado ? s : 0))}${r.deposito ? " · depósito devuelto" : ""}`];
      default: return ["Cancelada · las fechas quedaron libres"];
    }
  }
  function pintarLinea(p, partes) {
    for (const x of partes) {
      if (!x) continue;
      if (Array.isArray(x)) p.append(el("b", x[1] ? "rojo" : null, x[0]));
      else p.append(document.createTextNode(x));
    }
    return p;
  }

  function tarjeta(r) {
    const card = el("article", "card reserva");
    const dia = el("div", "dia");
    if (r.entrada) {
      const [, m, d] = r.entrada.split("-").map(Number);
      dia.append(document.createTextNode(String(d)), el("small", null, MES_C[m - 1]));
    } else dia.append(el("small", null, "sin fecha"));
    const cuerpo = el("div");
    const l1 = el("div", "reserva__l1");
    l1.append(el("b", null, r.nombre));
    const [etq, cls] = ETIQUETA[r.estado] || [r.estado, ""];
    l1.append(el("span", "tag " + cls, etq));
    if (r.senaPagada && !(r.comprobantes || []).length && r.estado !== "cancelada") l1.append(el("span", "tag", "Sin comprobante"));
    const l2 = el("p", "reserva__l2", [rango(r), r.personas ? `${r.personas} personas` : "", r.canal].filter(Boolean).join(" · "));
    const l3 = pintarLinea(el("p", "reserva__l3"), lineaPlata(r));
    cuerpo.append(l1, l2, l3);
    const acc = el("div", "reserva__acc");
    acc.append(boton("Ver ficha", "btn btn--sm", () => abrir(r.id)));
    const paso = siguientePaso(r);
    if (paso) acc.append(boton(paso, claseBoton(r), () => avanzar(r.id)));
    card.append(dia, cuerpo, acc);
    return card;
  }

  function pintar() {
    const cuenta = (k) => lista.filter((r) => r.estado === k).length;
    $("resEtapas").replaceChildren(...ETAPAS.map(([k, l]) => {
      const b = el("button", "etapa");
      b.type = "button";
      b.setAttribute("aria-pressed", String(filtro === k));
      b.append(el("b", null, String(cuenta(k))), el("span", null, l));
      b.addEventListener("click", () => { filtro = filtro === k ? "activas" : k; pintar(); });
      return b;
    }));
    document.querySelectorAll("[data-res-filtro]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.resFiltro === filtro)));
    const visibles = lista.filter((r) =>
      filtro === "activas" ? ACTIVAS.includes(r.estado) : filtro === "todas" ? true : r.estado === filtro)
      .sort((a, b) => (a.entrada || "9999").localeCompare(b.entrada || "9999"));
    const vacio = filtro === "activas" ? "No hay reservas en curso. Cuando el asistente avise que alguien quiere reservar, aparece acá." : "No hay reservas en esta etapa.";
    $("resLista").replaceChildren(...(visibles.length ? visibles.map(tarjeta) : [el("p", "vacio card", vacio)]));
    const badge = $("reservasBadge");
    const n = lista.filter((r) => r.estado === "pide" || r.estado === "sena" || (r.estado === "terminada" && r.depositoEstado === "recibido")).length;
    badge.hidden = !n;
    badge.textContent = n;
  }

  async function avanzar(id) {
    const r = lista.find((x) => x.id === id);
    try {
      const data = await post(`/api/admin/reservas/${id}/avanzar`);
      guardarEnLista(data.reserva);
      const n = data.reserva;
      toast(mensajeEtapa(n));
      if (abierta === id) pintarFicha();
    } catch (e) {
      toast(e.message, true);
      if (r && abierta === id) pintarFicha();
    }
  }

  function mensajeEtapa(n) {
    return ({
        sena: `${n.nombre} queda esperando la seña de ${plata(n.sena)} hasta el ${fd(n.senaVence)}. Pasale los datos para transferir.`,
        confirmada: `Reserva confirmada. ${rango(n)} quedó bloqueado en el calendario, la web y el asistente.`,
        en_curso: "Llegada registrada, con el saldo y el depósito cobrados. Si no fue así, corregilo en la ficha.",
        terminada: n.deposito && n.depositoEstado === "recibido" ? `Salida registrada. Acordate de devolver el depósito de ${plata(n.deposito)}.` : "Salida registrada.",
        cerrada: "Reserva cerrada.",
        pide: "La reserva volvió a \"Pidió reservar\".",
      }[n.estado] || "Listo.");
  }

  // ---------- Ficha ----------
  const fichaEl = $("ficha");

  function campo(etiqueta, input, ayuda) {
    const l = el("label", "campo");
    l.append(document.createTextNode(etiqueta), input);
    if (ayuda) l.append(el("small", null, ayuda));
    return l;
  }
  function entrada(tipo, valor, attrs = {}) {
    const i = el("input");
    i.type = tipo;
    i.value = valor ?? "";
    for (const [k, v] of Object.entries(attrs)) i.setAttribute(k, v);
    return i;
  }
  function entradaPlata(valor, id) {
    const s = el("span", "plata");
    const i = entrada("text", valor ? Number(valor).toLocaleString("es-AR") : "", { inputmode: "numeric", id });
    s.append(i);
    return s;
  }
  function chequeo(texto, marcado, id) {
    const l = el("label", "chk");
    const i = entrada("checkbox", "", { id });
    i.checked = Boolean(marcado);
    l.append(i, document.createTextNode(texto));
    return l;
  }

  function pintarFicha() {
    const r = abierta === NUEVA ? borrador : lista.find((x) => x.id === abierta);
    if (!r) { fichaEl.close(); return; }
    const esNueva = r === borrador;
    const cuerpo = el("div", "ficha__cuerpo");

    const cab = el("div", "ficha__cab");
    const tit = el("div");
    tit.append(el("h2", null, esNueva ? "Nueva reserva" : r.nombre), el("p", "hint", [rango(r), r.personas ? `${r.personas} personas` : "", r.canal ? `llegó por ${r.canal}` : ""].filter(Boolean).join(" · ")));
    cab.append(tit, boton("Cerrar", "btn btn--sm", () => fichaEl.close()));
    cuerpo.append(cab);

    if (r.estado === "cancelada") cuerpo.append(el("p", "ficha__cancelada", "Reserva cancelada. Las fechas quedaron libres."));
    else {
      const pasos = el("ol", "pasos");
      const actual = ETAPAS.findIndex(([k]) => k === r.estado);
      ETAPAS.forEach(([, l], i) => pasos.append(el("li", i < actual ? "hecho" : i === actual ? "actual" : null, l)));
      cuerpo.append(pasos);
    }

    const grilla = el("div", "ficha__grilla");

    const fsH = el("fieldset");
    fsH.append(el("legend", null, "Huésped y fechas"));
    fsH.append(campo("Nombre", entrada("text", r.nombre, { id: "fNombre", maxlength: "80", placeholder: "Nombre del huésped" })));
    const par1 = el("div", "par");
    par1.append(campo("Teléfono", entrada("tel", r.telefono, { id: "fTel", maxlength: "40" })), campo("Llegó por", entrada("text", r.canal, { id: "fCanal", maxlength: "30", placeholder: "WhatsApp, Instagram…" })));
    const par2 = el("div", "par");
    par2.append(campo("Entrada", entrada("date", r.entrada, { id: "fEntrada" })), campo("Salida", entrada("date", r.salida, { id: "fSalida" })));
    fsH.append(par1, par2, campo("Personas", entrada("number", r.personas || "", { id: "fPersonas", min: "0", inputmode: "numeric" })));

    const fsP = el("fieldset");
    fsP.append(el("legend", null, "Pagos"));
    fsP.append(campo("Total de la estadía", entradaPlata(r.total, "fTotal")));
    const par3 = el("div", "par");
    par3.append(campo(`Seña (${opciones.senaPorcentaje}%)`, entradaPlata(r.sena, "fSena")), campo("La seña vence el", entrada("date", r.senaVence, { id: "fVence" })));
    fsP.append(par3, chequeo(r.senaPagada && r.senaFecha ? `Seña pagada el ${fd(r.senaFecha)}` : "Seña pagada", r.senaPagada, "fSenaOk"));
    const sal = el("div", "saldo");
    sal.append(el("span", null, "Saldo a cobrar al llegar"), el("b", null, plata(saldo(r))));
    sal.lastChild.id = "fSaldo";
    fsP.append(sal, chequeo(r.saldoCobrado && r.saldoFecha ? `Saldo cobrado el ${fd(r.saldoFecha)}` : "Saldo cobrado", r.saldoCobrado, "fSaldoOk"));
    const par4 = el("div", "par");
    const sel = el("select");
    sel.id = "fDepEstado";
    for (const [v, t] of [["no", "Sin recibir"], ["recibido", "Recibido"], ["devuelto", "Devuelto"]]) {
      const o = el("option", null, t);
      o.value = v;
      o.selected = (r.depositoEstado || "no") === v;
      sel.append(o);
    }
    par4.append(campo("Depósito de garantía", entradaPlata(r.deposito, "fDeposito")), campo("Estado del depósito", sel));
    fsP.append(par4);

    const fsC = el("fieldset");
    fsC.append(el("legend", null, "Comprobantes"));
    const comps = el("div", "comprobantes");
    for (const c of r.comprobantes || []) {
      const url = `/api/admin/reservas/${r.id}/comprobante/${encodeURIComponent(c.archivo)}`;
      const item = el("div", "comprobante");
      const link = el("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener";
      if (c.tipo === "application/pdf") link.append(el("span", "comprobante__pdf", "PDF"));
      else {
        const img = el("img");
        img.src = url;
        img.alt = "Comprobante de transferencia";
        img.loading = "lazy";
        link.append(img);
      }
      link.setAttribute("aria-label", "Abrir comprobante");
      item.append(link, boton("Borrar", "lnk", () => borrarComprobante(r.id, c.archivo)));
      comps.append(item);
    }
    if (esNueva) {
      fsC.append(el("p", "hint", "Guardá la ficha y después subí la captura de la transferencia."));
    } else {
      const subir = el("label", "btn btn--sm subir");
      subir.append(document.createTextNode((r.comprobantes || []).length ? "Subir otro" : "Subir foto o PDF"));
      const file = entrada("file", "", { accept: "image/jpeg,image/png,image/webp,application/pdf", id: "fArchivo" });
      file.addEventListener("change", () => { if (file.files[0]) subirComprobante(r.id, file.files[0]); });
      subir.append(file);
      comps.append(subir);
      fsC.append(el("p", "hint", "La captura de la transferencia que te mandó el huésped."), comps);
    }

    const fsN = el("fieldset");
    fsN.append(el("legend", null, "Notas"));
    const notas = el("textarea");
    notas.id = "fNotas";
    notas.rows = 5;
    notas.maxLength = 2000;
    notas.value = r.notas || "";
    notas.placeholder = "Lo que quieras recordar de esta reserva";
    notas.setAttribute("aria-label", "Notas");
    fsN.append(notas);
    if (r.convId) fsN.append(boton("Ver la conversación con el asistente", "lnk", () => cerrarY(() => abrirChat(r.convId))));

    grilla.append(fsH, fsP, fsC, fsN);
    cuerpo.append(grilla);

    const pie = el("div", "ficha__pie");
    const izq = el("div", "izq");
    if (esNueva) {
      // Nada que cancelar ni borrar: si se cierra sin guardar, no queda nada.
    } else if (r.estado === "cancelada") {
      izq.append(boton("Reactivar reserva", "btn btn--sm", () => cancelar(r.id, true)));
    } else if (r.estado !== "cerrada") {
      izq.append(boton(seguroCancelar ? "Sí, cancelar la reserva" : "Cancelar reserva", "btn btn--sm " + (seguroCancelar ? "btn--peligro" : "btn--texto"), () => {
        if (!seguroCancelar) { seguroCancelar = true; seguroEliminar = false; pintarFicha(); return; }
        cancelar(r.id, false);
      }));
    }
    if (!esNueva) izq.append(boton(seguroEliminar ? "Sí, eliminar para siempre" : "Eliminar", "btn btn--sm " + (seguroEliminar ? "btn--peligro" : "btn--texto"), () => {
      if (!seguroEliminar) { seguroEliminar = true; seguroCancelar = false; pintarFicha(); return; }
      eliminar(r.id);
    }));
    pie.append(izq);
    pie.append(boton("Guardar", "btn", () => guardar(r.id)));
    const paso = siguientePaso(r);
    if (paso) pie.append(boton(paso, claseBoton(r).replace(" btn--sm", ""), async () => { if ((await guardar(r.id, true)) === true) avanzar(abierta); }));

    fichaEl.replaceChildren(cuerpo, pie);
    // La seña se completa sola con el porcentaje del total, mientras no la cambies a mano.
    const senaDe = (total) => Math.round((total * opciones.senaPorcentaje) / 100);
    let senaAuto = !r.sena || r.sena === senaDe(r.total || 0);
    const actualizarSaldo = () => {
      $("fSaldo").textContent = plata(Math.max(0, numero($("fTotal").value) - numero($("fSena").value)));
    };
    $("fTotal").addEventListener("input", () => {
      const t = numero($("fTotal").value);
      if (senaAuto) $("fSena").value = t ? senaDe(t).toLocaleString("es-AR") : "";
      actualizarSaldo();
    });
    $("fSena").addEventListener("input", () => { senaAuto = !$("fSena").value.trim(); actualizarSaldo(); });
  }

  function leerFicha() {
    return {
      nombre: $("fNombre").value, telefono: $("fTel").value, canal: $("fCanal").value,
      entrada: $("fEntrada").value, salida: $("fSalida").value || $("fEntrada").value, personas: $("fPersonas").value,
      total: numero($("fTotal").value), sena: numero($("fSena").value), senaVence: $("fVence").value,
      senaPagada: $("fSenaOk").checked, saldoCobrado: $("fSaldoOk").checked,
      deposito: numero($("fDeposito").value), depositoEstado: $("fDepEstado").value, notas: $("fNotas").value,
    };
  }

  async function guardar(id, callado) {
    try {
      const datos = leerFicha();
      if (id === NUEVA) {
        if (!datos.nombre.trim()) { toast("Poné el nombre del huésped.", true); return false; }
        if (!datos.senaVence) delete datos.senaVence; // la pone el servidor: hoy + los días para pagar la seña
        const creada = await post("/api/admin/reservas", { datos });
        borrador = null;
        abierta = creada.reserva.id;
        id = abierta;
        guardarEnLista(creada.reserva);
      }
      const data = await post(`/api/admin/reservas/${id}`, { datos });
      guardarEnLista(data.reserva);
      // Si una casilla cambió la etapa (seña pagada, depósito devuelto), se avisa y no se avanza otra vez.
      if (data.cambio) {
        toast(data.cambio === "sena" ? "Seña desmarcada: la reserva vuelve a esperar la seña y libera las fechas." : mensajeEtapa(data.reserva));
        pintarFicha();
        return "cambio";
      }
      if (!callado) { toast("Ficha guardada."); pintarFicha(); }
      return true;
    } catch (e) {
      toast(e.message, true);
      return false;
    }
  }

  async function cancelar(id, volver) {
    try {
      const data = await post(`/api/admin/reservas/${id}/cancelar`, { volver });
      seguroCancelar = false;
      guardarEnLista(data.reserva);
      toast(volver ? "Reserva reactivada." : "Reserva cancelada. Las fechas quedan libres.");
      pintarFicha();
    } catch (e) {
      toast(e.message, true);
    }
  }

  async function eliminar(id) {
    try {
      await post(`/api/admin/reservas/${id}/eliminar`);
      seguroEliminar = false;
      lista = lista.filter((x) => x.id !== id);
      pintar();
      alCambiar();
      fichaEl.close();
      toast("Reserva eliminada. Sus fechas quedaron libres.");
    } catch (e) {
      toast(e.message, true);
    }
  }

  // Las fotos grandes del celular se achican antes de subirlas (más rápido y ocupan menos en el servidor).
  async function achicar(archivo) {
    if (!/^image\/(jpeg|png|webp)$/.test(archivo.type) || archivo.size < 900 * 1024) return archivo;
    try {
      const bmp = await createImageBitmap(archivo);
      const escala = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * escala);
      c.height = Math.round(bmp.height * escala);
      c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.85));
      return blob || archivo;
    } catch (e) {
      return archivo;
    }
  }

  async function subirComprobante(id, archivo) {
    if (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(archivo.type)) {
      toast("Subí una foto JPG o PNG, o un PDF. Si es una foto del iPhone, mandá una captura de pantalla.", true);
      return;
    }
    toast("Subiendo…");
    const cuerpo = await achicar(archivo);
    if (cuerpo.size > 6 * 1024 * 1024) { toast("El archivo pesa más de 6 MB.", true); return; }
    try {
      const data = await api(`/api/admin/reservas/${id}/comprobante`, { method: "POST", headers: { "Content-Type": cuerpo.type || archivo.type }, body: cuerpo });
      guardarEnLista(data.reserva);
      toast("Comprobante guardado en la ficha.");
      pintarFicha();
    } catch (e) {
      toast(e.message, true);
    }
  }

  async function borrarComprobante(id, archivo) {
    try {
      const data = await post(`/api/admin/reservas/${id}/comprobante/${encodeURIComponent(archivo)}/borrar`);
      guardarEnLista(data.reserva);
      pintarFicha();
    } catch (e) {
      toast(e.message, true);
    }
  }

  // La ficha abierta también queda en el historial: "atrás" la cierra en vez de salir del panel.
  const conFicha = () => location.hash.includes("&ficha=");
  let cerrandoPorAtras = false;
  let trasCerrar = null;
  function cerrarY(fn) {
    if (conFicha()) trasCerrar = fn;
    fichaEl.close();
    if (!trasCerrar) fn();
  }
  window.addEventListener("popstate", () => {
    if (fichaEl.open && !conFicha()) { cerrandoPorAtras = true; fichaEl.close(); }
    if (trasCerrar && !conFicha()) { const fn = trasCerrar; trasCerrar = null; fn(); }
  });

  function abrir(id) {
    const marca = (location.hash.split("&ficha=")[0] || "#hoy") + "&ficha=" + encodeURIComponent(id);
    if (location.hash !== marca) history[fichaEl.open ? "replaceState" : "pushState"]({ panel: 1 }, "", marca);
    abierta = id;
    seguroCancelar = false;
    seguroEliminar = false;
    pintarFicha();
    if (!fichaEl.open) fichaEl.showModal();
    fichaEl.scrollTop = 0;
  }
  fichaEl.addEventListener("click", (e) => { if (e.target === fichaEl) fichaEl.close(); });
  fichaEl.addEventListener("close", () => {
    abierta = null;
    borrador = null;
    if (!cerrandoPorAtras && conFicha()) history.back();
    cerrandoPorAtras = false;
  });

  async function nueva(datos, avisoId) {
    try {
      const data = await post("/api/admin/reservas", { datos: datos || {}, avisoId });
      guardarEnLista(data.reserva);
      abrir(data.reserva.id);
      return data.reserva;
    } catch (e) {
      toast(e.message, true);
      return null;
    }
  }

  $("resNueva").addEventListener("click", () => {
    // Vencimiento de la seña ya a la vista: hoy más los días que da el dueño para pagarla.
    const vence = new Date((hoy || new Date().toISOString().slice(0, 10)) + "T12:00:00Z");
    vence.setUTCDate(vence.getUTCDate() + (opciones.diasParaSena ?? 2));
    borrador = { id: NUEVA, estado: "pide", nombre: "", canal: "", comprobantes: [], deposito: opciones.deposito || 0, depositoEstado: "no", senaVence: vence.toISOString().slice(0, 10) };
    abrir(NUEVA);
  });
  document.querySelectorAll("[data-res-filtro]").forEach((b) => b.addEventListener("click", () => { filtro = b.dataset.resFiltro; pintar(); }));

  window.QLPReservas = {
    iniciar(op) {
      onUnauthorized = op.onUnauthorized;
      alCambiar = op.alCambiar || alCambiar;
      abrirChat = op.abrirChat || abrirChat;
    },
    cargar,
    abrir,
    avanzar,
    nueva,
    toast,
    lista: () => lista,
    hoy: () => hoy,
    cargada: () => cargada,
    porAviso: (avisoId) => lista.find((r) => r.avisoId === avisoId) || null,
    etiqueta: (estado) => ETIQUETA[estado] || [estado, ""],
    rango,
    vence,
    saldo,
    plata,
    fd,
    BLOQUEAN,
  };
})();
