# Carrito robot con micro-ROS, IA y simulación

Este repositorio contiene un carrito 4WD con ESP32-CAM controlado por micro-ROS / ROS 2 desde una aplicación web Vue + Node. Tiene:
- órdenes en lenguaje natural (GPT-4o);
- visión con un VLM;
- navegación con OmniVLA;
- API REST y GraphQL;
- un **carrito simulado** en una casa virtual.

Todo corre en Docker.

## Inicio rápido (simulador)
Requisitos: Windows con **Docker Desktop**. Las imágenes se descargan de Docker Hub (`andres20487/carrito-*`).

```powershell
.\iniciar.ps1            # carrito simulado → http://localhost:8090
.\iniciar.ps1 -Publico   # además, enlace público con contraseña (Cloudflare)
.\iniciar.ps1 -Real      # carrito real (ESP32-CAM en la misma WiFi)
.\detener.ps1
```

## Archivos que no están en el repositorio
| Archivo | Cómo crearlo |
|---|---|
| `01_fundamentos/backend/.env` | Copia `backend/.env.example` y pon tu clave de OpenRouter |
| `VML/.env` | Copia `VML/.env.example` y pon tu clave de OpenRouter |
| `01_fundamentos/atlas-credentials.env` | Opcional: credenciales de MongoDB Atlas |
| `*/wifi_secreto.h` (firmwares) | Copia `wifi_secreto.h.example` y pon tu red WiFi |
| `omnivla/upstream/`, `omnivla/modelos/` | Solo para construir OmniVLA: ver [omnivla/README.md](omnivla/README.md) |
| `VML/modelos/` | Solo para los modelos locales de VML (no los usa Docker) |

## Documentación
| Archivo | Contenido |
|---|---|
| [COMO_CORRER.md](COMO_CORRER.md) | Guía de uso |
| [NUBE.md](NUBE.md) | Publicación en internet |
| [ENTREGA.md](ENTREGA.md) | Lo que se entrega |
| [CONTEXTO_COMPLETO.md](CONTEXTO_COMPLETO.md) | Historial técnico |
| [PROMPT_CONTEXTO.md](PROMPT_CONTEXTO.md) | Resumen para retomar el proyecto con un asistente de IA |
| `Informe_Carrito.docx` | Informe técnico con capturas |
| [carrito_cam/README.md](carrito_cam/README.md) | Firmware y cableado del carrito real |

---

# Primer paso del curso: micro-ROS en ESP32-CAM (WiFi/UDP) — LED toggle

Nodo `led_toggle_node` en el ESP32-CAM (AI Thinker + base ESP32-CAM-MB, COM4):
- Suscriptor `/led_toggle` (`std_msgs/Char`), usado por el proyecto `01_fundamentos` para indicar el destino:
  - `h` Habitación → LED de arriba (flash, GPIO4) encendido.
  - `s` Sala → LED de abajo (rojo, GPIO33) encendido.
  - `b` Baño → LED de arriba parpadea dos veces.
  - `x` → todo apagado.
  - `r` / `a` → alternan el flash / el rojo (pruebas manuales).
- `ros2/puente_http.py`: puente HTTP (puerto 8765) → `/led_toggle`; lo lanza `iniciar_agente.ps1`.
  `POST /comando {"letra":"h"}` → `{"confirmado": true}` si el ESP32 respondió.
- Publicador `/arduino_response` (`std_msgs/Char`): responde con la letra recibida en cada cambio.
- Reconexión automática: si el agente se reinicia o se pierde, el ESP32 recrea el nodo solo.
- `ros2/prueba_pausas.py`: prueba de diagnóstico (envía `r` con pausas y verifica las respuestas).

## Versiones
- Core ESP32 **2.0.17** (micro_ros_arduino 2.0.7 no compila con el core 3.x)
- Librería **micro_ros_arduino v2.0.7-humble** (instalada desde .zip)
- Agente: imagen Docker `microros/micro-ros-agent:humble`
- Placa en Arduino IDE: **AI Thinker ESP32-CAM** (`esp32:esp32:esp32cam`)

## Red
- WiFi debe ser de **2.4 GHz** (el ESP32 no soporta 5 GHz).
- `agent_ip` en el `.ino` = IP del PC en esa red (`ipconfig`, adaptador Wi-Fi).

## Compilar y subir (arduino-cli, o desde el Arduino IDE)
```powershell
arduino-cli compile --fqbn esp32:esp32:esp32cam led_toggle_esp32cam
arduino-cli upload  -p COM4 --fqbn esp32:esp32:esp32cam led_toggle_esp32cam
```

## Agente
```powershell
.\iniciar_agente.ps1      # firewall (requiere admin la primera vez) + docker run
```

## Probar (ROS 2 dentro del contenedor del agente)
```powershell
docker exec -it micro-ros-agent bash -c "source /opt/ros/humble/setup.bash && ros2 node list"
docker exec -it micro-ros-agent bash -c "source /opt/ros/humble/setup.bash && ros2 topic pub -1 /led_toggle std_msgs/msg/Char '{data: 114}'"
docker exec -it micro-ros-agent bash -c "source /opt/ros/humble/setup.bash && ros2 topic echo /arduino_response"
# Publicador por teclado (diapositiva 9):
docker exec -it micro-ros-agent bash -c "source /opt/ros/humble/setup.bash && python3 /ros2/keyboard_publisher.py"
```
