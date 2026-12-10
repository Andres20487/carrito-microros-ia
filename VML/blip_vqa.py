"""Preguntas sobre imágenes con BLIP, en PyTorch u OpenVINO (diapositivas 16 a 18).

El PDF afirma que transformers usa OpenVINO "si está configurado", pero ese código
corre solo en PyTorch. Aquí el backend OpenVINO convierte de verdad el modelo a IR.
"""
import argparse
import os
import sys
import time
from pathlib import Path

from muestras import RAIZ, asegurar

# La descarga pesa cerca de 1 GB: se guarda en el proyecto y no en la caché de C:.
os.environ.setdefault("HF_HOME", str(RAIZ / "modelos" / "huggingface"))
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

import numpy as np  # noqa: E402
import openvino as ov  # noqa: E402
import torch  # noqa: E402
from PIL import Image  # noqa: E402
from transformers import BlipForQuestionAnswering, BlipProcessor  # noqa: E402

MODEL_ID = "Salesforce/blip-vqa-base"
CARPETA_IR = RAIZ / "modelos" / "blip_openvino"
MAX_TOKENS = 20


class _Vision(torch.nn.Module):
    def __init__(self, modelo):
        super().__init__()
        self.modelo = modelo

    def forward(self, pixel_values):
        return self.modelo(pixel_values=pixel_values, return_dict=False)[0]


class _CodificadorPregunta(torch.nn.Module):
    def __init__(self, modelo):
        super().__init__()
        self.modelo = modelo

    def forward(self, input_ids, attention_mask, image_embeds):
        return self.modelo(
            input_ids=input_ids,
            attention_mask=attention_mask,
            encoder_hidden_states=image_embeds,
            encoder_attention_mask=torch.ones(image_embeds.shape[:-1], dtype=torch.long),
            return_dict=False,
        )[0]


class _Decodificador(torch.nn.Module):
    def __init__(self, modelo):
        super().__init__()
        self.modelo = modelo

    def forward(self, input_ids, question_embeds):
        return self.modelo(
            input_ids=input_ids,
            attention_mask=torch.ones_like(input_ids),
            encoder_hidden_states=question_embeds,
            encoder_attention_mask=torch.ones(question_embeds.shape[:-1], dtype=torch.long),
            use_cache=False,
            return_dict=True,
        ).logits


def cargar_pytorch():
    processor = BlipProcessor.from_pretrained(MODEL_ID)
    model = BlipForQuestionAnswering.from_pretrained(MODEL_ID).eval()
    return processor, model


def preparar(processor, ruta: Path, pregunta: str):
    imagen = Image.open(ruta).convert("RGB")
    return processor(imagen, pregunta, return_tensors="pt")


def responder_pytorch(processor, model, ruta: Path, pregunta: str) -> str:
    inputs = preparar(processor, ruta, pregunta)
    with torch.no_grad():
        salida = model.generate(**inputs, max_length=MAX_TOKENS)
    # El PDF hace processor.decode(out): falla porque generate devuelve un lote.
    return processor.decode(salida[0], skip_special_tokens=True)


def convertir_a_openvino(model, processor) -> None:
    """Exporta visión, codificador y decodificador como tres modelos IR."""
    CARPETA_IR.mkdir(parents=True, exist_ok=True)
    ejemplo = processor(Image.new("RGB", (384, 384)), "What is in the image?", return_tensors="pt")
    with torch.no_grad():
        embeds_imagen = model.vision_model(ejemplo["pixel_values"], return_dict=False)[0]
        embeds_pregunta = model.text_encoder(
            input_ids=ejemplo["input_ids"],
            attention_mask=ejemplo["attention_mask"],
            encoder_hidden_states=embeds_imagen,
            encoder_attention_mask=torch.ones(embeds_imagen.shape[:-1], dtype=torch.long),
            return_dict=False,
        )[0]

        partes = {
            "vision": (_Vision(model.vision_model), {"pixel_values": ejemplo["pixel_values"]}),
            "codificador": (
                _CodificadorPregunta(model.text_encoder),
                {
                    "input_ids": ejemplo["input_ids"],
                    "attention_mask": ejemplo["attention_mask"],
                    "image_embeds": embeds_imagen,
                },
            ),
            "decodificador": (
                _Decodificador(model.text_decoder),
                {
                    "input_ids": torch.tensor([[model.decoder_start_token_id, 100, 101]]),
                    "question_embeds": embeds_pregunta,
                },
            ),
        }
        for nombre, (modulo, entrada) in partes.items():
            print(f"Convirtiendo {nombre} a OpenVINO...")
            ov.save_model(ov.convert_model(modulo, example_input=entrada), CARPETA_IR / f"{nombre}.xml")


