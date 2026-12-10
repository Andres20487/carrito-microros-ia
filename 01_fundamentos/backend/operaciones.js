// Lenguaje natural → operación del carrito, para la página "API del carrito".
// La IA elige la operación (o llena los campos de una operación dada) y devuelve los valores listos para
// ejecutarla por REST o por GraphQL. Si la IA no está disponible, se usa un intérprete por palabras clave.
const openrouter = require('./openrouter')

const ACCIONES = ['adelante', 'atras', 'izquierda', 'derecha']
const MODOS = ['lenguaje', 'posicion', 'lenguaje_posicion']

// Mismo catálogo que src/services/operacionesCarrito.js: id, qué hace y qué campos tiene
const OPERACIONES = {
  estado: { descripcion: 'saber si el carrito está conectado, si es el simulado y por qué se reinició', campos: {} },
  servicios: { descripcion: 'saber qué servicios funcionan (carrito, IA de texto, visión, OmniVLA)', campos: {} },
  foto: { descripcion: 'tomar una foto con la cámara del carrito, sin moverlo', campos: {} },
  mover: {
    descripcion: 'un solo movimiento corto y simple (avanzar, retroceder, girar), con duración por defecto',
    campos: { accion: `una de: ${ACCIONES.join(', ')}` }
  },
  ordenar: {
    descripcion: 'movimientos con duraciones, ángulos o varios pasos seguidos ("avanza 2 segundos y gira a la derecha")',
    campos: { mensaje: 'la orden de movimiento, en español, tal como la dijo el usuario' }
  },
  mirar: {
    descripcion:
      'mirar UNA sola vez con la cámara: describir qué hay delante o dar un solo paso. Si pide buscar, encontrar o llegar hasta un objeto, usa "buscar"',
    campos: {
      objetivo: 'el objeto o lugar que busca, en pocas palabras ("la botella"); vacío si solo quiere saber qué hay',
      mover:
        'true si pide buscar, encontrar, ir, acercarse o llegar a algo ("busca la botella" es true); false solo si dice que no se mueva o solo pregunta qué ve ("¿qué tienes delante?")'
    }
  },
  buscar: {
    descripcion:
      'buscar un objeto y llegar hasta él con una sola orden ("busca la botella", "ve hasta la pelota"): repite mirar y moverse hasta llegar, y confirma la llegada',
    campos: {
      objetivo: 'el objeto que busca, en pocas palabras ("la botella")',
      intentos: 'número máximo de intentos, de 1 a 20 (10 si no lo dice)'
    }
  },
  ir: {
    descripcion:
      'ir a una habitación de la casa siguiendo el plano (cocina, baño, garaje, sala, habitación); úsala siempre que pida ir a una habitación',
    campos: { habitacion: 'una de: cocina, baño, garaje, sala, habitación' }
  },
  omnivla: {
    descripcion: 'navegar con OmniVLA hacia un objeto que se vea, o a una posición en metros (no para ir a una habitación)',
    campos: {
      modo: `uno de: ${MODOS.join(', ')} ("posicion" si da metros, "lenguaje" si nombra un lugar u objeto)`,
      instruccion: 'el lugar u objeto, en pocas palabras',
      adelante: 'metros hacia adelante (número)',
      izquierda: 'metros hacia la izquierda (número; negativo = derecha)',
      mover: 'true si quiere que el carrito se mueva; false si solo quiere ver la trayectoria'
    }
  },
  detener: { descripcion: 'detener el carrito de inmediato', campos: {} }
}
const IDS = Object.keys(OPERACIONES)

class InterpretacionError extends Error {}

const normalizar = (texto) => texto.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

// Nombres de las habitaciones de la casa y cómo puede decirlos el usuario
const HABITACIONES = [
  ['cocina', /cocina/],
  ['baño', /bano|banio|aseo/],
  ['garaje', /garaje|garage|cochera/],
  ['sala', /\bsala\b|living/],
  ['habitación', /habitacion|cuarto|dormitorio|recamara|alcoba/]
]

