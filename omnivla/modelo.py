"""Carga OmniVLA-edge y genera la trayectoria del carrito a partir de una foto.

Usa el código oficial (carpeta upstream/, https://github.com/NHirose/OmniVLA) sin modificarlo.
"""
import math
import sys
import threading
import time
from collections import deque
from contextlib import contextmanager
from pathlib import Path

import clip
import numpy as np
import torch
from PIL import Image

RAIZ = Path(__file__).resolve().parent
sys.path.insert(0, str(RAIZ / "upstream" / "inference"))
from model_omnivla_edge import OmniVLA_edge  # noqa: E402
from utils_policy import transform_images_map, transform_images_PIL_mask  # noqa: E402

PESOS = RAIZ / "modelos" / "omnivla-edge" / "omnivla-edge.pth"
CARPETA_CLIP = RAIZ / "modelos" / "clip"

# Mismos parámetros que run_omnivla_edge.py: deben coincidir con el checkpoint
PARAMETROS = dict(
    context_size=5,
    len_traj_pred=8,
    learn_angle=True,
    obs_encoder="efficientnet-b0",
    obs_encoding_size=1024,
    late_fusion=False,
    mha_num_attention_heads=4,
    mha_num_attention_layers=4,
    mha_ff_dim_factor=4,
)
TAM_OBS = (96, 96)
TAM_CLIP = (224, 224)
# metric_waypoint_spacing del código oficial: las posiciones salen en unidades de 10 cm
ESPACIADO_M = 0.1
# El código oficial recorta las metas lejanas a 30 m
DISTANCIA_MAXIMA_M = 30.0

# Fila de all_masks en model_omnivla_edge.py. La combinación imagen + texto (9) no existe en edge.
MODALIDADES = {"posicion": 4, "imagen": 6, "lenguaje": 7, "lenguaje_posicion": 8}
USAN_TEXTO = {"lenguaje", "lenguaje_posicion"}
USAN_POSICION = {"posicion", "lenguaje_posicion"}

# Si pasa más de este tiempo entre fotos, el historial ya no describe el recorrido actual
HISTORIAL_MAXIMO_S = 60

# Sin máscara (cámara normal, no ojo de pez), como en el ejemplo oficial
MASCARA_96 = np.ones((*TAM_OBS, 3), dtype=np.float32)
MASCARA_224 = np.ones((*TAM_CLIP, 3), dtype=np.float32)


@contextmanager
def _compatible_con_cpu():
    """El código oficial usa tensor.get_device() como dispositivo. En CPU devuelve -1 y .to(-1) falla,
    así que mientras corre el modelo get_device devuelve el dispositivo real del tensor."""
    original = torch.Tensor.get_device
    torch.Tensor.get_device = lambda tensor: tensor.device
    try:
        yield
    finally:
        torch.Tensor.get_device = original


