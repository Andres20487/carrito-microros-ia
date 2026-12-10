const path = require('path')
require('dotenv').config({ path: path.join(__dirname, '..', 'atlas-credentials.env'), quiet: true })
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true })

const express = require('express')
const cors = require('cors')
const mongoose = require('mongoose')
const openrouter = require('./openrouter')
const flask = require('./flask')
const esp32 = require('./esp32')
const carrito = require('./carrito')
const vision = require('./vision')
const busqueda = require('./busqueda')
const omnivla = require('./omnivla')
const operaciones = require('./operaciones')
const simulador = require('./simulador')
const { HABITACIONES_BASE, NUMEROS_VALIDOS, rutaMasCorta, interpretar, esDespedida } = require('./navegacion')

const PORT = process.env.PORT || 3000
const DB_NAME = process.env.MONGODB_DB || 'casa_robots'

// ---------- Modelos ----------

const habitacionSchema = new mongoose.Schema({
  numero: { type: Number, required: true, unique: true, enum: NUMEROS_VALIDOS },
  nombre: { type: String, required: true, trim: true },
  conexiones: [{ type: Number, enum: NUMEROS_VALIDOS }]
})
const Habitacion = mongoose.model('Habitacion', habitacionSchema, 'habitaciones')

const robotSchema = new mongoose.Schema(
  {
    nombre: { type: String, required: [true, 'El nombre es obligatorio'], trim: true, maxlength: 60 },
    codigo: {
      type: String,
      required: [true, 'El código es obligatorio'],
      trim: true,
      uppercase: true,
      unique: true,
      maxlength: 30
    },
    modelo: { type: String, trim: true, maxlength: 60 },
    ubicacion: {
      type: Number,
      required: [true, 'La ubicación es obligatoria'],
      enum: { values: NUMEROS_VALIDOS, message: 'La ubicación debe ser una habitación del 1 al 5' },
      default: 4
    }
  },
  { timestamps: true }
)
const Robot = mongoose.model('Robot', robotSchema, 'robots')

const recorridoSchema = new mongoose.Schema(
  {
    robot: { type: mongoose.Schema.Types.ObjectId, ref: 'Robot', required: true, index: true },
    mensaje: { type: String, required: true, maxlength: 500 },
    origen: { type: Number, enum: NUMEROS_VALIDOS, required: true },
    destino: { type: Number, enum: NUMEROS_VALIDOS, required: true },
    ruta: [{ type: Number, enum: NUMEROS_VALIDOS }],
    respuesta: String,
    interpretacion: { type: String, enum: ['ia', 'local'] },
    modeloIA: String,
    // Señal enviada al ESP32-CAM para indicar el destino
    esp32: {
      letra: String,
      descripcion: String,
      estado: { type: String, enum: ['confirmado', 'sin-confirmar', 'no-disponible'] }
    },
    // true cuando el servicio Flask confirmó que lo recibió
    enviadoAFlask: { type: Boolean, default: false, index: true }
  },
  { timestamps: true }
)
const Recorrido = mongoose.model('Recorrido', recorridoSchema, 'recorridos')

const contactoSchema = new mongoose.Schema(
  {
    nombre: { type: String, required: [true, 'El nombre es obligatorio'], trim: true, maxlength: 100 },
    email: {
      type: String,
      required: [true, 'El email es obligatorio'],
      trim: true,
      lowercase: true,
      match: [/^\S+@\S+\.\S+$/, 'El email no es válido']
    },
    mensaje: { type: String, trim: true, maxlength: [1000, 'El mensaje es demasiado largo'] }
  },
  { timestamps: true }
)
const Contacto = mongoose.model('Contacto', contactoSchema, 'contactos')

// ---------- Utilidades ----------

const app = express()
app.use(cors())
// 5 MB para las fotos de la cámara del carrito (llegan en base64)
app.use(express.json({ limit: '5mb' }))

