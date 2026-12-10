// Cliente mínimo para la API de OpenRouter (compatible con el formato de OpenAI)
// Docs: https://openrouter.ai/docs

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions'

function modelo() {
  return process.env.OPENROUTER_MODEL || 'openrouter/auto'
}

function estaConfigurado() {
  return Boolean(process.env.OPENROUTER_API_KEY)
}

class OpenRouterError extends Error {
  constructor(mensaje, status = 502) {
    super(mensaje)
    this.status = status
  }
}

async function completar(mensajes, { maxTokens = 2000, temperatura = 0.4 } = {}) {
  if (!estaConfigurado()) {
    throw new OpenRouterError('Falta OPENROUTER_API_KEY en backend/.env', 503)
  }

  let respuesta
  try {
    respuesta = await fetch(OPENROUTER_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
        'Content-Type': 'application/json',
        // Opcionales: identifican la app en el panel de OpenRouter
        'HTTP-Referer': process.env.OPENROUTER_SITE_URL || 'http://localhost:8080',
        'X-Title': 'Registro de Estudiantes'
      },
      body: JSON.stringify({
        model: modelo(),
        messages: mensajes,
        max_tokens: maxTokens,
        temperature: temperatura
      }),
      signal: AbortSignal.timeout(60000)
    })
  } catch (err) {
    throw new OpenRouterError(
      err.name === 'TimeoutError' ? 'OpenRouter tardó demasiado en responder' : 'No se pudo contactar a OpenRouter'
    )
  }

  const datos = await respuesta.json().catch(() => ({}))
  if (!respuesta.ok) {
    const detalle = datos.error?.message || `HTTP ${respuesta.status}`
    const status = respuesta.status === 401 ? 503 : 502
    throw new OpenRouterError(`OpenRouter: ${detalle}`, status)
  }

  const opcion = datos.choices?.[0]
  const contenido = opcion?.message?.content
  if (!contenido) {
    // Los modelos de razonamiento pueden agotar los tokens antes de escribir la respuesta
    const motivo = opcion?.finish_reason === 'length' ? ' (se agotaron los tokens; prueba otro modelo)' : ''
    throw new OpenRouterError(`El modelo ${datos.model || modelo()} devolvió una respuesta vacía${motivo}`)
  }
  return { contenido, modelo: datos.model || modelo() }
}

module.exports = { completar, estaConfigurado, modelo, OpenRouterError }
