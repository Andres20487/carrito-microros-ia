"""Interfaz web local para analizar imágenes con OpenRouter, BLIP y OpenCV."""
import argparse
import base64
import io
import tempfile
import threading
import time
import webbrowser
from pathlib import Path

import cv2
import numpy as np
import openai
from flask import Flask, abort, jsonify, request, send_file
from PIL import Image, ImageOps
from werkzeug.exceptions import RequestEntityTooLarge

import openrouter_vision as orv
from muestras import RAIZ
from opencv_bordes import detectar_bordes

PUERTO = 7860
MAX_MB = 20
EXTENSIONES = {"JPEG": ".jpg", "PNG": ".png", "WEBP": ".webp", "GIF": ".gif"}
ORIENTACION_EXIF = 274

app = Flask(__name__, static_folder=None)
app.config["MAX_CONTENT_LENGTH"] = MAX_MB * 1024 * 1024

_blip_lock = threading.Lock()
_blip = {}


class ErrorUsuario(Exception):
    """Error con un mensaje pensado para mostrarse en la interfaz."""

    def __init__(self, mensaje: str, estado: int = 400):
        super().__init__(mensaje)
        self.mensaje = mensaje
        self.estado = estado


@app.errorhandler(ErrorUsuario)
def _manejar_error(error: ErrorUsuario):
    return jsonify(error=error.mensaje), error.estado


@app.errorhandler(RequestEntityTooLarge)
def _manejar_exceso(_):
    return jsonify(error=f"La imagen supera el límite de {MAX_MB} MB."), 413


# Con --docker se acepta además el nombre con el que los contenedores llegan al PC
HOSTS_PERMITIDOS = {"127.0.0.1", "localhost"}


@app.before_request
def _solo_uso_local():
    # Evita que otra página web abierta en el navegador use esta app y tu clave:
    # una petición de otro sitio no puede añadir la cabecera sin permiso previo.
    if request.host.split(":")[0] not in HOSTS_PERMITIDOS:
        abort(403)
    if request.method == "POST" and request.headers.get("X-VML") != "1":
        abort(403)


def _leer_imagen() -> tuple[bytes, str]:
    """Valida la imagen recibida y la normaliza si hace falta."""
    archivo = request.files.get("imagen")
    if archivo is None or not archivo.filename:
        raise ErrorUsuario("Primero elige una imagen.")
    datos = archivo.read()
    try:
        Image.open(io.BytesIO(datos)).verify()
        imagen = Image.open(io.BytesIO(datos))
        imagen.load()
    except Exception as e:
        raise ErrorUsuario("El archivo no es una imagen válida o su formato no es compatible.") from e

    girada = imagen.getexif().get(ORIENTACION_EXIF, 1) != 1
    if imagen.format in EXTENSIONES and not girada:
        return datos, imagen.format

    # Fotos de celular giradas por EXIF o formatos que la API no acepta, como BMP.
    salida = io.BytesIO()
    ImageOps.exif_transpose(imagen).convert("RGB").save(salida, "JPEG", quality=95)
    return salida.getvalue(), "JPEG"


def _con_archivo_temporal(datos: bytes, formato: str, funcion):
    with tempfile.TemporaryDirectory() as carpeta:
        ruta = Path(carpeta) / f"imagen{EXTENSIONES[formato]}"
        ruta.write_bytes(datos)
        return funcion(ruta)


def _mensaje_openrouter(error: openai.APIStatusError) -> str:
    mensajes = {
        401: "OpenRouter rechazó la clave. Revisa OPENROUTER_API_KEY en el archivo .env.",
        402: "Tu cuenta de OpenRouter no tiene saldo para este modelo. Prueba uno terminado en :free.",
        404: "OpenRouter no encontró ese modelo. Elige otro de la lista.",
        429: "El modelo está saturado o alcanzaste el límite de uso. Espera un momento o elige otro modelo.",
    }
    return mensajes.get(error.status_code, f"OpenRouter devolvió un error. {error.message}")


def _responder_blip(ruta: Path, pregunta: str, backend: str) -> str:
    # El lock evita cargar el modelo dos veces si llegan dos peticiones seguidas.
    with _blip_lock:
        import blip_vqa  # Importa PyTorch: se hace aquí para que la app abra rápido.

        if "pytorch" not in _blip:
            _blip["pytorch"] = blip_vqa.cargar_pytorch()
        processor, model = _blip["pytorch"]
        if backend == "pytorch":
            return blip_vqa.responder_pytorch(processor, model, ruta, pregunta)
        if "openvino" not in _blip:
            _blip["openvino"] = blip_vqa.BlipOpenVINO(processor, model)
        return _blip["openvino"].responder(ruta, pregunta)


