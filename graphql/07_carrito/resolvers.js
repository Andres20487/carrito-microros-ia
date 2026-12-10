const { GraphQLError } = require('graphql')
const { PubSub } = require('graphql-subscriptions')
const { api } = require('../06_casa/api')

const pubsub = new PubSub()
const CARRITO_CAMBIO = 'CARRITO_CAMBIO'
const ACTIVIDAD = 'ACTIVIDAD'

const NOMBRES = { adelante: 'Avanzar', atras: 'Retroceder', izquierda: 'Girar a la izquierda', derecha: 'Girar a la derecha', detener: 'Detener' }

function publicarActividad(tipo, operacion, detalle = null) {
  pubsub.publish(ACTIVIDAD, { actividad: { tipo, operacion, detalle, fecha: new Date().toISOString() } })
}

// Envuelve una mutación para avisar en "actividad" cuándo empieza, termina o falla
function conActividad(operacion, resolver, resumir) {
  return async (padre, args, contexto) => {
    publicarActividad('inicio', operacion, JSON.stringify(args))
    try {
      const resultado = await resolver(padre, args, contexto)
      publicarActividad('fin', operacion, resumir(resultado))
      return resultado
    } catch (err) {
      publicarActividad('error', operacion, err.message)
      throw err
    }
  }
}

// REST devuelve los pasos y sus resultados en listas separadas; GraphQL los une
function unirPasos({ pasos = [], resultados = [] }) {
  return pasos.map((paso, i) => ({ ...paso, ...resultados[i] }))
}

const resumirPasos = (pasos) => pasos.map((p) => `${NOMBRES[p.accion]}: ${p.resultado ?? 'sin mover'}`).join(', ') || 'sin movimiento'

async function fotoDelCarrito() {
  const { imagen } = await api('/carrito/camara/foto')
  return imagen
}

// Estado del carrito en la forma del esquema
function aCarrito(estado) {
  const camara = estado.conectado && estado.stream ? { stream: estado.stream } : null
  return { ...estado, camara }
}

async function moverCarrito(accion) {
  return unirPasos(await api('/carrito/mover', { method: 'POST', body: { accion } }))[0]
}

// La búsqueda corre en el backend: se consulta cada 2 s para avisar en "actividad" cuando termina
function avisarFinDeBusqueda(id) {
  const revisar = async () => {
    const b = await api(`/carrito/buscar/${encodeURIComponent(id)}`).catch(() => null)
    if (!b) return
    if (b.estado === 'buscando') return setTimeout(revisar, 2000).unref()
    const medida = b.verificacion ? ` (distancia real a ${b.verificacion.objeto}: ${b.verificacion.metros} m)` : ''
    publicarActividad(b.estado === 'error' ? 'error' : 'fin', 'buscar', `${b.mensaje} ${b.intentos.length} intento(s)${medida}`)
  }
  setTimeout(revisar, 2000).unref()
}

