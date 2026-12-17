// App de laboratorio de Redes de Computadoras 2: la banca en línea de su cooperativa.
// Solo usa módulos que vienen con Node.js (18 o superior): no hay que instalar nada con npm.
//
//   cp .env.example .env      (y pongan el nombre de su cooperativa)
//   node server.js
//
const http = require("http");
const os = require("os");
const path = require("path");
const { cargarArchivoEnv, leerConfig, RAIZ } = require("./src/config");
const { crearVerificador, crearSesiones, crearRegistroIntentos } = require("./src/seguridad");
const red = require("./src/red");
const datos = require("./src/datos");
const paginas = require("./src/paginas");

const VERSION = "1.1.0";
const LIMITE_CUERPO = 10 * 1024; // 10 KB: un login no necesita más

// Datos de ejemplo, para cuando no hay base de datos (DB_HOST vacío).
const CUENTAS_EJEMPLO = [
  { numero: "1001-245-7", tipo: "Ahorro", saldo: "4250.75" },
  { numero: "1001-245-8", tipo: "Aportaciones", saldo: "1200.00" },
];

function crearApp(config) {
  const verificar = crearVerificador(config);
  const sesiones = crearSesiones(config.secreto);
  const intentos = crearRegistroIntentos();
  const arranque = Date.now();

  // ---------- utilidades ----------

  function ipDelCliente(req) {
    const directa = (req.socket.remoteAddress || "").replace(/^::ffff:/, "");
    const reenviada = req.headers["x-forwarded-for"];
    // Solo confiamos en X-Forwarded-For si estamos detrás de un balanceador: cualquiera puede inventar esa cabecera.
    if (config.confiarProxy && reenviada) return reenviada.split(",")[0].trim();
    return directa;
  }

  function cabecerasSeguras(res) {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'");
  }

  function json(res, estado, datos, extra = {}) {
    res.writeHead(estado, { "Content-Type": "application/json; charset=utf-8", ...extra });
    res.end(JSON.stringify(datos, null, 2) + "\n");
  }

  function html(res, estado, contenido, extra = {}) {
    res.writeHead(estado, { "Content-Type": "text/html; charset=utf-8", ...extra });
    res.end(contenido);
  }

  function leerCookies(req) {
    const cookies = {};
    for (const parte of (req.headers.cookie || "").split(";")) {
      const igual = parte.indexOf("=");
      if (igual > 0) cookies[parte.slice(0, igual).trim()] = parte.slice(igual + 1).trim();
    }
    return cookies;
  }

  function sesionActual(req) {
    return sesiones.leer(leerCookies(req).sesion);
  }

  function esHttps(req) {
    return req.headers["x-forwarded-proto"] === "https";
  }

  function leerCuerpo(req) {
    return new Promise((resolve, reject) => {
      let cuerpo = "";
      req.on("data", (trozo) => {
        cuerpo += trozo;
        if (cuerpo.length > LIMITE_CUERPO) {
          reject(new Error("muy-grande"));
          req.destroy();
        }
      });
      req.on("end", () => {
        const tipo = req.headers["content-type"] || "";
        try {
          if (tipo.includes("application/json")) resolve(JSON.parse(cuerpo || "{}"));
          else resolve(Object.fromEntries(new URLSearchParams(cuerpo)));
        } catch {
          resolve({});
        }
      });
      req.on("error", reject);
    });
  }

  function quiereJson(req) {
    return (req.headers.accept || "").includes("application/json") || (req.headers["content-type"] || "").includes("application/json");
  }

  // ---------- rutas ----------

  async function atender(req, res, url, ip) {
    const ruta = url.pathname;
    const metodo = req.method;

    if (ruta === "/" && metodo === "GET") {
      return html(res, 200, paginas.inicio(config, { ipCliente: ip, hostname: os.hostname() }));
    }

    if (ruta === "/health" && metodo === "GET") {
      return json(res, 200, { estado: "ok", cooperativa: config.nombre, segundosEncendida: Math.round((Date.now() - arranque) / 1000) });
    }

    if (ruta === "/info" && metodo === "GET") {
      return json(res, 200, {
        cooperativa: config.nombre,
        version: VERSION,
        servidor: { hostname: os.hostname(), interfaces: red.ipsLocales(), puerto: config.puerto },
        ec2: (await red.metadatosEc2()) || "(no es una instancia EC2, o no se pudo leer el servicio de metadatos)",
        cliente: {
          ipQueVeLaApp: ip,
          ipDelSocket: (req.socket.remoteAddress || "").replace(/^::ffff:/, ""),
          puertoDeOrigen: req.socket.remotePort,
          xForwardedFor: req.headers["x-forwarded-for"] || null,
          xForwardedProto: req.headers["x-forwarded-proto"] || null,
          host: req.headers.host || null,
        },
      });
    }

    if (ruta === "/probar" && metodo === "GET") {
      const host = url.searchParams.get("host");
      const puerto = Number(url.searchParams.get("puerto"));
      if (!red.hostValido(host) || !Number.isInteger(puerto) || puerto < 1 || puerto > 65535) {
        return json(res, 400, { error: "Usen /probar?host=<nombre o IP>&puerto=<1-65535>" });
      }
      return json(res, 200, await red.probarPuerto(host, puerto));
    }

    if (ruta === "/dns" && metodo === "GET") {
      const nombre = url.searchParams.get("nombre");
      if (!red.hostValido(nombre)) return json(res, 400, { error: "Usen /dns?nombre=<nombre>" });
      return json(res, 200, await red.resolverNombre(nombre));
    }

    if (ruta === "/datos" && metodo === "GET") {
      if (!config.datos) return json(res, 200, { resultado: "sin-configurar", explicacion: datos.EXPLICACIONES["sin-configurar"] });
      const r = await datos.pedir(config.datos, "/estado");
      return json(res, r.resultado === "ok" ? 200 : 503, { servicioDeDatos: `${config.datos.host}:${config.datos.puerto}`, ...r });
    }

    if (ruta === "/lento" && metodo === "GET") {
      const ms = Math.min(Math.max(Number(url.searchParams.get("ms")) || 0, 0), 30000);
      await new Promise((r) => setTimeout(r, ms));
      return json(res, 200, { esperaMilisegundos: ms, nota: "Respondí tarde a propósito (máximo 30000 ms)." });
    }

    if (ruta === "/login" && metodo === "GET") {
      return html(res, 200, paginas.login(config));
    }

    if (ruta === "/login" && metodo === "POST") {
      if (!config.loginActivo) return json(res, 503, { error: "Login desactivado: falta LOGIN_CLAVE en .env" });
      const espera = intentos.segundosDeBloqueo(ip);
      if (espera > 0) {
        registrar({ evento: "LOGIN_BLOQUEADO", ip, segundos: espera });
        const mensaje = `Demasiados intentos fallidos desde su IP. Intente de nuevo en ${espera} segundos.`;
        if (quiereJson(req)) return json(res, 429, { error: mensaje }, { "Retry-After": String(espera) });
        return html(res, 429, paginas.login(config, { error: mensaje, bloqueado: true }), { "Retry-After": String(espera) });
      }
      let datos;
      try {
        datos = await leerCuerpo(req);
      } catch {
        return json(res, 413, { error: "Cuerpo demasiado grande" });
      }
      const { usuario, clave } = datos;
      if (verificar(usuario, clave)) {
        intentos.exito(ip);
        registrar({ evento: "LOGIN_OK", ip, usuario });
        const cookie = [
          `sesion=${sesiones.crear(usuario)}`,
          "HttpOnly", // JavaScript del navegador no puede leerla
          "SameSite=Strict", // no se envía desde otros sitios
          "Path=/",
          "Max-Age=1800",
        ];
        if (esHttps(req)) cookie.push("Secure"); // solo viaja por HTTPS
        if (quiereJson(req)) return json(res, 200, { ok: true, usuario }, { "Set-Cookie": cookie.join("; ") });
        res.writeHead(303, { Location: "/cuenta", "Set-Cookie": cookie.join("; ") });
        return res.end();
      }
      const bloqueada = intentos.fallo(ip, usuario);
      registrar({ evento: "LOGIN_FALLIDO", ip, usuario: String(usuario || "").slice(0, 40), bloqueada });
      // El mismo mensaje si falla el usuario o la clave: no le decimos al atacante cuál de los dos acertó.
      const mensaje = bloqueada ? "Demasiados intentos fallidos: su IP queda bloqueada 5 minutos." : "Usuario o clave incorrectos.";
      if (quiereJson(req)) return json(res, bloqueada ? 429 : 401, { error: mensaje });
      return html(res, bloqueada ? 429 : 401, paginas.login(config, { error: mensaje, bloqueado: bloqueada }));
    }

    if (ruta === "/logout" && metodo === "POST") {
      res.writeHead(303, { Location: "/login", "Set-Cookie": "sesion=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0" });
      return res.end();
    }

    if (ruta === "/cuenta" && metodo === "GET") {
      const sesion = sesionActual(req);
      if (!sesion) {
        if (quiereJson(req)) return json(res, 401, { error: "Inicie sesión en /login" });
        res.writeHead(303, { Location: "/login" });
        return res.end();
      }
      let vista = { origen: "ejemplo", cuentas: CUENTAS_EJEMPLO, movimientos: [] };
      if (config.datos) {
        const usuario = encodeURIComponent(sesion.u);
        const cuentas = await datos.pedir(config.datos, `/socios/${usuario}/cuentas`);
        if (cuentas.resultado !== "ok") {
          registrar({ evento: "DATOS_ERROR", resultado: cuentas.resultado, detalle: cuentas.detalle, ms: cuentas.milisegundos });
          vista = { origen: "error", error: cuentas, cuentas: [], movimientos: [] };
        } else {
          const movimientos = await datos.pedir(config.datos, `/socios/${usuario}/movimientos`);
          vista = { origen: "servicio", cuentas: cuentas.datos.cuentas, movimientos: movimientos.datos ? movimientos.datos.movimientos : [], ms: cuentas.milisegundos };
        }
      }
      const estado = vista.origen === "error" ? 503 : 200;
      if (quiereJson(req)) return json(res, estado, { usuario: sesion.u, ...vista });
      return html(res, estado, paginas.cuenta(config, sesion.u, vista));
    }

    if (ruta === "/intentos" && metodo === "GET") {
      if (!sesionActual(req)) return json(res, 401, { error: "Inicie sesión en /login" });
      return json(res, 200, { nota: "Intentos de ingreso fallidos por IP desde que arrancó la app.", intentos: intentos.resumen() });
    }

    return json(res, 404, { error: `No existe ${metodo} ${ruta}. Vea la lista en /` });
  }

  // Una línea JSON por evento: en EC2 se leen con  journalctl -u cooperativa -f
  function registrar(evento) {
    console.log(JSON.stringify({ t: new Date().toISOString(), ...evento }));
  }

  return http.createServer(async (req, res) => {
    const inicio = Date.now();
    const ip = ipDelCliente(req);
    let url;
    try {
      url = new URL(req.url, "http://localhost");
    } catch {
      res.writeHead(400);
      return res.end();
    }
    cabecerasSeguras(res);
    res.on("finish", () => {
      // No registramos el cuerpo ni la cookie: ahí van claves y sesiones.
      registrar({ ip, metodo: req.method, ruta: url.pathname, estado: res.statusCode, ms: Date.now() - inicio });
    });
    try {
      await atender(req, res, url, ip);
    } catch (e) {
      registrar({ evento: "ERROR", mensaje: e.message });
      if (!res.headersSent) json(res, 500, { error: "Error interno" });
    }
  });
}

if (require.main === module) {
  cargarArchivoEnv(path.join(RAIZ, ".env"));
  const config = leerConfig();
  if (config.errores.length) {
    for (const e of config.errores) console.error("ERROR: " + e);
    process.exit(1);
  }
  const servidor = crearApp(config);
  servidor.listen(config.puerto, "0.0.0.0", () => {
    console.log(`Cooperativa ${config.nombre} escuchando en http://0.0.0.0:${config.puerto}  (login ${config.loginActivo ? "activo" : "desactivado"}, datos ${config.datos ? `en ${config.datos.host}:${config.datos.puerto}` : "de ejemplo"})`);
  });
  servidor.on("error", (e) => {
    if (e.code === "EADDRINUSE") console.error(`ERROR: el puerto ${config.puerto} ya está en uso.`);
    else if (e.code === "EACCES") console.error(`ERROR: no hay permiso para usar el puerto ${config.puerto} (los menores de 1024 requieren permisos).`);
    else console.error("ERROR: " + e.message);
    process.exit(1);
  });
  process.on("SIGTERM", () => servidor.close(() => process.exit(0)));
}

module.exports = { crearApp };
