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
  // Finde largo de Carnaval 2027 (sábado 6 al martes 9 de febrero): solo completo, $350.000 por día = $1.400.000.
  paquetes: [{ nombre: "Carnaval", mes: 2, dia: 6, dias: 4, precio: 1400000 }],
  maxPaquete: 12,
  notaPaquetes: "El finde largo de Carnaval (del 6 al 9 de febrero) se alquila solo completo: 4 días a $350.000 por día, " +
    "$1.400.000 en total, para hasta 12 personas. No se alquilan días sueltos de esas fechas; los días que se agreguen " +
    "antes o después se cobran normal.",
  // Diciembre 2026 está completo y desde abril todavía no hay precios: se alquila de enero a marzo de 2027.
  temporadaHasta: process.env.TEMPORADA_HASTA || "2027-03-31",
  descuentos: { tramos: [] },
};
