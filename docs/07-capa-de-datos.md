# 7. La capa de datos: una subred privada

Tiempo: 60 a 75 minutos (más 30 si tienen que rearmar la práctica 1). Costo: unos centavos, **si al final terminan las instancias** ([`06-borrar-todo.md`](06-borrar-todo.md)).

Hasta ahora la cooperativa tenía un solo servidor, con IP pública. Una banca de verdad nunca deja sus datos ahí: los pone en una **subred privada**, sin IP pública y sin salida a internet, y solo deja que la app web les hable, por un solo puerto.

Van a agregar esa capa. Los datos los guarda el **servicio de datos** (`datos/servicio-datos.js`): hace el papel de la base de datos, con socios, cuentas y movimientos ficticios en memoria. No es PostgreSQL ni MySQL, pero en la red se comporta igual: escucha en un puerto (el **7000**), por defecto solo en `127.0.0.1`, y tiene su propia lista de redes permitidas, como `pg_hba.conf`.

```
                     subred pública 10.30.1.0/24 (1a)          subred privada 10.30.2.0/24 (1b)
Internet ──► igw ──► [ sg-web ]  web :80  ──── TCP 7000 ────►  [ sg-datos ]  datos :7000
                     IP pública + IP privada                    solo IP privada
                     route table pública: 0.0.0.0/0 → igw       route table privada: solo local (+ S3)
                     └────────────────────────────── VPC 10.30.0.0/16 ──────────────────────────────┘
```

Donde diga `IP_PUBLICA_WEB`, `IP_PRIVADA_WEB` e `IP_PRIVADA_DATOS`, pongan las de sus instancias.

## Desde esta práctica, la red se queda

La VPC, las subredes, las route tables, el internet gateway, los security groups y el endpoint de S3 **no cobran**. Desde ahora **no borren la VPC** al terminar: **terminen solo las instancias**. En la próxima práctica lanzan instancias nuevas en la misma red.

## Paso 0. La base: la práctica 1

Necesitan la VPC `coop-vpc-SU_NOMBRE` con la subred pública, el internet gateway, la route table y la instancia web con la app y el puerto 80 abierto: los pasos 1 a 11 de [`03-desplegar-en-ec2.md`](03-desplegar-en-ec2.md). Si borraron todo, ármenlo de nuevo; la segunda vez sale en media hora.

Si su instancia web ya tenía la app de antes, actualícenla (esta versión trae `/datos`):

```bash
sudo -u coop git -C /opt/cooperativa pull
sudo systemctl restart cooperativa
```

**Comprobación:** `http://IP_PUBLICA_WEB/datos` responde `"resultado": "sin-configurar"`.

En su laptop también necesitan el repositorio (lo van a usar en el paso 6): `git clone https://github.com/moroquin/Redes2-cooperativa.git`, o el ZIP de GitHub.

## Paso 1. La subred privada

Si la crearon en la práctica 1, ya la tienen. Si no:

**VPC → Subnets → Create subnet**

| Campo | Valor |
|---|---|
| VPC | `coop-vpc-SU_NOMBRE` |
| Subnet name | `coop-privada-SU_NOMBRE` |
| Availability Zone | `us-east-1b` |
| IPv4 subnet CIDR | `10.30.2.0/24` |

Esta vez **no** activen *auto-assign public IPv4*.

## Paso 2. La route table privada

**VPC → Route tables → Create route table**

1. Name: `coop-rt-privada-SU_NOMBRE`, VPC: `coop-vpc-SU_NOMBRE` → Create.
2. **No** agreguen rutas.
3. **Subnet associations → Edit subnet associations** → marquen `coop-privada-SU_NOMBRE` → Save.

**Comprobación:** la tabla tiene una sola ruta, `10.30.0.0/16 → local`. Sin `0.0.0.0/0`, esta subred no sale a internet ni internet entra: eso la hace **privada**.

> ¿Por qué una tabla propia y no la principal (*main*)? Porque la principal la reciben todas las subredes que no tienen otra. Si alguien le agrega `0.0.0.0/0 → igw`, todas se vuelven públicas sin que nadie lo note.

