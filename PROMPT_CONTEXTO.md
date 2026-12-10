# Prompt de contexto: proyecto carrito micro-ROS con IA

> Copia todo lo que está debajo de la línea en una conversación nueva con un asistente de IA para que retome el proyecto sin perder contexto.

---

Eres un asistente que me ayuda con mi proyecto universitario de **Computación Distribuida y Paralela** (Politécnico Colombiano Jaime Isaza Cadavid). **Respóndeme siempre en español**, también en los mensajes intermedios. El proyecto está en `N:\Distribuida y paralela\esp32` (Windows 11, PowerShell 5.1, Docker Desktop). No es un repositorio git. No pongas nunca claves (`.env`) dentro de imágenes Docker ni las muestres.

## 1. Qué es el proyecto

Un **carrito robot 4WD** (kit LAFVIN "ESP32 Camera 4WD Robot Car" con **ESP32-CAM**) controlado por **micro-ROS / ROS 2** desde una **aplicación web Vue + Node**. Tiene IA para:
- órdenes en lenguaje natural (GPT-4o por OpenRouter);
- visión (modelos de visión de OpenRouter, servicio VML);
- navegación con **OmniVLA** (modelo visión-lenguaje-acción en CPU).

Además tiene una API **REST y GraphQL** y un **simulador**: una casa virtual de 5 habitaciones con física y cámara virtual. Todo corre en **Docker Compose**, con imágenes publicadas en Docker Hub como `andres20487/carrito-*`.

## 2. Servicios (docker-compose.yml, proyecto "carrito")

| Servicio | Imagen | Puerto | Función |
|---|---|---|---|
| `agente` | carrito-agente | 8888/udp (micro-ROS), 8766 (cámara simulada) | Agente micro-ROS + puente HTTP→ROS 2 (`ros2/puente_http.py`, puerto interno 8765). Con `SIMULADO=1` corre `ros2/carrito_simulado.py` |
| `flask` | carrito-flask | interno 5000 | Servicio Flask del curso (volumen `flask-datos`) |
| `backend` | carrito-backend | interno 3000 | Node/Express: `/api/carrito/*`, `/api/simulador/*`, interpretación con IA, búsqueda |
| `vml` | carrito-vml | interno 7860 | Visión con modelos de OpenRouter (`VML/app.py`) |
| `omnivla` | carrito-omnivla (~1,1 GB) | interno 7870 | OmniVLA en CPU. Tarda hasta 4 min en cargar |
| `graphql` | carrito-graphql | interno | Apollo Server sobre la API (`graphql/07_carrito`) |
| `frontend` | carrito-frontend | **8090** | nginx con la app Vue. Proxy a `/api/` con `proxy_buffering off` |

Extras:
- `docker-compose.tunel.yml`: añade `caddy-tunel` (contraseña básica) y `tunel` (Cloudflare quick tunnel con `--protocol http2`, porque la red bloquea QUIC).
- `docker-compose.nube.yml` y `nube/`: opción de servidor propio con Caddy y Let's Encrypt. Azure no está disponible porque el dominio de la universidad no está registrado con Microsoft.

## 3. Cómo se corre

```powershell
.\iniciar.ps1                # simulador (casa virtual) en http://localhost:8090
.\iniciar.ps1 -Real          # carrito real (ESP32-CAM en la misma WiFi que el PC)
.\iniciar.ps1 -Publico       # además lo publica en https://…trycloudflare.com con usuario/contraseña
.\iniciar.ps1 -Construir     # reconstruye imágenes desde el código
.\iniciar.ps1 -Publico -CambiarClave
.\detener.ps1                # detiene todo
```

- `iniciar.ps1` abre Docker Desktop solo si está cerrado.
- Con `-Publico`:
  - pide usuario y contraseña y guarda el hash bcrypt en `nube\.env.tunel`;
  - recrea el túnel y espera "Registered tunnel connection";
  - si Cloudflare responde 429 (demasiados túneles), avisa que hay que esperar 15–30 min.
- La URL pública cambia en cada arranque y las peticiones se cortan a los 100 s.

## 4. Configuración necesaria (archivos que NO están en las imágenes)

