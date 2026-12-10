import api from './api'

// Carrito simulado en la casa virtual (esp32/ros2/carrito_simulado.py), a través del backend
export function mundoSimulado() {
  return api.get('/simulador/mundo').then((res) => res.data)
}

export function estadoSimulado() {
  return api.get('/simulador/estado').then((res) => res.data)
}

// Va manejando a una habitación por el plano (puede tardar ~20 s): { rutaNombres, llego, habitacion, pasos }
export function irAHabitacion(habitacion) {
  return api.post('/simulador/ir', { habitacion }, { timeout: 180000 }).then((res) => res.data)
}

// habitacion: número de la habitación (1 a 5) o null para volver al punto de partida
export function reiniciarSimulado(habitacion = null) {
  return api.post('/simulador/reiniciar', { habitacion }).then((res) => res.data)
}
