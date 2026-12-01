// Instrucciones del asistente: cada cliente tiene las suyas en clientes/<id>/prompt.js.
const { id } = require("../lib/cliente");
module.exports = require(`../clientes/${id}/prompt`);
