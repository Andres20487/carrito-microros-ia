# Imagen carrito-agente: agente micro-ROS (ROS 2 Humble) + puente HTTP → ROS 2 + carrito simulado opcional.
# Es lo mismo que levanta iniciar_agente.ps1, pero con los scripts dentro de la imagen (sin montar carpetas).
#   docker run -p 8888:8888/udp -p 8765:8765 andres20487/carrito-agente
#   docker run -p 8888:8888/udp -p 8765:8765 -p 8766:8766 -e SIMULADO=1 andres20487/carrito-agente
FROM microros/micro-ros-agent:humble

# Pillow y una fuente con tildes para la cámara virtual del carrito simulado (numpy ya viene en la imagen)
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3-pil fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

COPY puente_http.py carrito_simulado.py docker-entrypoint.sh /ros2/
COPY simulador /ros2/simulador
# Por si el script se guardó con finales de línea de Windows
RUN sed -i 's/\r$//' /ros2/docker-entrypoint.sh

ENV SIMULADO=0
# 8888/udp: agente micro-ROS; 8765: puente HTTP; 8766: cámara del carrito simulado
EXPOSE 8888/udp 8765 8766

ENTRYPOINT ["/bin/bash", "/ros2/docker-entrypoint.sh"]
CMD ["udp4", "--port", "8888", "-v4"]
