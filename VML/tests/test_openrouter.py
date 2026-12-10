"""Comprueba la petición HTTP sin llamar a la API real ni gastar saldo."""
import base64
import json
import sys

import httpx
import pytest

import openrouter_vision as orv


def _respuesta_valida(contenido="Hay una bicicleta."):
    return {
        "id": "x",
        "object": "chat.completion",
        "created": 0,
        "model": "m",
        "choices": [
            {"index": 0, "finish_reason": "stop", "message": {"role": "assistant", "content": contenido}}
        ],
    }


def _cliente(manejar):
    return orv.crear_cliente("clave-falsa", transport=httpx.MockTransport(manejar))


def test_envia_imagen_y_prompt_con_el_formato_de_la_api(tmp_path):
    imagen = tmp_path / "foto.png"
    imagen.write_bytes(b"datos-de-prueba")
    capturada = {}

    def manejar(request: httpx.Request) -> httpx.Response:
        capturada["url"] = str(request.url)
        capturada["auth"] = request.headers["authorization"]
        capturada["cuerpo"] = json.loads(request.content)
        return httpx.Response(200, json=_respuesta_valida())

    assert orv.analizar(_cliente(manejar), imagen, "Describe") == "Hay una bicicleta."

    assert capturada["url"] == "https://openrouter.ai/api/v1/chat/completions"
    assert capturada["auth"] == "Bearer clave-falsa"
    assert capturada["cuerpo"]["model"] == orv.MODELO
    texto, img = capturada["cuerpo"]["messages"][0]["content"]
    assert texto == {"type": "text", "text": "Describe"}
    prefijo, datos = img["image_url"]["url"].split(",", 1)
    assert prefijo == "data:image/png;base64"
    assert base64.b64decode(datos) == b"datos-de-prueba"


def test_error_del_proveedor_dentro_de_un_http_200(tmp_path):
    imagen = tmp_path / "foto.jpg"
    imagen.write_bytes(b"x")
    cuerpo = {"id": "x", "error": {"code": 502, "message": "Proveedor caído"}}
    cliente = _cliente(lambda _: httpx.Response(200, json=cuerpo))
    with pytest.raises(RuntimeError, match="Proveedor caído"):
        orv.analizar(cliente, imagen)


def test_respuesta_vacia_no_se_presenta_como_valida(tmp_path):
    imagen = tmp_path / "foto.jpg"
    imagen.write_bytes(b"x")
    cliente = _cliente(lambda _: httpx.Response(200, json=_respuesta_valida("")))
    with pytest.raises(RuntimeError, match="vacía"):
        orv.analizar(cliente, imagen)


def test_lista_solo_modelos_que_aceptan_imagenes():
    def modelo(nombre, entradas, salidas=("text",)):
        return {
            "id": nombre,
            "object": "model",
            "created": 0,
            "owned_by": "x",
            "architecture": {"input_modalities": list(entradas), "output_modalities": list(salidas)},
        }

    datos = [
        modelo("solo/texto", ["text"]),
        modelo("b/vision", ["text", "image"]),
        modelo("a/vision", ["image", "text"]),
        modelo("genera/imagenes", ["image", "text"], ["image"]),
    ]
    cliente = _cliente(lambda _: httpx.Response(200, json={"object": "list", "data": datos}))
    assert orv.modelos_de_vision(cliente) == ["a/vision", "b/vision"]


def test_sin_clave_termina_con_error(monkeypatch, capsys):
    monkeypatch.setenv("OPENROUTER_API_KEY", "")
    monkeypatch.setattr(sys, "argv", ["openrouter_vision.py"])
    assert orv.main() == 1
    assert "falta OPENROUTER_API_KEY" in capsys.readouterr().err


def test_modelo_inexistente_informa_el_error(monkeypatch, tmp_path, capsys):
    imagen = tmp_path / "foto.jpg"
    imagen.write_bytes(b"x")
    transporte = httpx.MockTransport(lambda _: httpx.Response(404, json={"error": {"message": "No endpoints found"}}))
    crear = orv.crear_cliente
    monkeypatch.setattr(orv, "crear_cliente", lambda clave: crear(clave, transport=transporte))
    monkeypatch.setenv("OPENROUTER_API_KEY", "clave-falsa")
    monkeypatch.setattr(sys, "argv", ["openrouter_vision.py", "--imagen", str(imagen)])
    assert orv.main() == 1
    assert "NotFoundError" in capsys.readouterr().err