// Rutas que usan MongoDB: sin conexión responden 503 de inmediato en vez de esperar. El carrito, la visión,
// OmniVLA y la IA no usan la base, así que siguen funcionando aunque Atlas no acepte la IP de la red.
const RUTAS_CON_BD = ['/api/habitaciones', '/api/robots', '/api/casa', '/api/contactos', '/api/flask']
app.use(RUTAS_CON_BD, (req, res, next) => {
  if (mongoose.connection.readyState === 1) return next()
  res.status(503).json({
    error: 'La base de datos (MongoDB Atlas) no está conectada. Revisa la red o agrega tu IP en Atlas → Network Access.'
  })
})

function responderError(res, err, mensajePorDefecto) {
  if (err.name === 'ValidationError') {
    const mensajes = Object.values(err.errors).map((e) => e.message)
    return res.status(400).json({ error: mensajes.join('. ') })
  }
  if (err.name === 'CastError') {
    return res.status(400).json({ error: `Valor no válido para ${err.path}` })
  }
  if (err.code === 11000) {
    return res.status(409).json({ error: 'Ya existe un robot con ese código' })
  }
  console.error(err)
  res.status(500).json({ error: mensajePorDefecto })
}

function validarId(req, res, next) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ error: 'Id no válido' })
  }
  next()
}

const camposRobot = ({ nombre, codigo, modelo, ubicacion }) => ({
  nombre,
  codigo,
  modelo,
  ubicacion: ubicacion === '' || ubicacion == null ? undefined : ubicacion
})

const obtenerHabitaciones = () => Habitacion.find().sort({ numero: 1 }).lean()

async function sembrarHabitaciones() {
  if ((await Habitacion.countDocuments()) === 0) {
    await Habitacion.insertMany(HABITACIONES_BASE)
    console.log('Plano de la casa creado con las 5 habitaciones por defecto')
  }
}

// ---------- Habitaciones (plano de la casa) ----------

app.get('/api/habitaciones', async (req, res) => {
  res.json(await obtenerHabitaciones())
})

// Reemplaza las conexiones del plano. Body: { conexiones: [[1, 4], [4, 5], ...] } (se recorren en ambos sentidos)
app.put('/api/habitaciones', async (req, res) => {
  const pares = Array.isArray(req.body.conexiones) ? req.body.conexiones : null
  if (!pares) return res.status(400).json({ error: 'Envía la lista de conexiones' })

  const vecinos = new Map(NUMEROS_VALIDOS.map((n) => [n, new Set()]))
  for (const par of pares) {
    const [a, b] = Array.isArray(par) ? par.map(Number) : []
    if (!vecinos.has(a) || !vecinos.has(b) || a === b) {
      return res.status(400).json({ error: `Conexión no válida: ${JSON.stringify(par)}` })
    }
    vecinos.get(a).add(b)
    vecinos.get(b).add(a)
  }

  await Habitacion.bulkWrite(
    [...vecinos].map(([numero, conjunto]) => ({
      updateOne: { filter: { numero }, update: { conexiones: [...conjunto].sort((x, y) => x - y) } }
    }))
  )
  res.json(await obtenerHabitaciones())
})

app.post('/api/habitaciones/restablecer', async (req, res) => {
  await Habitacion.deleteMany({})
  await Habitacion.insertMany(HABITACIONES_BASE)
  res.json(await obtenerHabitaciones())
})

// ---------- Robots (CRUD) ----------

app.get('/api/robots', async (req, res) => {
  res.json(await Robot.find().sort({ createdAt: -1 }))
})

app.get('/api/robots/:id', validarId, async (req, res) => {
  const robot = await Robot.findById(req.params.id)
  if (!robot) return res.status(404).json({ error: 'Robot no encontrado' })
  res.json(robot)
})

app.post('/api/robots', async (req, res) => {
  try {
    res.status(201).json(await Robot.create(camposRobot(req.body)))
  } catch (err) {
    responderError(res, err, 'Error al registrar el robot')
  }
})

