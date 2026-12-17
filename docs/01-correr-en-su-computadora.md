# 1. Correr la app en su computadora

Antes de subirla a la nube, pruébenla en su laptop. Así, si algo falla en AWS, saben que el problema es la red y no la app.

## Lo que necesitan

- **Node.js 18 o superior.** Revisen con `node --version`. Si no lo tienen: descarguen la versión LTS de nodejs.org (Windows y macOS) o usen el gestor de paquetes de su Linux.
- El código: `git clone <url-del-repositorio>` o descarguen el ZIP desde GitHub.

## Pasos

```bash
cd redes2-cooperativa
cp .env.example .env          # en PowerShell: copy .env.example .env
```

Abran `.env` y llenen, como mínimo:

```
COOPERATIVA_NOMBRE=Los Cuchumatanes
LOGIN_CLAVE=una-clave-de-prueba
```

Arranquen la app:

```bash
node server.js
```

Debe decir `Cooperativa Los Cuchumatanes escuchando en http://0.0.0.0:8080 (login activo)`. Abran **http://localhost:8080** en el navegador.

Si dice `ERROR: Falta COOPERATIVA_NOMBRE`, no llenaron el `.env` o no está en la misma carpeta que `server.js`.

## Probar desde la terminal

```bash
curl http://localhost:8080/health
curl http://localhost:8080/info
curl "http://localhost:8080/probar?host=127.0.0.1&puerto=8080"
curl "http://localhost:8080/probar?host=127.0.0.1&puerto=9999"
```

(En PowerShell usen `curl.exe` en lugar de `curl`.)

La tercera línea debe decir `abierto` y la cuarta, `rechazado`. ¿Por qué? Está en [`04-endpoints.md`](04-endpoints.md).

## Que un compañero entre a su app

La app escucha en `0.0.0.0`, es decir, en todas sus interfaces de red. Busquen su IP con `ipconfig` (Windows) o `ip addr` (Linux) y pídanle a un compañero en el mismo Wi-Fi que abra `http://SU_IP:8080`.

Si no entra, lo más probable es que **el firewall de su computadora** bloquee el puerto 8080. Es la misma idea que un security group en AWS. En Windows, permitan Node.js en redes privadas cuando lo pregunte.

## Pruebas automáticas

```bash
npm test
```

Deben pasar las 13.
