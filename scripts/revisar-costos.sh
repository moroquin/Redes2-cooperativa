#!/bin/bash
# Revisa si quedó algo encendido que cobre. Córranlo en AWS CloudShell (el ícono >_ de la consola):
#   bash revisar-costos.sh              -> revisa la región actual
#   bash revisar-costos.sh --todas      -> revisa todas las regiones (tarda 1-2 minutos)
# Solo LEE: no borra nada.

if [[ "${1:-}" == "--todas" ]]; then
  REGIONES=$(aws ec2 describe-regions --query "Regions[].RegionName" --output text)
else
  REGIONES="${AWS_REGION:-$(aws configure get region)}"
  REGIONES="${REGIONES:-us-east-1}"
fi

pendientes=0
avisar() { echo "  [COBRA] $1"; pendientes=$((pendientes + 1)); }

for r in $REGIONES; do
  echo "== Región $r"
  for id in $(aws ec2 describe-instances --region "$r" --filters "Name=instance-state-name,Values=pending,running,stopping,stopped" \
               --query "Reservations[].Instances[].InstanceId" --output text); do
    avisar "Instancia $id (termínenla: EC2 → Instances → Terminate)"
  done
  for ip in $(aws ec2 describe-addresses --region "$r" --query "Addresses[].PublicIp" --output text); do
    avisar "Elastic IP $ip (libérenla: EC2 → Elastic IPs → Release)"
  done
  for nat in $(aws ec2 describe-nat-gateways --region "$r" --filter "Name=state,Values=pending,available" \
                --query "NatGateways[].NatGatewayId" --output text); do
    avisar "NAT gateway $nat (bórrenlo: VPC → NAT gateways → Delete)"
  done
  for lb in $(aws elbv2 describe-load-balancers --region "$r" --query "LoadBalancers[].LoadBalancerName" --output text 2>/dev/null); do
    avisar "Balanceador $lb (bórrenlo: EC2 → Load balancers → Delete)"
  done
  for vol in $(aws ec2 describe-volumes --region "$r" --filters "Name=status,Values=available" --query "Volumes[].VolumeId" --output text); do
    avisar "Volumen suelto $vol (bórrenlo: EC2 → Volumes → Delete)"
  done
  for vpc in $(aws ec2 describe-vpcs --region "$r" --filters "Name=is-default,Values=false" --query "Vpcs[].VpcId" --output text); do
    echo "  [aviso] VPC $vpc (no cobra sola, pero bórrenla al terminar: VPC → Your VPCs → Delete)"
  done
done

# Route 53 es global: no pertenece a ninguna región.
for zona in $(aws route53 list-hosted-zones --query "HostedZones[].Name" --output text 2>/dev/null); do
  avisar "Zona de Route 53 $zona (bórrenla si la crearon en la práctica: Route 53 → Hosted zones)"
done

echo
if [[ $pendientes -eq 0 ]]; then
  echo "TODO LIMPIO: no quedó nada que cobre en las regiones revisadas. Tomen captura de esta pantalla."
else
  echo "QUEDAN $pendientes COSAS QUE COBRAN. Bórrenlas y vuelvan a correr este script."
fi