app.put('/api/robots/:id', validarId, async (req, res) => {
  try {
    const robot = await Robot.findByIdAndUpdate(req.params.id, camposRobot(req.body), {
      new: true,
      runValidators: true
    })
    if (!robot) return res.status(404).json({ error: 'Robot no encontrado' })
    res.json(robot)
  } catch (err) {
    responderError(res, err, 'Error al actualizar el robot')
  }
})

app.delete('/api/robots/:id', validarId, async (req, res) => {
  const eliminado = await Robot.findByIdAndDelete(req.params.id)
  if (!eliminado) return res.status(404).json({ error: 'Robot no encontrado' })
  await Recorrido.deleteMany({ robot: eliminado._id })
  res.status(204).end()
})

// ---------- Navegación ----------

app.get('/api/robots/:id/recorridos', validarId, async (req, res) => {
  res.json(await Recorrido.find({ robot: req.params.id }).sort({ createdAt: -1 }).limit(50))
})

// El usuario le habla al robot ("estoy en el baño y voy a la habitación")
// y el robot responde con los números de las habitaciones por las que hay que pasar.
app.post('/api/robots/:id/navegar', validarId, async (req, res) => {
  const mensaje = typeof req.body.mensaje === 'string' ? req.body.mensaje.trim().slice(0, 500) : ''
  if (!mensaje) return res.status(400).json({ error: 'Escribe a dónde quieres ir' })

  const robot = await Robot.findById(req.params.id)
  if (!robot) return res.status(404).json({ error: 'Robot no encontrado' })

  const habitaciones = await obtenerHabitaciones()
  const nombre = (n) => habitaciones.find((h) => h.numero === n)?.nombre || `#${n}`

  const { origen: origenDicho, destino, interpretacion, modelo } = await interpretar(
    mensaje,
    habitaciones,
    robot.ubicacion
  )
  if (destino == null) {
    return res.status(422).json({
      error:
        'No entendí a qué habitación quieres ir. Dime el lugar o lo que vas a hacer. ' +
        'Ejemplos: "estoy en el baño y voy a la habitación", "quiero dormir"'
    })
  }

  // Si no dice dónde está, se parte de la ubicación actual del robot
  const origen = origenDicho ?? robot.ubicacion
  const ruta = rutaMasCorta(habitaciones, origen, destino)
  if (!ruta) {
    return res.status(422).json({
      error: `No hay camino de ${nombre(origen)} (${origen}) a ${nombre(destino)} (${destino}) con el plano actual`
    })
  }

  const respuesta =
    ruta.length === 1
      ? `Ya estás en ${nombre(destino)} (${destino}). No hace falta moverse.`
      : `Para ir de ${nombre(origen)} (${origen}) a ${nombre(destino)} (${destino}) pasa por: ${ruta.join(' → ')}`

  robot.ubicacion = destino
  await robot.save()

  // El ESP32-CAM indica el destino con sus LEDs; si no está conectado, el recorrido se guarda igual
  const senal = await esp32.indicarDestino(destino)

  const recorrido = await Recorrido.create({
    robot: robot._id,
    mensaje,
    origen,
    destino,
    ruta,
    respuesta,
    interpretacion,
    modeloIA: modelo,
    esp32: senal
  })

  // Se envía a Flask; si no responde, queda pendiente y se reintenta en segundo plano
  if (await flask.enviarRecorrido(recorrido, robot)) {
    recorrido.enviadoAFlask = true
    await recorrido.save()
  }

  res.json({ recorrido, robot })
})

// ---------- Asistente de la casa (sin robot) ----------

