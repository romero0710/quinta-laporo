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
  const calFindes = document.getElementById("calFindes");
  const saveMsg = document.getElementById("saveMsg");
  const counter = document.getElementById("counter");

  let occupied = new Set();
  const now = new Date();
  let viewYear = now.getFullYear();
  let viewMonth = now.getMonth();

  const ymd = (y, m, d) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const todayStr = () => ymd(now.getFullYear(), now.getMonth(), now.getDate());

  async function doLogin(pass) {
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: pass }),
    });
    return res.status;
  }

  async function loadOccupied() {
    try {
      const res = await fetch("/api/occupied", { cache: "no-store" });
      const data = await res.json();
      occupied = new Set(data.occupied || []);
    } catch (e) { occupied = new Set(); }
  }

  async function save() {
    saveMsg.textContent = "Guardando…";
    saveMsg.className = "msg";
    try {
      const res = await fetch("/api/occupied", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ occupied: [...occupied] }),
      });
      if (res.status === 429) { saveMsg.textContent = "Demasiados intentos. Probá de nuevo en 15 minutos."; saveMsg.className = "msg msg--error"; return; }
      if (res.status === 401) { saveMsg.textContent = "Sesión vencida, volvé a entrar."; saveMsg.className = "msg msg--error"; return; }
      if (!res.ok) throw new Error();
      saveMsg.textContent = "✅ Guardado con éxito.";
      saveMsg.className = "msg msg--ok";
      setTimeout(() => { saveMsg.textContent = ""; }, 2500);
    } catch (e) {
      saveMsg.textContent = "❌ Error al guardar. Reintentá.";
      saveMsg.className = "msg msg--error";
    }
  }

  function updateCounter() {
    const n = occupied.size;
    counter.textContent = `${n} día${n === 1 ? "" : "s"} ocupado${n === 1 ? "" : "s"}`;
  }

  function render() {
    const first = new Date(viewYear, viewMonth, 1);
    const startDow = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const today = todayStr();

    let html = `<div class="cal"><div class="cal__nav">
      <button type="button" data-dir="-1" aria-label="Mes anterior">‹</button>
      <span class="cal__title">${MONTHS[viewMonth]} ${viewYear}</span>
      <button type="button" data-dir="1" aria-label="Mes siguiente">›</button>
    </div><div class="cal__grid">`;
    for (const d of DOW) html += `<div class="cal__dow">${d}</div>`;
    for (let i = 0; i < startDow; i++) html += `<div class="cal__day cal__day--empty"></div>`;
    for (let d = 1; d <= daysInMonth; d++) {
      const key = ymd(viewYear, viewMonth, d);
      const cls = ["cal__day"];
      if (occupied.has(key)) cls.push("cal__day--busy");
      if (key < today) cls.push("cal__day--past");
      if (key === today) cls.push("cal__day--today");
      const libre = !occupied.has(key);
      html += `<button type="button" class="${cls.join(" ")}" data-key="${key}" aria-pressed="${!libre}" aria-label="${d} de ${MONTHS[viewMonth].toLowerCase()}: ${libre ? "libre" : "ocupado"}">${d}</button>`;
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
      if (occupied.has(k)) occupied.delete(k); else occupied.add(k);
      render();
      updateCounter();
    }));
    updateCounter();
    window.QLPHoy.pintarFindes(calFindes, occupied, 6);
  }

  // Secciones del menú. En el celular, Resumen y Mi alojamiento van dentro de "Más".
  const SECCIONES = ["hoy", "disponibilidad", "conversaciones", "avisos", "resumen", "alojamiento", "mas"];
  const EN_MAS = ["resumen", "alojamiento"];
  const tabs = document.querySelectorAll("[data-tab]");
  function mostrarTab(nombre) {
    if (!SECCIONES.includes(nombre)) nombre = "hoy";
    const enCelular = matchMedia("(max-width: 760px)").matches;
    tabs.forEach((t) => {
      const activa = t.dataset.tab === nombre || (enCelular && t.dataset.tab === "mas" && EN_MAS.includes(nombre));
      if (activa) t.setAttribute("aria-current", "page"); else t.removeAttribute("aria-current");
    });
    for (const t of SECCIONES) {
      document.getElementById("tab-" + t).classList.toggle("hidden", t !== nombre);
    }
    if (location.hash !== "#" + nombre) history.replaceState(null, "", "#" + nombre);
    window.scrollTo(0, 0);
    window.QLPChats.refrescar(nombre);
    if (nombre === "hoy") window.QLPHoy.cargar();
    if (nombre === "resumen") window.QLPResumen.cargar();
    if (nombre === "alojamiento") window.QLPAlojamiento.cargar();
  }
  tabs.forEach((t) => t.addEventListener("click", () => mostrarTab(t.dataset.tab)));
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

  window.QLPHoy.iniciar({
    ir: mostrarTab,
    abrirChat: (id) => { mostrarTab("conversaciones"); window.QLPChats.abrir(id); },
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
    await loadOccupied();
    render();
    window.QLPChats.cargarAvisos(); // para el contador de reservas pendientes
    cargarSalud();
    // El link del mail de aviso trae #chat=<id>: abre esa conversación directo.
    const chat = new URLSearchParams(location.hash.slice(1)).get("chat");
    if (chat) {
      mostrarTab("conversaciones");
      window.QLPChats.abrir(chat);
    } else {
      mostrarTab(location.hash.slice(1) || "hoy");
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
