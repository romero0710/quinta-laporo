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
};
