"""Análisis de imágenes con un modelo de visión en OpenRouter (adapta las diapositivas 9 a 13)."""
import argparse
import base64
import mimetypes
import os
import sys
from pathlib import Path

import httpx
from dotenv import load_dotenv
from openai import OpenAI

from muestras import RAIZ, asegurar

BASE_URL = "https://openrouter.ai/api/v1"
# Se cambia con OPENROUTER_MODEL o --modelo; --listar-modelos muestra las opciones.
MODELO = "nvidia/nemotron-3.5-super-vl:free"
PROMPT = "Analiza esta imagen para un robot móvil."


def obtener_clave() -> str:
    """Lee la clave del entorno o de .env, sin ningún valor por defecto."""
    load_dotenv(RAIZ / ".env")
    return os.environ.get("OPENROUTER_API_KEY", "").strip()


def crear_cliente(api_key: str, transport: httpx.BaseTransport | None = None) -> OpenAI:
    return OpenAI(
        base_url=BASE_URL,
        api_key=api_key,
        # Las imágenes pueden tardar, sobre todo en modelos gratuitos con cola.
        http_client=httpx.Client(timeout=120.0, transport=transport),
    )


def imagen_a_data_url(ruta: Path) -> str:
    # El PDF fija image/jpeg; aquí el tipo sale del archivo para aceptar también PNG.
    tipo = mimetypes.guess_type(ruta.name)[0] or "image/jpeg"
    return f"data:{tipo};base64,{base64.b64encode(ruta.read_bytes()).decode('utf-8')}"


def analizar(cliente: OpenAI, ruta: Path, prompt: str = PROMPT, modelo: str = MODELO) -> str:
    respuesta = cliente.chat.completions.create(
        model=modelo,
        messages=[
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": prompt},
                    {"type": "image_url", "image_url": {"url": imagen_a_data_url(ruta)}},
                ],
            }
        ],
    )
    # OpenRouter puede devolver el error del proveedor dentro de una respuesta HTTP 200.
    if not respuesta.choices:
        error = (respuesta.model_extra or {}).get("error") or {}
        raise RuntimeError(error.get("message", "El modelo no devolvió ninguna respuesta."))
    contenido = respuesta.choices[0].message.content
    if not contenido:
        raise RuntimeError("El modelo devolvió una respuesta vacía.")
    return contenido


def modelos_de_vision(cliente: OpenAI) -> list[str]:
    """Devuelve los modelos que aceptan imágenes y responden con texto."""
    ids = []
    for modelo in cliente.models.list():
        arquitectura = (modelo.model_extra or {}).get("architecture") or {}
        if "image" in arquitectura.get("input_modalities", []) and "text" in arquitectura.get("output_modalities", []):
            ids.append(modelo.id)
    return sorted(ids)


def main() -> int:
    api_key = obtener_clave()  # También carga .env, que puede definir OPENROUTER_MODEL.

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--imagen", type=Path, help="Por defecto, muestras/bike.jpg")
    parser.add_argument("--prompt", default=PROMPT)
    parser.add_argument("--modelo", default=os.environ.get("OPENROUTER_MODEL", "").strip() or MODELO)
    parser.add_argument("--listar-modelos", action="store_true", help="Lista los modelos de visión y sale")
    args = parser.parse_args()

    if not api_key:
        print("ERROR: falta OPENROUTER_API_KEY. Copia .env.example a .env y pon tu clave.", file=sys.stderr)
        return 1

    cliente = crear_cliente(api_key)
    try:
        if args.listar_modelos:
            for modelo in modelos_de_vision(cliente):
                print(modelo)
            return 0

        ruta = args.imagen or asegurar("bike.jpg")
        if not ruta.exists():
            print(f"ERROR: no existe la imagen {ruta}", file=sys.stderr)
            return 1
        print(f"Conectando con {args.modelo} en OpenRouter...")
        contenido = analizar(cliente, ruta, args.prompt, args.modelo)
    except Exception as e:
        print("\n--- ERROR DETALLADO ---", file=sys.stderr)
        print(f"Tipo de error: {type(e).__name__}", file=sys.stderr)
        print(f"Mensaje: {e}", file=sys.stderr)
        return 1

    print("\nRespuesta del Robot:")
    print(contenido)
    return 0


if __name__ == "__main__":
    sys.exit(main())
