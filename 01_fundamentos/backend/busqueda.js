// "Busca la botella" con una sola orden: repite foto → visión → movimiento hasta que la IA dice que llegó,
// y lo confirma con una foto más sin moverse antes de darlo por hecho.
// Corre en segundo plano: POST inicia la búsqueda y GET consulta su avance. Así ninguna petición HTTP dura
// minutos (el túnel de Cloudflare corta a los 100 s) y la página puede mostrar cada intento en vivo.
const crypto = require('crypto')
const carrito = require('./carrito')
const vision = require('./vision')
const simulador = require('./simulador')

const INTENTOS_DEFECTO = 10
const INTENTOS_MAX = 20
// Si la IA no propone movimiento y no llegó, gira 45° para seguir buscando
const GIRO_BUSQUEDA = { accion: 'derecha', ms: Math.round(45 * carrito.MS_POR_GRADO) }
// Las búsquedas terminadas se guardan un rato para poder consultarlas
const CONSERVAR_MS = 30 * 60 * 1000

class BusquedaError extends Error {
  constructor(mensaje, status = 400) {
    super(mensaje)
    this.status = status
  }
}

const busquedas = new Map()
let activa = null

const normalizar = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

// Solo con el carrito simulado: distancia real al objeto buscado, para comprobar la llegada con el mapa
async function distanciaReal(objetivo) {
  try {
    const [m, e] = await Promise.all([simulador.mundo(), simulador.estado()])
    const buscado = normalizar(objetivo)
    const candidatos = m.objetos.filter((o) => normalizar(o.nombre).split(' ').some((p) => p.length > 2 && buscado.includes(p)))
    if (!candidatos.length) return null
    const distancia = (o) => Math.max(0, Math.hypot(o.x - e.x, o.y - e.y) - o.radio - m.radioCarrito)
    const cercano = candidatos.reduce((a, b) => (distancia(a) <= distancia(b) ? a : b))
    return { objeto: cercano.nombre, metros: Math.round(distancia(cercano) * 100) / 100 }
  } catch {
    return null
  }
}

function publica(b) {
  const { cancelada, ...resto } = b
  return resto
}

// Los modelos gratuitos se saturan (límite por minuto): antes de rendirse, espera y reintenta
const REINTENTOS_VISION = 3
const ESPERA_REINTENTO_MS = 20000
async function analizarConPaciencia(b, foto) {
  for (let intento = 1; ; intento++) {
    try {
      return await vision.analizar(foto, b.objetivo)
    } catch (err) {
      const saturado = err instanceof vision.VisionError && /saturado|límite|tardó/.test(err.message)
      if (!saturado || intento > REINTENTOS_VISION || b.cancelada) throw err
      b.mensaje = `Los modelos de visión están saturados: reintento en ${ESPERA_REINTENTO_MS / 1000} s (${intento}/${REINTENTOS_VISION})…`
      await new Promise((r) => setTimeout(r, ESPERA_REINTENTO_MS))
      b.mensaje = `Buscando ${b.objetivo}…`
    }
  }
}

// Decide cómo seguir buscando cuando el objetivo no se ve, con memoria de dónde se vio por última vez
function pasosSinVerlo(memoria) {
  memoria.sinVer++
  if (memoria.ultimoLado && memoria.sinVer <= 2) {
    return {
      pasos: [carrito.normalizarPaso({ accion: memoria.ultimoLado, grados: 30 })],
      razon: `Lo perdí de vista: giro 30° a la ${memoria.ultimoLado}, donde lo vi por última vez.`
    }
  }
  // 8 giros de 45° = una vuelta completa sin verlo: avanza para mirar desde otro lugar
  if (memoria.sinVer > 8) {
    memoria.sinVer = 0
    return { pasos: [carrito.normalizarPaso({ accion: 'adelante', segundos: 1 })], razon: 'Di una vuelta completa sin verlo: avanzo para buscar desde otro lugar.' }
  }
  return null
}