// El usuario dice qué va a hacer ("quiero dormir") y el ESP32 enciende el LED de esa habitación.
// Si se despide ("me voy"), se apagan todos los LEDs.
app.post('/api/casa/indicar', async (req, res) => {
  const mensaje = typeof req.body.mensaje === 'string' ? req.body.mensaje.trim().slice(0, 500) : ''
  if (!mensaje) return res.status(400).json({ error: 'Escribe qué vas a hacer' })

  if (esDespedida(mensaje)) {
    const senal = await esp32.apagarTodo()
    return res.json({ accion: 'apagar', destino: null, respuesta: 'Hasta luego. Apagué todas las luces.', esp32: senal })
  }

  const habitaciones = await obtenerHabitaciones()
  const { destino, interpretacion, modelo } = await interpretar(mensaje, habitaciones, null)
  if (destino == null) {
    return res.status(422).json({
      error: 'No entendí a qué habitación vas. Ejemplos: "quiero dormir", "me voy a cepillar los dientes", "me voy"'
    })
  }

  const nombre = habitaciones.find((h) => h.numero === destino)?.nombre || `#${destino}`
  const senal = await esp32.indicarDestino(destino)
  res.json({
    accion: 'indicar',
    destino,
    respuesta: `Vas a ${nombre} (${destino}).`,
    interpretacion,
    modeloIA: modelo,
    esp32: senal
  })
})

// ---------- Carrito (ESP32 WROOM-32 + L298N) ----------

app.get('/api/carrito/estado', async (req, res) => {
  res.json(await carrito.estado())
})

// Orden en lenguaje natural: "avanza 2 segundos y gira a la derecha"
app.post('/api/carrito/ordenar', async (req, res) => {
  const mensaje = typeof req.body.mensaje === 'string' ? req.body.mensaje.trim().slice(0, 500) : ''
  if (!mensaje) return res.status(400).json({ error: 'Escribe qué debe hacer el carrito' })

  const { pasos, interpretacion, modelo } = await carrito.interpretar(mensaje)
  if (!pasos.length) {
    return res.status(422).json({
      error: 'No entendí qué movimiento quieres. Ejemplos: "avanza", "gira a la derecha", "retrocede 2 segundos"'
    })
  }
  res.json({ pasos, resultados: await carrito.ejecutar(pasos), interpretacion, modeloIA: modelo })
})

// Botones de control manual. Body: { accion: 'adelante' | 'atras' | 'izquierda' | 'derecha' | 'detener' }
app.post('/api/carrito/mover', async (req, res) => {
  const paso = carrito.normalizarPaso({ accion: req.body.accion })
  if (!paso) return res.status(400).json({ error: `Acción no válida. Usa: ${carrito.ACCIONES.join(', ')}` })
  const resultado = await carrito.ejecutarPaso(paso)
  res.json({ pasos: [paso], resultados: [resultado], interpretacion: 'manual' })
})

// ---------- Carrito simulado (casa virtual) ----------

function conSimulador(accion) {
  return async (req, res) => {
    try {
      res.json(await accion(req))
    } catch (err) {
      if (!(err instanceof simulador.SimuladorError)) throw err
      res.status(503).json({ error: err.message })
    }
  }
}

app.get('/api/simulador/mundo', conSimulador(() => simulador.mundo()))
app.get('/api/simulador/estado', conSimulador(() => simulador.estado()))
app.post('/api/simulador/reiniciar', conSimulador((req) => simulador.reiniciar(req.body.habitacion)))
app.get('/api/simulador/stream', (req, res) => simulador.reenviarVideo(req, res))

// Ir a una habitación por el plano de la casa. Body: { habitacion: 1-5 o nombre }. Solo con el carrito simulado.
app.post(
  '/api/simulador/ir',
  conSimulador(async (req) => {
    if (!(await carrito.estado()).simulado) {
      throw new simulador.SimuladorError('Ir a una habitación solo funciona con el carrito simulado: el real no sabe dónde está')
    }
    return simulador.irAHabitacion(req.body.habitacion, {
      ejecutarPaso: carrito.ejecutarPaso,
      msPorGrado: carrito.MS_POR_GRADO,
      msPorMetro: carrito.MS_POR_METRO
    })
  })
)

