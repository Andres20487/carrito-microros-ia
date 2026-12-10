// Catálogo de operaciones del carrito, cada una disponible por REST (backend, /api) y por GraphQL
// (esp32/graphql/07_carrito, /graphql). Ambas versiones devuelven el mismo "resultado" para dibujarlo igual:
//   { estado, servicios, foto, pasos, vision: { descripcion, razon, llegue }, trayectoria: { puntos, objetivo }, modelo }
// y la lista de peticiones HTTP que hizo, para mostrar la diferencia entre los dos estilos.
import api from './api'
import { graphql } from './graphql'

const ACCIONES = ['adelante', 'atras', 'izquierda', 'derecha']
const PASOS_GQL = 'pasos { accion ms resultado detalle }'

// REST: hace las peticiones en orden y anota cada una
async function rest(peticiones) {
  const registro = []
  const respuestas = []
  for (const armar of peticiones) {
    const { metodo, ruta, cuerpo } = armar(respuestas)
    registro.push({ metodo, ruta, cuerpo })
    const res = await api.request({ method: metodo, url: ruta, data: cuerpo, timeout: 180000 })
    respuestas.push(res.data)
  }
  return { registro, respuestas }
}

async function gql(query, variables) {
  const respuesta = await graphql(query, variables)
  if (respuesta.errors?.length) {
    const error = new Error(respuesta.errors.map((e) => e.message).join('. '))
    error.respuesta = respuesta
    throw error
  }
  return respuesta
}

const unirPasos = ({ pasos = [], resultados = [] }) => pasos.map((p, i) => ({ ...p, ...resultados[i] }))

const CAMPOS_BUSQUEDA =
  'id objetivo estado mensaje maxIntentos inicio fin\nverificacion { objeto metros }\nintentos {\n  numero foto descripcion razon llegue confirmacion nota modelo segundos\n  pasos { accion ms resultado detalle }\n}'
const MUTACION_BUSCAR = 'mutation Buscar($objetivo: String!, $intentos: Int) {\n  buscar(objetivo: $objetivo, intentos: $intentos) { id estado mensaje }\n}'
const QUERY_BUSQUEDA = `query Busqueda($id: ID!) {\n  busqueda(id: $id) {\n    ${CAMPOS_BUSQUEDA.replace(/\n/g, '\n    ')}\n  }\n}`

// Consulta la búsqueda hasta que deja de estar "buscando"; alAvanzar recibe cada estado para dibujarlo en vivo
async function seguirBusqueda(inicio, consultar, alAvanzar) {
  let b = inicio
  busquedaActual = inicio.id
  while (b && b.estado === 'buscando') {
    await new Promise((r) => setTimeout(r, 1500))
    b = (await consultar(inicio.id)) || b
    alAvanzar(b)
  }
  if (busquedaActual === inicio.id) busquedaActual = null
  return b
}
// Las fotos (~20 KB cada una) se ven en el resultado; en el JSON se acortan
const sinFotos = (b) => ({ ...b, intentos: (b.intentos || []).map((i) => ({ ...i, foto: i.foto ? `${i.foto.slice(0, 40)}…` : i.foto })) })

let busquedaActual = null
// Detiene la búsqueda en curso (botón "Detener búsqueda" de la página)
export async function detenerBusqueda(protocolo) {
  if (!busquedaActual) return
  if (protocolo === 'rest') await api.post(`/carrito/buscar/${busquedaActual}/detener`)
  else await gql('mutation Detener($id: ID!) {\n  detenerBusqueda(id: $id) { estado }\n}', { id: busquedaActual })
}

