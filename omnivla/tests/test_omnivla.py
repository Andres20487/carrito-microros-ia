"""Pruebas con el modelo real (tardan unos segundos en cargar los pesos)."""
import io
import sys
from pathlib import Path

import pytest
from PIL import Image

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ))

import servicio  # noqa: E402
from modelo import OmniVLA  # noqa: E402

EJEMPLO = RAIZ / "upstream" / "inference" / "current_img.jpg"
DESTINO = RAIZ / "upstream" / "inference" / "goal_img.jpg"


@pytest.fixture(scope="module")
def modelo():
    return OmniVLA("cpu")


@pytest.mark.parametrize(
    "modo, extra",
    [
        ("lenguaje", {"instruccion": "blue trash bin"}),
        ("posicion", {"adelante_m": 2.0, "izquierda_m": 1.0}),
        ("lenguaje_posicion", {"instruccion": "the door", "adelante_m": 1.0}),
    ],
)
def test_trayectoria_por_modo(modelo, modo, extra):
    modelo.reiniciar()
    puntos = modelo.trayectoria(Image.open(EJEMPLO), modo, **extra)
    assert len(puntos) == 8
    assert all({"adelante", "izquierda", "giro"} <= p.keys() for p in puntos)


def test_meta_con_imagen(modelo):
    puntos = modelo.trayectoria(Image.open(EJEMPLO), "imagen", imagen_objetivo=Image.open(DESTINO))
    assert len(puntos) == 8


def test_historial_crece_hasta_cinco_y_se_reinicia(modelo):
    modelo.reiniciar()
    for _ in range(7):
        modelo.trayectoria(Image.open(EJEMPLO), "lenguaje", instruccion="chair")
    assert modelo.fotos_en_historial == 5
    modelo.reiniciar()
    assert modelo.fotos_en_historial == 0


def test_valida_entradas(modelo):
    with pytest.raises(ValueError):
        modelo.trayectoria(Image.open(EJEMPLO), "lenguaje")
    with pytest.raises(ValueError):
        modelo.trayectoria(Image.open(EJEMPLO), "imagen")
    with pytest.raises(ValueError):
        modelo.trayectoria(Image.open(EJEMPLO), "imagen_y_texto")


@pytest.fixture
def cliente(modelo):
    servicio._modelo = modelo
    servicio._estado.update(listo=True, error=None)
    return servicio.app.test_client()


def _foto():
    return (io.BytesIO(EJEMPLO.read_bytes()), "actual.jpg")


def test_servicio_navegar(cliente):
    r = cliente.post(
        "/api/navegar",
        data={"imagen": _foto(), "modo": "lenguaje", "instruccion": "door"},
        headers={"X-OmniVLA": "1"},
        content_type="multipart/form-data",
    )
    assert r.status_code == 200
    assert len(r.get_json()["puntos"]) == 8


def test_servicio_rechaza_sin_cabecera(cliente):
    r = cliente.post("/api/navegar", data={"imagen": _foto(), "modo": "lenguaje"}, content_type="multipart/form-data")
    assert r.status_code == 403


def test_servicio_error_legible(cliente):
    r = cliente.post(
        "/api/navegar",
        data={"imagen": _foto(), "modo": "lenguaje"},
        headers={"X-OmniVLA": "1"},
        content_type="multipart/form-data",
    )
    assert r.status_code == 400
    assert "instrucción" in r.get_json()["error"]
