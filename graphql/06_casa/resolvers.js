const { api } = require('./api')

// El plano se pide una sola vez por consulta, aunque muchos campos necesiten habitaciones
function plano(contexto) {
  contexto.plano ??= api('/habitaciones').then((lista) => new Map(lista.map((h) => [h.numero, h])))
  return contexto.plano
}

async function habitacion(numero, contexto) {
  return numero == null ? null : (await plano(contexto)).get(numero) ?? null
}

// REST devuelve los pasos y sus resultados en listas separadas; GraphQL los une
function unirPasos({ pasos, resultados = [] }) {
  return pasos.map((paso, i) => ({ ...paso, ...resultados[i] }))
}

const resolvers = {
  Query: {
    habitaciones: async (_, __, contexto) => [...(await plano(contexto)).values()],
    habitacion: (_, { numero }, contexto) => habitacion(numero, contexto),
    robots: () => api('/robots'),
    robot: (_, { id }) => api(`/robots/${encodeURIComponent(id)}`),
    carrito: () => api('/carrito/estado')
  },

  Mutation: {
    navegar: async (_, { robotId, mensaje }) => (await api(`/robots/${encodeURIComponent(robotId)}/navegar`, { method: 'POST', body: { mensaje } })).recorrido,
    moverCarrito: async (_, { accion }) => unirPasos(await api('/carrito/mover', { method: 'POST', body: { accion } }))[0],
    ordenarCarrito: async (_, { mensaje }) => {
      const respuesta = await api('/carrito/ordenar', { method: 'POST', body: { mensaje } })
      return { ...respuesta, pasos: unirPasos(respuesta) }
    }
  },

  Habitacion: {
    conexiones: async ({ conexiones }, _, contexto) => {
      const mapa = await plano(contexto)
      return conexiones.map((n) => mapa.get(n)).filter(Boolean)
    }
  },

  Robot: {
    id: (robot) => robot._id,
    ubicacion: (robot, _, contexto) => habitacion(robot.ubicacion, contexto),
    // Solo se consulta si el cliente pide este campo: en REST habría que hacer la petición siempre
    recorridos: async (robot, { limite }) => (await api(`/robots/${robot._id}/recorridos`)).slice(0, Math.max(0, limite))
  },

  Recorrido: {
    id: (recorrido) => recorrido._id,
    origen: (recorrido, _, contexto) => habitacion(recorrido.origen, contexto),
    destino: (recorrido, _, contexto) => habitacion(recorrido.destino, contexto),
    ruta: async (recorrido, _, contexto) => Promise.all(recorrido.ruta.map((n) => habitacion(n, contexto))),
    fecha: (recorrido) => recorrido.createdAt
  }
}

module.exports = resolvers
