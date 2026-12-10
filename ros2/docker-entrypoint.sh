#!/bin/bash
# Arranque de la imagen carrito-agente: puente HTTP (y carrito simulado si SIMULADO=1) y el agente micro-ROS.
# Los argumentos son los del agente (por defecto: udp4 --port 8888 -v4).
set -e
source "/opt/ros/$ROS_DISTRO/setup.bash"
source /uros_ws/install/local_setup.bash

python3 -u /ros2/puente_http.py &
if [ "$SIMULADO" = "1" ]; then
    echo "Carrito SIMULADO activo (cámara falsa en el puerto 8766). No conectes el carrito real a la vez."
    python3 -u /ros2/carrito_simulado.py &
fi

exec ros2 run micro_ros_agent micro_ros_agent "$@"
