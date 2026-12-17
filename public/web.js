// Web pública de las quintas: calendario con precio por día, calculadora de precio y visor de fotos.
// Los datos de la casa llegan en <script id="datos"> (los arma lib/web.js); precios y ocupación, de la API.
(function () {
  const D = JSON.parse(document.getElementById("datos").textContent);
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const DSEM = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
  const avisar = (tipo) => {
    try {
      const cuerpo = new Blob([JSON.stringify({ tipo })], { type: "application/json" });
      if (!(navigator.sendBeacon && navigator.sendBeacon("/api/evento", cuerpo))) fetch("/api/evento", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tipo }), keepalive: true });
    } catch (e) { /* contar visitas nunca debe romper la página */ }
  };
  // Cualquier link a WhatsApp de la página cuenta como consulta.
  document.addEventListener("click", (e) => { if (e.target.closest('a[href^="https://wa.me/"]')) avisar("whatsapp"); });
  const plata = (n) => "$" + Math.round(n).toLocaleString("es-AR");
  const corto = (n) => (n >= 1000000 ? (n / 1000000).toLocaleString("es-AR", { maximumFractionDigits: 1 }) + "M" : String(Math.round(n / 1000)));
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fechaUTC = (f) => new Date(f + "T00:00:00Z");
  const diaSem = (f) => DSEM[(fechaUTC(f).getUTCDay() + 6) % 7];
  const ddmm = (f) => `${Number(f.slice(8))}/${Number(f.slice(5, 7))}`;
  const lindo = (f) => `${diaSem(f)} ${ddmm(f)}`;

  const cal = document.getElementById("calendario");
  const ayuda = document.getElementById("ayuda");
  const coti = document.getElementById("cotizacion");
  const inputPersonas = document.getElementById("personas");
  const consultar = document.getElementById("consultar");
  const piePrecio = document.getElementById("flotante-texto");
  const textoPieInicial = piePrecio ? piePrecio.innerHTML : "";

  const estado = {
    modo: D.soloPernocte ? "pernocte" : "dia",
    desde: null,
    hasta: null,
    mes: D.hoy.slice(0, 7),
    meses: {}, // "2026-12" -> { "2026-12-01": {...} }
    pedido: 0,
  };
  const mesMin = D.hoy.slice(0, 7);
  const mesMax = (D.temporadaHasta || "").slice(0, 7) || null;

  function moverMes(mes, n) {
    let [a, m] = mes.split("-").map(Number);
    m += n;
    while (m > 12) { m -= 12; a++; }
    while (m < 1) { m += 12; a--; }
    return `${a}-${String(m).padStart(2, "0")}`;
  }

  async function cargarMes(mes) {
    if (estado.meses[mes]) return estado.meses[mes];
    const res = await fetch(`/api/calendario?mes=${mes}`, { cache: "no-store" });
    if (!res.ok) throw new Error("calendario");
    const data = await res.json();
    const mapa = {};
    for (const d of data.dias) mapa[d.fecha] = d;
    estado.meses[mes] = mapa;
    return mapa;
  }

  function infoDia(f) {
    const m = estado.meses[f.slice(0, 7)];
    return m ? m[f] : null;
  }

  const elegible = (d) => d && !d.pasado && !d.fuera && !d.ocupado && (d.paquete || !d.sinPrecio);

  // ---------- Calendario ----------
  async function dibujar() {
    if (!cal) return;
    let dias;
    try {
      dias = await cargarMes(estado.mes);
    } catch (e) {
      cal.innerHTML = `<p class="calendario__cargando">No pudimos cargar el calendario. Consultanos por WhatsApp.</p>`;
      return;
    }
    const [a, m] = estado.mes.split("-").map(Number);
    const primero = (new Date(Date.UTC(a, m - 1, 1)).getUTCDay() + 6) % 7;
    const hayPaquete = Object.values(dias).some((d) => d.paquete);
    const hayPrecio = Object.values(dias).some((d) => d.precio && !d.pasado);
    let html = `<div class="cal__cabeza">
        <button type="button" class="cal__nav" data-mes="-1" aria-label="Mes anterior" ${estado.mes <= mesMin ? "disabled" : ""}>‹</button>
        <span class="cal__mes">${MESES[m - 1]} ${a}</span>
        <button type="button" class="cal__nav" data-mes="1" aria-label="Mes siguiente" ${mesMax && estado.mes >= mesMax ? "disabled" : ""}>›</button>
      </div><div class="cal__grilla" role="grid">`;
    html += DSEM.map((d) => `<span class="cal__dsem" aria-hidden="true">${d}</span>`).join("");
    for (let i = 0; i < primero; i++) html += "<span></span>";
    for (const d of Object.values(dias)) {
      const f = d.fecha;
      const clases = ["cal__dia"];
      let chico = "";
      let estadoTxt = "";
      if (d.pasado || d.fuera || (d.sinPrecio && !d.paquete)) { clases.push("cal__dia--apagado"); estadoTxt = "no disponible"; }
      else if (d.ocupado) { clases.push("cal__dia--ocupado"); estadoTxt = "ocupado"; }
      else if (d.paquete) { clases.push("cal__dia--paquete"); chico = "fiesta"; estadoTxt = `paquete ${d.paquete}`; }
      else { chico = corto(d.precio); estadoTxt = plata(d.precio); }
      if (d.paquete && d.ocupado) clases.push("cal__dia--paquete");
      if (f === D.hoy) clases.push("cal__dia--hoy");
      const fin = estado.hasta || estado.desde;
      if (estado.desde && f >= estado.desde && f <= fin) clases.push(f === estado.desde || f === fin ? "cal__dia--elegido" : "cal__dia--rango");
      html += `<button type="button" class="${clases.join(" ")}" data-fecha="${f}" ${elegible(d) ? "" : "disabled"} aria-label="${lindo(f)}, ${esc(estadoTxt)}" aria-pressed="${clases.includes("cal__dia--elegido")}">
          <b>${Number(f.slice(8))}</b>${chico ? `<small>${chico}</small>` : ""}</button>`;
    }
    html += `</div><div class="cal__leyenda">
        ${hayPrecio ? "<span>Precio por día, en miles</span>" : ""}
        <span><i style="background:color-mix(in srgb,var(--tinta) 30%,transparent)"></i>Ocupado</span>
        ${hayPaquete ? `<span><i style="background:color-mix(in srgb,var(--acento) 25%,transparent)"></i>Fiestas: paquete completo</span>` : ""}
      </div>`;
    cal.innerHTML = html;
  }

  function textoAyuda() {
    if (!ayuda) return;
    if (estado.modo === "pernocte") {
      ayuda.textContent = !estado.desde ? "Tocá el día que llegás." : !estado.hasta ? "Ahora tocá el día que te vas." : "Tocá otra fecha para empezar de nuevo.";
    } else {
      ayuda.textContent = !estado.desde ? "Tocá el día que venís." : "Tocá otro día para cambiarlo. Para quedarte varios días, elegí Quedarse a dormir.";
    }
  }

  if (cal) {
    cal.addEventListener("click", (e) => {
      const nav = e.target.closest("[data-mes]");
      if (nav) {
        estado.mes = moverMes(estado.mes, Number(nav.dataset.mes));
        dibujar();
        return;
      }
      const b = e.target.closest("[data-fecha]");
      if (!b || b.disabled) return;
      const f = b.dataset.fecha;
      // Pasar el día es siempre un solo día: cada toque elige ese día.
      if (estado.modo === "dia") {
        estado.desde = f;
        estado.hasta = f;
      } else if (!estado.desde || estado.hasta || f < estado.desde) {
        estado.desde = f;
        estado.hasta = null;
      } else if (f === estado.desde) {
        if (estado.modo === "dia") estado.hasta = f;
      } else {
        estado.hasta = f;
      }
      // Un día de fiestas elige el paquete entero (la API devuelve el rango completo).
      const info = infoDia(f);
      if (info && info.paquete && estado.hasta == null) estado.hasta = f;
      dibujar();
      textoAyuda();
      cotizar();
    });
  }

  // ---------- Modo y personas ----------
  document.querySelectorAll("[data-modo]").forEach((b) => {
    b.addEventListener("click", () => {
      estado.modo = b.dataset.modo;
      document.querySelectorAll("[data-modo]").forEach((x) => x.setAttribute("aria-checked", String(x === b)));
      if (estado.modo === "pernocte" && estado.hasta === estado.desde) estado.hasta = null;
      if (estado.modo === "dia" && estado.desde) estado.hasta = estado.desde;
      dibujar();
      textoAyuda();
      cotizar();
    });
  });

  function personas() {
    const n = parseInt(inputPersonas && inputPersonas.value, 10);
    return Number.isInteger(n) && n > 0 ? n : 1;
  }
  let espera;
  document.querySelectorAll("[data-paso]").forEach((b) => {
    b.addEventListener("click", () => {
      inputPersonas.value = Math.max(1, Math.min(D.maxDia, personas() + Number(b.dataset.paso)));
      clearTimeout(espera);
      espera = setTimeout(cotizar, 250);
    });
  });
  if (inputPersonas) {
    inputPersonas.addEventListener("input", () => {
      clearTimeout(espera);
      espera = setTimeout(cotizar, 400);
    });
    inputPersonas.addEventListener("blur", () => {
      inputPersonas.value = Math.max(1, Math.min(D.maxDia, personas()));
    });
  }

  // ---------- Cotización ----------
  function linkWhatsApp(texto) {
    if (!consultar || !D.whatsapp) return;
    consultar.href = `https://wa.me/${D.whatsapp}?text=${encodeURIComponent(texto)}`;
  }

  function aviso(texto, error) {
    coti.innerHTML = `<p class="coti__aviso${error ? " coti__aviso--error" : ""}">${esc(texto)}</p>`;
  }

  function pie(texto) {
    if (piePrecio) piePrecio.innerHTML = texto || textoPieInicial;
  }

  const NOMBRE_TIPO = {
    "día de semana": ["día de semana", "días de semana"],
    "fin de semana": ["día de fin de semana", "días de fin de semana"],
    feriado: ["feriado", "feriados"],
  };

  async function cotizar() {
    const p = personas();
    const base = `Hola! Quiero consultar por ${D.nombre}`;
    if (!estado.desde || (estado.modo === "pernocte" && !estado.hasta)) {
      coti.innerHTML = "";
      pie("");
      linkWhatsApp(estado.desde ? `${base} desde el ${lindo(estado.desde)}, para ${p} personas.` : base);
      return;
    }
    if (estado.modo === "pernocte" && p > D.maxPernocte) {
      aviso(D.maxDia > D.maxPernocte
        ? `Para dormir el máximo es de ${D.maxPernocte} personas. Si algunos vienen solo de día, consultanos por WhatsApp y te pasamos el precio.`
        : `El máximo es de ${D.maxPernocte} personas.`, true);
      return;
    }
    const desde = estado.desde;
    const hasta = estado.hasta || estado.desde;
    const id = ++estado.pedido;
    const q = new URLSearchParams({ desde, hasta, personas: String(p), pernocte: estado.modo === "pernocte" ? "si" : "no" });
    let r;
    try {
      const res = await fetch(`/api/disponibilidad?${q}`, { cache: "no-store" });
      r = await res.json();
    } catch (e) {
      if (id === estado.pedido) aviso("No pudimos calcular el precio. Probá de nuevo o consultanos por WhatsApp.", true);
      return;
    }
    if (id !== estado.pedido) return;
    if (!r.ok) {
      if (r.sin_precio) aviso("Para alguna de esas fechas todavía no hay precio. Consultanos por WhatsApp.", true);
      else if (r.fuera_de_temporada || r.supera_maximo) aviso(r.error, true);
      else aviso("No pudimos calcular ese rango. Probá con otras fechas o consultanos por WhatsApp.", true);
      linkWhatsApp(`${base} del ${lindo(desde)} al ${lindo(hasta)}, para ${p} personas.`);
      pie("");
      return;
    }

    let notaAjuste = "";
    if (r.rango_ajustado) {
      estado.desde = r.rango_ajustado.desde;
      estado.hasta = r.rango_ajustado.hasta;
      notaAjuste = "Las fiestas se alquilan como paquete completo, así que te mostramos el paquete entero.";
      dibujar();
      textoAyuda();
    }
    const ini = r.dias[0].fecha;
    const fin = r.dias[r.dias.length - 1].fecha;
    const pernocte = r.pernocte;
    const rango = ini === fin ? `el ${lindo(ini)}` : `del ${lindo(ini)} al ${lindo(fin)}`;
    const queHacer = pernocte ? "quedarnos a dormir" : "pasar el día";

    const ocupados = r.dias.filter((d) => !d.disponible).map((d) => lindo(d.fecha));
    if (ocupados.length) {
      aviso(`${ocupados.length === 1 ? "Ese día ya está reservado" : "Esos días ya están reservados"}: ${ocupados.join(", ")}. Probá con otras fechas.`, true);
      linkWhatsApp(`${base} ${rango}, para ${p} personas, para ${queHacer}.`);
      pie("");
      return;
    }

    // Días normales agrupados por tipo y precio.
    const grupos = new Map();
    let adicional = 0;
    let extrasPorDia = 0;
    for (const d of r.dias) {
      adicional += d.adicional || 0;
      if (d.personas_extra) extrasPorDia = Math.max(extrasPorDia, d.personas_extra);
      if (d.tipo.startsWith("paquete")) continue;
      // Si el precio no depende del tipo de día (precio por mes), se agrupa solo por precio.
      const clave = D.precioPorMes ? String(d.precio) : `${d.tipo}|${d.precio}`;
      const g = grupos.get(clave) || { tipo: d.tipo, precio: d.precio, n: 0 };
      g.n++;
      grupos.set(clave, g);
    }
    const lineas = [];
    for (const g of grupos.values()) {
      const nombres = NOMBRE_TIPO[g.tipo] || [g.tipo, g.tipo];
      const nombre = D.precioPorMes ? ["día", "días"] : nombres;
      lineas.push([`${g.n} ${g.n === 1 ? nombre[0] : nombre[1]} × ${plata(g.precio)}`, plata(g.n * g.precio)]);
    }
    for (const pq of r.paquetes || []) lineas.push([`Paquete ${pq.nombre} (${ddmm(pq.desde)} al ${ddmm(pq.hasta)})`, plata(pq.precio)]);
    const diasConExtra = r.dias.filter((d) => d.adicional).length;
    if (adicional) lineas.push([`${extrasPorDia} ${extrasPorDia === 1 ? "persona extra" : "personas extra"} × ${plata(D.extra)}` + (diasConExtra > 1 ? ` × ${diasConExtra} días` : ""), plata(adicional)]);
    const descuento = r.descuento ? r.descuento.monto : 0;

    const horario = pernocte
      ? `Entrás el ${lindo(ini)} a las ${D.horario.entrada} h y te vas el ${lindo(fin)} a las ${D.horario.salida} h.`
      : ini === fin ? `De ${D.horario.entrada} a ${D.horario.salida} h.` : `Cada día de ${D.horario.entrada} a ${D.horario.salida} h.`;
    const sena = D.sena ? Math.round((r.total * D.sena) / 100) : 0;

    coti.innerHTML = `
      <ul class="coti__lineas">
        ${lineas.map(([a, b]) => `<li><span>${esc(a)}</span><span>${b}</span></li>`).join("")}
        ${descuento ? `<li class="coti__descuento"><span>Descuento por ${r.descuento.dias} días</span><span>−${plata(descuento)}</span></li>` : ""}
      </ul>
      <div class="coti__total"><span>Total para ${p} ${p === 1 ? "persona" : "personas"}</span><strong>${plata(r.total)}</strong></div>
      ${sena ? `<p class="coti__sena">Para reservar: seña del ${D.sena}% (${plata(sena)}).</p>` : ""}
      <p class="coti__horario">${esc(horario)}${D.extra ? " Menores de 3 no pagan extra." : ""}</p>
      ${notaAjuste ? `<p class="coti__aviso">${esc(notaAjuste)}</p>` : ""}`;
    linkWhatsApp(`${base} ${rango}, para ${p} personas, para ${queHacer}. En la web me dio ${plata(r.total)}. ¿Está disponible?`);
    avisar("calculo");
    pie(`Total <strong>${plata(r.total)}</strong><br>${esc(rango.replace(/^el /, ""))}, ${p} ${p === 1 ? "persona" : "personas"}`);
  }

  textoAyuda();
  dibujar();
})();