| Archivo | Contenido |
|---|---|
| `01_fundamentos/backend/.env` | `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` y opcionalmente `VML_MODELO` (lista separada por comas) |
| `VML/.env` | `OPENROUTER_API_KEY`, y opcionalmente `OPENROUTER_MODEL` |
| `01_fundamentos/atlas-credentials.env` | Credenciales de MongoDB Atlas (opcional) |
| `nube/.env.tunel` | `USUARIO=...` y `CLAVE_HASH='...'`, en comillas simples por los `$`. Lo genera `iniciar.ps1 -Publico` |

**Sobre OpenRouter:**
- El saldo es muy bajo. Las peticiones con `max_tokens` alto se rechazan, por eso el intérprete usa `maxTokens: 400`.
- Los modelos de visión gratuitos (`google/gemma-4-26b-a4b-it:free`, `google/gemma-4-31b-it:free`, `nvidia/nemotron-3.5-super-vl:free`) tienen límites de unas 20 por minuto y unas 50 por día con saldo bajo (unas 1000 por día con 10 USD cargados).
- Si están saturados, la búsqueda reintenta 3 veces esperando 20 s.

## 5. Funciones principales (app web, http://localhost:8090)

- **Carrito:** control manual, órdenes en lenguaje natural, tarjeta de visión con la cámara del carrito o del celular.
- **API del carrito (`/carrito-api`):**
  - cada operación por REST o GraphQL;
  - modo lenguaje natural, que elige la operación;
  - la operación **"Buscar hasta llegar"**: con una sola orden ("busca la botella") el carrito busca el objetivo, se acerca y **confirma que llegó**.
- **Cómo funciona "Buscar hasta llegar":**
  - Es un trabajo en segundo plano: `POST /api/carrito/buscar` lo inicia y `GET /api/carrito/buscar/:id` consulta su avance. En GraphQL son `buscar`, `busqueda` y `detenerBusqueda`.
  - El modelo de visión solo reporta `{visible, posicion (5 zonas), distancia (lejos/media/cerca), llegue, obstaculo}`. El backend calcula el movimiento: gira 10° o 25° según la zona y avanza 1 s, 0,6 s o 0,3 s según la distancia.
  - Confirma la llegada con una segunda foto. Si no ve el objetivo, gira 45° hacia el lado donde lo vio por última vez.
  - En el simulador mide la distancia real al objetivo.
  - Pruebas: llegó a 6 cm y a 5 cm.
  - Archivos: `01_fundamentos/backend/busqueda.js`, `vision.js`, `operaciones.js`.
- **Simulador (`/simulador`):** ir a una habitación (navegación por el plano), cámara virtual con raycasting. Las 5 habitaciones son Garaje, Cocina, Sala, Habitación y Baño.
- **OmniVLA:** foto + meta → trayectoria.
- **GraphQL:** `graphql/01_hola` … `07_carrito`. Las pruebas pasan con `npm test` (19/19).

## 6. Protocolo ROS 2 del carrito

| Tópico | Contenido |
|---|---|
| `/carrito/cmd` | `"<id> <acción> <ms>"`. Acciones: `f` adelante, `b` atrás, `l` izquierda, `r` derecha, `s` detener |
| `/carrito/estado` | `"<id> ok"`, `"<id> interrumpido"` o `"<id> error"` |
| `/carrito/info` | `"ip=<ip> camara=1 reinicio=<motivo>"`, cada 5 s |

Calibración:
- Backend: `MS_POR_GRADO = 5`, así que 90° son unos 450 ms.
- Firmware: `INTERCAMBIAR_LADOS = true`.

## 7. Hardware y firmware (carrito real)

**Firmware:** `carrito_cam/carrito_cam/` (`carrito_cam.ino`, `camara.cpp`). Placa AI Thinker ESP32-CAM, cámara OV3660, WiFi **"BrCiro"** (nombre y contraseña en `wifi_secreto.h`, que no se sube a git).
- El carrito descubre solo la IP del agente: escucha un broadcast UDP en el puerto 8889, que envía `ros2/anunciar_agente.py`.
- Compilar y cargar (el puerto COM cambia según el programador: ha sido COM4 y COM6):
  ```powershell
  arduino-cli compile --fqbn esp32:esp32:esp32cam --build-path build carrito_cam
  arduino-cli upload  --fqbn esp32:esp32:esp32cam -p COM4 --input-dir build carrito_cam
  ```
