// Webhooks de Meta: cada mensaje que llega a la quinta por WhatsApp, Instagram o Messenger.
//   GET  /webhook/whatsapp, /webhook/meta → verificación que hace Meta al configurar el webhook
//   POST /webhook/whatsapp                → mensajes de WhatsApp
//   POST /webhook/meta                    → mensajes de Instagram y Messenger
// Todos vienen firmados con el App Secret de la misma app.
const fs = require("fs");
const path = require("path");
const express = require("express");
const wa = require("./whatsapp");
const meta = require("./meta");
const mail = require("./mail");
const agente = require("./agente");

const ESPERA_MS = Number(process.env.BOT_ESPERA_MS || 15000); // junta mensajes seguidos en una sola respuesta (la gente manda 2 o 3 mensajes cortos)
const MAX_BURBUJAS = 3;
const PAUSA_BURBUJA_MS = Number(process.env.BOT_PAUSA_BURBUJA_MS || 1200); // pausa entre burbujas, para que se lea natural
// Cuando el dueño escribe a mano, el asistente queda pausado en esa charla hasta que lo reactive desde el panel.
const PAUSA_HUMANO_MS = Infinity;
const HASTA_SIEMPRE = Date.UTC(9999, 11, 31);
const vistos = new Set(); // ids ya procesados (Meta puede reenviar el mismo aviso)
const enviadosPorBot = new Set(); // ids de mensajes que mandó el bot (para distinguirlos de los de Lauti)
// conversación → hasta cuándo el bot no contesta porque escribió Lauti. Se guarda en disco para que un redeploy no la borre.
const PAUSAS_FILE = path.join(__dirname, "..", "data", "bot", "pausas.json");
const pausados = new Map(Object.entries(leerPausas()));
const pendientes = new Map(); // conversación → { canal, destino, textos, nombre, ultimoId, timer }
const enCurso = new Map(); // conversación → promesa de la respuesta actual (una a la vez por persona)
// Si la IA falla (sin crédito en Anthropic, clave mala, caída): /api/salud da error para que el monitor avise.
const salud = { ultimoOk: null, ultimoError: null };
const AVISO_FALLA_MS = 3600000; // a Lauti, como mucho un aviso por hora
const DISCULPA_MS = 6 * 3600000; // al cliente, como mucho una disculpa cada 6 h por charla
const DISCULPA = `¡Hola! En este momento no puedo responderte, pero ya le avisé a ${require("../lib/cliente").dueno} y te escribe en un rato.`;
const disculpados = new Map(); // conversación → cuándo se le mandó la disculpa
let ultimoAvisoFalla = 0;

const CANALES = {
  whatsapp: {
    nombre: "WhatsApp",
    enviar: (destino, texto) => wa.enviarTexto(destino, texto),
    marcarLeido: (destino, ultimoId) => wa.marcarLeido(ultimoId),
    contacto: (destino) => `+${destino} · https://wa.me/${destino}`,
  },
  instagram: {
    nombre: "Instagram",
    enviar: (destino, texto) => meta.enviarTexto(destino, texto),
    marcarLeido: (destino) => meta.marcarLeido(destino),
    contacto: () => "respondele desde los mensajes de Instagram de la quinta",
  },
  messenger: {
    nombre: "Messenger",
    enviar: (destino, texto) => meta.enviarTexto(destino, texto),
    marcarLeido: (destino) => meta.marcarLeido(destino),
    contacto: () => "respondele desde Messenger (bandeja de la página de la quinta)",
  },
};

function base() {
  return Boolean(process.env.WHATSAPP_APP_SECRET && process.env.WHATSAPP_VERIFY_TOKEN && process.env.ANTHROPIC_API_KEY) &&
    process.env.BOT_ACTIVO !== "no";
}
function botActivo() {
  return base() && wa.configurado();
}
function metaActivo() {
  return base() && meta.configurado();
}

