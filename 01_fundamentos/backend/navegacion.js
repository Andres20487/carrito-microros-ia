// Lógica de navegación: plano de la casa, cálculo de rutas e interpretación de mensajes
const openrouter = require('./openrouter')

// Plano por defecto. La Sala (4) es el pasillo central; el Garaje (3) solo conecta con la Cocina (1).
//
//   [3 Garaje] — [1 Cocina] — [4 Sala] — [5 Habitación]
//                                 |
//                             [2 Baño]
const HABITACIONES_BASE = [
  { numero: 1, nombre: 'Cocina', conexiones: [3, 4] },
  { numero: 2, nombre: 'Baño', conexiones: [4] },
  { numero: 3, nombre: 'Garaje', conexiones: [1] },
  { numero: 4, nombre: 'Sala', conexiones: [1, 2, 5] },
  { numero: 5, nombre: 'Habitación', conexiones: [4] }
]

const NUMEROS_VALIDOS = HABITACIONES_BASE.map((h) => h.numero)

// Búsqueda en anchura (BFS): devuelve la ruta con menos pasos, o null si no hay camino
function rutaMasCorta(habitaciones, origen, destino) {
  const vecinos = new Map(habitaciones.map((h) => [h.numero, h.conexiones]))
  const previo = new Map([[origen, null]])
  const cola = [origen]

  while (cola.length) {
    const actual = cola.shift()
    if (actual === destino) {
      const ruta = []
      for (let paso = destino; paso != null; paso = previo.get(paso)) ruta.unshift(paso)
      return ruta
    }
    for (const siguiente of vecinos.get(actual) || []) {
      if (!previo.has(siguiente)) {
        previo.set(siguiente, actual)
        cola.push(siguiente)
      }
    }
  }
  return null
}

// ---------- Interpretación del mensaje ----------

const normalizar = (texto) =>
  texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')

const ALIAS = {
  1: ['cocina'],
  2: ['bano', 'banio', 'sanitario', 'aseo'],
  3: ['garaje', 'garage', 'cochera', 'parqueadero'],
  4: ['sala', 'living', 'salon'],
  5: ['habitacion', 'cuarto', 'dormitorio', 'recamara', 'alcoba', 'pieza']
}

// Actividades que el usuario puede decir en vez del nombre de la habitación ("quiero dormir" → Habitación).
// Son raíces que deben empezar palabra ("cepill" cubre cepillar/cepillarme); con "\\b" al final deben ser la palabra completa.
const ACTIVIDADES = {
  1: ['cocinar', 'comer', 'desayun', 'almorz', 'cenar', 'hambre', 'sed\\b', 'tomar agua', 'nevera', 'lavar los platos', 'cafe\\b'],
  2: ['cepill', 'diente', 'duch', 'banar', 'orinar', 'hacer pipi', 'lavarme', 'afeitar', 'peinar', 'maquill', 'inodoro'],
  3: ['carro', 'coche', 'auto\\b', 'manejar', 'conducir', 'moto\\b', 'bicicleta', 'herramienta'],
  4: ['televis', 'tele\\b', 'tv\\b', 'pelicula', 'sofa', 'sentarme', 'visita', 'descansar un rato', 'jugar videojuegos'],
  5: ['dormir', 'acostar', 'siesta', 'cama\\b', 'vestir', 'cambiarme de ropa', 'descansar', 'sueno']
}

// Busca una actividad conocida y devuelve su habitación; la frase más larga gana ("descansar un rato" antes que "descansar")
function destinoPorActividad(texto) {
  let mejor = null
  for (const [numero, frases] of Object.entries(ACTIVIDADES)) {
    for (const frase of frases) {
      if (new RegExp(`\\b${frase}`).test(texto) && (!mejor || frase.length > mejor.frase.length)) {
        mejor = { numero: Number(numero), frase }
      }
    }
  }
  return mejor ? mejor.numero : null
}

// "Me voy", "ya me voy de la casa", "chao"... El usuario sale de la casa (no va a ninguna habitación)
const DESPEDIDAS = [
  /^(bueno,?\s+|bien,?\s+)?(ya\s+)?me\s+voy(\s+ya)?$/,
  /\b(me\s+voy|salgo|me\s+fui)\s+(de\s+(la\s+)?casa|a\s+la\s+calle|para\s+afuera)\b/,
  /\bme\s+voy\s+(al|a\s+la|a|para\s+el|para\s+la)\s+(trabajo|oficina|universidad|u|colegio|tienda|mercado|supermercado)\b/,
  /^(adios|chao|chau|hasta\s+luego|hasta\s+manana|nos\s+vemos)\b/
]

// Es despedida solo si además no menciona una habitación o actividad ("me voy a cepillar los dientes" no lo es)
function esDespedida(mensaje) {
  const texto = normalizar(mensaje).replace(/[.,!¡?¿]+\s*$/, '').trim()
  return DESPEDIDAS.some((re) => re.test(texto)) && interpretarLocal(mensaje).destino == null
}

