#!/usr/bin/env bash
# Prepara el servidor Ubuntu y levanta la app. Se corre en el servidor, dentro de la carpeta carrito:
#   bash nube/instalar.sh
# Pregunta el dominio, el usuario y la contraseña de la página la primera vez (los guarda en nube/.env).
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v docker >/dev/null; then
  echo "== Instalando Docker"
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
fi

# OmniVLA usa ~2 GB de RAM al cargar: con 4 GB de swap no se cae en una máquina pequeña
if ! swapon --show | grep -q /swapfile; then
  echo "== Creando 4 GB de swap"
  sudo fallocate -l 4G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile >/dev/null
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

if [ ! -f nube/.env ]; then
  echo "== Datos de acceso a la página"
  read -rp "Dominio (p. ej. carrito-andres.eastus.cloudapp.azure.com): " DOMINIO
  read -rp "Usuario para entrar a la página: " USUARIO
  read -rsp "Contraseña para entrar a la página: " CLAVE; echo
  HASH=$(sudo docker run --rm caddy:2 caddy hash-password --plaintext "$CLAVE")
  # Comillas simples: el hash tiene signos $ que Docker Compose no debe interpretar
  printf "DOMINIO=%s\nUSUARIO=%s\nCLAVE_HASH='%s'\n" "$DOMINIO" "$USUARIO" "$HASH" > nube/.env
  chmod 600 nube/.env
fi

echo "== Descargando las imágenes y levantando la app"
COMPOSE="sudo docker compose -f docker-compose.yml -f docker-compose.nube.yml"
$COMPOSE pull
$COMPOSE up -d --no-build --remove-orphans
$COMPOSE ps
. nube/.env
echo
echo "Listo: https://$DOMINIO  (el certificado HTTPS tarda ~1 minuto la primera vez)"
