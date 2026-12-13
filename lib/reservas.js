// Reservas: cada una avanza por etapas, desde el pedido hasta la devolución del depósito.
// Se guardan en data/reservas.json. Las confirmadas bloquean sus días en el calendario, la web y el bot.
//
// Etapas:
//   pide        pidió reservar (la crea el bot con su aviso, o el dueño a mano)
//   sena        el dueño le pidió la seña y espera la transferencia
//   confirmada  seña pagada: las fechas quedan bloqueadas
//   en_curso    llegó: se cobró el saldo y se recibió el depósito
//   terminada   se fue: falta devolver el depósito
//   cerrada     depósito devuelto
//   cancelada   no se hizo: las fechas quedan libres
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const CLIENTE = require("./cliente");

const ARCHIVO = path.join(__dirname, "..", "data", "reservas.json");
const COMPROBANTES_DIR = path.join(__dirname, "..", "data", "comprobantes");
const ETAPAS = ["pide", "sena", "confirmada", "en_curso", "terminada", "cerrada"];
const BLOQUEAN = ["confirmada", "en_curso", "terminada", "cerrada"];
const ACTIVAS = ["pide", "sena", "confirmada", "en_curso", "terminada"];
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;
const DEFAULTS = { senaPorcentaje: 50, deposito: 0, diasParaSena: 2 };
const opciones = () => ({ ...DEFAULTS, ...(CLIENTE.reservas || {}) });