async function notificarLauti(aviso) {
  const destino = process.env.LAUTI_WHATSAPP;
  console.log(`[bot] AVISO para Lauti (${aviso.motivo}) de ${aviso.nombre || ""} por ${aviso.canal}: ${aviso.resumen}`);
  if (mail.configurado()) {
    mail.enviarAviso(aviso).catch((e) => console.warn("[bot] no se pudo mandar el aviso por mail:", e.message));
  }
  if (!destino || !wa.configurado() || process.env.AVISOS_WHATSAPP === "no") return;
  const texto =
    `🔔 *${aviso.motivo.toUpperCase()}* — ${aviso.nombre || "Sin nombre"} por ${aviso.canal}\n` +
    `${aviso.resumen}\n\n${aviso.contacto}`;
  try {
    await wa.enviarTexto(destino, texto);
  } catch (e) {
    // Fuera de la ventana de 24 h Meta no deja mandar texto libre: el aviso queda en data/bot/avisos.json.
    console.warn("[bot] no se pudo avisar a Lauti por WhatsApp:", e.message);
  }
}

// El "referral" que manda Meta cuando la charla empieza desde un anuncio (o una publicación) → origen guardado en la charla.
// WhatsApp (anuncios "clic a WhatsApp"): { source_type: "ad"|"post", source_id, headline, body, source_url }.
// Messenger e Instagram: { source: "ADS", ad_id, ads_context_data: { ad_title } } en el mensaje o en un evento aparte.
const recortar = (t, n) => (t ? String(t).replace(/\s+/g, " ").trim().slice(0, n) : null);
function origenDe(ref, canal) {
  if (!ref || typeof ref !== "object") return null;
  const ts = new Date().toISOString();
  if (canal === "whatsapp") {
    if (!ref.source_id && !ref.headline) return null;
    return {
      tipo: ref.source_type === "post" ? "publicacion" : "anuncio",
      id: recortar(ref.source_id, 40),
      titulo: recortar(ref.headline || ref.body, 120),
      url: /^https:\/\//.test(ref.source_url || "") ? recortar(ref.source_url, 300) : null,
      ts,
    };
  }
  const esAnuncio = ref.ad_id || String(ref.source || "").toUpperCase() === "ADS";
  if (!esAnuncio) return null;
  return {
    tipo: "anuncio",
    id: recortar(ref.ad_id, 40),
    titulo: recortar(ref.ads_context_data?.ad_title || ref.ref, 120),
    url: null,
    ts,
  };
}

function textoDeMensaje(msg) {
  if (msg.type === "text") return msg.text?.body || "";
  if (msg.type === "button") return msg.button?.text || "";
  if (msg.type === "interactive") {
    return msg.interactive?.button_reply?.title || msg.interactive?.list_reply?.title || "";
  }
  return null; // audio, imagen, sticker, etc.
}

// La respuesta viene con las burbujas separadas por una línea en blanco; cada una va como mensaje aparte.
function separarBurbujas(texto) {
  const partes = texto.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean);
  if (partes.length <= MAX_BURBUJAS) return partes;
  return [...partes.slice(0, MAX_BURBUJAS - 1), partes.slice(MAX_BURBUJAS - 1).join("\n\n")];
}

// Un "me gusta" (👍 de Messenger, ❤️ de Instagram) o un sticker: es un cierre o un ok, no hace falta contestar.
function esSticker(msg) {
  if (msg.sticker_id) return true;
  return msg.attachments.every((a) => a.type === "like_heart" || a.payload?.sticker_id);
}

function yaVisto(id) {
  if (!id) return false;
  if (vistos.has(id)) return true;
  vistos.add(id);
  if (vistos.size > 5000) vistos.delete(vistos.values().next().value);
  return false;
}

function leerPausas() {
  try {
    return JSON.parse(fs.readFileSync(PAUSAS_FILE, "utf8"));
  } catch (e) {
    return {};
  }
}

function guardarPausas() {
  for (const [id, hasta] of pausados) if (hasta <= Date.now()) pausados.delete(id);
  fs.mkdirSync(path.dirname(PAUSAS_FILE), { recursive: true });
  fs.writeFileSync(PAUSAS_FILE, JSON.stringify(Object.fromEntries(pausados), null, 2));
}

