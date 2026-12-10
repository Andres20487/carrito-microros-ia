"""Servicio HTTP local de OmniVLA-edge: recibe la foto actual y la meta, y devuelve la trayectoria."""
import argparse
import io
import threading
import time

from flask import Flask, abort, jsonify, request
from PIL import Image, ImageOps
from werkzeug.exceptions import RequestEntityTooLarge

PUERTO = 7870
MAX_MB = 10
DISTANCIA_MAXIMA_M = 10.0

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_MB * 1024 * 1024

# El modelo tarda en cargar: se carga en segundo plano y /api/estado informa el avance
_estado = {"listo": False, "error": None, "segundosCarga": None}
_modelo = None


def _cargar_modelo(dispositivo: str | None) -> None:
    global _modelo
    inicio = time.perf_counter()
    try:
        from modelo import OmniVLA  # Importa PyTorch: se hace aquí para que el servicio responda enseguida.

        _modelo = OmniVLA(dispositivo)
        _estado.update(listo=True, segundosCarga=round(time.perf_counter() - inicio, 1))
        print(f"OmniVLA-edge listo en {_modelo.dispositivo} ({_estado['segundosCarga']} s)")
    except Exception as e:  # El error se muestra en /api/estado y en la interfaz
        _estado["error"] = str(e)
        print(f"No se pudo cargar OmniVLA-edge: {e}")


class ErrorUsuario(Exception):
    def __init__(self, mensaje: str, estado: int = 400):
        super().__init__(mensaje)
        self.mensaje = mensaje
        self.estado = estado


@app.errorhandler(ErrorUsuario)
def _manejar_error(error: ErrorUsuario):
    return jsonify(error=error.mensaje), error.estado


@app.errorhandler(RequestEntityTooLarge)
def _manejar_exceso(_):
    return jsonify(error=f"Las imágenes superan el límite de {MAX_MB} MB."), 413


# Con --docker se acepta además el nombre con el que los contenedores llegan al PC
HOSTS_PERMITIDOS = {"127.0.0.1", "localhost"}


@app.before_request
def _solo_uso_local():
    # Igual que VML: solo el backend de este PC puede usarlo
    if request.host.split(":")[0] not in HOSTS_PERMITIDOS:
        abort(403)
    if request.method == "POST" and request.headers.get("X-OmniVLA") != "1":
        abort(403)


def _leer_imagen(campo: str, obligatoria: bool = True) -> Image.Image | None:
    archivo = request.files.get(campo)
    if archivo is None or not archivo.filename:
        if obligatoria:
            raise ErrorUsuario("Falta la foto de la cámara.")
        return None
    try:
        imagen = Image.open(io.BytesIO(archivo.read()))
        imagen.load()
    except Exception as e:
        raise ErrorUsuario("El archivo no es una imagen válida.") from e
    return ImageOps.exif_transpose(imagen).convert("RGB")


def _numero(campo: str) -> float:
    try:
        valor = float(request.form.get(campo) or 0)
    except ValueError as e:
        raise ErrorUsuario(f"'{campo}' debe ser un número.") from e
    return max(-DISTANCIA_MAXIMA_M, min(DISTANCIA_MAXIMA_M, valor))


@app.get("/api/estado")
def estado():
    return jsonify(
        listo=_estado["listo"],
        error=_estado["error"],
        segundosCarga=_estado["segundosCarga"],
        dispositivo=str(_modelo.dispositivo) if _modelo else None,
        historial=_modelo.fotos_en_historial if _modelo else 0,
    )


@app.post("/api/navegar")
def navegar():
    if _estado["error"]:
        raise ErrorUsuario(f"El modelo no se pudo cargar: {_estado['error']}", 503)
    if not _estado["listo"]:
        raise ErrorUsuario("El modelo todavía se está cargando. Espera unos segundos.", 503)

    imagen = _leer_imagen("imagen")
    if request.form.get("reiniciar") == "1":
        _modelo.reiniciar()

    inicio = time.perf_counter()
    try:
        puntos = _modelo.trayectoria(
            imagen,
            modo=request.form.get("modo", "lenguaje"),
            instruccion=request.form.get("instruccion", "").strip()[:200],
            imagen_objetivo=_leer_imagen("imagen_objetivo", obligatoria=False),
            adelante_m=_numero("adelante"),
            izquierda_m=_numero("izquierda"),
        )
    except ValueError as e:
        raise ErrorUsuario(str(e)) from e
    return jsonify(
        puntos=puntos,
        segundos=round(time.perf_counter() - inicio, 2),
        historial=_modelo.fotos_en_historial,
    )


@app.post("/api/reiniciar")
def reiniciar():
    if _modelo:
        _modelo.reiniciar()
    return jsonify(historial=0)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--puerto", type=int, default=PUERTO)
    parser.add_argument("--dispositivo", help="cpu o cuda (por defecto, cuda si hay GPU)")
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
        help="Dentro de Docker Compose: acepta pedidos dirigidos a este nombre (p. ej. omnivla) y escucha en todas las redes del contenedor",
    )
    args = parser.parse_args()

    threading.Thread(target=_cargar_modelo, args=(args.dispositivo,), daemon=True).start()
    print(f"OmniVLA en http://127.0.0.1:{args.puerto} (Ctrl+C para cerrarlo). Cargando el modelo...")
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
