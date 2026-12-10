# Carrito con cámara: kit LAFVIN "ESP32 Camera 4WD Robot Car" con micro-ROS

Reemplaza al carrito anterior ([../carrito](../carrito), ESP32 WROOM-32), que se conserva. Usa **el mismo protocolo ROS 2**, así que el backend, la vista **Carrito**, la visión con VML, **OmniVLA** y **GraphQL** funcionan sin cambios. Lo nuevo:
- **Cámara a bordo:** la visión y OmniVLA pueden usarla en lugar del celular.
- **Descubrimiento del agente:** el carrito encuentra solo al agente aunque el hotspot cambie la IP del PC.
- **Sin sensor de obstáculos:** este kit no trae ultrasónico, así que hay que vigilarlo mientras se mueve.

Manual del kit: [ESP32 Camera 4WD Robot Car Kit V3_B.pdf](../ESP32%20Camera%204WD%20Robot%20Car%20Kit%20V3_B.pdf).

## Hardware (cableado del kit, página 2 del manual)
| L298N | ESP32-CAM (por la placa base) | Cable |
|-------|-------------------------------|-------|
| IN1 / IN2 (lado izquierdo: OUT1/OUT2, motores M3 y M4) | IO14 / IO15 | naranja / azul |
| IN3 / IN4 (lado derecho: OUT3/OUT4, motores M1 y M2) | IO13 / IO12 | café / amarillo |
| 5V / GND | 5V / GND (el L298N alimenta al ESP32-CAM) | rojo / negro |
| ENA / ENB | Con jumper (velocidad máxima) | |
| 12V / GND | 3 baterías 18650 (más de 11.1 V), por el switch | |

- **Placa:** AI Thinker ESP32-CAM, cámara OV3660 y 4 MB de PSRAM. Se programa por la placa base USB (CH340), que en este PC aparece en **COM4**.
- **LEDs:** el LED rojo de la placa (IO33) se enciende cuando el agente micro-ROS está conectado. El flash (IO4) queda apagado.

## Protocolo
| Tópico | Tipo | Contenido |
|--------|------|-----------|
| `/carrito/cmd` | `std_msgs/String` | `"<id> <acción> <ms>"`: `f` adelante, `b` atrás, `l` izquierda, `r` derecha, `s` detener |
| `/carrito/estado` | `std_msgs/String` | `"<id> ok"`, `"<id> interrumpido"`, `"<id> error"` |
| `/carrito/info` | `std_msgs/String` | `"ip=<ip> camara=1"` cada 5 s. Con esto el puente sabe dónde pedir las fotos y detecta si el carrito se desconectó |

## Cámara (HTTP en la red WiFi)
| Dirección | Qué es |
|-----------|--------|
| `http://<ip>/` | Página con la imagen en vivo |
| `http://<ip>/foto` | Una foto JPEG (640×480) |
| `http://<ip>:81/stream` | Video MJPEG |
| `http://<ip>/estado` | JSON con IP, señal WiFi, agente y movimiento |

La IP del carrito aparece en el monitor serie, y también en `GET http://localhost:8765/salud` (`carritoCamara`).

- **El backend** la expone en `GET /api/carrito/camara/foto`.
- **En las vistas:** la tarjeta **Visión** (vista Carrito) y la vista **OmniVLA** muestran el video y toman las fotos de esta cámara cuando el carrito está conectado. Con el enlace "Usar la cámara del celular o del PC" se vuelve al celular.

Si la imagen sale de cabeza o espejada, cambia `VOLTEAR_VERTICAL` / `ESPEJO_HORIZONTAL` en `camara.cpp`.

## Descubrimiento del agente
El hotspot del celular cambia la IP del PC (ya pasó de .199 a .90 y a .251). En vez de recargar el firmware cada vez:
1. `iniciar_agente.ps1` arranca [`ros2/anunciar_agente.py`](../ros2/anunciar_agente.py) en Windows. Este script envía cada 2 s un broadcast UDP `microros-agente 8888` al puerto **8889** desde cada red del PC.
2. Mientras busca al agente, el carrito escucha ese puerto y usa la IP de donde llegó el anuncio.
3. La IP se guarda en memoria (`Preferences`), así que al reiniciar prueba primero la última conocida.

`agent_ip` en el `.ino` solo es el valor inicial.

## Cargar el firmware
```powershell
arduino-cli compile --fqbn esp32:esp32:esp32cam --build-path build carrito_cam
arduino-cli upload  --fqbn esp32:esp32:esp32cam -p COM4 --input-dir build carrito_cam
```
La placa base entra sola en modo de carga: no hace falta BOOT ni RST, ni desconectar el L298N. Si el puerto USB no da suficiente corriente, enciende también el switch de las baterías (lo recomienda el manual).

## Calibrar el sentido de los motores
Con el carrito **levantado**, desde la vista Carrito:

| Prueba | Debe pasar | Si no |
|--------|------------|-------|
| ▲ | Las 4 ruedas giran hacia adelante | Si un lado gira al revés, cambia `INVERTIR_IZQUIERDO` o `INVERTIR_DERECHO` |
| ▶ | Las ruedas izquierdas giran hacia adelante y las derechas hacia atrás | Si es al revés, cambia `INTERCAMBIAR_LADOS` |

**Calibración actual (probada):** `INTERCAMBIAR_LADOS = true`, porque con `false` izquierda y derecha giraban al revés. Adelante y atrás funcionan con los valores de fábrica.

Después, con el carrito en el piso, ajusta los giros:
- El kit va a 11.1 V con 4 motores, así que gira más rápido que el carrito anterior.
- Si "gira a la derecha" da mucho más de 90°, baja `MS_POR_GRADO` en `01_fundamentos/backend/carrito.js` (está en 5 ms/grado).

## Problemas conocidos
- **El módulo ESP32-CAM original del kit se dañó.**
  - **Síntoma:** después de calentarse mucho, arrancaba siempre en modo de carga (`waiting for download`), incluso sin la cámara y solo con baterías.
  - **Consecuencia:** el programa no corría, así que no se conectaba al WiFi. Además, los pines IO14 e IO15 quedaban en alto y las **ruedas derechas giraban solas**.
  - **Solución:** se reemplazó por el ESP32-CAM del proyecto de los LEDs (MAC `68:09:47:f7:c4:c4`), sobre la misma placa base del kit. El módulo dañado tiene la MAC `58:2a:bd:79:19:ec`.
- **Ruedas derechas que giran solas** = el ESP32 no está ejecutando el programa. Apaga las baterías de inmediato y revisa el arranque.
- **No tengas el USB conectado y el switch de las baterías encendido** mientras el carrito está guardado: no lo dejes encendido sin usarlo.
- **Cámara bajo demanda** (`CAMARA_BAJO_DEMANDA` en `camara.cpp`): está desactivada. Se probó apagar el sensor tras 30 s sin uso para que no se calentara, pero no llegó a verificarse en funcionamiento.
- **Leer el puerto serie reinicia la placa.** Con esta placa base, abrir el monitor serie puede dejarla en modo de carga. Para ver el arranque sin ese efecto, usa un lector que fije DTR y RTS antes de abrir el puerto, como hace esptool.

## Respaldo del programa de fábrica
`respaldo/firmware_fabrica_lafvin.bin` es la flash completa (4 MB) con el programa original del kit: WiFi propio "ESP32-Cam Robot" en 192.168.4.1. Para restaurarlo:
```powershell
esptool --chip esp32 --port COM4 write_flash 0 respaldo\firmware_fabrica_lafvin.bin
```
