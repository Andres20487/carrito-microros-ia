// Visión del carrito: una foto de la cámara (webcam o celular) se envía al servicio VML
// (esp32/VML/app.py), que la pasa a un modelo de visión de OpenRouter. El modelo describe
// lo que hay delante y decide el siguiente movimiento seguro.
const { normalizarPaso, ACCIONES } = require('./carrito')

const VML_URL = () => process.env.VML_URL || 'http://127.0.0.1:7860'
// Modelos gratuitos que aceptan imágenes, en orden de preferencia. Los gratuitos se saturan seguido
// (error 429), así que si uno falla se prueba el siguiente. En las pruebas: gemma 4–7 s,
// dots ~30 s. VML_MODELO acepta una lista separada por comas; los modelos de pago
// necesitan saldo en la clave de VML/.env.
// La lista de modelos gratuitos cambia: dots-studio/dots-3-note-preview y particle-ai/particle-1 desaparecieron en diciembre de 2026.
// Para ver los disponibles: .venv\Scripts\python openrouter_vision.py --listar-modelos (en esp32/VML).
const MODELOS_DEFECTO = [
  'google/gemma-4-26b-a4b-it:free',
  'google/gemma-4-31b-it:free',
  // Lento (~1 min por respuesta), pero sirve de último recurso
  'nvidia/nemotron-3.5-super-vl:free'
]
function MODELOS() {
  const configurados = (process.env.VML_MODELO || '').split(',').map((m) => m.trim()).filter(Boolean)
  return configurados.length ? configurados : MODELOS_DEFECTO
}
const TIEMPO_POR_MODELO_MS = 60000

// La visión decide pasos cortos y vuelve a mirar antes de seguir avanzando.
// Con 2 s por avance el carrito 4WD pasaba de largo el objetivo: ahora 1 s y 2 pasos por decisión.
const PASOS_MAXIMOS = 2
const SEGUNDOS_MAXIMOS = 1

class VisionError extends Error {
  constructor(mensaje, status = 502) {
    super(mensaje)
    this.status = status
  }
}

// Con un objetivo, el modelo solo dice DÓNDE lo ve y el movimiento se calcula aquí con reglas fijas:
// los modelos de visión eligen mal los grados (giraban 45° con la botella casi centrada y la perdían).
const POSICIONES = ['izquierda', 'centro-izquierda', 'centro', 'centro-derecha', 'derecha']
const DISTANCIAS = ['lejos', 'media', 'cerca']
// Grados para centrar el objetivo según dónde aparece en la imagen (campo de visión de ~60°)
const GIRO_POR_POSICION = { izquierda: ['izquierda', 25], 'centro-izquierda': ['izquierda', 10], centro: null, 'centro-derecha': ['derecha', 10], derecha: ['derecha', 25] }
// Segundos de avance según la distancia (0,5 m/s): lejos avanza más, cerca se acerca despacio
const AVANCE_POR_DISTANCIA = { lejos: 1, media: 0.6, cerca: 0.3 }
const GIRO_BUSQUEDA_GRADOS = 45

function prompt(objetivo) {
  const comun =
    'Eres los ojos de un carrito robot con cuatro ruedas y una cámara al frente. La imagen es lo que tiene justo delante. ' +
    'Describe en una o dos frases, en español, lo que hay delante. '
  if (objetivo) {
    return (
      comun +
      `El usuario busca: "${objetivo}". No decidas el movimiento: solo di si ves el objetivo y dónde. ` +
      `"posicion" es la parte de la imagen donde está el centro del objetivo: ${POSICIONES.map((p) => `"${p}"`).join(', ')} ` +
      '(cada una es una quinta parte del ancho de la imagen, de izquierda a derecha). ' +
      '"distancia": "lejos" si se ve pequeño, "media" si es mediano, "cerca" si es grande. ' +
      '"llegue": true solo si el objetivo está muy cerca: grande, en la mitad inferior de la imagen o cortado por el borde de abajo. ' +
      '"obstaculo": true si hay una pared o un mueble justo delante que impida avanzar. ' +
      'Responde ÚNICAMENTE con JSON, sin texto extra: ' +
      '{"descripcion": "...", "visible": true, "posicion": "centro-derecha", "distancia": "lejos", "llegue": false, "obstaculo": false}'
    )
  }
  return (
    comun +
    'No hay un objetivo: explora sin chocar y decide el siguiente movimiento seguro. ' +
    `Acciones válidas: ${ACCIONES.map((a) => `"${a}"`).join(', ')}. ` +
    `Usa como máximo ${PASOS_MAXIMOS} pasos y como máximo ${SEGUNDOS_MAXIMOS} segundo por avance o retroceso. ` +
    'Para girar usa "grados". Si hay un obstáculo cerca, gira o retrocede; si no es seguro moverse, deja la lista de pasos vacía. ' +
    'Responde ÚNICAMENTE con JSON, sin texto extra: ' +
    '{"descripcion": "...", "razon": "por qué elegiste ese movimiento", "llegue": false, ' +
    '"pasos": [{"accion": "derecha", "grados": 30}, {"accion": "adelante", "segundos": 0.5}]}'
  )
}

