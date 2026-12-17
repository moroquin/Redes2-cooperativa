// Servicio de datos de la cooperativa (práctica 2). Hace el papel de la base de datos:
// vive en la SUBRED PRIVADA, sin IP pública, y solo le responde a la app web.
// Los datos son ficticios y están en memoria: lo que importa es la red, no la base de datos.
//
// Un solo archivo, sin dependencias: se copia a la instancia privada y se corre con
//   node-22 servicio-datos.js
//
// Se configura con variables de entorno (en EC2, en despliegue/cooperativa-datos.service):
//   DATOS_ESCUCHAR    en qué dirección escucha.   Por defecto 127.0.0.1 (solo la misma máquina)
//   DATOS_PUERTO      en qué puerto.               Por defecto 7000
//   DATOS_PERMITIDOS  qué redes pueden pedir datos (CIDR, separadas por coma). Por defecto 127.0.0.1/32
//   DATOS_TOKEN       la clave compartida con la app web (cabecera X-Token-Datos). Obligatoria
//
// Los valores por defecto son cerrados a propósito, como los de PostgreSQL (listen_addresses = 'localhost'
// y pg_hba.conf): para que la app web llegue, hay que abrir la red, el puerto y el permiso, uno por uno.
const http = require("http");
const os = require("os");
const crypto = require("crypto");

const ESCUCHAR = process.env.DATOS_ESCUCHAR || "127.0.0.1";
const PUERTO = Number(process.env.DATOS_PUERTO || 7000);
const PERMITIDOS = (process.env.DATOS_PERMITIDOS || "127.0.0.1/32").split(",").map((r) => r.trim()).filter(Boolean);
const TOKEN = process.env.DATOS_TOKEN || "";

// ---------- Datos ficticios ----------

const SOCIOS = {
  socio: { nombre: "María Fernanda López", agencia: "Xela Centro" },
  jperez: { nombre: "José Pérez Tum", agencia: "Totonicapán" },
  aramirez: { nombre: "Ana Lucía Ramírez", agencia: "San Marcos" },
};

const CUENTAS = {
  socio: [
    { numero: "1001-245-7", tipo: "Ahorro", saldo: 4250.75 },
    { numero: "1001-245-8", tipo: "Aportaciones", saldo: 1200.0 },
    { numero: "1001-245-9", tipo: "Plazo fijo", saldo: 15000.0 },
  ],
  jperez: [
    { numero: "2002-118-1", tipo: "Ahorro", saldo: 830.4 },
    { numero: "2002-118-2", tipo: "Aportaciones", saldo: 600.0 },
  ],
  aramirez: [{ numero: "3003-077-4", tipo: "Ahorro", saldo: 12940.1 }],
};

const MOVIMIENTOS = {
  socio: [
    { fecha: "2026-12-16 20:31", cuenta: "1001-245-7", descripcion: "Pago de cuota de préstamo", monto: -850.0 },
    { fecha: "2026-12-15 10:00", cuenta: "1001-245-8", descripcion: "Aportación mensual", monto: 100.0 },
    { fecha: "2026-12-14 07:55", cuenta: "1001-245-7", descripcion: "Retiro en cajero, agencia Xela", monto: -500.0 },
    { fecha: "2026-12-10 12:02", cuenta: "1001-245-7", descripcion: "Transferencia de José Pérez Tum", monto: 300.0 },
    { fecha: "2026-12-05 18:40", cuenta: "1001-245-7", descripcion: "Pago de luz", monto: -245.3 },
  ],
  jperez: [
    { fecha: "2026-12-10 12:02", cuenta: "2002-118-1", descripcion: "Transferencia a María Fernanda López", monto: -300.0 },
    { fecha: "2026-12-03 11:20", cuenta: "2002-118-1", descripcion: "Depósito en ventanilla", monto: 400.0 },
  ],
  aramirez: [{ fecha: "2026-12-12 16:45", cuenta: "3003-077-4", descripcion: "Remesa recibida", monto: 2100.0 }],
};

// ---------- ¿Esta IP está permitida? (como una línea de pg_hba.conf) ----------

