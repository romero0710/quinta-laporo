// Visitas a la web pública, sin cookies ni servicios externos. Se guarda en data/visitas.json, un renglón por día:
//   { "2026-12-17": { visitas, personas, calculos, whatsapp, fuentes: { Instagram: 3, Google: 1, ... } } }
// "personas" cuenta visitantes distintos del día con una huella (IP + navegador + una clave que cambia cada día)
// que solo vive en memoria: no se guarda nada que identifique a nadie.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const FILE = path.join(__dirname, "..", "data", "visitas.json");
const BOTS = /bot|crawl|spider|slurp|facebookexternalhit|whatsapp|preview|curl|wget|python|node-fetch|headless|lighthouse|monitor|uptime/i;
const EVENTOS = { calculo: "calculos", whatsapp: "whatsapp" };
const MAX_DIAS = 800; // poco más de dos años

let datos = leer();
let pendiente = null;
let huellas = { dia: "", vistas: new Set(), eventos: new Set(), clave: "" };

function leer() {
  try {
    const d = JSON.parse(fs.readFileSync(FILE, "utf8"));
    return d && typeof d === "object" && !Array.isArray(d) ? d : {};
  } catch (e) {
    return {};
  }
}

// Escribe como mucho una vez cada 20 segundos.
function guardar() {
  if (pendiente) return;
  pendiente = setTimeout(() => {
    pendiente = null;
    const dias = Object.keys(datos).sort();
    for (const d of dias.slice(0, Math.max(0, dias.length - MAX_DIAS))) delete datos[d];
    try {
      fs.mkdirSync(path.dirname(FILE), { recursive: true });
      fs.writeFileSync(FILE + ".tmp", JSON.stringify(datos));
      fs.renameSync(FILE + ".tmp", FILE);
    } catch (e) {
      console.error("[visitas] no se pudo guardar:", e.message);
    }
  }, 20000);
  if (pendiente.unref) pendiente.unref();
}

function hoy() {
  return new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10); // hora de Argentina
}

function huella(req, dia) {
  if (huellas.dia !== dia) huellas = { dia, vistas: new Set(), eventos: new Set(), clave: crypto.randomBytes(16).toString("hex") };
  return crypto.createHmac("sha256", huellas.clave).update(`${req.ip}|${req.get("user-agent") || ""}`).digest("hex").slice(0, 16);
}

function fila(dia) {
  if (!datos[dia]) datos[dia] = { visitas: 0, personas: 0, calculos: 0, whatsapp: 0, fuentes: {} };
  return datos[dia];
}

// De dónde vino la visita, según la página anterior.
function fuenteDe(req, propio) {
  const ref = req.get("referer") || "";
  let host = "";
  try { host = new URL(ref).hostname.replace(/^www\./, ""); } catch (e) { return "Directo"; }
  if (!host || host === propio) return null; // navegación dentro de la misma web
  if (/instagram/.test(host)) return "Instagram";
  if (/facebook|fb\.|messenger/.test(host)) return "Facebook";
  if (/whatsapp|wa\.me/.test(host)) return "WhatsApp";
  if (/google\./.test(host)) return "Google";
  if (/espacioquintas/.test(host)) return "Espacio Quintas";
  return "Otros";
}

const esBot = (req) => BOTS.test(req.get("user-agent") || "");

// Una vista de la página principal.
function registrarVista(req) {
  if (esBot(req)) return;
  const dia = hoy();
  const f = fila(dia);
  const h = huella(req, dia);
  const fuente = fuenteDe(req, (req.get("host") || "").replace(/^www\./, "").split(":")[0]);
  if (fuente === null) return; // recargó o volvió desde otra parte de la web
  f.visitas++;
  if (!huellas.vistas.has(h)) {
    huellas.vistas.add(h);
    f.personas++;
    f.fuentes[fuente] = (f.fuentes[fuente] || 0) + 1;
  }
  guardar();
}

// Un evento de la página: "calculo" (cotizó en la calculadora) o "whatsapp" (tocó Consultar por WhatsApp).
// Se cuenta una vez por persona y por día, así nadie infla los números tocando muchas veces.
function registrarEvento(req, tipo) {
  const campo = EVENTOS[tipo];
  if (!campo || esBot(req)) return false;
  const dia = hoy();
  const clave = `${tipo}|${huella(req, dia)}`;
  if (huellas.eventos.has(clave)) return true;
  huellas.eventos.add(clave);
  fila(dia)[campo]++;
  guardar();
  return true;
}

// Totales de un mes (AAAA-MM), opcionalmente hasta un día, para el resumen del panel.
function delMes(mes, hastaDia = null) {
  const t = { visitas: 0, personas: 0, calculos: 0, whatsapp: 0, fuentes: {} };
  for (const [dia, f] of Object.entries(datos)) {
    if (!dia.startsWith(mes + "-")) continue;
    if (hastaDia && Number(dia.slice(8)) > hastaDia) continue;
    for (const k of ["visitas", "personas", "calculos", "whatsapp"]) t[k] += f[k] || 0;
    for (const [fu, n] of Object.entries(f.fuentes || {})) t.fuentes[fu] = (t.fuentes[fu] || 0) + n;
  }
  return t;
}

module.exports = { registrarVista, registrarEvento, delMes };
