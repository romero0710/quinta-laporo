// Dibujitos de línea para las tarjetas de "Lo que incluye" de la web (lib/web.js).
// Cada cliente elige por nombre en config.js -> web.incluye[].icono. También se puede poner la ruta de una imagen
// propia (por ejemplo "images/iconos/horno.svg"). Si el nombre no existe, la tarjeta queda sin dibujo.
// Trazos simples en un cuadro de 48 × 48, sin relleno: toman el color del texto.
const T = (d) => `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

const ICONOS = {
  personas: T('<circle cx="17" cy="16" r="5.5"/><circle cx="32" cy="18" r="4.5"/><path d="M6 38c1-7 5.5-11 11-11s10 4 11 11"/><path d="M27 29c1.5-1.3 3.2-2 5-2 4.6 0 8 3.4 9 9"/>'),
  cama: T('<path d="M6 36V14"/><path d="M6 28h36v8"/><path d="M42 28v-4a5 5 0 0 0-5-5H22v9"/><rect x="10" y="20" width="9" height="6" rx="2"/><path d="M6 36h0M42 36h0"/>'),
  bano: T('<path d="M8 24h32v4a10 10 0 0 1-10 10H18A10 10 0 0 1 8 28z"/><path d="M12 24V12a4 4 0 0 1 7.5-2"/><path d="M17 11.5l4 2"/><path d="M15 38l-2 4M33 38l2 4"/>'),
  pileta: T('<path d="M6 30c3 0 3-2 6-2s3 2 6 2 3-2 6-2 3 2 6 2 3-2 6-2 3 2 6 2"/><path d="M6 37c3 0 3-2 6-2s3 2 6 2 3-2 6-2 3 2 6 2 3-2 6-2 3 2 6 2"/><path d="M15 26V10a3 3 0 0 1 6 0"/><path d="M29 26V10a3 3 0 0 1 6 0"/><path d="M15 15h14M15 21h14"/>'),
  parrilla: T('<path d="M8 18h32"/><path d="M10 18l3 12h22l3-12"/><path d="M16 30l-4 10M32 30l4 10"/><path d="M18 18v12M24 18v12M30 18v12"/><path d="M19 12c0-2 2-2 2-4M27 12c0-2 2-2 2-4"/>'),
  fuego: T('<path d="M24 42c-7 0-12-5-12-11 0-7 6-10 7-17 4 3 5 7 4 10 2-1 4-3 4-6 5 4 9 8 9 13 0 6-5 11-12 11z"/><path d="M24 42c-3 0-5-2-5-5 0-3 3-5 5-8 2 3 5 5 5 8 0 3-2 5-5 5z"/>'),
  horno: T('<path d="M8 38c0-13 7-24 16-24s16 11 16 24z"/><path d="M18 38v-6a6 6 0 0 1 12 0v6"/><path d="M6 38h36"/><path d="M33 14V8h4v9"/>'),
  mascotas: T('<circle cx="12" cy="20" r="3.5"/><circle cx="19" cy="12" r="3.5"/><circle cx="29" cy="12" r="3.5"/><circle cx="36" cy="20" r="3.5"/><path d="M24 22c-6 0-11 7-11 12 0 3 2.5 5 5.5 5 2.5 0 3.5-1.5 5.5-1.5s3 1.5 5.5 1.5c3 0 5.5-2 5.5-5 0-5-5-12-11-12z"/>'),
  wifi: T('<path d="M6 19a26 26 0 0 1 36 0"/><path d="M12 25a17 17 0 0 1 24 0"/><path d="M18 31a8.5 8.5 0 0 1 12 0"/><circle cx="24" cy="37" r="1.6"/>'),
  quincho: T('<path d="M4 22L24 8l20 14"/><path d="M9 19v19M39 19v19"/><path d="M6 38h36"/><path d="M17 38v-8h14v8"/>'),
  juegos: T('<circle cx="24" cy="24" r="15"/><path d="M24 16l7 5-3 8h-8l-3-8z"/><path d="M24 9v7M31 21l7-3M28 29l4 7M20 29l-4 7M17 21l-7-3"/>'),
  parque: T('<path d="M24 40V26"/><path d="M24 26c-8 0-12-5-12-10a12 12 0 0 1 24 0c0 5-4 10-12 10z"/><path d="M8 40h32"/><path d="M19 22l5 4 6-6"/>'),
  auto: T('<path d="M8 30v-5l4-9h24l4 9v5"/><path d="M6 30h36v6H6z"/><circle cx="14" cy="36" r="3"/><circle cx="34" cy="36" r="3"/><path d="M12 24h24"/>'),
  tv: T('<rect x="6" y="11" width="36" height="22" rx="2"/><path d="M18 40h12M24 33v7"/>'),
  cocina: T('<path d="M16 8v12a4 4 0 0 1-8 0V8M12 8v32"/><path d="M34 40V8c-4 3-6 8-6 14h6"/>'),
  aire: T('<path d="M6 18h24a5 5 0 1 0-5-5"/><path d="M6 26h32a5 5 0 1 1-5 5"/><path d="M6 34h14"/>'),
  ventilador: T('<circle cx="24" cy="20" r="3"/><path d="M24 17c0-6 2-9 6-9 3 0 4 3 2 5-2 2-5 3-8 4z"/><path d="M27 21c5 3 7 6 5 9-1.5 2.5-4.5 2-5.5-.5-1-2.5-.5-5.5.5-8.5z"/><path d="M21 21c-5 3-9 3-10 0-1-3 1-5 4-5 3 .5 5 2.5 6 5z"/><path d="M24 23v17M18 40h12"/>'),
  musica: T('<path d="M18 34V12l20-4v22"/><circle cx="13" cy="34" r="5"/><circle cx="33" cy="30" r="5"/><path d="M18 18l20-4"/>'),
  chicos: T('<path d="M8 40V14M40 40V14M6 14h36"/><path d="M18 14v14M30 14v14"/><path d="M16 28h16"/>'),
  seguridad: T('<path d="M24 6l15 5v11c0 9-6 16-15 20-9-4-15-11-15-20V11z"/><path d="M17 24l5 5 9-10"/>'),
};

// Devuelve el SVG o una <img> si el cliente puso una ruta. Vacío si no hay dibujo.
function icono(nombre, esc) {
  if (!nombre) return "";
  if (ICONOS[nombre]) return ICONOS[nombre];
  if (/\.(svg|png|webp|jpe?g)$/i.test(nombre)) return `<img src="${esc(nombre)}" alt="" loading="lazy" />`;
  return "";
}

module.exports = { icono, NOMBRES: Object.keys(ICONOS) };