## Paso 3. El endpoint de S3 (para instalar sin internet)

La instancia privada necesita instalar Node.js con `dnf`, pero no tiene salida a internet. Los repositorios de Amazon Linux 2023 están en **S3**, y a S3 se puede llegar por un **gateway endpoint**: una puerta privada de la VPC a S3, sin internet. Es **gratis** (un NAT gateway cobra por hora).

**VPC → Endpoints → Create endpoint**

| Campo | Valor |
|---|---|
| Name tag | `coop-s3-SU_NOMBRE` |
| Type | **AWS services** |
| Services | `com.amazonaws.us-east-1.s3`, el de tipo **Gateway** (no Interface: ese cobra) |
| VPC | `coop-vpc-SU_NOMBRE` |
| Route tables | **solo** `coop-rt-privada-SU_NOMBRE` |
| Policy | Full access |

**Comprobación:** en `coop-rt-privada-SU_NOMBRE` aparece una ruta nueva: destino `pl-…` (la lista de rangos de IP de S3), target `vpce-…`. Un endpoint de tipo gateway es eso: **una ruta**.

## Paso 4. El security group de datos

**EC2 → Security Groups → Create security group**

| Campo | Valor |
|---|---|
| Name | `coop-sg-datos-SU_NOMBRE` |
| Description | `Servicio de datos` |
| VPC | `coop-vpc-SU_NOMBRE` |
| Inbound rules | **Una sola**: Type **SSH**, Source **Custom** → escriban `sg-` y elijan **`coop-sg-SU_NOMBRE`** (el de la web) |

El origen no es una IP: es **otro security group**. Quiere decir "cualquier interfaz que tenga `coop-sg-SU_NOMBRE`". Si mañana hay tres servidores web, la regla sirve para los tres.

A propósito **no** abran el 7000: lo harán en el paso 8.

## Paso 5. La instancia de datos

**EC2 → Instances → Launch instance**

| Campo | Valor |
|---|---|
| Name | `coop-datos-SU_NOMBRE` |
| AMI | **Amazon Linux 2023** |
| Instance type | **t3.micro** |
| Key pair | `lab-key` (la misma) |
| Network settings → **Edit** | VPC `coop-vpc-SU_NOMBRE`, subred `coop-privada-SU_NOMBRE`, Auto-assign public IP **Disable** |
| Firewall | **Select existing security group** → `coop-sg-datos-SU_NOMBRE` |
| **Advanced details → Shutdown behavior** | **Terminate** |

**Comprobación:** la instancia está *Running*, **no tiene Public IPv4 address**, y su IP privada empieza con `10.30.2.`. Anótenla: es `IP_PRIVADA_DATOS`.

## Paso 6. Entrar a la instancia privada, saltando por la web

Desde su laptop no hay forma de llegar a `10.30.2.x`: es una IP privada. Se entra **saltando** por la instancia web, que sí tiene IP pública y sí está en la VPC. En la carpeta donde está `lab-key.pem`:

```bash
ssh -i lab-key.pem -o ProxyCommand="ssh -i lab-key.pem -W %h:%p ec2-user@IP_PUBLICA_WEB" ec2-user@IP_PRIVADA_DATOS
```

`ProxyCommand` abre primero un SSH a la web, y desde ahí una conexión TCP al puerto 22 de la instancia de datos. Para la instancia de datos, la conexión viene de `IP_PRIVADA_WEB`, que tiene `coop-sg-SU_NOMBRE`: por eso la deja pasar la regla del paso 4. La llave nunca sale de su laptop.

Lo **primero** al entrar:

```bash
sudo shutdown -h +120
```

**Comprobación:**

```bash
ip addr show                       # solo 10.30.2.x
ip route                           # default via 10.30.2.1
curl -m 5 https://example.com      # timeout: no hay salida a internet
```

## Paso 7. Instalar el servicio de datos

Dentro de la instancia de datos:

