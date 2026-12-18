# 3. Desplegar la app en EC2, pieza por pieza

Tiempo: 45 a 60 minutos. Costo: unos centavos, **si al final borran todo** ([`06-borrar-todo.md`](06-borrar-todo.md)).

Van a armar a mano cada pieza que necesita una app para llegar a internet: la red, el firewall, el servidor, la app y el servicio que la mantiene viva. Al final de cada paso hay una **comprobación**: no sigan si no les sale.

Trabajen todo en la región **us-east-1 (N. Virginia)**. Donde diga `SU_NOMBRE`, pongan su nombre o carné.

```
Internet ──► Internet gateway ──► Route table ──► Subred pública 10.30.1.0/24 ──► Security group ──► Instancia :80 ──► app (systemd)
                                  └──────────────── VPC 10.30.0.0/16 ─────────────────────────────┘
```

## Paso 1. La VPC

**VPC → Your VPCs → Create VPC**

| Campo | Valor |
|---|---|
| Resources to create | **VPC only** (no usen "VPC and more": esta vez lo arman ustedes) |
| Name tag | `coop-vpc-SU_NOMBRE` |
| IPv4 CIDR | `10.30.0.0/16` |
| IPv6 | No IPv6 CIDR block |

**Comprobación:** la VPC aparece como *Available*. ¿Cuántas direcciones caben en un `/16`?

## Paso 2. La subred pública

**VPC → Subnets → Create subnet**

| Campo | Valor |
|---|---|
| VPC | `coop-vpc-SU_NOMBRE` |
| Subnet name | `coop-publica-SU_NOMBRE` |
| Availability Zone | `us-east-1a` |
| IPv4 subnet CIDR | `10.30.1.0/24` |

Después: seleccionen la subred → **Actions → Edit subnet settings** → marquen **Enable auto-assign public IPv4 address** → Save.

**Comprobación:** la subred dice *Available IPv4 addresses: 251*. Un `/24` tiene 256: ¿cuáles 5 se reserva AWS?

> Por ahora esta subred **no es pública**: solo tiene el nombre. Lo que la hace pública es la ruta del paso 4.

## Paso 3. El internet gateway

**VPC → Internet gateways → Create internet gateway**

1. Name tag: `coop-igw-SU_NOMBRE` → Create.
2. **Actions → Attach to VPC** → `coop-vpc-SU_NOMBRE` → Attach.

**Comprobación:** el estado es **Attached**. Un internet gateway sin adjuntar no sirve para nada.

## Paso 4. La route table

**VPC → Route tables → Create route table**

1. Name: `coop-rt-publica-SU_NOMBRE`, VPC: `coop-vpc-SU_NOMBRE` → Create.
2. Pestaña **Routes → Edit routes → Add route**: Destination `0.0.0.0/0`, Target **Internet Gateway** → `coop-igw-SU_NOMBRE` → Save.
3. Pestaña **Subnet associations → Edit subnet associations** → marquen `coop-publica-SU_NOMBRE` → Save.

**Comprobación:** la tabla tiene dos rutas:

| Destination | Target | Para qué |
|---|---|---|
| `10.30.0.0/16` | `local` | Tráfico dentro de la VPC (la crea AWS, no se puede borrar) |
| `0.0.0.0/0` | `igw-…` | Todo lo demás, a internet |

Ahora sí la subred es pública.

## Paso 5. El security group (solo SSH, por ahora)

**EC2 → Security Groups → Create security group**

| Campo | Valor |
|---|---|
| Name | `coop-sg-SU_NOMBRE` |
| Description | `App de la cooperativa` |
| VPC | `coop-vpc-SU_NOMBRE` |
| Inbound rules | **Una sola**: Type **SSH**, Source **My IP** |
| Outbound rules | Dejen la que viene (todo permitido) |

A propósito **no** abran todavía el puerto 80: lo harán en el paso 9, para ver qué pasa sin él.

## Paso 6. La instancia

**EC2 → Instances → Launch instance**