const MARCAS_ORIGEN = /(estoy|estamos|esta|desde|salgo|sali|parto|vengo|del?)\s*(en\s*)?(el|la|los|las)?\s*$/
const MARCAS_DESTINO = /(\ba|\bal|hacia|hasta|ir|voy|vamos|llegar|llevame|para)\s*(a\s*)?(el|la|los|las)?\s*$/

// Intérprete sin IA: busca habitaciones por nombre o número y decide origen/destino por las palabras previas
function interpretarLocal(mensaje) {
  const texto = normalizar(mensaje)
  const menciones = []

  for (const [numero, palabras] of Object.entries(ALIAS)) {
    for (const palabra of palabras) {
      for (const m of texto.matchAll(new RegExp(`\\b${palabra}\\b`, 'g'))) {
        menciones.push({ numero: Number(numero), pos: m.index })
      }
    }
  }
  for (const m of texto.matchAll(/\b([1-5])\b/g)) {
    menciones.push({ numero: Number(m[1]), pos: m.index })
  }
  menciones.sort((a, b) => a.pos - b.pos)

  let origen = null
  let destino = null
  let destinoExplicito = false
  for (const { numero, pos } of menciones) {
    const antes = texto.slice(Math.max(0, pos - 25), pos)
    if (MARCAS_DESTINO.test(antes) && destino == null) {
      destino = numero
      destinoExplicito = true
    } else if (MARCAS_ORIGEN.test(antes) && origen == null) origen = numero
  }

  // Si las marcas no bastaron, se asume el orden "origen ... destino"
  const sinAsignar = menciones.map((m) => m.numero).filter((n) => n !== origen && n !== destino)
  if (menciones.length === 1 && destino == null && origen == null) destino = menciones[0].numero
  else {
    if (origen == null && sinAsignar.length > 1) origen = sinAsignar.shift()
    if (destino == null && sinAsignar.length) destino = sinAsignar.pop()
  }

  // "Estoy en la sala y quiero dormir": la habitación nombrada es el origen y la actividad da el destino.
  // Si el destino se dijo explícitamente ("voy a la sala a ver tele"), se respeta.
  const porActividad = destinoExplicito ? null : destinoPorActividad(texto)
  if (porActividad != null) {
    if (origen == null && destino != null && destino !== porActividad) origen = destino
    destino = porActividad
  }

  return { origen, destino }
}

const numeroValido = (n) => (NUMEROS_VALIDOS.includes(Number(n)) ? Number(n) : null)

// Intérprete con IA (OpenRouter): solo extrae origen y destino; la ruta siempre la calcula el BFS
async function interpretarConIA(mensaje, habitaciones, ubicacionRobot) {
  const lista = habitaciones.map((h) => `${h.numero} = ${h.nombre}`).join(', ')
  const { contenido, modelo } = await openrouter.completar(
    [
      {
        role: 'system',
        content:
          'Eres el módulo de comprensión de lenguaje de un robot doméstico. ' +
          `Las habitaciones de la casa son: ${lista}. ` +
          (ubicacionRobot != null ? `El robot está ahora en la habitación ${ubicacionRobot}. ` : '') +
          'Del mensaje del usuario extrae el número de la habitación de ORIGEN (donde dice que está o desde donde sale) ' +
          'y el de DESTINO (a donde quiere ir). ' +
          'Si en vez de nombrar la habitación describe lo que va a hacer, deduce el destino por la actividad: ' +
          'dormir, acostarse o vestirse → Habitación; cepillarse los dientes, ducharse o ir al sanitario → Baño; ' +
          'ver televisión o sentarse en el sofá → Sala; cocinar o comer → Cocina; sacar el carro → Garaje. ' +
          'Si no menciona el origen usa null. Si no hay destino usa null. ' +
          'Responde ÚNICAMENTE con JSON, sin texto extra: {"origen": número o null, "destino": número o null}'
      },
      { role: 'user', content: mensaje }
    ],
    { temperatura: 0 }
  )

  const json = contenido.match(/\{[\s\S]*\}/)
  if (!json) throw new Error(`Respuesta de IA sin JSON: ${contenido}`)
  const datos = JSON.parse(json[0])
  return { origen: numeroValido(datos.origen), destino: numeroValido(datos.destino), modelo }
}

// Usa la IA si está configurada; si falla, recurre al intérprete local
async function interpretar(mensaje, habitaciones, ubicacionRobot) {
  if (openrouter.estaConfigurado()) {
    try {
      const r = await interpretarConIA(mensaje, habitaciones, ubicacionRobot)
      return { ...r, interpretacion: 'ia' }
    } catch (err) {
      console.warn('Fallo la IA, se usa el intérprete local:', err.message)
    }
  }
  return { ...interpretarLocal(mensaje), interpretacion: 'local', modelo: null }
}

module.exports = { HABITACIONES_BASE, NUMEROS_VALIDOS, rutaMasCorta, interpretar, interpretarLocal, esDespedida }
