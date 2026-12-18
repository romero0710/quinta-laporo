// Web de la agencia (Fogón Digital): la app "fogon" usa este mismo repo con MODO=agencia.
// Solo sirve la landing estática de agencia/web; no tiene panel, bot ni datos de clientes.
const path = require("path");
const express = require("express");

const PORT = process.env.PORT || 3000;
const WEB = path.join(__dirname, "agencia", "web");
const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");

app.use((req, res, next) => {
  res.setHeader("Strict-Transport-Security", "max-age=31536000");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  // La landing tiene su CSS y JS adentro del HTML; las fuentes vienen de Google Fonts.
  res.setHeader("Content-Security-Policy",
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
    "font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; " +
    "frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  next();
});

app.get("/salud", (req, res) => res.json({ ok: true }));
app.get("/robots.txt", (req, res) =>
  res.type("text/plain").send(`User-agent: *\nAllow: /\nSitemap: ${req.protocol}://${req.get("host")}/sitemap.xml\n`));
app.get("/sitemap.xml", (req, res) =>
  res.type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${req.protocol}://${req.get("host")}/</loc></url></urlset>\n`));

app.use(express.static(WEB, { maxAge: "1h", index: "index.html" }));
// Cualquier otra dirección vuelve a la portada.
app.use((req, res) => res.redirect(302, "/"));

app.listen(PORT, () => console.log(`[agencia] web de Fogón Digital escuchando en el puerto ${PORT}`));