function estaPausado(convId) {
  const hasta = pausados.get(convId);
  if (!hasta) return false;
  if (Date.now() < hasta) return true;
  pausados.delete(convId);
  return false;
}

// Los mensajes que llegan con el bot pausado no se contestan, pero quedan en la charla para que Lauti los vea en el panel.
function guardarSinResponder(convId, p) {
  if (!p?.textos?.length) return;
  clearTimeout(p.timer);
  const ts = p.ts || new Date().toISOString(); // al reintentar se conserva la hora original del mensaje
  agente.agregarTurnos(convId, p.textos.map((text) => ({ role: "user", text, ts })), { nombre: p.nombre });
}

// Nunca acorta una pausa más larga (por ejemplo, si Lauti la dejó pausada hasta reactivarla).
function pausar(convId, ms) {
  const hasta = ms === Infinity ? HASTA_SIEMPRE : Date.now() + ms;
  pausados.set(convId, Math.max(pausados.get(convId) || 0, hasta));
  guardarPausas();
  guardarSinResponder(convId, pendientes.get(convId));
  pendientes.delete(convId);
}

function reanudar(convId) {
  pausados.delete(convId);
  guardarPausas();
  agente.quitarSilencio(convId);
}

function pausadoHasta(convId) {
  return estaPausado(convId) ? pausados.get(convId) : null;
}

// Canal y destinatario a partir del id de la conversación: ig_… Instagram, fb_… Messenger, si no WhatsApp.
function canalDe(convId) {
  if (convId.startsWith("ig_")) return { canal: "instagram", destino: convId.slice(3) };
  if (convId.startsWith("fb_")) return { canal: "messenger", destino: convId.slice(3) };
  return { canal: "whatsapp", destino: convId };
}

// Charlas que quedaron sin respuesta (por ejemplo, cuando la IA llegó al tope de gasto): lo último es de la
// persona o la disculpa automática. Se quitan esos turnos y se vuelven a procesar como mensajes nuevos.
// Solo las de las últimas 23 h: pasado el día Meta no deja escribirle a la persona. Las pausadas no se tocan.
const VENTANA_PENDIENTES_MS = 23 * 3600000;
function charlasSinResponder() {
  const lista = [];
  for (const c of agente.listarConversaciones()) {
    if (estaPausado(c.id)) continue;
    const turnos = agente.leerConversacion(c.id).turnos;
    let corte = turnos.length;
    while (corte > 0 && (turnos[corte - 1].role === "user" || turnos[corte - 1].text === DISCULPA)) corte--;
    const textos = turnos.slice(corte).filter((t) => t.role === "user").map((t) => t.text);
    const ultimo = turnos.filter((t) => t.role === "user").at(-1);
    if (!textos.length || !ultimo?.ts || Date.now() - Date.parse(ultimo.ts) > VENTANA_PENDIENTES_MS) continue;
    lista.push({ convId: c.id, corte, textos, nombre: c.nombre, ts: ultimo.ts });
  }
  return lista;
}

async function responderPendientes(lista = charlasSinResponder()) {
  for (const { convId, corte, textos, nombre, ts } of lista) {
    if (pendientes.has(convId) || enCurso.has(convId)) continue; // ya está contestando por su cuenta
    agente.recortarTurnos(convId, corte);
    const { canal, destino } = canalDe(convId);
    pendientes.set(convId, { canal, destino, textos, nombre, ts, reintento: true });
    if (!disculpados.has(convId)) disculpados.set(convId, Date.now()); // si vuelve a fallar, no se le repite la disculpa
    const inicio = Date.now();
    await procesar(convId);
    if (salud.ultimoError?.ts >= inicio) break; // la IA sigue sin andar: no tiene sentido seguir con las demás
  }
}

