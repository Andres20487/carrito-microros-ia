// Cliente GraphQL mínimo para el servidor del carrito (esp32/graphql/07_carrito), sin librerías:
// consultas y mutaciones por POST, y suscripciones con el protocolo graphql-transport-ws.

export class ErrorGraphQL extends Error {}

export async function graphql(query, variables = {}) {
  let res
  try {
    res = await fetch('/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables })
    })
  } catch {
    throw new ErrorGraphQL('No se pudo conectar con el servidor GraphQL')
  }
  const cuerpo = await res.json().catch(() => null)
  if (!cuerpo) throw new ErrorGraphQL('El servidor GraphQL no está corriendo (npm run carrito en esp32/graphql)')
  return cuerpo // { data, errors }: se devuelve completo para mostrarlo tal cual en la página
}

// Abre una suscripción. onDato recibe cada resultado; onEstado, 'conectando' | 'conectado' | 'cerrado'.
// Devuelve una función para cerrarla. Si la conexión se corta, reintenta cada 3 s.
export function suscribir(query, onDato, onEstado = () => {}) {
  let socket
  let cerrada = false
  let reintento

  const abrir = () => {
    onEstado('conectando')
    const protocolo = location.protocol === 'https:' ? 'wss:' : 'ws:'
    socket = new WebSocket(`${protocolo}//${location.host}/graphql`, 'graphql-transport-ws')
    socket.onopen = () => socket.send(JSON.stringify({ type: 'connection_init' }))
    socket.onmessage = (evento) => {
      const mensaje = JSON.parse(evento.data)
      if (mensaje.type === 'connection_ack') {
        onEstado('conectado')
        socket.send(JSON.stringify({ id: '1', type: 'subscribe', payload: { query } }))
      } else if (mensaje.type === 'next') {
        onDato(mensaje.payload)
      } else if (mensaje.type === 'ping') {
        socket.send(JSON.stringify({ type: 'pong' }))
      }
    }
    socket.onclose = () => {
      onEstado('cerrado')
      if (!cerrada) reintento = setTimeout(abrir, 3000)
    }
  }

  abrir()
  return () => {
    cerrada = true
    clearTimeout(reintento)
    socket?.close()
  }
}