const resolvers = {
  Query: {
    carrito: async () => aCarrito(await api('/carrito/estado')),
    interpretar: async (_, { mensaje, operacion }) => {
      const r = await api('/carrito/interpretar', { method: 'POST', body: { mensaje, operacion } })
      return { ...r, valores: JSON.stringify(r.valores) }
    },
    busqueda: (_, { id }) => api(`/carrito/buscar/${encodeURIComponent(id)}`),
    servicios: async () => {
      // Cada servicio se consulta por separado: uno apagado no impide ver los demás
      const revisar = async (nombre, ruta, detalle) => {
        try {
          const datos = await api(ruta)
          return { nombre, ...detalle(datos) }
        } catch (err) {
          return { nombre, disponible: false, detalle: err.message }
        }
      }
      return Promise.all([
        revisar('Carrito (puente ROS 2)', '/carrito/estado', (d) => ({
          disponible: d.conectado,
          detalle: !d.puente ? 'agente apagado' : d.conectado ? (d.simulado ? 'carrito simulado' : 'carrito real') : 'carrito desconectado'
        })),
        revisar('IA de texto (OpenRouter)', '/ia/estado', (d) => ({ disponible: d.configurado, detalle: d.modelo })),
        revisar('Visión (VML)', '/carrito/vision/estado', (d) => ({
          disponible: d.disponible && d.clave,
          detalle: d.disponible ? (d.modelos || []).join(', ') : 'servicio VML apagado'
        })),
        revisar('OmniVLA', '/omnivla/estado', (d) => ({
          disponible: Boolean(d.listo),
          detalle: !d.disponible ? 'servicio apagado' : d.listo ? `modelo en ${d.dispositivo}` : d.error || 'cargando el modelo'
        }))
      ])
    }
  },

  Camara: {
    // Solo se toma la foto si la consulta pide el campo
    foto: () => fotoDelCarrito()
  },

  Mutation: {
    mover: conActividad('mover', (_, { accion }) => moverCarrito(accion), (p) => resumirPasos([p])),
    detener: conActividad('detener', () => moverCarrito('detener'), (p) => resumirPasos([p])),
    ordenar: conActividad(
      'ordenar',
      async (_, { mensaje }) => {
        const respuesta = await api('/carrito/ordenar', { method: 'POST', body: { mensaje } })
        return { ...respuesta, pasos: unirPasos(respuesta) }
      },
      (o) => resumirPasos(o.pasos)
    ),
    mirar: conActividad(
      'mirar',
      async (_, { objetivo, mover }) => {
        const foto = await fotoDelCarrito()
        const respuesta = await api('/carrito/ver', { method: 'POST', body: { imagen: foto, objetivo: objetivo || '', mover } })
        return { ...respuesta, llegue: Boolean(respuesta.llegue), pasos: unirPasos(respuesta), foto }
      },
      (v) => (v.llegue ? 'llegó al objetivo' : `${v.descripcion || ''} → ${resumirPasos(v.pasos)}`)
    ),
    buscar: async (_, { objetivo, intentos }) => {
      const b = await api('/carrito/buscar', { method: 'POST', body: { objetivo, intentos } })
      publicarActividad('inicio', 'buscar', JSON.stringify({ objetivo, intentos }))
      avisarFinDeBusqueda(b.id)
      return b
    },
    detenerBusqueda: (_, { id }) => api(`/carrito/buscar/${encodeURIComponent(id)}/detener`, { method: 'POST' }),
    irA: conActividad(
      'irA',
      async (_, { habitacion }) => {
        const r = await api('/simulador/ir', { method: 'POST', body: { habitacion } })
        return { ...r, ruta: r.rutaNombres, pasos: r.pasos }
      },
      (v) => `${v.ruta.join(' → ')}: ${v.llego ? 'llegó' : `se detuvo en ${v.habitacion ?? 'el camino'}`}`
    ),
    navegarOmniVla: conActividad(
      'navegarOmniVla',
      async (_, args) => {
        if (args.modo !== 'posicion' && !args.instruccion?.trim()) {
          throw new GraphQLError('Este modo necesita una instrucción', { extensions: { code: 'BAD_USER_INPUT' } })
        }
        const foto = await fotoDelCarrito()
        const respuesta = await api('/omnivla/navegar', { method: 'POST', body: { ...args, imagen: foto } })
        return { ...respuesta, pasos: unirPasos(respuesta), foto }
      },
      (t) => resumirPasos(t.pasos)
    )
  },

  Subscription: {
    carritoCambio: { subscribe: () => pubsub.asyncIterableIterator(CARRITO_CAMBIO) },
    actividad: { subscribe: () => pubsub.asyncIterableIterator(ACTIVIDAD) }
  }
}

// El backend no avisa cambios: se consulta cada intervaloMs y se publica solo si algo cambió
function vigilarCarrito(intervaloMs = 1500) {
  let anterior = null
  const revisar = async () => {
    let estado
    try {
      estado = await api('/carrito/estado')
    } catch {
      estado = { puente: false, conectado: false, simulado: false, reinicio: null, stream: null, camara: null }
    }
    const firma = JSON.stringify(estado)
    if (firma !== anterior) {
      anterior = firma
      pubsub.publish(CARRITO_CAMBIO, { carritoCambio: aCarrito(estado) })
    }
  }
  revisar()
  return setInterval(revisar, intervaloMs)
}

module.exports = { resolvers, vigilarCarrito, pubsub }