// ---------- Visor de fotos ----------
(function () {
  const visor = document.getElementById("visor");
  const fotosEl = document.getElementById("fotos");
  if (!visor || !fotosEl || typeof visor.showModal !== "function") return;
  const fotos = JSON.parse(fotosEl.textContent);
  const img = visor.querySelector("img");
  const pie = visor.querySelector("figcaption");
  let actual = 0;

  function mostrar(i) {
    actual = (i + fotos.length) % fotos.length;
    img.src = fotos[actual].src;
    img.alt = fotos[actual].alt;
    pie.textContent = `${fotos[actual].alt} (${actual + 1} de ${fotos.length})`;
  }
  document.querySelectorAll("[data-foto]").forEach((b) => {
    b.addEventListener("click", () => {
      mostrar(Number(b.dataset.foto) || 0);
      visor.showModal();
    });
  });
  visor.querySelector(".visor__cerrar").addEventListener("click", () => visor.close());
  visor.querySelector(".visor__flecha--ant").addEventListener("click", () => mostrar(actual - 1));
  visor.querySelector(".visor__flecha--sig").addEventListener("click", () => mostrar(actual + 1));
  visor.addEventListener("click", (e) => { if (e.target === visor) visor.close(); });
  visor.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") mostrar(actual - 1);
    if (e.key === "ArrowRight") mostrar(actual + 1);
  });
  let x0 = null;
  visor.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  visor.addEventListener("touchend", (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 40) mostrar(actual + (dx < 0 ? 1 : -1));
    x0 = null;
  });
})();

