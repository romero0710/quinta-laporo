// Reglas de precio y disponibilidad. Los números salen de clientes/<id>/config.js (por defecto, Quinta La Poro).
//   - Sábado y domingo: precio de fin de semana. Viernes cuenta como día de semana.
//   - Feriados y puentes (lib/feriados.js): precio de feriado si el dueño lo cargó; si no, como fin de semana.
//   - Pasar el día: incluye hasta 20 personas; cada persona extra paga EXTRA_POR_PERSONA por día; más de 30 no se permite.
//   - Pernocte: mínimo 2 días seguidos (entra el día 1 a las 10 h y sale el día 2 a las 20 h); no se alquila una sola noche.
//     Incluye hasta 15 personas; de 16 a 20 cada extra paga EXTRA_POR_PERSONA por día; más de 20 no se permite.
//   - Fiestas: Navidad (24 al 27 de dic.) y Año Nuevo (31 de dic. al 3 de ene.) se alquilan solo como paquete completo
//     a precio fijo, hasta 20 personas. Incluye 15 para dormir; de 16 a 20 los que duermen pagan EXTRA_POR_PERSONA por día
//     y los que solo pasan el día no pagan extra. Los días que se sumen fuera del paquete se cobran normal.
//   - Menores de 3 años no pagan el extra por persona (sí cuentan para el máximo).
//   - Estadías largas: según el total de días de la estadía se descuenta un monto fijo (ver descuentoPorDias),
//     solo sobre los días que se cobran normal; el precio de los paquetes de fiestas no cambia.
const CLIENTE = require("./cliente");
const alojamiento = require("./alojamiento");
const feriados = require("./feriados");
// Precios, capacidad y horario los puede cambiar el dueño desde el panel ("Mi alojamiento"):
// se leen en cada consulta, nunca quedan fijos al arrancar.
const MAX_DIAS = CLIENTE.maxDias;
const PAQUETES = CLIENTE.paquetes || [];
const MAX_PAQUETE = CLIENTE.maxPaquete;
const TEMPORADA_HASTA = CLIENTE.temporadaHasta || "";
// Monto fijo según el total de días (tramos de la configuración del cliente).
function descuentoPorDias(dias) {
  const { tramos = [], extra } = CLIENTE.descuentos || {};
  let monto = 0;
  for (const [desde, m] of tramos) if (dias >= desde) monto = m;
  const ultimo = tramos[tramos.length - 1];
  if (extra && ultimo && dias >= ultimo[0]) monto += Math.floor((dias - ultimo[0]) / extra.cada) * extra.monto;
  return monto;
}
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseFecha(str) {
  if (!FECHA_RE.test(str || "")) return null;
  const d = new Date(str + "T00:00:00Z");
  return isNaN(d) || d.toISOString().slice(0, 10) !== str ? null : d;
}

const iso = (d) => d.toISOString().slice(0, 10);

