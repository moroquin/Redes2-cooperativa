// Genera el hash de una clave para LOGIN_CLAVE_HASH en .env.
//   node scripts/generar-hash.js "mi-clave-larga"
const { generarHash } = require("../src/seguridad");

const clave = process.argv[2];
if (!clave || clave.length < 8) {
  console.error('Uso: node scripts/generar-hash.js "una clave de al menos 8 caracteres"');
  process.exit(1);
}
console.log(`LOGIN_CLAVE_HASH=${generarHash(clave)}`);
