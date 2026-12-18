# 8. Dos servidores, un balanceador, un nombre y HTTPS

Tiempo: 2 horas. Costo: menos de USD 0.50 de los créditos, **si al final borran el balanceador**.

> **Ojo con el costo.** Las instancias se apagan y se borran solas a las 2 horas. **El balanceador no**: cobra por hora hasta que ustedes lo borren (unos USD 0.0225 por hora, más sus dos IP públicas). Son unos USD 0.78 por día si se les olvida. Borrarlo es el paso 10.

Hasta ahora, si la instancia web se caía, la cooperativa se quedaba sin banca. Y los socios entraban con una IP y sin cifrado. En esta práctica lo arreglan:

```
                                        ┌──► web-a  10.30.1.x :80   (us-east-1a)
Socio ──HTTPS 443──► [ coop-sg-alb ] ALB┤         [ coop-sg ]
      nombre DNS                        └──► web-b  10.30.3.x :80   (us-east-1b)
                        TLS termina aquí          HTTP adentro de la VPC
```

Donde diga `SU_ALB`, pongan el nombre DNS de su balanceador. En PowerShell usen `curl.exe` en lugar de `curl`.

## La teoría en cinco minutos

| Concepto | En una línea |
|---|---|
| **DNS** | Traduce un nombre a una IP. Un registro **A** apunta a una IP; un **CNAME**, a otro nombre |
| **TTL** | Cuántos segundos se puede guardar esa respuesta antes de volver a preguntar |
| **DHCP** | Le da a cada equipo su IP, máscara, gateway y DNS. En una VPC lo hace AWS |
| **HTTP** | Petición y respuesta en texto. El código dice cómo salió: 2xx bien, 3xx redirección, 4xx error del cliente, 5xx error del servidor |
| **Application Load Balancer (ALB)** | Recibe las peticiones HTTP y las reparte. Trabaja en capa 7 |
| **Target group** | La lista de servidores a los que el balanceador puede mandar tráfico |
| **Health check** | El balanceador pide una página cada pocos segundos. Si un servidor falla, deja de mandarle tráfico |
| **TLS y certificado** | TLS cifra la conexión. El certificado dice "este servidor es quien dice ser", y lo firma una autoridad en la que confía el navegador |

## Paso 0. La base

Necesitan la red de las prácticas 1 y 2: la VPC, la subred pública `coop-publica-SU_NOMBRE` (`10.30.1.0/24`, us-east-1a), el internet gateway, `coop-rt-publica-SU_NOMBRE` y `coop-sg-SU_NOMBRE` (SSH desde My IP y 80 desde `0.0.0.0/0`). La instancia de datos no hace falta.

Si cambiaron de red, actualicen la regla de SSH con *My IP*.

## Paso 1. Una segunda subred pública

Un ALB pide subredes en **al menos dos zonas** de disponibilidad.

**VPC → Subnets → Create subnet**

| Campo | Valor |
|---|---|
| VPC | `coop-vpc-SU_NOMBRE` |
| Subnet name | `coop-publica-b-SU_NOMBRE` |
| Availability Zone | `us-east-1b` |
| IPv4 subnet CIDR | `10.30.3.0/24` |

1. **Actions → Edit subnet settings** → **Enable auto-assign public IPv4 address**.
2. En `coop-rt-publica-SU_NOMBRE` → **Subnet associations** → agreguen `coop-publica-b-SU_NOMBRE` (dejen marcada también la primera).

**Comprobación:** `coop-rt-publica-SU_NOMBRE` tiene **dos** subredes asociadas.

## Paso 2. Dos servidores web

Lancen dos instancias como en el paso 6 de [`03-desplegar-en-ec2.md`](03-desplegar-en-ec2.md) (Amazon Linux 2023, t3.micro, `lab-key`, **Shutdown behavior: Terminate**, `coop-sg-SU_NOMBRE`, IP pública **Enable**):

| Nombre | Subred |
|---|---|
| `coop-web-a-SU_NOMBRE` | `coop-publica-SU_NOMBRE` |
| `coop-web-b-SU_NOMBRE` | `coop-publica-b-SU_NOMBRE` |

