// La app web le pide los datos al servicio de datos (datos/servicio-datos.js), que vive en la subred privada.
// Es HTTP simple, sin cifrar: en tcpdump se ven los saldos y el token (por eso existe TLS, D9).
// Cada petición abre su propia conexión TCP (agent: false): en tcpdump se ve un handshake por petición.
const http = require("http");

const EXPLICACIONES = {
  "sin-configurar": "No hay DATOS_HOST en .env: la app usa datos de ejemplo, sin servicio de datos.",
  timeout: "TCP: no llegó nada. Un security group descartó el SYN, no hay ruta, o la instancia no existe.",
  rechazado: "TCP: llegó un RST. La instancia existe y el security group deja pasar, pero nadie escucha en ese puerto (¿el servicio está apagado o solo escucha en 127.0.0.1?).",
  "sin-ruta": "TCP: el sistema operativo no tiene ruta hacia ese destino.",
  "nombre-no-existe": "DNS: no se pudo resolver DATOS_HOST.",
  "no-permitido": "La conexión TCP sí se abrió, pero el servicio rechazó la petición: la IP de la app no está en DATOS_PERMITIDOS (403) o el token no coincide (401).",
  lento: "TCP se abrió, pero el servicio no respondió a tiempo.",
  error: "Respuesta inesperada del servicio: lean el detalle.",
  ok: "Todo bien: TCP, permiso y respuesta.",
};

function pedir(datos, ruta) {
  return new Promise((resolve) => {
    const inicio = process.hrtime.bigint();
    const ms = () => Math.round(Number(process.hrtime.bigint() - inicio) / 1e5) / 10;
    let conectado = false;
    let terminado = false;
    const tiempos = {};

    const terminar = (resultado, extra = {}) => {
      if (terminado) return;
      terminado = true;
      resolve({ resultado, explicacion: EXPLICACIONES[resultado], milisegundos: ms(), tiempos, ...extra });
    };

    const req = http.request({
      host: datos.host,
      port: datos.puerto,
      path: ruta,
      method: "GET",
      agent: false,
      headers: { "X-Token-Datos": datos.token, Accept: "application/json" },
    });

    req.setTimeout(datos.esperaMs, () => {
      terminar(conectado ? "lento" : "timeout", { detalle: `sin respuesta en ${datos.esperaMs} ms` });
      req.destroy();
    });

    req.on("socket", (socket) => {
      socket.on("connect", () => {
        conectado = true;
        tiempos.tcp = ms();
      });
    });

    req.on("response", (res) => {
      let cuerpo = "";
      res.setEncoding("utf8");
      res.on("data", (c) => (cuerpo += c));
      res.on("end", () => {
        tiempos.respuesta = ms();
        let contenido = null;
        try {
          contenido = JSON.parse(cuerpo);
        } catch {
          return terminar("error", { detalle: `HTTP ${res.statusCode}, la respuesta no es JSON` });
        }
        if (res.statusCode === 200) return terminar("ok", { datos: contenido });
        if (res.statusCode === 401 || res.statusCode === 403) return terminar("no-permitido", { detalle: `HTTP ${res.statusCode}: ${contenido.error}` });
        return terminar("error", { detalle: `HTTP ${res.statusCode}: ${contenido.error || ""}` });
      });
    });

    req.on("error", (e) => {
      if (e.code === "ECONNREFUSED") terminar("rechazado", { detalle: e.code });
      else if (e.code === "EHOSTUNREACH" || e.code === "ENETUNREACH") terminar("sin-ruta", { detalle: e.code });
      else if (e.code === "ENOTFOUND" || e.code === "EAI_AGAIN") terminar("nombre-no-existe", { detalle: e.code });
      else terminar("error", { detalle: e.code || e.message });
    });

    req.end();
  });
}

module.exports = { pedir, EXPLICACIONES };
