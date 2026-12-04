// Panel admin — "Mi alojamiento": lo que sabe el bot (precios, capacidad, horarios, reglas,
// preguntas frecuentes y feriados). Al guardar, el bot lo usa desde el próximo mensaje.
// Todo se muestra con textContent / value, nunca como HTML.
(function () {
  const $ = (id) => document.getElementById(id);
  const formEl = $("alojForm");
  const msgEl = $("alojMsg");
  const saveBtn = $("alojSave");
  const faqListEl = $("alojFaqList");
  const ferListEl = $("alojFeriados");
  const ferInfoEl = $("alojFerInfo");
  const ejemploEl = $("alojEjemplo");

  const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
  const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const CASA = ["incluye", "mascotas", "fumar", "reglas", "traer", "reserva"];

  let datos = null; // lo que se está editando
  let feriadosServidor = []; // feriados automáticos que mandó el servidor
  let cambios = false;
  let onUnauthorized = () => {};

  function el(tag, cls, texto) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (texto !== undefined && texto !== null) e.textContent = texto;
    return e;
  }
  const plata = (n) => "$" + Number(n).toLocaleString("es-AR");
  const numero = (v) => {
    const limpio = String(v ?? "").replace(/[^\d]/g, "");
    return limpio === "" ? null : Number(limpio);
  };
  function fechaLarga(f) {
    const d = new Date(f + "T12:00:00Z");
    return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} ${MESES[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  }

  async function api(url, body) {
    const res = await fetch(url, {
      method: body ? "POST" : "GET",
      cache: "no-store",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401) {
      onUnauthorized();
      throw new Error("Sesión vencida, volvé a entrar.");
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(data.error || "Algo falló. Reintentá.");
    return data;
  }

  function mensaje(texto, tipo) {
    msgEl.textContent = texto;
    msgEl.className = "msg" + (tipo ? " msg--" + tipo : "");
  }

  function marcarCambios() {
    cambios = true;
    saveBtn.disabled = false;
    mensaje("Tenés cambios sin guardar.");
  }

  // --- Campos simples (inputs con data-campo="precios.semana", etc.) ---
  function leerCampo(ruta) {
    return ruta.split(".").reduce((o, k) => (o == null ? o : o[k]), datos);
  }
  function ponerCampo(ruta, valor) {
    const partes = ruta.split(".");
    const ultimo = partes.pop();
    partes.reduce((o, k) => o[k], datos)[ultimo] = valor;
  }

  function pintarCampos() {
    formEl.querySelectorAll("[data-campo]").forEach((input) => {
      const v = leerCampo(input.dataset.campo);
      if (input.dataset.tipo === "plata") input.value = v == null ? "" : Number(v).toLocaleString("es-AR");
      else input.value = v == null ? "" : String(v);
    });
    actualizarEjemplo();
  }

  formEl.addEventListener("input", (e) => {
    const input = e.target.closest("[data-campo]");
    if (!input || !datos) return;
    const tipo = input.dataset.tipo;
    let valor = input.value;
    if (tipo === "plata" || tipo === "entero") valor = numero(valor);
    ponerCampo(input.dataset.campo, valor);
    marcarCambios();
    actualizarEjemplo();
  });
  // Al salir de un campo de plata, se muestra con puntos de miles.
  formEl.addEventListener("focusout", (e) => {
    const input = e.target.closest("[data-tipo='plata']");
    if (!input) return;
    const v = numero(input.value);
    input.value = v == null ? "" : v.toLocaleString("es-AR");
  });

  function actualizarEjemplo() {
    if (!datos) return;
    const p = datos.precios;
    const finde = p.finde;
    const feriado = p.feriado ?? finde;
    if (finde == null || feriado == null) {
      ejemploEl.textContent = p.feriado != null ? `Cada feriado o día puente se cobra ${plata(p.feriado)}.` : "Sin precio de feriado: se cobra igual que un día común de ese mes.";
      return;
    }
    ejemploEl.textContent = `Ejemplo de finde largo: sábado ${plata(finde)} + domingo ${plata(finde)} + lunes feriado ${plata(feriado)} = ${plata(finde * 2 + feriado)}` +
      (p.feriado == null ? " (sin precio de feriado, va como sábado y domingo)." : ".");
  }

  // --- Preguntas frecuentes ---
  function pintarFaq() {
    const items = datos.faq.map((f, i) => {
      const card = el("div", "faq");
      const preg = el("input", "faq__preg");
      preg.type = "text";
      preg.maxLength = 300;
      preg.placeholder = "Pregunta (ej.: ¿Se puede llevar inflable a la pileta?)";
      preg.value = f.pregunta;
      preg.addEventListener("input", () => { f.pregunta = preg.value; marcarCambios(); });
      const resp = el("textarea", "faq__resp");
      resp.maxLength = 1000;
      resp.rows = 2;
      resp.placeholder = "Respuesta que tiene que dar el bot";
      resp.value = f.respuesta;
      resp.addEventListener("input", () => { f.respuesta = resp.value; marcarCambios(); });
      const borrar = el("button", "btn btn--ghost btn--sm", "🗑 Borrar");
      borrar.type = "button";
      borrar.addEventListener("click", () => {
        datos.faq.splice(i, 1);
        pintarFaq();
        marcarCambios();
      });
      card.append(preg, resp, borrar);
      return card;
    });
    faqListEl.replaceChildren(...(items.length ? items : [el("p", "hint", "Todavía no cargaste preguntas.")]));
  }

  $("alojFaqAdd").addEventListener("click", () => {
    datos.faq.push({ pregunta: "", respuesta: "" });
    pintarFaq();
    faqListEl.querySelector(".faq:last-child .faq__preg")?.focus();
    marcarCambios();
  });

  // --- Feriados ---
  function pintarFeriados() {
    const ag = datos.feriados.agregados;
    const quitados = new Set(datos.feriados.quitados);
    const hoy = new Date().toISOString().slice(0, 10);
    const autos = new Map(feriadosServidor.filter((f) => f.automatico).map((f) => [f.fecha, f.nombre_automatico]));
    const fechas = [...new Set([...autos.keys(), ...Object.keys(ag)])].filter((f) => f >= hoy).sort();
    const filas = fechas.map((fecha) => {
      const manual = fecha in ag;
      const quitado = !manual && quitados.has(fecha);
      const fila = el("div", "feriado" + (quitado ? " feriado--quitado" : ""));
      const info = el("div", "feriado__info");
      info.append(el("strong", null, fechaLarga(fecha)), el("span", null, manual ? ag[fecha] : autos.get(fecha)));
      const tag = el("span", "tag" + (manual ? " tag--pausa" : ""), manual ? "a mano" : quitado ? "sacado" : "automático");
      const btn = el("button", "btn btn--ghost btn--sm", manual ? "🗑 Borrar" : quitado ? "↩ Volver a poner" : "✕ Sacar");
      btn.type = "button";
      btn.addEventListener("click", () => {
        if (manual) delete ag[fecha];
        else if (quitado) datos.feriados.quitados = datos.feriados.quitados.filter((f) => f !== fecha);
        else datos.feriados.quitados.push(fecha);
        pintarFeriados();
        marcarCambios();
      });
      fila.append(info, tag, btn);
      return fila;
    });
    ferListEl.replaceChildren(...(filas.length ? filas : [el("p", "hint", "No hay feriados cargados de acá en adelante.")]));
  }

  $("alojFerAdd").addEventListener("click", () => {
    const fecha = $("alojFerFecha").value;
    const nombre = $("alojFerNombre").value.trim() || "Feriado";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      mensaje("Elegí la fecha del feriado.", "error");
      return;
    }
    datos.feriados.quitados = datos.feriados.quitados.filter((f) => f !== fecha);
    const esAuto = feriadosServidor.some((f) => f.fecha === fecha && f.automatico);
    if (!esAuto) datos.feriados.agregados[fecha] = nombre.slice(0, 80);
    $("alojFerFecha").value = "";
    $("alojFerNombre").value = "";
    pintarFeriados();
    marcarCambios();
  });

  $("alojFerRefresh").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const data = await api("/api/admin/feriados/actualizar", {});
      feriadosServidor = data.feriados;
      pintarInfoFeriados(data.feriados_actualizados);
      pintarFeriados();
      mensaje("✅ Lista de feriados actualizada.", "ok");
    } catch (err) {
      mensaje("❌ " + err.message, "error");
    } finally {
      btn.disabled = false;
    }
  });

  function pintarInfoFeriados(actualizado) {
    ferInfoEl.textContent = actualizado
      ? "Lista oficial revisada el " + new Date(actualizado).toLocaleString("es-AR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) + ". Se revisa sola todos los días."
      : "Se revisa sola todos los días.";
  }

  // --- Cargar y guardar ---
  function pintarTodo(data) {
    datos = JSON.parse(JSON.stringify(data.datos));
    datos.feriados = { agregados: { ...(datos.feriados?.agregados || {}) }, quitados: [...(datos.feriados?.quitados || [])] };
    for (const k of CASA) datos.casa[k] = datos.casa[k] || "";
    feriadosServidor = data.feriados;
    document.querySelectorAll("[data-solo-semana-finde]").forEach((n) => { n.hidden = data.usa_precio_por_mes; });
    document.querySelectorAll("[data-precio-mes]").forEach((n) => { n.hidden = !data.usa_precio_por_mes; });
    document.querySelectorAll("[data-solo-dia]").forEach((n) => { n.hidden = data.solo_pernocte; });
    pintarCampos();
    pintarFaq();
    pintarFeriados();
    pintarInfoFeriados(data.feriados_actualizados);
    cambios = false;
    saveBtn.disabled = true;
  }

  async function cargar() {
    if (cambios) return; // no pisar lo que se está editando
    mensaje("Cargando…");
    try {
      pintarTodo(await api("/api/admin/alojamiento"));
      mensaje("");
    } catch (e) {
      mensaje("❌ " + e.message, "error");
    }
  }

  saveBtn.addEventListener("click", async () => {
    saveBtn.disabled = true;
    mensaje("Guardando…");
    try {
      const enviar = { ...datos, faq: datos.faq.filter((f) => f.pregunta.trim() || f.respuesta.trim()) };
      const vacia = enviar.faq.find((f) => !f.pregunta.trim() || !f.respuesta.trim());
      if (vacia) throw new Error("Hay una pregunta frecuente sin pregunta o sin respuesta.");
      const data = await api("/api/admin/alojamiento", { datos: enviar });
      cambios = false;
      pintarTodo(data);
      mensaje("✅ Guardado. El bot ya responde con estos datos.", "ok");
    } catch (e) {
      saveBtn.disabled = false;
      mensaje("❌ " + e.message, "error");
    }
  });

  window.addEventListener("beforeunload", (e) => {
    if (cambios) e.preventDefault();
  });

  // --- Guardar la respuesta de un aviso como pregunta frecuente (ventana aparte) ---
  const faqDlg = $("faqDialog");
  function abrirFaq(pregunta) {
    // El resumen del bot suele decir "Pregunta si se puede…": se pasa a "¿Se puede…?" para que quede como pregunta.
    let p = String(pregunta || "").trim().replace(/^(pregunta|consulta)\s+(si\s+)?/i, "");
    if (p !== String(pregunta || "").trim() && p) p = "¿" + p.charAt(0).toUpperCase() + p.slice(1).replace(/[.?]+$/, "") + "?";
    $("faqDlgPreg").value = p.slice(0, 300);
    $("faqDlgResp").value = "";
    $("faqDlgMsg").textContent = "";
    faqDlg.hidden = false;
    $("faqDlgResp").focus();
  }
  $("faqDlgCancel").addEventListener("click", () => { faqDlg.hidden = true; });
  $("faqDlgSave").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const msg = $("faqDlgMsg");
    btn.disabled = true;
    try {
      await api("/api/admin/alojamiento/faq", { pregunta: $("faqDlgPreg").value, respuesta: $("faqDlgResp").value });
      faqDlg.hidden = true;
      if (!cambios) cargar(); // si la pestaña Mi alojamiento estaba abierta sin cambios, se refresca
    } catch (err) {
      msg.textContent = "❌ " + err.message;
      msg.className = "msg msg--error";
    } finally {
      btn.disabled = false;
    }
  });

  window.QLPAlojamiento = {
    iniciar(opciones) {
      onUnauthorized = opciones.onUnauthorized;
    },
    cargar,
    abrirFaq,
    hayCambios: () => cambios,
    olvidarCambios() { cambios = false; },
  };
})();
