import sys

import cv2
import numpy as np

import opencv_bordes


def _ejecutar(monkeypatch, *argumentos):
    monkeypatch.setattr(sys, "argv", ["opencv_bordes.py", *map(str, argumentos)])
    return opencv_bordes.main()


def test_detecta_los_bordes_de_un_cuadrado(monkeypatch, tmp_path):
    img = np.zeros((100, 100, 3), np.uint8)
    img[30:70, 30:70] = 255
    entrada, salida = tmp_path / "cuadro.png", tmp_path / "nueva" / "bordes.png"
    cv2.imwrite(str(entrada), img)

    assert _ejecutar(monkeypatch, "--imagen", entrada, "--salida", salida) == 0

    bordes = cv2.imread(str(salida), cv2.IMREAD_GRAYSCALE)
    assert bordes[30:70, 29:31].max() == 255  # Lado izquierdo del cuadrado.
    assert bordes[50, 50] == 0  # Interior liso, sin bordes.


def test_html_con_extension_jpg_da_error_claro(monkeypatch, tmp_path, capsys):
    # Es lo que descarga el curl del PDF: su URL truncada devuelve una página HTML.
    falso = tmp_path / "bike.jpg"
    falso.write_text("<html></html>")
    assert _ejecutar(monkeypatch, "--imagen", falso, "--salida", tmp_path / "s.jpg") == 1
    assert "corrupto" in capsys.readouterr().err