// Paquete de fiestas al que pertenece una fecha (o null), con sus fechas de inicio y fin.
function paqueteDe(d) {
  for (const p of PAQUETES) {
    for (const anio of [d.getUTCFullYear() - 1, d.getUTCFullYear()]) {
      const inicio = new Date(Date.UTC(anio, p.mes - 1, p.dia));
      const fin = new Date(inicio.getTime() + (p.dias - 1) * 86400000);
      if (d >= inicio && d <= fin) return { ...p, inicio, fin };
    }
  }
  return null;
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const plata = (n) => "$" + n.toLocaleString("es-AR");
// Texto de la nota sobre los paquetes de fiestas, armado con la configuración del cliente.
function notaPaquetes({ INCLUIDAS, EXTRA_POR_PERSONA }) {
  const fechaTexto = (mes, dia) => `${dia} de ${MESES[mes - 1]}`;
  const finDe = (p) => {
    const f = new Date(Date.UTC(2001, p.mes - 1, p.dia + p.dias - 1));
    return fechaTexto(f.getUTCMonth() + 1, f.getUTCDate());
  };
  const lista = PAQUETES.map((p) => {
    const ini = fechaTexto(p.mes, p.dia);
    const fin = finDe(p);
    const mismoMes = ini.split(" de ")[1] === fin.split(" de ")[1];
    return `${p.nombre} (del ${mismoMes ? p.dia : ini} al ${fin})`;
  });
  const unir = (xs) => (xs.length > 1 ? xs.slice(0, -1).join(", ") + " y " + xs[xs.length - 1] : xs[0]);
  const dias = [...new Set(PAQUETES.map((p) => p.dias))];
  const precios = [...new Set(PAQUETES.flatMap((p) => [p.precio, ...(p.preciosPorGrupo || []).map((t) => t.precio)]))];
  return `${unir(lista)} se alquilan solo como paquete completo${dias.length === 1 ? ` de ${dias[0]} días` : ""}` +
    `${precios.length === 1 ? ` a ${plata(precios[0])}` : ""}, para hasta ${MAX_PAQUETE} personas: incluye ${INCLUIDAS.pernocte} durmiendo, ` +
    `los que duermen de la ${INCLUIDAS.pernocte + 1} a la ${MAX_PAQUETE} pagan ${plata(EXTRA_POR_PERSONA)} por día cada uno y los que solo pasan el día no pagan extra; ` +
    "no se alquilan días sueltos de esas fechas. Los días que se agreguen antes o después del paquete se cobran normal, según su tipo.";
}

// Precio de un paquete según el tamaño del grupo (todas las personas, también las que vienen de día).
// preciosPorGrupo: [{ hasta, precio }] opcional; sin personas o por encima de todos los tramos vale `precio`.
function precioPaquete(p, personas) {
  const tramo = personas && (p.preciosPorGrupo || []).filter((t) => personas <= t.hasta).sort((a, b) => a.hasta - b.hasta)[0];
  return tramo ? tramo.precio : p.precio;
}

// Devuelve { ok: true, ... } o { ok: false, error }
function calcularDisponibilidad({ desde: desdeStr, hasta: hastaStr, personas: personasIn, duermen: duermenIn, menores3: menores3In, pernocte = false, ocupadas = [] }) {
  const A = alojamiento.leer();
  const PRECIOS = A.precios;
  const EXTRA_POR_PERSONA = A.extraPorPersona;
  const INCLUIDAS = A.incluidas;
  const MAX_PERNOCTE = A.maxPernocte;
  const MAX_DIA = A.maxDia;
  const HORARIO = A.horario;
  const FERIADOS = feriados.combinar(A.feriados);
  if (CLIENTE.soloPernocte) pernocte = true; // quintas que no se alquilan para pasar el día
  let desde = parseFecha(desdeStr);
  let hasta = hastaStr ? parseFecha(hastaStr) : desde;
  if (!desde || !hasta) {
    return { ok: false, error: "Usá desde=AAAA-MM-DD y opcionalmente hasta=AAAA-MM-DD" };
  }
  // Para dormir se cobran como mínimo 2 días: el de entrada y el de salida.
  if (pernocte && hasta <= desde) hasta = new Date(desde.getTime() + 86400000);
  // Si el rango toca un paquete de fiestas, se extiende para cubrirlo completo.
  let ajustado = false;
  const pDesde = paqueteDe(desde);
  if (pDesde && pDesde.inicio < desde) { desde = pDesde.inicio; ajustado = true; }
  const pHasta = paqueteDe(hasta);
  if (pHasta && pHasta.fin > hasta) { hasta = pHasta.fin; ajustado = true; }
  const finTemporada = parseFecha(TEMPORADA_HASTA);
  if (finTemporada && hasta > finTemporada) {
    const [a, m, d] = TEMPORADA_HASTA.split("-");
    return { ok: false, fuera_de_temporada: true, error: `Por ahora solo se alquila hasta el ${d}/${m}/${a}. Fechas posteriores todavía no se toman.` };
  }
  const dias = Math.round((hasta - desde) / 86400000) + 1;
  if (dias < 1 || dias > MAX_DIAS) {
    return { ok: false, error: `El rango tiene que ser de 1 a ${MAX_DIAS} días` };
  }

  let personas = null;
  if (personasIn !== undefined && personasIn !== null && personasIn !== "") {
    personas = Number(personasIn);
    if (!Number.isInteger(personas) || personas < 1) {
      return { ok: false, error: "personas tiene que ser un número entero mayor a 0" };
    }
    if (!pernocte && personas > MAX_DIA) {
      return { ok: false, supera_maximo: true, error: `Para pasar el día el máximo es de ${MAX_DIA} personas en total, contando bebés` };
    }
    if (pernocte && personas > MAX_DIA) {
      return { ok: false, supera_maximo: true, error: MAX_DIA === MAX_PERNOCTE ? `El máximo es de ${MAX_DIA} personas en total, contando bebés` : `El máximo es de ${MAX_DIA} personas en total contando bebés, y para dormir ${MAX_PERNOCTE}` };
    }
  }
  const leerOpcional = (v, nombre) => {
    if (v === undefined || v === null || v === "") return { valor: null };
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || (personas && n > personas)) {
      return { error: `${nombre} tiene que ser un número entero entre 0 y la cantidad de personas` };
    }
    return { valor: n };
  };
  const duermenR = leerOpcional(duermenIn, "duermen");
  const menores3R = leerOpcional(menores3In, "menores3");
  if (duermenR.error || menores3R.error) return { ok: false, error: duermenR.error || menores3R.error };
  const menores3 = menores3R.valor || 0;
  // Con pernocte, si no se indica cuántos duermen, se asume que duermen todos.
  if (pernocte && personas && (duermenR.valor ?? personas) > MAX_PERNOCTE) {
    return { ok: false, error: `Para dormir el máximo es de ${MAX_PERNOCTE} personas (en total, contando los que vienen de día, hasta ${MAX_DIA}). Si algunos vienen solo de día, pasá cuántos duermen en duermen.` };
  }

  const ocupadasSet = new Set(ocupadas);
  const paquetes = [];
  for (let i = 0; i < dias; i++) {
    const p = paqueteDe(new Date(desde.getTime() + i * 86400000));
    if (p && !paquetes.some((q) => q.desde === iso(p.inicio))) {
      const fechas = Array.from({ length: p.dias }, (_, j) => iso(new Date(p.inicio.getTime() + j * 86400000)));
      paquetes.push({
        nombre: p.nombre,
        desde: fechas[0],
        hasta: fechas[fechas.length - 1],
        precio: precioPaquete(p, personas),
        ...(p.preciosPorGrupo && !personas ? { precios_por_grupo: p.preciosPorGrupo.map((t) => `hasta ${t.hasta} personas ${plata(t.precio)}`).concat(`más de ${Math.max(...p.preciosPorGrupo.map((t) => t.hasta))} ${plata(p.precio)}`).join("; ") } : {}),
        disponible: fechas.every((f) => !ocupadasSet.has(f)),
      });
    }
  }
  // Las fiestas siempre son con pernocte.
  if (paquetes.length) pernocte = true;
  if (paquetes.length && personas && personas > MAX_PAQUETE) {
    return { ok: false, error: `En ${PAQUETES.map((p) => p.nombre).join(" y ")} el máximo es de ${MAX_PAQUETE} personas` + (MAX_PAQUETE > INCLUIDAS.pernocte ? ` (hasta ${INCLUIDAS.pernocte} para dormir)` : "") };
  }

  const incluidas = pernocte ? INCLUIDAS.pernocte : INCLUIDAS.dia;
  // En el paquete solo pagan extra los que duermen (si no se indica, se asume que duermen todos).
  const duermen = duermenR.valor ?? personas;
  // Pernocte con gente que viene solo de día (Lauti, 2026-11-23): cada día se cobra el extra por lo que pase
  // de 20 presentes o de 15 durmiendo, lo que dé más. Ej.: 30 personas, 15 duermen -> 10 extras por día.
  const mixto = pernocte && personas && duermen < personas;
  const extras = !personas ? 0 : mixto
    ? Math.max(0, personas - menores3 - INCLUIDAS.dia, duermen - menores3 - INCLUIDAS.pernocte)
    : Math.max(0, personas - menores3 - incluidas);
  const extrasPaquete = personas ? Math.max(0, duermen - menores3 - INCLUIDAS.pernocte) : 0;

  const resultado = [];
  for (let i = 0; i < dias; i++) {
    const d = new Date(desde.getTime() + i * 86400000);
    const fecha = iso(d);
    const paquete = paqueteDe(d);
    if (paquete) {
      // El precio del paquete se cuenta una sola vez en `paquetes`, no por día.
      const dia = { fecha, disponible: !ocupadasSet.has(fecha), tipo: `paquete ${paquete.nombre}`, precio: 0 };
      if (personas) {
        const adicional = extrasPaquete * EXTRA_POR_PERSONA;
        Object.assign(dia, { personas_extra: extrasPaquete, adicional, total: adicional });
      }
      resultado.push(dia);
      continue;
    }
    const feriado = FERIADOS[fecha] || null;
    const finde = d.getUTCDay() === 0 || d.getUTCDay() === 6;
    // Con precioDia (por ejemplo, precio según el mes) manda eso; si no, semana/finde (feriado = finde).
    const comun = CLIENTE.precioDia ? CLIENTE.precioDia(fecha, { finde, feriado }) : finde || feriado ? PRECIOS.finde : PRECIOS.semana;
    // Feriados y puentes: si el dueño cargó un precio de feriado, va ese, salvo en fechas que todavía no tienen precio.
    const base = feriado && PRECIOS.feriado != null && comun != null ? PRECIOS.feriado : comun;
    // Sin precio pero ocupada (por ejemplo, un mes que ya está completo): se informa como no disponible.
    if ((base === null || base === undefined) && ocupadasSet.has(fecha)) {
      resultado.push({ fecha, disponible: false, tipo: "ocupado", precio: 0, ...(personas ? { personas_extra: 0, adicional: 0, total: 0 } : {}) });
      continue;
    }
    if (base === null || base === undefined) {
      const [a, m, dd] = fecha.split("-");
      return { ok: false, sin_precio: true, error: `Para el ${dd}/${m}/${a} todavía no hay precio cargado: decí que lo consultás con ${CLIENTE.dueno} y usá avisar_a_lauti.` };
    }
    const dia = {
      fecha,
      disponible: !ocupadasSet.has(fecha),
      tipo: feriado ? "feriado" : finde ? "fin de semana" : "día de semana",
      precio: base,
    };
    if (feriado) dia.feriado = feriado;
    if (personas) {
      dia.personas_extra = extras;
      dia.adicional = extras * EXTRA_POR_PERSONA;
      dia.total = base + dia.adicional;
    }
    resultado.push(dia);
  }

  const respuesta = { ok: true, pernocte, dias: resultado };
  // El descuento nunca supera lo que se cobra por los días normales (sin paquete).
  const subtotalNormal = resultado.filter((d) => !d.tipo.startsWith("paquete")).reduce((sum, d) => sum + (d.total ?? d.precio), 0);
  const descuento = Math.min(descuentoPorDias(dias), subtotalNormal);
  if (descuento) respuesta.descuento = { dias, monto: descuento };
  if (paquetes.length) respuesta.paquetes = paquetes;
  if (ajustado) respuesta.rango_ajustado = { desde: iso(desde), hasta: iso(hasta) };
  if (personas) {
    respuesta.personas = personas;
    respuesta.personas_incluidas = incluidas;
    if (menores3) respuesta.menores3 = menores3;
    if (paquetes.length || mixto) respuesta.duermen = duermen;
    respuesta.total = resultado.reduce((sum, d) => sum + d.total, 0) + paquetes.reduce((sum, p) => sum + p.precio, 0) - descuento;
    respuesta.todos_disponibles = resultado.every((d) => d.disponible);
  }
  respuesta.nota = (CLIENTE.notaPrecios ||
    `Pasar el día incluye hasta ${INCLUIDAS.dia} personas y dormir hasta ${INCLUIDAS.pernocte}; ` +
    `cada persona extra suma $${EXTRA_POR_PERSONA.toLocaleString("es-AR")} por día (para dormir, máximo ${MAX_PERNOCTE}). ` +
    "Menores de 3 años no pagan el extra. " +
    (PRECIOS.feriado != null ? `Feriados y días puente: $${PRECIOS.feriado.toLocaleString("es-AR")} por día.` : "Feriados se cobran como fin de semana.")) +
    ` Ingreso desde las ${HORARIO.entrada} h, salida hasta las ${HORARIO.salida} h.` +
    (paquetes.length ? " " + (CLIENTE.notaPaquetes || notaPaquetes({ INCLUIDAS, EXTRA_POR_PERSONA })) : "") +
    (descuento ? ` Por ser una estadía de ${dias} días se descuentan $${descuento.toLocaleString("es-AR")} del precio de los días que no son paquete de fiestas (ya restados del total).` : "") +
    (ajustado ? " La consulta tocaba solo parte de un paquete de fiestas, así que se cotizó el paquete completo." : "") +
    (mixto && !paquetes.length ? ` Duermen ${duermen} y el resto viene solo de día: cada día se cobra el extra por las personas que pasan de ${INCLUIDAS.dia} en total (o de ${INCLUIDAS.pernocte} durmiendo, lo que dé más). Se asume que los que vienen de día están todos los días; si vienen un solo día, avisale a ${CLIENTE.dueno} para ajustar.` : "") +
    (pernocte ? ` Para dormir se alquila mínimo 2 días: entrada el primer día a las ${HORARIO.entrada} h y salida el último día a las ${HORARIO.salida} h; cada día se cobra según su tipo. No se alquila una sola noche.` : "");
  return respuesta;
}

