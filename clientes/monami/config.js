// Configuración de Quinta Mon Ami (primer cliente de la agencia). Datos de la ficha completa del 1/12/2026.
// Precio por día y por la casa entera: no cambia con la cantidad de personas ni con el día de la semana, sí con el mes.
const PRECIO_MES = { 1: 280000, 2: 250000, 3: 230000 };
// Finde largo de Carnaval 2027 (sábado 6 al martes 9 de febrero): tarifa propia por día.
const CARNAVAL = { desde: "2027-02-06", hasta: "2027-02-09", precio: 350000 };
// Semana Santa 2027 (24 al 28 de marzo): precio a definir por los dueños. null = el bot dice que lo consulta.
const SEMANA_SANTA = { desde: "2027-03-24", hasta: "2027-03-28", precio: null };

module.exports = {
  id: "monami",
  nombre: "Quinta Mon Ami",
  dueno: "Nico", // A CONFIRMAR con Lauti: cómo se llama quien atiende cuando el bot pasa la charla
  soloPernocte: true, // mínimo 1 noche (2 días)
  precios: { semana: null, finde: null }, // no se usan: manda precioDia
  precioDia(fecha) {
    if (fecha >= CARNAVAL.desde && fecha <= CARNAVAL.hasta) return CARNAVAL.precio;
    if (fecha >= SEMANA_SANTA.desde && fecha <= SEMANA_SANTA.hasta) return SEMANA_SANTA.precio;
    return PRECIO_MES[Number(fecha.slice(5, 7))] ?? null; // otros meses: sin precio cargado todavía
  },
  notaPrecios: "El precio es por día y por la casa entera, igual cualquier día de la semana y sin importar cuántos sean " +
    "(hasta 12 personas en total, contando bebés). Incluye artículos de limpieza y la luz de la estadía.",
  extraPorPersona: 0,
  incluidas: { dia: 12, pernocte: 12 },
  maxPernocte: 12,
  maxDia: 12,
  maxDias: 62,
  horario: { entrada: 9, salida: 20 }, // check-in de 9 a 10 h, check-out de 19 a 20 h
  paquetes: [],
  maxPaquete: 12,
  // Diciembre 2026 está completo y desde abril todavía no hay precios: se alquila de enero a marzo de 2027.
  temporadaHasta: process.env.TEMPORADA_HASTA || "2027-03-31",
  descuentos: { tramos: [] },
};
