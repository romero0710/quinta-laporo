// Configuración de Quinta Mon Ami (primer cliente de la agencia). Datos de la ficha completa del 1/12/2026.
// Precio por día y por la casa entera: no cambia con la cantidad de personas ni con el día de la semana, sí con el mes.
const PRECIO_MES = { 1: 280000, 2: 250000, 3: 230000 };
// Semana Santa 2027 (24 al 28 de marzo): precio a definir por los dueños. null = el bot dice que lo consulta.
const SEMANA_SANTA = { desde: "2027-03-24", hasta: "2027-03-28", precio: null };

module.exports = {
  id: "monami",
  nombre: "Quinta Mon Ami",
  dueno: "Dario", // quien atiende cuando el bot pasa la charla
  web: process.env.WEB_URL || "https://larom-monami.0ptqum.easypanel.host", // web propia (fotos, video, calendario)
  soloPernocte: true, // mínimo 1 noche (2 días)
  precios: { semana: null, finde: null }, // no se usan: manda precioDia
  precioDia(fecha) {
    if (fecha >= SEMANA_SANTA.desde && fecha <= SEMANA_SANTA.hasta) return SEMANA_SANTA.precio;
    return PRECIO_MES[Number(fecha.slice(5, 7))] ?? null; // otros meses: sin precio cargado todavía
  },
  notaPrecios: "El precio es por día y por la casa entera, igual cualquier día de la semana, para hasta 12 personas " +
    "en total (contando bebés). No digas que incluye limpieza ni luz: la casa se devuelve en las mismas condiciones en que se recibió.",
  extraPorPersona: 0,
  incluidas: { dia: 12, pernocte: 12 },
  maxPernocte: 12,
  maxDia: 12,
  maxDias: 62,
  horario: { entrada: 9, salida: 20 }, // check-in de 9 a 10 h, check-out de 19 a 20 h
  // Reservas del panel: seña del 50% y depósito de $300.000 en el check-in, se devuelve a las 48 h (prompt de Mon Ami).
  reservas: { senaPorcentaje: 50, deposito: 300000, diasParaSena: 2, devolverDepositoHoras: 48 },
  // Finde largo de Carnaval 2027 (sábado 6 al martes 9 de febrero): solo completo, $350.000 por día = $1.400.000.
  paquetes: [{ nombre: "Carnaval", mes: 2, dia: 6, dias: 4, precio: 1400000 }],
  maxPaquete: 12,
  notaPaquetes: "El finde largo de Carnaval (del 6 al 9 de febrero) se alquila solo completo: 4 días a $350.000 por día, " +
    "$1.400.000 en total, para hasta 12 personas. No se alquilan días sueltos de esas fechas; los días que se agreguen " +
    "antes o después se cobran normal.",
  // Diciembre 2026 está completo y desde abril todavía no hay precios: se alquila de enero a marzo de 2027.
  temporadaHasta: process.env.TEMPORADA_HASTA || "2027-03-31",
  descuentos: { tramos: [] },
  // Textos de "Mi alojamiento" en el panel (Dario los puede editar). Son los mismos datos que ya tiene el prompt.
  casa: {
    incluye: [
      "Casa entera para hasta 12 personas, en un lote de 1.500 m² con parque.",
      "4 habitaciones, cada una con 1 cama matrimonial y 1 cama individual, ventilador de techo y estantes para la ropa. No hay aire acondicionado.",
      "2 baños completos (inodoro, bidet, ducha y lavamanos).",
      "Cocina comedor integrada y equipada: cocina industrial, heladera con freezer y freezer de pozo.",
      "Pileta de 9,50 × 3,50 con playa húmeda, de 1,20 a 1,90 m (no climatizada). Deck exterior con sillones, mesa y bancos. Parrilla.",
      "Wifi, TV LED de 40\" y cochera para 2 o 3 autos.",
    ].join("\n"),
    mascotas: "Pet friendly: las mascotas son bienvenidas, siempre que no manchen las paredes ni dejen residuos dentro de la casa.",
    fumar: "No se puede fumar adentro de la casa.",
    reglas: "No se alquila para eventos, fiestas ni cumpleaños. La casa se devuelve en las mismas condiciones en que se recibió. No hay reglas de ruido ni horarios internos.",
    traer: "Ropa de cama (sábanas, almohadas, frazadas), toallas y toallones, comida, bebida y artículos de higiene personal.",
    reserva: "Seña del 50% para bloquear la fecha y el otro 50% al llegar. Depósito de $300.000 en el check-in, en efectivo o por transferencia; se devuelve entero si a las 48 h la casa está en las mismas condiciones en que se recibió.",
  },
  faq: [],
  // Web pública (plantilla común, lib/web.js). Ver la explicación en clientes/laporo/config.js.
  web: {
    // Google Search Console (cuenta de la agencia): etiqueta de verificación, no es secreta.
    googleVerificacion: "dOWcqBYOQEaPP1gczn1kJd00ww1H0NOFlr0XavyDs9I",
    tema: { acento: "#a85f1c", acentoOscuro: "#874a12", suave: "#f2efe4", tinta: "#1f3a2c" },
    frase: "Tu casa en el verde, a una hora de CABA",
    bajada: "Casa quinta entera para hasta 12 personas en Parada Robles, Exaltación de la Cruz. A una hora de CABA y de zona oeste.",
    descripcion: [
      "Una casa cómoda y nueva, con pileta con playa húmeda, deck a la sombra y parrilla. Se alquila entera, por fin de semana, semana o quincena.",
      "Está en un barrio semiprivado y residencial. Saliendo del barrio hay supermercados, verdulerías y una plaza para los chicos.",
    ],
    // Tarjetas con dibujito (ver la lista de dibujos en clientes/laporo/config.js).
    incluye: [
      { icono: "personas", texto: "Hasta {maxPernocte} personas" },
      { icono: "cama", texto: "4 habitaciones" },
      { icono: "bano", texto: "2 baños completos" },
      { icono: "pileta", texto: "Pileta con playa húmeda" },
      { icono: "parrilla", texto: "Parrilla" },
      { icono: "cocina", texto: "Cocina equipada" },
      { icono: "mascotas", texto: "Pet friendly" },
      { icono: "wifi", texto: "Wifi y TV" },
      { icono: "auto", texto: "Cochera para 2 o 3 autos" },
      { icono: "parque", texto: "Lote de 1.500 m²" },
    ],
    fotos: [
      { src: "images/pileta.jpg", alt: "Sillones junto a la pileta" },
      { src: "images/hero.jpg", alt: "La casa, el parque y la pileta" },
      { src: "images/deck-noche.jpg", alt: "Deck iluminado de noche" },
      { src: "images/living.jpg", alt: "Living comedor con TV" },
      { src: "images/cocina.jpg", alt: "Cocina equipada con cocina industrial" },
      { src: "images/parque.jpg", alt: "La pileta al atardecer" },
      { src: "images/habitacion-1.jpg", alt: "Habitación con cama matrimonial y cama individual" },
      { src: "images/habitacion-2.jpg", alt: "Habitación con cama matrimonial y cama individual" },
      { src: "images/habitacion-3.jpg", alt: "Habitación con cama matrimonial y cama individual" },
      { src: "images/habitacion-4.jpg", alt: "Habitación con cama matrimonial y cama individual" },
      { src: "images/bano.jpg", alt: "Baño completo" },
    ],
    videos: [{ src: "videos/recorrido.mp4", poster: "videos/recorrido.jpg", titulo: "Recorrido por la casa", vertical: true }],
    comodidades: [
      { titulo: "Afuera", subtitulo: "Pileta, deck y parrilla", foto: "images/pileta.jpg", items: ["Pileta de 9,50 × 3,50 con playa húmeda, de 1,20 a 1,90 m", "Deck con sillones, mesa y bancos", "Parrilla", "Parque en un lote de 1.500 m²", "Cochera para 2 o 3 autos"] },
      { titulo: "La casa", subtitulo: "Cómoda y nueva", foto: "images/living.jpg", items: ["4 habitaciones, cada una con cama matrimonial y cama individual", "Ventilador de techo en todas", "2 baños completos", "Cocina comedor con cocina industrial, heladera con freezer y freezer de pozo", "Wifi y TV LED de 40\""] },
    ],
    reglas: [
      { titulo: "Horarios", texto: "Ingreso de 9 a 10 h y salida de 19 a 20 h. Mínimo 1 noche (2 días)." },
      { titulo: "Cómo se reserva", texto: "Con una seña del {sena}% la fecha queda bloqueada a tu nombre. El resto se paga al llegar." },
      { titulo: "Depósito", texto: "Al hacer el check-in se deja un depósito de {deposito}, en efectivo o por transferencia. Si a las 48 h la casa está como se recibió, se devuelve entero." },
      { titulo: "Qué traer", texto: "Sábanas, almohadas, frazadas, toallas y toallones." },
      { titulo: "Sin eventos", texto: "No se alquila para fiestas, eventos ni cumpleaños." },
      { titulo: "Mascotas", texto: "Son bienvenidas, sin manchas en las paredes ni residuos dentro de la casa." },
    ],
    ubicacion: {
      localidad: "Parada Robles", // para Google; la dirección exacta no se publica
      texto: "Barrio Parque Parada Robles, Exaltación de la Cruz, zona norte. A una hora de CABA y de zona oeste.",
      link: "https://maps.app.goo.gl/eBwRsNeEfQD8yKqM8",
    },
    whatsapp: "5491165087627",
    instagram: "https://www.instagram.com/quintamonami_/",
  },
};