// Deja solo valores válidos para los campos de la operación
function limpiarValores(operacion, valores = {}) {
  const v = {}
  const campos = OPERACIONES[operacion].campos
  if ('accion' in campos && ACCIONES.includes(valores.accion)) v.accion = valores.accion
  if ('mensaje' in campos && typeof valores.mensaje === 'string') v.mensaje = valores.mensaje.trim().slice(0, 300)
  if ('objetivo' in campos && typeof valores.objetivo === 'string') v.objetivo = valores.objetivo.trim().slice(0, 200)
  if ('instruccion' in campos && typeof valores.instruccion === 'string') v.instruccion = valores.instruccion.trim().slice(0, 200)
  if ('habitacion' in campos) {
    const h = HABITACIONES.find(([, re]) => re.test(normalizar(String(valores.habitacion ?? ''))))
    if (h) v.habitacion = h[0]
  }
  if ('modo' in campos && MODOS.includes(valores.modo)) v.modo = valores.modo
  for (const n of ['adelante', 'izquierda']) {
    if (n in campos && Number.isFinite(Number(valores[n]))) v[n] = Math.max(-10, Math.min(10, Number(valores[n])))
  }
  if ('mover' in campos && typeof valores.mover === 'boolean') v.mover = valores.mover
  if ('intentos' in campos && Number(valores.intentos) > 0) v.intentos = Math.min(20, Math.round(Number(valores.intentos)))
  return v
}

// ---------- Intérprete local (sin IA) ----------

const PALABRAS_ACCION = [
  ['izquierda', /\bizquierda\b/],
  ['derecha', /\bderecha\b/],
  ['atras', /\b(atras|retrocede|retroceder|reversa|regresa)\b/],
  ['adelante', /\b(adelante|avanza|avanzar|avance|recto|sigue|camina|anda)\b/]
]
const NO_MOVER = /\b(no te muevas|sin moverte|sin mover|solo dime|solo mira|quieto)\b/
const PIDE_MOVER = /\b(ve|vete|acercate|anda|dirigete|ir|llega|busca|buscar|encuentra)\b/
// Pedidos de llegar hasta un objeto: van a "buscar" (búsqueda completa), no a "mirar" (un solo paso)
const PIDE_BUSCAR = /\b(busca|buscar|buscame|encuentra|encuentrame|llega a|llega hasta|ve hasta|acercate a)\b/

// La IA a veces devuelve mover=false para "busca la botella": las palabras explícitas del usuario mandan
function moverSegunTexto(operacion, texto, valores) {
  if (!['mirar', 'omnivla'].includes(operacion)) return valores
  const t = normalizar(texto)
  if (NO_MOVER.test(t)) return { ...valores, mover: false }
  if (PIDE_MOVER.test(t)) return { ...valores, mover: true }
  return valores
}

// Extrae lo que va después de "busca", "ve hacia", "ve a"... ("busca la botella roja" → "la botella roja")
const objetivoDe = (t) => t.match(/\b(?:busca|buscar|encuentra|ve hacia|ve hasta|ve a|vete a|dirigete a|acercate a|anda hacia|llega a|llega hasta|ir a|hacia)\s+(.+)/)?.[1]?.split(/[,.;]|\s+(?:pero|sin|en \d+ intentos?|y no)\b/)[0].trim() || ''

function localPara(operacion, texto, original) {
  const t = normalizar(texto)
  switch (operacion) {
    case 'mover':
      return { accion: PALABRAS_ACCION.find(([, re]) => re.test(t))?.[0] }
    case 'ordenar':
      return { mensaje: original }
    case 'ir':
      return { habitacion: t }
    case 'buscar':
      return { objetivo: objetivoDe(t), intentos: Number(t.match(/(\d+)\s*intentos?/)?.[1]) || undefined }
    case 'mirar':
      return {
        objetivo: objetivoDe(t),
        mover: PIDE_MOVER.test(t) && !NO_MOVER.test(t)
      }
    case 'omnivla': {
      const metros = Number(t.match(/(\d+(?:[.,]\d+)?)\s*(m\b|metro)/)?.[1]?.replace(',', '.'))
      const instruccion = objetivoDe(t)
      return {
        modo: metros && instruccion ? 'lenguaje_posicion' : metros ? 'posicion' : 'lenguaje',
        instruccion,
        adelante: metros || undefined,
        mover: !NO_MOVER.test(t)
      }
    }
    default:
      return {}
  }
}

function elegirLocal(texto) {
  const t = normalizar(texto)
  if (/\b(parate|detente|deten|alto|frena|stop)\b|^\s*para(\s+ya)?\s*[.!]*\s*$/.test(t)) return 'detener'
  if (/\bomnivla\b/.test(t)) return 'omnivla'
  if (HABITACIONES.some(([, re]) => re.test(t))) return 'ir'
  if (/\b(servicios?|funcionando|que funciona)\b/.test(t)) return 'servicios'
  if (/\b(estado|conectado|conectada|reinicio)\b/.test(t)) return 'estado'
  if (PIDE_BUSCAR.test(t) && !NO_MOVER.test(t)) return 'buscar'
  if (/\b(que ves|que hay|mira|busca|encuentra|ve hacia|acercate|describe)\b/.test(t)) return 'mirar'
  if (/\b(foto|fotografia|imagen|captura)\b/.test(t)) return 'foto'
  // Movimiento: uno simple va a "mover"; con duración, ángulo o varios pasos, a "ordenar"
  const acciones = PALABRAS_ACCION.filter(([, re]) => re.test(t)).length
  if (acciones === 0) return null
  return acciones === 1 && !/\d|vuelta|grado|segundo|luego|despues|\by\b/.test(t) ? 'mover' : 'ordenar'
}