| Campo | Valor |
|---|---|
| Name | `coop-SU_NOMBRE` |
| AMI | **Amazon Linux 2023** (la primera de la lista) |
| Instance type | **t3.micro** |
| Key pair | **Create new key pair**: `lab-key`, tipo RSA, formato `.pem`. Se descarga una sola vez: guárdenla |
| Network settings → **Edit** | VPC `coop-vpc-SU_NOMBRE`, subred `coop-publica-SU_NOMBRE`, Auto-assign public IP **Enable** |
| Firewall | **Select existing security group** → `coop-sg-SU_NOMBRE` |
| Storage | 8 GB gp3 (el valor por defecto) |
| **Advanced details → Shutdown behavior** | **Terminate** ← así, cuando se apague, se borra sola |

Dejen **User data** vacío. **Launch instance.**

**Comprobación:** en *Instances*, la instancia pasa a *Running* y tiene una **Public IPv4 address**. Anoten también la **Private IPv4 address**: debe empezar con `10.30.1.`.

## Paso 7. Entrar por SSH y programar el apagado

Desde su laptop (en Windows: PowerShell o Git Bash), en la carpeta donde quedó `lab-key.pem`:

```bash
chmod 400 lab-key.pem                      # en Windows no hace falta (ver nota abajo)
ssh -i lab-key.pem ec2-user@IP_PUBLICA
```

Lo **primero** que hacen al entrar:

```bash
sudo shutdown -h +120
```

La instancia se apaga (y, por el *Shutdown behavior*, se borra) en 2 horas, aunque se les olvide. Para ver cuándo: `date` y súmenle 2 horas; para cancelarlo: `sudo shutdown -c` (y entonces **ustedes** son responsables de terminarla).

> Windows: si SSH se queja de que el `.pem` tiene permisos muy abiertos, clic derecho en el archivo → Propiedades → Seguridad → Opciones avanzadas → deshabiliten la herencia y dejen solo a su usuario.

**Comprobación:** ejecuten `ip addr show` (o `hostname -I`). La instancia **solo ve su IP privada** `10.30.1.x`, no la pública. ¿Quién traduce la una a la otra?

## Paso 8. Instalar la app

Todo dentro de la instancia:

```bash
# Node.js 22 y git. En Amazon Linux 2023 el ejecutable se llama node-22.
sudo dnf install -y git nodejs22
node-22 --version
command -v node-22                         # anoten la ruta: la usa el servicio del paso 10

# Bajar la app a /opt/cooperativa.
sudo git clone https://github.com/moroquin/Redes2-cooperativa.git /opt/cooperativa
cd /opt/cooperativa

# Un usuario del sistema, sin clave ni shell, solo para correr la app.
sudo useradd --system --home-dir /opt/cooperativa --shell /sbin/nologin coop

# Un secreto al azar para firmar las sesiones: cópienlo.
openssl rand -hex 32

# La configuración.
sudo cp .env.example .env
sudo nano .env
```

En `nano`, llenen:

```
COOPERATIVA_NOMBRE=Los Cuchumatanes
PUERTO=80
LOGIN_CLAVE=una-clave-de-prueba-larga
SESION_SECRETO=(peguen aquí lo que dio openssl)
```

Guarden con **Ctrl+O**, Enter, y salgan con **Ctrl+X**. No usen una clave que usen en otro lado: en este laboratorio viaja por HTTP, sin cifrar ([`05-seguridad-y-login.md`](05-seguridad-y-login.md)).

Por último, que el archivo sea del usuario `coop` y nadie más pueda leer la clave:

```bash
sudo chown -R coop:coop /opt/cooperativa
sudo chmod 600 /opt/cooperativa/.env
ls -l /opt/cooperativa/.env               # debe decir -rw------- coop coop
```

Arránquenla a mano, solo para probar:

```bash
sudo node-22 server.js
```

Debe decir `Cooperativa Los Cuchumatanes escuchando en http://0.0.0.0:80 (login activo)`. **Déjenla corriendo** y sigan al paso 9.

## Paso 9. Abrir el puerto 80

Desde **su laptop** (otra terminal):

```bash
curl -m 10 http://IP_PUBLICA
```

