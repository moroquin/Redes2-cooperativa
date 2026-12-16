# 3. Desplegar la app en una instancia EC2

Tiempo: 15 minutos. Costo: unos centavos, **si al final borran todo** ([`06-borrar-todo.md`](06-borrar-todo.md)).

Necesitan una VPC con una subred pública: una route table con `0.0.0.0/0 → internet gateway`. Si no la tienen, usen la VPC *default* de la región o la que armaron en la práctica del viernes.

## 1. Preparar el user data

Abran [`despliegue/user-data.sh`](../despliegue/user-data.sh) y cambien **solo** las tres líneas de arriba:

```bash
COOPERATIVA_NOMBRE="Los Cuchumatanes"
LOGIN_CLAVE="una-clave-de-prueba-larga"
APAGAR_EN_MINUTOS=120
```

No usen una clave que usen en otro lado: en este laboratorio la clave viaja por HTTP, sin cifrar (lo van a comprobar en [`05-seguridad-y-login.md`](05-seguridad-y-login.md)).

## 2. Lanzar la instancia

Consola → región **us-east-1** → **EC2** → **Launch instance**:

| Campo | Valor |
|---|---|
| Name | `coop-SU_NOMBRE` |
| AMI | **Amazon Linux 2023** (la primera de la lista) |
| Instance type | **t3.micro** |
| Key pair | Creen una (`lab-key`, tipo RSA, formato `.pem`) o usen la que ya tienen |
| Network settings → Edit | Su VPC, una **subred pública**, *Auto-assign public IP*: **Enable** |
| Security group | Creen uno, `coop-sg`, con dos reglas: **SSH (22)** desde **My IP** y **HTTP (80)** desde **Anywhere (0.0.0.0/0)** |
| Storage | 8 GB gp3 (el valor por defecto) |
| **Advanced details → Shutdown behavior** | **Terminate** ← importante: así, cuando se apague sola, se borra |
| **Advanced details → User data** | Peguen **todo** el archivo `user-data.sh` ya modificado |

**Launch instance.**

## 3. Esperar y entrar

1. Esperen 2 o 3 minutos: la instancia arranca, instala Node.js, descarga la app y la levanta.
2. Copien la **Public IPv4 address** de la instancia.
3. Abran `http://IP_PUBLICA` en el navegador (con **http**, no https). Debe decir **Cooperativa Los Cuchumatanes**.

## Si no abre

Usen el método del curso, en orden:

| Pregunta | Cómo revisarlo |
|---|---|
| ¿La instancia tiene IP pública? | EC2 → la instancia → *Public IPv4 address* |
| ¿La subred tiene ruta al internet gateway? | VPC → Route tables → la de la subred → `0.0.0.0/0 → igw-…` |
| ¿El security group permite el 80 desde su IP? | EC2 → la instancia → *Security* |
| ¿La app está corriendo? | Entren por SSH (abajo) y corran `systemctl status cooperativa` |
| ¿Terminó el user data? | `sudo tail -50 /var/log/cloud-init-output.log` |

Pista: `curl -m 10 http://IP_PUBLICA` desde su laptop. **Timeout** → red o security group. **Connection refused** → la red llega, pero la app no escucha en el 80.

## Entrar por SSH

```bash
ssh -i lab-key.pem ec2-user@IP_PUBLICA
```

(En Windows, si se queja de los permisos del `.pem`: clic derecho → Propiedades → Seguridad → que solo su usuario tenga acceso.)

Ya adentro:

```bash
systemctl status cooperativa          # ¿está corriendo?
journalctl -u cooperativa -f          # los logs en vivo (Ctrl+C para salir)
sudo ss -tlnp                         # ¿quién escucha en qué puerto?
cat /etc/motd                         # a qué hora se apaga sola
```

## Cambiar el nombre de la cooperativa después

```bash
sudo nano /opt/cooperativa/.env       # cambien COOPERATIVA_NOMBRE
sudo systemctl restart cooperativa
```

## ¿Necesitan más tiempo?

La instancia se apaga sola a las 2 horas. Para cancelar el apagado: `sudo shutdown -c`. Para programar otro: `sudo shutdown -h +60`. **Si lo cancelan, ustedes son responsables de terminarla.**
