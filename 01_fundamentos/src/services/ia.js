import api from './api'

// La API key de OpenRouter solo vive en el backend; aquí solo se consulta si está configurada
export function estadoIA() {
  return api.get('/ia/estado').then((res) => res.data)
}