// Lauti responde desde el panel: se manda por el canal de la charla, queda guardado y el bot se pausa ahí.
async function enviarManual(convId, texto) {
  const { canal, destino } = canalDe(convId);
  const ids = await CANALES[canal].enviar(destino, texto);
  for (const id of ids || []) enviadosPorBot.add(id); // el eco de Meta no tiene que contarse dos veces
  agente.agregarTurnos(convId, [{ role: "assistant", de: "lauti", text: texto, ts: new Date().toISOString() }]);
  pausar(convId, PAUSA_HUMANO_MS);
}

async function procesar(convId) {
  const p = pendientes.get(convId);
  pendientes.delete(convId);
  if (!p) return;
  if (estaPausado(convId)) return guardarSinResponder(convId, p);
  const canal = CANALES[p.canal];
  const anterior = enCurso.get(convId) || Promise.resolve();
  const actual = anterior.then(async () => {
    try {
      // Instagram y Messenger no mandan el nombre con el mensaje: se pide una vez y queda en la charla.
      if (!p.nombre && p.canal !== "whatsapp" && !agente.leerConversacion(convId).nombre) {
        p.nombre = await meta.obtenerNombre(p.destino, p.canal);
      }
      if (!p.reintento) await canal.marcarLeido(p.destino, p.ultimoId);
      let respuesta;
      try {
        respuesta = await agente.responder(p.textos, {
          waId: convId,
          canal: canal.nombre,
          contacto: canal.contacto(p.destino),
          nombre: p.nombre,
          leerOcupadas: procesar.leerOcupadas,
          notificarLauti,
        });
      } catch (e) {
        await fallaIA(convId, p, canal, e);
        return;
      }
      salud.ultimoOk = Date.now();
      if (respuesta === null) return; // hoy ya no le contesta (spam o fuera de tema)
      if (estaPausado(convId)) return agente.marcarUltimaNoEnviada(convId); // Lauti tomó la charla mientras el bot pensaba
      const burbujas = separarBurbujas(respuesta);
      for (let i = 0; i < burbujas.length; i++) {
        if (i > 0) await new Promise((r) => setTimeout(r, PAUSA_BURBUJA_MS));
        if (estaPausado(convId)) return;
        const ids = await canal.enviar(p.destino, burbujas[i]);
        for (const id of ids || []) enviadosPorBot.add(id);
      }
      if (enviadosPorBot.size > 5000) enviadosPorBot.delete(enviadosPorBot.values().next().value);
    } catch (e) {
      console.error("[bot] error respondiendo a", convId, e);
    }
  });
  enCurso.set(convId, actual);
  await actual;
  if (enCurso.get(convId) === actual) enCurso.delete(convId);
}

// Llegó una foto o un audio sin texto. Se espera un poco: si en ese rato también escribió (el texto y el
// adjunto suelen llegar por separado), el bot contesta el texto y no hace falta pedirle nada.
// Queda guardado como respuesta automática ("auto"), que el panel muestra en naranja.
const PEDIR_TEXTO = "¡Hola! Por ahora solo puedo leer mensajes de texto. ¿Me lo escribís?";
function pedirTexto(convId, canal, destino) {
  setTimeout(async () => {
    if (pendientes.has(convId) || enCurso.has(convId) || estaPausado(convId) || clienteEscribioHace(convId, 2 * 60000)) return;
    try {
      const ids = await CANALES[canal].enviar(destino, PEDIR_TEXTO);
      for (const id of ids || []) enviadosPorBot.add(id); // su eco no tiene que contarse como si escribiera Lauti
      agente.agregarTurnos(convId, [{ role: "assistant", de: "auto", text: PEDIR_TEXTO, ts: new Date().toISOString() }]);
    } catch (e) {
      console.warn("[bot] no se pudo pedir que escriba:", e.message);
    }
  }, ESPERA_MS + 3000);
}

// ¿La persona escribió en esta charla dentro de los últimos `ms`? (incluye mensajes que todavía esperan respuesta)
function clienteEscribioHace(convId, ms) {
  if (pendientes.has(convId)) return true;
  const ultimo = agente.leerConversacion(convId).turnos.filter((t) => t.role === "user").at(-1);
  return Boolean(ultimo?.ts && Date.now() - Date.parse(ultimo.ts) < ms);
}

