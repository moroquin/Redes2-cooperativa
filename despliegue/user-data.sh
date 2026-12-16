#!/bin/bash
# ======================================================================
#  User data para EC2 (Amazon Linux 2023): instala la app de su cooperativa.
#  Péguenlo completo en: Launch instance → Advanced details → User data.
#  CAMBIEN SOLO LAS TRES LÍNEAS DE ABAJO.
# ======================================================================
COOPERATIVA_NOMBRE="Mi Cooperativa"        # el nombre de SU cooperativa
LOGIN_CLAVE="cambien-esta-clave-123"       # al menos 8 caracteres; no usen una clave real suya
APAGAR_EN_MINUTOS=120                      # la instancia se apaga sola (y se borra si eligieron Terminate)
# ======================================================================

REPO="https://github.com/CAMBIAR-USUARIO/redes2-cooperativa.git"   # lo llena el docente

set -euxo pipefail
# Todo lo que pasa aquí queda en /var/log/cloud-init-output.log

# 1. Primero el apagado automático: aunque algo falle después, la instancia no queda encendida.
shutdown -h "+${APAGAR_EN_MINUTOS}" "Apagado automático del laboratorio"
echo "Esta instancia se apaga sola a las $(date -d "+${APAGAR_EN_MINUTOS} min" '+%H:%M UTC')." > /etc/motd

# 2. Node.js y git (Amazon Linux 2023 instala el ejecutable como node-22).
dnf install -y git nodejs22 || dnf install -y git nodejs
NODE="$(command -v node-22 || command -v node)"

# 3. La app, en /opt/cooperativa, con un usuario sin privilegios.
useradd --system --home-dir /opt/cooperativa --shell /sbin/nologin coop || true
git clone --depth 1 "$REPO" /opt/cooperativa
cat > /opt/cooperativa/.env <<ENV
COOPERATIVA_NOMBRE=${COOPERATIVA_NOMBRE}
PUERTO=80
LOGIN_USUARIO=socio
LOGIN_CLAVE=${LOGIN_CLAVE}
SESION_SECRETO=$(openssl rand -hex 32)
CONFIAR_PROXY=no
ENV
chown -R coop:coop /opt/cooperativa
chmod 600 /opt/cooperativa/.env

# 4. Servicio de systemd: arranca solo, se reinicia si falla, logs en journalctl.
cat > /etc/systemd/system/cooperativa.service <<UNIT
[Unit]
Description=App de laboratorio: Cooperativa ${COOPERATIVA_NOMBRE}
After=network-online.target
Wants=network-online.target

[Service]
User=coop
WorkingDirectory=/opt/cooperativa
ExecStart=${NODE} server.js
Restart=on-failure
# Permite usar el puerto 80 sin ser root.
AmbientCapabilities=CAP_NET_BIND_SERVICE
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now cooperativa
