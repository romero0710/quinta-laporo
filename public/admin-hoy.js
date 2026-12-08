// Panel admin — pantalla "Hoy": lo que el dueño tiene que mirar apenas entra.
// Usa solo datos que ya existen: fechas ocupadas, avisos del bot, conversaciones y el resumen del mes.
// Todo se arma con textContent (nombres y textos vienen de la gente, nunca se insertan como HTML).
(function () {
  const $ = (id) => document.getElementById(id);
  const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const MES_C = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const MOTIVO = { reservar: "Pidió reservar", visitar: "Quiere visitar", descuento: "Pidió descuento", consulta: "No supo responder", queja: "Queja" };
  const RECIENTE_MS = 3 * 86400000; // avisos que no son reservas: se muestran 3 días

  let ir = () => {};
  let abrirChat = () => {};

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
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const sumarDias = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const plata = (n) => "$" + Number(n || 0).toLocaleString("es-AR");

  // "12 y 13 de diciembre" / "31 de diciembre y 1 de enero"
  function rangoFinde(sab) {
    const dom = sumarDias(sab, 1);
    return sab.getMonth() === dom.getMonth()
      ? `${sab.getDate()} y ${dom.getDate()} de ${MESES[dom.getMonth()]}`
      : `${sab.getDate()} de ${MESES[sab.getMonth()]} y ${dom.getDate()} de ${MESES[dom.getMonth()]}`;
  }

  function cuando(ts) {
    if (!ts) return "";
    const d = new Date(ts);
    const hoy = new Date();
    const hora = d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    if (d.toDateString() === hoy.toDateString()) return "Hoy " + hora;
    if (d.toDateString() === sumarDias(hoy, -1).toDateString()) return "Ayer " + hora;
    return `${d.getDate()} ${MES_C[d.getMonth()]} ${hora}`;
  }

  // Fines de semana desde hoy: si hoy es sábado o domingo, cuenta el de ahora.
  function findes(ocupadas, cuantos) {
    const hoy = new Date();
    let sab = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
    if (sab.getDay() === 0) sab = sumarDias(sab, -1);
    while (sab.getDay() !== 6) sab = sumarDias(sab, 1);
    const lista = [];
    for (let i = 0; i < cuantos; i++) {
      const s = sumarDias(sab, 7 * i);
      const sabOc = ocupadas.has(ymd(s));
      const domOc = ocupadas.has(ymd(sumarDias(s, 1)));
      const estado = sabOc && domOc ? "ocupado" : sabOc ? "sabado" : domOc ? "domingo" : "libre";
      lista.push({ sab: s, estado });
    }
    return lista;
  }
  const ESTADO_FINDE = {
    libre: ["Libre", "tag tag--lime"],
    ocupado: ["Ocupado", "tag"],
    sabado: ["Sábado ocupado", "tag tag--amb"],
    domingo: ["Domingo ocupado", "tag tag--amb"],
  };

  function pintarFindes(contenedor, ocupadas, cuantos) {
    const filas = findes(ocupadas, cuantos).map((f, i) => {
      const fila = el("div", "fila");
      const txt = el("div");
      txt.append(el("b", null, cap(rangoFinde(f.sab))));
      txt.append(el("span", "fila__sub", i === 0 ? "Este fin de semana" : i === 1 ? "El que viene" : `En ${i} semanas`));
      const [texto, cls] = ESTADO_FINDE[f.estado];
      const acc = el("div", "fila__acc");
      acc.append(el("span", cls, texto));
      fila.append(txt, acc);
      return fila;
    });
    contenedor.replaceChildren(...filas);
  }

  async function traer(url) {
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) return null;
      return await res.json();
    } catch (e) {
      return null;
    }
  }

  function nombreDe(c) {
    return c.nombre || (c.canal === "WhatsApp" ? "+" + c.id : `Cliente de ${c.canal}`);
  }

  function vistazo(texto, valor, detalle, { alerta, palabra, alHacerClic } = {}) {
    const b = el("button", "card vistazo__item" + (alerta ? " vistazo__item--alerta" : ""));
    b.type = "button";
    b.append(el("span", null, texto), el("b", palabra ? "palabra" : null, valor), el("small", null, detalle));
    b.addEventListener("click", alHacerClic);
    return b;
  }

  async function cargar() {
    const ahora = new Date();
    const h = ahora.getHours();
    const dueno = document.body.dataset.dueno || "";
    const saludo = h >= 5 && h < 13 ? "Buen día" : h >= 13 && h < 20 ? "Buenas tardes" : "Buenas noches";
    $("hoySaludo").textContent = dueno && !dueno.startsWith("{{") ? `${saludo}, ${dueno}` : saludo;
    $("hoyFecha").textContent = `${cap(DIAS[ahora.getDay()])} ${ahora.getDate()} de ${MESES[ahora.getMonth()]}. Esto es lo que tenés para mirar hoy.`;

    const [ocup, av, conv, res] = await Promise.all([
      traer("/api/occupied"), traer("/api/admin/avisos"), traer("/api/admin/conversaciones"), traer("/api/admin/resumen"),
    ]);
    const ocupadas = new Set((ocup && ocup.occupied) || []);
    const avisos = (av && av.avisos) || [];
    const charlas = (conv && conv.conversaciones) || [];
    const mes = res && res.ok ? res.actual : null;

    const pendientes = avisos.filter((a) => a.motivo === "reservar" && (a.estado || "pendiente") === "pendiente");
    const recientes = avisos.filter((a) => a.motivo !== "reservar" && a.fecha && Date.now() - new Date(a.fecha) < RECIENTE_MS);
    const deHoy = charlas.filter((c) => c.ultimo && c.ultimo.ts && new Date(c.ultimo.ts).toDateString() === ahora.toDateString());
    const pausadas = charlas.filter((c) => c.pausado_hasta).length;
    const finde = findes(ocupadas, 1)[0];
    const proxLibre = findes(ocupadas, 12).find((f) => f.estado === "libre");

    // Cuatro números arriba, cada uno lleva a su pantalla.
    $("hoyVistazo").replaceChildren(
      vistazo("Reservas por confirmar", String(pendientes.length),
        pendientes.length ? pendientes.slice(0, 3).map((a) => a.nombre || "Sin nombre").join(" · ") : "Todo al día",
        { alerta: pendientes.length > 0, alHacerClic: () => { ir("avisos"); const f = document.querySelector('[data-filtro="pendiente"]'); if (f) f.click(); } }),
      vistazo(`Este finde · ${rangoFinde(finde.sab)}`, ESTADO_FINDE[finde.estado][0],
        finde.estado === "libre" ? "Todavía sin alquilar" : proxLibre ? `El próximo libre: ${rangoFinde(proxLibre.sab)}` : "Los próximos están ocupados",
        { palabra: true, alHacerClic: () => ir("disponibilidad") }),
      vistazo("Charlas de hoy", String(deHoy.length),
        pausadas ? `${pausadas} con el asistente pausado` : "El asistente atiende todas",
        { alHacerClic: () => ir("conversaciones") }),
      mes
        ? vistazo(`En ${MESES[Number(mes.mes.slice(5, 7)) - 1]}`, String(mes.conversaciones),
          mes.conversaciones
            ? `charlas · ${Math.round((mes.curiosos / mes.conversaciones) * 100)}% las resolvió solo · ${mes.fuera_de_horario} de noche`
            : "charlas este mes",
          { alHacerClic: () => ir("resumen") })
        : vistazo("Este mes", "–", "No se pudo cargar el resumen", { alHacerClic: () => ir("resumen") }),
    );

    // Para mirar: reservas pendientes primero, después lo reciente.
    const lista = [...pendientes, ...recientes].slice(0, 6);
    $("hoyAvisos").replaceChildren(...(lista.length ? lista.map((a) => {
      const fila = el("div", "fila");
      const txt = el("div");
      txt.append(el("b", null, a.nombre || "Sin nombre"));
      const partes = [MOTIVO[a.motivo] || a.motivo, a.canal, cuando(a.fecha)];
      if (a.monto) partes.push("cotizado " + plata(a.monto));
      txt.append(el("span", "fila__sub", partes.filter(Boolean).join(" · ")));
      txt.append(el("span", "fila__txt", a.resumen || ""));
      const acc = el("div", "fila__acc");
      if (a.waId) acc.append(boton("Ver charla", "btn btn--sm" + (a.motivo === "reservar" ? " btn--lime" : ""), () => abrirChat(a.waId)));
      fila.append(txt, acc);
      return fila;
    }) : [el("p", "vacio", "No tenés nada pendiente. El asistente se está ocupando.")]));

    pintarFindes($("hoyFindes"), ocupadas, 4);

    const ultimas = charlas.slice(0, 5);
    $("hoyCharlas").replaceChildren(...(ultimas.length ? ultimas.map((c) => {
      const b = el("button", "fila fila--boton");
      b.type = "button";
      const txt = el("div");
      txt.append(el("b", null, nombreDe(c)));
      txt.append(el("span", "fila__txt", (c.ultimo && c.ultimo.texto) || ""));
      const acc = el("div", "fila__acc");
      acc.append(el("span", "fila__sub", c.canal + " · " + cuando(c.ultimo && c.ultimo.ts)));
      if (c.pausado_hasta) acc.append(el("span", "tag tag--pausa", "Pausado"));
      b.append(txt, acc);
      b.addEventListener("click", () => abrirChat(c.id));
      return b;
    }) : [el("p", "vacio", "Todavía no hay conversaciones.")]));
  }

  window.QLPHoy = {
    iniciar(opciones) {
      ir = opciones.ir;
      abrirChat = opciones.abrirChat;
    },
    cargar,
    pintarFindes,
  };
})();
