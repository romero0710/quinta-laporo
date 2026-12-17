// "Resumen del mes" del panel: cuánto trabajó el bot y cuántas reservas salieron, por canal y por anuncio.
// Se calcula al vuelo con las charlas (data/bot/conversaciones) y los avisos (data/bot/avisos.json).
//
// Definiciones (se muestran también en el panel):
//   conversaciones   charlas en las que el cliente escribió al menos una vez en el mes
//   fuera de horario charlas con algún mensaje del cliente entre las 22 y las 8 (hora de Argentina)
//   curiosos         charlas del mes sin ningún aviso al dueño en el mes
//   calificados      charlas con aviso de "reservar" o "visitar" en el mes
//   intervino        charlas en las que el dueño escribió a mano en el mes (el bot se pausó)
//   cotizado         suma de lo cotizado en avisos de "reservar" (el último de cada charla)
//   confirmadas      avisos de "reservar" del mes que el dueño marcó como confirmados
const fs = require("fs");
const path = require("path");
const agente = require("./agente");

const TZ = "America/Argentina/Buenos_Aires";
const MOTIVOS_DUENO = ["reservar", "visitar", "descuento", "consulta", "queja"]; // los que piden al dueño (no los automáticos)
const CANALES = { ig_: "Instagram", fb_: "Messenger" };
const MES_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

const fmtMes = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" });
const fmtHora = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" });
const mesDe = (ts) => (ts ? fmtMes.format(new Date(ts)).slice(0, 7) : null);
const horaDe = (ts) => Number(fmtHora.format(new Date(ts)));
const fmtDia = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric" });
const diaDe = (ts) => Number(fmtDia.format(new Date(ts)));
const canalDe = (id) => CANALES[String(id).slice(0, 3)] || "WhatsApp";

function mesAnterior(mes) {
  const [a, m] = mes.split("-").map(Number);
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
}

function mesActual() {
  return mesDe(new Date().toISOString());
}

function leerConversaciones() {
  let archivos = [];
  try {
    archivos = fs.readdirSync(agente.CONV_DIR).filter((f) => f.endsWith(".json"));
  } catch (e) {
    return [];
  }
  return archivos.map((f) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(agente.CONV_DIR, f), "utf8"));
    } catch (e) {
      return null;
    }
  }).filter((c) => c && c.waId && Array.isArray(c.turnos));
}

// Clave y nombre del anuncio para agrupar. Las charlas sin anuncio van juntas.
function anuncioDe(origen) {
  if (!origen) return { clave: "-", nombre: "Sin anuncio (orgánico)", id: null };
  const clave = origen.id || origen.titulo || "anuncio";
  const tipo = origen.tipo === "publicacion" ? "Posteo" : "Anuncio";
  return { clave, nombre: origen.titulo ? `${tipo}: ${origen.titulo}` : `${tipo} ${origen.id || ""}`.trim(), id: origen.id || null };
}

// hastaDia: cuenta solo hasta ese día del mes (para comparar un mes en curso con los mismos días del anterior).
function calcularMes(mes, convs, avisos, hastaDia = null) {
  const enMes = (ts) => Boolean(ts) && mesDe(ts) === mes && (!hastaDia || diaDe(ts) <= hastaDia);
  const avisosMes = avisos.filter((a) => enMes(a.fecha));
  const avisosPorConv = new Map();
  for (const a of avisosMes) {
    if (!avisosPorConv.has(a.waId)) avisosPorConv.set(a.waId, []);
    avisosPorConv.get(a.waId).push(a);
  }

  const porCanal = { WhatsApp: 0, Instagram: 0, Messenger: 0 };
  const anuncios = new Map();
  const r = {
    mes,
    hasta_dia: hastaDia,
    conversaciones: 0,
    por_canal: porCanal,
    fuera_de_horario: 0,
    curiosos: 0,
    calificados: 0,
    intervino: 0,
    avisos: Object.fromEntries(MOTIVOS_DUENO.map((m) => [m, 0])),
    reservas: { total: 0, pendientes: 0, confirmadas: 0, caidas: 0 },
    cotizado: 0,
    confirmado_monto: 0,
  };
  for (const a of avisosMes) if (a.motivo in r.avisos) r.avisos[a.motivo]++;

  // Reservas: una por charla (la última), para no contar dos veces si el bot avisó dos veces.
  const reservaPorConv = new Map();
  for (const a of avisosMes.filter((x) => x.motivo === "reservar")) {
    const previa = reservaPorConv.get(a.waId);
    // Si alguna quedó confirmada, esa manda; si no, la más nueva.
    if (!previa || previa.estado !== "confirmada" || a.estado === "confirmada") reservaPorConv.set(a.waId, a);
  }
  for (const a of reservaPorConv.values()) {
    const monto = a.monto ?? agente.montoDelResumen(a.resumen) ?? 0;
    r.reservas.total++;
    r.cotizado += monto;
    if (a.estado === "confirmada") {
      r.reservas.confirmadas++;
      r.confirmado_monto += monto;
    } else if (a.estado === "caida") r.reservas.caidas++;
    else r.reservas.pendientes++;
  }

  const idsDelMes = new Set();
  for (const c of convs) {
    const delCliente = c.turnos.filter((t) => t.role === "user" && enMes(t.ts));
    if (!delCliente.length) continue;
    idsDelMes.add(c.waId);
    r.conversaciones++;
    porCanal[canalDe(c.waId)]++;
    if (delCliente.some((t) => { const h = horaDe(t.ts); return h >= 22 || h < 8; })) r.fuera_de_horario++;
    if (c.turnos.some((t) => t.de === "lauti" && enMes(t.ts))) r.intervino++;

    const suyos = (avisosPorConv.get(c.waId) || []).filter((a) => MOTIVOS_DUENO.includes(a.motivo));
    if (!suyos.length) r.curiosos++;
    const calificado = suyos.some((a) => a.motivo === "reservar" || a.motivo === "visitar");
    if (calificado) r.calificados++;

    const reserva = reservaPorConv.get(c.waId);
    const ad = anuncioDe(c.origen || reserva?.origen);
    const fila = anuncios.get(ad.clave) || { nombre: ad.nombre, id: ad.id, consultas: 0, calificados: 0, reservas: 0, confirmadas: 0, confirmado_monto: 0 };
    fila.consultas++;
    if (calificado) fila.calificados++;
    if (reserva) fila.reservas++;
    if (reserva?.estado === "confirmada") {
      fila.confirmadas++;
      fila.confirmado_monto += reserva.monto ?? agente.montoDelResumen(reserva.resumen) ?? 0;
    }
    anuncios.set(ad.clave, fila);
  }

  // Una reserva confirmada de una charla que no tuvo mensajes este mes (raro) igual suma a su anuncio.
  for (const [waId, a] of reservaPorConv) {
    if (idsDelMes.has(waId) || a.estado !== "confirmada") continue;
    const conv = convs.find((c) => c.waId === waId);
    const ad = anuncioDe(conv?.origen || a.origen);
    const fila = anuncios.get(ad.clave) || { nombre: ad.nombre, id: ad.id, consultas: 0, calificados: 0, reservas: 0, confirmadas: 0, confirmado_monto: 0 };
    fila.reservas++;
    fila.confirmadas++;
    fila.confirmado_monto += a.monto ?? 0;
    anuncios.set(ad.clave, fila);
  }

  r.por_anuncio = [...anuncios.values()].sort((a, b) => (a.id ? 0 : 1) - (b.id ? 0 : 1) || b.consultas - a.consultas);
  // Visitas a la web pública (lib/visitas.js), mismo período.
  r.web = require("../lib/visitas").delMes(mes, hastaDia);
  return r;
}

