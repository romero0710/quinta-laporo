// API de Reservas en el panel (solo con sesión de admin):
//   GET  /api/admin/reservas                        → todas las reservas + opciones (seña %, depósito)
//   POST /api/admin/reservas { datos, avisoId? }    → crea una (a mano, o desde un aviso viejo)
//   POST /api/admin/reservas/:id { datos }          → guarda la ficha
//   POST /api/admin/reservas/:id/avanzar            → pasa a la etapa siguiente
//   POST /api/admin/reservas/:id/cancelar { volver } → cancela, o deshace la cancelación
//   POST /api/admin/reservas/:id/eliminar           → la borra para siempre (el aviso vuelve a pendiente)
//   POST /api/admin/reservas/:id/comprobante        → sube una foto o PDF (cuerpo crudo, hasta 6 MB)
//   GET  /api/admin/reservas/:id/comprobante/:archivo
//   POST /api/admin/reservas/:id/comprobante/:archivo/borrar
//   GET  /api/admin/ingresos?mes=AAAA-MM            → lo cobrado, lo que falta y los depósitos
//   GET  /api/admin/calendario                      → días bloqueados a mano + días de cada reserva
// El estado de la reserva se copia a su aviso, así el Resumen del mes sigue contando las confirmadas.
const express = require("express");
const reservas = require("../lib/reservas");
const agente = require("./agente");

const ID_RE = /^[a-f0-9]{12}$/;
const MES_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

function sincronizarAviso(r) {
  if (!r || !r.avisoId || !ID_RE.test(r.avisoId)) return;
  const estado = r.estado === "cancelada" ? "caida" : reservas.BLOQUEAN.includes(r.estado) ? "confirmada" : "pendiente";
  agente.marcarEstadoAviso(r.avisoId, estado, r.total || undefined);
}

function crearReservasRouter(requiereSesion, { leerManuales }) {
  const router = express.Router();
  router.use(["/api/admin/reservas", "/api/admin/ingresos", "/api/admin/calendario"], requiereSesion, (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  const responder = (res, r) => {
    if (!r.ok) return res.status(400).json(r);
    sincronizarAviso(r.reserva);
    res.json(r);
  };
  const conId = (req, res) => {
    if (!ID_RE.test(req.params.id)) {
      res.status(400).json({ ok: false, error: "Reserva inválida" });
      return false;
    }
    return true;
  };

  router.get("/api/admin/reservas", (req, res) => {
    res.json({ ok: true, hoy: reservas.hoy(), opciones: reservas.opciones(), reservas: reservas.leer() });
  });

  router.post("/api/admin/reservas", (req, res) => {
    const datos = req.body?.datos || {};
    const avisoId = ID_RE.test(String(req.body?.avisoId || "")) ? req.body.avisoId : null;
    let vinculo = {};
    if (avisoId) {
      const aviso = agente.leerAvisos().find((a) => a.id === avisoId);
      if (!aviso) return res.status(404).json({ ok: false, error: "No se encontró ese aviso" });
      const ya = reservas.leer().find((r) => r.avisoId === avisoId);
      if (ya) return res.json({ ok: true, reserva: ya });
      vinculo = { convId: aviso.waId, avisoId };
      if (!("nombre" in datos)) datos.nombre = aviso.nombre || "Sin nombre";
      if (!("canal" in datos)) datos.canal = aviso.canal || "";
      if (!("notas" in datos)) datos.notas = aviso.resumen || "";
      if (!("total" in datos) && aviso.monto) datos.total = aviso.monto;
      if (!("telefono" in datos) && reservas.telefonoDe(aviso.contacto)) datos.telefono = reservas.telefonoDe(aviso.contacto);
      // Fechas y personas de lo que cotizó el asistente en esa charla (o del resumen del aviso).
      const conv = agente.leerConversacion(aviso.waId);
      for (const [k, v] of Object.entries(reservas.datosDeAviso(aviso, conv && conv.cotizacion))) if (!(k in datos)) datos[k] = v;
    }
    responder(res, reservas.crear(datos, vinculo));
  });

  router.post("/api/admin/reservas/:id", (req, res) => {
    if (conId(req, res)) responder(res, reservas.actualizar(req.params.id, req.body?.datos || {}));
  });
  router.post("/api/admin/reservas/:id/avanzar", (req, res) => {
    if (conId(req, res)) responder(res, reservas.avanzar(req.params.id));
  });
  router.post("/api/admin/reservas/:id/cancelar", (req, res) => {
    if (conId(req, res)) responder(res, reservas.cancelar(req.params.id, Boolean(req.body?.volver)));
  });

  router.post("/api/admin/reservas/:id/eliminar", (req, res) => {
    if (!conId(req, res)) return;
    const r = reservas.eliminar(req.params.id);
    if (!r.ok) return res.status(400).json(r);
    // El aviso queda como antes de pasarlo a Reservas.
    if (r.reserva.avisoId && ID_RE.test(r.reserva.avisoId)) agente.marcarEstadoAviso(r.reserva.avisoId, "pendiente");
    res.json({ ok: true });
  });
  router.post("/api/admin/reservas/:id/comprobante",
    express.raw({ type: ["image/jpeg", "image/png", "image/webp", "application/pdf"], limit: "6mb" }),
    (req, res) => {
      if (!conId(req, res)) return;
      const tipo = String(req.headers["content-type"] || "").split(";")[0].trim();
      responder(res, reservas.agregarComprobante(req.params.id, tipo, Buffer.isBuffer(req.body) ? req.body : null));
    });

  router.get("/api/admin/reservas/:id/comprobante/:archivo", (req, res) => {
    if (!conId(req, res)) return;
    const c = reservas.rutaComprobante(req.params.id, req.params.archivo);
    if (!c) return res.status(404).json({ ok: false, error: "No existe ese comprobante" });
    res.set("Content-Type", c.tipo);
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Content-Disposition", "inline");
    res.sendFile(c.ruta, (err) => { if (err && !res.headersSent) res.status(404).end(); });
  });

  router.post("/api/admin/reservas/:id/comprobante/:archivo/borrar", (req, res) => {
    if (conId(req, res)) responder(res, reservas.borrarComprobante(req.params.id, String(req.params.archivo)));
  });

  router.get("/api/admin/ingresos", (req, res) => {
    const mes = MES_RE.test(String(req.query.mes || "")) ? req.query.mes : reservas.hoy().slice(0, 7);
    res.json({ ok: true, ...reservas.ingresos(mes) });
  });

  router.get("/api/admin/calendario", (req, res) => {
    const lista = reservas.leer()
      .filter((r) => reservas.BLOQUEAN.includes(r.estado) || r.estado === "sena")
      .map((r) => ({ id: r.id, nombre: r.nombre, estado: r.estado, dias: reservas.diasDe(r) }));
    res.json({ ok: true, manuales: leerManuales(), reservas: lista });
  });

  // Con un error de tamaño o de tipo, express.raw responde HTML: mejor un mensaje claro en JSON.
  router.use((err, req, res, next) => {
    if (!req.path.startsWith("/api/admin/reservas")) return next(err);
    const msg = err.type === "entity.too.large" ? "El archivo pesa más de 6 MB" : "No se pudo subir el archivo";
    res.status(400).json({ ok: false, error: msg });
  });

  return router;
}

module.exports = { crearReservasRouter };