// ---------- Panel de la calculadora: se abre con el botón fijo y con "Calcular precio" ----------
(function () {
  const panel = document.getElementById("reservar");
  const flotante = document.getElementById("flotante");
  if (!panel || typeof panel.showModal !== "function") return;
  const abrir = () => {
    if (!panel.open) panel.showModal();
    if (flotante) flotante.setAttribute("aria-expanded", "true");
  };
  document.querySelectorAll("[data-abrir-reserva]").forEach((b) => b.addEventListener("click", abrir));
  document.querySelectorAll("[data-cerrar-reserva]").forEach((b) => b.addEventListener("click", () => panel.close()));
  panel.addEventListener("close", () => { if (flotante) flotante.setAttribute("aria-expanded", "false"); });
  // Tocar afuera de la tarjeta cierra el panel.
  panel.addEventListener("click", (e) => {
    const r = panel.getBoundingClientRect();
    const dentro = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!dentro) panel.close();
  });
  if (location.hash === "#reservar") abrir();
})();

// ---------- Barra: transparente sobre la portada, sólida al bajar ----------
(function () {
  const barra = document.getElementById("barra");
  const portada = document.querySelector(".portada");
  if (!barra || !portada) return;
  const revisar = () => barra.classList.toggle("barra--solida", window.scrollY > portada.offsetHeight - barra.offsetHeight - 10);
  window.addEventListener("scroll", revisar, { passive: true });
  window.addEventListener("resize", revisar);
  revisar();
})();

