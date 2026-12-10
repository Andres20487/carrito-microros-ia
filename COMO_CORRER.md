# Cómo correr el proyecto

## Sin hardware: el carrito en la casa virtual (recomendado para la entrega)
No hace falta el ESP32, ni la red BrCiro, ni GPU: solo Docker Desktop e internet (para la IA).

| Terminal | Carpeta | Comando |
|---|---|---|
| 1 | `esp32` | `.\iniciar_agente.ps1 -Simulado` |
| 2 | `esp32\01_fundamentos\backend` | `npm run dev` |
| 3 | `esp32\01_fundamentos` | `npm run serve` |
| 4 | `esp32\graphql` | `npm run carrito` |
| 5 | `esp32\VML` | `.venv\Scripts\python app.py --no-abrir` |
| 6 | `esp32\omnivla` | `.venv\Scripts\python servicio.py` |

Abre **<http://localhost:8081/simulador>** y, en otra pestaña, **<http://localhost:8081/carrito-api>**. Escribe "ve a la cocina" en **✨ Lenguaje natural** y mira el viaje en vivo en el mapa. El Simulador muestra el mapa de la casa (Garaje, Cocina, Sala, Habitación y Baño) con el carrito moviéndose en vivo y su cámara virtual. Todo lo demás funciona igual que con el carrito real: **Carrito**, **API del carrito** (REST, GraphQL y lenguaje natural), **OmniVLA** y la visión ("busca la botella").

Con Docker, en vez de las terminales 1 a 4: `$env:SIMULADO=1; docker compose up -d`, y abre VML y OmniVLA con `--docker` (ver más abajo). La app queda en <http://localhost:8090>.

## 1. Antes de empezar (con el carrito real)
1. Abre **Docker Desktop** y espera a que termine de iniciar.
2. Enciende el hotspot **BrCiro** en el celular, en **2.4 GHz**.
3. Conecta el PC a **BrCiro** y comprueba su IP:
   ```powershell
   (Get-NetIPAddress -InterfaceAlias Wi-Fi -AddressFamily IPv4).IPAddress
   ```
   - **Carrito con cámara (kit LAFVIN, [carrito_cam](carrito_cam/README.md)):** no importa la IP, porque encuentra solo al agente.
   - **ESP32-CAM de los LEDs y carrito anterior (WROOM):** la IP debe coincidir con `agent_ip` en sus `.ino`. Si cambió, edita `agent_ip` y vuelve a cargar el firmware. Síntoma típico: sale "conectado", pero las órdenes dicen "sin respuesta del carrito".
4. Para el carrito: enciende el switch de las baterías y deja las ruedas en el aire en las primeras pruebas.

## Opción rápida: todo con Docker (sin abrir terminales)
Las imágenes están publicadas en Docker Hub: <https://hub.docker.com/u/andres20487>
(`carrito-frontend`, `carrito-backend`, `carrito-graphql`, `carrito-flask`, `carrito-agente`).

```powershell
cd "N:\Distribuida y paralela\esp32"
docker compose up -d                          # con el carrito real
$env:SIMULADO=1; docker compose up -d         # con el carrito simulado (sin hardware)
py -3.11 ros2\anunciar_agente.py              # solo con el carrito real: para que encuentre el agente
docker compose down                           # detener todo
```
La app queda en **<http://localhost:8090>** (en el celular, `http://<IP del PC>:8090`).
- **Las claves** se leen de `01_fundamentos/atlas-credentials.env` y `01_fundamentos/backend/.env`; nunca van dentro de las imágenes.
- **Fuera de Docker** quedan VML y OmniVLA, por su tamaño (PyTorch y modelos). Para que el backend en Docker los alcance, ábrelos con `--docker`:
  ```powershell
  cd "N:\Distribuida y paralela\esp32\VML"; .venv\Scripts\python app.py --no-abrir --docker
  cd "N:\Distribuida y paralela\esp32\omnivla"; .venv\Scripts\python servicio.py --docker
  ```
  Con `--docker` escuchan en todas las redes del PC: úsalo solo en redes de confianza.

**Después de cambiar el código**, reconstruye y vuelve a subir las imágenes:
```powershell
cd "N:\Distribuida y paralela\esp32\01_fundamentos"; npm run build; cd ..   # el frontend se compila en el PC
docker compose build
docker compose push
```
El frontend se compila en el PC porque `npm ci` dentro de Docker fallaba siempre con la red de prueba.

## 2. Terminales
En VS Code: <kbd>Ctrl</kbd> + <kbd>ñ</kbd> y el botón **+** para cada una. Déjalas abiertas y ábrelas en este orden.

