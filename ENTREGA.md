# Carrito robot con micro-ROS, IA y simulación: documento de entrega

## 1. Qué es el proyecto
Un sistema distribuido para controlar un carrito robot desde una aplicación web. Se le puede hablar en lenguaje natural ("busca la botella", "avanza 2 segundos y gira a la derecha"); el carrito ve con su cámara y una IA decide cómo moverse.

El sistema funciona igual con dos carritos:
- **Carrito real:** kit LAFVIN "ESP32 Camera 4WD Robot Car" (ESP32-CAM, puente H L298N y 4 motores).
- **Carrito simulado:** el mismo carrito en una casa virtual de 5 habitaciones, con física y cámara virtual. Habla exactamente el mismo protocolo ROS 2 que el real.

## 2. Arquitectura
```
 Navegador (Vue 3)                                    Docker
 ┌──────────────┐  REST /api   ┌──────────────┐  HTTP   ┌──────────────────────────────────┐
 │ Carrito      │─────────────▶│ Backend Node │────────▶│ Puente HTTP→ROS 2 (rclpy)        │
 │ API carrito  │  GraphQL     │ (Express)    │         │ Agente micro-ROS (UDP 8888)      │
 │ OmniVLA      │  + WebSocket │              │         │ Carrito simulado (opcional)      │
 │ Simulador    │──────────┐   └──────┬───────┘         └───────────────┬──────────────────┘
 └──────────────┘          ▼          │                                 │ ROS 2: /carrito/cmd,
                   ┌──────────────┐   ├─▶ OpenRouter (GPT-4o): texto     │ /carrito/estado,
                   │ Apollo Server│   ├─▶ VML (Flask) → OpenRouter: visión│ /carrito/info
                   │ (GraphQL)    │   ├─▶ OmniVLA-edge (CPU)            ▼
                   └──────────────┘   ├─▶ MongoDB Atlas      ESP32-CAM (firmware micro-ROS)
                                      └─▶ Flask + SQLite     o carrito simulado en la casa virtual
```

| Pieza | Tecnología | Rol |
|---|---|---|
| Firmware del carrito | C++ / micro_ros_arduino (ROS 2 Humble), ESP32 | Mueve los motores con PWM y arranque suave; sirve la cámara por HTTP; descubre solo al agente en la red |
| Agente micro-ROS | Docker (`microros/micro-ros-agent`) | Conecta el ESP32 (UDP) con ROS 2 |
| Puente | Python + rclpy | Convierte HTTP en mensajes ROS 2 y espera la respuesta del carrito |
| Backend | Node.js + Express | API REST; interpreta órdenes con GPT-4o; orquesta visión, OmniVLA y simulador |
| GraphQL | Apollo Server 5 | Consultas, mutaciones y **suscripciones en tiempo real** (WebSocket) |
| Frontend | Vue 3 | Vistas Carrito, API del carrito, OmniVLA y Simulador |
| Visión | VML (Flask) + modelos de visión de OpenRouter | Describe la imagen y decide el movimiento ("llegué" al objetivo) |
| Navegación | OmniVLA-edge (PyTorch, CPU) | Modelo visión-lenguaje-acción: foto + meta → trayectoria |
| Datos | MongoDB Atlas, Flask + SQLite | Robots, recorridos y estadísticas |
| Despliegue | Docker Compose + Docker Hub + Caddy | 7 imágenes públicas `andres20487/carrito-*`; para publicar, Caddy (contraseña) y túnel de Cloudflare (HTTPS) |

## 3. Funcionalidades
1. **Control:** manual, por órdenes en lenguaje natural (GPT-4o las convierte en pasos) y detención.
2. **Visión:** "busca la botella". El carrito toma una foto, la IA describe la escena y decide cómo moverse. "Ir hasta el objetivo" repite mirar → decidir → moverse hasta que la IA dice que llegó.
3. **OmniVLA:** navegación con un modelo visión-lenguaje-acción hacia un lugar, objeto o posición. Corre en CPU, sin GPU.
4. **API del carrito:** cada operación por **REST o GraphQL**, con la petición y la respuesta visibles. Incluye un modo **lenguaje natural**, en el que la IA elige la operación, y la actividad en vivo por suscripciones.
5. **Simulador:** casa virtual con mapa en vivo, cámara en primera persona y choques (el carrito frena a 20 cm de un obstáculo).
6. **Ir a una habitación** ("ve a la cocina", "llévame al baño"): calcula la ruta entre habitaciones con búsqueda en anchura (BFS) sobre las puertas, igual que el proyecto de robots, y la recorre corrigiendo su posición tras cada movimiento. El viaje se ve en vivo en el mapa. Solo funciona con el carrito simulado, porque el real no sabe dónde está.

