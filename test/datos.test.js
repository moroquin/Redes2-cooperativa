// Pruebas de la práctica 2: la app web y el servicio de datos, y la escalera rechazado / no permitido / ok.
const test = require("node:test");
const assert = require("node:assert");
const net = require("node:net");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { crearApp } = require("../server");
const { leerConfig } = require("../src/config");
const { pedir } = require("../src/datos");
const { dentroDe } = require("../datos/servicio-datos");

const TOKEN = "token-de-prueba-0123456789";

function puertoLibre() {
  return new Promise((r) => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
}

async function arrancarServicio(env) {
  const puerto = await puertoLibre();
  const hijo = spawn(process.execPath, [path.join(__dirname, "../datos/servicio-datos.js")], {
    env: { ...process.env, DATOS_PUERTO: String(puerto), DATOS_TOKEN: TOKEN, ...env },
    stdio: ["ignore", "pipe", "inherit"],
  });
  await new Promise((r) => hijo.stdout.once("data", r)); // espera el "escuchando en…"
  return { puerto, hijo };
}

test("dentroDe: CIDR", () => {
  assert.ok(dentroDe("10.30.1.25", "10.30.1.0/24"));
  assert.ok(!dentroDe("10.30.2.25", "10.30.1.0/24"));
  assert.ok(dentroDe("127.0.0.1", "127.0.0.1/32"));
  assert.ok(dentroDe("8.8.8.8", "0.0.0.0/0"));
});

test("rechazado: nadie escucha en el puerto", async () => {
  const r = await pedir({ host: "127.0.0.1", puerto: await puertoLibre(), token: TOKEN, esperaMs: 2000 }, "/estado");
  assert.strictEqual(r.resultado, "rechazado");
});

test("lento: TCP abre pero nadie contesta", async () => {
  const mudo = net.createServer(() => {});
  await new Promise((r) => mudo.listen(0, "127.0.0.1", r));
  const r = await pedir({ host: "127.0.0.1", puerto: mudo.address().port, token: TOKEN, esperaMs: 300 }, "/estado");
  mudo.close();
  assert.strictEqual(r.resultado, "lento");
});

test("no-permitido: la IP no está en DATOS_PERMITIDOS, o el token no coincide", async () => {
  const { puerto, hijo } = await arrancarServicio({ DATOS_PERMITIDOS: "10.30.1.0/24" });
  try {
    const r = await pedir({ host: "127.0.0.1", puerto, token: TOKEN, esperaMs: 2000 }, "/estado");
    assert.strictEqual(r.resultado, "no-permitido");
    assert.match(r.detalle, /403/);
  } finally { hijo.kill(); }
  const otro = await arrancarServicio({});
  try {
    const r = await pedir({ host: "127.0.0.1", puerto: otro.puerto, token: "otro-token-equivocado-xx", esperaMs: 2000 }, "/estado");
    assert.strictEqual(r.resultado, "no-permitido");
    assert.match(r.detalle, /401/);
  } finally { otro.hijo.kill(); }
});

test("ok: /datos y /cuenta leen del servicio", async () => {
  const { puerto, hijo } = await arrancarServicio({});
  const config = leerConfig({ COOPERATIVA_NOMBRE: "Prueba", LOGIN_CLAVE: "clave-de-prueba", DATOS_HOST: "127.0.0.1", DATOS_PUERTO: String(puerto), DATOS_TOKEN: TOKEN });
  const app = crearApp(config);
  await new Promise((r) => app.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${app.address().port}`;
  try {
    const estado = await (await fetch(base + "/datos")).json();
    assert.strictEqual(estado.resultado, "ok");
    assert.strictEqual(estado.datos.ipQueVeElServicio, "127.0.0.1");
    const login = await fetch(base + "/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuario: "socio", clave: "clave-de-prueba" }) });
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const cuenta = await (await fetch(base + "/cuenta", { headers: { Cookie: cookie, Accept: "application/json" } })).json();
    assert.strictEqual(cuenta.origen, "servicio");
    assert.strictEqual(cuenta.cuentas.length, 3);
    assert.ok(cuenta.movimientos.length > 0);
    const pagina = await (await fetch(base + "/cuenta", { headers: { Cookie: cookie } })).text();
    assert.ok(pagina.includes("Plazo fijo") && pagina.includes("Q 15,000.00"));
  } finally { app.close(); hijo.kill(); }
});

test("/cuenta explica el error si el servicio no responde", async () => {
  const config = leerConfig({ COOPERATIVA_NOMBRE: "Prueba", LOGIN_CLAVE: "clave-de-prueba", DATOS_HOST: "127.0.0.1", DATOS_PUERTO: String(await puertoLibre()), DATOS_TOKEN: TOKEN });
  const app = crearApp(config);
  await new Promise((r) => app.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${app.address().port}`;
  try {
    const login = await fetch(base + "/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuario: "socio", clave: "clave-de-prueba" }) });
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const r = await fetch(base + "/cuenta", { headers: { Cookie: cookie } });
    assert.strictEqual(r.status, 503);
    assert.ok((await r.text()).includes("rechazado"));
  } finally { app.close(); }
});
