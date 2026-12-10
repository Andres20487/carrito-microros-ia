# VML: modelos de visión y lenguaje

Parte práctica de la presentación [vml.pdf](vml.pdf), con el código corregido donde el original fallaba.

| Script | Diapositivas | Qué hace | Necesita |
|--------|--------------|----------|----------|
| [atencion.py](atencion.py) | 1–5 | Calcula la atención `softmax(QKᵀ/√d_k)V` con NumPy | Solo Python |
| [openrouter_vision.py](openrouter_vision.py) | 9–13 | Analiza una imagen con un modelo de visión en la nube | Clave de OpenRouter |
| [opencv_bordes.py](opencv_bordes.py) | 14–15 | Detecta bordes con Canny | Python o Docker |
| [blip_vqa.py](blip_vqa.py) | 16–18 | Responde preguntas sobre una imagen, en PyTorch y OpenVINO | Cerca de 2 GB para el modelo |

## Instalación

Requiere Python 3.11. En PowerShell, desde esta carpeta:

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
```

## Interfaz visual

```powershell
.venv\Scripts\python app.py
```
Se abre en el navegador, en <http://127.0.0.1:7860>. Arrastra, pega o elige una imagen y usa una de las tres pestañas:

| Pestaña | Qué hace | Dónde corre |
|---------|----------|-------------|
| **Describir** | Responde lo que le pidas con un modelo de OpenRouter | En la nube; necesita la clave |
| **Preguntar** | Responde en inglés y muy breve con BLIP | En tu PC; la primera pregunta tarda más |
| **Bordes** | Detecta contornos con OpenCV y permite descargarlos | En tu PC |

La aplicación solo acepta conexiones desde tu propio PC y admite imágenes de hasta 20 MB. Para cerrarla, presiona <kbd>Ctrl</kbd> + <kbd>C</kbd> en la terminal.

## Uso por línea de comandos

### Atención
```powershell
.venv\Scripts\python atencion.py --objetivo hotel
```
Los pesos Q, K y V no están entrenados: la demo muestra el cálculo, no relaciones reales entre palabras.

### OpenRouter
1. Crea una clave en [openrouter.ai/keys](https://openrouter.ai/keys).
2. Copia `.env.example` como `.env` y pega ahí la clave. `.env` no debe subirse a ningún repositorio.
3. Ejecuta:

```powershell
.venv\Scripts\python openrouter_vision.py --listar-modelos
.venv\Scripts\python openrouter_vision.py --imagen muestras\bike.jpg --prompt "Describe los obstáculos para un robot móvil."
```
El modelo por defecto, `nvidia/nemotron-3.5-super-vl:free`, no tiene costo, pero sí límites de uso. Si recibes un error 404 o 429, elige otro modelo de la lista y usa `--modelo` o `OPENROUTER_MODEL`; los que terminan en `:free` son gratuitos y el resto consume saldo. Evita enviar imágenes privadas a modelos gratuitos, porque el proveedor puede registrarlas.

### OpenCV
Con Docker Desktop abierto:
```powershell
.\correr_opencv_docker.ps1
```
Sin Docker:
```powershell
.venv\Scripts\python opencv_bordes.py
```
El resultado queda en `resultados\resultado_bordes.jpg`. La imagen de Docker ocupa varios GB; para liberarlos, usa `docker rmi openvino/ubuntu24_dev:latest`. En Docker, `pip` avisa de un conflicto de `numpy` con `openmodelzoo-modelapi`: no afecta, porque el script no usa ese paquete.

### BLIP
```powershell
.venv\Scripts\python blip_vqa.py --imagen muestras\bike.jpg --pregunta "What animal is in the image?"
```
- `--backend pytorch`, `openvino` o `ambos` (por defecto).
- `--dispositivo` elige el hardware de OpenVINO: `CPU`, `GPU` o `NPU`.
- BLIP solo entiende inglés.

La primera ejecución descarga el modelo en `modelos\huggingface` y lo convierte a OpenVINO en `modelos\blip_openvino`. En el PC de prueba, cada respuesta tardó entre 8 y 27 s en CPU, sin una ventaja clara de ningún backend. Esta conversión no usa caché en el decodificador, así que las respuestas largas son más lentas.

## Pruebas

```powershell
.venv\Scripts\python -m pytest
```
Tardan unos minutos porque cargan el modelo BLIP real. Las de OpenRouter simulan la API: no gastan saldo, pero tampoco confirman que el servicio real responda.

## Diferencias con el PDF

| Diapositiva | En el PDF | Problema | En este proyecto |
|-------------|-----------|----------|------------------|
| 9–12 | Nebius con `Qwen/Qwen2.5-VL-72B-Instruct` | Nebius [retiró ese modelo el 31 de agosto de 2026](https://docs.tokenfactory.nebius.com/august-2026-deprecation-notice.md) | OpenRouter con un modelo de visión configurable |
| 11 | Clave por defecto `"v1.token"` | La validación de clave vacía nunca se dispara | Sin valor por defecto; la clave va en `.env` |
| 12 | `gustavo.jpg` | El archivo no viene con el PDF | `--imagen`; por defecto, una muestra |
| 14 | URL de `bike.jpg` truncada | Descarga HTML, y OpenCV lo reporta como archivo corrupto | URL completa y validación del JPEG |
| 14 | Carpeta `C:\openvino_res` | Depende de una ruta externa | Monta el proyecto; el resultado va a `resultados\` |
| 17 | URL de `cat.jpg` truncada | Devuelve un error 400 | URL completa |
| 17 | `processor.decode(out, ...)` | `generate` devuelve un lote, no una secuencia | `processor.decode(salida[0], ...)` |
| 17 | "transformers usará OpenVINO si está configurado" | Ese código corre solo en PyTorch; `openvino` ni se usa | Conversión real a OpenVINO |

El [taller de la diapositiva 18](https://github.com/nilutpolkashyap/vlms_with_ros2_workshop) inspiró la división de BLIP en tres modelos. **No se incluyeron** sus nodos de ROS 2 ni GroundedSAM.