Generen **un solo** secreto de sesión, en cualquiera de las dos: `openssl rand -hex 32`. Las dos lo van a compartir: si fueran distintos, la sesión que firma una no la aceptaría la otra.

En **cada** instancia, por SSH:

```bash
sudo shutdown -h +120                      # siempre lo primero
sudo dnf install -y git nodejs22 tcpdump bind-utils
sudo git clone https://github.com/moroquin/Redes2-cooperativa.git /opt/cooperativa
sudo useradd --system --home-dir /opt/cooperativa --shell /sbin/nologin coop
sudo cp /opt/cooperativa/.env.example /opt/cooperativa/.env
sudo nano /opt/cooperativa/.env
```

En `.env`, **igual en las dos**:

```
COOPERATIVA_NOMBRE=(el nombre de su cooperativa)
PUERTO=80
LOGIN_CLAVE=(una clave de prueba de al menos 8 caracteres)
SESION_SECRETO=(el mismo secreto en las dos)
CONFIAR_PROXY=si
```

```bash
sudo chown -R coop:coop /opt/cooperativa
sudo chmod 600 /opt/cooperativa/.env
sudo cp /opt/cooperativa/despliegue/cooperativa.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now cooperativa
curl http://localhost/health
```

**Comprobación:** desde su laptop, `http://IP_PUBLICA/health` responde en las **dos** IP públicas.

**Miren el DHCP.** En cualquiera de las dos:

```bash
ip addr show            # ¿dice "dynamic"? Esa IP se la dio un servidor DHCP
resolvectl status       # ¿qué servidor DNS recibió?
```

Nadie configuró a mano la IP, el gateway ni el DNS: los entregó el DHCP de la VPC.

## Paso 3. El security group del balanceador

**EC2 → Security Groups → Create security group**

| Campo | Valor |
|---|---|
| Name | `coop-sg-alb-SU_NOMBRE` |
| VPC | `coop-vpc-SU_NOMBRE` |
| Inbound rules | **HTTP** (80) desde `0.0.0.0/0` y **HTTPS** (443) desde `0.0.0.0/0` |

## Paso 4. El target group

**EC2 → Target groups → Create target group**

| Campo | Valor |
|---|---|
| Target type | **Instances** |
| Name | `coop-tg-SU_NOMBRE` (máximo 32 caracteres) |
| Protocol : Port | **HTTP : 80** |
| VPC | `coop-vpc-SU_NOMBRE` |
| Health check path | **`/health`** |
| Advanced health check settings | Healthy threshold **2**, Unhealthy threshold **2**, Timeout **5**, Interval **10** |

En la siguiente pantalla marquen las dos instancias → **Include as pending below** → Create.

**Comprobación:** las dos aparecen en la pestaña *Targets*, todavía como *unused*: ningún balanceador usa el grupo.

## Paso 5. El balanceador

**EC2 → Load balancers → Create load balancer → Application Load Balancer**

| Campo | Valor |
|---|---|
| Name | `coop-alb-SU_NOMBRE` |
| Scheme | **Internet-facing** |
| VPC | `coop-vpc-SU_NOMBRE` |
| Availability Zones | `us-east-1a` → `coop-publica-…` y `us-east-1b` → `coop-publica-b-…` |
| Security groups | **Solo** `coop-sg-alb-SU_NOMBRE` (quiten el *default*) |
| Listener | **HTTP : 80** → Forward to `coop-tg-SU_NOMBRE` |

Tarda de 2 a 5 minutos en pasar de *Provisioning* a *Active*. Copien su **DNS name**: es `SU_ALB`.

**Comprobación:** en el target group, las dos instancias están **Healthy**, y `http://SU_ALB` abre su cooperativa.

**¿Quién responde?** Ejecuten varias veces desde su laptop:

```bash
curl http://SU_ALB/info
```

Miren `servidor.hostname` y `ec2.zona`: cambian de una petición a otra. Miren también `cliente`:

