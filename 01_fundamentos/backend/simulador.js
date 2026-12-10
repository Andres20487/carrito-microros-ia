// Carrito simulado en la casa virtual (esp32/ros2/carrito_simulado.py): plano, posición y video.
// El backend reenvía todo para que la app lo vea desde cualquier equipo (el simulador anuncia su cámara
// como localhost, que desde el celular no funciona).
const { Readable } = require('stream')
const { ESP32_URL } = require('./esp32')

// El simulador corre junto al puente (mismo contenedor), en el puerto 8766
const BASE = () => process.env.SIMULADOR_URL || `http://${new URL(ESP32_URL()).hostname}:8766`

class SimuladorError extends Error {}

async function consultar(ruta) {
  let res
  try {
    res = await fetch(`${BASE()}${ruta}`, { signal: AbortSignal.timeout(5000) })
  } catch {
    throw new SimuladorError('El carrito simulado no está corriendo. Inicia el agente con: .\\iniciar_agente.ps1 -Simulado')
  }
  if (!res.ok) throw new SimuladorError(`El simulador respondió HTTP ${res.status}`)
  return res.json()
}

const mundo = () => consultar('/mundo')
const estado = () => consultar('/estado')
const reiniciar = (habitacion) => consultar(`/reiniciar${habitacion ? `?habitacion=${encodeURIComponent(habitacion)}` : ''}`)

// Reenvía el video MJPEG de la cámara virtual; se corta cuando el navegador cierra la conexión
async function reenviarVideo(req, res) {
  const cancelar = new AbortController()
  req.on('close', () => cancelar.abort())
  try {
    const origen = await fetch(`${BASE()}/stream`, { signal: cancelar.signal })
    res.setHeader('Content-Type', origen.headers.get('content-type'))
    res.setHeader('Cache-Control', 'no-store')
    Readable.fromWeb(origen.body).on('error', () => res.end()).pipe(res)
  } catch {
    if (!res.headersSent) res.status(503).json({ error: 'El carrito simulado no está corriendo' })
  }
}

// ---------- Ir a una habitación (solo el simulado: el real no sabe dónde está) ----------

const NOMBRES_HABITACION = [
  [1, /cocina/],
  [2, /bano|banio|toilet|aseo/],
  [3, /garaje|garage|cochera/],
  [4, /sala|living|estar/],
  [5, /habitacion|cuarto|dormitorio|recamara|alcoba/]
]
const DISTANCIA_LLEGADA = 0.15 // m: a esta distancia de un punto se considera alcanzado
const ANTES_DE_PUERTA = 0.5     // m: punto previo a cada puerta, para cruzarla de frente
const DENTRO_DE_HABITACION = 0.8 // m: dónde se detiene, ya dentro de la habitación destino
const INTENTOS_POR_PUNTO = 3

const normalizar = (t) => String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

// Acepta número (1 a 5) o nombre ("la cocina", "baño", "cuarto")
function numeroDeHabitacion(valor) {
  if (Number.isInteger(Number(valor)) && Number(valor) >= 1 && Number(valor) <= 5) return Number(valor)
  return NOMBRES_HABITACION.find(([, re]) => re.test(normalizar(valor)))?.[0] ?? null
}

// Ruta más corta entre habitaciones por las puertas (BFS)
function rutaEntre(puertas, desde, hasta) {
  const anterior = new Map([[desde, null]])
  const cola = [desde]
  while (cola.length) {
    const actual = cola.shift()
    if (actual === hasta) break
    for (const p of puertas) {
      const [a, b] = p.entre
      const vecino = a === actual ? b : b === actual ? a : null
      if (vecino != null && !anterior.has(vecino)) {
        anterior.set(vecino, { desde: actual, puerta: p })
        cola.push(vecino)
      }
    }
  }
  if (!anterior.has(hasta)) return null
  const tramos = []
  for (let h = hasta; anterior.get(h); h = anterior.get(h).desde) tramos.unshift({ habitacion: h, ...anterior.get(h) })
  return tramos
}

