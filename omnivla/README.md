# OmniVLA: navegación del carrito con un modelo visión-lenguaje-acción

Módulo independiente: no reemplaza la visión con VML (`esp32/VML`) ni la vista **Carrito**. Se usa desde la vista **OmniVLA** de `01_fundamentos` (`/omnivla`).

[OmniVLA](https://github.com/NHirose/OmniVLA) ([artículo](https://arxiv.org/abs/2509.19480)) es un modelo de navegación entrenado con más de 9,500 horas de recorridos de robots. A diferencia de un VLM, no responde con texto: con la foto actual y una meta, calcula **8 puntos de trayectoria en metros**, relativos al robot.

Este módulo usa **OmniVLA-edge**, la versión ligera (434 MB, basada en EfficientNet y CLIP), porque corre en CPU. El modelo completo (7.5 mil millones de parámetros) necesita una GPU con mucha memoria.

```
Celular (foto) ─▶ Vue /omnivla ─▶ Node /api/omnivla/navegar ─▶ servicio.py (7870) ─▶ OmniVLA-edge
                                    │  traduce la meta al inglés (CLIP)        8 puntos de trayectoria
                                    └─▶ elige el punto 4 → "girar X°, avanzar Y s" ─▶ puente ROS 2 ─▶ carrito
```

## Metas posibles
| Modo | Qué le das | Ejemplo |
|------|------------|---------|
| Instrucción | Lo que debe buscar, en español; el backend lo traduce al inglés | "la silla roja" |
| Foto del destino | Una foto tomada desde el lugar al que debe llegar | — |
| Posición | Metros adelante e izquierda (negativo = derecha) | 2 m adelante, 1 m a la derecha |
| Instrucción + posición | Las dos cosas | "la puerta", 3 m adelante |

La combinación foto + instrucción no está soportada en la versión edge.

## Instalación (una sola vez)
Requiere Python 3.11. En PowerShell, desde esta carpeta:

```powershell
git clone --depth 1 https://github.com/NHirose/OmniVLA.git upstream
py -3.11 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
mkdir modelos\omnivla-edge
curl.exe -L -o modelos\omnivla-edge\omnivla-edge.pth https://huggingface.co/NHirose/omnivla-edge/resolve/main/omnivla-edge.pth
.venv\Scripts\python -c "import clip; clip.load('ViT-B/32', device='cpu', download_root='modelos/clip')"
```
- Son unos 750 MB entre los pesos de OmniVLA y CLIP. Por el hotspot del celular tardó casi una hora; por red cableada, menos de un minuto.
- `requirements.txt` instala PyTorch para CPU. Con una GPU NVIDIA, instala la versión CUDA de PyTorch y el servicio la usará sola.
- `upstream/` es el código oficial y no se modifica. `modelo.py` lo importa y corrige un detalle que lo hacía fallar en CPU: `get_device()` devuelve -1.

## Uso
```powershell
.venv\Scripts\python servicio.py
```
Listo cuando muestra `OmniVLA-edge listo en cpu`, tras unos 30 s. Luego, en la app, abre **OmniVLA**:

1. Elige el modo y escribe la meta.
2. Pon el celular sobre el carrito, mirando hacia adelante.
3. **Tomar foto y dar un paso**: el carrito gira hacia el punto elegido y avanza.
4. Repite. El servicio guarda las últimas 5 fotos como contexto, porque el modelo las usa para entender el movimiento. Al cambiar la meta, el historial se reinicia.

Con la cámara en vivo (Chrome con el ajuste de `COMO_CORRER.md`), **Navegar sola** repite foto → trayectoria → movimiento durante los ciclos que elijas. **Detener** frena el carrito.

## Rendimiento en el PC de prueba (i7-1165G7, sin GPU)
| | Tiempo |
|---|---|
| Carga del modelo | 27–38 s, al iniciar el servicio |
| Primera inferencia | ~15 s |
| Siguientes | 0.3–0.7 s |

## Calibración
- `OMNIVLA_MS_POR_METRO` en `01_fundamentos/backend/.env` (por defecto 2000) es cuánto tarda el carrito en avanzar 1 m. Para medirlo, avanza 2 s con el control manual y mide la distancia.
- Los giros usan `MS_POR_GRADO` de `carrito.js`, el mismo que las órdenes por texto.
- `PUNTO_OBJETIVO` en `omnivla.js` (por defecto 4, como el código oficial) es qué tan lejos de la trayectoria se apunta en cada paso.

## Limitaciones
- El modelo se entrenó con robots que conocen su posición (GPS y odometría) y se mueven de forma continua. El carrito solo avanza por tiempo, así que la posición es aproximada y el error se acumula.
- Las fotos del celular tienen otra altura y otro ángulo que las cámaras de los robots de entrenamiento, y eso puede empeorar las trayectorias.
- No hay imágenes satelitales: se pasan imágenes negras, como en el ejemplo oficial.

## Pruebas
```powershell
.venv\Scripts\python -m pytest
```
Cargan el modelo real y prueban cada modo, el historial y el servicio HTTP. Tardan cerca de 1 minuto.
