// Panel admin — pantalla "Hoy": lo que el dueño tiene que mirar apenas entra.
// Avisos sin responder, quién entra y sale esta semana, el finde, señas por vencer y depósitos para devolver.
// Todo se arma con textContent (nombres y textos vienen de la gente, nunca se insertan como HTML).
(function () {
  const $ = (id) => document.getElementById(id);
  const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
  const DIAS_C = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const MES_C = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const MOTIVO = { reservar: "Pidió reservar", visitar: "Quiere visitar", descuento: "Pidió descuento", consulta: "No supo responder", queja: "Queja" };
  const RECIENTE_MS = 3 * 86400000; // avisos que no son reservas: se muestran 3 días

  let ir = () => {};
  let abrirChat = () => {};
  let avisos = [];
  let manuales = new Set();
  let listo = false;

  function el(tag, cls, texto) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (texto !== undefined && texto !== null) e.textContent = texto;
    return e;
  }
  function boton(texto, cls, alHacerClic) {
    const b = el("button", cls, texto);
    b.type = "button";
    b.addEventListener("click", alHacerClic);
    return b;
  }
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const deFecha = (f) => { const [y, m, d] = f.split("-").map(Number); return new Date(y, m - 1, d); };
  const sumar = (f, n) => { const d = deFecha(f); d.setDate(d.getDate() + n); return ymd(d); };
  const diasEntre = (a, b) => Math.round((deFecha(b) - deFecha(a)) / 864e5);
  const hoyStr = () => ymd(new Date());

  function rangoFinde(sab) {
    const s = deFecha(sab), d = deFecha(sumar(sab, 1));
    return s.getMonth() === d.getMonth()
      ? `${s.getDate()} y ${d.getDate()} de ${MESES[d.getMonth()]}`
      : `${s.getDate()} de ${MESES[s.getMonth()]} y ${d.getDate()} de ${MESES[d.getMonth()]}`;
  }
  function cuando(ts) {
    if (!ts) return "";
    const d = new Date(ts);
    const hora = d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    if (ymd(d) === hoyStr()) return "Hoy " + hora;
    if (ymd(d) === sumar(hoyStr(), -1)) return "Ayer " + hora;
    return `${d.getDate()} ${MES_C[d.getMonth()]} ${hora}`;
  }
  function tileDia(f, n) {
    const t = el("div", "dia dia--txt" + (n === 0 ? " dia--hoy" : ""));
    const d = deFecha(f);
    t.append(document.createTextNode(n === 0 ? "Hoy" : n === 1 ? "Mañana" : DIAS_C[d.getDay()]), el("small", null, `${d.getDate()} ${MES_C[d.getMonth()]}`));
    return t;
  }
  function fila(titulo, sub, acciones, extra) {
    const f = el("div", "fila");
    const txt = el("div");
    txt.append(el("b", null, titulo));
    if (sub) txt.append(sub instanceof Node ? sub : el("span", "fila__sub", sub));
    if (extra) txt.append(el("span", "fila__txt", extra));
    const acc = el("div", "fila__acc");
    for (const a of acciones || []) acc.append(a);
    f.append(txt, acc);
    return f;
  }
  const vacio = (t) => el("p", "vacio", t);

  // Sábado de este fin de semana (si hoy es domingo, el de ayer).
  function sabadoActual() {
    let f = hoyStr();
    if (deFecha(f).getDay() === 0) return sumar(f, -1);
    while (deFecha(f).getDay() !== 6) f = sumar(f, 1);
    return f;
  }

  async function cargar() {
    const ahora = new Date();
    const h = ahora.getHours();
    const dueno = document.body.dataset.dueno || "";
    const saludo = h >= 5 && h < 13 ? "Buen día" : h >= 13 && h < 20 ? "Buenas tardes" : "Buenas noches";
    $("hoySaludo").textContent = dueno && !dueno.startsWith("{{") ? `${saludo}, ${dueno}` : saludo;
    $("hoyFecha").textContent = `${cap(DIAS[ahora.getDay()])} ${ahora.getDate()} de ${MESES[ahora.getMonth()]}. Esto es lo que tenés para mirar hoy.`;
    const traer = (url) => fetch(url, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const [av, cal] = await Promise.all([traer("/api/admin/avisos"), traer("/api/admin/calendario")]);
    avisos = (av && av.avisos) || [];
    manuales = new Set((cal && cal.manuales) || []);
    listo = true;
    pintar();
  }

  function pintar() {
    if (!listo) return;
    const R = window.QLPReservas;
    const reservas = R.lista();
    const hoy = hoyStr();

    // Avisos sin responder: pedidos de reserva sin pedir la seña, y lo que el asistente pasó en los últimos 3 días.
    const pedidos = reservas.filter((r) => r.estado === "pide").sort((a, b) => (b.creada || "").localeCompare(a.creada || ""));
    const sueltos = avisos.filter((a) => a.motivo === "reservar" && (a.estado || "pendiente") === "pendiente" && !R.porAviso(a.id));
    // Una fila por persona: si ya pidió reservar, no se repite; si mandó varios avisos, se juntan.
    const yaEstan = new Set([...pedidos.map((r) => r.convId), ...sueltos.map((a) => a.waId)].filter(Boolean));
    const porPersona = new Map();
    for (const a of avisos) {
      if (a.motivo === "reservar" || a.estado === "resuelto" || !a.fecha || Date.now() - new Date(a.fecha) >= RECIENTE_MS || yaEstan.has(a.waId)) continue;
      const clave = a.waId || a.id;
      const previo = porPersona.get(clave);
      if (!previo) { porPersona.set(clave, { ...a, motivos: [a.motivo] }); continue; }
      if (!previo.motivos.includes(a.motivo)) previo.motivos.push(a.motivo);
      if (a.fecha > previo.fecha) Object.assign(previo, { fecha: a.fecha, resumen: a.resumen });
    }
    const otros = [...porPersona.values()];
    const filasAv = [
      ...pedidos.map((r) => fila(r.nombre, ["Pidió reservar", R.rango(r), r.total ? "cotizado " + R.plata(r.total) : "", r.canal].filter(Boolean).join(" · "),
        [boton("Ver ficha", "btn btn--sm", () => R.abrir(r.id)), boton("Pedir la seña", "btn btn--sm btn--lime", () => R.avanzar(r.id))])),
      ...sueltos.map((a) => fila(a.nombre || `Cliente de ${a.canal}`, ["Pidió reservar", a.canal, cuando(a.fecha)].filter(Boolean).join(" · "),
        [boton("Pasar a Reservas", "btn btn--sm btn--lime", () => R.nueva({}, a.id))], a.resumen)),
      ...otros.map((a) => fila(a.nombre || `Cliente de ${a.canal}`, [a.motivos.map((m) => MOTIVO[m] || m).join(" y "), a.canal, cuando(a.fecha)].filter(Boolean).join(" · "),
        a.waId ? [boton("Ver charla", "btn btn--sm", () => abrirChat(a.waId))] : [], a.resumen)),
    ].slice(0, 7);
    $("hoyAvisos").replaceChildren(...(filasAv.length ? filasAv : [vacio("No tenés nada pendiente. El asistente se está ocupando.")]));

    // Entran y salen en los próximos 7 días.
    const fin = sumar(hoy, 6);
    const eventos = [];
    for (const r of reservas.filter((x) => ["confirmada", "en_curso", "terminada"].includes(x.estado))) {
      if (r.entrada >= hoy && r.entrada <= fin && r.estado === "confirmada") eventos.push([r.entrada, "entra", r]);
      if (r.salida >= hoy && r.salida <= fin && ["confirmada", "en_curso"].includes(r.estado)) eventos.push([r.salida, "sale", r]);
    }
    eventos.sort((a, b) => a[0].localeCompare(b[0]) || (a[1] === "sale" ? -1 : 1));
    $("hoySemana").replaceChildren(...(eventos.length ? eventos.map(([f, t, r]) => {
      const b = el("button", "fila fila--boton fila--dia");
      b.type = "button";
      const txt = el("div");
      txt.append(el("b", null, `${t === "entra" ? "Entra" : "Sale"} ${r.nombre}`));
      const det = t === "entra"
        ? [r.personas ? `${r.personas} personas` : "", r.saldoCobrado ? "" : `cobrar saldo ${R.plata(R.saldo(r))}`, r.deposito && r.depositoEstado === "no" ? `depósito ${R.plata(r.deposito)}` : ""]
        : [r.deposito && r.depositoEstado === "recibido" ? `depósito ${R.plata(r.deposito)} a devolver` : ""];
      txt.append(el("span", "fila__sub", det.filter(Boolean).join(" · ") || R.rango(r)));
      b.append(tileDia(f, diasEntre(hoy, f)), txt, el("span", "tag " + (t === "entra" ? "tag--lime" : ""), t === "entra" ? "Entra" : "Sale"));
      b.addEventListener("click", () => R.abrir(r.id));
      return b;
    }) : [vacio("No entra ni sale nadie en los próximos 7 días.")]));

    // Este fin de semana: libre u ocupado, y el próximo libre si está tomado.
    const ocupado = (f) => manuales.has(f) || reservas.some((r) => R.BLOQUEAN.includes(r.estado) && r.entrada <= f && f <= r.salida);
    const quien = (f) => reservas.find((r) => (R.BLOQUEAN.includes(r.estado) || r.estado === "sena") && r.entrada <= f && f <= r.salida);
    const sab = sabadoActual();
    const estadoFinde = (s) => {
      const a = ocupado(s), b = ocupado(sumar(s, 1));
      return a && b ? "Ocupado" : a ? "Sábado ocupado" : b ? "Domingo ocupado" : "Libre";
    };
    const est = estadoFinde(sab);
    const r1 = quien(sab) || quien(sumar(sab, 1));
    let proxLibre = null;
    for (let i = 1; i < 16 && !proxLibre; i++) if (estadoFinde(sumar(sab, 7 * i)) === "Libre") proxLibre = sumar(sab, 7 * i);
    const sub = est === "Libre"
      ? (r1 && r1.estado === "sena" ? `${r1.nombre} lo pidió y espera la seña` : "Todavía sin alquilar")
      : [r1 ? r1.nombre : "Bloqueado por vos", proxLibre ? `el próximo libre es el ${rangoFinde(proxLibre)}` : ""].filter(Boolean).join(" · ");
    $("hoyFinde").replaceChildren(fila(cap(rangoFinde(sab)), sub,
      [el("span", "tag " + (est === "Libre" ? "tag--lime" : est === "Ocupado" ? "" : "tag--amb"), est)]));

    // Señas por vencer.
    const senas = reservas.filter((r) => r.estado === "sena").sort((a, b) => (a.senaVence || "9").localeCompare(b.senaVence || "9"));
    $("hoySenas").replaceChildren(...(senas.length ? senas.map((r) => {
      const sub = el("span", "fila__sub");
      sub.append(document.createTextNode(`Seña ${R.plata(r.sena)} · ${R.rango(r)} · `));
      sub.append(el("span", r.senaVence && diasEntre(hoy, r.senaVence) <= 1 ? "rojo" : null, R.vence(r.senaVence) || "sin vencimiento"));
      return fila(r.nombre, sub, [boton("Ver", "btn btn--sm", () => R.abrir(r.id)), boton("Registrar seña", "btn btn--sm btn--lime", () => R.avanzar(r.id))]);
    }) : [vacio("No hay señas pendientes.")]));

    // Depósitos para devolver.
    const deps = reservas.filter((r) => r.estado === "terminada" && r.deposito && r.depositoEstado === "recibido");
    $("hoyDepCard").hidden = !deps.length;
    $("hoyDep").replaceChildren(...deps.map((r) => fila(r.nombre, `${R.plata(r.deposito)} · salió el ${R.fd(r.salida)}`,
      [boton("Marcar devuelto", "btn btn--sm btn--primary", () => R.avanzar(r.id))])));
  }

  window.QLPHoy = {
    iniciar(opciones) {
      ir = opciones.ir;
      abrirChat = opciones.abrirChat;
    },
    cargar,
    pintar,
  };
})();
