# Contexto completo del proyecto: micro-ROS + ESP32 + carrito + IA

Este documento resume todo el trabajo de la conversación: qué se construyó, con qué herramientas, cómo se conecta cada pieza, qué problemas aparecieron y cómo se resolvieron, y qué falta. Para **correr** el proyecto día a día, la guía corta es [COMO_CORRER.md](COMO_CORRER.md).

---

## 1. Resumen

| Parte | Qué hace | Estado |
|-------|----------|--------|
| **ESP32-CAM + micro-ROS** | Enciende sus LEDs según mensajes ROS 2 enviados por WiFi | ✅ Funciona |
| **LEDs por habitación** | El usuario dice una actividad ("quiero dormir") y se enciende el LED de esa habitación | ✅ Funciona |
| **Asistente de la casa** (vista Robots) | Lo mismo, sin elegir un robot; "me voy" apaga todo | ✅ Funciona |
| **Carrito ESP32 WROOM-32** | Avanza, retrocede y gira por micro-ROS; frena ante obstáculos | ✅ Funciona con movimiento real |
| **Órdenes en lenguaje natural** (vista Carrito) | "avanza 2 segundos y gira a la derecha" → GPT-4o → pasos | ✅ Funciona |
| **Visión con VML** (tarjeta Visión) | Foto → modelo de visión de OpenRouter → descripción + decisión | ✅ Funciona; los modelos gratuitos a veces se saturan |
| **OmniVLA** (vista OmniVLA) | Foto + meta → modelo visión-lenguaje-acción → trayectoria | ✅ Funciona en CPU sin mover el carrito; ⏳ falta probarlo con el carrito en movimiento |
| **Carrito con cámara** (kit LAFVIN, `carrito_cam/`) | ESP32-CAM 4WD: mismo protocolo, cámara por WiFi y descubrimiento automático del agente | ✅ Funciona (con baterías cargadas) |
| **API del carrito** (`/carrito-api` + `graphql/07_carrito`) | Cada operación por REST o GraphQL, suscripciones en vivo y carrito simulado (`iniciar_agente.ps1 -Simulado`) | ✅ Probado con el simulador |
| **Simulador: casa virtual** (`ros2/carrito_simulado.py`, `ros2/simulador/`, vista `/simulador`) | El carrito en la casa de 5 habitaciones: física, choques y cámara virtual en CPU; todas las operaciones funcionan | ✅ Probado (visión encontró la botella y dijo "llegué") |
| **Hardware** | Dos módulos ESP32-CAM se dañaron (sospecha: regulador de 5 V del L298N); ver `ENTREGA.md` | ⚠️ Sin ESP32 disponible: se usa el simulador |
| **Docker Hub** (`docker-compose.yml`) | 5 imágenes públicas (`andres20487/carrito-*`): frontend (nginx), backend, GraphQL, Flask y agente | ✅ Probado con `docker compose` y el simulador |
| **GraphQL y Apollo** (`graphql/`) | Los 5 ejemplos de la presentación 7, actualizados, y una capa GraphQL sobre la API del proyecto | ✅ Funciona; Jikan no se pudo probar en vivo desde la red de prueba |

---

## 2. Material de partida