export const OPERACIONES = [
  {
    id: 'estado',
    nombre: 'Estado del carrito',
    descripcion: 'Si está conectado, si es el simulado, por qué se reinició por última vez y dónde está su cámara.',
    campos: [],
    async rest() {
      const { registro, respuestas } = await rest([() => ({ metodo: 'GET', ruta: '/carrito/estado' })])
      return { registro, crudo: respuestas, resultado: { estado: respuestas[0] } }
    },
    graphql: {
      query: 'query Estado {\n  carrito { puente conectado simulado reinicio camara { stream } }\n}',
      resultado: (d) => ({ estado: { ...d.carrito, stream: d.carrito.camara?.stream } })
    }
  },
  {
    id: 'servicios',
    nombre: 'Servicios',
    descripcion: 'Qué piezas están funcionando: el carrito, la IA de texto, la visión (VML) y OmniVLA.',
    campos: [],
    async rest() {
      const rutas = ['/carrito/estado', '/ia/estado', '/carrito/vision/estado', '/omnivla/estado']
      const { registro, respuestas } = await rest(rutas.map((ruta) => () => ({ metodo: 'GET', ruta })))
      const [c, ia, vml, omni] = respuestas
      return {
        registro,
        crudo: respuestas,
        resultado: {
          servicios: [
            { nombre: 'Carrito (puente ROS 2)', disponible: c.conectado, detalle: c.simulado ? 'carrito simulado' : c.puente ? '' : 'agente apagado' },
            { nombre: 'IA de texto (OpenRouter)', disponible: ia.configurado, detalle: ia.modelo },
            { nombre: 'Visión (VML)', disponible: vml.disponible && vml.clave, detalle: (vml.modelos || []).join(', ') },
            { nombre: 'OmniVLA', disponible: Boolean(omni.listo), detalle: omni.dispositivo || omni.error || '' }
          ]
        }
      }
    },
    graphql: {
      query: 'query Servicios {\n  servicios { nombre disponible detalle }\n}',
      resultado: (d) => ({ servicios: d.servicios })
    }
  },
  {
    id: 'foto',
    nombre: 'Foto de la cámara',
    descripcion: 'Una foto de la cámara del carrito.',
    campos: [],
    async rest() {
      const { registro, respuestas } = await rest([() => ({ metodo: 'GET', ruta: '/carrito/camara/foto' })])
      return { registro, crudo: respuestas, resultado: { foto: respuestas[0].imagen } }
    },
    graphql: {
      query: 'query Foto {\n  carrito { camara { foto } }\n}',
      resultado: (d) => ({ foto: d.carrito.camara?.foto })
    }
  },
  {
    id: 'mover',
    nombre: 'Mover',
    descripcion: 'Control manual: mueve el carrito un momento y se detiene solo.',
    campos: [{ nombre: 'accion', etiqueta: 'Acción', tipo: 'opciones', opciones: ACCIONES, valor: 'adelante' }],
    async rest({ accion }) {
      const { registro, respuestas } = await rest([() => ({ metodo: 'POST', ruta: '/carrito/mover', cuerpo: { accion } })])
      return { registro, crudo: respuestas, resultado: { pasos: unirPasos(respuestas[0]) } }
    },
    graphql: {
      query: `mutation Mover($accion: Accion!) {\n  mover(accion: $accion) { accion ms resultado detalle }\n}`,
      resultado: (d) => ({ pasos: [d.mover] })
    }
  },
  {
    id: 'ordenar',
    nombre: 'Orden en lenguaje natural',
    descripcion: 'La IA (GPT-4o) convierte la frase en pasos y el carrito los ejecuta.',
    campos: [{ nombre: 'mensaje', etiqueta: 'Orden', tipo: 'texto', valor: 'avanza 1 segundo y gira a la derecha' }],
    async rest({ mensaje }) {
      const { registro, respuestas } = await rest([() => ({ metodo: 'POST', ruta: '/carrito/ordenar', cuerpo: { mensaje } })])
      return { registro, crudo: respuestas, resultado: { pasos: unirPasos(respuestas[0]), modelo: respuestas[0].modeloIA } }
    },
    graphql: {
      query: `mutation Ordenar($mensaje: String!) {\n  ordenar(mensaje: $mensaje) {\n    interpretacion modeloIA\n    ${PASOS_GQL}\n  }\n}`,
      resultado: (d) => ({ pasos: d.ordenar.pasos, modelo: d.ordenar.modeloIA })
    }
  },
  {
    id: 'mirar',
    nombre: 'Visión (VML)',
    descripcion: 'Toma una foto con la cámara del carrito; la IA describe lo que ve y decide el movimiento.',
    campos: [
      { nombre: 'objetivo', etiqueta: 'Objetivo', tipo: 'texto', valor: 'la botella' },
      { nombre: 'mover', etiqueta: 'Mover el carrito', tipo: 'casilla', valor: false }
    ],
    // En REST son dos peticiones: primero la foto y luego el análisis
    async rest({ objetivo, mover }) {
      const { registro, respuestas } = await rest([
        () => ({ metodo: 'GET', ruta: '/carrito/camara/foto' }),
        ([foto]) => ({ metodo: 'POST', ruta: '/carrito/ver', cuerpo: { imagen: foto.imagen, objetivo, mover } })
      ])
      const [foto, v] = respuestas
      return {
        registro,
        crudo: respuestas,
        resultado: { foto: foto.imagen, vision: v, pasos: unirPasos(v), modelo: v.modeloIA }
      }
    },
    graphql: {
      query: `mutation Mirar($objetivo: String, $mover: Boolean) {\n  mirar(objetivo: $objetivo, mover: $mover) {\n    descripcion razon llegue modeloIA segundos foto\n    ${PASOS_GQL}\n  }\n}`,
      resultado: (d) => ({ foto: d.mirar.foto, vision: d.mirar, pasos: d.mirar.pasos, modelo: d.mirar.modeloIA })
    }
  },
  {
    id: 'omnivla',
    nombre: 'OmniVLA',
    descripcion: 'Toma una foto y OmniVLA calcula una trayectoria hacia la meta; el carrito avanza un tramo.',
    campos: [
      { nombre: 'modo', etiqueta: 'Meta', tipo: 'opciones', opciones: ['lenguaje', 'posicion', 'lenguaje_posicion'], valor: 'lenguaje' },
      { nombre: 'instruccion', etiqueta: 'Instrucción', tipo: 'texto', valor: 'la puerta' },
      { nombre: 'adelante', etiqueta: 'Adelante (m)', tipo: 'numero', valor: 2 },
      { nombre: 'izquierda', etiqueta: 'Izquierda (m)', tipo: 'numero', valor: 0 },
      { nombre: 'mover', etiqueta: 'Mover el carrito', tipo: 'casilla', valor: false }
    ],
    async rest(v) {
      const { registro, respuestas } = await rest([
        () => ({ metodo: 'GET', ruta: '/carrito/camara/foto' }),
        ([foto]) => ({ metodo: 'POST', ruta: '/omnivla/navegar', cuerpo: { ...v, imagen: foto.imagen } })
      ])
      const [foto, t] = respuestas
      return { registro, crudo: respuestas, resultado: { foto: foto.imagen, trayectoria: t, pasos: unirPasos(t) } }
    },
    graphql: {
      query:
        'mutation Omni($modo: ModoMeta!, $instruccion: String, $adelante: Float, $izquierda: Float, $mover: Boolean) {\n' +
        '  navegarOmniVla(modo: $modo, instruccion: $instruccion, adelante: $adelante, izquierda: $izquierda, mover: $mover) {\n' +
        `    objetivo instruccionIngles segundos foto\n    puntos { adelante izquierda giro }\n    ${PASOS_GQL}\n  }\n}`,
      resultado: (d) => ({ foto: d.navegarOmniVla.foto, trayectoria: d.navegarOmniVla, pasos: d.navegarOmniVla.pasos })
    }
  },
  {
    id: 'buscar',
    nombre: 'Buscar hasta llegar',
    descripcion:
      'Con una sola orden: mira, decide y se mueve una y otra vez hasta que la IA dice que llegó, y lo confirma con una segunda foto sin moverse.',
    campos: [
      { nombre: 'objetivo', etiqueta: 'Objetivo', tipo: 'texto', valor: 'la botella' },
      { nombre: 'intentos', etiqueta: 'Intentos máx.', tipo: 'numero', valor: 10 }
    ],
    // La búsqueda corre en el servidor: se inicia y luego se consulta su avance cada 1,5 s
    largo: true,
    async rest({ objetivo, intentos }, alAvanzar = () => {}) {
      const cuerpo = { objetivo, intentos }
      const { data: inicio } = await api.post('/carrito/buscar', cuerpo)
      const registro = [
        { metodo: 'POST', ruta: '/carrito/buscar', cuerpo },
        { metodo: 'GET', ruta: `/carrito/buscar/${inicio.id}`, nota: 'se repite cada 1,5 s hasta que termina' }
      ]
      const b = await seguirBusqueda(inicio, async (id) => (await api.get(`/carrito/buscar/${id}`)).data, alAvanzar)
      return { registro, crudo: sinFotos(b), resultado: { busqueda: b } }
    },
    graphql: {
      query: `mutation Buscar($objetivo: String!, $intentos: Int) {\n  buscar(objetivo: $objetivo, intentos: $intentos) { id estado mensaje }\n}\n\n# y luego, cada 1,5 s:\nquery Busqueda($id: ID!) {\n  busqueda(id: $id) {\n    ${CAMPOS_BUSQUEDA.replace(/\n/g, '\n    ')}\n  }\n}`,
      async ejecutar({ objetivo, intentos }, alAvanzar = () => {}) {
        const variables = { objetivo, intentos }
        const inicio = (await gql(MUTACION_BUSCAR, variables)).data.buscar
        const registro = [
          { metodo: 'POST', ruta: '/graphql', cuerpo: { query: MUTACION_BUSCAR, variables } },
          { metodo: 'POST', ruta: '/graphql', cuerpo: { query: QUERY_BUSQUEDA, variables: { id: inicio.id } }, nota: 'se repite cada 1,5 s hasta que termina' }
        ]
        const b = await seguirBusqueda(inicio, async (id) => (await gql(QUERY_BUSQUEDA, { id })).data.busqueda, alAvanzar)
        return { registro, crudo: { data: { busqueda: sinFotos(b) } }, resultado: { busqueda: b } }
      }
    }
  },
  {
    id: 'ir',
    nombre: 'Ir a una habitación',
    descripcion: 'Va a una habitación de la casa siguiendo el plano, cruzando las puertas. Solo con el carrito simulado (míralo en la vista Simulador).',
    campos: [{ nombre: 'habitacion', etiqueta: 'Habitación', tipo: 'opciones', opciones: ['cocina', 'baño', 'garaje', 'sala', 'habitación'], valor: 'cocina' }],
    async rest({ habitacion }) {
      const { registro, respuestas } = await rest([() => ({ metodo: 'POST', ruta: '/simulador/ir', cuerpo: { habitacion } })])
      const v = respuestas[0]
      return { registro, crudo: respuestas, resultado: { viaje: { ...v, ruta: v.rutaNombres }, pasos: v.pasos } }
    },
    graphql: {
      query: `mutation IrA($habitacion: String!) {\n  irA(habitacion: $habitacion) {\n    ruta llego habitacion\n    ${PASOS_GQL}\n  }\n}`,
      resultado: (d) => ({ viaje: d.irA, pasos: d.irA.pasos })
    }
  },
  {
    id: 'detener',
    nombre: 'Detener',
    descripcion: 'Detiene el carrito de inmediato.',
    campos: [],
    async rest() {
      const { registro, respuestas } = await rest([() => ({ metodo: 'POST', ruta: '/carrito/mover', cuerpo: { accion: 'detener' } })])
      return { registro, crudo: respuestas, resultado: { pasos: unirPasos(respuestas[0]) } }
    },
    graphql: {
      query: 'mutation Detener {\n  detener { accion ms resultado }\n}',
      resultado: (d) => ({ pasos: [d.detener] })
    }
  }
]

