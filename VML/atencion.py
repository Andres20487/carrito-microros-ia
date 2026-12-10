"""Atención escalada por producto punto (diapositivas 1 a 5).

    Attention(Q, K, V) = softmax(Q·Kᵀ / √d_k) · V

Las capas Q, K y V usan pesos aleatorios sin entrenar: la demo muestra la
mecánica del cálculo, no atención con significado real.
"""
import argparse

import numpy as np


def softmax(x: np.ndarray) -> np.ndarray:
    """Convierte puntajes en probabilidades que suman 1 en cada fila."""
    # Restar el máximo evita desbordes numéricos sin cambiar el resultado.
    x = x - x.max(axis=-1, keepdims=True)
    exp = np.exp(x)
    return exp / exp.sum(axis=-1, keepdims=True)


def atencion(q: np.ndarray, k: np.ndarray, v: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Devuelve la representación enriquecida Z y la matriz de pesos A."""
    d_k = k.shape[-1]
    puntajes = q @ k.T  # Producto escalar: similitud entre cada Query y cada Key.
    puntajes = puntajes / np.sqrt(d_k)  # Escalamiento: mantiene estables los valores.
    a = softmax(puntajes)  # Softmax: cuánta atención poner en cada palabra.
    z = a @ v  # Multiplicación por Value: combina los valores según los pesos.
    return z, a


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--frase", default="He booked a room at a hotel")
    parser.add_argument("--objetivo", default="booked", help="Palabra cuya atención se muestra")
    parser.add_argument("--dim", type=int, default=16, help="Dimensión de los embeddings")
    parser.add_argument("--semilla", type=int, default=7)
    args = parser.parse_args()

    tokens = args.frase.split()
    if args.objetivo not in tokens:
        parser.error(f"'{args.objetivo}' no está en la frase: {tokens}")

    rng = np.random.default_rng(args.semilla)
    # Un embedding por palabra distinta: las dos "a" de la frase comparten vector.
    vocabulario = {palabra: rng.normal(size=args.dim) for palabra in sorted(set(tokens))}
    x = np.stack([vocabulario[t] for t in tokens])

    # Transformaciones lineales que producen Query, Key y Value (diapositiva 2).
    w_q, w_k, w_v = (rng.normal(size=(args.dim, args.dim)) / np.sqrt(args.dim) for _ in range(3))
    z, a = atencion(x @ w_q, x @ w_k, x @ w_v)

    print(f"Tokens: {tokens}")
    print(f"Formas: X={x.shape}  A={a.shape}  Z={z.shape}\n")
    print(f"Atención de '{args.objetivo}' sobre cada palabra (pesos sin entrenar):")
    fila = a[tokens.index(args.objetivo)]
    for token, peso in zip(tokens, fila):
        print(f"  {token:<10} {peso:6.3f}  {'#' * round(peso * 40)}")
    print(f"  {'suma':<10} {fila.sum():6.3f}")


if __name__ == "__main__":
    main()
