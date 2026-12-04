// Feriados de Argentina: se bajan solos de una API pública y el dueño puede sumar o sacar días desde el panel.
//   - Base: config/feriados.json (viene con el código, por si la API no responde).
//   - Automáticos: api.argentinadatos.com (incluye puentes turísticos y trasladables ya movidos).
//     Se piden al arrancar y una vez por día, para este año y el que viene, y quedan en data/feriados-auto.json.
//   - Manuales: los que el dueño agrega o saca en "Mi alojamiento" (data/alojamiento.json, campo feriados).
// Así, cuando el Gobierno decreta un puente nuevo, el bot lo cobra como feriado al otro día sin tocar código.
const fs = require("fs");
const path = require("path");

const AUTO_FILE = path.join(__dirname, "..", "data", "feriados-auto.json");
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;
const UN_DIA = 24 * 60 * 60 * 1000;
const FUENTES = [
  // [url, cómo leer cada entrada]
  [(anio) => `https://api.argentinadatos.com/v1/feriados/${anio}`, (f) => [f.fecha, f.nombre]],
  [(anio) => `https://date.nager.at/api/v3/PublicHolidays/${anio}/AR`, (f) => [f.date, f.localName || f.name]],
];

const BASE = (() => {
  try {
    return require("../config/feriados.json").feriados || {};
  } catch (e) {
    return {};
  }
})();

let auto = (() => {
  try {
    return JSON.parse(fs.readFileSync(AUTO_FILE, "utf8"));
  } catch (e) {
    return { actualizado: null, feriados: {} };
  }
})();

// Lista de una fuente: { "AAAA-MM-DD": "nombre" }, o null si no respondió bien.
async function bajarAnio(anio) {
  for (const [url, leer] of FUENTES) {
    try {
      const res = await fetch(url(anio), { signal: AbortSignal.timeout(10000) });
      if (!res.ok) continue;
      const lista = await res.json();
      if (!Array.isArray(lista) || !lista.length) continue;
      const out = {};
      for (const f of lista) {
        const [fecha, nombre] = leer(f || {});
        if (FECHA_RE.test(fecha || "") && fecha.startsWith(String(anio))) out[fecha] = String(nombre || "Feriado").slice(0, 80);
      }
      if (Object.keys(out).length) return out;
    } catch (e) {
      /* probar la siguiente fuente */
    }
  }
  return null;
}

async function actualizar() {
  const anio = new Date().getUTCFullYear();
  const nuevos = { ...auto.feriados };
  let alguno = false;
  for (const a of [anio, anio + 1]) {
    const lista = await bajarAnio(a);
    if (!lista) continue;
    // Se reemplaza el año entero: si un trasladable se movió, la fecha vieja se va.
    for (const f of Object.keys(nuevos)) if (f.startsWith(a + "-")) delete nuevos[f];
    Object.assign(nuevos, lista);
    alguno = true;
  }
  if (!alguno) {
    console.warn("[feriados] no se pudo bajar la lista de feriados; se usa la última guardada");
    return { ok: false, actualizado: auto.actualizado };
  }
  auto = { actualizado: new Date().toISOString(), feriados: nuevos };
  try {
    fs.mkdirSync(path.dirname(AUTO_FILE), { recursive: true });
    fs.writeFileSync(AUTO_FILE, JSON.stringify(auto, null, 2));
  } catch (e) {
    console.warn("[feriados] no se pudo guardar:", e.message);
  }
  console.log(`[feriados] lista actualizada (${Object.keys(nuevos).length} días)`);
  return { ok: true, actualizado: auto.actualizado };
}

let timer = null;
function iniciar() {
  if (timer) return;
  actualizar().catch(() => {});
  timer = setInterval(() => actualizar().catch(() => {}), UN_DIA);
  timer.unref?.();
}

// Feriados automáticos (base + API), sin los cambios del dueño.
// Para los años que ya bajó de la API, manda la API (si un trasladable se movió, la fecha vieja de la base no queda).
function automaticos() {
  const aniosApi = new Set(Object.keys(auto.feriados).map((f) => f.slice(0, 4)));
  const base = Object.fromEntries(Object.entries(BASE).filter(([f]) => !aniosApi.has(f.slice(0, 4))));
  return { ...base, ...auto.feriados };
}

// Lista final que usa el bot: automáticos + agregados por el dueño − quitados por el dueño.
// `manual` = { agregados: { fecha: nombre }, quitados: [fecha] }
function combinar(manual = {}) {
  const todos = { ...automaticos(), ...(manual.agregados || {}) };
  for (const f of manual.quitados || []) delete todos[f];
  return todos;
}

// Para el panel: desde una fecha, cada día con su origen y si el dueño lo sacó.
function detalle(manual = {}, desde = "") {
  const autos = automaticos();
  const agregados = manual.agregados || {};
  const quitados = new Set(manual.quitados || []);
  const fechas = [...new Set([...Object.keys(autos), ...Object.keys(agregados)])].filter((f) => f >= desde).sort();
  return fechas.map((fecha) => ({
    fecha,
    nombre: agregados[fecha] || autos[fecha],
    origen: agregados[fecha] ? "manual" : "automático",
    quitado: quitados.has(fecha),
    automatico: fecha in autos,
    nombre_automatico: autos[fecha] || null,
  }));
}

module.exports = { iniciar, actualizar, combinar, detalle, ultimaActualizacion: () => auto.actualizado };
