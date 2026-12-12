// Panel admin (diseño Fogón): ingreso, calendario y navegación entre secciones.
(function () {
  const MONTHS = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
  const DOW = ["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"];

  const loginSec = document.getElementById("login");
  const panelSec = document.getElementById("panel");
  const passInput = document.getElementById("password");
  const loginBtn = document.getElementById("loginBtn");
  const loginMsg = document.getElementById("loginMsg");
  const calEl = document.getElementById("calendar");
  const saveBtn = document.getElementById("saveBtn");
  const calEstadias = document.getElementById("calEstadias");
  const saveMsg = document.getElementById("saveMsg");
  const counter = document.getElementById("counter");

  // Calendario: los días que bloqueás a mano (uso propio, arreglos) y los de cada reserva.
  // Las reservas confirmadas bloquean solas; al guardar se mandan solo los días a mano.
  let manuales = new Set();
  let guardados = new Set();
  let porDia = new Map(); // día → { id, nombre, estado }
  const now = new Date();
  let viewYear = now.getFullYear();
  let viewMonth = now.getMonth();

  const ymd = (y, m, d) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const todayStr = () => ymd(now.getFullYear(), now.getMonth(), now.getDate());
  const corto = (nombre) => String(nombre || "").trim().split(/\s+/).pop();

  async function doLogin(pass) {
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: pass }),
    });
    return res.status;
  }

  async function cargarCalendario() {
    try {
      const res = await fetch("/api/admin/calendario", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error();
      manuales = new Set(data.manuales || []);
      guardados = new Set(manuales);
      porDia = new Map();
      // Primero las que esperan seña, así una confirmada en el mismo día la tapa.
      for (const r of [...data.reservas].sort((a, b) => (a.estado === "sena" ? -1 : 0) - (b.estado === "sena" ? -1 : 0))) {
        for (const d of r.dias) porDia.set(d, r);
      }
    } catch (e) { /* queda lo que había */ }
    render();
  }

  const hayCambios = () => manuales.size !== guardados.size || [...manuales].some((d) => !guardados.has(d));

  async function save() {
    saveMsg.textContent = "Guardando…";
    saveMsg.className = "msg";
    try {
      const res = await fetch("/api/occupied", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ occupied: [...manuales] }),
      });
      if (res.status === 429) { saveMsg.textContent = "Demasiados intentos. Probá de nuevo en 15 minutos."; saveMsg.className = "msg msg--error"; return; }
      if (res.status === 401) { saveMsg.textContent = "Sesión vencida, volvé a entrar."; saveMsg.className = "msg msg--error"; return; }
      if (!res.ok) throw new Error();
      guardados = new Set(manuales);
      saveMsg.textContent = "Guardado. La web y el asistente ya lo usan.";
      saveMsg.className = "msg msg--ok";
      setTimeout(() => { saveMsg.textContent = ""; }, 3000);
      render();
    } catch (e) {
      saveMsg.textContent = "No se pudo guardar. Reintentá.";
      saveMsg.className = "msg msg--error";
    }
  }

  function updateCounter() {
    counter.textContent = hayCambios() ? "Tenés cambios sin guardar" : "";
    saveBtn.disabled = !hayCambios();
  }

  function render() {
    const first = new Date(viewYear, viewMonth, 1);
    const startDow = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const today = todayStr();
    const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

    let html = `<div class="cal"><div class="cal__nav">
      <button type="button" data-dir="-1" aria-label="Mes anterior">‹</button>
      <span class="cal__title">${MONTHS[viewMonth]} ${viewYear}</span>
      <button type="button" data-dir="1" aria-label="Mes siguiente">›</button>
    </div><div class="cal__grid">`;
    for (const d of DOW) html += `<div class="cal__dow">${d}</div>`;
    for (let i = 0; i < startDow; i++) html += `<div class="cal__day cal__day--empty"></div>`;
    for (let d = 1; d <= daysInMonth; d++) {
      const key = ymd(viewYear, viewMonth, d);
      const r = porDia.get(key);
      const cls = ["cal__day"];
      let estado = "libre";
      if (r && r.estado === "sena") { cls.push("cal__day--sena"); estado = `${r.nombre}, esperando seña`; }
      else if (r) { cls.push("cal__day--busy"); estado = `reservado por ${r.nombre}`; }
      else if (manuales.has(key)) { cls.push("cal__day--manual"); estado = "bloqueado por vos"; }
      if (key < today) cls.push("cal__day--past");
      if (key === today) cls.push("cal__day--today");
      html += `<button type="button" class="${cls.join(" ")}" data-key="${key}" aria-label="${d} de ${MONTHS[viewMonth].toLowerCase()}: ${esc(estado)}" title="${esc(estado)}"><span>${d}</span>${r ? `<em>${esc(corto(r.nombre))}</em>` : ""}</button>`;
    }
    html += `</div></div>`;
    calEl.innerHTML = html;

    calEl.querySelectorAll("[data-dir]").forEach((b) => b.addEventListener("click", () => {
      viewMonth += parseInt(b.dataset.dir, 10);
      if (viewMonth < 0) { viewMonth = 11; viewYear--; }
      if (viewMonth > 11) { viewMonth = 0; viewYear++; }
      render();
    }));
    calEl.querySelectorAll("[data-key]").forEach((cell) => cell.addEventListener("click", () => {
      const k = cell.dataset.key;
      const r = porDia.get(k);
      if (r) { window.QLPReservas.abrir(r.id); return; }
      if (manuales.has(k)) manuales.delete(k); else manuales.add(k);
      render();
    }));
    updateCounter();
    pintarEstadias();
  }

  function pintarEstadias() {
    const R = window.QLPReservas;
    const hoy = todayStr();
    const proximas = R.lista().filter((r) => ["sena", "confirmada", "en_curso"].includes(r.estado) && r.salida && r.salida >= hoy)
      .sort((a, b) => a.entrada.localeCompare(b.entrada)).slice(0, 6);
    if (!proximas.length) {
      const p = document.createElement("p");
      p.className = "vacio";
      p.textContent = "No hay estadías próximas.";
      calEstadias.replaceChildren(p);
      return;
    }
    calEstadias.replaceChildren(...proximas.map((r) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "fila fila--boton fila--dia";
      const dia = document.createElement("div");
      dia.className = "dia";
      const [, m, d] = r.entrada.split("-").map(Number);
      const mes = document.createElement("small");
      mes.textContent = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"][m - 1];
      dia.append(String(d), mes);
      const txt = document.createElement("div");
      const nom = document.createElement("b");
      nom.textContent = r.nombre;
      const sub = document.createElement("span");
      sub.className = "fila__sub";
      sub.textContent = [R.rango(r), r.personas ? `${r.personas} personas` : "", R.etiqueta(r.estado)[0].toLowerCase()].filter(Boolean).join(" · ");
      txt.append(nom, sub);
      b.append(dia, txt, document.createElement("span"));
      b.addEventListener("click", () => R.abrir(r.id));
      return b;
    }));
  }

  // Secciones del menú. En el celular, Resumen y Mi alojamiento van dentro de "Más".
  const SECCIONES = ["hoy", "reservas", "disponibilidad", "conversaciones", "avisos", "resumen", "alojamiento", "mas"];
  const EN_MAS = ["disponibilidad", "resumen", "alojamiento"];
  const tabs = document.querySelectorAll("[data-tab]");
  let tabActual = "hoy";
  // historial: true suma la sección al historial del navegador (el botón "atrás" vuelve a la anterior);
  // false no lo toca (lo usa "atrás" mismo, y abrir una charla, que agrega su propia entrada).
  function mostrarTab(nombre, { historial = true } = {}) {
    if (!SECCIONES.includes(nombre)) nombre = "hoy";
    tabActual = nombre;
    const enCelular = matchMedia("(max-width: 760px)").matches;
    tabs.forEach((t) => {
      const activa = t.dataset.tab === nombre || (enCelular && t.dataset.tab === "mas" && EN_MAS.includes(nombre));
      if (activa) t.setAttribute("aria-current", "page"); else t.removeAttribute("aria-current");
    });
    for (const t of SECCIONES) {
      document.getElementById("tab-" + t).classList.toggle("hidden", t !== nombre);
    }
    if (historial === "reemplazar") history.replaceState(null, "", "#" + nombre);
    else if (historial && location.hash !== "#" + nombre) history.pushState({ panel: 1 }, "", "#" + nombre);
    window.scrollTo(0, 0);
    window.QLPChats.refrescar(nombre);
    if (nombre === "hoy") window.QLPHoy.cargar();
    // Las reservas que crea el asistente mientras el panel está abierto: se traen de nuevo al cambiar de sección.
    if (["hoy", "reservas", "avisos", "conversaciones"].includes(nombre)) window.QLPReservas.cargar();
    if (nombre === "disponibilidad") cargarCalendario();
    if (nombre === "resumen") window.QLPResumen.cargar();
    if (nombre === "alojamiento") window.QLPAlojamiento.cargar();
  }
  tabs.forEach((t) => t.addEventListener("click", () => mostrarTab(t.dataset.tab)));

  // Botón "atrás" del navegador o del celular: vuelve a la pantalla anterior del panel en vez de salir.
  window.addEventListener("popstate", () => {
    if (panelSec.classList.contains("hidden")) return;
    const hash = location.hash.slice(1);
    const chat = new URLSearchParams(hash).get("chat");
    if (chat) {
      if (tabActual !== "conversaciones") mostrarTab("conversaciones", { historial: false });
      if (window.QLPChats.abierta() !== chat) window.QLPChats.abrir(chat, { historial: false });
      return;
    }
    if (window.QLPChats.abierta()) window.QLPChats.cerrar();
    const tab = hash.split("&")[0] || "hoy";
    if (tab !== tabActual) mostrarTab(tab, { historial: false });
  });
  // Cada minuto, con el panel a la vista, se actualizan las reservas y Hoy (avisos nuevos, fichas que creó el asistente).
  setInterval(() => {
    if (document.hidden || panelSec.classList.contains("hidden")) return;
    window.QLPReservas.cargar();
    if (tabActual === "hoy") window.QLPHoy.cargar();
  }, 60000);
  document.querySelectorAll("[data-ir]").forEach((b) => b.addEventListener("click", () => mostrarTab(b.dataset.ir)));

  function salir() {
    window.QLPChats.detener();
    window.QLPAlojamiento.olvidarCambios();
    panelSec.classList.add("hidden");
    loginSec.classList.remove("hidden");
    passInput.value = "";
  }

  window.QLPAlojamiento.iniciar({
    onUnauthorized: () => {
      salir();
      loginMsg.textContent = "Sesión vencida, volvé a entrar.";
      loginMsg.className = "msg msg--error";
    },
  });

  const sesionVencida = () => {
    salir();
    loginMsg.textContent = "Sesión vencida, volvé a entrar.";
    loginMsg.className = "msg msg--error";
  };

  // Cuando cambia una reserva, se actualiza lo que depende de ella en la pantalla que se está mirando.
  window.QLPReservas.iniciar({
    onUnauthorized: sesionVencida,
    abrirChat: (id) => { mostrarTab("conversaciones", { historial: false }); window.QLPChats.abrir(id); },
    alCambiar: () => {
      if (tabActual === "disponibilidad") cargarCalendario();
      if (tabActual === "hoy") window.QLPHoy.pintar();
      window.QLPChats.repintarAvisos();
    },
  });

  window.QLPHoy.iniciar({
    ir: mostrarTab,
    abrirChat: (id) => { mostrarTab("conversaciones", { historial: false }); window.QLPChats.abrir(id); },
  });

  window.QLPChats.iniciar({
    mostrarTab,
    onUnauthorized: () => {
      salir();
      loginMsg.textContent = "Sesión vencida, volvé a entrar.";
      loginMsg.className = "msg msg--error";
    },
  });

  async function enterPanel() {
    loginSec.classList.add("hidden");
    panelSec.classList.remove("hidden");
    await window.QLPReservas.cargar(); // para Hoy, el calendario, los avisos y el contador del menú
    window.QLPChats.cargarAvisos(); // para el contador de avisos
    cargarSalud();
    // El link del mail de aviso trae #chat=<id>: abre esa conversación directo.
    const chat = new URLSearchParams(location.hash.slice(1)).get("chat");
    if (chat) {
      mostrarTab("conversaciones", { historial: false });
      window.QLPChats.abrir(chat, { historial: false });
    } else {
      mostrarTab(location.hash.slice(1).split("&")[0] || "hoy", { historial: "reemplazar" });
    }
  }

  loginBtn.addEventListener("click", async () => {
    const pass = passInput.value.trim();
    if (!pass) return;
    loginMsg.textContent = "Verificando…";
    loginMsg.className = "msg";
    const status = await doLogin(pass);
    if (status === 200) {
      passInput.value = "";
      loginMsg.textContent = "";
      enterPanel();
    } else if (status === 429) {
      loginMsg.textContent = "Demasiados intentos. Probá de nuevo en 15 minutos.";
      loginMsg.className = "msg msg--error";
    } else {
      loginMsg.textContent = "Contraseña incorrecta.";
      loginMsg.className = "msg msg--error";
    }
  });
  passInput.addEventListener("keydown", (e) => { if (e.key === "Enter") loginBtn.click(); });

  // Estado del asistente en el menú: el mismo chequeo que usa el monitor externo.
  async function cargarSalud() {
    const el = document.getElementById("saludBot");
    try {
      const res = await fetch("/api/salud", { cache: "no-store" });
      el.dataset.salud = res.ok ? "ok" : "mal";
      el.textContent = res.ok ? "Asistente activo" : "Asistente con problemas";
    } catch (e) {
      el.dataset.salud = "";
      el.textContent = "Asistente";
    }
  }

  saveBtn.addEventListener("click", save);
  document.querySelectorAll("[data-salir]").forEach((b) => b.addEventListener("click", async () => {
    await fetch("/api/logout", { method: "POST" }).catch(() => {});
    salir();
  }));

  // Si ya hay una sesión abierta (cookie del servidor), entra directo. La contraseña nunca se guarda en el navegador.
  sessionStorage.removeItem("quinta_admin_pass"); // la guardaba la versión anterior del panel
  fetch("/api/sesion", { cache: "no-store" }).then((res) => { if (res.ok) enterPanel(); }).catch(() => {});
})();