// Lenguaje natural → operación de la página "API del carrito".
// Body: { mensaje, operacion? } → { operacion, valores, explicacion, interpretacion, modelo }. No ejecuta nada.
app.post('/api/carrito/interpretar', async (req, res) => {
  try {
    res.json(await operaciones.interpretar(req.body.mensaje, req.body.operacion || null))
  } catch (err) {
    if (!(err instanceof operaciones.InterpretacionError)) {
      console.error('Error al interpretar la operación:', err)
      return res.status(500).json({ error: 'No se pudo interpretar el mensaje' })
    }
    res.status(422).json({ error: err.message })
  }
})

// Foto de la cámara del carrito (kit ESP32-CAM): { imagen: data URL }
app.get('/api/carrito/camara/foto', async (req, res) => {
  try {
    const imagen = await carrito.foto()
    if (!imagen) return res.status(503).json({ error: 'El carrito con cámara no está conectado' })
    res.json({ imagen })
  } catch (err) {
    res.status(502).json({ error: `No se pudo tomar la foto del carrito: ${err.message}` })
  }
})

app.get('/api/carrito/vision/estado', async (req, res) => {
  res.json(await vision.estado())
})

// Visión: { imagen: data URL, objetivo?, mover? } → el modelo describe la escena, decide y (si mover) el carrito lo ejecuta
app.post('/api/carrito/ver', async (req, res) => {
  const objetivo = typeof req.body.objetivo === 'string' ? req.body.objetivo.trim().slice(0, 300) : ''
  try {
    const { descripcion, razon, pasos, llegue, modelo, segundos } = await vision.analizar(req.body.imagen, objetivo)
    const resultados = req.body.mover !== false && pasos.length ? await carrito.ejecutar(pasos) : []
    res.json({ descripcion, razon, pasos, llegue, resultados, movio: resultados.length > 0, modeloIA: modelo, segundos })
  } catch (err) {
    if (!(err instanceof vision.VisionError)) {
      console.error('Error en la visión del carrito:', err)
      return res.status(500).json({ error: 'No se pudo analizar la imagen' })
    }
    res.status(err.status).json({ error: err.message })
  }
})

// Búsqueda completa con una sola orden: { objetivo, intentos? } → 202 con la búsqueda en curso.
// Se consulta con GET /api/carrito/buscar/:id hasta que estado deje de ser "buscando"
// (llego, no_llego, detenida o error). Cada intento trae su foto, lo que vio la IA y los pasos.
const responderBusqueda = (fn) => async (req, res) => {
  try {
    res.status(req.method === 'POST' && !req.params.id ? 202 : 200).json(await fn(req))
  } catch (err) {
    if (!(err instanceof busqueda.BusquedaError)) {
      console.error('Error en la búsqueda:', err)
      return res.status(500).json({ error: 'No se pudo completar la búsqueda' })
    }
    res.status(err.status).json({ error: err.message })
  }
}
app.post('/api/carrito/buscar', responderBusqueda((req) => busqueda.iniciar(req.body)))
app.get('/api/carrito/buscar/:id', responderBusqueda((req) => busqueda.consultar(req.params.id)))
app.post('/api/carrito/buscar/:id/detener', responderBusqueda((req) => busqueda.detener(req.params.id)))

// ---------- OmniVLA (navegación con un modelo visión-lenguaje-acción) ----------

app.get('/api/omnivla/estado', async (req, res) => {
  res.json(await omnivla.estado())
})

// { imagen, modo, instruccion?, imagenObjetivo?, adelante?, izquierda?, reiniciar?, mover? }
// → trayectoria de OmniVLA, pasos del carrito y (si mover) resultados de ejecutarlos
app.post('/api/omnivla/navegar', async (req, res) => {
  const { imagen, modo, imagenObjetivo, adelante, izquierda, reiniciar, mover } = req.body
  const instruccion = typeof req.body.instruccion === 'string' ? req.body.instruccion.slice(0, 300) : ''
  try {
    const plan = await omnivla.navegar({ imagen, modo, instruccion, imagenObjetivo, adelante, izquierda, reiniciar })
    const resultados = mover !== false && plan.pasos.length ? await carrito.ejecutar(plan.pasos) : []
    res.json({ ...plan, resultados, movio: resultados.length > 0 })
  } catch (err) {
    if (!(err instanceof omnivla.OmniVlaError)) {
      console.error('Error en OmniVLA:', err)
      return res.status(500).json({ error: 'No se pudo calcular la trayectoria' })
    }
    res.status(err.status).json({ error: err.message })
  }
})

