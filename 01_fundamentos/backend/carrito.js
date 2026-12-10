// Control del carrito (ESP32 WROOM-32 + L298N) por lenguaje natural.
// El LLM (OpenRouter) convierte la frase en pasos; cada paso se envía al puente HTTP → ROS 2
// (esp32/ros2/puente_http.py), que lo publica en /carrito/cmd y espera la respuesta del carrito.
const openrouter = require('./openrouter')
const { ESP32_URL } = require('./esp32')

// Tiempos por defecto. MS_POR_GRADO se calibra probando cuánto gira el carrito en 1 s.
const MS_AVANCE_DEFECTO = 1000
// Valor original. Kit LAFVIN 4WD con arranque suave: 13 ms/grado giraba casi 180° en vez de 90°
const MS_POR_GRADO = 5 // 90° ≈ 450 ms
const GRADOS_DEFECTO = 90
const MS_MAXIMO = 10000
const PASOS_MAXIMOS = 10

const LETRAS = { adelante: 'f', atras: 'b', izquierda: 'l', derecha: 'r', detener: 's' }
const ACCIONES = Object.keys(LETRAS)

// Los giros pueden ser más cortos (50 ms ≈ 10°) para centrar un objetivo sin pasarse de lado
const limitarMs = (ms, minimo = 100) => Math.max(minimo, Math.min(MS_MAXIMO, Math.round(ms)))

// Convierte { accion, segundos?, grados? } en un paso con duración en ms
function normalizarPaso({ accion, segundos, grados }) {
  if (!ACCIONES.includes(accion)) return null
  if (accion === 'detener') return { accion, ms: 0 }
  if (accion === 'izquierda' || accion === 'derecha') {
    const ms = segundos > 0 ? segundos * 1000 : (grados > 0 ? grados : GRADOS_DEFECTO) * MS_POR_GRADO
    return { accion, ms: limitarMs(ms, 50) }
  }
  return { accion, ms: limitarMs(segundos > 0 ? segundos * 1000 : MS_AVANCE_DEFECTO) }
}

// ---------- Interpretación ----------

const normalizar = (texto) =>
  texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')

const PALABRAS = [
  // "para" solo cuenta si va sola ("para", "para ya"), no en "ve para adelante"
  ['detener', /\b(parate|detente|deten|alto|frena|stop|quieto)\b|^\s*para(\s+ya)?\s*[.!]*\s*$/],
  ['izquierda', /\bizquierda\b/],
  ['derecha', /\bderecha\b/],
  ['atras', /\b(atras|retrocede|retroceder|reversa|regresa)\b/],
  ['adelante', /\b(adelante|avanza|avanzar|avance|recto|sigue|derecho|camina|anda)\b/]
]

// Intérprete sin IA: separa la frase en partes ("avanza 2 segundos y luego gira a la derecha")
function interpretarLocal(mensaje) {
  const partes = normalizar(mensaje).split(/,|;|\by luego\b|\bluego\b|\bdespues\b|\by\b|\bentonces\b/)
  const pasos = []
  for (const parte of partes) {
    const encontrada = PALABRAS.find(([, re]) => re.test(parte))
    if (!encontrada) continue
    const segundos = Number(parte.match(/(\d+(?:[.,]\d+)?)\s*(s\b|seg|segundo)/)?.[1]?.replace(',', '.'))
    let grados = Number(parte.match(/(\d+)\s*grado/)?.[1])
    if (!grados && /media vuelta/.test(parte)) grados = 180
    else if (!grados && /\bvuelta\b/.test(parte)) grados = 360
    pasos.push({ accion: encontrada[0], segundos, grados })
  }
  return pasos
}

async function interpretarConIA(mensaje) {
  const { contenido, modelo } = await openrouter.completar(
    [
      {
        role: 'system',
        content:
          'Eres el módulo de comprensión de lenguaje de un carrito robot con dos ruedas. ' +
          'Convierte la orden del usuario en una lista de pasos. Acciones válidas: ' +
          '"adelante", "atras", "izquierda", "derecha", "detener". ' +
          'Para adelante/atras usa "segundos" si el usuario dice una duración (si no, omítelo). ' +
          'Para izquierda/derecha usa "grados" si dice un ángulo ("media vuelta" = 180, "vuelta completa" = 360) ' +
          'o "segundos" si dice una duración; si no dice nada, omítelos. ' +
          `Máximo ${PASOS_MAXIMOS} pasos. Si la orden no tiene nada que ver con mover el carrito, devuelve una lista vacía. ` +
          'Responde ÚNICAMENTE con JSON, sin texto extra: ' +
          '{"pasos": [{"accion": "adelante", "segundos": 2}, {"accion": "derecha", "grados": 90}]}'
      },
      { role: 'user', content: mensaje }
    ],
    // Los pasos en JSON ocupan pocas decenas de tokens: reservar 2000 hace que OpenRouter rechace la orden con poco saldo
    { temperatura: 0, maxTokens: 400 }
  )
  const json = contenido.match(/\{[\s\S]*\}/)
  if (!json) throw new Error(`Respuesta de IA sin JSON: ${contenido}`)
  const pasos = JSON.parse(json[0]).pasos
  if (!Array.isArray(pasos)) throw new Error(`Respuesta de IA sin pasos: ${contenido}`)
  return { pasos, modelo }
}

