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
  // Fiestas: solo paquete completo. mes/día de inicio y cantidad de días; el año se toma de la fecha consultada.
  paquetes: [
    { nombre: "Navidad", mes: 12, dia: 24, dias: 4, precio: 3000000 },
    { nombre: "Año Nuevo", mes: 12, dia: 31, dias: 4, precio: 3000000 },
  ],
  maxPaquete: 20,
  // Último día que se alquila esta temporada (Lauti, 2026-10-28). Se cambia con TEMPORADA_HASTA en Easypanel.
  temporadaHasta: process.env.TEMPORADA_HASTA || "2027-03-31",
  // Descuento por estadía larga: [días mínimos, monto]. Desde el último tramo, `extra.monto` más cada `extra.cada` días.
  descuentos: { tramos: [[3, 50000], [7, 100000], [10, 150000], [15, 200000]], extra: { cada: 5, monto: 50000 } },
};
