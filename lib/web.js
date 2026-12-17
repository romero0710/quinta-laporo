// Web pública de cada quinta: una sola plantilla para todos los clientes de la agencia.
// Lo propio de cada casa (textos, fotos, links, colores) está en clientes/<id>/config.js, en `web`.
// Precios, capacidad, horarios, seña y depósito se leen de "Mi alojamiento" en cada visita, así que la web
// nunca queda desactualizada. La calculadora y el calendario (public/web.js) usan /api/calendario y /api/disponibilidad.
const fs = require("fs");
const path = require("path");
const CLIENTE = require("./cliente");
const alojamiento = require("./alojamiento");
const { calendarioMes, precioPaquete, TEMPORADA_HASTA } = require("./precios");
const { icono } = require("./iconos");

const WEB = CLIENTE.web || null;
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const plata = (n) => "$" + Number(n).toLocaleString("es-AR");
const color = (c, porDefecto) => (/^#[0-9a-f]{3,8}$/i.test(c || "") ? c : porDefecto);
const iso = (d) => d.toISOString().slice(0, 10);

function hoyArgentina() {
  return new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
}

// Datos que dependen de lo que el dueño cargó en el panel.
function valores() {
  const A = alojamiento.leer();
  const R = CLIENTE.reservas || {};
  return {
    A,
    reemplazos: {
      pernocte: A.incluidas.pernocte,
      dia: A.incluidas.dia,
      maxDia: A.maxDia,
      maxPernocte: A.maxPernocte,
      entrada: A.horario.entrada,
      salida: A.horario.salida,
      sena: R.senaPorcentaje ?? 50,
      deposito: R.deposito ? plata(R.deposito) : "",
      extra: A.extraPorPersona ? plata(A.extraPorPersona) : "",
    },
  };
}

function rellenar(texto, reemplazos) {
  return String(texto || "").replace(/\{(\w+)\}/g, (m, k) => (k in reemplazos ? String(reemplazos[k]) : m));
}

// Meses que se muestran: desde el actual hasta el fin de temporada (máximo 12).
function mesesTemporada(hoy) {
  const out = [];
  let [a, m] = hoy.split("-").map(Number);
  const fin = (TEMPORADA_HASTA || "").slice(0, 7) || `${a + 1}-${String(m).padStart(2, "0")}`;
  for (let i = 0; i < 12; i++) {
    const clave = `${a}-${String(m).padStart(2, "0")}`;
    if (clave > fin) break;
    out.push(clave);
    m++;
    if (m > 12) { m = 1; a++; }
  }
  return out;
}

// Paquetes de fiestas que todavía no pasaron, con sus fechas reales.
function paquetesProximos(hoy, ocupadas) {
  const ocupadasSet = new Set(ocupadas);
  const anio = Number(hoy.slice(0, 4));
  const out = [];
  for (const p of CLIENTE.paquetes || []) {
    for (const a of [anio - 1, anio, anio + 1]) {
      const inicio = new Date(Date.UTC(a, p.mes - 1, p.dia));
      const fin = new Date(inicio.getTime() + (p.dias - 1) * 86400000);
      const desde = iso(inicio);
      const hasta = iso(fin);
      if (hasta < hoy || (TEMPORADA_HASTA && desde > TEMPORADA_HASTA)) continue;
      if (out.some((q) => q.nombre === p.nombre)) continue;
      const fechas = Array.from({ length: p.dias }, (_, j) => iso(new Date(inicio.getTime() + j * 86400000)));
      out.push({
        nombre: p.nombre,
        desde,
        hasta,
        dias: p.dias,
        precio: p.precio,
        preciosPorGrupo: p.preciosPorGrupo || [],
        reservado: fechas.every((f) => ocupadasSet.has(f)),
      });
    }
  }
  return out.sort((a, b) => a.desde.localeCompare(b.desde));
}

function fechaCorta(f) {
  const [, m, d] = f.split("-").map(Number);
  return `${d} de ${MESES[m - 1]}`;
}

function rangoTexto(desde, hasta) {
  const [, m1, d1] = desde.split("-").map(Number);
  const [, m2, d2] = hasta.split("-").map(Number);
  return m1 === m2 ? `del ${d1} al ${d2} de ${MESES[m2 - 1]}` : `del ${fechaCorta(desde)} al ${fechaCorta(hasta)}`;
}

// Filas de la tabla de precios y el precio "desde".
function resumenPrecios(hoy, ocupadas) {
  const { A } = valores();
  const filas = [];
  let minimo = Infinity;
  if (CLIENTE.precioDia) {
    for (const mes of mesesTemporada(hoy)) {
      const cal = calendarioMes(mes, [], "0000-00-00");
      const precios = [...new Set(cal.dias.filter((d) => d.precio != null && !d.paquete).map((d) => d.precio))];
      if (!precios.length) continue;
      const min = Math.min(...precios);
      minimo = Math.min(minimo, min);
      const nombre = MESES[Number(mes.slice(5)) - 1];
      filas.push({ que: nombre[0].toUpperCase() + nombre.slice(1), cuanto: (precios.length > 1 ? "desde " : "") + plata(min), nota: "por día" });
    }
  } else {
    if (A.precios.semana != null) {
      filas.push({ que: "Lunes a viernes", cuanto: plata(A.precios.semana), nota: "por día" });
      minimo = Math.min(minimo, A.precios.semana);
    }
    if (A.precios.finde != null) {
      filas.push({ que: A.precios.feriado != null ? "Sábados y domingos" : "Sábados, domingos y feriados", cuanto: plata(A.precios.finde), nota: "por día" });
      minimo = Math.min(minimo, A.precios.finde);
    }
    if (A.precios.feriado != null) filas.push({ que: "Feriados y puentes", cuanto: plata(A.precios.feriado), nota: "por día" });
  }
  for (const p of paquetesProximos(hoy, ocupadas)) {
    const tramos = [...p.preciosPorGrupo].sort((a, b) => a.hasta - b.hasta);
    // Cada renglón: [precio, aclaración]. Con precios por tamaño de grupo, uno por tramo.
    const cuanto = tramos.length
      ? [...tramos.map((t, i) => [plata(t.precio), i ? `de ${tramos[i - 1].hasta + 1} a ${t.hasta} personas` : `hasta ${t.hasta} personas`]),
        [plata(p.precio), `desde ${tramos[tramos.length - 1].hasta + 1} personas`]]
      : [[plata(p.precio), ""]];
    filas.push({ que: `${p.nombre}, ${rangoTexto(p.desde, p.hasta)}`, cuanto, nota: p.reservado ? "Ya está reservado" : `Paquete de ${p.dias} días`, reservado: p.reservado });
  }
  return { filas, minimo: Number.isFinite(minimo) ? minimo : null };
}

function notasPrecios() {
  const { A } = valores();
  const notas = [];
  if (A.extraPorPersona) {
    const dia = CLIENTE.soloPernocte ? "" : `más de ${A.incluidas.dia} para pasar el día`;
    const noche = `más de ${A.incluidas.pernocte} para dormir`;
    notas.push(`Cada persona extra (${[dia, noche].filter(Boolean).join(" o ")}) suma ${plata(A.extraPorPersona)} por día. Los menores de 3 años no pagan.`);
  } else {
    notas.push(`El precio es por la casa entera, para hasta ${A.maxPernocte} personas.`);
  }
  const tramos = CLIENTE.descuentos?.tramos || [];
  if (tramos.length) {
    notas.push(`Quedándote ${tramos[0][0]} días o más tenés descuento: ` +
      tramos.map(([d, m]) => `${plata(m)} menos desde ${d} días`).join(", ") + ".");
  }
  return notas;
}

// Datos para public/web.js (calculadora y calendario).
function datosCliente(hoy) {
  const { A } = valores();
  return {
    nombre: CLIENTE.nombre,
    hoy,
    soloPernocte: Boolean(CLIENTE.soloPernocte),
    precioPorMes: Boolean(CLIENTE.precioDia),
    incluidas: A.incluidas,
    maxDia: A.maxDia,
    maxPernocte: A.maxPernocte,
    extra: A.extraPorPersona || 0,
    horario: A.horario,
    sena: CLIENTE.reservas?.senaPorcentaje ?? null,
    temporadaHasta: TEMPORADA_HASTA || null,
    whatsapp: String(WEB.whatsapp || "").replace(/\D/g, ""),
    paquetes: (CLIENTE.paquetes || []).map((p) => ({ nombre: p.nombre, dias: p.dias, precio: precioPaquete(p, null), preciosPorGrupo: p.preciosPorGrupo || [] })),
  };
}

function testimonios() {
  const dir = CLIENTE.id === "laporo" ? path.join(__dirname, "..", "public") : path.join(__dirname, "..", "clientes", CLIENTE.id, "public");
  try {
    const lista = JSON.parse(fs.readFileSync(path.join(dir, "data", "testimonios.json"), "utf8"));
    return Array.isArray(lista) ? lista.filter((t) => t && t.texto) : [];
  } catch (e) {
    return [];
  }
}

const ICONOS = {
  whatsapp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M.057 24l1.687-6.163a11.867 11.867 0 01-1.587-5.945C.16 5.335 5.495 0 12.05 0a11.82 11.82 0 018.413 3.488 11.82 11.82 0 013.48 8.414c-.003 6.557-5.338 11.892-11.893 11.892a11.9 11.9 0 01-5.688-1.448L.057 24zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884a9.86 9.86 0 001.51 5.26l-.999 3.648 3.489-.915zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/></svg>',
  instagram: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z"/></svg>',
  facebook: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>',
};

function render(req) {
  const hoy = hoyArgentina();
  const ocupadas = req.ocupadas || [];
  const { reemplazos } = valores();
  const r = (t) => esc(rellenar(t, reemplazos));
  const tema = WEB.tema || {};
  const fotos = (WEB.fotos || []).filter((f) => f && f.src);
  const wa = String(WEB.whatsapp || "").replace(/\D/g, "");
  const waLink = (texto) => `https://wa.me/${wa}?text=${encodeURIComponent(texto)}`;
  const { filas, minimo } = resumenPrecios(hoy, ocupadas);
  const tests = testimonios();
  const base = `${req.protocol}://${req.get("host")}`;
  const titulo = `${CLIENTE.nombre}: casa quinta${CLIENTE.soloPernocte ? "" : " por día o para quedarse"}`;
  const descripcion = rellenar(WEB.bajada, reemplazos);

  // Carril de fotos: se mueve con la ruedita del mouse, con flechas en la compu y deslizando en el celu.
  const carril = (id, etiqueta, contenido) => `
        <div class="carril" data-carril>
          <button type="button" class="carril__flecha carril__flecha--ant" aria-label="Anterior" aria-controls="${id}" hidden>‹</button>
          <div class="carril__pista" id="${id}" role="list" aria-label="${esc(etiqueta)}" tabindex="0">${contenido}</div>
          <button type="button" class="carril__flecha carril__flecha--sig" aria-label="Siguiente" aria-controls="${id}" hidden>›</button>
        </div>`;

  const tira = carril("carril-fotos", "Fotos de la casa", fotos.map((f, i) =>
    `<button type="button" role="listitem" class="tira__foto" data-foto="${i}" aria-label="Ver en grande: ${esc(f.alt)}"><img src="${esc(f.src)}" alt="${esc(f.alt)}" loading="lazy" /></button>`).join(""));

  // Lo que incluye: tarjetas con dibujito (web.incluye). Sin `incluye`, quedan las etiquetas de web.datos.
  const incluye = (WEB.incluye || []).length
    ? `<ul class="incluye" aria-label="Lo que incluye">${WEB.incluye.map((x) => `
          <li class="incluye__item"><span class="incluye__dibujo">${icono(x.icono, esc)}</span><span class="incluye__texto">${r(x.texto)}</span></li>`).join("")}
        </ul>`
    : `<ul class="datos" aria-label="Datos de la casa">${(WEB.datos || []).map((d) => `<li>${r(d)}</li>`).join("")}</ul>`;

  // Espacios en pestañas (Afuera, Quincho, La casa...), cada uno con su lista y una foto.
  const grupos = (WEB.comodidades || []).filter((g) => g && g.titulo);
  const espacios = grupos.length ? `
          <div class="espacios">
            <div class="espacios__pestanas" role="tablist" aria-label="Espacios de la casa">${grupos.map((g, i) => `
              <button type="button" role="tab" id="pest-${i}" aria-controls="esp-${i}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${esc(g.titulo)}</button>`).join("")}
            </div>${grupos.map((g, i) => `
            <div class="espacio" role="tabpanel" id="esp-${i}" aria-labelledby="pest-${i}" ${i === 0 ? "" : "hidden"}>
              <div class="espacio__texto">
                <h3>${esc(g.subtitulo || g.titulo)}</h3>
                ${g.texto ? `<p>${r(g.texto)}</p>` : ""}
                <ul>${(g.items || []).map((it) => `<li>${r(it)}</li>`).join("")}</ul>
              </div>
              ${g.foto ? `<button type="button" class="espacio__foto" data-foto="${Math.max(0, fotos.findIndex((f) => f.src === g.foto))}" aria-label="Ver foto en grande"><img src="${esc(g.foto)}" alt="${esc((fotos.find((f) => f.src === g.foto) || {}).alt || g.titulo)}" loading="lazy" /></button>` : ""}
            </div>`).join("")}
          </div>` : "";

  const tablaPrecios = filas.map((f) => `
          <div class="precios__fila${f.reservado ? " precios__fila--reservado" : ""}">
            <dt>${esc(f.que)}<small>${esc(f.nota)}</small></dt>
            <dd>${(Array.isArray(f.cuanto) ? f.cuanto : [[f.cuanto, ""]]).map(([a, b]) => `<span>${esc(a)}${b ? ` <small>${esc(b)}</small>` : ""}</span>`).join("")}</dd>
          </div>`).join("");

  const reglas = (WEB.reglas || []).map((x) => `
        <div class="reglas__item"><dt>${esc(x.titulo)}</dt><dd>${r(x.texto)}</dd></div>`).join("");

  const opiniones = tests.length ? `
      <section class="bloque" id="opiniones" aria-labelledby="t-opiniones">
        <h2 id="t-opiniones">Lo que dicen quienes vinieron</h2>
        ${carril("carril-opiniones", "Reseñas", tests.map((t) => `
          <figure class="opinion" role="listitem">
            <blockquote>${esc(t.texto)}</blockquote>
            <figcaption><strong>${esc(t.nombre)}</strong>${t.origen ? `<span>${esc(t.origen)}</span>` : ""}</figcaption>
          </figure>`).join(""))}
      </section>` : "";

  // Videos como "historias": tarjeta con una foto del video; al tocarla se abre grande, con sonido.
  const listaVideos = (WEB.videos || []).filter((v) => v && v.src);
  const videos = listaVideos.length ? `
      <section class="bloque" id="videos" aria-labelledby="t-videos">
        <h2 id="t-videos">Un paseo en video</h2>
        ${carril("carril-videos", "Videos", listaVideos.map((v, i) => `
          <button type="button" role="listitem" class="clip${v.vertical ? "" : " clip--ancho"}" data-video="${i}" aria-label="Ver video: ${esc(v.titulo || "recorrido")}">
            ${v.poster ? `<img src="${esc(v.poster)}" alt="" loading="lazy" />` : ""}
            <video class="clip__vista" muted loop playsinline preload="${v.poster ? "none" : "metadata"}" data-src="${esc(v.src)}"${v.poster ? "" : ` src="${esc(v.src)}#t=0.5"`}></video>
            <span class="clip__play" aria-hidden="true"></span>
            ${v.titulo ? `<span class="clip__titulo">${esc(v.titulo)}</span>` : ""}
          </button>`).join(""))}
      </section>` : "";

  // Preguntas frecuentes de "Mi alojamiento" (las mismas que usa el bot). Se ocultan con web.mostrarPreguntas: false.
  const faq = WEB.mostrarPreguntas === false ? [] : (valores().A.faq || []).filter((f) => f && f.pregunta && f.respuesta);
  const preguntas = faq.length ? `
      <section class="bloque" id="preguntas" aria-labelledby="t-preguntas">
        <h2 id="t-preguntas">Antes de venir</h2>
        <div class="preguntas">${faq.map((f) => `
          <details><summary>${esc(f.pregunta)}</summary><p>${esc(f.respuesta)}</p></details>`).join("")}
        </div>
      </section>` : "";

  const u = WEB.ubicacion || {};
  const ubicacion = `
      <section class="bloque" id="ubicacion" aria-labelledby="t-ubicacion">
        <h2 id="t-ubicacion">Dónde queda</h2>
        ${u.texto ? `<p class="bloque__texto">${r(u.texto)}</p>` : ""}
        ${u.mapa ? `<div class="mapa"><iframe title="Mapa de ${esc(CLIENTE.nombre)}" src="${esc(u.mapa)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe></div>` : ""}
        ${u.link ? `<p><a class="enlace" href="${esc(u.link)}" target="_blank" rel="noopener">Abrir en Google Maps</a></p>` : ""}
      </section>`;

  const redes = [
    wa && `<a href="${waLink(`Hola! Quiero consultar por ${CLIENTE.nombre}`)}" target="_blank" rel="noopener" aria-label="WhatsApp">${ICONOS.whatsapp}</a>`,
    WEB.instagram && `<a href="${esc(WEB.instagram)}" target="_blank" rel="noopener" aria-label="Instagram">${ICONOS.instagram}</a>`,
    WEB.facebook && `<a href="${esc(WEB.facebook)}" target="_blank" rel="noopener" aria-label="Facebook">${ICONOS.facebook}</a>`,
  ].filter(Boolean).join("");

  const datos = JSON.stringify(datosCliente(hoy)).replace(/</g, "\\u003c");
  const fotosJson = JSON.stringify(fotos.map((f) => ({ src: f.src, alt: f.alt || "" }))).replace(/</g, "\\u003c");
  const videosJson = JSON.stringify(listaVideos.map((v) => ({ src: v.src, titulo: v.titulo || "", vertical: Boolean(v.vertical) }))).replace(/</g, "\\u003c");

  return `<!DOCTYPE html>
<html lang="es-AR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(titulo)}</title>
  <meta name="description" content="${esc(descripcion)}" />
  <link rel="canonical" href="${esc(base)}/" />
  <meta property="og:site_name" content="${esc(CLIENTE.nombre)}" />${WEB.googleVerificacion ? `\n  <meta name="google-site-verification" content="${esc(WEB.googleVerificacion)}" />` : ""}
  <meta property="og:title" content="${esc(CLIENTE.nombre)}${minimo ? ` · Desde ${plata(minimo)} por día` : ""}" />
  <meta property="og:description" content="${esc(descripcion)}" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${esc(base)}/" />
  <meta property="og:locale" content="es_AR" />
  ${fotos[0] ? `<meta property="og:image" content="${esc(base + "/" + fotos[0].src.replace(/^\//, ""))}" />
  <meta property="og:image:alt" content="${esc(fotos[0].alt || CLIENTE.nombre)}" />` : ""}
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="theme-color" content="${color(tema.acento, "#0b6e8a")}" />
  <script type="application/ld+json">${datosGoogle({ base, fotos, descripcion, minimo, reemplazos })}</script>
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Ctext y='.9em' font-size='90'%3E%F0%9F%8F%A1%3C/text%3E%3C/svg%3E" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght,SOFT@9..144,500..800,100&family=Figtree:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/web.css" />
  <style>:root{--acento:${color(tema.acento, "#0b6e8a")};--acento-oscuro:${color(tema.acentoOscuro, "#08536a")};--suave:${color(tema.suave, "#eaf4f2")};--tinta:${color(tema.tinta, "#16302a")}}</style>
</head>
<body>
  <a class="saltar" href="#t-casa">Ir al contenido</a>
  <header class="barra" id="barra">
    <a class="barra__marca" href="#">${esc(CLIENTE.nombre)}</a>
    <nav class="barra__links" aria-label="Secciones">
      <a href="#la-casa">La casa</a>
      <a href="#precios">Precios</a>
      <a href="#reglas">Cómo se reserva</a>
      <a href="#ubicacion">Ubicación</a>
    </nav>
    <div class="barra__redes">${redes}</div>
  </header>

  <section class="portada" aria-labelledby="t-portada">
    ${fotos[0] ? `<img class="portada__foto" src="${esc(fotos[0].src)}" alt="${esc(fotos[0].alt)}" fetchpriority="high" />` : ""}
    <div class="portada__texto">
      <h1 id="t-portada">${esc(WEB.frase || CLIENTE.nombre)}</h1>
      <p class="portada__bajada">${esc(descripcion)}</p>
      <div class="portada__acciones">
        <button type="button" class="boton boton--blanco" data-abrir-reserva>Calcular precio</button>
        ${fotos.length > 1 ? `<button type="button" class="boton boton--claro" data-foto="0">Ver las ${fotos.length} fotos</button>` : ""}
      </div>
    </div>
    ${WEB.verificado ? `<a class="portada__sello" href="${esc(WEB.verificado.url)}" target="_blank" rel="noopener">${esc(WEB.verificado.texto)}</a>` : ""}
  </section>

  <main class="cuerpo">
    <section class="bloque bloque--primero" id="la-casa" aria-labelledby="t-casa">
      <h2 id="t-casa">La casa</h2>
      ${(WEB.descripcion || []).map((p) => `<p class="bloque__texto">${r(p)}</p>`).join("")}
      ${incluye}
      ${espacios}
    </section>

    <section class="bloque" id="fotos-casa" aria-labelledby="t-fotos">
      <h2 id="t-fotos">Fotos</h2>
      ${tira}
    </section>

    <section class="bloque" id="precios" aria-labelledby="t-precios">
      <h2 id="t-precios">Precios</h2>
      <p class="bloque__texto">${CLIENTE.soloPernocte ? "Por día, por la casa entera." : "Por día, por la casa entera, para pasar el día o quedarse a dormir."} Para saber el total exacto, elegí las fechas en la calculadora.</p>
      <dl class="precios">${tablaPrecios}</dl>
      ${notasPrecios().map((n) => `<p class="nota">${esc(n)}</p>`).join("")}
      <p><button type="button" class="boton" data-abrir-reserva>Calcular mi precio</button></p>
    </section>
    ${opiniones}
    ${videos}
    <section class="bloque" id="reglas" aria-labelledby="t-reglas">
      <h2 id="t-reglas">Cómo se reserva y reglas de la casa</h2>
      <dl class="reglas">${reglas}</dl>
    </section>
    ${preguntas}
    ${ubicacion}
  </main>

  <button type="button" class="flotante" id="flotante" data-abrir-reserva aria-controls="reservar" aria-expanded="false">
    <span class="flotante__texto" id="flotante-texto">${minimo ? `Desde <strong>${plata(minimo)}</strong> por día` : "Calculá tu precio"}</span>
    <span class="flotante__accion">Calcular precio</span>
  </button>

  <dialog class="panel" id="reservar" aria-labelledby="t-reservar">
    <div class="tarjeta">
      <div class="tarjeta__cabeza">
        <div>
          <h2 id="t-reservar" class="tarjeta__titulo">Armá tu escapada</h2>
          ${minimo ? `<p class="tarjeta__desde">Desde ${plata(minimo)} por día</p>` : ""}
        </div>
        <button type="button" class="panel__cerrar" data-cerrar-reserva aria-label="Cerrar la calculadora">×</button>
      </div>
      ${CLIENTE.soloPernocte ? "" : `
      <div class="modo" role="radiogroup" aria-label="Tipo de estadía">
        <button type="button" role="radio" aria-checked="true" data-modo="dia">Pasar el día</button>
        <button type="button" role="radio" aria-checked="false" data-modo="pernocte">Quedarse a dormir</button>
      </div>`}
      <div class="calendario" id="calendario" aria-live="polite"><p class="calendario__cargando">Cargando calendario…</p></div>
      <p class="calendario__ayuda" id="ayuda">Tocá el día que llegás.</p>
      <div class="personas">
        <label for="personas">Personas</label>
        <div class="contador">
          <button type="button" data-paso="-1" aria-label="Una persona menos">−</button>
          <input id="personas" type="number" inputmode="numeric" min="1" max="${valores().A.maxDia}" value="${Math.min(10, valores().A.maxDia)}" />
          <button type="button" data-paso="1" aria-label="Una persona más">+</button>
        </div>
      </div>
      <div class="cotizacion" id="cotizacion" aria-live="polite"></div>
      ${wa ? `<a class="boton boton--whatsapp" id="consultar" href="${waLink(`Hola! Quiero consultar por ${CLIENTE.nombre}`)}" target="_blank" rel="noopener">${ICONOS.whatsapp}<span>Consultar por WhatsApp</span></a>` : ""}
      <p class="tarjeta__pie">Te responden al toque. La fecha queda reservada recién con la seña.</p>
    </div>
  </dialog>

  <footer class="pie">
    <p class="pie__marca">${esc(CLIENTE.nombre)}</p>
    <div class="pie__redes">${redes}</div>
    <p class="pie__chico"><a href="/privacidad.html">Privacidad</a></p>
  </footer>

  <dialog class="visor" id="visor" aria-label="Fotos">
    <button type="button" class="visor__cerrar" aria-label="Cerrar">×</button>
    <button type="button" class="visor__flecha visor__flecha--ant" aria-label="Foto anterior">‹</button>
    <figure><img alt="" /><figcaption></figcaption></figure>
    <button type="button" class="visor__flecha visor__flecha--sig" aria-label="Foto siguiente">›</button>
  </dialog>

  <dialog class="visor visor--video" id="visor-video" aria-label="Video">
    <button type="button" class="visor__cerrar" aria-label="Cerrar">×</button>
    <figure><video controls playsinline></video><figcaption></figcaption></figure>
  </dialog>

  <script type="application/json" id="videos-datos">${videosJson}</script>
  <script type="application/json" id="datos">${datos}</script>
  <script type="application/json" id="fotos">${fotosJson}</script>
  <script src="/web.js" defer></script>
</body>
</html>`;
}

// Datos para Google (schema.org): que la muestre como alojamiento, con fotos, comodidades y precio desde.
// Sin dirección exacta (se pasa al reservar) ni reseñas propias, que Google no acepta en la página del negocio.
function datosGoogle({ base, fotos, descripcion, minimo, reemplazos }) {
  const u = WEB.ubicacion || {};
  const d = {
    "@context": "https://schema.org",
    "@type": "LodgingBusiness",
    name: CLIENTE.nombre,
    description: descripcion,
    url: base + "/",
    image: fotos.slice(0, 6).map((f) => base + "/" + f.src.replace(/^\//, "")),
    petsAllowed: /pet friendly|mascota/i.test(JSON.stringify(WEB.incluye || WEB.datos || "")),
    amenityFeature: (WEB.incluye || []).map((x) => ({ "@type": "LocationFeatureSpecification", name: rellenar(x.texto, reemplazos), value: true })),
    ...(minimo ? { priceRange: `Desde ${plata(minimo)} por día` } : {}),
    ...(u.localidad ? { address: { "@type": "PostalAddress", addressLocality: u.localidad, addressRegion: u.provincia || "Buenos Aires", addressCountry: "AR" } } : {}),
    ...(u.link ? { hasMap: u.link } : {}),
    sameAs: [WEB.instagram, WEB.facebook].filter(Boolean),
  };
  return JSON.stringify(d).replace(/</g, "\\u003c");
}

// Página de error (404 o 500) con el diseño de la web.
function renderError(codigo) {
  const nombre = CLIENTE.nombre;
  const tema = (WEB && WEB.tema) || {};
  const wa = WEB ? String(WEB.whatsapp || "").replace(/\D/g, "") : "";
  const noEsta = codigo === 404;
  const titulo = noEsta ? "Esta página no existe" : "Algo salió mal";
  const texto = noEsta
    ? "Puede que el link esté mal escrito o que la página ya no esté. Desde el inicio ves fotos, precios y fechas libres."
    : "Tuvimos un problema para mostrar la página. Probá de nuevo en un rato, o escribinos y te pasamos fechas y precio.";
  const foto = WEB && (WEB.fotos || [])[0];
  return `<!DOCTYPE html>
<html lang="es-AR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex" />
  <title>${esc(titulo)} · ${esc(nombre)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght,SOFT@9..144,500..800,100&family=Figtree:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/web.css" />
  <style>:root{--acento:${color(tema.acento, "#5b6641")};--acento-oscuro:${color(tema.acentoOscuro, "#454e30")};--suave:${color(tema.suave, "#f6f5ef")};--tinta:${color(tema.tinta, "#22271c")}}</style>
</head>
<body class="error">
  <main class="error__caja">
    ${foto ? `<img class="error__foto" src="/${esc(foto.src.replace(/^\//, ""))}" alt="" />` : ""}
    <div class="error__texto">
      <p class="error__marca">${esc(nombre)}</p>
      <h1>${esc(titulo)}</h1>
      <p>${esc(texto)}</p>
      <div class="error__acciones">
        <a class="boton" href="/">Ir al inicio</a>
        ${wa ? `<a class="boton boton--borde" href="https://wa.me/${wa}?text=${encodeURIComponent(`Hola! Quiero consultar por ${nombre}`)}" target="_blank" rel="noopener">Escribir por WhatsApp</a>` : ""}
      </div>
    </div>
  </main>
</body>
</html>`;
}

module.exports = { render, renderError, activa: () => Boolean(WEB), calendarioMes, testimonios };
