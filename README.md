# Cooperativa — app de laboratorio de Redes de Computadoras 2

La banca en línea de **su propia cooperativa**: una aplicación pequeña para practicar redes en AWS. No es para aprender a programar: es para **ver la red** (rutas, puertos, security groups, DNS, balanceadores, HTTPS, ataques de fuerza bruta) con algo que funciona desde el primer minuto.

- Hecha en **JavaScript (Node.js 18 o superior)**, con **cero dependencias**: no hay que correr `npm install`.
- Se configura con un archivo `.env`: ahí ponen **el nombre de su cooperativa**.
- En EC2 se instala sola con un *user data* y **se apaga sola a las 2 horas**, para que no les cobren de más.

## Empezar

| Quiero… | Lean |
|---|---|
| Correrla en mi computadora | [`docs/01-correr-en-su-computadora.md`](docs/01-correr-en-su-computadora.md) |
| Preparar mi cuenta de AWS sin sorpresas de cobro | [`docs/02-cuenta-y-presupuesto.md`](docs/02-cuenta-y-presupuesto.md) |
| Subirla a una instancia EC2 | [`docs/03-desplegar-en-ec2.md`](docs/03-desplegar-en-ec2.md) |
| Saber qué hace cada ruta y qué enseña | [`docs/04-endpoints.md`](docs/04-endpoints.md) |
| Probar el login y la seguridad | [`docs/05-seguridad-y-login.md`](docs/05-seguridad-y-login.md) |
| **Borrar todo al terminar** | [`docs/06-borrar-todo.md`](docs/06-borrar-todo.md) |

## Las rutas

| Ruta | Qué hace |
|---|---|
| `GET /` | "Cooperativa *su nombre*" y la lista de rutas |
| `GET /health` | `{"estado":"ok"}`: para el health check de un balanceador |
| `GET /info` | Quién respondió (IP privada, IP pública, zona) y qué IP ve la app del cliente |
| `GET /probar?host=…&puerto=…` | Una conexión TCP desde el servidor: **abierto, rechazado o timeout** |
| `GET /dns?nombre=…` | Resuelve un nombre con el DNS que usa el servidor |
| `GET /lento?ms=…` | Responde tarde a propósito (máximo 30 s) |
| `GET/POST /login` | Inicio de sesión de prueba, con bloqueo tras 5 intentos fallidos |
| `GET /cuenta` | Página protegida (requiere sesión) |
| `GET /intentos` | Intentos de ingreso fallidos por IP (requiere sesión) |
| `POST /logout` | Cierra la sesión |

## Archivos

```
server.js                 las rutas (empiecen a leer aquí)
src/config.js             lee el .env
src/seguridad.js          claves con hash, sesiones firmadas, bloqueo por intentos
src/red.js                probar puertos, DNS, metadatos de EC2
src/paginas.js            el HTML
despliegue/user-data.sh   instala la app en EC2 (Amazon Linux 2023)
scripts/revisar-costos.sh revisa en CloudShell si quedó algo que cobre
scripts/generar-hash.js   genera el hash de una clave
test/app.test.js          pruebas: npm test
```

## Para el docente

1. Publiquen este repositorio en GitHub (público, para que la instancia lo pueda clonar sin credenciales).
2. En [`despliegue/user-data.sh`](despliegue/user-data.sh), cambien `REPO=` por la URL del repositorio.
3. Prueben un despliegue completo antes de la clase ([`docs/03-desplegar-en-ec2.md`](docs/03-desplegar-en-ec2.md)) y corran `scripts/revisar-costos.sh` al final.

Datos ficticios.

## Licencia

Copyright (C) 2026 Oliver Sierra

Este proyecto es software libre: puede redistribuirlo y/o modificarlo bajo los términos de la [Licencia Pública General GNU](LICENSE) publicada por la Free Software Foundation, ya sea la versión 3 de la licencia o (a su elección) cualquier versión posterior. Se distribuye sin ninguna garantía. Consulte el archivo [`LICENSE`](LICENSE) para más detalles.
