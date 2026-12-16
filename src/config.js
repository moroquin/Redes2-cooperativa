// Lee la configuración desde variables de entorno y, si existe, desde el archivo .env.
// No usa librerías: así se entiende qué hace cada línea.
const fs = require("fs");
const path = require("path");

function cargarArchivoEnv(archivo) {
  if (!fs.existsSync(archivo)) return;
  for (const linea of fs.readFileSync(archivo, "utf8").split(/\r?\n/)) {
    const limpia = linea.trim();
    if (!limpia || limpia.startsWith("#")) continue;
    const igual = limpia.indexOf("=");
    if (igual < 0) continue;
    const clave = limpia.slice(0, igual).trim();
    let valor = limpia.slice(igual + 1).trim();
    if ((valor.startsWith('"') && valor.endsWith('"')) || (valor.startsWith("'") && valor.endsWith("'"))) {
      valor = valor.slice(1, -1);
    }
    // Lo que ya viene en el entorno tiene prioridad sobre el archivo.
    if (process.env[clave] === undefined) process.env[clave] = valor;
  }
}

function leerConfig(env = process.env) {
  const errores = [];
  const nombre = (env.COOPERATIVA_NOMBRE || "").trim();
  if (!nombre) errores.push("Falta COOPERATIVA_NOMBRE: pongan el nombre de su cooperativa en .env");
  if (nombre.length > 60) errores.push("COOPERATIVA_NOMBRE es muy largo (máximo 60 caracteres)");

  const puerto = Number(env.PUERTO || 8080);
  if (!Number.isInteger(puerto) || puerto < 1 || puerto > 65535) errores.push("PUERTO debe ser un número entre 1 y 65535");

  const clave = env.LOGIN_CLAVE || "";
  const claveHash = env.LOGIN_CLAVE_HASH || "";
  if (clave && clave.length < 8) errores.push("LOGIN_CLAVE debe tener al menos 8 caracteres");
  if (claveHash && !/^scrypt\$[0-9a-f]+\$[0-9a-f]+$/.test(claveHash)) {
    errores.push("LOGIN_CLAVE_HASH no tiene el formato correcto: genérenlo con node scripts/generar-hash.js");
  }

  return {
    errores,
    nombre,
    puerto,
    usuario: (env.LOGIN_USUARIO || "socio").trim(),
    clave,
    claveHash,
    loginActivo: Boolean(clave || claveHash),
    secreto: env.SESION_SECRETO || "",
    confiarProxy: (env.CONFIAR_PROXY || "no").toLowerCase() === "si",
  };
}

module.exports = { cargarArchivoEnv, leerConfig, RAIZ: path.resolve(__dirname, "..") };