// ---------- Con IA ----------

function promptSistema(operacion) {
  const catalogo = (operacion ? [operacion] : IDS)
    .map((id) => {
      const { descripcion, campos } = OPERACIONES[id]
      const lista = Object.entries(campos).map(([c, d]) => `    - ${c}: ${d}`).join('\n')
      return `- "${id}": ${descripcion}${lista ? `\n  campos:\n${lista}` : ''}`
    })
    .join('\n')
  return (
    'Eres el intérprete de una página que controla un carrito robot con cámara. ' +
    (operacion
      ? `El usuario ya eligió la operación "${operacion}": solo extrae los valores de sus campos.\n`
      : 'Elige la operación que mejor cumple lo que pide el usuario y extrae los valores de sus campos.\n') +
    `Operaciones:\n${catalogo}\n` +
    'Pon los campos dentro de "valores" y omite los que el usuario no menciona. ' +
    'Si lo que pide no tiene que ver con el carrito, usa "operacion": null. ' +
    'Responde ÚNICAMENTE con JSON, sin texto extra: ' +
    '{"operacion": "mover", "valores": {"accion": "atras"}, "explicacion": "una frase corta en español de lo que vas a hacer"}'
  )
}

async function conIA(mensaje, operacion) {
  const { contenido, modelo } = await openrouter.completar(
    [
      { role: 'system', content: promptSistema(operacion) },
      { role: 'user', content: mensaje }
    ],
    { temperatura: 0, maxTokens: 300 }
  )
  const json = contenido.match(/\{[\s\S]*\}/)
  if (!json) throw new Error(`Respuesta de IA sin JSON: ${contenido}`)
  const datos = JSON.parse(json[0])
  return { ...datos, modelo }
}

// mensaje: lo que escribió el usuario. operacion: la operación abierta en la página (o null para que la IA elija).
// Devuelve { operacion, valores, explicacion, interpretacion: 'ia' | 'local', modelo }
async function interpretar(mensaje, operacion = null) {
  const texto = String(mensaje || '').trim().slice(0, 500)
  if (!texto) throw new InterpretacionError('Escribe qué quieres que haga el carrito')
  if (operacion && !IDS.includes(operacion)) throw new InterpretacionError(`Operación no válida: ${operacion}`)

  if (openrouter.estaConfigurado()) {
    try {
      const r = await conIA(texto, operacion)
      let elegida = operacion || (IDS.includes(r.operacion) ? r.operacion : null)
      if (!elegida) throw new InterpretacionError(r.explicacion || 'No entendí qué quieres que haga el carrito')
      // "busca la botella" es una búsqueda completa aunque la IA elija mirar (un solo paso)
      const t = normalizar(texto)
      if (!operacion && elegida === 'mirar' && PIDE_BUSCAR.test(t) && !NO_MOVER.test(t)) elegida = 'buscar'
      // Con la operación ya elegida, el modelo a veces pone los campos fuera de "valores"
      // ({"operacion": "mirar", "objetivo": "la silla roja"}): se aceptan las dos formas
      const valores = r.valores && typeof r.valores === 'object' ? r.valores : r
      return {
        operacion: elegida,
        valores: moverSegunTexto(elegida, texto, limpiarValores(elegida, valores)),
        explicacion: String(r.explicacion || '').trim(),
        interpretacion: 'ia',
        modelo: r.modelo
      }
    } catch (err) {
      if (err instanceof InterpretacionError) throw err
      console.warn('Falló la IA al interpretar la operación, se usa el intérprete local:', err.message)
    }
  }

  const elegida = operacion || elegirLocal(texto)
  if (!elegida) {
    throw new InterpretacionError('No entendí qué quieres que haga el carrito. Ejemplos: "toma una foto", "avanza", "busca la botella"')
  }
  return {
    operacion: elegida,
    valores: limpiarValores(elegida, localPara(elegida, texto, texto)),
    explicacion: '',
    interpretacion: 'local',
    modelo: null
  }
}

module.exports = { interpretar, elegirLocal, localPara, limpiarValores, InterpretacionError, OPERACIONES }