// ---------- Carriles (fotos, reseñas, videos): la ruedita del mouse los mueve de costado ----------
(function () {
  document.querySelectorAll("[data-carril]").forEach((c) => {
    const pista = c.querySelector(".carril__pista");
    const ant = c.querySelector(".carril__flecha--ant");
    const sig = c.querySelector(".carril__flecha--sig");
    const flechas = () => {
      const max = pista.scrollWidth - pista.clientWidth;
      if (ant) ant.hidden = pista.scrollLeft <= 2;
      if (sig) sig.hidden = pista.scrollLeft >= max - 2;
    };
    const paso = () => Math.max(240, pista.clientWidth * 0.8);
    if (ant) ant.addEventListener("click", () => pista.scrollBy({ left: -paso(), behavior: "smooth" }));
    if (sig) sig.addEventListener("click", () => pista.scrollBy({ left: paso(), behavior: "smooth" }));
    pista.addEventListener("scroll", flechas, { passive: true });
    window.addEventListener("resize", flechas);
    // La ruedita (vertical) mueve el carril de costado; al llegar a una punta, la página sigue bajando normal.
    pista.addEventListener("wheel", (e) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const max = pista.scrollWidth - pista.clientWidth;
      if (max <= 0) return;
      const yendo = e.deltaY > 0 ? pista.scrollLeft < max - 1 : pista.scrollLeft > 1;
      if (!yendo) return;
      e.preventDefault();
      pista.scrollLeft += e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY;
    }, { passive: false });
    pista.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") { pista.scrollBy({ left: paso(), behavior: "smooth" }); e.preventDefault(); }
      if (e.key === "ArrowLeft") { pista.scrollBy({ left: -paso(), behavior: "smooth" }); e.preventDefault(); }
    });
    flechas();
    window.addEventListener("load", flechas);
  });
})();

