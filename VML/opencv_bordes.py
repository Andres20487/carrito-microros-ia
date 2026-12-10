"""Escala de grises + bordes de Canny (diapositivas 14 y 15).

Funciona en el contenedor de OpenVINO (ver correr_opencv_docker.ps1) o en el .venv.
"""
import argparse
import sys
from pathlib import Path

import cv2

from muestras import RAIZ, asegurar


def detectar_bordes(img):
    """Recibe una imagen BGR y devuelve sus bordes en blanco y negro."""
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    return cv2.Canny(gray, 100, 200)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--imagen", type=Path, help="Por defecto, muestras/bike.jpg")
    parser.add_argument("--salida", type=Path, default=RAIZ / "resultados" / "resultado_bordes.jpg")
    args = parser.parse_args()

    ruta = args.imagen or asegurar("bike.jpg")
    if not ruta.exists():
        print(f"ERROR: no existe el archivo {ruta}", file=sys.stderr)
        return 1

    img = cv2.imread(str(ruta))
    if img is None or img.size == 0:
        print("ERROR: OpenCV no pudo leer la imagen (archivo corrupto o formato inválido).", file=sys.stderr)
        return 1

    print("Imagen cargada con éxito. Procesando...")
    edges = detectar_bordes(img)

    args.salida.parent.mkdir(parents=True, exist_ok=True)
    if not cv2.imwrite(str(args.salida), edges):
        print(f"ERROR: no se pudo escribir en {args.salida}.", file=sys.stderr)
        return 1

    pixeles = int((edges > 0).sum())
    print(f"ÉXITO: {pixeles} píxeles de borde de {edges.size}.")
    print(f"Resultado guardado en {args.salida}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