@app.get("/")
def inicio():
    return send_file(RAIZ / "interfaz" / "index.html")


@app.get("/api/estado")
def estado():
    return jsonify(clave=bool(orv.obtener_clave()), modelo=orv.MODELO)


@app.get("/api/modelos")
def modelos():
    # Los gratuitos van primero porque no consumen saldo.
    lista = orv.modelos_de_vision(orv.crear_cliente(orv.obtener_clave() or "sin-clave"))
    return jsonify(modelos=sorted(lista, key=lambda m: (not m.endswith(":free"), m)))


@app.post("/api/openrouter")
def analizar_openrouter():
    datos, formato = _leer_imagen()
    clave = orv.obtener_clave()
    if not clave:
        raise ErrorUsuario("Falta OPENROUTER_API_KEY en el archivo .env.")
    prompt = request.form.get("prompt", "").strip() or orv.PROMPT
    modelo = request.form.get("modelo", "").strip() or orv.MODELO

    inicio_t = time.perf_counter()
    try:
        texto = _con_archivo_temporal(
            datos, formato, lambda ruta: orv.analizar(orv.crear_cliente(clave), ruta, prompt, modelo)
        )
    except openai.APIStatusError as e:
        raise ErrorUsuario(_mensaje_openrouter(e), 502) from e
    except (openai.APIError, RuntimeError) as e:
        raise ErrorUsuario(f"No se pudo completar el análisis: {e}", 502) from e
    return jsonify(texto=texto, detalle=modelo, segundos=round(time.perf_counter() - inicio_t, 1))


@app.post("/api/blip")
def preguntar_blip():
    datos, formato = _leer_imagen()
    pregunta = request.form.get("pregunta", "").strip()
    if not pregunta:
        raise ErrorUsuario("Escribe una pregunta en inglés.")
    backend = request.form.get("backend", "pytorch")
    if backend not in ("pytorch", "openvino"):
        raise ErrorUsuario("Motor no válido.")

    inicio_t = time.perf_counter()
    respuesta = _con_archivo_temporal(datos, formato, lambda ruta: _responder_blip(ruta, pregunta, backend))
    detalle = "PyTorch" if backend == "pytorch" else "OpenVINO"
    return jsonify(texto=respuesta, detalle=f"BLIP en {detalle}", segundos=round(time.perf_counter() - inicio_t, 1))


@app.post("/api/bordes")
def bordes():
    datos, _ = _leer_imagen()
    inicio_t = time.perf_counter()
    rgb = np.array(Image.open(io.BytesIO(datos)).convert("RGB"))
    resultado = detectar_bordes(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR))
    _, png = cv2.imencode(".png", resultado)
    return jsonify(
        imagen=f"data:image/png;base64,{base64.b64encode(png.tobytes()).decode()}",
        detalle=f"{int((resultado > 0).sum()):,} píxeles de borde".replace(",", "."),
        segundos=round(time.perf_counter() - inicio_t, 1),
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--puerto", type=int, default=PUERTO)
    parser.add_argument("--no-abrir", action="store_true", help="No abre el navegador")
    parser.add_argument(
        "--docker",
        action="store_true",
        help="Acepta también al backend en Docker (host.docker.internal). Escucha en todas las redes: úsalo solo en redes de confianza",
    )
    parser.add_argument(
        "--permitir",
        action="append",
        default=[],
        metavar="NOMBRE",
        help="Dentro de Docker Compose: acepta pedidos dirigidos a este nombre (p. ej. vml) y escucha en todas las redes del contenedor",
    )
    args = parser.parse_args()

    url = f"http://127.0.0.1:{args.puerto}"
    print(f"Interfaz disponible en {url} (Ctrl+C para cerrarla)")
    if not args.no_abrir:
        threading.Timer(1.0, webbrowser.open, [url]).start()
    # Sin --docker solo escucha en este PC: nadie más en la red puede usar tu clave.
    host = "127.0.0.1"
    if args.docker:
        HOSTS_PERMITIDOS.add("host.docker.internal")
        host = "0.0.0.0"
        print("Modo Docker: acepta pedidos de los contenedores en host.docker.internal")
    if args.permitir:
        HOSTS_PERMITIDOS.update(args.permitir)
        host = "0.0.0.0"
        print(f"Acepta pedidos dirigidos a: {', '.join(sorted(HOSTS_PERMITIDOS))}")
    app.run(host=host, port=args.puerto, threaded=True)


if __name__ == "__main__":
    main()
