// Pruebas de la app:  npm test   (o  node --test test/)
const test = require("node:test");
const assert = require("node:assert");
const net = require("node:net");
const { crearApp } = require("../server");
const { leerConfig } = require("../src/config");
const { generarHash, crearVerificador } = require("../src/seguridad");

const config = leerConfig({ COOPERATIVA_NOMBRE: "Prueba <b>", LOGIN_USUARIO: "socio", LOGIN_CLAVE: "clave-de-prueba" });
let servidor, base;

test.before(async () => {
  servidor = crearApp(config);
  await new Promise((r) => servidor.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
test.after(() => servidor.close());

test("config: exige el nombre de la cooperativa y una clave de 8 caracteres", () => {
  assert.ok(leerConfig({}).errores.some((e) => e.includes("COOPERATIVA_NOMBRE")));
  assert.ok(leerConfig({ COOPERATIVA_NOMBRE: "X", LOGIN_CLAVE: "corta" }).errores.some((e) => e.includes("8 caracteres")));
  assert.deepStrictEqual(leerConfig({ COOPERATIVA_NOMBRE: "X" }).errores, []);
});

test("/ muestra el nombre escapado", async () => {
  const r = await fetch(base + "/");
  const t = await r.text();
  assert.strictEqual(r.status, 200);
  assert.ok(t.includes("Cooperativa Prueba &lt;b&gt;"));
  assert.ok(r.headers.get("content-security-policy"));
});

test("/health y /info", async () => {
  assert.strictEqual((await (await fetch(base + "/health")).json()).estado, "ok");
  const info = await (await fetch(base + "/info", { headers: { "X-Forwarded-For": "1.2.3.4" } })).json();
  assert.strictEqual(info.cliente.ipQueVeLaApp, "127.0.0.1"); // no confía en X-Forwarded-For por defecto
  assert.strictEqual(info.cliente.xForwardedFor, "1.2.3.4");
});

test("/probar: abierto, rechazado y parámetros inválidos", async () => {
  const abierto = await (await fetch(`${base}/probar?host=127.0.0.1&puerto=${servidor.address().port}`)).json();
  assert.strictEqual(abierto.resultado, "abierto");
  const libre = await new Promise((r) => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
  const cerrado = await (await fetch(`${base}/probar?host=127.0.0.1&puerto=${libre}`)).json();
  assert.strictEqual(cerrado.resultado, "rechazado");
  assert.strictEqual((await fetch(`${base}/probar?host=a b&puerto=99999`)).status, 400);
});

test("/lento respeta el máximo", async () => {
  const r = await (await fetch(base + "/lento?ms=50")).json();
  assert.strictEqual(r.esperaMilisegundos, 50);
});

test("login: clave incorrecta, correcta, cuenta y bloqueo", async () => {
  const json = { "Content-Type": "application/json", Accept: "application/json" };
  const mal = await fetch(base + "/login", { method: "POST", headers: json, body: JSON.stringify({ usuario: "socio", clave: "otra-clave" }) });
  assert.strictEqual(mal.status, 401);

  const bien = await fetch(base + "/login", { method: "POST", headers: json, body: JSON.stringify({ usuario: "socio", clave: "clave-de-prueba" }) });
  assert.strictEqual(bien.status, 200);
  const cookie = bien.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly/);
  const sesion = cookie.split(";")[0];

  assert.strictEqual((await fetch(base + "/cuenta", { headers: { Accept: "application/json" } })).status, 401);
  const cuenta = await (await fetch(base + "/cuenta", { headers: { Cookie: sesion, Accept: "application/json" } })).json();
  assert.strictEqual(cuenta.usuario, "socio");

  // Una sesión alterada no sirve.
  const alterada = sesion.slice(0, -2) + (sesion.endsWith("A") ? "BB" : "AA");
  assert.strictEqual((await fetch(base + "/cuenta", { headers: { Cookie: alterada, Accept: "application/json" } })).status, 401);

  // 5 fallos seguidos bloquean la IP.
  let ultimo;
  for (let i = 0; i < 5; i++) {
    ultimo = await fetch(base + "/login", { method: "POST", headers: json, body: JSON.stringify({ usuario: "admin", clave: "123456789" }) });
  }
  assert.strictEqual(ultimo.status, 429);
  const bloqueado = await fetch(base + "/login", { method: "POST", headers: json, body: JSON.stringify({ usuario: "socio", clave: "clave-de-prueba" }) });
  assert.strictEqual(bloqueado.status, 429);
  assert.ok(Number(bloqueado.headers.get("retry-after")) > 0);

  const intentos = await (await fetch(base + "/intentos", { headers: { Cookie: sesion } })).json();
  assert.strictEqual(intentos.intentos[0].ip, "127.0.0.1");
});

test("hash de clave", () => {
  const verificar = crearVerificador({ usuario: "u", claveHash: generarHash("una-clave-larga") });
  assert.ok(verificar("u", "una-clave-larga"));
  assert.ok(!verificar("u", "otra-clave-larga"));
  assert.ok(!verificar("x", "una-clave-larga"));
});