// Variables GraphQL a partir de los valores del formulario (solo los campos de la operación)
export function variablesDe(operacion, valores) {
  return Object.fromEntries(operacion.campos.map((c) => [c.nombre, valores[c.nombre]]))
}

const QUERY_INTERPRETAR =
  'query Interpretar($mensaje: String!, $operacion: String) {\n' +
  '  interpretar(mensaje: $mensaje, operacion: $operacion) { operacion valores explicacion interpretacion modelo }\n}'

// Lenguaje natural → { operacion, valores, explicacion, interpretacion, modelo }, más la petición hecha.
// operacion: la que está abierta en la página, o null para que la IA la elija. No ejecuta nada.
export async function interpretar(mensaje, operacion, protocolo) {
  if (protocolo === 'rest') {
    const cuerpo = { mensaje, operacion }
    const { data } = await api.post('/carrito/interpretar', cuerpo, { timeout: 60000 })
    return { interpretacion: data, registro: [{ metodo: 'POST', ruta: '/carrito/interpretar', cuerpo }] }
  }
  const variables = { mensaje, operacion }
  const respuesta = await gql(QUERY_INTERPRETAR, variables)
  const i = respuesta.data.interpretar
  return {
    interpretacion: { ...i, valores: JSON.parse(i.valores) },
    registro: [{ metodo: 'POST', ruta: '/graphql', cuerpo: { query: QUERY_INTERPRETAR, variables } }]
  }
}

export async function ejecutar(operacion, valores, protocolo, alAvanzar) {
  const inicio = performance.now()
  if (protocolo === 'rest') {
    const r = await operacion.rest(valores, alAvanzar)
    return { ...r, ms: Math.round(performance.now() - inicio) }
  }
  if (operacion.graphql.ejecutar) {
    const r = await operacion.graphql.ejecutar(variablesDe(operacion, valores), alAvanzar)
    return { ...r, ms: Math.round(performance.now() - inicio) }
  }
  const variables = variablesDe(operacion, valores)
  const respuesta = await gql(operacion.graphql.query, variables)
  return {
    registro: [{ metodo: 'POST', ruta: '/graphql', cuerpo: { query: operacion.graphql.query, variables } }],
    crudo: respuesta,
    resultado: operacion.graphql.resultado(respuesta.data),
    ms: Math.round(performance.now() - inicio)
  }
}
