// Panel admin — conversaciones del bot y avisos.
// Todo lo que escribe la gente se muestra con textContent, nunca como HTML.
(function () {
  const $ = (id) => document.getElementById(id);
  const chatsEl = $("chats");
  const listEl = $("chatList");
  const emptyEl = $("chatEmpty");
  const viewEl = $("chatView");
  const nameEl = $("chatName");
  const estadoEl = $("chatEstado");
  const msgsEl = $("chatMessages");
  const inputEl = $("chatInput");
  const sendBtn = $("chatSend");
  const pauseBtn = $("chatPause");
  const resumeBtn = $("chatResume");
  const chatMsg = $("chatMsg");
  const avisoListEl = $("avisoList");
  const avisosBadge = $("avisosBadge");
  const origenEl = $("chatOrigen");

  const QUIEN = { cliente: "Cliente", bot: "Asistente", lauti: "Vos", anuncio: "Saludo del anuncio", auto: "Asistente (pidió que escriba)" };
  const RECIENTE_MS = 3 * 86400000; // avisos que no son reservas cuentan como pendientes 3 días (igual que en Hoy)

  const ESTADOS = [
    ["pendiente", "Pendiente"],
    ["confirmada", "Confirmada"],
    ["caida", "No se concretó"],
  ];
  const plata = (n) => "$" + Number(n || 0).toLocaleString("es-AR");

  let abierta = null; // id de la conversación abierta
  let filtroAvisos = "todos";
  let filtroChats = "todas";
  let ultimasConvs = [];
  let timer = null;
  let onUnauthorized = () => {};

  function el(tag, cls, texto) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (texto !== undefined && texto !== null) e.textContent = texto;
    return e;
  }

  function fecha(ts) {
    if (!ts) return "";
    const d = new Date(ts);
    const hoy = new Date();
    const mismoDia = d.toDateString() === hoy.toDateString();
    return mismoDia
      ? d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      : d.toLocaleDateString("es-AR", { day: "numeric", month: "short" }) + " " + d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  }

  async function api(url, opciones = {}) {
    const res = await fetch(url, {
      cache: "no-store",
      ...opciones,
      headers: opciones.body ? { "Content-Type": "application/json" } : undefined,
    });
    if (res.status === 401) {
      onUnauthorized();
      throw new Error("Sesión vencida, volvé a entrar.");
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(data.error || "Algo falló. Reintentá.");
    return data;
  }

  function mostrarError(e) {
    chatMsg.textContent = "❌ " + e.message;
    chatMsg.className = "msg msg--error";
  }

  const pendBtn = document.getElementById("responderPendientes");
  const pendMsg = document.getElementById("pendientesMsg");
  if (pendBtn) pendBtn.addEventListener("click", async () => {
    pendBtn.disabled = true;
    pendMsg.classList.remove("hidden");
    try {
      const r = await api("/api/admin/responder-pendientes", { method: "POST" });
      pendMsg.className = "msg";
      pendMsg.textContent = r.cantidad
        ? `La IA está contestando ${r.cantidad} ${r.cantidad === 1 ? "charla" : "charlas"}. Tarda unos segundos por charla; las ves en Chats.`
        : "No hay charlas de las últimas 23 h esperando respuesta.";
    } catch (e) {
      pendMsg.className = "msg msg--error";
      pendMsg.textContent = "❌ " + e.message;
    } finally {
      pendBtn.disabled = false;
    }
  });

  function nombreDe(c) {
    return c.nombre || (c.canal === "WhatsApp" ? "+" + c.id : `Cliente de ${c.canal}`);
  }

  // Filtros de Conversaciones: pausadas, inquilinos (con una reserva confirmada) y con un aviso sin resolver.
  const ES_INQUILINO = ["confirmada", "en_curso", "terminada"];
  function esInquilino(c) {
    const R = window.QLPReservas;
    return Boolean(R && R.lista().some((r) => r.convId === c.id && ES_INQUILINO.includes(r.estado)));
  }
  function avisoPendiente(a) {
    if (a.motivo === "reservar") {
      if ((a.estado || "pendiente") !== "pendiente") return false;
      const r = window.QLPReservas && window.QLPReservas.porAviso(a.id);
      return !r || r.estado === "pide";
    }
    return a.estado !== "resuelto" && Date.now() - new Date(a.fecha) < RECIENTE_MS;
  }
  function enAvisos(c) {
    return ultimosAvisos.some((a) => a.waId === c.id && avisoPendiente(a));
  }
  const FILTROS_CHAT = {
    todas: () => true,
    pausadas: (c) => Boolean(c.pausado_hasta),
    inquilinos: esInquilino,
    avisos: enAvisos,
  };

  async function cargarLista() {
    let data;
    try {
      const [convs, avisos] = await Promise.all([api("/api/admin/conversaciones"), api("/api/admin/avisos").catch(() => null)]);
      data = convs;
      if (avisos) ultimosAvisos = avisos.avisos;
    } catch (e) {
      listEl.replaceChildren(el("p", "vacio", e.message));
      return;
    }
    ultimasConvs = data.conversaciones;
    pintarLista();
  }

  // Buscador: por nombre, número o lo último que se escribió, sin importar mayúsculas ni acentos.
  const normal = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const buscarEl = $("chatBuscar");
  let busqueda = "";
  buscarEl.addEventListener("input", () => { busqueda = normal(buscarEl.value.trim()); pintarLista(); });
  function coincide(c) {
    if (!busqueda) return true;
    const soloNum = busqueda.replace(/[^\d]/g, "");
    return normal(nombreDe(c)).includes(busqueda) || normal(c.ultimo && c.ultimo.texto).includes(busqueda) ||
      (soloNum.length >= 4 && String(c.id).includes(soloNum));
  }

  function pintarLista() {
    document.querySelectorAll("[data-chat-filtro]").forEach((b) => {
      const k = b.dataset.chatFiltro;
      b.setAttribute("aria-pressed", String(k === filtroChats));
      const n = k === "todas" ? 0 : ultimasConvs.filter(FILTROS_CHAT[k]).length;
      b.querySelector("span").textContent = n ? ` ${n}` : "";
    });
    // Las pausadas van siempre arriba: son charlas que están en tus manos.
    const visibles = ultimasConvs.filter((c) => FILTROS_CHAT[filtroChats](c) && coincide(c))
      .map((c, i) => [c, i])
      .sort(([a, i], [b, j]) => (Boolean(b.pausado_hasta) - Boolean(a.pausado_hasta)) || i - j)
      .map(([c]) => c);
    const items = visibles.map((c) => {
      const b = el("button", "chat-item");
      b.type = "button";
      if (c.id === abierta) b.setAttribute("aria-current", "true");
      const top = el("div", "chat-item__top");
      top.append(el("span", null, nombreDe(c)), el("time", null, fecha(c.ultimo.ts)));
      const tags = el("div");
      tags.append(el("span", "tag", c.canal));
      if (c.pausado_hasta) tags.append(el("span", "tag tag--pausa", "Asistente pausado"));
      if (esInquilino(c)) tags.append(el("span", "tag tag--inquilino", "Inquilino"));
      if (enAvisos(c)) tags.append(el("span", "tag tag--aviso", "En avisos"));
      if (c.silenciado) tags.append(el("span", "tag tag--pausa", "Asistente callado hoy"));
      if (c.origen) tags.append(el("span", "tag tag--anuncio", c.origen.tipo === "publicacion" ? "Posteo" : "Anuncio"));
      const quien = QUIEN[c.ultimo.de === "user" ? "cliente" : c.ultimo.de === "assistant" ? "bot" : c.ultimo.de] || "";
      b.append(top, tags, el("div", "chat-item__text", (quien ? quien + ": " : "") + c.ultimo.texto));
      b.addEventListener("click", () => abrir(c.id));
      return b;
    });
    const vacio = { todas: "Todavía no hay conversaciones.", pausadas: "No hay charlas con el asistente pausado.", inquilinos: "No hay charlas con inquilinos.", avisos: "No hay charlas con avisos sin resolver." }[filtroChats];
    listEl.replaceChildren(...(items.length ? items : [el("p", "vacio", busqueda ? "No hay charlas que coincidan con la búsqueda." : vacio)]));
  }

  function pintarEstado(c) {
    const partes = [c.canal];
    if (c.pausado_hasta) {
      const hasta = new Date(c.pausado_hasta);
      partes.push(hasta - Date.now() > 7 * 86400000 ? "asistente pausado hasta que lo reactives" : "asistente pausado hasta " + fecha(hasta.toISOString()));
    } else if (c.silenciado) {
      partes.push(`asistente callado hoy (${c.silenciado})`);
    } else {
      partes.push("asistente activo");
    }
    estadoEl.textContent = partes.join(" · ");
    const pausado = Boolean(c.pausado_hasta || c.silenciado);
    pauseBtn.hidden = pausado;
    resumeBtn.hidden = !pausado;
  }

  async function cargarConversacion(id, { scroll } = {}) {
    const c = await api("/api/admin/conversaciones/" + encodeURIComponent(id));
    if (abierta !== id) return; // cambió de charla mientras cargaba
    nameEl.textContent = nombreDe(c);
    pintarEstado(c);
    origenEl.hidden = !c.origen;
    if (c.origen) origenEl.textContent = textoOrigen(c.origen);
    const abajo = msgsEl.scrollHeight - msgsEl.scrollTop - msgsEl.clientHeight < 60;
    msgsEl.replaceChildren(...c.turnos.map((t) => {
      const b = el("div", `burbuja burbuja--${t.de}` + (t.no_enviado ? " burbuja--no-enviado" : ""), t.texto);
      let meta = `${QUIEN[t.de] || t.de} · ${fecha(t.ts)}`;
      if (t.no_enviado) meta += " · no se mandó (tomaste la charla)";
      if (t.acciones.length) meta += " · " + t.acciones.join("; ");
      b.append(el("span", "burbuja__meta", meta));
      return b;
    }));
    if (scroll || abajo) msgsEl.scrollTop = msgsEl.scrollHeight;
  }

  // Abrir una charla queda en el historial del navegador: "atrás" vuelve a donde estabas (avisos, Hoy, la lista).
  async function abrir(id, { historial = true } = {}) {
    if (historial && location.hash !== "#chat=" + id) {
      history[abierta ? "replaceState" : "pushState"]({ panel: 1 }, "", "#chat=" + id);
    }
    abierta = id;
    chatMsg.textContent = "";
    emptyEl.hidden = true;
    viewEl.hidden = false;
    chatsEl.classList.add("chats--abierta");
    msgsEl.replaceChildren(el("p", "vacio", "Cargando…"));
    try {
      await cargarConversacion(id, { scroll: true });
    } catch (e) {
      mostrarError(e);
    }
    cargarLista();
  }

  async function accion(ruta, cuerpo, okTexto) {
    if (!abierta) return;
    chatMsg.textContent = "…";
    chatMsg.className = "msg";
    try {
      await api(`/api/admin/conversaciones/${encodeURIComponent(abierta)}/${ruta}`, { method: "POST", body: JSON.stringify(cuerpo || {}) });
      chatMsg.textContent = okTexto;
      chatMsg.className = "msg msg--ok";
      await cargarConversacion(abierta, { scroll: true });
      cargarLista();
      return true;
    } catch (e) {
      mostrarError(e);
      return false;
    }
  }

  sendBtn.addEventListener("click", async () => {
    const texto = inputEl.value.trim();
    if (!texto) return;
    sendBtn.disabled = true;
    if (await accion("responder", { texto }, "✅ Enviado. El asistente queda pausado en esta charla hasta que lo reactives.")) inputEl.value = "";
    sendBtn.disabled = false;
  });
  inputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) sendBtn.click();
  });
  pauseBtn.addEventListener("click", () => accion("pausar", { siempre: true }, "⏸ El asistente no contesta en esta charla hasta que lo reactives."));
  resumeBtn.addEventListener("click", () => accion("reanudar", null, "▶ El asistente vuelve a contestar en esta charla."));
  function cerrar() {
    abierta = null;
    chatsEl.classList.remove("chats--abierta");
    viewEl.hidden = true;
    emptyEl.hidden = false;
    cargarLista();
  }
  $("chatBack").addEventListener("click", () => {
    if (history.state?.panel && location.hash.startsWith("#chat=")) { history.back(); return; }
    cerrar();
    history.replaceState(null, "", "#conversaciones");
  });

  function textoOrigen(o) {
    const que = o.tipo === "publicacion" ? "un posteo" : "un anuncio";
    return `📣 Vino de ${que}: ${o.titulo || (o.id ? "id " + o.id : "sin nombre")}`;
  }

  let ultimosAvisos = [];

  function pintarBadge() {
    // Pedidos de reserva que todavía nadie tocó: sin reserva en el panel, o con la reserva recién pedida.
    const R = window.QLPReservas;
    const n = ultimosAvisos.filter((a) => {
      if (a.motivo !== "reservar" || (a.estado || "pendiente") !== "pendiente") return false;
      const r = R && R.porAviso(a.id);
      return !r || r.estado === "pide";
    }).length;
    avisosBadge.hidden = !n;
    avisosBadge.textContent = n;
    avisosBadge.title = `${n} reserva${n === 1 ? "" : "s"} pendiente${n === 1 ? "" : "s"}`;
  }

  async function marcarEstado(a, estado, card) {
    card.querySelectorAll(".estado-btn").forEach((b) => (b.disabled = true));
    try {
      const r = await api(`/api/admin/avisos/${encodeURIComponent(a.id)}/estado`, { method: "POST", body: JSON.stringify({ estado }) });
      Object.assign(a, r.aviso);
      pintarAvisos();
    } catch (e) {
      card.querySelectorAll(".estado-btn").forEach((b) => (b.disabled = false));
      card.append(el("div", "msg msg--error", "❌ " + e.message));
    }
  }

  // Tipo de aviso: nombre corto y color (clase m-<motivo> en el CSS).
  const MOTIVOS = { reservar: "Reserva", visitar: "Visita", consulta: "Consulta", descuento: "Descuento", queja: "Queja" };
  const motivoChip = (motivo) => el("span", "motivo m-" + (MOTIVOS[motivo] ? motivo : "otro"), MOTIVOS[motivo] || motivo);

  // Un solo aviso por persona y consulta: los que manda el asistente sobre la misma charla con menos de
  // 3 días entre uno y otro van juntos. Arriba va el pedido de reserva (o el más nuevo); el resto, abajo.
  const JUNTOS_MS = 3 * 86400000;
  function agruparAvisos(lista) {
    const orden = [...lista].sort((x, y) => String(y.fecha).localeCompare(String(x.fecha)));
    const abiertos = new Map();
    const grupos = [];
    for (const a of orden) {
      const clave = a.waId || a.id;
      const g = abiertos.get(clave);
      if (g && new Date(g[g.length - 1].fecha) - new Date(a.fecha) < JUNTOS_MS) { g.push(a); continue; }
      const nuevo = [a];
      abiertos.set(clave, nuevo);
      grupos.push(nuevo);
    }
    return grupos.map((g) => {
      const principal = g.find((a) => a.motivo === "reservar") || g[0];
      return { principal, otros: g.filter((a) => a !== principal), todos: g };
    });
  }

  async function marcarResuelto(avisos, si, boton) {
    boton.disabled = true;
    try {
      for (const x of avisos) {
        const r = await api(`/api/admin/avisos/${encodeURIComponent(x.id)}/estado`, { method: "POST", body: JSON.stringify({ estado: si ? "resuelto" : "pendiente" }) });
        Object.assign(x, r.aviso);
      }
    } catch (e) {
      boton.disabled = false;
      boton.after(el("span", "msg msg--error", "❌ " + e.message));
      return;
    }
    pintarAvisos();
    if (ultimasConvs.length) pintarLista();
  }

  function tarjetaAviso({ principal: a, otros = [], todos = [a] }) {
    const estado = a.motivo === "reservar" ? a.estado || "pendiente" : null;
    // Lo que no es pedido de reserva se cierra con "Marcar resuelto" (vale para todos los avisos de la tarjeta).
    const sueltos = todos.filter((x) => x.motivo !== "reservar");
    const resuelto = !estado && sueltos.every((x) => x.estado === "resuelto");
    const card = el("div", "aviso m-" + (MOTIVOS[a.motivo] ? a.motivo : "otro") + (estado === "caida" || resuelto ? " aviso--caida" : ""));
    const top = el("div", "aviso__top");
    const quien = el("span", "aviso__quien");
    quien.append(motivoChip(a.motivo), el("span", null, `${a.nombre || "Cliente de " + a.canal} · ${a.canal}`));
    top.append(quien, el("time", null, fecha(a.fecha)));
    const txt = el("p", "aviso__txt", a.resumen);
    txt.title = "Tocá para ver todo";
    txt.addEventListener("click", () => txt.classList.toggle("aviso__txt--abierto"));
    card.append(top, txt);
    if (otros.length) {
      const mas = el("ul", "aviso__mas");
      mas.setAttribute("aria-label", "Otros avisos de esta persona");
      for (const o of otros) {
        const li = el("li");
        const t = el("span", null, o.resumen);
        t.title = o.resumen;
        li.append(motivoChip(o.motivo), t, el("time", null, fecha(o.fecha)));
        mas.append(li);
      }
      card.append(mas);
    }
    const datos = el("div", "aviso__datos");
    if (a.monto) datos.append(el("span", "tag", "Cotizado " + plata(a.monto)));
    if (a.origen) datos.append(el("span", "tag tag--anuncio", textoOrigen(a.origen).replace("📣 ", "")));
    if (datos.childNodes.length) card.append(datos);
    const reserva = estado && window.QLPReservas ? window.QLPReservas.porAviso(a.id) : null;
    if (reserva) {
      // El estado lo lleva la reserva: desde acá se abre su ficha.
      const fila = el("div", "aviso__estado");
      const [etq, cls] = window.QLPReservas.etiqueta(reserva.estado);
      fila.append(el("span", "aviso__estado-label", "Reserva:"), el("span", "tag " + cls, etq));
      const abrirRes = el("button", "btn btn--sm" + (reserva.estado === "pide" ? " btn--lime" : ""), "Abrir reserva");
      abrirRes.type = "button";
      abrirRes.addEventListener("click", () => window.QLPReservas.abrir(reserva.id));
      fila.append(abrirRes);
      card.append(fila);
    } else if (estado) {
      const fila = el("div", "aviso__estado");
      fila.setAttribute("role", "group");
      fila.setAttribute("aria-label", "Estado de la reserva");
      fila.append(el("span", "aviso__estado-label", "¿Se concretó?"));
      for (const [valor, texto] of ESTADOS) {
        const b = el("button", "estado-btn", texto);
        b.type = "button";
        b.dataset.estado = valor;
        b.setAttribute("aria-pressed", String(valor === estado));
        b.addEventListener("click", () => { if (valor !== estado) marcarEstado(a, valor, card); });
        fila.append(b);
      }
      if (estado === "pendiente" && window.QLPReservas) {
        const pasar = el("button", "btn btn--sm btn--lime", "Pasar a Reservas");
        pasar.type = "button";
        pasar.addEventListener("click", () => window.QLPReservas.nueva({}, a.id));
        fila.append(pasar);
      }
      card.append(fila);
    }
    if (!estado && sueltos.length) {
      const fila = el("div", "aviso__estado");
      if (resuelto) fila.append(el("span", "tag tag--lime", "✓ Resuelto"));
      const b = el("button", "btn btn--sm" + (resuelto ? " btn--ghost" : " btn--lime"), resuelto ? "Volver a pendiente" : "Marcar resuelto");
      b.type = "button";
      b.addEventListener("click", () => marcarResuelto(sueltos, !resuelto, b));
      fila.append(b);
      card.append(fila);
    }
    if (a.waId) {
      const acciones = el("div", "aviso__acciones");
      const ver = el("button", "btn btn--ghost btn--sm", "Ver conversación");
      ver.type = "button";
      ver.addEventListener("click", () => {
        window.QLPChats.mostrarTab("conversaciones", { historial: false });
        abrir(a.waId);
      });
      acciones.append(ver);
      card.append(acciones);
    }
    // Una consulta que el bot no supo responder: la respuesta del dueño puede quedar como pregunta frecuente.
    const consulta = todos.find((x) => x.motivo === "consulta");
    if (consulta && window.QLPAlojamiento) {
      const faq = el("button", "btn btn--ghost btn--sm", "Enseñarle la respuesta");
      faq.type = "button";
      faq.addEventListener("click", () => window.QLPAlojamiento.abrirFaq(consulta.resumen));
      (card.querySelector(".aviso__acciones") || card).append(faq);
    }
    return card;
  }

  // Consultas incluye lo que el asistente no supo responder, los pedidos de descuento y las quejas.
  const FILTROS_AVISO = {
    todos: () => true,
    pendiente: (a) => a.motivo === "reservar" && (a.estado || "pendiente") === "pendiente",
    reservar: (a) => a.motivo === "reservar",
    visitar: (a) => a.motivo === "visitar",
    consulta: (a) => !["reservar", "visitar"].includes(a.motivo),
  };
  const VACIO_AVISO = {
    todos: "No hay avisos todavía.",
    pendiente: "No hay reservas sin resolver. 🎉",
    reservar: "No hay pedidos de reserva.",
    visitar: "No hay pedidos de visita.",
    consulta: "No hay consultas.",
  };

  function pintarAvisos() {
    pintarBadge();
    const grupos = agruparAvisos(ultimosAvisos);
    document.querySelectorAll("[data-filtro]").forEach((b) => {
      const k = b.dataset.filtro;
      const n = k === "todos" ? 0 : grupos.filter((g) => g.todos.some(FILTROS_AVISO[k])).length;
      b.querySelector("span").textContent = n ? ` ${n}` : "";
    });
    const lista = grupos.filter((g) => g.todos.some(FILTROS_AVISO[filtroAvisos]));
    const vacio = VACIO_AVISO[filtroAvisos];
    avisoListEl.replaceChildren(...(lista.length ? lista.map(tarjetaAviso) : [el("p", "vacio", vacio)]));
  }

  async function cargarAvisos() {
    let data;
    try {
      data = await api("/api/admin/avisos");
    } catch (e) {
      avisoListEl.replaceChildren(el("p", "vacio", e.message));
      return;
    }
    ultimosAvisos = data.avisos;
    pintarAvisos();
  }

  document.querySelectorAll("[data-chat-filtro]").forEach((b) => b.addEventListener("click", () => {
    filtroChats = b.dataset.chatFiltro;
    pintarLista();
  }));

  document.querySelectorAll("[data-filtro]").forEach((b) => b.addEventListener("click", () => {
    filtroAvisos = b.dataset.filtro;
    document.querySelectorAll("[data-filtro]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    pintarAvisos();
  }));

  // Refresca lo que se está mirando mientras la pestaña está visible.
  function refrescar(tab) {
    clearInterval(timer);
    const tick = () => {
      if (document.hidden) return;
      if (tab === "conversaciones") {
        cargarLista();
        if (abierta) cargarConversacion(abierta).catch(() => {});
      } else if (tab === "avisos") {
        cargarAvisos();
      }
    };
    if (tab === "conversaciones" || tab === "avisos") {
      tick();
      timer = setInterval(tick, 15000);
    }
  }

  window.QLPChats = {
    iniciar(opciones) {
      onUnauthorized = opciones.onUnauthorized;
      this.mostrarTab = opciones.mostrarTab;
    },
    refrescar,
    abrir,
    cerrar,
    abierta: () => abierta,
    cargarAvisos,
    repintarAvisos() {
      if (ultimosAvisos.length) pintarAvisos();
      if (ultimasConvs.length) pintarLista();
    },
    detener() {
      clearInterval(timer);
      abierta = null;
    },
  };
})();
