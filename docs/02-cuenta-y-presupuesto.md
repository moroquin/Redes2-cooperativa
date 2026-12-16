# 2. La cuenta de AWS, sin sorpresas de cobro

Háganlo **una sola vez**, antes del primer laboratorio.

## La cuenta

- Créenla en aws.amazon.com con el **plan gratuito (Free plan)**. Al momento de escribir esto (diciembre de 2026), las cuentas nuevas reciben créditos (USD 100 al registrarse, y hasta USD 100 más completando actividades) que duran 6 meses o hasta gastarse. Lean las condiciones vigentes en la página de AWS: cambian.
- Con el plan gratuito, AWS **no les cobra a la tarjeta**: cuando se acaban los créditos o el plazo, la cuenta se cierra si no la pasan a un plan de pago. Aun así, cuiden los créditos: si se gastan, se quedan sin laboratorio.
- **Activen MFA** en el usuario raíz (Security credentials → Assign MFA device). Una cuenta sin MFA es el primer objetivo de un atacante.

## La alerta de presupuesto (5 minutos)

1. En la consola busquen **Billing and Cost Management** → **Budgets** → **Create budget**.
2. Elijan la plantilla **Monthly cost budget** (presupuesto mensual).
3. Monto: **USD 5**. Correo: el suyo.
4. Crear.

AWS les manda un correo cuando el gasto del mes pase el 85 % y el 100 % de USD 5, y cuando el pronóstico pase del 100 %. Si les llega ese correo, entren y borren lo que quedó (ver [`06-borrar-todo.md`](06-borrar-todo.md)).

## Qué cuesta y qué no (región us-east-1, aproximado)

| Recurso | Costo | En los laboratorios |
|---|---|---|
| VPC, subredes, route tables, internet gateway, security groups | Gratis | Sí |
| Instancia `t3.micro` | ~USD 0.0104 por hora | Sí, 2 horas como máximo |
| IP pública IPv4 | USD 0.005 por hora, mientras exista | Sí, se libera al terminar la instancia |
| Disco de 8 GB (gp3) | ~USD 0.08 al mes | Se borra con la instancia |
| **NAT gateway** | ~USD 0.045 por hora **+ tráfico** | **No lo creen** salvo que la práctica lo pida, y bórrenlo enseguida |
| **Balanceador (ALB/NLB)** | ~USD 0.0225 por hora + uso | Solo si la práctica lo pide, y bórrenlo enseguida |
| **Elastic IP sin asociar** | Cobra mientras exista | No la creen |
| Base de datos RDS | Varía | No la creen |

**Un laboratorio de 2 horas con una t3.micro cuesta unos USD 0.03.** Lo caro es lo que **se queda encendido**: un NAT gateway olvidado un mes son más de USD 30.

## Las tres reglas

1. **Una región:** trabajen siempre en **us-east-1 (N. Virginia)**. Es más fácil encontrar lo que crearon.
2. **Apagado automático:** al entrar a la instancia, lo primero es `sudo shutdown -h +120`, y al lanzarla elijan *Shutdown behavior: Terminate*: así se apaga y se borra a las 2 horas (ver [`03-desplegar-en-ec2.md`](03-desplegar-en-ec2.md)).
3. **Revisar al final:** corran `scripts/revisar-costos.sh` en CloudShell hasta que diga `TODO LIMPIO`.