// Calendario de la web: precio de cada día de un mes, si está ocupado y si es parte de un paquete de fiestas.
// No falla por días sin precio o fuera de temporada: los marca, para que la web los muestre como no disponibles.
function calendarioMes(mesStr, ocupadas = [], hoyStr = iso(new Date())) {
  if (!/^\d{4}-\d{2}$/.test(mesStr || "")) return { ok: false, error: "Usá mes=AAAA-MM" };
  const [anio, mes] = mesStr.split("-").map(Number);
  if (mes < 1 || mes > 12) return { ok: false, error: "Usá mes=AAAA-MM" };
  const A = alojamiento.leer();
  const FERIADOS = feriados.combinar(A.feriados);
  const ocupadasSet = new Set(ocupadas);
  const enDias = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  const dias = [];
  for (let n = 1; n <= enDias; n++) {
    const d = new Date(Date.UTC(anio, mes - 1, n));
    const fecha = iso(d);
    const dia = { fecha };
    if (fecha < hoyStr) dia.pasado = true;
    if (TEMPORADA_HASTA && fecha > TEMPORADA_HASTA) dia.fuera = true;
    if (ocupadasSet.has(fecha)) dia.ocupado = true;
    const p = paqueteDe(d);
    if (p) {
      dia.paquete = p.nombre;
    } else {
      const feriado = FERIADOS[fecha] || null;
      const finde = d.getUTCDay() === 0 || d.getUTCDay() === 6;
      const comun = CLIENTE.precioDia ? CLIENTE.precioDia(fecha, { finde, feriado }) : finde || feriado ? A.precios.finde : A.precios.semana;
      const precio = feriado && A.precios.feriado != null && comun != null ? A.precios.feriado : comun;
      if (precio == null) dia.sinPrecio = true;
      else dia.precio = precio;
      if (feriado) dia.feriado = feriado;
    }
    dias.push(dia);
  }
  return { ok: true, mes: mesStr, dias };
}

module.exports = { calcularDisponibilidad, calendarioMes, precioPaquete, descuentoPorDias, TEMPORADA_HASTA, CLIENTE };
// Valores actuales (con lo que cargó el dueño en el panel).
Object.defineProperties(module.exports, {
  PRECIOS: { enumerable: true, get: () => alojamiento.leer().precios },
  INCLUIDAS: { enumerable: true, get: () => alojamiento.leer().incluidas },
});
