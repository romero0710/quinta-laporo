// API de "Mi alojamiento" en el panel (solo con sesión de admin):
//   GET  /api/admin/alojamiento                  → datos actuales + feriados desde hoy
//   POST /api/admin/alojamiento { datos }        → guarda todo; el bot lo usa desde el próximo mensaje
//   POST /api/admin/alojamiento/faq { pregunta, respuesta } → suma una pregunta frecuente (desde un aviso)
//   POST /api/admin/feriados/actualizar          → vuelve a bajar los feriados de la API ahora
const express = require("express");
const alojamiento = require("../lib/alojamiento");
const feriados = require("../lib/feriados");
const CLIENTE = require("../lib/cliente");

function hoyArgentina() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
}

function respuesta() {
  const datos = alojamiento.leer();
  return {
    ok: true,
    datos,
    usa_precio_por_mes: alojamiento.usaPrecioDia(),
    solo_pernocte: Boolean(CLIENTE.soloPernocte),
    feriados: feriados.detalle(datos.feriados, hoyArgentina()),
    feriados_actualizados: feriados.ultimaActualizacion(),
  };
}

function crearAlojamientoRouter(requiereSesion) {
  const router = express.Router();
  router.use(["/api/admin/alojamiento", "/api/admin/feriados"], requiereSesion, (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  router.get("/api/admin/alojamiento", (req, res) => res.json(respuesta()));

  router.post("/api/admin/alojamiento", (req, res) => {
    try {
      alojamiento.guardar(req.body?.datos);
      res.json(respuesta());
    } catch (e) {
      res.status(400).json({ ok: false, error: e.message });
    }
  });

  router.post("/api/admin/alojamiento/faq", (req, res) => {
    const pregunta = typeof req.body?.pregunta === "string" ? req.body.pregunta.trim() : "";
    const resp = typeof req.body?.respuesta === "string" ? req.body.respuesta.trim() : "";
    if (!pregunta || !resp) return res.status(400).json({ ok: false, error: "Completá la pregunta y la respuesta" });
    try {
      alojamiento.agregarFaq(pregunta, resp);
      res.json({ ok: true, total: alojamiento.leer().faq.length });
    } catch (e) {
      res.status(400).json({ ok: false, error: e.message });
    }
  });

  router.post("/api/admin/feriados/actualizar", async (req, res) => {
    const r = await feriados.actualizar();
    res.status(r.ok ? 200 : 502).json(r.ok ? respuesta() : { ok: false, error: "No se pudo bajar la lista de feriados ahora. Se sigue usando la última guardada." });
  });

  return router;
}

module.exports = { crearAlojamientoRouter };