// La IA no pudo responder: el mensaje del cliente queda guardado, se le pide disculpas y se le avisa a Lauti.
async function fallaIA(convId, p, canal, e) {
  console.error("[bot] la IA no pudo responder a", convId, e?.status || "", e?.message || e);
  salud.ultimoError = { ts: Date.now(), detalle: String(e?.message || e).slice(0, 300) };
  guardarSinResponder(convId, p);
  if (Date.now() - (disculpados.get(convId) || 0) > DISCULPA_MS) {
    disculpados.set(convId, Date.now());
    try {
      const ids = await canal.enviar(p.destino, DISCULPA);
      for (const id of ids || []) enviadosPorBot.add(id);
      agente.agregarTurnos(convId, [{ role: "assistant", text: DISCULPA, ts: new Date().toISOString() }]);
    } catch (err) {
      console.warn("[bot] tampoco se pudo mandar la disculpa:", err.message);
    }
  }
  if (Date.now() - ultimoAvisoFalla > AVISO_FALLA_MS) {
    ultimoAvisoFalla = Date.now();
    const msg = String(e?.message);
    const sinCredito = /credit balance|billing/i.test(msg);
    const tope = /usage limits/i.test(msg);
    const vuelve = (msg.match(/regain access on (\d{4})-(\d{2})-(\d{2})/) || []).slice(1);
    await agente.avisar({ waId: convId, canal: canal.nombre, contacto: canal.contacto(p.destino), nombre: p.nombre, notificarLauti },
      "bot sin responder",
      (sinCredito ? "Se terminó el crédito de Anthropic: cargá saldo en platform.claude.com (Billing). "
        : tope ? `Se llegó al tope de gasto mensual de la IA${vuelve.length ? ` (vuelve sola el ${vuelve[2]}/${vuelve[1]})` : ""}: subilo en platform.claude.com, Settings → Limits. `
        : `La IA dio error (${String(salud.ultimoError.detalle).slice(0, 150)}). `) +
      "El bot no está contestando; esta persona recibió una disculpa y espera tu respuesta.");
  }
}

// Para el monitor externo: 200 si el servidor anda y la IA respondió bien la última vez, 503 si la última vez falló.
function estadoSalud() {
  const fallando = Boolean(salud.ultimoError && salud.ultimoError.ts > (salud.ultimoOk || 0));
  return { ok: !fallando, ia: fallando ? "fallando" : salud.ultimoOk ? "ok" : "sin mensajes desde el arranque" };
}

function encolar({ convId, canal, destino, nombre, texto, messageId }) {
  const p = pendientes.get(convId) || { canal, destino, textos: [], nombre, ultimoId: messageId, timer: null };
  p.textos.push(texto);
  p.ultimoId = messageId;
  if (nombre) p.nombre = nombre;
  clearTimeout(p.timer);
  p.timer = setTimeout(() => procesar(convId), ESPERA_MS);
  pendientes.set(convId, p);
}

function verificar(req, res) {
  const { verifyToken } = wa.config();
  if (verifyToken && req.query["hub.mode"] === "subscribe" && req.query["hub.verify_token"] === verifyToken) {
    return res.status(200).send(String(req.query["hub.challenge"] || ""));
  }
  return res.sendStatus(403);
}

