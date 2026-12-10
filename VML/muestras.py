"""Imágenes de prueba: se descargan una sola vez y se valida que sean JPEG reales."""
import sys
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parent
CARPETA = RAIZ / "muestras"

# Las URL del PDF están truncadas: la de OpenVINO devuelve una página HTML y la
# de Google un error 400. Por eso OpenCV decía "archivo corrupto".
URLS = {
    "bike.jpg": "https://storage.openvinotoolkit.org/repositories/openvino_notebooks/data/data/image/coco_bike.jpg",
    "cat.jpg": "http://images.cocodataset.org/val2017/000000039769.jpg",
}


def asegurar(nombre: str) -> Path:
    """Devuelve la ruta de la muestra y la descarga si todavía no existe."""
    ruta = CARPETA / nombre
    if ruta.exists():
        return ruta
    if nombre not in URLS:
        raise ValueError(f"Muestra desconocida: {nombre}. Disponibles: {', '.join(URLS)}")

    CARPETA.mkdir(exist_ok=True)
    print(f"Descargando {nombre}...")
    with urllib.request.urlopen(URLS[nombre], timeout=60) as respuesta:
        datos = respuesta.read()
    if not datos.startswith(b"\xff\xd8\xff"):
        raise ValueError(f"{URLS[nombre]} no devolvió un JPEG válido.")
    ruta.write_bytes(datos)
    return ruta


if __name__ == "__main__":
    for nombre_muestra in URLS:
        print(asegurar(nombre_muestra))
    sys.exit(0)
