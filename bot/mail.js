// Avisos por mail al dueño (para clientes que no usan WhatsApp o como respaldo).
// Funciona con cualquier servidor SMTP: Resend (smtp.resend.com, usuario "resend", clave = API key) o Gmail
// (smtp.gmail.com, usuario = la cuenta, clave = contraseña de aplicación).
//
// Variables: AVISOS_EMAIL (a quién, se pueden separar varios con coma), SMTP_HOST, SMTP_USER, SMTP_PASS,
//            SMTP_PORT (por defecto 465), AVISOS_DE (remitente; por defecto SMTP_USER), PANEL_URL (link al panel)
const nodemailer = require("nodemailer");
const CLIENTE = require("../lib/cliente");

let transporte = null;
function configurado() {
  return Boolean(process.env.AVISOS_EMAIL && process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}
function transport() {
  if (!transporte) {
    const port = Number(process.env.SMTP_PORT || 465);
    transporte = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transporte;
}

const esc = (t) => String(t || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function enviarAviso(aviso) {
  if (!configurado()) return false;
  const panel = process.env.PANEL_URL || (CLIENTE.web ? CLIENTE.web.replace(/\/+$/, "") + "/admin.html" : "");
  const quien = aviso.nombre || "Sin nombre";
  const asunto = `🔔 ${aviso.motivo}: ${quien} por ${aviso.canal}`.replace(/[\r\n]+/g, " ").slice(0, 150);
  const texto = `${aviso.motivo.toUpperCase()} — ${quien} por ${aviso.canal}\n\n${aviso.resumen}\n\n` +
    (aviso.contacto ? `Contacto: ${aviso.contacto}\n` : "") + (panel ? `Panel: ${panel}\n` : "");
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#222">
<p style="margin:0 0 8px"><strong>${esc(aviso.motivo.toUpperCase())}</strong> — ${esc(quien)} por ${esc(aviso.canal)}</p>
<p style="margin:0 0 12px;white-space:pre-wrap">${esc(aviso.resumen)}</p>
${aviso.contacto ? `<p style="margin:0 0 6px">Contacto: ${esc(aviso.contacto)}</p>` : ""}
${panel ? `<p style="margin:12px 0 0"><a href="${esc(panel)}">Abrir el panel de ${esc(CLIENTE.nombre)}</a></p>` : ""}
<p style="margin:16px 0 0;color:#888;font-size:12px">Aviso automático del asistente de ${esc(CLIENTE.nombre)}.</p></div>`;
  await transport().sendMail({
    from: `"${CLIENTE.nombre}" <${process.env.AVISOS_DE || process.env.SMTP_USER}>`,
    to: process.env.AVISOS_EMAIL,
    subject: asunto,
    text: texto,
    html,
  });
  return true;
}

module.exports = { configurado, enviarAviso };