**Terminal 1: agente micro-ROS y puente**
```powershell
cd "N:\Distribuida y paralela\esp32"
.\iniciar_agente.ps1
```
Después enciende la placa o presiona **RST**. Debe aparecer `session established`.

- **Sin el carrito, o sin la red BrCiro:** `.\iniciar_agente.ps1 -Simulado` agrega el **carrito simulado en la casa virtual** (ver la sección "Sin hardware" arriba). No conectes el carrito real a la vez.
- **Si dice que el puerto 8765 está ocupado** (otro programa lo usa): usa `.\iniciar_agente.ps1 -PuertoPuente 8775` y pon `ESP32_URL=http://127.0.0.1:8775` en `01_fundamentos\backend\.env`.

**Terminal 2: Flask** (solo hace falta para Robots y Estadísticas, no para el carrito)
```powershell
cd "N:\Distribuida y paralela\esp32\01_fundamentos\flask_service"
.venv\Scripts\python app.py
```

**Terminal 3: backend**
```powershell
cd "N:\Distribuida y paralela\esp32\01_fundamentos\backend"
npm run dev
```
Listo cuando muestra `API escuchando en http://localhost:3000`. Si MongoDB Atlas no acepta la red, igual arranca. Muestra "MongoDB no disponible" y reintenta cada 30 s: robots, plano y contacto quedan desactivados, pero el carrito, la visión y OmniVLA funcionan.

**Terminal 4: frontend**
```powershell
cd "N:\Distribuida y paralela\esp32\01_fundamentos"
npm run serve
```
Listo cuando muestra `App running at:` con dos direcciones:
- `Local`: para el PC.
- `Network`: para el celular.

**En este PC el puerto es 8081**, no 8080: el 8080 lo ocupa UniFi OS Server, un reenvío de puertos de Windows hacia WSL, y Vue salta solo al siguiente. Usa siempre el puerto que muestre la terminal.

**Terminal 5: VML** (solo para la visión del carrito)
```powershell
cd "N:\Distribuida y paralela\esp32\VML"
.venv\Scripts\python app.py --no-abrir
```
Listo cuando muestra `Running on http://127.0.0.1:7860`. En la vista Carrito, la tarjeta **Visión** pasa a "VML listo".

**Terminal 6: OmniVLA** (solo para la vista **OmniVLA**)
```powershell
cd "N:\Distribuida y paralela\esp32\omnivla"
.venv\Scripts\python servicio.py
```
Listo cuando muestra `OmniVLA-edge listo en cpu`, tras unos 30 s. La instalación (una sola vez) está en [omnivla/README.md](omnivla/README.md).

**Terminal 7: GraphQL del carrito** (solo para la página **API del carrito**)
```powershell
cd "N:\Distribuida y paralela\esp32\graphql"
npm run carrito
```
Listo cuando muestra `GraphQL del carrito en http://localhost:4006/graphql`.

Para detener cualquiera: <kbd>Ctrl</kbd> + <kbd>C</kbd>.

## 3. Dónde probar
| Qué | Dirección | Ejemplo |
|-----|-----------|---------|
| Carrito | <http://localhost:8081/carrito> | "avanza 2 segundos y gira a la derecha" |
| LEDs del ESP32-CAM | <http://localhost:8081/robots> | "quiero dormir", "me voy" |
| Visión del carrito | <http://localhost:8081/carrito>, tarjeta **Visión** | Encender cámara → **Mirar y decidir** (objetivo opcional: "busca la botella") |
| OmniVLA | <http://localhost:8081/omnivla> | Meta "la puerta" → **Tomar foto y dar un paso** |
| API del carrito (REST y GraphQL) | <http://localhost:8081/carrito-api> | **✨ Lenguaje natural**: escribe lo que quieras ("busca la botella, no te muevas") y la IA elige la operación y la ejecuta. En cada operación también puedes pedirlo en palabras o llenar los campos. Cambia entre **REST** y **GraphQL**. Arriba se ven el estado, la cámara y la actividad en vivo |

**Visión:** la foto va de la vista Carrito al backend, de ahí a VML y luego a un modelo de visión gratuito de OpenRouter. Si uno está saturado, el backend prueba el siguiente: Gemma 4, Particle 1, Gemma 4 31B y Dots. El modelo describe lo que ve y decide hasta 3 pasos cortos. Desmarca **Mover el carrito** para ver la decisión sin moverlo. El sensor ultrasónico sigue frenando ante obstáculos.

### Celular como cámara
El celular que comparte el hotspot BrCiro ya está en la misma red que el PC.