| Campo | Qué es ahora |
|---|---|
| `ipDelSocket` | La IP privada del **balanceador**: es quien abre la conexión con su instancia |
| `xForwardedFor` | La IP pública de **ustedes**: la agrega el balanceador |
| `ipQueVeLaApp` | La de `X-Forwarded-For`, porque pusieron `CONFIAR_PROXY=si` |

## Paso 6. Cerrar la puerta de atrás

Todavía se puede entrar directo a cada instancia por su IP pública, sin pasar por el balanceador. En `coop-sg-SU_NOMBRE` → **Edit inbound rules**:

1. Borren la regla **HTTP desde `0.0.0.0/0`**.
2. **Antes de agregar la nueva**, esperen 30 segundos y prueben: `curl -i -m 15 http://SU_ALB/health`. Anoten el código HTTP y cómo están los targets.
3. Agreguen **HTTP (80)** con origen **`coop-sg-alb-SU_NOMBRE`**. Esperen a que vuelvan a *Healthy*.

**Comprobación:**

```bash
curl -m 5 http://IP_PUBLICA_WEB_A/health     # timeout: directo ya no se puede
curl http://SU_ALB/health                    # ok: por el balanceador sí
```

## Paso 7. Tumbar un servidor

En `coop-web-b`: `sudo systemctl stop cooperativa`. De inmediato, desde su laptop:

```bash
for i in $(seq 1 20); do curl -s -o /dev/null -w "%{http_code} " http://SU_ALB/health; sleep 2; done; echo
```

En PowerShell:

```text
1..20 | % { curl.exe -s -o NUL -w "%{http_code} " http://SU_ALB/health; Start-Sleep 2 }
```

Al principio puede aparecer algún **502**: el balanceador le mandó la petición a un servidor donde ya nadie escucha. Después de dos health checks fallidos, todo es 200: solo usa `web-a`.

Revisen el target group (`web-b` *Unhealthy*) y vuelvan a encenderla: `sudo systemctl start cooperativa`.

| Código | Quién lo dice | Qué suele significar |
|---|---|---|
| 502 Bad Gateway | El balanceador | El servidor rechazó la conexión o respondió algo que no se entiende |
| 503 Service Unavailable | El balanceador | El target group no tiene servidores registrados |
| 504 Gateway Timeout | El balanceador | El servidor no contestó a tiempo (por ejemplo, un security group descarta el SYN) |

## Paso 8. Los nombres

**1. El nombre del balanceador.** Desde su laptop:

```bash
nslookup SU_ALB
```

Devuelve **más de una IP**: una por zona. Por eso nunca se apunta a la IP de un balanceador, siempre a su nombre: las IP pueden cambiar. En `coop-web-a`, `dig SU_ALB` muestra además el **TTL**.

**2. Un nombre privado.** Primero, en **VPC → su VPC → Actions → Edit VPC settings**, marquen **Enable DNS resolution** y **Enable DNS hostnames**. Después, **Route 53 → Hosted zones → Create hosted zone**:

| Campo | Valor |
|---|---|
| Domain name | `coop.internal` |
| Type | **Private hosted zone** |
| VPC | Region us-east-1, `coop-vpc-SU_NOMBRE` |

Dentro de la zona, **Create record**: nombre `web-b`, tipo **A**, valor la **IP privada** de `coop-web-b`, TTL **60**.

```bash
curl "http://SU_ALB/dns?nombre=web-b.coop.internal"     # pregunta la instancia: sí existe
nslookup web-b.coop.internal                            # pregunta su laptop: no existe
```

El mismo nombre existe o no según **a quién le preguntan**: la zona privada solo la conoce el DNS de su VPC. Puede tardar un minuto en responder.

> Una zona cuesta USD 0.50 al mes, pero **no se cobra si la borran antes de 12 horas**. Bórrenla hoy (paso 10).

## Paso 9. HTTPS

Un certificado de verdad exige ser dueño de un dominio. Aquí van a firmar uno ustedes mismos (**autofirmado**): cifra igual, pero ningún navegador confía en él. Esa diferencia es lo que hay que entender.