```bash
sudo dnf install -y nodejs22       # funciona sin internet, por el endpoint de S3
node-22 --version
```

El código no se puede bajar con `git clone`: GitHub está en internet. Se copia desde su laptop, por el mismo salto. **En su laptop**, dentro de la carpeta del repositorio (y con `lab-key.pem` en esa carpeta, o con la ruta completa):

```bash
scp -i lab-key.pem -o ProxyCommand="ssh -i lab-key.pem -W %h:%p ec2-user@IP_PUBLICA_WEB" \
    datos/servicio-datos.js datos/datos.env.example despliegue/cooperativa-datos.service \
    ec2-user@IP_PRIVADA_DATOS:
```

(En PowerShell, todo en una línea y sin las `\`.)

De vuelta **en la instancia de datos**:

```bash
sudo useradd --system --home-dir /opt/cooperativa-datos --shell /sbin/nologin coop
sudo mkdir -p /opt/cooperativa-datos
sudo cp ~/servicio-datos.js ~/datos.env.example /opt/cooperativa-datos/
cd /opt/cooperativa-datos

openssl rand -hex 16                     # el token: cópienlo, lo usa también la web
sudo cp datos.env.example datos.env
sudo nano datos.env                      # peguen el token en DATOS_TOKEN; lo demás, como está
sudo chown -R coop:coop /opt/cooperativa-datos
sudo chmod 600 datos.env

sudo cp ~/cooperativa-datos.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now cooperativa-datos
systemctl status cooperativa-datos       # active (running); salgan con q
```

**Comprobación:**

```bash
sudo ss -tlnp | grep 7000                                     # 127.0.0.1:7000, node-22
curl -H "X-Token-Datos: SU_TOKEN" http://127.0.0.1:7000/estado
```

Responde con el número de socios, cuentas y movimientos. Desde la misma máquina, todo funciona.

## Paso 8. Conectar la web con los datos, rompiendo y arreglando

Ahora, en la **instancia web** (otra terminal, SSH normal a `IP_PUBLICA_WEB`):

```bash
sudo nano /opt/cooperativa/.env
```

Agreguen al final:

```
DATOS_HOST=IP_PRIVADA_DATOS
DATOS_PUERTO=7000
DATOS_TOKEN=(el mismo token del paso 7)
```

```bash
sudo systemctl restart cooperativa
```

Desde **su laptop** van a usar dos rutas de la app web: `/datos` (la web intenta llegar al servicio de datos y dice qué pasó) y `/probar` (una conexión TCP desde la web, sin HTTP). Las dos salen **desde la instancia web**: prueban la red de adentro de la VPC, no la de su casa.

```bash
curl http://IP_PUBLICA_WEB/datos
curl "http://IP_PUBLICA_WEB/probar?host=IP_PRIVADA_DATOS&puerto=7000"
```

Repítanlas después de cada cambio y anoten el `resultado`:

| # | Cambio | Dónde | `resultado` esperado | Qué pasó en la red |
|---|---|---|---|---|
| a | (ninguno todavía) | — | `timeout` | `coop-sg-datos` no tiene regla para el 7000: descarta el SYN **sin responder** |
| b | Regla de entrada **Custom TCP 7000**, origen **`coop-sg-SU_NOMBRE`** | Consola → `coop-sg-datos-SU_NOMBRE` | `rechazado` | El SYN llega, pero el servicio escucha solo en `127.0.0.1`: el sistema operativo responde **RST** |
| c | `DATOS_ESCUCHAR=0.0.0.0` y `sudo systemctl restart cooperativa-datos` | Instancia de datos → `datos.env` | `no-permitido` | La conexión TCP **sí se abre**; la **aplicación** dice que no (HTTP 403): `10.30.1.x` no está en `DATOS_PERMITIDOS` |
| d | `DATOS_PERMITIDOS=10.30.1.0/24` y reiniciar | Instancia de datos → `datos.env` | `ok` | Red, puerto, programa y permiso: todo bien |

En el paso c, revisen `sudo ss -tlnp | grep 7000`: ahora dice `0.0.0.0:7000`.

En el paso d, `/datos` muestra `ipQueVeElServicio`: ¿es la IP pública o la privada de la web?

Por último, en el navegador: `http://IP_PUBLICA_WEB/login` → `/cuenta`. Ahora dice **"Datos del servicio en 10.30.2.x:7000"** y muestra tres cuentas y los últimos movimientos.

> La escalera, de abajo hacia arriba: **red** (security group, ruta) → **puerto** (¿alguien escucha, y en qué dirección?) → **aplicación** (¿me deja pasar?). `timeout` es un problema de red; `rechazado` y `no-permitido` quieren decir que **la red ya llegó**.

## Paso 9. Experimentos

**1. Lo que viaja por el 7000.** En la instancia de datos:

```bash
sudo dnf install -y tcpdump
sudo tcpdump -n -A -i any 'tcp port 7000'
```

Recarguen `/cuenta` en el navegador. Busquen: el SYN (¿qué IP de origen trae?), la línea `X-Token-Datos:` y los saldos. Todo viaja **sin cifrar**: cualquiera que capture ese tráfico tiene el token y los datos. Ctrl+C para salir.

**2. El ping, también con security group.** En la instancia web: `ping -c 3 IP_PRIVADA_DATOS`. Falla. Agreguen a `coop-sg-datos` una regla **All ICMP - IPv4** con origen `coop-sg-SU_NOMBRE` y repitan.

**3. Las respuestas vuelven solas.** `coop-sg-SU_NOMBRE` no tiene ninguna regla de entrada desde `coop-sg-datos`, y aun así las respuestas del 7000 llegan a la web. ¿Por qué?

**4. Resolver un nombre no es llegar.** En la instancia de datos:

```bash
sudo dnf install -y bind-utils
dig @10.30.0.2 example.com          # responde: el DNS de la VPC está adentro (UDP 53)
curl -m 5 https://example.com       # timeout: no hay ruta a internet
```

**5. Sin el endpoint, sin paquetes.** En **VPC → Endpoints → `coop-s3-SU_NOMBRE` → Actions → Manage route tables**, desmarquen `coop-rt-privada`. En la instancia de datos: `sudo dnf clean all && sudo dnf makecache`. ¿Qué pasa? Vuelvan a marcar la route table y repitan.

**6. Desde internet, nada.** Desde su laptop: `curl -m 5 http://IP_PRIVADA_DATOS:7000/estado`. ¿Por qué no llega, si el security group sí permite el 7000?

## Si no funciona

| Problema | Qué revisar |
|---|---|
| El `ssh` con `ProxyCommand` da timeout | ¿`coop-sg-datos` permite SSH **desde `coop-sg-SU_NOMBRE`** (no desde My IP)? ¿Puse `IP_PRIVADA_DATOS` y no otra? |
| `Permission denied (publickey)` al saltar | Las dos partes del comando llevan `-i lab-key.pem`. |
| `dnf` se queda colgado en la instancia de datos | ¿El endpoint de S3 es de tipo **Gateway** y está asociado a `coop-rt-privada`? ¿Esa route table está asociada a la subred privada? |
| `/datos` sigue en `sin-configurar` | ¿Agregaron `DATOS_HOST` al `.env` de la **web** y reiniciaron `cooperativa`? |
| `/datos` dice `no-permitido` con HTTP 401 | El token de la web y el de `datos.env` no son iguales. |
| El servicio de datos no arranca | `journalctl -u cooperativa-datos -n 30`. Lo más común: `DATOS_TOKEN` vacío o corto. |

## Al terminar

Terminen **las dos instancias** (EC2 → Instances → Terminate). **La red se queda** para la próxima práctica: no cobra. Corran `scripts/revisar-costos.sh` en CloudShell: deben ver `TODO LIMPIO`, con un aviso por la VPC (no cobra).

Si ya terminó el curso o no van a volver a usarla, borren también el endpoint de S3 y la VPC, en el orden de [`06-borrar-todo.md`](06-borrar-todo.md).