// Usa la IA si está configurada; si falla, recurre al intérprete local
async function interpretar(mensaje) {
  let crudos = null
  let interpretacion = 'local'
  let modelo = null
  if (openrouter.estaConfigurado()) {
    try {
      ;({ pasos: crudos, modelo } = await interpretarConIA(mensaje))
      interpretacion = 'ia'
    } catch (err) {
      console.warn('Fallo la IA del carrito, se usa el intérprete local:', err.message)
    }
  }
  if (!crudos) crudos = interpretarLocal(mensaje)
  const pasos = crudos.map(normalizarPaso).filter(Boolean).slice(0, PASOS_MAXIMOS)
  return { pasos, interpretacion, modelo }
}

// ---------- Ejecución ----------

// Envía un paso al puente y espera a que el carrito termine; nunca lanza error.
// resultado: 'ok' | 'obstaculo' | 'interrumpido' | 'error' | 'sin-respuesta' | 'no-disponible'
async function ejecutarPaso({ accion, ms }) {
  try {
    const res = await fetch(`${ESP32_URL()}/carrito`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accion: LETRAS[accion], ms }),
      signal: AbortSignal.timeout(ms + 6000)
    })
    if (!res.ok) return { accion, ms, resultado: 'no-disponible' }
    const { resultado, detalle } = await res.json()
    return { accion, ms, resultado, detalle }
  } catch {
    return { accion, ms, resultado: 'no-disponible' }
  }
}

// Ejecuta los pasos en orden; se detiene en el primero que no termine bien (p. ej. un obstáculo)
async function ejecutar(pasos) {
  const resultados = []
  for (const paso of pasos) {
    const r = await ejecutarPaso(paso)
    resultados.push(r)
    if (r.resultado !== 'ok') break
  }
  return resultados
}

// camara: dirección de la cámara del carrito (kit ESP32-CAM) si la anunció hace poco; si no, null
async function estado() {
  try {
    const res = await fetch(`${ESP32_URL()}/salud`, { signal: AbortSignal.timeout(3000) })
    const datos = await res.json()
    const camara = datos.carritoCamara || null
    const simulado = Boolean(datos.carritoSimulado)
    return {
      puente: true,
      conectado: Boolean(datos.carritoConectado),
      camara,
      // El video del simulador pasa por el backend, para que también se vea desde el celular
      stream: simulado ? '/api/simulador/stream' : datos.carritoStream || (camara && `${camara}:81/stream`),
      simulado,
      reinicio: datos.carritoReinicio || null
    }
  } catch {
    return { puente: false, conectado: false, camara: null, stream: null, simulado: false, reinicio: null }
  }
}

// Foto de la cámara del carrito como data URL, lista para la visión (VML) o para OmniVLA
async function foto() {
  const { camara } = await estado()
  if (!camara) return null
  // La cámara del carrito simulado se anuncia como localhost (así la ve el navegador). Si el backend corre en
  // otro contenedor, para él está en el mismo host que el puente (p. ej. http://agente:8766).
  const base = camara.replace('://localhost', `://${new URL(ESP32_URL()).hostname}`)
  // 15 s: con el WiFi del hotspot y el video abierto, una foto puede tardar varios segundos
  const res = await fetch(`${base}/foto`, { signal: AbortSignal.timeout(15000) })
  if (!res.ok) throw new Error(`La cámara respondió HTTP ${res.status}`)
  return `data:image/jpeg;base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`
}

// Para "ir a una habitación" del simulador: avanzar 1 m tarda lo mismo que supone OmniVLA (OMNIVLA_MS_POR_METRO)
const MS_POR_METRO = Number(process.env.OMNIVLA_MS_POR_METRO) || 2000

module.exports = { interpretar, interpretarLocal, normalizarPaso, ejecutar, ejecutarPaso, estado, foto, ACCIONES, MS_POR_GRADO, MS_POR_METRO }