| Recurso | Uso |
|---------|-----|
| `Guia de instalacion II.pdf` | Guía del curso para instalar micro-ROS |
| `sp32ros.pptx.pdf` | Presentación del curso. Su diapositiva 9 trae el nodo de teclado (tenía un error, ver §11) |
| `recursos.txt` | Enlaces del curso |
| [Tutorial de Hackster](https://www.hackster.io/514301/micro-ros-on-esp32-using-arduino-ide-1360ca) y [video de YouTube](https://youtu.be/RdbH1-_UMBQ) | micro-ROS en ESP32 con Arduino IDE |
| `01_fundamentos/` | Proyecto previo del curso (Vue + Node + MongoDB + Flask) en el que se integró todo |
| `VML/` | Proyecto previo de modelos de visión y lenguaje (OpenRouter, BLIP, OpenCV), reutilizado para la visión del carrito |
| `conexion_real/` y `carrito/conexionactual/` | Fotos del cableado real del carrito |
| [OmniVLA](https://github.com/NHirose/OmniVLA) ([artículo](https://arxiv.org/abs/2509.19480)) | Modelo de navegación integrado como módulo nuevo |

---

## 3. Hardware

### ESP32-CAM-MB (LEDs)
- Puerto **COM4** (USB-SERIAL CH340).
- LED de arriba (flash): **GPIO 4**, HIGH = encendido.
- LED rojo de atrás: **GPIO 33**, LOW = encendido.

### Carrito: ESP32 WROOM-32
- Puerto **COM5** (Silicon Labs CP210x). Chip ESP32-D0WD-V3.
- Puente H **L298N** (HW-095), dos motores amarillos (TT) y un sensor ultrasónico **HC-SR04**.
- Los pines se sacaron del programa MicroPython que tenía la placa antes (respaldado, ver §6).

| L298N / sensor | ESP32 |
|----------------|-------|
| IN1 / IN2 (motor izquierdo) | GPIO 18 / GPIO 5 |
| IN3 / IN4 (motor derecho) | GPIO 33 / GPIO 25 |
| ENA / ENB | Jumper con su pin de al lado (o cable a 3V3). **Sin esto el motor no gira** |
| Bornera 12V | **+** de la fuente de motores (puede pasar por el switch) |
| Bornera GND | **−** de la fuente **y** GND del ESP32 (tierra común obligatoria) |
| Bornera 5V | V5 del ESP32 |
| OUT1/OUT2, OUT3/OUT4 | Motores |
| HC-SR04 TRIG / ECHO | GPIO 26 / GPIO 27 |

**Alimentación de los motores:**
- El adaptador de **5 V y 1 A** no alcanza: el L298N pierde unos 2 V.
- El de **12 V y 1 A** sirve.
- El convertidor buck-boost USB se recomendó en **8 V** (los motores reciben ~6 V) y 1.5 A si permite limitar corriente.
- Siempre medir la polaridad con el multímetro: el L298N no tiene protección contra polaridad invertida.

---

## 4. Red

| Dato | Valor |
|------|-------|
| WiFi | Hotspot del celular **BrCiro**, en **2.4 GHz** (el ESP32 no ve 5 GHz). La contraseña está en los `.ino` |
| IP del PC en BrCiro | **192.168.137.90**. Antes fue .199: el hotspot la puede cambiar |
| `agent_ip` en los `.ino` | **192.168.137.90**. Debe coincidir con la IP del PC |
| IP del carrito | Asignada por el hotspot (se vio .103 y .248) |

| Puerto | Servicio |
|--------|----------|
| UDP 8888 | Agente micro-ROS (Docker) |
| 8765 | Puente HTTP → ROS 2 (dentro del contenedor del agente) |
| 3000 | Backend Node/Express |
| 5000 | Flask (estadísticas de recorridos) |
| **8081** | Frontend Vue. **No 8080**: en este PC ese puerto lo ocupa un reenvío de UniFi OS Server hacia WSL |
| 7860 | Servicio VML |
| 7870 | Servicio OmniVLA |
| 4000–4005 | Ejemplos de GraphQL (`graphql/`); el 4005 es la capa GraphQL sobre el backend |

**Firewall:** regla de entrada "micro-ROS UDP" para el puerto 8888, creada a mano con permisos de administrador. Node y el puerto 8080/8081 ya estaban permitidos.

---

## 5. Arquitectura

```
                         ┌──────────── PC (Windows) ─────────────────────────────────────┐
Navegador / celular ───▶ │ Vue (8081) ──/api──▶ Node/Express (3000) ──▶ MongoDB Atlas      │
                         │                        │   ├─▶ Flask (5000) ─▶ SQLite            │
                         │                        │   ├─▶ OpenRouter (GPT-4o): texto       │
                         │                        │   ├─▶ VML (7860) ─▶ OpenRouter: visión │
                         │                        │   ├─▶ OmniVLA (7870): modelo en CPU    │
                         │                        │   └─HTTP─▶ Puente (8765) ─┐            │
                         │                        Docker: agente micro-ROS ◀──┘ ROS 2       │
                         └──────────────────────────────────┬─────────────────────────────┘
                                                            │ UDP 8888, WiFi BrCiro
                                          ┌─────────────────┴─────────────────┐
                                     ESP32-CAM (LEDs)               ESP32 WROOM-32 (carrito)
```

**Cómo se habla con las placas:**
1. Node hace un `POST` HTTP al **puente** (`ros2/puente_http.py`).
2. El puente corre con `rclpy` dentro del contenedor del agente y publica en un tópico ROS 2.
3. El **agente micro-ROS** reenvía el mensaje por UDP al ESP32.
4. El ESP32 actúa y responde por otro tópico.
5. El puente espera esa respuesta y la devuelve a Node.

### Tópicos ROS 2
| Tópico | Tipo | Dirección | Contenido |
|--------|------|-----------|-----------|
| `/led_toggle` | `std_msgs/Char` | PC → ESP32-CAM | `h` habitación, `s` sala, `b` baño (parpadeo), `x` apagar, `r`/`a` alternar un LED |
| `/arduino_response` | `std_msgs/Char` | ESP32-CAM → PC | Eco de la letra (confirmación) |
| `/carrito/cmd` | `std_msgs/String` | PC → carrito | `"<id> <acción> <ms>"`. Acciones: `f` adelante, `b` atrás, `l` izquierda, `r` derecha, `s` detener |
| `/carrito/estado` | `std_msgs/String` | carrito → PC | `"<id> ok"`, `"<id> obstaculo <cm>"`, `"<id> interrumpido"`, `"<id> error"` |

### Puente HTTP (`ros2/puente_http.py`, puerto 8765)
| Ruta | Qué hace |
|------|----------|
| `GET /salud` | `{ok, esp32Conectado, carritoConectado}` (cuenta suscriptores de los tópicos) |
| `POST /comando {letra}` | Publica en `/led_toggle` y espera la confirmación hasta 2 s |
| `POST /carrito {accion, ms}` | Publica en `/carrito/cmd` y espera `/carrito/estado` hasta ms/1000 + 3 s |

**Ojo:** `carritoConectado` puede quedar en `true` con sesiones viejas aunque el carrito ya no hable con el agente. El síntoma real es "sin respuesta del carrito" (ver §11).

---

## 6. Firmware

**Herramientas:**
- `arduino-cli` con el core **ESP32 2.0.17**. No usar 3.x: micro_ros_arduino no es compatible.
- Librería **micro_ros_arduino v2.0.7-humble** (precompilada), instalada desde el zip del release porque la instalación por git falló.
- FQBN: `esp32:esp32:esp32cam` para la ESP32-CAM y `esp32:esp32:esp32` para el carrito.
- esptool: `C:\Users\Usuario\AppData\Local\Arduino15\packages\esp32\tools\esptool_py\4.5.1\esptool.exe`.

**Patrón común en las dos placas:**
- Máquina de estados de reconexión: `WAITING_AGENT → AGENT_AVAILABLE → AGENT_CONNECTED → AGENT_DISCONNECTED`, con `rmw_uros_ping_agent`.
- `WiFi.setSleep(false)`: sin esto la placa dejaba de responder tras unos mensajes.
- Transporte: `set_microros_wifi_transports(ssid, password, agent_ip, 8888)`.

### `led_toggle_esp32cam/led_toggle_esp32cam.ino`
- Suscriptor `/led_toggle` y publicador `/arduino_response`.
- `h`: flash encendido. `s`: rojo encendido. `b`: parpadeo doble no bloqueante del flash. `x`: todo apagado. `r`/`a`: alternar un LED.

### `carrito/carrito_microros/carrito_microros.ino`
- Nodo `carrito_node`.
- Cada orden dura un tiempo y el carrito **se detiene solo**:
  - Mínimo 100 ms y máximo 10 s.
  - Una orden nueva interrumpe la anterior.
  - Al perder el agente, se detiene.
- Al avanzar mide la distancia cada 60 ms y frena si hay un obstáculo a **menos de 20 cm**.
- Los giros son sobre su eje: las dos ruedas giran en sentidos contrarios.

### Respaldo
`carrito/respaldo/firmware_original.bin` es la flash completa (4 MB) del programa MicroPython anterior. Se restaura con:
`esptool --port COM5 write_flash 0 respaldo\firmware_original.bin`

### Cómo cargar el firmware del carrito (lo que funcionó)
1. **Desconecta el L298N del ESP32.** Con él conectado la carga falla.
2. Compila: `arduino-cli compile --fqbn esp32:esp32:esp32 --build-path build carrito_microros`.
3. Si `arduino-cli upload` falla, usa esptool con el **cargador del propio chip** (`--no-stub`) y `--connect-attempts 0`. Ese es el momento de hacer **BOOT + RST**: mantener BOOT, presionar y soltar RST, soltar BOOT. El comando completo está en [carrito/README.md](carrito/README.md).

---

## 7. Software de la PC

### `iniciar_agente.ps1`
1. Crea la regla de firewall si falta.
2. Borra el contenedor anterior.
3. Lanza `microros/micro-ros-agent:humble udp4 --port 8888 -v6`, mapeando 8888/udp y 8765, con la carpeta `ros2/` montada.
4. Arranca `puente_http.py` dentro del contenedor.
5. Muestra los logs.

### `ros2/`
| Archivo | Uso |
|---------|-----|
| `puente_http.py` | Puente HTTP → ROS 2 (§5) |
| `keyboard_publisher.py` | Nodo de la diapositiva 9, corregido con `ord(char)` |
| `prueba_pausas.py` | Diagnóstico de mensajes con pausas largas |

### Backend `01_fundamentos/backend/`
| Archivo | Qué hace |
|---------|----------|
| `server.js` | Express. Límite JSON de 5 MB por las fotos |
| `openrouter.js` | Cliente de OpenRouter para texto (modelo `openai/gpt-4o` en `.env`) |
| `navegacion.js` | Interpreta frases → origen/destino; actividades ("quiero dormir" → Habitación); despedidas ("me voy") |
| `esp32.js` | Destino → letra del LED → `POST /comando` |
| `carrito.js` | Frase → pasos (IA, o intérprete local si falla) → `POST /carrito` por paso. Constantes: 1000 ms de avance por defecto, 5 ms/grado, 90° por defecto, máximo 10 pasos |
| `vision.js` | Foto → VML → JSON `{descripcion, razon, pasos}`. Prueba varios modelos gratuitos en orden si alguno está saturado. Máximo 3 pasos y 2 s por avance |
| `omnivla.js` | Foto + meta → servicio OmniVLA. Traduce la meta al inglés con GPT-4o y convierte el punto 4 de la trayectoria en "girar + avanzar" |

### Endpoints nuevos del backend
| Método | Ruta | Uso |
|--------|------|-----|
| POST | `/api/casa/indicar` | `{mensaje}` sin robot → LED según actividad; "me voy" apaga |
| GET | `/api/carrito/estado` | Puente y carrito conectados |
| POST | `/api/carrito/ordenar` | `{mensaje}` → IA → pasos ejecutados (422 si no entiende) |
| POST | `/api/carrito/mover` | `{accion}`: control manual |
| GET | `/api/carrito/vision/estado` | VML disponible y con clave |
| POST | `/api/carrito/ver` | `{imagen, objetivo?, mover?}` → visión con VML |
| GET | `/api/omnivla/estado` | Servicio OmniVLA y modelo cargado |
| POST | `/api/omnivla/navegar` | `{imagen, modo, instruccion?, imagenObjetivo?, adelante?, izquierda?, reiniciar?, mover?}` |
| POST | `/api/omnivla/reiniciar` | Borra el historial de fotos |

Además, el recorrido de `/api/robots/:id/navegar` guarda el resultado del LED en `esp32: {letra, descripcion, estado}`.

### Frontend `01_fundamentos/src/`
| Archivo | Qué es |
|---------|--------|
| `views/RobotDetalleView.vue` | Chat con el robot, con el estado del LED |
| `components/AsistenteCasa.vue` | Asistente sin robot en la vista **Robots** |
| `views/CarritoView.vue` | Órdenes por texto, control manual (▲◀■▶▼) e historial |
| `components/CamaraCarrito.vue` | Tarjeta **Visión** (VML): cámara en vivo o foto del celular |
| `views/OmniVlaView.vue` | Vista **OmniVLA**: modo de meta, foto, gráfica de la trayectoria, "Navegar sola" |
| `services/imagen.js` | Redimensiona fotos a 640 px JPEG; lo comparten la tarjeta Visión y OmniVLA |
| `services/casa.js`, `carrito.js`, `omnivla.js` | Llamadas a la API |

### Variables opcionales en `backend/.env`
`ESP32_URL`, `VML_URL`, `VML_MODELO` (lista separada por comas), `OMNIVLA_URL`, `OMNIVLA_MS_POR_METRO` (2000 por defecto), `FLASK_URL`. La plantilla está en `.env.example`. Las claves no se suben a git.

---

## 8. Inteligencia artificial

| Uso | Modelo | Dónde corre | Clave |
|-----|--------|-------------|-------|
| Habitación por actividad, órdenes del carrito, traducción para OmniVLA | `openai/gpt-4o` (OpenRouter) | Nube | `backend/.env` |
| Visión del carrito | Gemma 4 26B → Particle 1 → Gemma 4 31B → Dots 3, todos `:free` (OpenRouter) | Nube, vía VML | `VML/.env` (**sin saldo para gpt-4o**) |
| Navegación OmniVLA | **OmniVLA-edge** + CLIP ViT-B/32 | **CPU local** | No necesita |

**VLM vs. VLA:**
- La visión con VML usa un **VLM**: devuelve texto, y le pedimos un JSON que se traduce a pasos.
- **OmniVLA** es un **VLA**: se entrenó con más de 9,500 horas de navegación de robots y devuelve 8 puntos de trayectoria en metros (X adelante, Y izquierda).
- Se usa la versión **edge** porque el modelo completo (7.5 mil millones de parámetros) no cabe en los 7.7 GB de RAM y no hay GPU.

**Respaldo sin IA:** si la IA falla, el backend usa intérpretes locales por palabras clave, tanto para las habitaciones como para el carrito.

---

## 9. Módulo OmniVLA (`omnivla/`)

| Archivo | Qué es |
|---------|--------|
| `upstream/` | Código oficial clonado, **sin modificar** |
| `modelo.py` | Carga el modelo y CLIP, guarda las últimas 5 fotos como contexto y corrige el fallo de CPU del código oficial (`get_device()` devuelve -1) |
| `servicio.py` | Flask en `127.0.0.1:7870`. Solo acepta peticiones locales con la cabecera `X-OmniVLA: 1`. Carga el modelo en segundo plano |
| `modelos/omnivla-edge/omnivla-edge.pth` | 414 MB, verificado con su SHA256 |
| `modelos/clip/ViT-B-32.pt` | 338 MB |
| `tests/test_omnivla.py` | 9 pruebas con el modelo real (todas pasan) |

**Modos de meta:**
- Instrucción (modalidad 7).
- Foto del destino (6).
- Posición en metros (4).
- Instrucción + posición (8).

La combinación foto + texto no existe en la versión edge.

**Rendimiento (i7-1165G7, sin GPU):**
- Carga: 27–38 s.
- Primera inferencia: ~15 s.
- Siguientes: 0.3–0.7 s.

**Conversión a pasos del carrito:** se toma el punto 4 de la trayectoria.
- Si el ángulo hacia él es de 10° o más, el carrito gira esos grados.
- Si el punto queda adelante, avanza `distancia × OMNIVLA_MS_POR_METRO`, con un máximo de 2 s.

**Instalación:** está en [omnivla/README.md](omnivla/README.md). Usa Python 3.11 y PyTorch para CPU.

---

## 10. Cómo correr todo

La versión completa es [COMO_CORRER.md](COMO_CORRER.md). En resumen:

**Antes:**
1. Abre Docker Desktop.
2. Conecta el PC al hotspot BrCiro (2.4 GHz).
3. Comprueba que la IP del PC coincida con `agent_ip`.

| Terminal | Carpeta | Comando |
|----------|---------|---------|
| 1 | `esp32` | `.\iniciar_agente.ps1`, luego **RST** en las placas |
| 2 | `01_fundamentos\flask_service` | `.venv\Scripts\python app.py` (opcional) |
| 3 | `01_fundamentos\backend` | `npm run dev` |
| 4 | `01_fundamentos` | `npm run serve` → abre la dirección `Network` (puerto 8081) |
| 5 | `VML` | `.venv\Scripts\python app.py --no-abrir` (tarjeta Visión) |
| 6 | `omnivla` | `.venv\Scripts\python servicio.py` (vista OmniVLA) |

**Celular como cámara:**
- **Opción A:** abre `http://<IP del PC>:8081/carrito` o `/omnivla` y usa **Tomar foto**.
- **Opción B:** para la cámara en vivo, activa en Chrome `chrome://flags/#unsafely-treat-insecure-origin-as-secure` con la dirección del PC.

---

## 11. Problemas encontrados y soluciones

| Problema | Causa | Solución |
|----------|-------|----------|
| micro_ros_arduino no se instalaba por git | — | Instalarlo desde el zip del release |
| ESP32-CAM atascada en "Conectando a WiFi" | Hotspot en 5 GHz | Cambiarlo a 2.4 GHz |
| No se podía crear la regla de firewall | Requiere administrador | El usuario la creó a mano |
| La ESP32-CAM dejaba de responder tras 2 mensajes | Ahorro de energía del WiFi | `WiFi.setSleep(false)` + máquina de reconexión |
| El código de la diapositiva 9 fallaba (`msg.data = char`) | `Char` espera un número | `msg.data = ord(char)` |
| El carrito no entraba solo en modo de carga ("Wrong boot mode 0x13") | Circuito de auto-reset de la placa | BOOT + RST a mano (un condensador de 10 µF entre EN y GND lo arreglaría) |
| La carga fallaba a mitad ("chip stopped responding", `0x65`) | L298N conectado al ESP32 | Desconectarlo para cargar |
| La carga seguía fallando ("Failed to communicate with the flash chip") | El programa auxiliar (stub) de esptool | `--no-stub`. La flash estaba sana |
| La IA respondía bien, pero las ruedas no giraban | Sin alimentación en la bornera 12V, ENB sin jumper, luego un cable suelto | Fuente de 12 V, jumpers ENA/ENB, revisar el cable |
| Solo giraba una rueda | Cable del motor derecho desconectado | Reconectarlo |
| "No se pudo conectar con el servidor" | Frontend colgado | Reiniciar `npm run serve` |
| `ERR_CONNECTION_RESET` en el puerto 8080 | UniFi OS Server ocupa el 8080 | Usar el **8081** |
| "Sin respuesta del carrito" aunque salía "conectado" | La IP del PC cambió de .199 a .90 | Cambiar `agent_ip` y recargar el firmware |
| El backend no arrancaba en otra red | MongoDB Atlas no aceptaba esa IP | Agregar la IP en Atlas → Network Access |
| Visión: "no tiene saldo" | La clave de VML no tiene saldo para gpt-4o | Usar modelos `:free` |
| Visión: "modelo saturado" (429) | Límites de los modelos gratuitos | Probar varios modelos en orden automáticamente |
| La descarga de pesos de OmniVLA se quedaba en 0 MB | El cliente Xet de Hugging Face no funcionaba en el hotspot | `curl` directo por la red cableada (`--interface`) |
| pip se rompió en el entorno de OmniVLA | Archivo bloqueado en la unidad de red al actualizar pip | Recrear el entorno sin actualizar pip |
| OmniVLA fallaba en CPU | El código oficial asume CUDA | Corrección temporal de `get_device` en `modelo.py` |
| El backend se reinició en dos peticiones de OmniVLA | No identificada; no se repitió | Si vuelve a pasar, revisar la terminal 3 |

---

## 12. Pendientes y mejoras posibles

- [ ] **Probar OmniVLA con el carrito moviéndose**, con el celular montado mirando hacia adelante.
- [ ] **Calibrar `OMNIVLA_MS_POR_METRO`:** avanza 2 s, mide la distancia y calcula los ms por metro.
- [ ] **Calibrar los giros (`MS_POR_GRADO` en `carrito.js`):** comprueba que "gira a la derecha" dé ~90°.
- [ ] **Evitar recargar el firmware cuando cambie la IP del PC:** hacer que el ESP32 busque solo al agente en la red.
- [ ] **Usar el ESP32-CAM como cámara montada en el carrito,** en lugar del celular.
- [ ] **Agregar un condensador de 10 µF entre EN y GND del carrito** para no depender de BOOT + RST.
- [ ] **Cargar el firmware nuevo en el ESP32-CAM:** ya tiene `agent_ip` .90 en el código, pero aún no se ha cargado.
- [ ] **Poner saldo en la clave de `VML/.env`** para usar un modelo de visión de pago más estable.

---

## 13. Mapa de archivos

```
esp32/
├── COMO_CORRER.md            Guía de uso diaria
├── CONTEXTO_COMPLETO.md      Este documento
├── README.md                 ESP32-CAM y puente
├── iniciar_agente.ps1        Agente micro-ROS + puente en Docker
├── ros2/                     puente_http.py, keyboard_publisher.py, prueba_pausas.py
├── led_toggle_esp32cam/      Firmware de la ESP32-CAM
├── carrito/                  Firmware del carrito, README, respaldo, fotos del cableado
├── conexion_real/            Fotos del carrito original
├── VML/                      Proyecto de visión (OpenRouter, BLIP, OpenCV)
├── omnivla/                  Módulo OmniVLA-edge (servicio, modelo, pruebas, pesos)
├── graphql/                  GraphQL y Apollo Server (presentación 7): 6 ejemplos y pruebas
└── 01_fundamentos/           App web: Vue (src/), Node (backend/), Flask (flask_service/)
```
