// Router de la agencia: la única dirección que tiene configurada la app de Meta.
// Meta manda acá los avisos de TODAS las páginas, Instagram y números suscriptos; el router no responde a nadie:
// verifica la firma y reenvía el aviso tal cual (con la misma firma) al servidor del cliente dueño de esa cuenta.
// Así cada cliente corre en su propia app y, si una se cae o se redespliega, las demás siguen andando.
//
// Variables:
//   WHATSAPP_APP_SECRET, WHATSAPP_VERIFY_TOKEN  → las mismas de la app de Meta (firma y verificación del webhook)
//   RUTAS="idCuenta=https://servidor-cliente,idOtraCuenta=https://otro-servidor"
//         (id de página de Facebook, de Instagram o del número de WhatsApp → servidor que la atiende)
//   DESTINO_POR_DEFECTO (opcional) → adónde va un aviso de una cuenta que no está en RUTAS
const crypto = require("crypto");
const express = require("express");

const PORT = process.env.PORT || 3000;
const APP_SECRET = process.env.WHATSAPP_APP_SECRET;
const VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN;
if (!APP_SECRET || !VERIFY_TOKEN) {
  console.error("[router] faltan WHATSAPP_APP_SECRET o WHATSAPP_VERIFY_TOKEN");
  process.exit(1);
}
const limpiarUrl = (url) => url.replace(/\/+$/, "");
const RUTAS = new Map(String(process.env.RUTAS || "").split(",").map((par) => par.split("=").map((x) => x.trim()))
  .filter(([id, url]) => id && /^https:\/\//.test(url || "")).map(([id, url]) => [id, limpiarUrl(url)]));
const POR_DEFECTO = /^https:\/\//.test(process.env.DESTINO_POR_DEFECTO || "") ? limpiarUrl(process.env.DESTINO_POR_DEFECTO) : null;
const estado = { inicio: new Date().toISOString(), recibidos: 0, reenviados: 0, fallidos: 0, sinRuta: 0, ultimoError: null };

function firmaValida(raw, header) {
  if (!raw || typeof header !== "string" || !header.startsWith("sha256=")) return false;
  const esperado = crypto.createHmac("sha256", APP_SECRET).update(raw).digest("hex");
  const recibido = header.slice(7);
  return recibido.length === esperado.length && crypto.timingSafeEqual(Buffer.from(recibido), Buffer.from(esperado));
}

// Ids de las cuentas a las que corresponde el aviso: página/Instagram (entry.id) o número de WhatsApp.
function cuentasDe(body) {
  return (body?.entry || []).flatMap((e) =>
    body.object === "whatsapp_business_account"
      ? (e.changes || []).map((c) => c.value?.metadata?.phone_number_id)
      : [e.id]).filter(Boolean).map(String);
}

async function reenviar(base, req) {
  try {
    const r = await fetch(base + req.path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Hub-Signature-256": req.get("X-Hub-Signature-256") },
      body: req.rawBody,
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) throw new Error(`respondió ${r.status}`);
    estado.reenviados++;
  } catch (e) {
    estado.fallidos++;
    estado.ultimoError = { cuando: new Date().toISOString(), destino: base, error: e.message };
    console.warn(`[router] no se pudo reenviar a ${base}${req.path}:`, e.message);
  }
}

const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "2mb", verify: (req, res, buf) => { req.rawBody = buf; } }));

// Verificación que hace Meta al configurar el webhook.
app.get(["/webhook/meta", "/webhook/whatsapp"], (req, res) => {
  if (req.query["hub.mode"] === "subscribe" && req.query["hub.verify_token"] === VERIFY_TOKEN) {
    return res.status(200).send(String(req.query["hub.challenge"] || ""));
  }
  res.sendStatus(403);
});

app.post(["/webhook/meta", "/webhook/whatsapp"], (req, res) => {
  if (!firmaValida(req.rawBody, req.get("X-Hub-Signature-256"))) {
    console.warn("[router] aviso rechazado: la firma no coincide (revisar WHATSAPP_APP_SECRET)");
    return res.sendStatus(401);
  }
  res.sendStatus(200); // responder enseguida: si Meta no recibe 200 rápido, reintenta
  estado.recibidos++;
  const cuentas = cuentasDe(req.body);
  const destinos = new Set();
  for (const id of cuentas) {
    const destino = RUTAS.get(id) || POR_DEFECTO;
    if (destino) destinos.add(destino);
    else { estado.sinRuta++; console.warn(`[router] aviso de la cuenta ${id} sin ruta: agregala a RUTAS`); }
  }
  for (const base of destinos) reenviar(base, req);
});

// Para el monitor externo: 503 si el último reenvío falló hace menos de 10 minutos.
app.get(["/", "/salud"], (req, res) => {
  const reciente = estado.ultimoError && Date.now() - Date.parse(estado.ultimoError.cuando) < 600000;
  const { ultimoError, ...cuentas } = estado; // sin direcciones de clientes en una URL pública
  res.status(reciente ? 503 : 200).json({ ok: !reciente, rutas: RUTAS.size, ...cuentas, ultimoError: ultimoError?.cuando || null });
});

app.listen(PORT, () => {
  console.log(`[router] escuchando en el puerto ${PORT} con ${RUTAS.size} ruta(s)${POR_DEFECTO ? " y destino por defecto" : ""}`);
  for (const [id, url] of RUTAS) console.log(`[router]   ${id} → ${url}`);
});