**Opción A: foto (no hay que configurar nada)**
1. En el navegador del celular abre la dirección `Network` de la terminal 4 y agrégale `/carrito`. Por ejemplo: **http://192.168.137.90:8081/carrito**. La IP puede cambiar cada vez que te conectas al hotspot.
2. En la tarjeta **Visión** toca **Tomar o subir foto**. Se abre la cámara.
3. Toma la foto apuntando hacia donde mira el carrito y confírmala. Se envía sola.

**Opción B: cámara en vivo (Chrome en Android)**
Chrome solo permite la cámara en vivo con https o localhost. Para permitirla en esta dirección:
1. En Chrome abre `chrome://flags/#unsafely-treat-insecure-origin-as-secure`.
2. Escribe la dirección `Network` sin `/carrito` (ej. `http://192.168.137.90:8081`), cámbialo a **Enabled** y toca **Relaunch**.
3. Abre la página: aparece **Encender cámara** y luego **Mirar y decidir**.

**Opción C: el celular como webcam del PC.** Usa una app como DroidCam, abre la vista en el PC y elige esa cámara en la lista.

Si el celular no carga la página, revisa la dirección `Network` de la terminal 4 (IP y puerto) y que el PC siga en BrCiro. `ERR_CONNECTION_RESET` en el puerto 8080 significa que entraste al de UniFi: usa el 8081.

## 4. Conexiones del carrito
| L298N | Va a |
|-------|------|
| IN1 | GPIO 18 |
| IN2 | GPIO 5 |
| IN3 | GPIO 33 (el pin pegado al 25) |
| IN4 | GPIO 25 |
| ENA | jumper con su pin de al lado, o cable al 3V3 del ESP32 |
| ENB | jumper con su pin de al lado, o cable al 3V3 del ESP32 |
| Bornera 12V | **+** del adaptador de 12 V (puede pasar por el switch) |
| Bornera GND | **−** del adaptador **y** GND del ESP32 |
| Bornera 5V | V5 del ESP32 |
| OUT1/OUT2 y OUT3/OUT4 | motores |

Sensor HC-SR04: TRIG en GPIO 26 y ECHO en GPIO 27. Al avanzar, el carrito frena si hay un obstáculo a menos de 20 cm.

**Antes de cargar firmware al carrito, desconecta el puente H del ESP32.** Con él conectado, la carga falla.

## 5. Probar el carrito sin la interfaz
Solo necesita la terminal 1. Avanza 2 segundos:
```powershell
(Invoke-WebRequest http://127.0.0.1:8765/carrito -Method Post -ContentType 'application/json' -Body '{"accion":"f","ms":2000}' -UseBasicParsing).Content
```
Acciones: `f` adelante, `b` atrás, `l` izquierda, `r` derecha, `s` detener.

Ver qué placas están conectadas:
```powershell
(Invoke-WebRequest http://127.0.0.1:8765/salud -UseBasicParsing).Content
```

## 6. Problemas comunes
| Síntoma | Causa probable | Solución |
|---------|----------------|----------|
| "No se pudo conectar con el servidor" | Backend apagado o frontend colgado | Revisa la terminal 3; reinicia la 4 con <kbd>Ctrl</kbd> + <kbd>C</kbd> y `npm run serve` |
| Carrito o ESP32-CAM "desconectado" | El PC no está en BrCiro, el hotspot está en 5 GHz o la IP cambió | Repite la sección 1 y presiona **RST** en la placa |
| La orden da `ok` pero las ruedas no giran | Falla de cableado o de alimentación | Revisa 12V, GND común y ENA/ENB (sección 4) |
| LED del L298N apagado | No le llega corriente | Revisa el switch, la polaridad y los tornillos de la bornera |
| Resultado `obstaculo` | El sensor detecta algo a menos de 20 cm | Aparta el objeto y repite |
| `EADDRINUSE` | Ese servicio ya está abierto | Cierra la otra terminal |
| "VML apagado" en la tarjeta Visión | La terminal 5 no está corriendo | Ábrela (sección 2) |
| "Ningún modelo de visión respondió" | Todos los modelos gratuitos están saturados, o se agotó el límite diario gratuito de la cuenta de OpenRouter | Espera unos minutos. Para cambiar la lista: `VML_MODELO=modelo1,modelo2` en backend/.env. Los modelos gratuitos disponibles se listan con `.venv\Scripts\python openrouter_vision.py --listar-modelos` (en VML) |
| `No se pudo iniciar el servidor` en el backend | MongoDB Atlas no acepta la IP de esta red | Agrega la IP en Atlas → **Network Access** |
| Falla la carga del firmware | Puente H conectado | Desconéctalo; si sigue, mantén **BOOT**, presiona y suelta **RST**, y suelta BOOT |

Más detalle en [carrito/README.md](carrito/README.md), [README.md](README.md) y [01_fundamentos/README.md](01_fundamentos/README.md).