// ---------- Pestañas de los espacios (Afuera, Quincho, La casa) ----------
(function () {
  const lista = document.querySelector(".espacios__pestanas");
  if (!lista) return;
  const pestanas = [...lista.querySelectorAll('[role="tab"]')];
  const elegir = (t) => {
    pestanas.forEach((x) => {
      const activa = x === t;
      x.setAttribute("aria-selected", String(activa));
      x.tabIndex = activa ? 0 : -1;
      document.getElementById(x.getAttribute("aria-controls")).hidden = !activa;
    });
  };
  pestanas.forEach((t, i) => {
    t.addEventListener("click", () => elegir(t));
    t.addEventListener("keydown", (e) => {
      const n = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!n) return;
      const otra = pestanas[(i + n + pestanas.length) % pestanas.length];
      elegir(otra);
      otra.focus();
    });
  });
})();

// ---------- Visor de videos: se abre grande y con sonido ----------
(function () {
  const visor = document.getElementById("visor-video");
  const datos = document.getElementById("videos-datos");
  if (!visor || !datos || typeof visor.showModal !== "function") return;
  const videos = JSON.parse(datos.textContent);
  const video = visor.querySelector("video");
  const pie = visor.querySelector("figcaption");
  document.querySelectorAll("[data-video]").forEach((b) => {
    b.addEventListener("click", () => {
      const v = videos[Number(b.dataset.video)];
      if (!v) return;
      video.src = v.src;
      pie.textContent = v.titulo;
      visor.showModal();
      video.play().catch(() => {});
    });
  });
  visor.addEventListener("close", () => { video.pause(); video.removeAttribute("src"); video.load(); });
  visor.querySelector(".visor__cerrar").addEventListener("click", () => visor.close());
  visor.addEventListener("click", (e) => { if (e.target === visor) visor.close(); });
})();

// ---------- Videos que se mueven solos, sin sonido: al pasar el mouse (compu) o al quedar a la vista (celu) ----------
(function () {
  const clips = [...document.querySelectorAll(".clip")];
  if (!clips.length || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const mover = (c, si) => {
    const v = c.querySelector(".clip__vista");
    if (!v) return;
    if (si) {
      if (!v.getAttribute("src")) v.src = v.dataset.src;
      v.play().then(() => c.classList.add("clip--moviendo")).catch(() => {});
    } else {
      v.pause();
      c.classList.remove("clip--moviendo");
    }
  };
  if (window.matchMedia("(hover: hover)").matches) {
    clips.forEach((c) => {
      c.addEventListener("mouseenter", () => mover(c, true));
      c.addEventListener("mouseleave", () => mover(c, false));
    });
  } else if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((es) => es.forEach((e) => mover(e.target, e.intersectionRatio > 0.7)), { threshold: [0, 0.7, 1] });
    clips.forEach((c) => io.observe(c));
  }
})();
