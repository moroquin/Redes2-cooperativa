# 5. Seguridad: el login de la cooperativa

El login usa el usuario `LOGIN_USUARIO` (por defecto `socio`) y la clave `LOGIN_CLAVE` de su `.env`. Es de prueba, pero hace lo que hace un login real. Y tiene un problema a propósito: **viaja por HTTP**.

## Lo que hace bien

| Medida | Dónde está | Contra qué protege |
|---|---|---|
| La clave se guarda como **hash** (scrypt), no en texto | `src/seguridad.js` → `generarHash` | Si roban el archivo, no tienen la clave |
| Comparación en **tiempo constante** (`timingSafeEqual`) | `verificarHash` | Adivinar la clave midiendo cuánto tarda la respuesta |
| El **mismo mensaje** si falla el usuario o la clave | `server.js`, `POST /login` | Descubrir qué usuarios existen |
| **Bloqueo** de la IP tras 5 fallos en 5 minutos (código 429) | `crearRegistroIntentos` | Fuerza bruta |
| Sesión **firmada** con HMAC | `crearSesiones` | Fabricar o modificar una sesión |
| Cookie `HttpOnly` y `SameSite=Strict` | `POST /login` | Robo de la cookie con JavaScript (XSS) y peticiones desde otros sitios (CSRF) |
| Cabeceras de seguridad (`Content-Security-Policy`, `X-Frame-Options`…) | `cabecerasSeguras` | Inyección de scripts, *clickjacking* |
| **Logs** de cada intento, sin la clave | `registrar` | Poder investigar después |

## Experimento 1: la clave viaja sin cifrar

En la instancia (por SSH), capturen el tráfico del puerto 80 mostrando el contenido:

```bash
sudo dnf install -y tcpdump
sudo tcpdump -i any -A -s 0 'tcp port 80 and tcp[((tcp[12:1] & 0xf0) >> 2):4] = 0x504f5354'
```

(El filtro solo muestra los paquetes que empiezan con `POST`.)

Desde su laptop, inicien sesión en `http://IP/login`. En tcpdump van a ver:

```
usuario=socio&clave=una-clave-de-prueba-larga
```

**Cualquiera en el camino** (el Wi-Fi del café, el ISP, un equipo comprometido) ve lo mismo. Por eso un login **siempre** va por HTTPS: en la nube, un certificado de ACM en el balanceador, o Let's Encrypt en el servidor. Lo vemos en D9.

## Experimento 2: fuerza bruta y bloqueo

Desde su laptop (bash o Git Bash):

```bash
for i in 1 2 3 4 5 6; do
  curl -s -o /dev/null -w "intento $i: %{http_code}\n" -d "usuario=admin&clave=prueba$i" http://IP/login
done
```

Los primeros dan `401` y desde el quinto, `429`: su IP quedó bloqueada 5 minutos. Ahora intenten con la clave correcta desde el navegador: también está bloqueada. **¿Qué problema tiene bloquear por IP** si 30 estudiantes salen a internet por la misma IP pública de la universidad?

En la instancia:

```bash
journalctl -u cooperativa | grep LOGIN_
```

Inicien sesión (desde otra red, o esperen 5 minutos) y abran `/intentos`: la lista de IPs con intentos fallidos. Un **IDS** o un servicio como **GuardDuty** hace esto a gran escala (D13).

## Experimento 3: no confíen en lo que manda el cliente

```bash
curl -H "X-Forwarded-For: 8.8.8.8" http://IP/info
```

La app muestra la cabecera, pero **no la usa** como IP del cliente (`ipQueVeLaApp` sigue siendo la suya). Si `CONFIAR_PROXY=si` estuviera activo sin un balanceador delante, un atacante podría inventar su IP y **saltarse el bloqueo**: basta con cambiar la cabecera en cada intento. Pruébenlo en su computadora con `CONFIAR_PROXY=si`.

## Experimento 4 (para discutir): `/probar` es peligroso

`/probar` deja que **cualquiera en internet** use su servidor para revisar puertos de otros equipos, incluidos los de **dentro de su VPC**. Eso se llama **SSRF** (*server-side request forgery*), y está en la lista OWASP Top 10. En esta app lo dejamos abierto porque es un laboratorio que vive 2 horas.

> ¿Cómo lo protegerían? (Pistas: pedir sesión, limitar los destinos permitidos, no exponerlo a internet, un security group de salida.)

## La clave como hash en el `.env`

En lugar de `LOGIN_CLAVE`, pueden guardar solo el hash:

```bash
node scripts/generar-hash.js "una-clave-de-prueba-larga"
# LOGIN_CLAVE_HASH=scrypt$9f1c…$a83b…
```

Copien esa línea al `.env` y borren `LOGIN_CLAVE`. Si alguien lee el `.env`, ya no ve la clave.
