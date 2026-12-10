"""Compara ambos backends con el modelo real. La primera vez descarga cerca de 1 GB."""
import numpy as np
import pytest
import torch

from blip_vqa import BlipOpenVINO, cargar_pytorch, responder_pytorch
from muestras import asegurar

PREGUNTAS = [
    "What is in the image?",
    "How many cats are there?",
    "What color is the blanket that the animals are lying on?",
]


@pytest.fixture(scope="module")
def modelos():
    processor, model = cargar_pytorch()
    return processor, model, BlipOpenVINO(processor, model)


@pytest.mark.parametrize("pregunta", PREGUNTAS)
def test_openvino_responde_igual_que_pytorch(modelos, pregunta):
    processor, model, blip = modelos
    ruta = asegurar("cat.jpg")
    assert blip.responder(ruta, pregunta) == responder_pytorch(processor, model, ruta, pregunta)


@pytest.mark.parametrize("longitud", [1, 2, 5, 15])
def test_decodificador_no_quedo_fijo_a_la_longitud_de_conversion(modelos, longitud):
    # Las respuestas de BLIP suelen ser cortas: sin esto, un trace que fijara el
    # tamaño de la secuencia pasaría inadvertido en las pruebas de arriba.
    _, model, blip = modelos
    torch.manual_seed(longitud)
    ids = torch.randint(0, model.config.text_config.vocab_size, (1, longitud))
    question_embeds = torch.randn(1, 8, model.config.text_config.encoder_hidden_size)
    with torch.no_grad():
        esperado = model.text_decoder(
            input_ids=ids,
            attention_mask=torch.ones_like(ids),
            encoder_hidden_states=question_embeds,
            encoder_attention_mask=torch.ones((1, 8), dtype=torch.long),
            use_cache=False,
        ).logits.numpy()
    obtenido = blip.decodificador({"input_ids": ids.numpy(), "question_embeds": question_embeds.numpy()})[0]
    assert obtenido.shape == esperado.shape
    np.testing.assert_allclose(obtenido, esperado, atol=5e-2)
    assert (obtenido.argmax(-1) == esperado.argmax(-1)).all()


def test_responde_lo_que_hay_en_la_imagen(modelos):
    _, _, blip = modelos
    ruta = asegurar("cat.jpg")
    assert blip.responder(ruta, "What animal is this?") == "cat"
    assert blip.responder(ruta, "How many cats are there?") == "2"
