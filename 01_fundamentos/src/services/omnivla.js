import api from './api'

// OmniVLA: navegación del carrito con un modelo visión-lenguaje-acción (servicio esp32/omnivla)
export function estadoOmniVla() {
  return api.get('/omnivla/estado').then((res) => res.data)
}

export function navegarOmniVla(datos) {
  // En CPU la primera inferencia puede tardar más que el timeout por defecto
  return api.post('/omnivla/navegar', datos, { timeout: 180000 }).then((res) => res.data)
}

export function reiniciarOmniVla() {
  return api.post('/omnivla/reiniciar').then((res) => res.data)
}
