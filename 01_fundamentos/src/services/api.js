import axios from 'axios'

const api = axios.create({ baseURL: '/api' })

export function mensajeDeError(err) {
  return err.response?.data?.error || 'No se pudo conectar con el servidor'
}

export default api
