import { reactive } from 'vue'
import { mensajeDeError } from './services/api'
import { listarRobots } from './services/robots'
import { listarHabitaciones } from './services/habitaciones'

// Estado compartido entre vistas: robots, plano de la casa y notificaciones
export const store = reactive({
  robots: [],
  cargando: false,
  cargado: false,
  error: '',
  habitaciones: [],
  toasts: []
})

export async function cargarRobots({ forzar = false } = {}) {
  if (store.cargando || (store.cargado && !forzar)) return
  store.cargando = true
  store.error = ''
  try {
    store.robots = await listarRobots()
    store.cargado = true
  } catch (err) {
    store.error = mensajeDeError(err)
  } finally {
    store.cargando = false
  }
}

export async function cargarHabitaciones({ forzar = false } = {}) {
  if (store.habitaciones.length && !forzar) return
  try {
    store.habitaciones = await listarHabitaciones()
  } catch (err) {
    notificar(mensajeDeError(err), 'error')
  }
}

export function reemplazarRobot(robot) {
  store.robots = store.robots.map((r) => (r._id === robot._id ? robot : r))
}

export function nombreHabitacion(numero) {
  return store.habitaciones.find((h) => h.numero === numero)?.nombre || `Habitación ${numero}`
}

let toastId = 0

export function notificar(mensaje, tipo = 'ok') {
  const id = ++toastId
  store.toasts.push({ id, mensaje, tipo })
  setTimeout(() => {
    store.toasts = store.toasts.filter((t) => t.id !== id)
  }, 3500)
}
