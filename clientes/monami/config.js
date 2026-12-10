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
};
