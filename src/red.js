// Herramientas de red: probar un puerto TCP, resolver un nombre y leer los metadatos de la instancia EC2.
const net = require("net");
const dns = require("dns");
const http = require("http");
const os = require("os");

// ---------- ¿Abierto, rechazado o timeout? ----------

const EXPLICACIONES = {
  abierto: "Llegó el SYN-ACK: hay un programa escuchando y nada en el camino lo bloquea.",
  rechazado: "Llegó un RST: el equipo existe y el paquete llegó, pero no hay ningún programa en ese puerto.",
  timeout: "No llegó nada: un security group, un firewall o una ruta descartó el paquete, o el equipo no existe.",
  "sin-ruta": "El sistema operativo no tiene ruta hacia ese destino (o un router respondió con ICMP inalcanzable).",
  "nombre-no-existe": "El DNS no encontró ese nombre: el problema está antes de la red.",
  error: "Otro error: lean el detalle.",
};

function probarPuerto(host, puerto, esperaMs = 3000) {
  return new Promise((resolve) => {
    const inicio = process.hrtime.bigint();
    const ms = () => Number(process.hrtime.bigint() - inicio) / 1e6;
    const socket = net.connect({ host, port: puerto });
    let terminado = false;
    const terminar = (resultado, detalle) => {
      if (terminado) return;
      terminado = true;
      socket.destroy();
      resolve({
        host,
        puerto,
        resultado,
        milisegundos: Math.round(ms() * 10) / 10,
        explicacion: EXPLICACIONES[resultado],
        detalle: detalle || undefined,
      });
    };
    socket.setTimeout(esperaMs);
    socket.on("connect", () => terminar("abierto", `IP remota ${socket.remoteAddress}, puerto local ${socket.localPort}`));
    socket.on("timeout", () => terminar("timeout", `sin respuesta en ${esperaMs} ms`));
    socket.on("error", (e) => {
      if (e.code === "ECONNREFUSED") terminar("rechazado", e.code);
      else if (e.code === "EHOSTUNREACH" || e.code === "ENETUNREACH") terminar("sin-ruta", e.code);
      else if (e.code === "ENOTFOUND" || e.code === "EAI_AGAIN") terminar("nombre-no-existe", e.code);
      else terminar("error", e.code || e.message);
    });
  });
}

// ---------- DNS ----------

async function resolverNombre(nombre) {
  const inicio = Date.now();
  const respuesta = { nombre, servidoresDns: dns.getServers() };
  try {
    // lookup: lo que usa cualquier programa (incluye /etc/hosts).
    respuesta.lookup = (await dns.promises.lookup(nombre, { all: true })).map((r) => r.address);
  } catch (e) {
    respuesta.lookup = `error: ${e.code}`;
  }
  try {
    // resolve4: pregunta directo al servidor DNS (registros A).
    respuesta.registrosA = await dns.promises.resolve4(nombre, { ttl: true });
  } catch (e) {
    respuesta.registrosA = `error: ${e.code}`;
  }
  respuesta.milisegundos = Date.now() - inicio;
  return respuesta;
}

// ---------- Metadatos de EC2 (IMDSv2) ----------
// Solo funciona dentro de una instancia EC2. En su computadora devuelve null rápido.

function pedirImds(metodo, ruta, cabeceras) {
  return new Promise((resolve) => {
    const req = http.request(
      { host: "169.254.169.254", path: ruta, method: metodo, headers: cabeceras, timeout: 400 },
      (res) => {
        let cuerpo = "";
        res.on("data", (c) => (cuerpo += c));
        res.on("end", () => resolve(res.statusCode === 200 ? cuerpo : null));
      }
    );
    req.on("timeout", () => req.destroy());
    req.on("error", () => resolve(null));
    req.end();
  });
}

let cacheImds = null;
let cacheImdsHasta = 0;

async function metadatosEc2() {
  if (Date.now() < cacheImdsHasta) return cacheImds;
  const token = await pedirImds("PUT", "/latest/api/token", { "X-aws-ec2-metadata-token-ttl-seconds": "60" });
  let datos = null;
  if (token) {
    const leer = (r) => pedirImds("GET", `/latest/meta-data/${r}`, { "X-aws-ec2-metadata-token": token });
    const [instancia, zona, ipPrivada, ipPublica, tipo] = await Promise.all([
      leer("instance-id"),
      leer("placement/availability-zone"),
      leer("local-ipv4"),
      leer("public-ipv4"),
      leer("instance-type"),
    ]);
    datos = { instancia, zona, tipo, ipPrivada, ipPublica: ipPublica || "(no tiene)" };
  }
  cacheImds = datos;
  cacheImdsHasta = Date.now() + 60 * 1000;
  return datos;
}

function ipsLocales() {
  const lista = [];
  for (const [interfaz, direcciones] of Object.entries(os.networkInterfaces())) {
    for (const d of direcciones || []) {
      if (!d.internal) lista.push({ interfaz, familia: d.family, direccion: d.address, cidr: d.cidr });
    }
  }
  return lista;
}

// Nombre de host o IP razonable (no es una validación completa: es para no aceptar cualquier cosa).
function hostValido(host) {
  return typeof host === "string" && host.length > 0 && host.length <= 253 && /^[a-zA-Z0-9.\-:]+$/.test(host);
}

module.exports = { probarPuerto, resolverNombre, metadatosEc2, ipsLocales, hostValido };
