// Cliente de la API REST del proyecto. Convierte sus errores ({ error }) en errores de GraphQL.
const { GraphQLError } = require('graphql')

const BACKEND_URL = () => process.env.BACKEND_URL || 'http://127.0.0.1:3000/api'

async function api(ruta, { method = 'GET', body } = {}) {
  let res
  try {
    res = await fetch(BACKEND_URL() + ruta, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      // Las órdenes del carrito esperan a que termine de moverse
      signal: AbortSignal.timeout(120000)
    })
  } catch {
    throw new GraphQLError(`El backend REST no responde en ${BACKEND_URL()}. Ábrelo con: npm run dev (en 01_fundamentos/backend)`, {
      extensions: { code: 'BACKEND_NO_DISPONIBLE' }
    })
  }
  if (res.status === 404) return null
  const datos = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new GraphQLError(datos.error || `El backend respondió HTTP ${res.status}`, {
      extensions: { code: res.status < 500 ? 'BAD_USER_INPUT' : 'INTERNAL_SERVER_ERROR', http: res.status }
    })
  }
  return datos
}

module.exports = { api, BACKEND_URL }