// Puntos a recorrer: para cada puerta, uno antes, el centro y uno después (ya en la habitación siguiente)
function puntosDeRuta(tramos, habitaciones) {
  const centro = (n) => {
    const h = habitaciones.find((x) => x.numero === n)
    return { x: (h.x0 + h.x1) / 2, y: (h.y0 + h.y1) / 2 }
  }
  const puntos = []
  for (const { desde, habitacion, puerta } of tramos) {
    const medio = { x: (puerta.x0 + puerta.x1) / 2, y: (puerta.y0 + puerta.y1) / 2 }
    // Normal de la puerta, orientada hacia la habitación siguiente
    let nx = puerta.y1 - puerta.y0
    let ny = -(puerta.x1 - puerta.x0)
    const largo = Math.hypot(nx, ny)
    nx /= largo
    ny /= largo
    const c = centro(habitacion)
    if ((c.x - medio.x) * nx + (c.y - medio.y) * ny < 0) {
      nx = -nx
      ny = -ny
    }
    puntos.push({ x: medio.x - nx * ANTES_DE_PUERTA, y: medio.y - ny * ANTES_DE_PUERTA, desde })
    puntos.push({ x: medio.x, y: medio.y })
    puntos.push({ x: medio.x + nx * DENTRO_DE_HABITACION, y: medio.y + ny * DENTRO_DE_HABITACION, habitacion })
  }
  return puntos
}

// Gira hacia el punto y avanza; tras cada movimiento vuelve a leer la posición y corrige
async function irAlPunto(punto, ejecutarPaso, msPorGrado, msPorMetro, pasos) {
  for (let i = 0; i < INTENTOS_POR_PUNTO; i++) {
    const e = await estado()
    const distancia = Math.hypot(punto.x - e.x, punto.y - e.y)
    if (distancia < DISTANCIA_LLEGADA) return true
    const objetivo = (Math.atan2(punto.y - e.y, punto.x - e.x) * 180) / Math.PI
    const giro = ((objetivo - e.rumbo + 540) % 360) - 180 // entre -180 y 180; positivo = izquierda
    // Los giros duran al menos 100 ms (~20°): los menores a 10° se corrigen en el siguiente intento
    if (Math.abs(giro) > 10) {
      const r = await ejecutarPaso({ accion: giro > 0 ? 'izquierda' : 'derecha', ms: Math.round(Math.abs(giro) * msPorGrado) })
      pasos.push(r)
      if (r.resultado !== 'ok') return false
    }
    const r = await ejecutarPaso({ accion: 'adelante', ms: Math.max(100, Math.round(distancia * msPorMetro)) })
    pasos.push(r)
    if (r.resultado !== 'ok') return false
  }
  return true
}

// habitacion: número o nombre. Devuelve { ruta: [números], pasos, llego, habitacion }
async function irAHabitacion(habitacion, { ejecutarPaso, msPorGrado, msPorMetro }) {
  const destino = numeroDeHabitacion(habitacion)
  if (!destino) throw new SimuladorError(`No conozco la habitación "${habitacion}". Usa: cocina, baño, garaje, sala o habitación`)
  const m = await mundo()
  const actual = m.estado.habitacion?.numero
  if (!actual) throw new SimuladorError('El carrito está entre dos habitaciones; muévelo un poco y vuelve a intentarlo')
  const nombre = (n) => m.habitaciones.find((h) => h.numero === n).nombre
  if (actual === destino) return { ruta: [actual], rutaNombres: [nombre(actual)], pasos: [], llego: true, habitacion: nombre(destino) }

  const tramos = rutaEntre(m.puertas, actual, destino)
  if (!tramos) throw new SimuladorError(`No hay camino de ${nombre(actual)} a ${nombre(destino)}`)
  const ruta = [actual, ...tramos.map((t) => t.habitacion)]
  const pasos = []
  let llego = true
  for (const punto of puntosDeRuta(tramos, m.habitaciones)) {
    if (!(await irAlPunto(punto, ejecutarPaso, msPorGrado, msPorMetro, pasos))) {
      llego = false
      break
    }
  }
  const final = await estado()
  return {
    ruta,
    rutaNombres: ruta.map(nombre),
    pasos,
    llego: llego && final.habitacion?.numero === destino,
    habitacion: final.habitacion?.nombre ?? null
  }
}

module.exports = { mundo, estado, reiniciar, reenviarVideo, irAHabitacion, numeroDeHabitacion, SimuladorError }