**1. Crear e importar el certificado.** En **CloudShell** (el ícono `>_`), en us-east-1:

```bash
openssl req -x509 -newkey rsa:2048 -nodes -days 30 \
  -keyout clave.pem -out cert.pem \
  -subj "/CN=banca.coop.test" -addext "subjectAltName=DNS:banca.coop.test"

openssl x509 -in cert.pem -noout -subject -issuer -dates

aws acm import-certificate --region us-east-1 \
  --certificate fileb://cert.pem --private-key fileb://clave.pem

rm clave.pem
```

Fíjense: `subject` (de quién es) e `issuer` (quién lo firma) son **el mismo**. Eso es autofirmado.

**2. El listener.** En el balanceador → **Listeners → Add listener**: **HTTPS : 443** → Forward to `coop-tg-SU_NOMBRE` → certificado **From ACM**: `banca.coop.test`.

**3. Probar.**

```bash
curl https://SU_ALB/health          # falla: ¿qué dice del certificado?
curl -k https://SU_ALB/health       # -k: cifra, pero no verifica quién es
curl -kv https://SU_ALB/health      # el detalle: versión de TLS, subject, issuer, fechas
```

Abran `https://SU_ALB` en el navegador, lean la advertencia y miren el certificado. Solo en **este** laboratorio, porque el sitio es suyo, pueden continuar. Comparen con el candado de un sitio real.

> `-k` sirve para este experimento. En un sistema real, desactivar la verificación deja entrar a cualquiera que se haga pasar por el servidor.

**4. Mandar todo a HTTPS.** En el listener **HTTP : 80** → **Edit** → cambien la acción a **Redirect to URL**: HTTPS, 443, código **301**.

```bash
curl -i http://SU_ALB/health        # 301 y la cabecera Location: https://…
```

**5. ¿Hasta dónde llega el cifrado?** En **las dos** instancias:

```bash
sudo tcpdump -n -A -i any 'tcp port 80'
```

Desde su laptop: `curl -k https://SU_ALB/info`. En la que atendió se lee la petición **en claro** (busquen `GET /info` y `X-Forwarded-Proto: https`; las de `/health` son del balanceador). TLS **termina en el balanceador**: de ahí a la instancia viaja HTTP.

## Paso 10. Borrar (obligatorio, en este orden)

1. **EC2 → Load balancers** → `coop-alb` → **Delete**. Es lo que más cobra.
2. **EC2 → Target groups** → `coop-tg` → Delete.
3. **Route 53** → `coop.internal` → borren el registro `web-b` y después la zona.
4. **EC2 → Instances** → terminen **las dos**.
5. **Certificate Manager** → borren `banca.coop.test` (no cobra; si dice *in use*, esperen a que termine de borrarse el balanceador).
6. En **CloudShell**, suban la versión actual de `scripts/revisar-costos.sh` y ejecuten `bash revisar-costos.sh`. Debe decir `TODO LIMPIO`.

**La red se queda** para la próxima práctica: no cobra.

## Si no funciona

| Problema | Qué revisar |
|---|---|
| Targets *Unhealthy* | ¿La app corre (`systemctl status cooperativa`)? ¿El path es `/health`? ¿`coop-sg` permite 80 desde `coop-sg-alb`? |
| `SU_ALB` da timeout | ¿El balanceador está *Active*? ¿Es *Internet-facing*? ¿`coop-sg-alb` permite 80 y 443? ¿Las dos subredes están en `coop-rt-publica`? |
| 503 | El target group está vacío: registren las instancias |
| Entro a `/login` y me vuelve a pedir la clave | `SESION_SECRETO` es distinto en las dos instancias |
| `/info` muestra la IP del balanceador como cliente | Falta `CONFIAR_PROXY=si` o reiniciar la app |
| `web-b.coop.internal` no resuelve en la instancia | ¿La zona está asociada a su VPC? ¿Activaron *DNS hostnames* y *DNS resolution*? Esperen un minuto |
| No aparece el certificado en el listener | ACM es por región: tiene que estar en us-east-1 |