function hoy() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
}
function sumarDias(fecha, n) {
  const d = new Date(fecha + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function diasDe(r) {
  const dias = [];
  if (!FECHA_RE.test(r.entrada || "") || !FECHA_RE.test(r.salida || "")) return dias;
  for (let f = r.entrada; f <= r.salida && dias.length < 120; f = sumarDias(f, 1)) dias.push(f);
  return dias;
}

function leer() {
  try {
    const data = JSON.parse(fs.readFileSync(ARCHIVO, "utf8"));
    return Array.isArray(data.reservas) ? data.reservas : [];
  } catch (e) {
    return []; // primera vez
  }
}
function guardar(lista) {
  fs.mkdirSync(path.dirname(ARCHIVO), { recursive: true });
  const tmp = ARCHIVO + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify({ reservas: lista }, null, 2));
  fs.renameSync(tmp, ARCHIVO);
}

const saldo = (r) => Math.max(0, (r.total || 0) - (r.sena || 0));

// Días bloqueados por reservas (para el calendario público, la web y el bot).
function diasOcupados() {
  const set = new Set();
  for (const r of leer()) if (BLOQUEAN.includes(r.estado)) diasDe(r).forEach((d) => set.add(d));
  return set;
}

// Otra reserva que ya bloquea alguno de esos días.
function superpuesta(r, lista) {
  const dias = new Set(diasDe(r));
  return lista.find((o) => o.id !== r.id && BLOQUEAN.includes(o.estado) && o.estado !== "cerrada" && diasDe(o).some((d) => dias.has(d))) || null;
}

const texto = (v, max) => String(v ?? "").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").trim().slice(0, max);
const plata = (v) => {
  const n = Math.round(Number(String(v ?? "").replace(/[^\d]/g, "")));
  return Number.isFinite(n) && n >= 0 && n <= 1e9 ? n : 0;
};

// Lo que el dueño puede editar desde la ficha. Devuelve un error en texto o null.
function aplicarCambios(r, datos) {
  if ("nombre" in datos) r.nombre = texto(datos.nombre, 80) || r.nombre || "Sin nombre";
  if ("telefono" in datos) r.telefono = texto(datos.telefono, 40);
  if ("canal" in datos) r.canal = texto(datos.canal, 30);
  if ("notas" in datos) r.notas = texto(datos.notas, 2000);
  if ("personas" in datos) r.personas = Math.min(500, Math.max(0, Math.round(Number(datos.personas) || 0)));
  for (const campo of ["entrada", "salida"]) {
    if (campo in datos) {
      const f = String(datos[campo] || "");
      if (f && !FECHA_RE.test(f)) return "Fecha inválida";
      r[campo] = f;
    }
  }
  if (r.entrada && !r.salida) r.salida = r.entrada;
  if (r.entrada && r.salida && r.salida < r.entrada) return "La salida no puede ser antes de la entrada";
  if (r.entrada && r.salida && diasDe(r).length >= 120) return "La estadía es demasiado larga";
  for (const campo of ["total", "sena", "deposito"]) if (campo in datos) r[campo] = plata(datos[campo]);
  if ("senaVence" in datos) {
    const f = String(datos.senaVence || "");
    if (f && !FECHA_RE.test(f)) return "Fecha inválida";
    r.senaVence = f;
  }
  if ("senaPagada" in datos) {
    const v = Boolean(datos.senaPagada);
    if (v && !r.senaPagada) r.senaFecha = hoy();
    if (!v) r.senaFecha = "";
    r.senaPagada = v;
  }
  if ("saldoCobrado" in datos) {
    const v = Boolean(datos.saldoCobrado);
    if (v && !r.saldoCobrado) r.saldoFecha = hoy();
    if (!v) r.saldoFecha = "";
    r.saldoCobrado = v;
  }
  if ("depositoEstado" in datos && ["no", "recibido", "devuelto"].includes(datos.depositoEstado)) {
    if (datos.depositoEstado !== r.depositoEstado) r.depositoFecha = datos.depositoEstado === "no" ? "" : hoy();
    r.depositoEstado = datos.depositoEstado;
  }
  return null;
}

function nueva(datos) {
  const op = opciones();
  const r = {
    id: crypto.randomBytes(6).toString("hex"),
    estado: "pide",
    creada: new Date().toISOString(),
    nombre: "Sin nombre", telefono: "", canal: "", convId: null, avisoId: null,
    entrada: "", salida: "", personas: 0, notas: "",
    total: 0, sena: 0, senaPagada: false, senaFecha: "", senaVence: "",
    saldoCobrado: false, saldoFecha: "",
    deposito: op.deposito, depositoEstado: "no", depositoFecha: "",
    comprobantes: [],
  };
  const error = aplicarCambios(r, datos);
  if (error) return { error };
  if (!("sena" in datos) && r.total) r.sena = Math.round((r.total * op.senaPorcentaje) / 100);
  if (!r.senaVence) r.senaVence = sumarDias(hoy(), op.diasParaSena);
  return { reserva: r };
}

// Fechas y personas para una ficha que sale de un aviso: lo último que cotizó el asistente en la charla
// y, si no cotizó, lo que diga el resumen del aviso ("del 6 al 10 de enero, 8 personas").
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
// El contacto de un aviso es un teléfono en WhatsApp; en Instagram y Messenger es una indicación, no un número.
function telefonoDe(contacto) {
  const t = String(contacto || "").trim();
  return /^\+?[\d\s()-]{6,25}$/.test(t) ? t : "";
}

function datosDeAviso(aviso, cotizacion) {
  const datos = {};
  if (cotizacion && FECHA_RE.test(cotizacion.desde || "")) {
    datos.entrada = cotizacion.desde;
    datos.salida = FECHA_RE.test(cotizacion.hasta || "") ? cotizacion.hasta : cotizacion.desde;
    if (cotizacion.personas) datos.personas = cotizacion.personas;
    return datos;
  }
  const texto = String(aviso?.resumen || "").toLowerCase();
  const m = texto.match(/(?:del|el)\s+(?:[a-zá-ú]+\s+)?(\d{1,2})(?:\s+de\s+([a-zá-ú]+))?\s+(?:al|hasta el)\s+(?:[a-zá-ú]+\s+)?(\d{1,2})\s+de\s+([a-zá-ú]+)(?:\s+(?:de\s+|del\s+)?(\d{4}))?/);
  if (m) {
    const mesFin = MESES.indexOf(m[4].replace("setiembre", "septiembre"));
    const mesIni = m[2] ? MESES.indexOf(m[2].replace("setiembre", "septiembre")) : mesFin;
    if (mesFin >= 0 && mesIni >= 0) {
      const h = hoy();
      let anio = m[5] ? Number(m[5]) : Number(h.slice(0, 4));
      const f = (a, mes, d) => `${a}-${String(mes + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      if (!m[5] && f(anio, mesIni, Number(m[1])) < h) anio++; // sin año: la próxima vez que caiga esa fecha
      const entrada = f(anio, mesIni, Number(m[1]));
      const salida = f(mesFin < mesIni ? anio + 1 : anio, mesFin, Number(m[3]));
      if (!isNaN(Date.parse(entrada)) && !isNaN(Date.parse(salida)) && salida >= entrada) Object.assign(datos, { entrada, salida });
    }
  }
  const p = texto.match(/(\d{1,3})\s+(?:personas|adultos|invitados)/);
  if (p) datos.personas = Number(p[1]);
  return datos;
}

function crear(datos, vinculo = {}) {
  const { reserva, error } = nueva(datos);
  if (error) return { ok: false, error };
  if (vinculo.convId) reserva.convId = String(vinculo.convId).slice(0, 80);
  if (vinculo.avisoId) reserva.avisoId = String(vinculo.avisoId).slice(0, 20);
  const lista = leer();
  lista.push(reserva);
  guardar(lista);
  return { ok: true, reserva };
}

// La crea el bot cuando avisa que alguien quiere reservar, con lo último que cotizó en la charla.
function desdeAviso(aviso, cotizacion) {
  if (!aviso || aviso.motivo !== "reservar") return null;
  const lista = leer();
  // Si esa charla ya tiene una reserva activa sin confirmar, no se duplica: se actualiza con lo nuevo.
  const previa = lista.find((r) => r.convId && r.convId === aviso.waId && ["pide", "sena"].includes(r.estado));
  const datos = { nombre: aviso.nombre || "Sin nombre", canal: aviso.canal || "", notas: aviso.resumen || "" };
  const tel = telefonoDe(aviso.contacto);
  if (tel) datos.telefono = tel;
  Object.assign(datos, datosDeAviso(aviso, cotizacion));
  if (aviso.monto) datos.total = aviso.monto;
  if (previa) {
    aplicarCambios(previa, datos);
    if (datos.total && !previa.senaPagada) previa.sena = Math.round((previa.total * opciones().senaPorcentaje) / 100);
    previa.avisoId = aviso.id;
    guardar(lista);
    return previa;
  }
  const r = crear(datos, { convId: aviso.waId, avisoId: aviso.id });
  return r.ok ? r.reserva : null;
}

function actualizar(id, datos) {
  const lista = leer();
  const r = lista.find((x) => x.id === id);
  if (!r) return { ok: false, error: "No existe esa reserva" };
  const antes = JSON.stringify(r);
  const error = aplicarCambios(r, datos);
  if (error) return { ok: false, error };
  // Las casillas de la ficha mueven la etapa al guardar: tildar "seña pagada" confirma la reserva
  // (y destildarla la vuelve a "esperando seña"); marcar el depósito como devuelto la cierra.
  const estadoAntes = r.estado;
  if ((r.estado === "pide" || r.estado === "sena") && r.senaPagada) {
    if (!r.entrada) { Object.assign(r, JSON.parse(antes)); return { ok: false, error: "Completá las fechas antes de confirmar" }; }
    r.estado = "confirmada";
  } else if (r.estado === "confirmada" && !r.senaPagada) {
    r.estado = "sena";
    if (!r.senaVence) r.senaVence = sumarDias(hoy(), opciones().diasParaSena);
  } else if (r.estado === "terminada" && r.deposito && r.depositoEstado === "devuelto") {
    r.estado = "cerrada";
  }
  if (r.senaPagada && !r.senaFecha) r.senaFecha = hoy();
  if (BLOQUEAN.includes(r.estado)) {
    const otra = superpuesta(r, lista);
    if (otra) {
      Object.assign(r, JSON.parse(antes));
      return { ok: false, error: `${r.estado !== estadoAntes ? "No se puede confirmar: e" : "E"}sas fechas se superponen con la reserva de ${otra.nombre}` };
    }
  }
  if (r.estado !== estadoAntes) r[`ts_${r.estado}`] = new Date().toISOString();
  guardar(lista);
  return { ok: true, reserva: r, cambio: r.estado !== estadoAntes ? r.estado : undefined };
}

// Pasa a la etapa siguiente, con lo que corresponde a cada paso.
function avanzar(id) {
  const lista = leer();
  const r = lista.find((x) => x.id === id);
  if (!r) return { ok: false, error: "No existe esa reserva" };
  const i = ETAPAS.indexOf(r.estado);
  if (i < 0 || i >= ETAPAS.length - 1) return { ok: false, error: "Esta reserva no tiene un paso siguiente" };
  const siguiente = ETAPAS[i + 1];
  if (siguiente === "sena") {
    if (!r.entrada) return { ok: false, error: "Completá las fechas antes de pedir la seña" };
    if (!r.senaVence) r.senaVence = sumarDias(hoy(), opciones().diasParaSena);
  }
  if (siguiente === "confirmada") {
    if (!r.entrada) return { ok: false, error: "Completá las fechas antes de confirmar" };
    const otra = superpuesta(r, lista);
    if (otra) return { ok: false, error: `No se puede confirmar: las fechas se superponen con la reserva de ${otra.nombre}` };
    if (!r.senaPagada) { r.senaPagada = true; r.senaFecha = hoy(); }
  }
  if (siguiente === "en_curso") {
    if (r.entrada && r.entrada > hoy()) return { ok: false, error: `La llegada se registra desde el día de entrada (${r.entrada.split("-").reverse().slice(0, 2).join("/")})` };
    if (!r.saldoCobrado) { r.saldoCobrado = true; r.saldoFecha = hoy(); }
    if (r.deposito && r.depositoEstado === "no") { r.depositoEstado = "recibido"; r.depositoFecha = hoy(); }
  }
  if (siguiente === "cerrada" && r.deposito && r.depositoEstado !== "devuelto") {
    r.depositoEstado = "devuelto";
    r.depositoFecha = hoy();
  }
  r.estado = siguiente;
  r[`ts_${siguiente}`] = new Date().toISOString();
  guardar(lista);
  return { ok: true, reserva: r };
}

function cancelar(id, volver) {
  const lista = leer();
  const r = lista.find((x) => x.id === id);
  if (!r) return { ok: false, error: "No existe esa reserva" };
  if (volver) {
    // Deshacer una cancelación: vuelve a pedir reservar o a confirmada si ya había pagado la seña.
    const estado = r.senaPagada ? "confirmada" : "pide";
    const prueba = { ...r, estado };
    const otra = estado === "confirmada" ? superpuesta(prueba, lista) : null;
    if (otra) return { ok: false, error: `No se puede reactivar: las fechas ya son de ${otra.nombre}` };
    r.estado = estado;
  } else {
    r.estado = "cancelada";
    r.ts_cancelada = new Date().toISOString();
  }
  guardar(lista);
  return { ok: true, reserva: r };
}

// Borra la reserva para siempre, con sus comprobantes (para pruebas o cargas por error).
function eliminar(id) {
  const lista = leer();
  const r = lista.find((x) => x.id === id);
  if (!r) return { ok: false, error: "No existe esa reserva" };
  guardar(lista.filter((x) => x !== r));
  for (const c of r.comprobantes || []) {
    try { fs.unlinkSync(path.join(COMPROBANTES_DIR, c.archivo)); } catch (e) { /* ya no estaba */ }
  }
  return { ok: true, reserva: r };
}

// Comprobantes de transferencia: fotos o PDF, guardados aparte en data/comprobantes/.
const TIPOS = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };
const MAX_COMPROBANTES = 6;

function agregarComprobante(id, tipo, buf) {
  const ext = TIPOS[tipo];
  if (!ext) return { ok: false, error: "Subí una foto (JPG, PNG o WEBP) o un PDF" };
  if (!buf || !buf.length) return { ok: false, error: "El archivo está vacío" };
  const lista = leer();
  const r = lista.find((x) => x.id === id);
  if (!r) return { ok: false, error: "No existe esa reserva" };
  if ((r.comprobantes || []).length >= MAX_COMPROBANTES) return { ok: false, error: `Ya tiene ${MAX_COMPROBANTES} comprobantes; borrá uno primero` };
  const archivo = `${r.id}-${crypto.randomBytes(4).toString("hex")}.${ext}`;
  fs.mkdirSync(COMPROBANTES_DIR, { recursive: true });
  fs.writeFileSync(path.join(COMPROBANTES_DIR, archivo), buf);
  r.comprobantes = [...(r.comprobantes || []), { archivo, tipo, subido: new Date().toISOString() }];
  guardar(lista);
  return { ok: true, reserva: r };
}

function rutaComprobante(id, archivo) {
  const r = leer().find((x) => x.id === id);
  const c = r && (r.comprobantes || []).find((x) => x.archivo === archivo);
  if (!c || !/^[a-f0-9]{12}-[a-f0-9]{8}\.(jpg|png|webp|pdf)$/.test(c.archivo)) return null;
  return { ruta: path.join(COMPROBANTES_DIR, c.archivo), tipo: c.tipo };
}

function borrarComprobante(id, archivo) {
  const lista = leer();
  const r = lista.find((x) => x.id === id);
  if (!r) return { ok: false, error: "No existe esa reserva" };
  const c = (r.comprobantes || []).find((x) => x.archivo === archivo);
  if (!c) return { ok: false, error: "No existe ese comprobante" };
  r.comprobantes = r.comprobantes.filter((x) => x !== c);
  guardar(lista);
  try { fs.unlinkSync(path.join(COMPROBANTES_DIR, c.archivo)); } catch (e) { /* ya no estaba */ }
  return { ok: true, reserva: r };
}

// Plata del mes: lo cobrado de verdad (señas y saldos), lo que falta cobrar y los depósitos en poder del dueño.
function ingresos(mes) {
  const lista = leer().filter((r) => r.estado !== "cancelada");
  const delMes = (f) => Boolean(f) && f.slice(0, 7) === mes;
  const entradas = [];
  for (const r of lista) {
    if (r.senaPagada && delMes(r.senaFecha)) entradas.push({ id: r.id, nombre: r.nombre, fecha: r.senaFecha, concepto: "Seña", monto: r.sena });
    if (r.saldoCobrado && delMes(r.saldoFecha) && saldo(r)) entradas.push({ id: r.id, nombre: r.nombre, fecha: r.saldoFecha, concepto: "Saldo", monto: saldo(r) });
  }
  entradas.sort((a, b) => a.fecha.localeCompare(b.fecha));
  const falta = lista.filter((r) => ["confirmada", "en_curso"].includes(r.estado) && !r.saldoCobrado && delMes(r.entrada))
    .map((r) => ({ id: r.id, nombre: r.nombre, entrada: r.entrada, monto: saldo(r) }))
    .sort((a, b) => a.entrada.localeCompare(b.entrada));
  const esperandoSena = lista.filter((r) => r.estado === "sena");
  const depositos = lista.filter((r) => r.depositoEstado === "recibido" && r.deposito)
    .map((r) => ({ id: r.id, nombre: r.nombre, salida: r.salida, monto: r.deposito, estado: r.estado }));
  const suma = (l, k = "monto") => l.reduce((s, x) => s + (x[k] || 0), 0);
  return {
    mes,
    cobrado: suma(entradas), entradas,
    falta_cobrar: suma(falta), falta,
    senas_esperando: suma(esperandoSena, "sena"), senas_esperando_n: esperandoSena.length,
    depositos_en_poder: suma(depositos), depositos,
  };
}

module.exports = {
  leer, crear, desdeAviso, datosDeAviso, telefonoDe, actualizar, avanzar, cancelar, eliminar, diasOcupados, diasDe, saldo, ingresos, opciones, hoy,
  agregarComprobante, rutaComprobante, borrarComprobante, ETAPAS, BLOQUEAN, ACTIVAS,
};