function resumen(mes) {
  if (!MES_RE.test(mes || "")) mes = mesActual();
  const convs = leerConversaciones();
  const avisos = agente.leerAvisos();
  const actual = calcularMes(mes, convs, avisos);
  // Si el mes está en curso, el anterior se cuenta solo hasta el mismo día: comparar 13 días contra un mes
  // entero hace parecer que se vendió menos.
  const hastaDia = mes === mesActual() ? diaDe(new Date().toISOString()) : null;
  const anterior = calcularMes(mesAnterior(mes), convs, avisos, hastaDia);
  // Solo se compara si el mes anterior tuvo movimiento.
  const hayAnterior = anterior.conversaciones > 0 || anterior.reservas.total > 0;
  // Meses con datos, para el selector del panel.
  const meses = new Set([mesActual()]);
  for (const a of avisos) meses.add(mesDe(a.fecha));
  for (const c of convs) for (const t of c.turnos) if (t.ts) meses.add(mesDe(t.ts));
  return { ok: true, actual, anterior: hayAnterior ? anterior : null, meses: [...meses].filter(Boolean).sort().reverse() };
}

// CSV para Excel o Google Sheets: punto y coma como separador (Excel en español) y BOM para que lea bien los acentos.
function csv(mes) {
  const { actual: r, anterior: p } = resumen(mes);
  const celda = (v) => {
    const t = v === null || v === undefined ? "" : String(v);
    return /[";\n\r]/.test(t) || /^[=+\-@]/.test(t) ? `"${t.replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"` : t;
  };
  const filas = [["Resumen del mes", r.mes, p ? `Mes anterior (${p.mes}${p.hasta_dia ? `, días 1 a ${p.hasta_dia}` : ""})` : ""]];
  const fila = (nombre, get) => filas.push([nombre, get(r), p ? get(p) : ""]);
  fila("Conversaciones", (x) => x.conversaciones);
  fila("  WhatsApp", (x) => x.por_canal.WhatsApp);
  fila("  Instagram", (x) => x.por_canal.Instagram);
  fila("  Messenger", (x) => x.por_canal.Messenger);
  fila("Fuera de horario (22 a 8)", (x) => x.fuera_de_horario);
  fila("Curiosos (sin aviso)", (x) => x.curiosos);
  fila("Calificados (reservar o visitar)", (x) => x.calificados);
  fila("Intervino el dueño", (x) => x.intervino);
  for (const m of MOTIVOS_DUENO) fila(`Avisos: ${m}`, (x) => x.avisos[m]);
  fila("Reservas pedidas", (x) => x.reservas.total);
  fila("Reservas confirmadas", (x) => x.reservas.confirmadas);
  fila("Reservas pendientes", (x) => x.reservas.pendientes);
  fila("No se concretaron", (x) => x.reservas.caidas);
  fila("Plata cotizada en reservas ($)", (x) => x.cotizado);
  fila("Plata confirmada ($)", (x) => x.confirmado_monto);
  filas.push([]);
  filas.push(["Por anuncio", "Consultas", "Calificados", "Reservas pedidas", "Confirmadas", "Confirmado ($)", "Id del anuncio"]);
  for (const a of r.por_anuncio) filas.push([a.nombre, a.consultas, a.calificados, a.reservas, a.confirmadas, a.confirmado_monto, a.id || ""]);
  return "﻿" + filas.map((f) => f.map(celda).join(";")).join("\r\n") + "\r\n";
}

module.exports = { resumen, csv, calcularMes, mesActual, MES_RE };
