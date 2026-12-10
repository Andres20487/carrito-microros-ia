import axios from 'axios'
import api from './api'

// El servidor de desarrollo redirige /flask/* al servicio Python (ver vue.config.js)
const flaskApi = axios.create({ baseURL: '/flask/api' })

export function obtenerEstadisticas() {
  return flaskApi.get('/estadisticas').then((res) => res.data)
}

export function listarRecorridosFlask(limite = 10) {
  return flaskApi.get('/recorridos', { params: { limite } }).then((res) => res.data)
}

// Pide a Node que reenvíe a Flask los recorridos pendientes
export function sincronizarConFlask() {
  return api.post('/flask/sincronizar').then((res) => res.data)
}
