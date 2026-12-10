import api from './api'

export function enviarContacto(contacto) {
  return api.post('/contactos', contacto).then((res) => res.data)
}
