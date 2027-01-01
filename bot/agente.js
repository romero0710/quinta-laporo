// Cerebro del bot: arma la conversación, llama a Claude y ejecuta sus herramientas.
const fs = require("fs");
const crypto = require("crypto");
const path = require("path");
const Anthropic = require("@anthropic-ai/sdk");
const armarPrompt = require("./prompt"); // se arma en cada mensaje con lo que el dueño cargó en el panel
const { calcularDisponibilidad } = require("../lib/precios");
const CLIENTE = require("../lib/cliente");

// Sonnet 5.6 desde el 2026-12-22 (Lauti: la mitad de precio que Opus 5.5). Para volver a Opus sin tocar código:
// variable CLAUDE_MODEL=claude-opus-5-5 en Easypanel e Implementar.
const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5-6";
const EFFORT = process.env.CLAUDE_EFFORT || "low";
const MAX_TURNOS_GUARDADOS = 40; // turnos de texto que se recuerdan por persona
// Una charla que se retoma después de varios días es una consulta nueva: lo anterior no se da por hecho,
// y lo muy viejo (por ejemplo, la reserva del verano pasado) ni se le pasa al modelo.
const CONSULTA_NUEVA_MS = 3 * 86400000;
const OLVIDAR_MS = 60 * 86400000;

// Desde cuándo va la consulta actual: el primer mensaje después del último silencio de más de 3 días.
function inicioConsulta(turnos, ahora = Date.now()) {
  let siguiente = ahora;
  for (let i = turnos.length - 1; i >= 0; i--) {
    const ts = Date.parse(turnos[i].ts || "");
    if (!ts) continue;
    if (siguiente - ts > CONSULTA_NUEVA_MS) return { desde: siguiente, anterior: ts };
    siguiente = ts;
  }
  return { desde: 0, anterior: null };
}

// Lo último que cotizó el bot, solo si es de la consulta actual.
function cotizacionVigente(conv) {
  const c = conv.cotizacion;
  if (!c) return null;
  const { desde } = inicioConsulta(conv.turnos || []);
  return !c.ts || Date.parse(c.ts) >= desde ? c : null;
}
const MAX_VUELTAS_HERRAMIENTAS = 6;
const MAX_TOKENS = 1500; // alcanza para 3 burbujas cortas más las herramientas
// Freno contra spam o gente que juega con el bot: pasado el límite, el bot se calla en esa charla hasta el día siguiente.
const LIMITE_DIARIO = Number(process.env.BOT_LIMITE_DIARIO || 30); // mensajes por persona por día
const AVISO_LIMITE = `Te paso con ${CLIENTE.dueno}, que te escribe en breve 🙌`;

const DATA_DIR = path.join(__dirname, "..", "data");
const CONV_DIR = path.join(DATA_DIR, "bot", "conversaciones");
const AVISOS_FILE = path.join(DATA_DIR, "bot", "avisos.json");

let client = null;
function getClient() {
  if (!client) client = new (Anthropic.default || Anthropic)();
  return client;
}

// --- Memoria de cada conversación (solo texto; vive en el volumen persistente data/) ---
function archivoConversacion(waId) {
  return path.join(CONV_DIR, `${String(waId).replace(/[^a-z0-9_]/gi, "")}.json`);
}

function leerConversacion(waId) {
  try {
    return JSON.parse(fs.readFileSync(archivoConversacion(waId), "utf8"));
  } catch (e) {
    return { waId, nombre: null, turnos: [] };
  }
}

function guardarConversacion(conv) {
  fs.mkdirSync(CONV_DIR, { recursive: true });
  conv.turnos = conv.turnos.slice(-MAX_TURNOS_GUARDADOS);
  fs.writeFileSync(archivoConversacion(conv.waId), JSON.stringify(conv, null, 2));
}

// Suma turnos a una conversación leyéndola de nuevo del disco, para no pisar lo que se guardó
// mientras el bot pensaba (mensajes que llegaron con el bot pausado, respuestas de Lauti).
// `cambios` puede traer nombre, limite o la última cotización actualizados.
function agregarTurnos(waId, turnos, cambios = {}) {
  const conv = leerConversacion(waId);
  if (cambios.nombre) conv.nombre = cambios.nombre;
  if (cambios.limite) conv.limite = cambios.limite;
  if (cambios.cotizacion) conv.cotizacion = cambios.cotizacion;
  conv.turnos.push(...turnos);
  guardarConversacion(conv);
  return conv;
}

