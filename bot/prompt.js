// Instrucciones del asistente: cada cliente tiene las suyas en clientes/<id>/prompt.js.
// Pueden ser un texto fijo o una función que recibe los datos de "Mi alojamiento" (lib/alojamiento.js).
// Se arman en cada mensaje con lo último que guardó el dueño en el panel. Mientras no cambie nada,
// el texto es idéntico y el prompt cacheado se sigue reutilizando.
const { id } = require("../lib/cliente");
const alojamiento = require("../lib/alojamiento");
const base = require(`../clientes/${id}/prompt`);

const plata = (n) => "$" + Number(n).toLocaleString("es-AR");
const ETIQUETAS = { incluye: "Qué tiene la casa", mascotas: "Mascotas", fumar: "Fumar", reglas: "Reglas", traer: "Qué traer", reserva: "Reserva" };

// Para prompts de texto fijo: lo que el dueño cambió respecto de la configuración de fábrica.
function cambiosDelDueno(a) {
  const d = alojamiento.porDefecto();
  const out = [];
  const iguales = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  if (!iguales(a.precios.semana, d.precios.semana) && a.precios.semana != null) out.push(`- Lunes a viernes: ${plata(a.precios.semana)} por día.`);
  if (!iguales(a.precios.finde, d.precios.finde) && a.precios.finde != null) out.push(`- Sábados y domingos: ${plata(a.precios.finde)} por día.`);
  if (a.precios.feriado != null) out.push(`- Feriados y días puente: ${plata(a.precios.feriado)} por día (cada día de un finde largo se cobra según su tipo).`);
  if (!iguales(a.extraPorPersona, d.extraPorPersona)) out.push(`- Adicional por persona extra: ${plata(a.extraPorPersona)} por día.`);
  if (!iguales([a.incluidas, a.maxDia, a.maxPernocte], [d.incluidas, d.maxDia, d.maxPernocte])) {
    out.push(`- Capacidad: incluye ${a.incluidas.dia} personas de día y ${a.incluidas.pernocte} para dormir; máximo ${a.maxDia} en total (contando bebés) y ${a.maxPernocte} para dormir.`);
  }
  if (!iguales(a.horario, d.horario)) out.push(`- Ingreso desde las ${a.horario.entrada} h y salida hasta las ${a.horario.salida} h.`);
  for (const [k, v] of Object.entries(a.casa)) {
    if (v && v !== d.casa[k]) out.push(`- ${ETIQUETAS[k] || k}: ${v.replace(/\n+/g, " ")}`);
  }
  return out;
}

function armarPrompt() {
  const a = alojamiento.leer();
  let texto = typeof base === "function" ? base(a) : base;
  if (typeof base !== "function") {
    const cambios = cambiosDelDueno(a);
    if (cambios.length) {
      texto += "\n\n## Datos actualizados por el dueño\nEstos datos los cargó el dueño hace poco: si algo de arriba dice otra cosa, vale esto.\n" + cambios.join("\n");
    }
  }
  if (a.faq.length) {
    texto += "\n\n## Preguntas frecuentes (respuestas del dueño)\nSi preguntan algo de esto, respondé con esta información, con tus palabras y en el mismo tono de siempre. Vale más que cualquier otro dato de arriba.\n" +
      a.faq.map((f) => `- P: ${f.pregunta.replace(/\n+/g, " ")}\n  R: ${f.respuesta.replace(/\n+/g, " ")}`).join("\n");
  }
  return texto;
}

module.exports = armarPrompt;