## 4. El carrito simulado
El simulador reemplaza al hardware **sin cambiar ninguna otra pieza**: se suscribe a `/carrito/cmd` y publica `/carrito/estado` y `/carrito/info`, igual que el firmware. Así se demuestra el desacople que da ROS 2: la aplicación no sabe si al otro lado hay un ESP32 o un programa.

- **Casa:** `ros2/simulador/casa.json`. Es el mismo plano que el proyecto de robots: Garaje(3) — Cocina(1) — Sala(4) — Habitación(5), y Baño(2) debajo de la Sala. Tiene muebles y objetos (botella, pelota, cubo, cama, sofá, nevera, etc.).
- **Cámara virtual:** `ros2/simulador/mundo.py`. Raycasting con numpy y Pillow, a 640×480, unos 20–90 ms por imagen en CPU.
- **Física:** 0.5 m/s y 200°/s, las mismas velocidades que supone el backend. Choca con paredes y muebles.
- **Prueba realizada:** desde la Cocina, con "la botella", la IA no la veía y giró para buscarla. Cuando la encontró, se acercó en 4 pasos y respondió "llegué" a 0.6 m.

## 5. El hardware
El sistema se probó con el carrito real: movimiento en las 4 direcciones, cámara, órdenes por texto y visión. Durante las pruebas, **dos módulos ESP32-CAM se dañaron**. Se calentaron mucho y dejaron de arrancar el programa, incluso solo con USB.
- **Causa probable:** el regulador de 5 V del puente H L298N, que en estos módulos puede dejar pasar el voltaje de las baterías (~12 V) al pin de 5 V del ESP32-CAM.
- **Recomendación para un montaje nuevo:** alimentar el ESP32-CAM aparte, con 5 V de un power bank, uniendo solo los GND.

Por eso la demostración final usa el carrito simulado. Es el mismo software, el mismo protocolo y las mismas operaciones.

## 6. Cómo ejecutarlo
Con Docker Desktop abierto, un solo comando levanta todo, incluidos VML y OmniVLA:
```powershell
.\iniciar.ps1           # abre http://localhost:8090 con el carrito simulado
.\iniciar.ps1 -Publico  # además da un enlace https público con contraseña (túnel de Cloudflare)
.\detener.ps1
```
Las imágenes están en <https://hub.docker.com/u/andres20487>. Detalles de la publicación en internet en [NUBE.md](NUBE.md). Para correr cada pieza por separado y desarrollar, ver [COMO_CORRER.md](COMO_CORRER.md).

## 7. Estructura
| Carpeta | Contenido |
|---|---|
| `01_fundamentos/` | App web: Vue (`src/`), backend Node (`backend/`), Flask (`flask_service/`) |
| `ros2/` | Puente HTTP→ROS 2, carrito simulado, casa virtual, anunciador del agente, Dockerfile del agente |
| `carrito_cam/` | Firmware del carrito con cámara (ESP32-CAM) y su documentación |
| `graphql/` | Ejemplos de GraphQL/Apollo (presentación 7) y el GraphQL del carrito con suscripciones |
| `VML/` | Servicio de visión (OpenRouter, BLIP, OpenCV) |
| `omnivla/` | Servicio OmniVLA-edge en CPU |
| `docker-compose.yml` | Todo el sistema en contenedores (`iniciar.ps1` / `detener.ps1`) |
| `docker-compose.nube.yml`, `nube/` | Servidor en la nube: HTTPS, contraseña y scripts de Azure |
| `CONTEXTO_COMPLETO.md` | Historial técnico detallado: decisiones, problemas y soluciones |