// Movimiento hacia el objetivo a partir de dónde lo vio el modelo
function pasosHaciaObjetivo({ visible, posicion, distancia, obstaculo }) {
  if (!visible) {
    return { razon: `No se ve el objetivo: giro ${GIRO_BUSQUEDA_GRADOS}° para buscarlo.`, pasos: [{ accion: 'derecha', grados: GIRO_BUSQUEDA_GRADOS }] }
  }
  const giro = GIRO_POR_POSICION[posicion] ?? null
  const pasos = giro ? [{ accion: giro[0], grados: giro[1] }] : []
  let razon = giro ? `Se ve a la ${posicion}: giro ${giro[1]}° para centrarlo` : 'Se ve centrado'
  if (obstaculo) {
    razon += ', pero hay un obstáculo delante: no avanzo.'
  } else {
    const segundos = AVANCE_POR_DISTANCIA[distancia] ?? 0.6
    pasos.push({ accion: 'adelante', segundos })
    razon += ` y avanzo ${segundos} s (está ${distancia === 'media' ? 'a media distancia' : distancia || 'a distancia desconocida'}).`
  }
  return { razon, pasos }
}

// Convierte el texto del modelo en { descripcion, razon, pasos, llegue, vista }; si no trae JSON, solo describe
function interpretarRespuesta(texto, objetivo = '') {
  const json = texto.match(/\{[\s\S]*\}/)
  let datos
  try {
    datos = json && JSON.parse(json[0])
  } catch {
    datos = null
  }
  if (!datos) return { descripcion: texto.trim(), razon: 'El modelo no devolvió una decisión.', pasos: [], llegue: false, vista: null }

  // Si ya llegó, no se mueve aunque el modelo haya sugerido pasos
  const llegue = datos.llegue === true
  const descripcion = String(datos.descripcion || '').trim()
  let razon = String(datos.razon || '').trim()
  let propuestos = Array.isArray(datos.pasos) ? datos.pasos : []
  let vista = null
  if (objetivo && typeof datos.visible === 'boolean') {
    vista = {
      visible: datos.visible,
      posicion: POSICIONES.includes(datos.posicion) ? datos.posicion : 'centro',
      distancia: DISTANCIAS.includes(datos.distancia) ? datos.distancia : 'media',
      obstaculo: datos.obstaculo === true
    }
    ;({ razon, pasos: propuestos } = pasosHaciaObjetivo(vista))
    if (llegue) razon = 'El objetivo está muy cerca: llegué.'
  }
  const pasos = (llegue ? [] : propuestos)
    .map(({ accion, segundos, grados }) =>
      normalizarPaso({
        accion,
        grados,
        segundos: accion === 'adelante' || accion === 'atras' ? Math.min(segundos || 1, SEGUNDOS_MAXIMOS) : segundos
      })
    )
    .filter(Boolean)
    .slice(0, PASOS_MAXIMOS)
  return { descripcion, razon, pasos, llegue, vista }
}

// imagen: data URL ("data:image/jpeg;base64,...") tomada en el navegador
async function analizar(imagen, objetivo = '') {
  const partes = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(imagen || '')
  if (!partes) throw new VisionError('La imagen no es válida. Toma la foto de nuevo.', 400)

  const imagenBlob = new Blob([Buffer.from(partes[2], 'base64')], { type: `image/${partes[1]}` })
  const nombre = `camara.${partes[1] === 'jpeg' ? 'jpg' : partes[1]}`
  const texto = prompt(objetivo)

  const fallos = []
  for (const modelo of MODELOS()) {
    try {
      const datos = await consultarVML(imagenBlob, nombre, texto, modelo)
      return { ...interpretarRespuesta(datos.texto || '', objetivo), modelo, segundos: datos.segundos }
    } catch (err) {
      if (!err.reintentar) throw err
      console.warn(`Visión: ${modelo} falló (${err.message}); se prueba el siguiente modelo`)
      fallos.push(`${modelo.split('/')[1]}: ${err.message.replace(/^VML: /, '')}`)
    }
  }
  throw new VisionError(`Ningún modelo de visión respondió. ${fallos.join(' | ')}`)
}

// Una consulta a VML con un modelo. err.reintentar indica que vale la pena probar otro modelo.
async function consultarVML(imagenBlob, nombre, texto, modelo) {
  const formulario = new FormData()
  formulario.append('imagen', imagenBlob, nombre)
  formulario.append('prompt', texto)
  formulario.append('modelo', modelo)

  let respuesta
  try {
    respuesta = await fetch(`${VML_URL()}/api/openrouter`, {
      method: 'POST',
      // VML solo acepta peticiones POST que traigan esta cabecera (ver _solo_uso_local en app.py)
      headers: { 'X-VML': '1' },
      body: formulario,
      signal: AbortSignal.timeout(TIEMPO_POR_MODELO_MS)
    })
  } catch (err) {
    if (err.name === 'TimeoutError') {
      throw Object.assign(new VisionError(`${modelo} tardó demasiado en responder`), { reintentar: true })
    }
    throw new VisionError('El servicio VML no está corriendo. Ábrelo en esp32/VML con: .venv\\Scripts\\python app.py --no-abrir', 503)
  }
  const datos = await respuesta.json().catch(() => ({}))
  if (respuesta.ok) return datos
  // 400 = imagen rechazada por VML: otro modelo no lo arreglaría
  const error = new VisionError(`VML: ${datos.error || `HTTP ${respuesta.status}`}`, respuesta.status === 400 ? 400 : 502)
  error.reintentar = respuesta.status !== 400
  throw error
}

async function estado() {
  try {
    const res = await fetch(`${VML_URL()}/api/estado`, { signal: AbortSignal.timeout(3000) })
    const datos = await res.json()
    return { disponible: true, clave: Boolean(datos.clave), modelos: MODELOS() }
  } catch {
    return { disponible: false, clave: false, modelos: MODELOS() }
  }
}

module.exports = { analizar, estado, interpretarRespuesta, VisionError }
