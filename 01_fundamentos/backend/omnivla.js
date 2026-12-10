// Navegación con OmniVLA-edge (servicio esp32/omnivla/servicio.py, puerto 7870).
// El modelo devuelve 8 puntos de trayectoria en metros relativos al carrito; aquí se eligen uno
// y se convierte en pasos del carrito (girar hacia él y avanzar), que ejecuta carrito.js.
// Es independiente de la visión con VML (vision.js): no la reemplaza.
const openrouter = require('./openrouter')
const { normalizarPaso } = require('./carrito')

const OMNIVLA_URL = () => process.env.OMNIVLA_URL || 'http://127.0.0.1:7870'
// Cuánto tarda el carrito en avanzar 1 m. Se calibra midiendo cuánto avanza en 1 s.
const MS_POR_METRO = () => Number(process.env.OMNIVLA_MS_POR_METRO) || 2000
// Punto de la trayectoria al que se apunta (0 a 7). El código oficial usa el 4.
const PUNTO_OBJETIVO = 4
// Giros menores se ignoran: el carrito no puede girar tan poco con pasos de tiempo fijo
const GIRO_MINIMO = 10
const DISTANCIA_MINIMA_M = 0.05
const SEGUNDOS_MAXIMOS = 2

const MODOS = ['lenguaje', 'imagen', 'posicion', 'lenguaje_posicion']

class OmniVlaError extends Error {
  constructor(mensaje, status = 502) {
    super(mensaje)
    this.status = status
  }
}

// CLIP (el codificador de texto de OmniVLA) solo entiende inglés
const traducciones = new Map()
async function traducir(instruccion) {
  if (!instruccion || !openrouter.estaConfigurado()) return instruccion
  if (traducciones.has(instruccion)) return traducciones.get(instruccion)
  try {
    const { contenido } = await openrouter.completar(
      [
        {
          role: 'system',
          content:
            'Convierte la instrucción en una frase corta en inglés que nombre el objeto o lugar al que debe ir ' +
            'un robot, por ejemplo "blue trash bin" o "the door". Responde solo con la frase, sin comillas.'
        },
        { role: 'user', content: instruccion }
      ],
      { temperatura: 0, maxTokens: 30 }
    )
    const ingles = contenido.trim().replace(/^["']|["']$/g, '').slice(0, 200)
    traducciones.set(instruccion, ingles)
    return ingles
  } catch (err) {
    console.warn('No se pudo traducir la instrucción para OmniVLA, se usa tal cual:', err.message)
    return instruccion
  }
}

// Convierte el punto elegido en pasos: girar hacia él y luego avanzar la distancia
function pasosHacia(punto) {
  const angulo = (Math.atan2(punto.izquierda, punto.adelante) * 180) / Math.PI
  const distancia = Math.hypot(punto.adelante, punto.izquierda)
  const pasos = []
  if (Math.abs(angulo) >= GIRO_MINIMO) {
    pasos.push({ accion: angulo > 0 ? 'izquierda' : 'derecha', grados: Math.round(Math.abs(angulo)) })
  }
  // El modelo no retrocede: si el punto queda detrás, solo gira hacia él
  if (distancia >= DISTANCIA_MINIMA_M && punto.adelante > 0) {
    pasos.push({ accion: 'adelante', segundos: Math.min((distancia * MS_POR_METRO()) / 1000, SEGUNDOS_MAXIMOS) })
  }
  return pasos.map(normalizarPaso).filter(Boolean)
}

function aBlob(dataUrl, nombre) {
  const partes = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(dataUrl || '')
  if (!partes) throw new OmniVlaError(`La ${nombre} no es válida. Tómala de nuevo.`, 400)
  return new Blob([Buffer.from(partes[2], 'base64')], { type: `image/${partes[1]}` })
}

// { imagen, modo, instruccion?, imagenObjetivo?, adelante?, izquierda?, reiniciar? } → trayectoria y pasos
async function navegar({ imagen, modo, instruccion = '', imagenObjetivo, adelante = 0, izquierda = 0, reiniciar = false }) {
  if (!MODOS.includes(modo)) throw new OmniVlaError(`Modo no válido. Usa: ${MODOS.join(', ')}`, 400)
  const usaTexto = modo === 'lenguaje' || modo === 'lenguaje_posicion'
  if (usaTexto && !instruccion.trim()) throw new OmniVlaError('Escribe a dónde debe ir el carrito.', 400)
  if (modo === 'imagen' && !imagenObjetivo) throw new OmniVlaError('Toma una foto del destino.', 400)

  const formulario = new FormData()
  formulario.append('imagen', aBlob(imagen, 'foto'), 'actual.jpg')
  if (modo === 'imagen') formulario.append('imagen_objetivo', aBlob(imagenObjetivo, 'foto del destino'), 'destino.jpg')
  const instruccionIngles = usaTexto ? await traducir(instruccion.trim()) : ''
  formulario.append('modo', modo)
  formulario.append('instruccion', instruccionIngles)
  formulario.append('adelante', String(Number(adelante) || 0))
  formulario.append('izquierda', String(Number(izquierda) || 0))
  if (reiniciar) formulario.append('reiniciar', '1')

  let respuesta
  try {
    respuesta = await fetch(`${OMNIVLA_URL()}/api/navegar`, {
      method: 'POST',
      // El servicio solo acepta peticiones POST que traigan esta cabecera (ver _solo_uso_local)
      headers: { 'X-OmniVLA': '1' },
      body: formulario,
      // En CPU la primera inferencia es la más lenta
      signal: AbortSignal.timeout(120000)
    })
  } catch (err) {
    throw new OmniVlaError(
      err.name === 'TimeoutError'
        ? 'OmniVLA tardó demasiado en responder.'
        : 'El servicio OmniVLA no está corriendo. Ábrelo en esp32/omnivla con: .venv\\Scripts\\python servicio.py',
      503
    )
  }
  const datos = await respuesta.json().catch(() => ({}))
  if (!respuesta.ok) throw new OmniVlaError(`OmniVLA: ${datos.error || `HTTP ${respuesta.status}`}`, respuesta.status === 400 ? 400 : 502)

  const objetivo = datos.puntos[PUNTO_OBJETIVO]
  return {
    puntos: datos.puntos,
    objetivo: PUNTO_OBJETIVO,
    pasos: pasosHacia(objetivo),
    instruccionIngles,
    segundos: datos.segundos,
    historial: datos.historial
  }
}

async function estado() {
  try {
    const res = await fetch(`${OMNIVLA_URL()}/api/estado`, { signal: AbortSignal.timeout(3000) })
    return { disponible: true, ...(await res.json()) }
  } catch {
    return { disponible: false, listo: false }
  }
}

async function reiniciar() {
  try {
    await fetch(`${OMNIVLA_URL()}/api/reiniciar`, { method: 'POST', headers: { 'X-OmniVLA': '1' }, signal: AbortSignal.timeout(3000) })
  } catch {
    // Si el servicio está apagado no hay historial que borrar
  }
}

module.exports = { navegar, estado, reiniciar, pasosHacia, MODOS, OmniVlaError }
