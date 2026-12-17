// Páginas HTML. Sin JavaScript en el navegador: todo es HTML y formularios.

// Escapar lo que viene de afuera (el nombre de la cooperativa, el usuario) evita inyectar HTML (XSS).
function escapar(texto) {
  return String(texto)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const ESTILO = `
  body { font-family: system-ui, sans-serif; background: #1e1f29; color: #e8e8ee; margin: 0; }
  main { max-width: 760px; margin: 0 auto; padding: 32px 20px; }
  h1 { color: #ffd166; margin-bottom: 4px; }
  .sub { color: #9aa0b4; margin-top: 0; }
  h2 { color: #6ec1ff; font-size: 18px; margin-top: 28px; }
  a { color: #6ec1ff; }
  code { background: #2b2d3a; padding: 2px 6px; border-radius: 4px; }
  table { border-collapse: collapse; width: 100%; margin: 16px 0; }
  td, th { border-bottom: 1px solid #3a3d4d; padding: 8px; text-align: left; vertical-align: top; }
  th { color: #9aa0b4; font-weight: 600; }
  form { background: #2b2d3a; padding: 20px; border-radius: 8px; max-width: 340px; }
  label { display: block; margin: 10px 0 4px; }
  input { width: 100%; padding: 8px; box-sizing: border-box; border-radius: 4px; border: 1px solid #555; background: #1e1f29; color: #e8e8ee; }
  button { margin-top: 16px; padding: 8px 16px; border: 0; border-radius: 4px; background: #ffd166; color: #1e1f29; font-weight: 700; cursor: pointer; }
  .aviso { background: #4a2f2f; border-left: 4px solid #ff6b6b; padding: 10px 14px; border-radius: 4px; }
  .ok { background: #23402f; border-left: 4px solid #4ade80; padding: 10px 14px; border-radius: 4px; }
  footer { color: #9aa0b4; font-size: 13px; margin-top: 32px; }
`;

function plantilla(config, titulo, cuerpo) {
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapar(titulo)} · Cooperativa ${escapar(config.nombre)}</title>
<style>${ESTILO}</style>
</head>
<body><main>
${cuerpo}
<footer>App de laboratorio · Redes de Computadoras 2 · CUNOC. Datos ficticios.</footer>
</main></body>
</html>`;
}

function inicio(config, { ipCliente, hostname }) {
  return plantilla(
    config,
    "Inicio",
    `<h1>Cooperativa ${escapar(config.nombre)}</h1>
<p class="sub">Banca en línea de laboratorio · atendido por <code>${escapar(hostname)}</code> · su IP: <code>${escapar(ipCliente)}</code></p>
<table>
<tr><th>Ruta</th><th>Para qué sirve</th></tr>
<tr><td><a href="/health"><code>/health</code></a></td><td>¿Está viva la app? Lo usa el health check de un balanceador.</td></tr>
<tr><td><a href="/info"><code>/info</code></a></td><td>Quién respondió: IP privada, IP pública, zona, y qué IP ve la app del cliente.</td></tr>
<tr><td><a href="/probar?host=example.com&amp;puerto=443"><code>/probar?host=…&amp;puerto=…</code></a></td><td>Intenta una conexión TCP desde el servidor: abierto, rechazado o timeout.</td></tr>
<tr><td><a href="/dns?nombre=example.com"><code>/dns?nombre=…</code></a></td><td>Resuelve un nombre con el DNS que usa el servidor.</td></tr>
<tr><td><a href="/datos"><code>/datos</code></a></td><td>¿Llega la app al servicio de datos de la subred privada? Timeout, rechazado, no permitido u ok, con sus tiempos.</td></tr>
<tr><td><a href="/lento?ms=3000"><code>/lento?ms=…</code></a></td><td>Responde tarde, a propósito: para probar tiempos de espera.</td></tr>
<tr><td><a href="/login"><code>/login</code></a></td><td>Inicio de sesión de prueba. Luego <code>/cuenta</code> y <code>/intentos</code>.</td></tr>
</table>`
  );
}

function login(config, { mensaje, error, bloqueado } = {}) {
  if (!config.loginActivo) {
    return plantilla(config, "Login", `<h1>Cooperativa ${escapar(config.nombre)}</h1>
<p class="aviso">El login está desactivado: falta <code>LOGIN_CLAVE</code> en el archivo <code>.env</code>.</p>`);
  }
  return plantilla(
    config,
    "Login",
    `<h1>Cooperativa ${escapar(config.nombre)}</h1>
<p class="sub">Ingreso a la banca en línea (de prueba)</p>
${error ? `<p class="aviso">${escapar(error)}</p>` : ""}
${mensaje ? `<p class="ok">${escapar(mensaje)}</p>` : ""}
${bloqueado ? "" : `<form method="post" action="/login">
<label for="usuario">Usuario</label><input id="usuario" name="usuario" autocomplete="username" required>
<label for="clave">Clave</label><input id="clave" name="clave" type="password" autocomplete="current-password" required>
<button type="submit">Ingresar</button>
</form>`}
<p class="sub">¿Esta página llegó por <code>http://</code>? Entonces su clave viaja sin cifrar: cualquiera en el camino la puede leer.</p>`
  );
}

