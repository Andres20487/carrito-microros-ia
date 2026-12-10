# Carrito con micro-ROS (ESP32 WROOM-32 + L298N + HC-SR04)

El usuario escribe una orden ("avanza 2 segundos y gira a la derecha") en la vista **Carrito** de
`01_fundamentos`; el LLM (OpenRouter) la convierte en pasos y el carrito los ejecuta.

```
Vue /carrito ─▶ Node /api/carrito/ordenar ─▶ OpenRouter: [{adelante, 2 s}, {derecha, 90°}]
                     │  HTTP POST /carrito {"accion":"f","ms":2000}  (uno por paso)
                     ▼
              Puente Python (8765) ─▶ ROS 2 /carrito/cmd "7 f 2000"
                     ▲                        │ agente micro-ROS (UDP 8888)
                     │                        ▼
              /carrito/estado "7 ok" ◀── ESP32: mueve los motores, se detiene solo y responde
```

## Conexiones (tomadas del programa MicroPython original)
| Componente | Pin ESP32 |
|------------|-----------|
| L298N IN1 / IN2 (motor izquierdo) | GPIO18 / GPIO5 |
| L298N IN3 / IN4 (motor derecho)   | GPIO33 / GPIO25 |
| ENA / ENB | jumper puesto (velocidad máxima) |
| HC-SR04 TRIG / ECHO | GPIO26 / GPIO27 |

## Protocolo ROS 2
- `/carrito/cmd` (`std_msgs/String`): `"<id> <accion> <ms>"`; acción `f` adelante, `b` atrás,
  `l` izquierda, `r` derecha, `s` detener. Máximo 10 s por movimiento.
- `/carrito/estado` (`std_msgs/String`): `"<id> ok"`, `"<id> obstaculo <cm>"`, `"<id> interrumpido"`, `"<id> error"`.
- Al avanzar frena si hay un obstáculo a menos de 20 cm. Si pierde el agente, se detiene.

## Cargar el firmware
**Desconecta el L298N del ESP32 antes de cargar**: con el puente H conectado la carga falla
("The chip stopped responding") o la placa no entra en modo de carga.
```powershell
arduino-cli compile --fqbn esp32:esp32:esp32 -u -p COM5 carrito_microros
```
Si no entra sola en modo de carga: mantener **BOOT**, presionar y soltar **RST**, soltar BOOT.

Si la carga falla a mitad (`Invalid head of packet (0x65)`, `The chip stopped responding` o `Failed to communicate with the flash chip`), usa el cargador del propio chip (`--no-stub`). Es más lento, pero fue el que funcionó. Primero compila con `--build-path build`; después, con el esptool del paquete esp32:
```powershell
esptool --chip esp32 --port COM5 --baud 115200 --no-stub --connect-attempts 0 write_flash -z --flash_mode dio --flash_freq 40m --flash_size 4MB `
  0x1000 build\carrito_microros.ino.bootloader.bin 0x8000 build\carrito_microros.ino.partitions.bin `
  0xe000 <Arduino15>\packages\esp32\hardware\esp32\2.0.17\tools\partitions\boot_app0.bin 0x10000 build\carrito_microros.ino.bin
```
Con `--connect-attempts 0` esptool espera indefinidamente: ese es el momento de hacer BOOT + RST.

`agent_ip` en el `.ino` debe ser la IP actual del PC en BrCiro; el hotspot puede cambiarla.

## Calibrar
- Giros: `MS_POR_GRADO` en `01_fundamentos/backend/carrito.js` (5 ms/grado → 90° ≈ 450 ms).
- Si avanza al revés o gira al lado contrario, intercambia los pines en `carrito_microros.ino`.

## Respaldo
`respaldo/firmware_original.bin` es la flash completa (MicroPython + programa web anterior). Para restaurarla:
```powershell
esptool --port COM5 write_flash 0 respaldo\firmware_original.bin
```
