# 6. Borrar todo al terminar (obligatorio)

> Desde la práctica 2 ([`07-capa-de-datos.md`](07-capa-de-datos.md)), al terminar cada práctica **terminen solo las instancias** (paso 1) y dejen la red: no cobra y la usan en la siguiente. El resto de esta guía es para el final del curso.

El apagado automático es una red de seguridad, no un plan. **Al terminar cada laboratorio**, borren en este orden. Todo en la región donde trabajaron (us-east-1).

## 1. La instancia

**EC2 → Instances** → seleccionen la instancia → **Instance state → Terminate instance**.

Esperen a que diga **Terminated**. Esto borra también su disco y libera su IP pública.

*Stop* **no es lo mismo**: una instancia detenida sigue teniendo su disco, que cobra.

## 2. Lo que hayan creado además

Si el laboratorio lo pidió, bórrenlo **antes** que la VPC:

| Recurso | Dónde | Ojo |
|---|---|---|
| Balanceador | EC2 → Load balancers → Delete | Luego EC2 → Target groups → Delete |
| Zona de Route 53 (práctica 3) | Route 53 → Hosted zones → borren los registros y después la zona | Cobra USD 0.50 al mes; gratis si la borran antes de 12 horas |
| NAT gateway | VPC → NAT gateways → Delete | Tarda 1–2 minutos. Después liberen su Elastic IP |
| Elastic IP | EC2 → Elastic IPs → Release | Cobra mientras exista |
| Endpoint de S3 (práctica 2) | VPC → Endpoints → Delete | No cobra, pero si queda, la VPC no se deja borrar |

## 3. La VPC (si crearon una)

**VPC → Your VPCs** → su VPC → **Actions → Delete VPC**. Borra con ella las subredes, las route tables, el internet gateway y los security groups.

Si se queja de que algo está en uso, casi siempre es una instancia que todavía no termina o una interfaz de red de un balanceador o un NAT. Esperen un minuto y repitan.

**No borren la VPC *default***: no cobra y algunas guías la usan.

## 4. Revisar que no quedó nada

1. En la consola, abran **CloudShell** (el ícono `>_` arriba a la derecha).
2. Suban `scripts/revisar-costos.sh` (*Actions → Upload file*) o péguenlo con un editor.
3. Córranlo:

```bash
bash revisar-costos.sh
```

Debe terminar con:

```
TODO LIMPIO: no quedó nada que cobre en las regiones revisadas.
```

Si dice `QUEDAN N COSAS QUE COBRAN`, bórrenlas y vuelvan a correrlo. Si no recuerdan en qué región trabajaron: `bash revisar-costos.sh --todas`.

**Tomen captura de la pantalla `TODO LIMPIO`**: es parte de la entrega.

## 5. La key pair (opcional)

**EC2 → Key pairs** → bórrenla si no la van a usar más. No cobra, pero es una buena costumbre: menos llaves sueltas, menos riesgo.

## Si les llegó un correo de cobro

1. Corran `bash revisar-costos.sh --todas` y borren lo que aparezca.
2. Revisen **Billing → Bills** para ver qué servicio cobró.
3. Si no saben de dónde salió el cobro, abran un caso en **Support Center → Create case → Account and billing** (es gratis).