function quetzales(texto) {
  const n = Number(texto);
  const signo = n < 0 ? "-" : "";
  return `${signo}Q ${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function cuenta(config, usuario, vista = { origen: "ejemplo", cuentas: [], movimientos: [] }) {
  const filasCuentas = vista.cuentas
    .map((c) => `<tr><td>${escapar(c.numero)}</td><td>${escapar(c.tipo)}</td><td>${escapar(quetzales(c.saldo))}</td></tr>`)
    .join("\n");
  const filasMovimientos = vista.movimientos
    .map((m) => `<tr><td>${escapar(m.fecha)}</td><td>${escapar(m.cuenta)}</td><td>${escapar(m.descripcion)}</td><td>${escapar(quetzales(m.monto))}</td></tr>`)
    .join("\n");
  const origen = {
    ejemplo: `<p class="sub">Datos de ejemplo: la app no tiene servicio de datos (<code>DATOS_HOST</code> vacío en <code>.env</code>).</p>`,
    servicio: `<p class="sub">Datos del servicio en <code>${escapar(config.datos ? `${config.datos.host}:${config.datos.puerto}` : "")}</code>, en ${escapar(vista.ms)} ms.</p>`,
    error: vista.error
      ? `<p class="aviso">No se pudo leer el servicio de datos: <strong>${escapar(vista.error.resultado)}</strong>. ${escapar(vista.error.explicacion)}${vista.error.detalle ? ` <code>${escapar(vista.error.detalle)}</code>` : ""}</p>
<p class="sub">Revisen <a href="/datos"><code>/datos</code></a>.</p>`
      : "",
  }[vista.origen];
  return plantilla(
    config,
    "Mi cuenta",
    `<h1>Cooperativa ${escapar(config.nombre)}</h1>
<p class="ok">Bienvenido, <strong>${escapar(usuario)}</strong>.</p>
${origen}
${vista.cuentas.length ? `<table>
<tr><th>Cuenta</th><th>Tipo</th><th>Saldo</th></tr>
${filasCuentas}
</table>` : vista.origen === "servicio" ? `<p class="sub">Este usuario no tiene cuentas en el servicio de datos.</p>` : ""}
${vista.movimientos.length ? `<h2>Últimos movimientos</h2>
<table>
<tr><th>Fecha</th><th>Cuenta</th><th>Descripción</th><th>Monto</th></tr>
${filasMovimientos}
</table>` : ""}
<p><a href="/intentos">Ver intentos de ingreso fallidos</a></p>
<form method="post" action="/logout"><button type="submit">Cerrar sesión</button></form>`
  );
}

module.exports = { inicio, login, cuenta, escapar };
