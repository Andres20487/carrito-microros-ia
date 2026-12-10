import api from './api'

// Carrito (ESP32 + L298N): órdenes en lenguaje natural o botones manuales
export function estadoCarrito() {
  return api.get('/carrito/estado').then((res) => res.data)
}

export function ordenarCarrito(mensaje) {
  return api.post('/carrito/ordenar', { mensaje }).then((res) => res.data)
}

export function moverCarrito(accion) {
  return api.post('/carrito/mover', { accion }).then((res) => res.data)
}

// Foto de la cámara del carrito (kit ESP32-CAM) como data URL
export function fotoDelCarrito() {
  return api.get('/carrito/camara/foto', { timeout: 15000 }).then((res) => res.data.imagen)
}

// Visión (servicio VML): describe la foto y decide el siguiente movimiento
export function estadoVision() {
  return api.get('/carrito/vision/estado').then((res) => res.data)
}

export function verConCarrito({ imagen, objetivo, mover }) {
  // El modelo de visión puede tardar más que el timeout por defecto de la API
  return api.post('/carrito/ver', { imagen, objetivo, mover }, { timeout: 180000 }).then((res) => res.data)
}