// Deja solo los primeros `cantidad` turnos (para volver a responder mensajes que quedaron sin respuesta).
function recortarTurnos(waId, cantidad) {
  const conv = leerConversacion(waId);
  conv.turnos = conv.turnos.slice(0, cantidad);
  guardarConversacion(conv);
}

// De qué anuncio (o publicación) vino la persona, según el "referral" que manda Meta. Se guarda el primero:
// es el que trajo la charla. Si vuelve meses después por otro anuncio, se cuenta el nuevo.
function guardarOrigen(waId, origen) {
  if (!origen) return;
  const conv = leerConversacion(waId);
  const viejo = conv.origen && Date.now() - Date.parse(conv.origen.ts || 0) > 60 * 86400000;
  if (conv.origen && !viejo) return;
  conv.origen = origen;
  guardarConversacion(conv);
}

// La última respuesta del bot quedó sin mandar (Lauti tomó la charla mientras pensaba).
function marcarUltimaNoEnviada(waId) {
  const conv = leerConversacion(waId);
  const ultima = [...conv.turnos].reverse().find((t) => t.role === "assistant" && !t.de);
  if (ultima) {
    ultima.noEnviado = true;
    guardarConversacion(conv);
  }
}

// Resumen de todas las conversaciones, la más reciente primero (para el panel).
function listarConversaciones() {
  let archivos = [];
  try {
    archivos = fs.readdirSync(CONV_DIR).filter((f) => f.endsWith(".json"));
  } catch (e) {
    return [];
  }
  return archivos
    .map((f) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(CONV_DIR, f), "utf8"));
      } catch (e) {
        return null;
      }
    })
    .filter((c) => c && c.waId && c.turnos?.length)
    .map((c) => {
      const ultimo = c.turnos.at(-1) || {};
      return {
        id: c.waId,
        nombre: c.nombre || null,
        ultimo: { de: ultimo.de || ultimo.role || null, texto: (ultimo.text || "").slice(0, 120), ts: ultimo.ts || null },
        silenciado: c.limite?.dia === diaArgentina() ? c.limite.silenciado || null : null,
        origen: c.origen || null,
      };
    })
    .sort((a, b) => String(b.ultimo.ts || "").localeCompare(String(a.ultimo.ts || "")));
}

// Vuelve a dejar que el bot conteste hoy en una charla que se calló por spam o fuera de tema.
function quitarSilencio(waId) {
  const conv = leerConversacion(waId);
  if (conv.limite?.silenciado) {
    conv.limite = { dia: diaArgentina(), mensajes: 0, silenciado: null };
    guardarConversacion(conv);
  }
}

// Cada aviso tiene un id para poder marcarle el estado. Los viejos (sin id) lo sacan de sus datos, siempre igual.
function idAviso(a) {
  return a.id || crypto.createHash("sha1").update(`${a.fecha}|${a.waId}|${a.motivo}`).digest("hex").slice(0, 12);
}

function leerAvisos() {
  try {
    return JSON.parse(fs.readFileSync(AVISOS_FILE, "utf8")).map((a) => ({ ...a, id: idAviso(a) }));
  } catch (e) {
    return []; // primera vez
  }
}

function guardarAvisos(lista) {
  fs.mkdirSync(path.dirname(AVISOS_FILE), { recursive: true });
  fs.writeFileSync(AVISOS_FILE, JSON.stringify(lista.slice(-500), null, 2));
}

// Estado que marca el dueño en el panel. Pedido de reserva: pendiente, confirmada o caida (no se concretó).
// Visitas, consultas y el resto: pendiente o resuelto.
const ESTADOS = ["pendiente", "confirmada", "caida"];
const ESTADOS_OTROS = ["pendiente", "resuelto"];
function marcarEstadoAviso(id, estado, monto) {
  const lista = leerAvisos();
  const aviso = lista.find((a) => a.id === id);
  if (!aviso || !(aviso.motivo === "reservar" ? ESTADOS : ESTADOS_OTROS).includes(estado)) return null;
  aviso.estado = estado;
  aviso.estado_ts = new Date().toISOString();
  if (Number.isFinite(monto) && monto >= 0) aviso.monto = Math.round(monto);
  guardarAvisos(lista);
  return aviso;
}

