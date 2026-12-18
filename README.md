# Cooperativa — app de laboratorio de Redes de Computadoras 2

La banca en línea de **su propia cooperativa**: una aplicación pequeña para practicar redes en AWS. No es para aprender a programar: es para **ver la red** (rutas, puertos, security groups, DNS, balanceadores, HTTPS, ataques de fuerza bruta) con algo que funciona desde el primer minuto.

- Hecha en **JavaScript (Node.js 18 o superior)**, con **cero dependencias**: no hay que correr `npm install`.
- Se configura con un archivo `.env`: ahí ponen **el nombre de su cooperativa**.
- En EC2 la instalan ustedes, pieza por pieza: VPC, subred, internet gateway, route table, security group, instancia y servicio de systemd.

## Empezar

| Quiero… | Lean |
|---|---|
| Correrla en mi computadora | [`docs/01-correr-en-su-computadora.md`](docs/01-correr-en-su-computadora.md) |
| Preparar mi cuenta de AWS sin sorpresas de cobro | [`docs/02-cuenta-y-presupuesto.md`](docs/02-cuenta-y-presupuesto.md) |
| Armar la red y subirla a una instancia EC2 | [`docs/03-desplegar-en-ec2.md`](docs/03-desplegar-en-ec2.md) |
| Saber qué hace cada ruta y qué enseña | [`docs/04-endpoints.md`](docs/04-endpoints.md) |
| Probar el login y la seguridad | [`docs/05-seguridad-y-login.md`](docs/05-seguridad-y-login.md) |
| **Borrar todo al terminar** | [`docs/06-borrar-todo.md`](docs/06-borrar-todo.md) |
| Agregar la capa de datos en una subred privada (práctica 2) | [`docs/07-capa-de-datos.md`](docs/07-capa-de-datos.md) |
| Poner dos servidores detrás de un balanceador, con DNS y HTTPS (práctica 3) | [`docs/08-balanceador-dns-https.md`](docs/08-balanceador-dns-https.md) |

## Las rutas

| Ruta | Qué hace |
|---|---|
| `GET /` | "Cooperativa *su nombre*" y la lista de rutas |
| `GET /health` | `{"estado":"ok"}`: para el health check de un balanceador |
| `GET /info` | Quién respondió (IP privada, IP pública, zona) y qué IP ve la app del cliente |
| `GET /probar?host=…&puerto=…` | Una conexión TCP desde el servidor: **abierto, rechazado o timeout** |
| `GET /dns?nombre=…` | Resuelve un nombre con el DNS que usa el servidor |
| `GET /datos` | ¿Llega la app al servicio de datos? `timeout`, `rechazado`, `no-permitido` u `ok` |
| `GET /lento?ms=…` | Responde tarde a propósito (máximo 30 s) |
| `GET/POST /login` | Inicio de sesión de prueba, con bloqueo tras 5 intentos fallidos |
| `GET /cuenta` | Página protegida (requiere sesión): saldos y movimientos, del servicio de datos si hay uno |
| `GET /intentos` | Intentos de ingreso fallidos por IP (requiere sesión) |
| `POST /logout` | Cierra la sesión |

## Archivos

```
server.js                 las rutas (empiecen a leer aquí)
src/config.js             lee el .env
src/seguridad.js          claves con hash, sesiones firmadas, bloqueo por intentos
src/red.js                probar puertos, DNS, metadatos de EC2
src/datos.js              le pide los datos al servicio de datos
src/paginas.js            el HTML
despliegue/cooperativa.service  el servicio de systemd para EC2
datos/servicio-datos.js   el servicio de datos (hace de base de datos, con datos ficticios)
datos/datos.env.example   su configuración
despliegue/cooperativa-datos.service  su servicio de systemd
scripts/revisar-costos.sh revisa en CloudShell si quedó algo que cobre
scripts/generar-hash.js   genera el hash de una clave
test/app.test.js          pruebas: npm test
```

## Cómo crece la cooperativa

En cada práctica le agregan una pieza a la misma red de AWS, como lo haría una cooperativa real:

| Práctica | Clase | Lo que se agrega | Guía |
|---|---|---|---|
| 1 | D7–D8 | La red pública y la app web: VPC, subred, internet gateway, route table, security group, instancia, systemd | [`docs/03`](docs/03-desplegar-en-ec2.md) |
| 2 | D8 | La capa de datos en una subred privada: security groups encadenados, salto por SSH, endpoint de S3 | [`docs/07`](docs/07-capa-de-datos.md) |
| 3 | D9 | Dos servidores web en dos zonas detrás de un balanceador, nombres en DNS, HTTPS | [`docs/08`](docs/08-balanceador-dns-https.md) |
| 4 | D11 | Network ACLs, firewall en la instancia y una instancia NAT para que la subred privada salga a internet | próximamente |
| 5 | D12 | Una VPN (WireGuard) desde su laptop, "la oficina", hasta la subred privada | próximamente |
| 6 | D13 | Flow logs y alertas: quién intentó entrar | próximamente |

Datos ficticios: el servicio de datos no es una base de datos real, pero en la red se comporta como una (un puerto, una dirección donde escucha, una lista de redes permitidas). Así no hay que instalar nada más.

## Licencia

Copyright (C) 2026 Oliver Sierra

Este proyecto es software libre: puede redistribuirlo y/o modificarlo bajo los términos de la [Licencia Pública General GNU](LICENSE) publicada por la Free Software Foundation, ya sea la versión 3 de la licencia o (a su elección) cualquier versión posterior. Se distribuye sin ninguna garantía. Consulte el archivo [`LICENSE`](LICENSE) para más detalles.
