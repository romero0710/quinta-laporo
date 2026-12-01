// Configuración del cliente (quinta) que atiende este servidor: clientes/<CLIENTE>/config.js.
// Cada cliente de la agencia corre su propia copia del servidor con su variable CLIENTE.
const path = require("path");
const id = (process.env.CLIENTE || "laporo").replace(/[^a-z0-9_-]/gi, "");
let config;
try {
  config = require(path.join(__dirname, "..", "clientes", id, "config.js"));
} catch (e) {
  throw new Error(`No se encontró la configuración del cliente "${id}" en clientes/${id}/config.js`);
}
module.exports = { ...config, id };
