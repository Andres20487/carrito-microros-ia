import api from './api'

export function listarHabitaciones() {
  return api.get('/habitaciones').then((res) => res.data)
}

// conexiones: [[1, 4], [4, 5], ...]
export function guardarConexiones(conexiones) {
  return api.put('/habitaciones', { conexiones }).then((res) => res.data)
}

export function restablecerPlano() {
  return api.post('/habitaciones/restablecer').then((res) => res.data)
}