function ipANumero(ip) {
  const partes = ip.split(".").map(Number);
  if (partes.length !== 4 || partes.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) return null;
  return ((partes[0] << 24) | (partes[1] << 16) | (partes[2] << 8) | partes[3]) >>> 0;
}

function dentroDe(ip, cidr) {
  const [red, bits = "32"] = cidr.split("/");
  const n = ipANumero(ip);
  const r = ipANumero(red);
  const b = Number(bits);
  if (n === null || r === null || !(b >= 0 && b <= 32)) return false;
  const mascara = b === 0 ? 0 : (0xffffffff << (32 - b)) >>> 0;
  return (n & mascara) === (r & mascara);
}

function tokenCorrecto(recibido) {
  const a = Buffer.from(String(recibido || ""));
  const b = Buffer.from(TOKEN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------- El servicio ----------

function registrar(evento) {
  console.log(JSON.stringify({ t: new Date().toISOString(), ...evento }));
}

function json(res, estado, datos) {
  res.writeHead(estado, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(datos, null, 2) + "\n");
}

function crearServicio() {
  return http.createServer((req, res) => {
    const ip = (req.socket.remoteAddress || "").replace(/^::ffff:/, "");
    const url = new URL(req.url, "http://datos");
    res.on("finish", () => registrar({ ip, puertoDeOrigen: req.socket.remotePort, ruta: url.pathname, estado: res.statusCode }));

    // 1. ¿Desde qué red viene? La conexión TCP ya se abrió: esto lo decide la aplicación, no la red.
    if (!PERMITIDOS.some((cidr) => dentroDe(ip, cidr))) {
      return json(res, 403, { error: `La IP ${ip} no está en DATOS_PERMITIDOS (${PERMITIDOS.join(", ")})` });
    }
    // 2. ¿Trae la clave compartida?
    if (!tokenCorrecto(req.headers["x-token-datos"])) {
      return json(res, 401, { error: "Falta X-Token-Datos o no coincide con DATOS_TOKEN" });
    }
    if (req.method !== "GET") return json(res, 405, { error: "Solo GET" });

    if (url.pathname === "/estado") {
      return json(res, 200, {
        servicio: "datos de la cooperativa",
        hostname: os.hostname(),
        escuchaEn: `${ESCUCHAR}:${PUERTO}`,
        ipQueVeElServicio: ip,
        socios: Object.keys(SOCIOS).length,
        cuentas: Object.values(CUENTAS).flat().length,
        movimientos: Object.values(MOVIMIENTOS).flat().length,
      });
    }

    const m = url.pathname.match(/^\/socios\/([a-zA-Z0-9_.-]{1,40})\/(cuentas|movimientos)$/);
    if (m) {
      const [, usuario, que] = m;
      if (!SOCIOS[usuario]) return json(res, 404, { error: `No hay socio ${usuario}` });
      return json(res, 200, { usuario, nombre: SOCIOS[usuario].nombre, [que]: que === "cuentas" ? CUENTAS[usuario] : MOVIMIENTOS[usuario] });
    }

    return json(res, 404, { error: "Rutas: /estado, /socios/<usuario>/cuentas, /socios/<usuario>/movimientos" });
  });
}

if (require.main === module) {
  if (TOKEN.length < 16) {
    console.error("ERROR: DATOS_TOKEN debe tener al menos 16 caracteres (genérenlo con: openssl rand -hex 16)");
    process.exit(1);
  }
  const servicio = crearServicio();
  servicio.listen(PUERTO, ESCUCHAR, () => {
    console.log(`Servicio de datos escuchando en ${ESCUCHAR}:${PUERTO} · permite ${PERMITIDOS.join(", ")}`);
  });
  servicio.on("error", (e) => {
    console.error("ERROR: " + (e.code === "EADDRINUSE" ? `el puerto ${PUERTO} ya está en uso` : e.message));
    process.exit(1);
  });
  process.on("SIGTERM", () => servicio.close(() => process.exit(0)));
}

module.exports = { crearServicio, dentroDe };