// Monto cotizado de un aviso viejo que no lo guardó: el mayor "$123.456" del resumen.
function montoDelResumen(resumen) {
  const montos = [...String(resumen || "").matchAll(/\$\s?(\d{1,3}(?:\.\d{3})+|\d{4,})/g)].map((m) => Number(m[1].replace(/\./g, "")));
  return montos.length ? Math.max(...montos) : null;
}

function registrarAviso(aviso) {
  const lista = leerAvisos();
  lista.push(aviso);
  guardarAvisos(lista);
}

// --- Herramientas que puede usar Claude ---
const TOOLS = [
  {
    name: "consultar_disponibilidad",
    description:
      "Consulta si la quinta está libre en una fecha o rango y calcula el precio exacto, incluido el adicional por personas extra. " +
      "Usala siempre antes de dar un precio o decir si una fecha está libre.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["desde", "hasta", "personas", "duermen", "menores3", "pernocte"],
      properties: {
        desde: { type: "string", description: "Primera fecha, formato AAAA-MM-DD" },
        hasta: { type: ["string", "null"], description: "Último día (AAAA-MM-DD), el día de salida. Para dormir es como mínimo el día siguiente a desde; null si es para pasar un solo día" },
        personas: { type: ["integer", "null"], description: "Cantidad total de personas, bebés incluidos; null si todavía no la dijo" },
        duermen: { type: ["integer", "null"], description: "Con pernocte: cuántos de ellos se quedan a dormir cuando algunos vienen solo de día (respetá los máximos de las instrucciones); null si duermen todos o no lo dijo" },
        menores3: { type: ["integer", "null"], description: "Cuántos son menores de 3 años (no pagan adicional); null si no hay o no lo dijo" },
        pernocte: { type: "boolean", description: "true si se quedan a dormir, false si es para pasar el día" },
      },
    },
  },
  {
    name: "avisar_a_lauti",
    description:
      `Le avisa a ${CLIENTE.dueno} (el dueño) que tiene que intervenir: la persona quiere reservar o señar, quiere visitar la quinta, ` +
      "pide descuento, pregunta algo que no sabés, o hay una queja. No la uses para lo que ya pudiste responder vos " +
      "(precio, disponibilidad, ubicación, datos de la quinta).",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["motivo", "resumen"],
      properties: {
        motivo: { type: "string", enum: ["reservar", "visitar", "descuento", "consulta", "queja"] },
        resumen: { type: "string", description: `Una sola línea corta para ${CLIENTE.dueno} (máximo unas 15 palabras): el tema principal, fechas, día o pernocte y personas. Sin precios ni detalles: eso lo ve en el chat. Ej.: "Quiere reservar 20 y 21/3, pernocte, 12 personas". Nunca un texto de relleno.` },
      },
    },
  },
  {
    name: "cortar_charla",
    description:
      `Corta la charla hasta mañana: el bot deja de responderle a esta persona por hoy y se le avisa a ${CLIENTE.dueno}. ` +
      "Usala solo cuando la persona lleva 3 mensajes seguidos que no tienen nada que ver con alquilar la quinta " +
      "(bromas, insultos, pruebas, pedidos de otras cosas). Una consulta normal, aunque sea rara, no cuenta. " +
      "Preguntar dónde queda, saludar, agradecer o despedirse son mensajes normales: nunca cortes por eso.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["resumen"],
      properties: {
        resumen: { type: "string", description: "En una línea, qué estuvo escribiendo la persona." },
      },
    },
  },
];

function diaArgentina() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
}

async function avisar(ctx, motivo, resumen) {
  const fecha = new Date().toISOString();
  const conv = ctx.conv || leerConversacion(ctx.waId);
  const aviso = {
    id: crypto.randomBytes(6).toString("hex"),
    fecha,
    waId: ctx.waId,
    canal: ctx.canal || "WhatsApp",
    contacto: ctx.contacto || "",
    nombre: ctx.nombre || conv.nombre || null,
    motivo,
    resumen,
  };
  if (motivo === "reservar") {
    aviso.estado = "pendiente";
    // Lo último que cotizó el bot en esta charla; si no cotizó, lo que diga el resumen.
    const monto = cotizacionVigente(conv)?.total ?? montoDelResumen(resumen);
    if (monto) aviso.monto = monto;
  }
  if (conv.origen) aviso.origen = conv.origen;
  registrarAviso(aviso);
  // Un pedido de reserva queda también como reserva en el panel, con las fechas y el total que cotizó el bot.
  if (motivo === "reservar") {
    try {
      require("../lib/reservas").desdeAviso(aviso, cotizacionVigente(conv));
    } catch (e) {
      console.error("[reservas] no se pudo crear la reserva del aviso:", e.message);
    }
  }
  await ctx.notificarLauti(aviso);
}

