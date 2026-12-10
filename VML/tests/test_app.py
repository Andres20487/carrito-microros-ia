"""Prueba las rutas de la interfaz sin llamar a OpenRouter ni cargar BLIP."""
import base64
import io

import cv2
import numpy as np
import openai
import httpx
import pytest
from PIL import Image

import app as aplicacion

CABECERA = {"X-VML": "1"}


@pytest.fixture
def cliente():
    aplicacion.app.testing = True
    return aplicacion.app.test_client()


def _imagen(formato="PNG", exif=None):
    img = Image.new("RGB", (100, 60), "black")
    img.paste("white", (30, 15, 70, 45))
    salida = io.BytesIO()
    img.save(salida, formato, **({"exif": exif} if exif else {}))
    salida.seek(0)
    return salida


def _enviar(cliente, ruta, datos=None, archivo=None, cabeceras=CABECERA):
    cuerpo = dict(datos or {})
    if archivo is not None:
        cuerpo["imagen"] = (archivo, "foto.png")
    return cliente.post(ruta, data=cuerpo, headers=cabeceras, content_type="multipart/form-data")


def test_pagina_principal(cliente):
    respuesta = cliente.get("/")
    assert respuesta.status_code == 200
    assert "Arrastra una imagen" in respuesta.get_data(as_text=True)


def test_rechaza_peticiones_de_otros_sitios(cliente):
    assert _enviar(cliente, "/api/bordes", archivo=_imagen(), cabeceras={}).status_code == 403
    assert cliente.get("/", headers={"Host": "sitio-malicioso.com"}).status_code == 403


def test_bordes_devuelve_una_imagen_png(cliente):
    respuesta = _enviar(cliente, "/api/bordes", archivo=_imagen())
    assert respuesta.status_code == 200
    png = base64.b64decode(respuesta.json["imagen"].split(",", 1)[1])
    bordes = cv2.imdecode(np.frombuffer(png, np.uint8), cv2.IMREAD_GRAYSCALE)
    assert bordes.shape == (60, 100)
    assert bordes.max() == 255


@pytest.mark.parametrize("ruta", ["/api/bordes", "/api/blip", "/api/openrouter"])
def test_sin_imagen_o_con_archivo_falso_da_error_claro(cliente, ruta):
    assert "elige una imagen" in _enviar(cliente, ruta).json["error"]
    respuesta = _enviar(cliente, ruta, archivo=io.BytesIO(b"<html>no soy imagen</html>"))
    assert respuesta.status_code == 400
    assert "no es una imagen" in respuesta.json["error"]


def test_imagen_demasiado_grande(cliente, monkeypatch):
    monkeypatch.setitem(aplicacion.app.config, "MAX_CONTENT_LENGTH", 10)
    respuesta = _enviar(cliente, "/api/bordes", archivo=_imagen())
    assert respuesta.status_code == 413
    assert "límite" in respuesta.json["error"]


def test_openrouter_recibe_prompt_y_modelo(cliente, monkeypatch):
    capturado = {}

    def analizar(_, ruta, prompt, modelo):
        capturado.update(existe=ruta.exists(), sufijo=ruta.suffix, prompt=prompt, modelo=modelo)
        return "Una respuesta"

    monkeypatch.setenv("OPENROUTER_API_KEY", "clave-falsa")
    monkeypatch.setattr(aplicacion.orv, "analizar", analizar)
    respuesta = _enviar(cliente, "/api/openrouter", {"prompt": "Describe", "modelo": "a/b"}, _imagen())
    assert respuesta.json["texto"] == "Una respuesta"
    assert capturado == {"existe": True, "sufijo": ".png", "prompt": "Describe", "modelo": "a/b"}


def test_formato_no_admitido_por_la_api_se_convierte_a_jpeg(cliente, monkeypatch):
    sufijos = []
    monkeypatch.setenv("OPENROUTER_API_KEY", "clave-falsa")
    monkeypatch.setattr(aplicacion.orv, "analizar", lambda _, ruta, *a: sufijos.append(ruta.suffix) or "ok")
    assert _enviar(cliente, "/api/openrouter", archivo=_imagen("BMP")).status_code == 200
    assert sufijos == [".jpg"]


def test_foto_girada_por_exif_se_endereza(cliente):
    exif = Image.Exif()
    exif[aplicacion.ORIENTACION_EXIF] = 6  # Girada 90 grados, como una foto de celular.
    respuesta = _enviar(cliente, "/api/bordes", archivo=_imagen("JPEG", exif.tobytes()))
    png = base64.b64decode(respuesta.json["imagen"].split(",", 1)[1])
    assert cv2.imdecode(np.frombuffer(png, np.uint8), cv2.IMREAD_GRAYSCALE).shape == (100, 60)


def test_sin_clave_avisa(cliente, monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "")
    respuesta = _enviar(cliente, "/api/openrouter", archivo=_imagen())
    assert respuesta.status_code == 400
    assert "OPENROUTER_API_KEY" in respuesta.json["error"]


def test_modelo_saturado_da_un_mensaje_util(cliente, monkeypatch):
    def saturado(*_):
        peticion = httpx.Request("POST", "https://openrouter.ai")
        raise openai.RateLimitError("429", response=httpx.Response(429, request=peticion), body=None)

    monkeypatch.setenv("OPENROUTER_API_KEY", "clave-falsa")
    monkeypatch.setattr(aplicacion.orv, "analizar", saturado)
    respuesta = _enviar(cliente, "/api/openrouter", archivo=_imagen())
    assert respuesta.status_code == 502
    assert "saturado" in respuesta.json["error"]


def test_blip_exige_pregunta_y_motor_valido(cliente):
    assert "pregunta" in _enviar(cliente, "/api/blip", archivo=_imagen()).json["error"]
    respuesta = _enviar(cliente, "/api/blip", {"pregunta": "x", "backend": "otro"}, _imagen())
    assert respuesta.status_code == 400


def test_estado_no_expone_la_clave(cliente, monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "clave-secreta")
    respuesta = cliente.get("/api/estado")
    assert respuesta.json["clave"] is True
    assert "clave-secreta" not in respuesta.get_data(as_text=True)