class OmniVLA:
    def __init__(self, dispositivo: str | None = None):
        self.dispositivo = torch.device(dispositivo or ("cuda" if torch.cuda.is_available() else "cpu"))
        if not PESOS.exists():
            raise FileNotFoundError(f"Faltan los pesos en {PESOS}. Revisa la instalación en README.md.")
        self.modelo = OmniVLA_edge(**PARAMETROS)
        self.modelo.load_state_dict(torch.load(PESOS, map_location=self.dispositivo), strict=True)
        self.modelo.to(self.dispositivo).eval()
        self.clip, _ = clip.load("ViT-B/32", device=self.dispositivo, download_root=str(CARPETA_CLIP))
        self.clip = self.clip.float().eval()

        self._historial: deque[Image.Image] = deque(maxlen=PARAMETROS["context_size"])
        self._ultima_foto = 0.0
        self._lock = threading.Lock()

    @property
    def fotos_en_historial(self) -> int:
        return len(self._historial)

    def reiniciar(self) -> None:
        with self._lock:
            self._historial.clear()

    def trayectoria(
        self,
        imagen: Image.Image,
        modo: str,
        instruccion: str = "",
        imagen_objetivo: Image.Image | None = None,
        adelante_m: float = 0.0,
        izquierda_m: float = 0.0,
    ) -> list[dict]:
        """Devuelve 8 puntos {adelante, izquierda, giro} en metros y grados, relativos al carrito
        (adelante = hacia donde mira la cámara, izquierda positiva)."""
        if modo not in MODALIDADES:
            raise ValueError(f"Modo no válido. Usa: {', '.join(MODALIDADES)}")
        if modo in USAN_TEXTO and not instruccion.strip():
            raise ValueError("Este modo necesita una instrucción.")
        if modo == "imagen" and imagen_objetivo is None:
            raise ValueError("Este modo necesita una foto del destino.")

        with self._lock, torch.no_grad(), _compatible_con_cpu():
            if time.time() - self._ultima_foto > HISTORIAL_MAXIMO_S:
                self._historial.clear()
            actual = imagen.convert("RGB").resize(TAM_OBS)
            entradas = self._entradas(imagen, actual, modo, instruccion, imagen_objetivo, adelante_m, izquierda_m)
            acciones, _, _ = self.modelo(*entradas)
            self._historial.append(actual)
            self._ultima_foto = time.time()

        puntos = acciones[0].float().cpu().numpy()
        return [
            {
                "adelante": round(float(x) * ESPACIADO_M, 3),
                "izquierda": round(float(y) * ESPACIADO_M, 3),
                "giro": round(math.degrees(math.atan2(float(s), float(c))), 1),
            }
            for x, y, c, s in puntos
        ]

    def _entradas(self, imagen, actual, modo, instruccion, imagen_objetivo, adelante_m, izquierda_m):
        d = self.dispositivo
        # 5 observaciones anteriores + la actual. Si aún no hay historial, se repite la más antigua
        # (el ejemplo oficial repite la actual, como si el robot estuviera detenido).
        anteriores = list(self._historial)
        relleno = [anteriores[0] if anteriores else actual] * (PARAMETROS["context_size"] - len(anteriores))
        observaciones = transform_images_PIL_mask(relleno + anteriores + [actual], MASCARA_96).to(d)
        observacion_actual = observaciones[:, -3:]

        grande = transform_images_PIL_mask(imagen.convert("RGB").resize(TAM_CLIP), MASCARA_224).to(d)

        # Sin imágenes satelitales: el ejemplo oficial usa imágenes negras
        satelite = transform_images_map(Image.new("RGB", (352, 352))).to(d)
        mapas = torch.cat((satelite, satelite, observacion_actual), dim=1)

        objetivo = (imagen_objetivo or imagen).convert("RGB").resize(TAM_OBS)
        imagen_meta = transform_images_PIL_mask(objetivo, MASCARA_96).to(d)

        if modo in USAN_POSICION:
            distancia = math.hypot(adelante_m, izquierda_m)
            if distancia > DISTANCIA_MAXIMA_M:
                adelante_m *= DISTANCIA_MAXIMA_M / distancia
                izquierda_m *= DISTANCIA_MAXIMA_M / distancia
            orientacion = math.atan2(izquierda_m, adelante_m) if distancia else 0.0
        else:
            orientacion = 0.0
        pose = torch.tensor(
            [[adelante_m / ESPACIADO_M, izquierda_m / ESPACIADO_M, math.cos(orientacion), math.sin(orientacion)]],
            dtype=torch.float32,
            device=d,
        )

        # CLIP se entrenó en inglés; "xxxx" es el texto vacío que usa el código oficial
        texto = instruccion if modo in USAN_TEXTO else "xxxx"
        rasgos_texto = self.clip.encode_text(clip.tokenize(texto, truncate=True).to(d)).float()

        modalidad = torch.tensor([MODALIDADES[modo]], device=d)
        return observaciones, pose, mapas, imagen_meta, modalidad, rasgos_texto, grande