Debe fallar con **timeout**: la app está escuchando, pero el security group descarta los paquetes sin responder.

Ahora, en la consola: **EC2 → Security Groups → `coop-sg-SU_NOMBRE` → Edit inbound rules → Add rule**: Type **HTTP**, Source **Anywhere-IPv4 (0.0.0.0/0)** → Save.

Repitan el `curl` (sin tocar la instancia): ahora responde. Abran también `http://IP_PUBLICA` en el navegador (con **http**, no https). Debe decir **Cooperativa Los Cuchumatanes**.

Vuelvan a la terminal de la instancia y detengan la app con **Ctrl+C**. Repitan el `curl`: ahora dice **connection refused**. La red llega, pero ya nadie escucha en el 80.

| Lo que ve `curl` | Qué significa |
|---|---|
| Timeout | El paquete no llegó o nadie contestó: security group, ruta, IP pública |
| Connection refused | El paquete llegó, pero no hay programa en ese puerto |
| Respuesta HTML | Todo bien |

## Paso 10. El servicio de systemd

Corriendo a mano, la app se muere al cerrar la terminal y corre como root. Para que arranque sola, se reinicie si falla y corra sin privilegios, se instala como **servicio**.

Lean primero el archivo, que explica cada línea:

```bash
cat /opt/cooperativa/despliegue/cooperativa.service
```

Si `command -v node-22` les dio una ruta distinta de `/usr/bin/node-22`, corríjanla en la línea `ExecStart` después de copiarlo. Instálenlo:

```bash
sudo cp /opt/cooperativa/despliegue/cooperativa.service /etc/systemd/system/
sudo systemctl daemon-reload               # systemd relee sus archivos
sudo systemctl enable --now cooperativa    # arranca ahora y en cada encendido
systemctl status cooperativa               # debe decir active (running); salgan con q
```

**Comprobación:**

```bash
sudo ss -tlnp | grep :80                   # quién escucha en el 80: node-22, usuario coop
journalctl -u cooperativa -f               # los logs en vivo (Ctrl+C para salir)
```

Con `journalctl` abierto, recarguen la página en el navegador: aparece una línea por cada petición, con **la IP que la app ve de ustedes**.

## Paso 11. Probar la app

Desde su laptop:

```bash
curl http://IP_PUBLICA/health
curl http://IP_PUBLICA/info
```

Y en el navegador, `http://IP_PUBLICA/login` con el usuario `socio` y su clave, luego `/cuenta`. Qué enseña cada ruta: [`04-endpoints.md`](04-endpoints.md).

## Si no abre

Revisen en orden, del borde de la red hacia la app:

| Pregunta | Cómo revisarlo |
|---|---|
| ¿La instancia tiene IP pública? | EC2 → la instancia → *Public IPv4 address* |
| ¿El internet gateway está adjunto a su VPC? | VPC → Internet gateways → *Attached* |
| ¿La subred tiene ruta al internet gateway? | VPC → Route tables → la asociada a la subred → `0.0.0.0/0 → igw-…` |
| ¿El security group permite el 80? | EC2 → la instancia → *Security* → Inbound rules |
| ¿La app está corriendo? | `systemctl status cooperativa` |
| ¿Por qué no arranca? | `journalctl -u cooperativa -n 50` |

Pista: `curl -m 10 http://IP_PUBLICA` desde su laptop. **Timeout** → red o security group. **Connection refused** → la red llega, pero la app no escucha en el 80.

> **Experimento:** quiten la ruta `0.0.0.0/0` de la route table y repitan el `curl`. ¿Timeout o refused? ¿Y el SSH? Vuelvan a ponerla.

## Cambiar el nombre de la cooperativa después

```bash
sudo nano /opt/cooperativa/.env            # cambien COOPERATIVA_NOMBRE
sudo systemctl restart cooperativa
```

## Al terminar

Terminen la **instancia**, pero **dejen la VPC**: no cobra y la usan en las prácticas 2 y 3. Al final del curso, borren todo en el orden de [`06-borrar-todo.md`](06-borrar-todo.md).
