// GraphQL del carrito: todas las operaciones del carrito (movimiento, órdenes con IA, cámara,
// visión con VML y OmniVLA) en un solo esquema, más suscripciones para ver los cambios en vivo.
// Es una capa sobre la API REST del backend (01_fundamentos), igual que 06_casa.
const typeDefs = `#graphql
  enum Accion {
    adelante
    atras
    izquierda
    derecha
    detener
  }

  "Modos de meta de OmniVLA que no necesitan una foto del destino"
  enum ModoMeta {
    lenguaje
    posicion
    lenguaje_posicion
  }

  type Camara {
    "Video MJPEG en vivo (para una etiqueta img)"
    stream: String!
    "Foto actual como data URL JPEG. Solo se toma si la consulta pide este campo."
    foto: String!
  }

  type Carrito {
    "El puente HTTP → ROS 2 responde"
    puente: Boolean!
    "El carrito está conectado al agente micro-ROS"
    conectado: Boolean!
    "Es el carrito simulado (iniciar_agente.ps1 -Simulado), no el real"
    simulado: Boolean!
    "Motivo del último reinicio: encendido, bajo-voltaje, watchdog..."
    reinicio: String
    "null si el carrito no tiene cámara o no está conectado"
    camara: Camara
  }

  type Servicio {
    nombre: String!
    disponible: Boolean!
    detalle: String
  }

  type Paso {
    accion: Accion!
    ms: Int!
    "ok, obstaculo, interrumpido, error, sin-respuesta o no-disponible; null si no se movió"
    resultado: String
    detalle: String
  }

  type Orden {
    pasos: [Paso!]!
    "ia, local o manual"
    interpretacion: String
    modeloIA: String
  }

  type Vision {
    descripcion: String
    razon: String
    "La IA considera que ya llegó al objetivo"
    llegue: Boolean!
    pasos: [Paso!]!
    modeloIA: String
    segundos: Float
    "La foto que analizó (data URL)"
    foto: String!
  }

  "Punto de la trayectoria de OmniVLA, en metros relativos al carrito"
  type Punto {
    adelante: Float!
    izquierda: Float!
    giro: Float!
  }

  type Trayectoria {
    puntos: [Punto!]!
    "Índice del punto hacia el que se movió el carrito"
    objetivo: Int!
    pasos: [Paso!]!
    "Instrucción traducida al inglés que recibió el modelo"
    instruccionIngles: String
    segundos: Float
    historial: Int
    foto: String!
  }

  "Un intento de la búsqueda: lo que vio la IA y cómo se movió"
  type Intento {
    numero: Int!
    "La foto que analizó (data URL)"
    foto: String!
    descripcion: String
    razon: String
    llegue: Boolean!
    "true si este intento solo confirmaba una llegada anterior (sin moverse)"
    confirmacion: Boolean!
    nota: String
    modelo: String
    segundos: Float
    pasos: [Paso!]!
  }

  "Distancia real al objeto, medida en el mapa del carrito simulado"
  type Verificacion {
    objeto: String!
    metros: Float!
  }

  "Búsqueda completa de un objeto: corre en segundo plano hasta llegar (confirmado con una segunda foto)"
  type Busqueda {
    id: ID!
    objetivo: String!
    "buscando, llego, no_llego, detenida o error"
    estado: String!
    mensaje: String
    maxIntentos: Int!
    intentos: [Intento!]!
    "Solo con el carrito simulado"
    verificacion: Verificacion
    inicio: String!
    fin: String
  }

  "Viaje a una habitación de la casa virtual"
  type Viaje {
    "Habitaciones por las que pasó, en orden (ej. Sala, Cocina, Garaje)"
    ruta: [String!]!
    llego: Boolean!
    "Habitación donde quedó"
    habitacion: String
    pasos: [Paso!]!
  }

  type Evento {
    "inicio, fin o error"
    tipo: String!
    operacion: String!
    detalle: String
    fecha: String!
  }

  "Lo que entendió la IA de un pedido en lenguaje natural (no ejecuta nada)"
  type Interpretacion {
    "estado, servicios, foto, mover, ordenar, mirar, buscar, ir, omnivla o detener"
    operacion: String!
    "Valores de los campos de la operación, como texto JSON (cada operación tiene campos distintos)"
    valores: String!
    explicacion: String
    "ia o local"
    interpretacion: String!
    modelo: String
  }

  type Query {
    carrito: Carrito!
    "Estado de cada servicio que usa el carrito"
    servicios: [Servicio!]!
    "Traduce un pedido en lenguaje natural a una operación. Con operacion, solo llena los campos de esa operación."
    interpretar(mensaje: String!, operacion: String): Interpretacion!
    "Avance de una búsqueda iniciada con la mutación buscar (null si no existe)"
    busqueda(id: ID!): Busqueda
  }

  type Mutation {
    "Control manual: mueve el carrito un momento"
    mover(accion: Accion!): Paso!
    detener: Paso!
    "Orden en lenguaje natural (ej. 'avanza 1 segundo y gira a la derecha')"
    ordenar(mensaje: String!): Orden!
    "Toma una foto con la cámara del carrito; la IA (VML) describe la escena y decide el movimiento"
    mirar(objetivo: String, mover: Boolean = true): Vision!
    "Busca un objeto y va hasta él con una sola orden. Responde enseguida; el avance se consulta con busqueda(id)"
    buscar(objetivo: String!, intentos: Int = 10): Busqueda!
    detenerBusqueda(id: ID!): Busqueda!
    "Va a una habitación (cocina, baño, garaje, sala, habitación) siguiendo el plano. Solo el carrito simulado."
    irA(habitacion: String!): Viaje!
    "Toma una foto y OmniVLA calcula la trayectoria; el carrito avanza un tramo"
    navegarOmniVla(
      modo: ModoMeta!
      instruccion: String
      adelante: Float = 0
      izquierda: Float = 0
      mover: Boolean = true
      reiniciar: Boolean = false
    ): Trayectoria!
  }

  type Subscription {
    "Se emite cuando cambia el estado del carrito (se conecta, se desconecta, se reinicia...)"
    carritoCambio: Carrito!
    "Cada operación que alguien ejecuta, desde cualquier pantalla"
    actividad: Evento!
  }
`

module.exports = typeDefs