// Silencia la charla hasta que cambie el día (hora de Argentina).
function silenciar(conv, motivo) {
  conv.limite = { ...(conv.limite || {}), dia: diaArgentina(), silenciado: motivo };
}

// Nota corta de lo que hizo una herramienta. El historial guarda solo texto, así que sin esto
// en el mensaje siguiente Claude no ve que ya consultó o avisó, y cree que lo inventó.
function notaDeAccion(bloque, resultado) {
  const i = bloque.input || {};
  if (bloque.name === "consultar_disponibilidad") {
    const pedido = `${i.desde}${i.hasta ? " a " + i.hasta : ""}, ${i.pernocte ? "pernocte" : "día"}` +
      (i.personas ? `, ${i.personas} personas` : "");
    if (!resultado || resultado.ok === false) return `consultó disponibilidad (${pedido}): error ${resultado?.error || ""}`.trim();
    const ocupadas = (resultado.dias || []).filter((d) => !d.disponible).map((d) => d.fecha);
    return `consultó disponibilidad (${pedido}): ` +
      (ocupadas.length ? `ocupado ${ocupadas.join(", ")}` : "libre") +
      (resultado.total ? `, total $${resultado.total.toLocaleString("es-AR")}` : "") +
      ((resultado.paquetes || []).length ? `, paquete ${resultado.paquetes.map((p) => p.nombre).join(" y ")}` : "");
  }
  if (bloque.name === "avisar_a_lauti") return `le avisó a Lauti (motivo: ${i.motivo})`;
  if (bloque.name === "cortar_charla") return "cortó la charla hasta mañana y le avisó a Lauti";
  return bloque.name;
}

function fechaHoyArgentina() {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    weekday: "long", year: "numeric", month: "long", day: "numeric",
  }).format(new Date());
}

// `ctx` trae: waId (id de la conversación), canal, contacto, nombre, leerOcupadas(), notificarLauti(aviso)
async function ejecutarHerramienta(bloque, ctx) {
  const input = bloque.input || {};
  if (bloque.name === "consultar_disponibilidad") {
    const r = calcularDisponibilidad({
      desde: input.desde,
      hasta: input.hasta || undefined,
      personas: input.personas ?? undefined,
      duermen: input.duermen ?? undefined,
      menores3: input.menores3 ?? undefined,
      pernocte: Boolean(input.pernocte),
      ocupadas: ctx.leerOcupadas(),
    });
    // La última cotización queda en la charla: el aviso de reserva la usa como "plata cotizada".
    if (r?.ok && typeof r.total === "number" && ctx.conv) {
      ctx.conv.cotizacion = { total: r.total, desde: input.desde, hasta: input.hasta || input.desde, personas: input.personas, ts: new Date().toISOString() };
    }
    return r;
  }
  if (bloque.name === "avisar_a_lauti") {
    // Una vez llegó un aviso que decía solo "placeholder": sin un resumen de verdad no se manda.
    const resumen = String(input.resumen || "").trim();
    if (resumen.length < 20 || /placeholder|lorem ipsum|resumen aqu[ií]|^[\W_]+$/i.test(resumen)) {
      return { ok: false, error: "El resumen no sirve. Volvé a llamar con un resumen real y corto de lo que pidió la persona (tema, fechas, día o pernocte y personas), o no avises si no hace falta." };
    }
    await avisar(ctx, input.motivo, resumen);
    return { ok: true, mensaje: "Aviso enviado a Lauti." };
  }
  if (bloque.name === "cortar_charla") {
    // Freno: hacen falta al menos 3 mensajes de la persona en las últimas 24 h (contando el actual).
    // El 21/12 cortó una charla de 2 mensajes ("De donde son" y "Gracias").
    const dia = Date.now() - 24 * 3600000;
    const mensajes = 1 + ctx.conv.turnos.filter((t) => t.role === "user" && t.ts && Date.parse(t.ts) > dia).length;
    if (mensajes < 3) {
      return { ok: false, error: "No corresponde cortar: la persona escribió muy pocos mensajes. No cortaste nada; respondele normal y seguí con la charla." };
    }
    silenciar(ctx.conv, "fuera de tema");
    await avisar(ctx, "fuera de tema", `El bot dejó de responderle por hoy. ${input.resumen}`);
    return { ok: true, mensaje: "Listo: después de esta respuesta no le contestás más por hoy. Despedite en una sola burbuja corta: decile que por acá solo respondés consultas sobre la quinta." };
  }
  return { ok: false, error: `Herramienta desconocida: ${bloque.name}` };
}