// Agencia: la app de Meta manda a este servidor los avisos de todas las cuentas suscriptas. Los de otros clientes
// se reenvían tal cual (con la misma firma) al servidor de ese cliente, que corre su propia copia del bot.
// REENVIOS="idPagina=https://cliente.ejemplo.com,idInstagram=https://cliente.ejemplo.com,idNumeroWhatsApp=https://..."
const REENVIOS = new Map(String(process.env.REENVIOS || "").split(",").map((par) => par.split("=").map((x) => x.trim()))
  .filter(([id, url]) => id && /^https:\/\//.test(url || "")).map(([id, url]) => [id, url.replace(/\/+$/, "")]));

function reenviar(req, ids) {
  const destinos = new Set(ids.map((id) => REENVIOS.get(String(id))).filter(Boolean));
  for (const base of destinos) {
    fetch(base + req.path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Hub-Signature-256": req.get("X-Hub-Signature-256") || "" },
      body: req.rawBody,
      signal: AbortSignal.timeout(10000),
    })
      .then((r) => console.log(`[bot] reenviado a ${base}${req.path}: ${r.status}`))
      .catch((e) => console.warn(`[bot] no se pudo reenviar a ${base}${req.path}:`, e.message));
  }
}

function firmaOk(req, res) {
  if (wa.firmaValida(req.rawBody, req.get("X-Hub-Signature-256"))) return true;
  console.warn("[bot] aviso de Meta rechazado: la firma no coincide (revisar WHATSAPP_APP_SECRET)");
  res.sendStatus(401);
  return false;
}

function crearRouter({ leerOcupadas }) {
  procesar.leerOcupadas = leerOcupadas;
  const router = express.Router();

  router.get("/webhook/whatsapp", verificar);
  router.get("/webhook/meta", verificar);

  router.post("/webhook/whatsapp", (req, res) => {
    if (!firmaOk(req, res)) return;
    // Responder enseguida: si Meta no recibe 200 rápido, reintenta.
    res.sendStatus(200);
    reenviar(req, (req.body?.entry || []).flatMap((e) => (e.changes || []).map((c) => c.value?.metadata?.phone_number_id)));
    const cantidad = (req.body?.entry || []).reduce(
      (n, e) => n + (e.changes || []).reduce((m, c) => m + (c.value?.messages?.length || 0), 0), 0);
    if (cantidad) console.log(`[bot] llegaron ${cantidad} mensaje(s) de WhatsApp`);
    if (!botActivo()) {
      if (cantidad) console.warn("[bot] inactivo: falta alguna variable (WHATSAPP_*, ANTHROPIC_API_KEY) o BOT_ACTIVO=no");
      return;
    }

    for (const entry of req.body?.entry || []) {
      for (const change of entry.changes || []) {
        const value = change.value || {};
        if (change.field !== "messages" || !Array.isArray(value.messages)) continue;
        // La app puede tener más números (clientes de la agencia): solo atendemos el nuestro.
        const numero = value.metadata?.phone_number_id;
        if (numero && process.env.WHATSAPP_PHONE_NUMBER_ID && String(numero) !== String(process.env.WHATSAPP_PHONE_NUMBER_ID)) {
          console.log(`[bot] ignorado: WhatsApp de otro número (${numero}), no es de esta quinta`);
          continue;
        }
        const nombres = Object.fromEntries((value.contacts || []).map((c) => [c.wa_id, c.profile?.name]));
        for (const msg of value.messages) {
          if (!msg.id || yaVisto(msg.id)) continue;
          if (msg.referral) agente.guardarOrigen(msg.from, origenDe(msg.referral, "whatsapp"));
          if (msg.type === "sticker" || msg.type === "reaction") continue; // un 👍 o un sticker suelto no pide respuesta
          const texto = textoDeMensaje(msg);
          if (texto === null) {
            console.log(`[bot] WhatsApp de ${msg.from}: llegó un ${msg.type}, no texto`);
            if (["image", "audio", "video", "document"].includes(msg.type)) pedirTexto(msg.from, "whatsapp", msg.from);
            continue;
          }
          if (texto.trim()) {
            encolar({ convId: msg.from, canal: "whatsapp", destino: msg.from, nombre: nombres[msg.from], texto: texto.trim(), messageId: msg.id });
          }
        }
      }
    }
  });

  router.post("/webhook/meta", (req, res) => {
    if (!firmaOk(req, res)) return;
    res.sendStatus(200);
    reenviar(req, (req.body?.entry || []).map((e) => e.id));
    const objeto = req.body?.object; // "instagram" o "page" (Messenger)
    const canal = objeto === "instagram" ? "instagram" : objeto === "page" ? "messenger" : null;
    if (!canal) return;
    const prefijo = canal === "instagram" ? "ig_" : "fb_";
    const ajenas = (req.body.entry || []).filter((e) => !meta.esCuentaPropia(e.id));
    if (ajenas.length) console.log(`[bot] ignorado: aviso de otra cuenta (${ajenas.map((e) => e.id).join(", ")}), no es de esta quinta`);
    const eventos = (req.body.entry || [])
      .filter((e) => meta.esCuentaPropia(e.id))
      .flatMap((e) => (e.messaging || []).map((m) => ({ ...m, cuenta: e.id })));
    if (eventos.length) console.log(`[bot] llegaron ${eventos.length} evento(s) de ${CANALES[canal].nombre}`);
    if (!metaActivo()) {
      if (eventos.length) console.warn("[bot] Instagram/Messenger inactivo: falta META_PAGE_TOKEN u otra variable");
      return;
    }

    for (const ev of eventos) {
      // Vino de un anuncio: Meta lo manda en el mensaje, en el botón "Empezar" o como evento aparte (messaging_referrals).
      const ref = ev.referral || ev.message?.referral || ev.postback?.referral;
      if (ref && !ev.message?.is_echo && ev.sender?.id && ev.sender.id !== ev.cuenta) {
        agente.guardarOrigen(prefijo + ev.sender.id, origenDe(ref, canal));
      }
      const msg = ev.message;
      if (!msg || !msg.mid || yaVisto(msg.mid)) continue;
      if (msg.is_echo) {
        // Mensaje enviado desde la cuenta de la quinta. Si no lo mandó el bot, lo escribió Lauti a mano:
        // el bot se calla en esa charla hasta que lo reactive, para no pisarlo.
        const deNuestraApp = process.env.META_APP_ID && String(msg.app_id || "") === process.env.META_APP_ID;
        if (!enviadosPorBot.has(msg.mid) && !deNuestraApp && msg.text !== PEDIR_TEXTO) {
          const convId = prefijo + ev.recipient?.id;
          // El saludo automático de un anuncio ("¡Hola! ¿Cómo podemos ayudarte?") también llega como eco,
          // pero sale antes de que la persona escriba. Lauti solo puede contestar a alguien que escribió
          // hace menos de 24 h, así que un eco sin mensaje reciente del cliente es automático: no pausa.
          if (!clienteEscribioHace(convId, 24 * 3600000)) {
            if (msg.text) agente.agregarTurnos(convId, [{ role: "assistant", de: "anuncio", text: msg.text, ts: new Date().toISOString() }]);
            console.log(`[bot] mensaje automático de la página en ${convId} (saludo de anuncio): el bot sigue activo`);
            continue;
          }
          pausar(convId, PAUSA_HUMANO_MS);
          if (msg.text) agente.agregarTurnos(convId, [{ role: "assistant", de: "lauti", text: msg.text, ts: new Date().toISOString() }]);
          console.log(`[bot] Lauti respondió a mano en ${convId}: el bot queda pausado en esa charla hasta que lo reactive`);
        }
        continue;
      }
      const remitente = ev.sender?.id;
      if (!remitente || remitente === ev.cuenta) continue;
      const convId = prefijo + remitente;
      if (msg.text && msg.text.trim()) {
        encolar({ convId, canal, destino: remitente, nombre: null, texto: msg.text.trim(), messageId: msg.mid });
      } else if (msg.attachments && !esSticker(msg)) {
        const tipos = msg.attachments.map((a) => a.type);
        console.log(`[bot] ${convId}: llegó un adjunto (${tipos.join(", ")}), no texto`);
        // Solo fotos, audios, videos y archivos. Lo que Instagram manda junto con un texto (la publicación
        // o el anuncio al que responde, una vista previa, etc.) no es algo que la persona haya mandado.
        if (tipos.every((t) => ["image", "audio", "video", "file"].includes(t))) pedirTexto(convId, canal, remitente);
      }
    }
  });

  return router;
}

module.exports = { charlasSinResponder, responderPendientes, crearRouter, estadoSalud, botActivo, metaActivo, pausar, reanudar, pausadoHasta, canalDe, enviarManual, PAUSA_HUMANO_MS };