async function correr(b) {
  let porConfirmar = false
  const memoria = { ultimoLado: null, sinVer: 0 }
  try {
    // Un intento extra queda reservado para la confirmación
    while (!b.cancelada && b.intentos.length < b.maxIntentos + (porConfirmar ? 1 : 0)) {
      const foto = await carrito.foto()
      if (!foto) throw new BusquedaError('El carrito con cámara no está conectado', 503)
      if (b.cancelada) break
      const v = await analizarConPaciencia(b, foto)
      if (b.cancelada) break
      const intento = {
        numero: b.intentos.length + 1,
        foto,
        descripcion: v.descripcion,
        razon: v.razon,
        llegue: Boolean(v.llegue),
        modelo: v.modelo,
        segundos: v.segundos,
        confirmacion: porConfirmar,
        pasos: []
      }
      if (v.llegue && porConfirmar) {
        // Dos fotos seguidas, sin moverse entre ellas, dicen que llegó
        b.intentos.push(intento)
        b.estado = 'llego'
        b.mensaje = `Llegó a ${b.objetivo} y lo confirmó con una segunda foto.`
        break
      }
      if (v.llegue) {
        // Primera vez que cree haber llegado: no se mueve y vuelve a mirar para confirmar
        intento.nota = 'La IA cree que llegó: se confirma con otra foto sin moverse.'
        b.intentos.push(intento)
        porConfirmar = true
        continue
      }
      if (porConfirmar) intento.nota = 'La segunda foto no confirmó la llegada: sigue buscando.'
      porConfirmar = false
      let pasos = v.pasos
      if (v.vista?.visible) {
        memoria.sinVer = 0
        if (v.vista.posicion.includes('izquierda')) memoria.ultimoLado = 'izquierda'
        else if (v.vista.posicion.includes('derecha')) memoria.ultimoLado = 'derecha'
      } else if (v.vista) {
        const otro = pasosSinVerlo(memoria)
        if (otro) {
          pasos = otro.pasos
          intento.razon = otro.razon
        }
      }
      if (!pasos.length) pasos = [GIRO_BUSQUEDA]
      const resultados = await carrito.ejecutar(pasos)
      intento.pasos = pasos.map((p, i) => ({ ...p, ...resultados[i] }))
      b.intentos.push(intento)
      if (resultados.some((r) => r.resultado === 'no-disponible')) throw new BusquedaError('El carrito dejó de responder', 503)
    }
    if (b.cancelada) {
      b.estado = 'detenida'
      b.mensaje = 'Búsqueda detenida.'
    } else if (b.estado !== 'llego') {
      b.estado = 'no_llego'
      b.mensaje = `No llegó a ${b.objetivo} en ${b.maxIntentos} intentos.`
    }
  } catch (err) {
    b.estado = 'error'
    b.mensaje = err.message
    if (!(err instanceof BusquedaError) && !(err instanceof vision.VisionError)) console.error('Error en la búsqueda:', err)
  } finally {
    const estado = await carrito.estado().catch(() => ({}))
    if (estado.simulado) b.verificacion = await distanciaReal(b.objetivo)
    b.fin = new Date().toISOString()
    if (activa === b) activa = null
    setTimeout(() => busquedas.delete(b.id), CONSERVAR_MS).unref()
  }
}

function iniciar({ objetivo, intentos } = {}) {
  objetivo = typeof objetivo === 'string' ? objetivo.trim().slice(0, 200) : ''
  if (!objetivo) throw new BusquedaError('Escribe qué debe buscar (por ejemplo, "la botella")')
  const max = Number.isFinite(Number(intentos)) && Number(intentos) > 0 ? Math.min(INTENTOS_MAX, Math.round(Number(intentos))) : INTENTOS_DEFECTO
  // Solo una búsqueda a la vez: el carrito no puede ir a dos sitios
  if (activa) activa.cancelada = true
  const b = { id: crypto.randomUUID(), objetivo, maxIntentos: max, estado: 'buscando', mensaje: `Buscando ${objetivo}…`, intentos: [], inicio: new Date().toISOString(), fin: null, verificacion: null }
  busquedas.set(b.id, b)
  activa = b
  correr(b)
  return publica(b)
}

function consultar(id) {
  const b = busquedas.get(id)
  if (!b) throw new BusquedaError('No existe esa búsqueda (o ya pasó media hora desde que terminó)', 404)
  return publica(b)
}

async function detener(id) {
  const b = busquedas.get(id)
  if (!b) throw new BusquedaError('No existe esa búsqueda', 404)
  b.cancelada = true
  await carrito.ejecutar([{ accion: 'detener', ms: 0 }]).catch(() => {})
  return publica(b)
}

module.exports = { iniciar, consultar, detener, BusquedaError, INTENTOS_DEFECTO, INTENTOS_MAX }