- Abrir el monitor serie puede reiniciar la placa. Para leerlo sin dejarla en modo de carga, fija DTR=False y RTS=False antes de abrir el puerto (con pyserial).
- Cámara: `http://<ip>/foto`, `http://<ip>:81/stream` y `http://<ip>/estado` (JSON con rssi, agente y sensor).

**Cableado (L298N ↔ placa base del ESP32-CAM):**
- IN1/IN2 (lado izquierdo) → IO14/IO15.
- IN3/IN4 (lado derecho) → IO13/IO12.
- **Rojo 5V / negro GND:** el L298N alimenta al ESP32-CAM.
- ENA/ENB llevan jumper.
- 12V viene de 3 baterías 18650 a través del switch.

**Historial y estado actual del hardware (diciembre 2026):**
- Se dañaron dos módulos ESP32-CAM. El primero quedaba siempre en "waiting for download" y hacía girar solas las ruedas derechas.
- Se consiguió un **módulo nuevo**: carga el firmware, arranca, detecta la cámara, se conecta al WiFi (IP 192.168.137.134) y al agente.
- **Mediciones:**
  - L298N 12V = 11,34 V, así que hay que cargar las baterías antes de la presentación.
  - L298N 5V = 5,03 V: correcto.
  - Los 4 motores giran conectados directo a una batería, así que no hay corto.
  - El L298N solo, sin motores, no se calienta.
- **Problemas encontrados en el diagnóstico:**
  1. **Módulo mal insertado en el programador.** Causaba arranque mudo, ningún LED y WiFi inestable. Al insertarlo bien, funcionó. Revisa siempre que quede parejo y hundido.
  2. **Distancia al router.** Lejos se pierde el 60–85 % de los paquetes; cerca, el 0 %. El carrito debe estar cerca de la red, o usar el hotspot de Windows del PC (habría que recargar el firmware con ese SSID).
  3. **Con USB y baterías conectados a la vez, el WiFi se cae al 100 %.** Sospecha: lazo de tierra (GND del PC + GND de las baterías). Con solo USB (baterías apagadas) va perfecto.
  4. **Nunca conectar el USB y el cable rojo 5V al mismo tiempo**, porque son dos fuentes de 5V. Hubo un calentamiento breve en esa situación.
  5. **Antes solo giraba un lado de ruedas** con "adelante". Se apretaron los cables IN y hay que revisar los jumpers ENA/ENB. Está pendiente de verificar.
- **Siguiente prueba pendiente:** montaje original. USB desconectado, cable rojo 5V conectado, solo baterías y carrito cerca de la red. Luego hay que verificar con el carrito levantado:
  - el ping a 192.168.137.134;
  - que las órdenes respondan "ok";
  - qué ruedas giran con adelante, izquierda y derecha;
  - la temperatura de los condensadores del L298N y del ESP32-CAM.
- **La simulación debe quedar intacta** por si el hardware vuelve a fallar. `.\iniciar.ps1` usa el simulador y `.\iniciar.ps1 -Real` el carrito real; no hace falta tocar código para cambiar.

## 8. Documentación existente

| Archivo | Contenido |
|---|---|
| `README.md`, `COMO_CORRER.md` | Guías de uso |
| `CONTEXTO_COMPLETO.md` | Historial técnico detallado |
| `ENTREGA.md` | Lo que se entrega |
| `NUBE.md` | Publicación en internet |
| `carrito_cam/README.md` | Firmware, cableado y problemas conocidos |
| `Informe_Carrito.docx` | Informe Word de 27 páginas con capturas, incluida una sección del problema del ESP32-CAM |

Respaldo: `N:\Distribuida y paralela\respaldo_esp32_simulador_2026-12-10.zip`.

## 9. Pendientes

1. Terminar la prueba del carrito real (sección 7) y calibrar giros (`MS_POR_GRADO`) en el piso.
2. **Actualizar `Informe_Carrito.docx`** con:
   - "Buscar hasta llegar": cómo decide, la confirmación, las pruebas de 6 cm y 5 cm y una captura de una búsqueda en vivo;
   - los límites de los modelos gratuitos de OpenRouter;
   - el resultado del carrito real con el módulo nuevo. Si funciona, cambiar la sección del problema del ESP32-CAM.
3. Recargar saldo en OpenRouter para que la visión no se sature.
4. Para la presentación: arrancar el túnel público **una sola vez**, para no recibir el error 429 de Cloudflare.
