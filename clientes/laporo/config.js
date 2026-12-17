// Configuración de la Quinta La Poro. Cada cliente de la agencia tiene su carpeta en clientes/<id>/
// con un config.js como este y un prompt.js. El servidor usa la del cliente que diga la variable CLIENTE
// (por defecto "laporo"). Reglas definidas por Lauti.
module.exports = {
  id: "laporo",
  nombre: "Quinta La Poro",
  // Quién atiende cuando el bot pasa la charla (se nombra en los mensajes a los clientes).
  dueno: "Lauti",
  web: process.env.WEB_URL || "https://quintalaporo.larom.cloud", // para el link al panel en los avisos por mail
  precios: { semana: 350000, finde: 400000 }, // viernes = semana; feriados y puentes = finde
  extraPorPersona: 25000,
  incluidas: { dia: 20, pernocte: 15 },
  maxPernocte: 20,
  maxDia: 30, // tope absoluto para pasar el día, bebés y extras incluidos (Lauti, 2026-11-01)
  maxDias: 62,
  horario: { entrada: 10, salida: 20 },
  // Reservas del panel: seña del 50% (no se devuelve) y depósito de $300.000 en el check-in (Lauti, 2026-10-24).
  reservas: { senaPorcentaje: 50, deposito: 300000, diasParaSena: 2 },
  // Fiestas: solo paquete completo. mes/día de inicio y cantidad de días; el año se toma de la fecha consultada.
  paquetes: [
    // Navidad: hasta 10 personas $2.500.000; de 11 en adelante $2.800.000 (Lauti, 2026-12-10, segunda baja).
    { nombre: "Navidad", mes: 12, dia: 24, dias: 4, precio: 2800000, preciosPorGrupo: [{ hasta: 10, precio: 2500000 }] },
    { nombre: "Año Nuevo", mes: 12, dia: 31, dias: 4, precio: 3000000 },
  ],
  maxPaquete: 20,
  // Último día que se alquila esta temporada (Lauti, 2026-10-28). Se cambia con TEMPORADA_HASTA en Easypanel.
  temporadaHasta: process.env.TEMPORADA_HASTA || "2027-03-31",
  // Descuento por estadía larga: [días mínimos, monto]. Desde el último tramo, `extra.monto` más cada `extra.cada` días.
  descuentos: { tramos: [[3, 50000], [7, 100000], [10, 150000], [15, 200000]], extra: { cada: 5, monto: 50000 } },
  // Lo que sabe el bot de la casa. Son los valores de fábrica: el dueño los cambia en el panel ("Mi alojamiento")
  // y ahí quedan guardados en data/alojamiento.json. Un renglón por dato.
  casa: {
    incluye: [
      "4 habitaciones con ventilador de techo y 4 baños completos con ducha.",
      "No hay aire acondicionado en ningún lado. Todas las habitaciones tienen ventilador de techo. Si preguntan por aire, decilo así de claro y no ofrezcas alternativas que no estén en esta lista.",
      "Quincho con cocina industrial, microondas, heladera, freezer y parrilla. En el quincho también están la mesa de pool, el metegol y el ping pong. También hay una TV con Chromecast (sin cable). No hay sala de juegos aparte ni horno de barro habilitado: no los menciones.",
      "Predio de 2000 m²: pileta de 11 × 5, cancha de fútbol, cancha de vóley, aro de básquet y una casita de madera para los chicos con hamacas y tobogán.",
    ].join("\n"),
    mascotas: "Pet friendly, las mascotas son bienvenidas.",
    fumar: "No se fuma adentro de la casa.",
    reglas: "Música a volumen moderado, los chicos siempre con un adulto en la pileta, la casa se deja igual de limpia que como se recibió.",
    traer: "Hay que traer sábanas y toallas.",
    reserva: "Seña del 50% por transferencia y el resto al ingresar. Se deja un depósito de $300.000 que se devuelve si todo queda bien.",
  },
  faq: [],
  // Web pública (la arma lib/web.js con la plantilla común a todos los clientes). Precios, capacidad, horarios,
  // seña y fechas ocupadas salen solos de "Mi alojamiento" y de las reservas: acá va solo lo propio de la casa.
  // En los textos se puede usar {pernocte}, {dia}, {maxDia}, {maxPernocte}, {entrada}, {salida}, {sena}, {deposito}, {extra}.
  web: {
    // Google Search Console (cuenta de la agencia): etiqueta de verificación, no es secreta.
    googleVerificacion: "dOWcqBYOQEaPP1gczn1kJd00ww1H0NOFlr0XavyDs9I",
    // Colores: acento = botones y días elegidos; suave = fondo; tinta = textos y bloques oscuros.
    tema: { acento: "#5b6641", acentoOscuro: "#454e30", suave: "#f6f5ef", tinta: "#22271c" },
    frase: "Pileta, pasto y parrilla para todo el grupo",
    bajada: "Casa quinta con pileta grande y parque de 2.000 m², en una zona de quintas tranquila. Para pasar el día o quedarse a dormir.",
    descripcion: [
      "Una quinta pensada para grupos grandes: familia, amigos o un cumple. Tiene pileta de 11 × 5, quincho con parrilla y juegos, canchas de fútbol y vóley, y pasto de sobra para estar al sol o a la sombra.",
      "La atienden sus dueños, Ceci y Rodri, que te reciben al llegar.",
    ],
    // Tarjetas con dibujito. Dibujos disponibles (lib/iconos.js): personas, cama, bano, pileta, parrilla, fuego, horno,
    // mascotas, wifi, quincho, juegos, parque, auto, tv, cocina, aire, ventilador, musica, chicos, seguridad.
    // También se puede poner la ruta de una imagen propia; si el nombre no existe, la tarjeta queda sin dibujo.
    incluye: [
      { icono: "personas", texto: "Hasta {pernocte} para dormir, {dia} de día" },
      { icono: "cama", texto: "4 habitaciones" },
      { icono: "bano", texto: "4 baños con ducha" },
      { icono: "pileta", texto: "Pileta de 11 × 5" },
      { icono: "parrilla", texto: "Parrilla" },
      { icono: "quincho", texto: "Quincho con juegos" },
      { icono: "juegos", texto: "Canchas de fútbol y vóley" },
      { icono: "mascotas", texto: "Pet friendly" },
      { icono: "wifi", texto: "Wifi" },
      { icono: "auto", texto: "Estacionamiento adentro" },
    ],
    fotos: [
      { src: "images/hero.jpg", alt: "Pileta de 11 × 5 metros con el quincho atrás" },
      { src: "images/parque.jpg", alt: "Parque con la pileta y los arcos de fútbol al fondo" },
      { src: "images/quincho-ext-2.jpg", alt: "Quincho rodeado de pasto y árboles" },
      { src: "images/pool-pingpong.jpg", alt: "Mesa de pool y ping pong en el quincho" },
      { src: "images/habitacion-1.jpg", alt: "Habitación con tres camas y ventilador de techo" },
      { src: "images/voley.jpg", alt: "Cancha de vóley" },
      { src: "images/cancha-futbol.jpg", alt: "Cancha de fútbol con arcos" },
      { src: "images/quincho-ext-1.jpg", alt: "Quincho visto desde el parque" },
      { src: "images/parrilla.jpg", alt: "Parrilla del quincho" },
      { src: "images/freezer.jpg", alt: "Heladera y freezer del quincho" },
      { src: "images/habitacion-2.jpg", alt: "Habitación con cama matrimonial y placard" },
      { src: "images/habitacion-3.jpg", alt: "Habitación con cama matrimonial y cama individual" },
      { src: "images/bano.jpg", alt: "Baño completo con ducha" },
      { src: "images/parlantes.jpg", alt: "Equipo de música" },
      { src: "images/estacionamiento.jpg", alt: "Estacionamiento dentro del predio y casita de los chicos" },
      { src: "images/detalle.jpg", alt: "Mate de la Quinta La Poro" },
    ],
    videos: [
      { src: "videos/recorrido.mp4", poster: "videos/recorrido.jpg", titulo: "Recorrido en 30 segundos", vertical: true },
      { src: "videos/parque.mp4", poster: "videos/parque.jpg", titulo: "El parque" },
      { src: "videos/quincho-interior.mp4", poster: "videos/quincho-interior.jpg", titulo: "El quincho por dentro", vertical: true },
      { src: "videos/deck-quincho.mp4", poster: "videos/deck-quincho.jpg", titulo: "El deck del quincho", vertical: true },
      { src: "videos/habitacion-suite.mp4", poster: "videos/habitacion-suite.jpg", titulo: "Una de las habitaciones", vertical: true },
    ],
    comodidades: [
      { titulo: "Afuera", subtitulo: "Pileta, pasto y canchas", foto: "images/parque.jpg", items: ["Pileta de 11 × 5 metros", "Parque de 2.000 m²", "Cancha de fútbol con arcos", "Red de vóley y aro de básquet", "Casita de madera para los chicos, con hamacas y tobogán", "Estacionamiento dentro del predio"] },
      { titulo: "Quincho", subtitulo: "El quincho, para comer y jugar", foto: "images/pool-pingpong.jpg", items: ["Parrilla", "Cocina industrial, microondas, heladera y freezer", "Mesa de pool, metegol y ping pong", "TV con Chromecast", "Equipo de música"] },
      { titulo: "La casa", subtitulo: "Para descansar", foto: "images/habitacion-1.jpg", items: ["4 habitaciones con ventilador de techo", "4 baños completos con ducha", "Wifi"] },
    ],
    reglas: [
      { titulo: "Horarios", texto: "Se entra desde las {entrada} h y se sale hasta las {salida} h. Para dormir, el mínimo son 2 días: entrás un día a las {entrada} h y te vas al siguiente a las {salida} h." },
      { titulo: "Cómo se reserva", texto: "La fecha queda tuya con una seña del {sena}% por transferencia. El resto se paga al llegar. La seña no se devuelve." },
      { titulo: "Depósito", texto: "Al llegar se deja un depósito de {deposito}, que se devuelve si la casa queda como la recibieron." },
      { titulo: "Qué traer", texto: "Sábanas y toallas." },
      { titulo: "Invitados y eventos", texto: "Entran solo las personas acordadas en la reserva. Para un cumple o un evento, consultanos antes." },
      { titulo: "Convivencia", texto: "Música a volumen moderado, sobre todo de noche. Los chicos, siempre con un adulto en la pileta. Se fuma solo al aire libre." },
      { titulo: "Mascotas", texto: "Son bienvenidas." },
    ],
    ubicacion: {
      localidad: "Parada Robles", // para Google; la dirección exacta no se publica
      texto: "Zona de quintas, segura y tranquila. La dirección exacta te la pasamos al reservar.",
      mapa: "https://www.google.com/maps?q=-34.3857363,-59.1070159&z=15&output=embed",
      link: "https://maps.app.goo.gl/NPRU7kQhGvFF2T6L8",
    },
    whatsapp: "5491178863485",
    instagram: "https://www.instagram.com/quinta.laporo/",
    facebook: "https://www.facebook.com/marketplace/item/1353972539762945?locale=es_LA",
    verificado: { texto: "Propiedad verificada en Espacio Quintas", url: "https://www.espacioquintas.com.ar/publicacion/la-poro/" },
  },
};