app.post('/api/omnivla/reiniciar', async (req, res) => {
  await omnivla.reiniciar()
  res.json({ historial: 0 })
})

// Reenvía a Flask los recorridos que quedaron pendientes (p. ej. porque Flask estaba apagado)
async function reenviarPendientesAFlask() {
  const pendientes = await Recorrido.find({ enviadoAFlask: { $ne: true } }).sort({ createdAt: 1 }).limit(100).populate('robot')
  let enviados = 0
  for (const recorrido of pendientes) {
    // Si el robot fue eliminado ya no hay datos que enviar
    if (!recorrido.robot) continue
    if (!(await flask.enviarRecorrido(recorrido, recorrido.robot))) break
    await Recorrido.updateOne({ _id: recorrido._id }, { enviadoAFlask: true })
    enviados++
  }
  if (enviados) console.log(`Reenviados a Flask ${enviados} recorridos pendientes`)
  return { enviados, pendientes: await Recorrido.countDocuments({ enviadoAFlask: { $ne: true } }) }
}

app.post('/api/flask/sincronizar', async (req, res) => {
  res.json(await reenviarPendientesAFlask())
})

// ---------- Contacto ----------

app.post('/api/contactos', async (req, res) => {
  try {
    const { nombre, email, mensaje } = req.body
    res.status(201).json(await Contacto.create({ nombre, email, mensaje }))
  } catch (err) {
    responderError(res, err, 'Error al enviar el mensaje')
  }
})

// ---------- IA ----------

app.get('/api/ia/estado', (req, res) => {
  res.json({ configurado: openrouter.estaConfigurado(), modelo: openrouter.modelo() })
})

// Si Atlas no responde (p. ej. no acepta la IP de esta red), el servidor arranca igual y reintenta
const REINTENTO_BD_MS = 30000
async function conectarBaseDeDatos() {
  try {
    await mongoose.connect(process.env.MONGODB_URI, { dbName: DB_NAME })
    console.log(`Conectado a MongoDB (base de datos: ${DB_NAME})`)
    await sembrarHabitaciones()
  } catch (err) {
    console.warn(
      `MongoDB no disponible: ${err.message}\n` +
        `  Robots, plano y contacto quedan desactivados; el carrito funciona igual. Reintento en ${REINTENTO_BD_MS / 1000} s.`
    )
    setTimeout(conectarBaseDeDatos, REINTENTO_BD_MS)
  }
}

async function main() {
  if (process.env.MONGODB_URI) {
    conectarBaseDeDatos()
  } else {
    console.warn('Falta MONGODB_URI en atlas-credentials.env: robots, plano y contacto quedan desactivados')
  }
  console.log(
    openrouter.estaConfigurado()
      ? `OpenRouter listo (modelo: ${openrouter.modelo()})`
      : 'OpenRouter sin configurar: se usará el intérprete local'
  )
  console.log(`Los recorridos se envían a Flask en ${flask.FLASK_URL()}`)
  console.log(`Los destinos se envían al ESP32 por el puente en ${esp32.ESP32_URL()}`)
  setInterval(() => {
    if (mongoose.connection.readyState !== 1) return
    reenviarPendientesAFlask().catch((err) => console.warn('Sincronización con Flask:', err.message))
  }, 30000)
  app.listen(PORT, () => console.log(`API escuchando en http://localhost:${PORT}`))
}

main().catch((err) => {
  console.error('No se pudo iniciar el servidor:', err.message)
  process.exit(1)
})
