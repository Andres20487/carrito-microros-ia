import api from './api'

// Asistente de la casa: el ESP32 enciende el LED de la habitación según lo que el usuario va a hacer
export function indicarEnCasa(mensaje) {
  return api.post('/casa/indicar', { mensaje }).then((res) => res.data)
}
