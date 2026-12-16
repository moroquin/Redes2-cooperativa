# 4. Las rutas de la app y qué enseña cada una

En los ejemplos, cambien `IP` por la IP pública de su instancia (o `localhost:8080` en su computadora). En PowerShell usen `curl.exe`.

## `/` — la página de inicio

Muestra **Cooperativa *su nombre*** (lo que pusieron en `COOPERATIVA_NOMBRE`), qué servidor respondió y qué IP ve la app de ustedes.

> **Para pensar:** si entran desde su casa, la IP que muestra ¿es la de su laptop (192.168.x.x)? ¿Por qué no?

## `/health` — ¿está viva?

```bash
curl http://IP/health
```

Responde `{"estado":"ok", ...}` con código 200. Un **balanceador** pide esta ruta cada pocos segundos a cada servidor: si no responde 200, deja de mandarle clientes.

## `/info` — quién respondió y a quién

```bash
curl http://IP/info
```

| Campo | Qué muestra | Qué enseña |
|---|---|---|
| `servidor.interfaces` | La IP de la tarjeta de red (por ejemplo `10.30.1.25`) | La instancia **solo conoce su IP privada** |
| `ec2.ipPublica` | La IP pública (la lee del servicio de metadatos de EC2) | La IP pública no está en la tarjeta: la traduce el **internet gateway** (NAT 1:1) |
| `ec2.zona` | `us-east-1a`, … | En qué zona de disponibilidad vive |
| `cliente.ipQueVeLaApp` | La IP de quien preguntó | Desde su casa: la IP pública de su router (NAT de su ISP) |
| `cliente.puertoDeOrigen` | Un número alto (por ejemplo 53122) | El **puerto efímero** del cliente |
| `cliente.xForwardedFor` | Vacío, o la IP original si pasó por un balanceador | Detrás de un balanceador, la app ve la IP del balanceador; la del cliente llega en esta cabecera |

## `/probar?host=…&puerto=…` — abierto, rechazado o timeout

La **app** intenta abrir una conexión TCP desde el servidor. Sirve para probar lo que ve la instancia, no lo que ve su laptop.

```bash
curl "http://IP/probar?host=example.com&puerto=443"     # abierto: hay ruta y alguien escucha
curl "http://IP/probar?host=127.0.0.1&puerto=9999"      # rechazado: llegó, pero nadie escucha (RST)
curl "http://IP/probar?host=10.30.2.50&puerto=5432"     # timeout: nadie contesta (security group, o no existe)
curl "http://IP/probar?host=no-existe.invalid&puerto=80" # nombre-no-existe: falla el DNS, antes de la red
```

| Resultado | Qué pasó en la red |
|---|---|
| `abierto` | Llegó el SYN-ACK |
| `rechazado` | Llegó un RST: el equipo existe, pero no hay programa en ese puerto |
| `timeout` | No llegó nada: un security group o firewall descartó el paquete, o no hay equipo |
| `sin-ruta` | No hay ruta hacia el destino |
| `nombre-no-existe` | El DNS no encontró el nombre |

> **Experimento:** si tienen dos instancias en la misma VPC, prueben de una a la otra con y sin una regla en el security group. Sin la regla: `timeout`, nunca `rechazado`.

## `/dns?nombre=…` — el DNS del servidor

```bash
curl "http://IP/dns?nombre=example.com"
```

Muestra a qué servidor DNS pregunta la instancia (`servidoresDns`) y la respuesta, con el **TTL** de cada registro.

En Amazon Linux 2023 van a ver `127.0.0.53`: es un resolvedor local (systemd-resolved) que guarda respuestas y reenvía las preguntas al **DNS de la VPC**, que está en la **dirección base + 2** (en `10.30.0.0/16`: `10.30.0.2`), una de las 5 que AWS reserva en cada subred. Para verlo, dentro de la instancia: `resolvectl status`.

## `/lento?ms=…` — una app que tarda

```bash
curl -m 2 "http://IP/lento?ms=5000"    # curl se cansa a los 2 s
curl "http://IP/lento?ms=5000"         # espera los 5 s
```

Sirve para hablar de **tiempos de espera**: el del cliente, el del balanceador (60 s por defecto en un ALB) y el de la app. Gana el más corto.

## `/login`, `/cuenta`, `/intentos`, `/logout`

Ver [`05-seguridad-y-login.md`](05-seguridad-y-login.md).

## Los logs

Cada petición deja una línea JSON. En EC2:

```bash
journalctl -u cooperativa -f
```

```json
{"t":"2026-12-21T20:15:03.120Z","ip":"190.56.10.20","metodo":"GET","ruta":"/info","estado":200,"ms":3}
```

Así se ven los logs que lee un analista de seguridad o CloudWatch.