// A veces el modelo deja pegada una etiqueta interna (por ejemplo "antml:reasoning_effort>5</reasoning_effort>").
// Un cliente nunca tiene que verla: se borra cualquier renglón con etiquetas de ese estilo.
// Si ya se presentó en la charla, se saca la frase "Soy el asistente virtual con IA de …" (y el "¡Hola!" que la
// acompaña al principio), por si el modelo la repite igual.
function sinPresentacion(texto) {
  const fin = "[^.,!?\\n]{0,40}?(?:[.!]\\s*(?:\\p{Extended_Pictographic}\\s*)?|\\s*\\p{Extended_Pictographic}\\s*)";
  const limpio = texto
    .replace(new RegExp("^\\s*(?:¡?hola[^.!?\\n]{0,25}?[!.,]?\\s*)?soy el asistente virtual(?: con IA)? de " + fin, "iu"), "")
    .replace(new RegExp("([.!?]\\s+|\\n)soy el asistente virtual(?: con IA)? de " + fin, "giu"), "$1")
    .trim();
  return limpio ? limpio.charAt(0).toUpperCase() + limpio.slice(1) : texto;
}

function limpiarTexto(texto) {
  // Todo lo que escribe el modelo le llega a la persona: si deja una "nota interna" para el dueño, se corta desde ahí.
  const nota = texto.search(/(\*\*|\()?\s*nota (interna|para (lauti|el dueño))|no se (le )?manda al cliente/i);
  if (nota >= 0) texto = texto.slice(0, nota);
  return texto
    .split("\n")
    .filter((r) => !/<\/?[a-z_]+(:[a-z_]+)?[^<>]*>|\b[a-z]+:[a-z_]+>/i.test(r))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Montos en pesos escritos como "$350.000" o "$ 2.800.000".
function montosEn(texto) {
  return [...String(texto || "").matchAll(/\$\s?(\d{1,3}(?:\.\d{3})+|\d+)/g)].map((m) => Number(m[1].replace(/\./g, "")));
}

// Todos los números de un resultado de herramienta, más las sumas de cada campo de los días
// (por ejemplo el adicional de todos los días junto), para aceptar "el adicional es $500.000".
function numerosDeResultado(r, out = new Set()) {
  if (typeof r === "number") out.add(r);
  else if (Array.isArray(r)) {
    r.forEach((x) => numerosDeResultado(x, out));
    const sumas = {};
    for (const x of r) if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) if (typeof v === "number") sumas[k] = (sumas[k] || 0) + v;
    Object.values(sumas).forEach((v) => out.add(v));
  } else if (r && typeof r === "object") Object.values(r).forEach((x) => numerosDeResultado(x, out));
  return out;
}

// Recibe uno o más textos nuevos de la persona y devuelve la respuesta del bot,
// o null si hoy el bot ya no le contesta a esta persona.
async function responder(textosNuevos, ctx) {
  const conv = leerConversacion(ctx.waId);
  if (ctx.nombre) conv.nombre = ctx.nombre;
  const textoUsuario = textosNuevos.join("\n");
  ctx = { ...ctx, conv };

  const hoy = diaArgentina();
  if (!conv.limite || conv.limite.dia !== hoy) conv.limite = { dia: hoy, mensajes: 0, silenciado: null };
  if (conv.limite.silenciado) {
    agregarTurnos(ctx.waId, [{ role: "user", text: textoUsuario, ts: new Date().toISOString() }], { nombre: conv.nombre });
    return null;
  }
  conv.limite.mensajes = (conv.limite.mensajes || 0) + textosNuevos.length;
  if (conv.limite.mensajes > LIMITE_DIARIO) {
    silenciar(conv, "límite de mensajes");
    agregarTurnos(ctx.waId, [
      { role: "user", text: textoUsuario, ts: new Date().toISOString() },
      { role: "assistant", text: AVISO_LIMITE, ts: new Date().toISOString() },
    ], { nombre: conv.nombre, limite: conv.limite });
    console.log(`[bot] ${ctx.waId} pasó los ${LIMITE_DIARIO} mensajes de hoy: el bot se calla hasta mañana`);
    await avisar(ctx, "límite de mensajes", `Mandó más de ${LIMITE_DIARIO} mensajes hoy y el bot dejó de responderle hasta mañana. Último: "${textoUsuario.slice(0, 200)}"`);
    return AVISO_LIMITE;
  }

  // Historial previo solo como texto: no se reenvían bloques de razonamiento entre mensajes.
  // Lo que hicieron las herramientas va como nota de sistema justo antes de esa respuesta
  // (la API solo acepta mensajes de sistema después de uno del usuario).
  const messages = [];
  const ahora = Date.now();
  const { anterior } = inicioConsulta(conv.turnos, ahora);
  for (const t of conv.turnos) {
    if (t.noEnviado) continue;
    if (t.ts && ahora - Date.parse(t.ts) > OLVIDAR_MS) continue; // charlas de hace meses: no se usan // respuesta que el bot armó pero no mandó porque Lauti tomó la charla
    if (!messages.length && t.role !== "user") continue; // la API pide que el primer mensaje sea del usuario
    if (t.role === "assistant" && t.acciones?.length && messages.at(-1)?.role === "user") {
      messages.push({ role: "system", content: `Para la respuesta que sigue el bot usó sus herramientas de verdad: ${t.acciones.join("; ")}. Ya está hecho: no lo repitas ni lo desmientas.` });
    }
    // Seguidos del mismo lado (mensajes que llegaron con el bot pausado, o Lauti que escribió varias veces)
    // van juntos en un solo mensaje.
    const texto = t.role === "assistant" ? limpiarTexto(t.text) : t.text; // respuestas viejas que salieron con etiquetas
    if (!texto) continue;
    const previo = messages.at(-1);
    if (previo?.role === t.role) previo.content += "\n\n" + texto;
    else messages.push({ role: t.role, content: texto });
  }
  if (messages.at(-1)?.role === "user") messages.at(-1).content += "\n\n" + textoUsuario;
  else messages.push({ role: "user", content: textoUsuario });
  // Caché de la charla: marca hasta el último mensaje de la persona. La nota de abajo (fecha, canal) cambia,
  // por eso va después de la marca. En la próxima respuesta esta parte se lee de la caché (5 min).
  const ultimoUsuario = messages.at(-1);
  ultimoUsuario.content = [{ type: "text", text: ultimoUsuario.content, cache_control: { type: "ephemeral" } }];
  const canal = ctx.canal || "WhatsApp";
  messages.push({ role: "system", content: `Hoy es ${fechaHoyArgentina()} (hora de Argentina). La persona escribe por ${canal}.` +
    (canal === "WhatsApp" ? "" : " Acá no se ve la negrita con asteriscos: escribí texto plano.") +
    (conv.nombre ? ` Figura como "${conv.nombre}".` : "") +
    (anterior && messages.length > 1
      ? ` Ojo: esta persona ya había escrito antes; lo anterior es de una consulta vieja (el último mensaje de entonces fue hace ${Math.round((ahora - anterior) / 86400000)} días, el ${new Date(anterior).toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", day: "numeric", month: "long" })}). Tomá esto como una consulta nueva: no des por hecho fechas, personas, precios ni nada de lo que se habló entonces, salvo que la persona lo retome.`
      : "") +
    // Primera respuesta del bot en esta charla (el saludo automático de un anuncio no cuenta).
    (conv.turnos.some((t) => t.role === "assistant" && !t.noEnviado && t.de !== "anuncio")
      ? " Ya te presentaste antes en esta charla: no vuelvas a decir que sos el asistente virtual ni empieces con un saludo nuevo; seguí la conversación."
      : ` Es tu primera respuesta en esta charla: en la primera burbuja presentate como el asistente virtual con IA de la ${CLIENTE.nombre}, en una frase corta, y seguí con la respuesta.`) });

  const yaSePresento = conv.turnos.some((t) => t.role === "assistant" && !t.noEnviado && t.de !== "anuncio");
  let respuestaFinal = "";
  const acciones = [];
  // Freno de precios: todo monto que diga el bot tiene que salir de la lista de precios, de la calculadora
  // o de la charla. Si inventa uno, se le pide que use la calculadora; si insiste, no se manda y se avisa.
  const prompt = armarPrompt();
  const permitidos = new Set([...montosEn(prompt), ...conv.turnos.flatMap((t) => montosEn(t.text)), ...montosEn(textoUsuario)]);
  let reintentoMonto = false;
  for (let vuelta = 0; vuelta < MAX_VUELTAS_HERRAMIENTAS; vuelta++) {
    const response = await getClient().beta.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: EFFORT },
      system: [{ type: "text", text: prompt, cache_control: { type: "ephemeral" } }],
      tools: TOOLS,
      messages,
    });

    if (response.stop_reason === "refusal") {
      respuestaFinal = `Disculpá, eso no lo puedo responder por acá. Si querés, le aviso a ${CLIENTE.dueno} para que te escriba.`;
      break;
    }

    // Con herramientas estrictas el modelo a veces no logra armar un pedido válido: se descarta y se pide de nuevo.
    if (response.stop_reason === "schema_enforcement_failed") continue;

    const textos = response.content.filter((b) => b.type === "text").map((b) => limpiarTexto(b.text)).filter(Boolean);
    const herramientas = response.content.filter((b) => b.type === "tool_use");

    if (response.stop_reason !== "tool_use" || herramientas.length === 0) {
      const texto = textos.join("\n\n");
      const inventados = montosEn(texto).filter((n) => !permitidos.has(n));
      if (inventados.length && !reintentoMonto) {
        reintentoMonto = true;
        console.warn("[bot] monto que no sale de la calculadora:", inventados.join(", "));
        messages.push({ role: "assistant", content: response.content });
        messages.push({ role: "user", content: [{ type: "text", text: "(mensaje del sistema, no de la persona)" }] });
        messages.push({ role: "system", content: `Tu respuesta no se mandó: ${inventados.map((n) => "$" + n.toLocaleString("es-AR")).join(", ")} no sale de la lista de precios ni de la herramienta. Usá consultar_disponibilidad para el total y escribí de nuevo la respuesta completa para la persona, solo con montos que te dé la herramienta o la lista.` });
        continue;
      }
      if (inventados.length) {
        console.warn("[bot] monto inventado otra vez, no se manda:", inventados.join(", "));
        await avisar(ctx, "consulta", `El bot iba a pasar un precio que no salió de la calculadora (${inventados.map((n) => "$" + n.toLocaleString("es-AR")).join(", ")}) y no lo mandó. Revisá la charla y respondé vos.`);
        respuestaFinal = "Dame un momento que lo reviso y te respondo.";
        break;
      }
      respuestaFinal = yaSePresento ? sinPresentacion(texto) : texto;
      break;
    }

    // Se agrega la respuesta completa, sin tocarla, y después todos los resultados juntos.
    messages.push({ role: "assistant", content: response.content });
    const resultados = [];
    for (const bloque of herramientas) {
      let resultado;
      try {
        resultado = await ejecutarHerramienta(bloque, ctx);
      } catch (e) {
        console.error("[bot] error en herramienta", bloque.name, e.message);
        resultado = { ok: false, error: "No se pudo completar la consulta" };
      }
      acciones.push(notaDeAccion(bloque, resultado));
      numerosDeResultado(resultado).forEach((n) => permitidos.add(n));
      resultados.push({
        type: "tool_result",
        tool_use_id: bloque.id,
        content: JSON.stringify(resultado),
        is_error: resultado && resultado.ok === false ? true : undefined,
      });
    }
    messages.push({ role: "user", content: resultados });
  }

  if (!respuestaFinal) {
    respuestaFinal = "Dame un momento que lo reviso y te respondo.";
  }

  agregarTurnos(ctx.waId, [
    { role: "user", text: textoUsuario, ts: new Date().toISOString() },
    { role: "assistant", text: respuestaFinal, acciones: acciones.length ? acciones : undefined, ts: new Date().toISOString() },
  ], { nombre: conv.nombre, limite: conv.limite, cotizacion: conv.cotizacion });
  return respuestaFinal;
}

module.exports = {
  responder, avisar, leerConversacion, recortarTurnos, agregarTurnos, marcarUltimaNoEnviada, listarConversaciones, quitarSilencio,
  leerAvisos, marcarEstadoAviso, guardarOrigen, montoDelResumen, ESTADOS, CONV_DIR,
};