class BlipOpenVINO:
    """Inferencia sin PyTorch en el bucle de generación, con compile_model de OpenVINO."""

    def __init__(self, processor, model, dispositivo: str = "CPU"):
        if not all((CARPETA_IR / f"{n}.xml").exists() for n in ("vision", "codificador", "decodificador")):
            convertir_a_openvino(model, processor)
        core = ov.Core()
        self.processor = processor
        self.vision = core.compile_model(CARPETA_IR / "vision.xml", dispositivo)
        self.codificador = core.compile_model(CARPETA_IR / "codificador.xml", dispositivo)
        self.decodificador = core.compile_model(CARPETA_IR / "decodificador.xml", dispositivo)
        self.inicio = model.decoder_start_token_id
        self.fin = model.config.text_config.sep_token_id

    def responder(self, ruta: Path, pregunta: str) -> str:
        inputs = preparar(self.processor, ruta, pregunta)
        embeds_imagen = self.vision({"pixel_values": inputs["pixel_values"].numpy()})[0]
        embeds_pregunta = self.codificador(
            {
                "input_ids": inputs["input_ids"].numpy(),
                "attention_mask": inputs["attention_mask"].numpy(),
                "image_embeds": embeds_imagen,
            }
        )[0]

        # Búsqueda voraz, igual que generate() con su configuración por defecto.
        ids = np.array([[self.inicio]], dtype=np.int64)
        while ids.shape[1] < MAX_TOKENS:
            logits = self.decodificador({"input_ids": ids, "question_embeds": embeds_pregunta})[0]
            siguiente = int(logits[0, -1].argmax())
            ids = np.concatenate([ids, [[siguiente]]], axis=1)
            if siguiente == self.fin:
                break
        return self.processor.decode(ids[0], skip_special_tokens=True)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--imagen", type=Path, help="Por defecto, muestras/cat.jpg")
    parser.add_argument("--pregunta", default="What is in the image?", help="BLIP solo entiende inglés")
    parser.add_argument("--backend", choices=["pytorch", "openvino", "ambos"], default="ambos")
    parser.add_argument("--dispositivo", default="CPU", help="Dispositivo de OpenVINO: CPU, GPU o NPU")
    args = parser.parse_args()

    ruta = args.imagen or asegurar("cat.jpg")
    if not ruta.exists():
        print(f"ERROR: no existe la imagen {ruta}", file=sys.stderr)
        return 1

    print(f"Cargando {MODEL_ID} (la primera vez descarga cerca de 1 GB)...")
    processor, model = cargar_pytorch()
    print(f"\nImagen: {ruta}\nPregunta: {args.pregunta}")

    if args.backend in ("pytorch", "ambos"):
        inicio = time.perf_counter()
        respuesta = responder_pytorch(processor, model, ruta, args.pregunta)
        print(f"[PyTorch]  {respuesta}  ({time.perf_counter() - inicio:.2f} s)")

    if args.backend in ("openvino", "ambos"):
        blip = BlipOpenVINO(processor, model, args.dispositivo)
        inicio = time.perf_counter()
        respuesta = blip.responder(ruta, args.pregunta)
        print(f"[OpenVINO] {respuesta}  ({time.perf_counter() - inicio:.2f} s)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
