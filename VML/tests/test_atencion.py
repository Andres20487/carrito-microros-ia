import numpy as np
import torch

from atencion import atencion, softmax


def test_softmax_suma_uno_y_no_desborda():
    resultado = softmax(np.array([[1.0, 2.0, 3.0], [1000.0, 1000.0, 1000.0]]))
    np.testing.assert_allclose(resultado.sum(axis=-1), [1.0, 1.0])
    np.testing.assert_allclose(resultado[1], [1 / 3, 1 / 3, 1 / 3])


def test_coincide_con_la_implementacion_de_pytorch():
    rng = np.random.default_rng(0)
    q, k, v = (rng.normal(size=(7, 16)) for _ in range(3))
    z, a = atencion(q, k, v)
    esperado = torch.nn.functional.scaled_dot_product_attention(
        torch.from_numpy(q), torch.from_numpy(k), torch.from_numpy(v)
    )
    np.testing.assert_allclose(z, esperado.numpy())
    np.testing.assert_allclose(a.sum(axis=-1), np.ones(7))
