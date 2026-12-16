// Login de prueba: claves con hash (scrypt), sesiones firmadas (HMAC) y bloqueo por intentos fallidos.
// Es para aprender: en un sistema real usarían una base de datos y un proveedor de identidad.
const crypto = require("crypto");

// ---------- Claves ----------

// Formato del hash: scrypt$<sal en hex>$<hash en hex>
function generarHash(clave) {
  const sal = crypto.randomBytes(16);
  const hash = crypto.scryptSync(clave, sal, 32);
  return `scrypt$${sal.toString("hex")}$${hash.toString("hex")}`;
}

function verificarHash(clave, guardado) {
  const [, salHex, hashHex] = guardado.split("$");
  const esperado = Buffer.from(hashHex, "hex");
  const calculado = crypto.scryptSync(clave, Buffer.from(salHex, "hex"), esperado.length);
  // timingSafeEqual tarda lo mismo aunque los bytes difieran al principio: no revela "qué tan cerca" estuvo.
  return crypto.timingSafeEqual(calculado, esperado);
}

function crearVerificador(config) {
  // Si la clave viene en texto plano, la convertimos a hash al arrancar y no la volvemos a usar.
  const guardado = config.claveHash || (config.clave ? generarHash(config.clave) : "");
  return function verificar(usuario, clave) {
    if (!guardado || typeof usuario !== "string" || typeof clave !== "string") return false;
    const usuarioOk = usuario === config.usuario;
    const claveOk = verificarHash(clave, guardado); // se calcula siempre, aunque el usuario sea incorrecto
    return usuarioOk && claveOk;
  };
}

// ---------- Sesiones ----------

const DURACION_SESION_MS = 30 * 60 * 1000; // 30 minutos

function crearSesiones(secretoConfigurado) {
  const secreto = secretoConfigurado || crypto.randomBytes(32).toString("hex");

  function firmar(texto) {
    return crypto.createHmac("sha256", secreto).update(texto).digest("base64url");
  }

  return {
    // Token = datos en base64url + "." + firma. Quien no conoce el secreto no puede fabricar uno válido.
    crear(usuario) {
      const datos = Buffer.from(JSON.stringify({ u: usuario, exp: Date.now() + DURACION_SESION_MS })).toString("base64url");
      return `${datos}.${firmar(datos)}`;
    },
    leer(token) {
      if (typeof token !== "string" || !token.includes(".")) return null;
      const [datos, firma] = token.split(".");
      const esperada = firmar(datos);
      if (firma.length !== esperada.length || !crypto.timingSafeEqual(Buffer.from(firma), Buffer.from(esperada))) return null;
      try {
        const contenido = JSON.parse(Buffer.from(datos, "base64url").toString("utf8"));
        return contenido.exp > Date.now() ? contenido : null;
      } catch {
        return null;
      }
    },
  };
}

// ---------- Intentos fallidos (fuerza bruta) ----------

const MAX_FALLOS = 5;
const VENTANA_MS = 5 * 60 * 1000; // los fallos cuentan durante 5 minutos
const BLOQUEO_MS = 5 * 60 * 1000; // y bloquean 5 minutos

function crearRegistroIntentos() {
  const porIp = new Map(); // ip -> { fallos: [tiempos], bloqueadoHasta, total, ultimoUsuario }

  function datos(ip) {
    if (!porIp.has(ip)) porIp.set(ip, { fallos: [], bloqueadoHasta: 0, total: 0, ultimoUsuario: "" });
    return porIp.get(ip);
  }

  return {
    segundosDeBloqueo(ip) {
      const d = porIp.get(ip);
      if (!d || d.bloqueadoHasta <= Date.now()) return 0;
      return Math.ceil((d.bloqueadoHasta - Date.now()) / 1000);
    },
    fallo(ip, usuario) {
      const d = datos(ip);
      const ahora = Date.now();
      d.fallos = d.fallos.filter((t) => ahora - t < VENTANA_MS);
      d.fallos.push(ahora);
      d.total++;
      d.ultimoUsuario = String(usuario || "").slice(0, 40);
      if (d.fallos.length >= MAX_FALLOS) {
        d.bloqueadoHasta = ahora + BLOQUEO_MS;
        d.fallos = [];
        return true; // quedó bloqueada
      }
      return false;
    },
    exito(ip) {
      const d = porIp.get(ip);
      if (d) d.fallos = [];
    },
    resumen() {
      return [...porIp.entries()]
        .map(([ip, d]) => ({
          ip,
          fallosTotales: d.total,
          ultimoUsuarioProbado: d.ultimoUsuario,
          bloqueadaSegundos: d.bloqueadoHasta > Date.now() ? Math.ceil((d.bloqueadoHasta - Date.now()) / 1000) : 0,
        }))
        .sort((a, b) => b.fallosTotales - a.fallosTotales);
    },
  };
}

module.exports = { generarHash, crearVerificador, crearSesiones, crearRegistroIntentos, MAX_FALLOS };
