// "Mi alojamiento": lo que el dueño edita desde el panel (precios, capacidad, horarios, reglas, preguntas
// frecuentes y feriados). Se guarda en data/alojamiento.json (volumen persistente) y pisa los valores de
// clientes/<id>/config.js. El bot lo lee en cada mensaje, así que los cambios valen al instante.
const fs = require("fs");
const path = require("path");
const CLIENTE = require("./cliente");

const FILE = path.join(__dirname, "..", "data", "alojamiento.json");
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_PRECIO = 100000000;
const MAX_PERSONAS = 500;
const MAX_TEXTO = 2000;
const MAX_FAQ = 60;
// Textos de la casa que el dueño puede editar (las claves y su etiqueta en el panel).
const CAMPOS_CASA = ["incluye", "mascotas", "fumar", "reglas", "traer", "reserva"];

// Valores de fábrica, sacados de la configuración del cliente.
function porDefecto() {
  return {
    precios: { semana: CLIENTE.precios?.semana ?? null, finde: CLIENTE.precios?.finde ?? null, feriado: CLIENTE.precios?.feriado ?? null },
    extraPorPersona: CLIENTE.extraPorPersona ?? 0,
    incluidas: { dia: CLIENTE.incluidas.dia, pernocte: CLIENTE.incluidas.pernocte },
    maxDia: CLIENTE.maxDia,
    maxPernocte: CLIENTE.maxPernocte,
    horario: { entrada: CLIENTE.horario.entrada, salida: CLIENTE.horario.salida },
    casa: Object.fromEntries(CAMPOS_CASA.map((k) => [k, CLIENTE.casa?.[k] ?? ""])),
    faq: (CLIENTE.faq || []).map((f) => ({ ...f })),
    feriados: { agregados: {}, quitados: [] },
  };
}

function leerArchivo() {
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch (e) {
    return {}; // todavía no se editó nada
  }
}

// Mezcla lo guardado sobre los valores de fábrica (un campo que no se guardó queda como venía).
function mezclar(base, guardado) {
  const out = { ...base };
  for (const [k, v] of Object.entries(guardado || {})) {
    if (v && typeof v === "object" && !Array.isArray(v) && base[k] && typeof base[k] === "object" && !Array.isArray(base[k])) {
      out[k] = mezclar(base[k], v);
    } else if (v !== undefined) out[k] = v;
  }
  return out;
}

let actual = mezclar(porDefecto(), leerArchivo());

function leer() {
  return actual;
}

// --- Validación de lo que manda el panel ---
function entero(v, nombre, { min = 0, max, nulo = false } = {}) {
  if ((v === null || v === "" || v === undefined) && nulo) return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${nombre}: tiene que ser un número entero entre ${min.toLocaleString("es-AR")} y ${max.toLocaleString("es-AR")}`);
  return n;
}

function texto(v, nombre, max = MAX_TEXTO) {
  const t = typeof v === "string" ? v.replace(/\r\n/g, "\n").trim() : "";
  if (t.length > max) throw new Error(`${nombre}: máximo ${max} caracteres`);
  return t;
}

function fechaValida(f) {
  if (!FECHA_RE.test(f || "")) return false;
  const d = new Date(f + "T00:00:00Z");
  return !isNaN(d) && d.toISOString().slice(0, 10) === f;
}

// Devuelve los datos limpios o tira un Error con un mensaje para mostrar en el panel.
function validar(d) {
  if (!d || typeof d !== "object") throw new Error("Datos inválidos");
  const usaPrecioDia = Boolean(CLIENTE.precioDia);
  const p = d.precios || {};
  const precios = {
    semana: entero(p.semana, "Precio de lunes a viernes", { max: MAX_PRECIO, nulo: usaPrecioDia }),
    finde: entero(p.finde, "Precio de sábado y domingo", { max: MAX_PRECIO, nulo: usaPrecioDia }),
    feriado: entero(p.feriado, "Precio de feriado", { max: MAX_PRECIO, nulo: true }),
  };
  const incluidas = {
    dia: entero(d.incluidas?.dia, "Personas incluidas de día", { min: 1, max: MAX_PERSONAS }),
    pernocte: entero(d.incluidas?.pernocte, "Personas incluidas para dormir", { min: 1, max: MAX_PERSONAS }),
  };
  const maxDia = entero(d.maxDia, "Máximo de personas en total", { min: 1, max: MAX_PERSONAS });
  const maxPernocte = entero(d.maxPernocte, "Máximo para dormir", { min: 1, max: MAX_PERSONAS });
  if (incluidas.dia > maxDia) throw new Error("Las personas incluidas de día no pueden ser más que el máximo en total");
  if (incluidas.pernocte > maxPernocte) throw new Error("Las personas incluidas para dormir no pueden ser más que el máximo para dormir");
  if (maxPernocte > maxDia) throw new Error("El máximo para dormir no puede ser mayor que el máximo en total");
  const horario = {
    entrada: entero(d.horario?.entrada, "Hora de ingreso", { max: 23 }),
    salida: entero(d.horario?.salida, "Hora de salida", { max: 24 }),
  };
  const casa = Object.fromEntries(CAMPOS_CASA.map((k) => [k, texto(d.casa?.[k], k)]));
  const faq = (Array.isArray(d.faq) ? d.faq : [])
    .map((f) => ({ pregunta: texto(f?.pregunta, "Pregunta", 300), respuesta: texto(f?.respuesta, "Respuesta", 1000) }))
    .filter((f) => f.pregunta && f.respuesta);
  if (faq.length > MAX_FAQ) throw new Error(`Máximo ${MAX_FAQ} preguntas frecuentes`);
  const fer = d.feriados || {};
  const agregados = {};
  for (const [f, n] of Object.entries(fer.agregados || {})) {
    if (!fechaValida(f)) throw new Error(`Feriado con fecha inválida: ${f}`);
    agregados[f] = texto(n, "Nombre del feriado", 80) || "Feriado";
  }
  const quitados = [...new Set((Array.isArray(fer.quitados) ? fer.quitados : []).filter(fechaValida))];
  if (Object.keys(agregados).length > 200 || quitados.length > 200) throw new Error("Demasiados feriados cargados a mano");
  return {
    precios,
    extraPorPersona: entero(d.extraPorPersona, "Adicional por persona", { max: MAX_PRECIO }),
    incluidas,
    maxDia,
    maxPernocte,
    horario,
    casa,
    faq,
    feriados: { agregados, quitados },
  };
}

function escribir(datos) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify({ ...datos, actualizado: new Date().toISOString() }, null, 2));
  fs.renameSync(tmp, FILE);
  actual = mezclar(porDefecto(), leerArchivo());
  return actual;
}

function guardar(datos) {
  return escribir(validar(datos));
}

// Suma una pregunta frecuente (botón "Guardar en preguntas frecuentes" de un aviso).
function agregarFaq(pregunta, respuesta) {
  const datos = leer();
  return guardar({ ...datos, faq: [...datos.faq, { pregunta, respuesta }] });
}

module.exports = { leer, guardar, agregarFaq, porDefecto, CAMPOS_CASA, usaPrecioDia: () => Boolean(CLIENTE.precioDia) };
