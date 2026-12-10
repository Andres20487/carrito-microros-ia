import api from './api'

export function listarRobots() {
  return api.get('/robots').then((res) => res.data)
}

export function obtenerRobot(id) {
  return api.get(`/robots/${id}`).then((res) => res.data)
}

export function registrarRobot(robot) {
  return api.post('/robots', robot).then((res) => res.data)
}

export function actualizarRobot(id, robot) {
  return api.put(`/robots/${id}`, robot).then((res) => res.data)
}

export function eliminarRobot(id) {
  return api.delete(`/robots/${id}`)
}

export function listarRecorridos(id) {
  return api.get(`/robots/${id}/recorridos`).then((res) => res.data)
}

// Le habla al robot; responde con la ruta (números de habitaciones) y el robot actualizado
export function navegar(id, mensaje) {
  return api.post(`/robots/${id}/navegar`, { mensaje }).then((res) => res.data)
}
