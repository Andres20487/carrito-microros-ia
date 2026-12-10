// Capa GraphQL sobre la API REST del proyecto (01_fundamentos/backend): robots, plano de la casa y carrito.
// En REST, los recorridos traen números de habitación; aquí son objetos Habitacion que se pueden
// seguir consultando (destino { nombre conexiones { nombre } }), que es la ventaja de un grafo.
const typeDefs = `#graphql
  type Habitacion {
    numero: Int!
    nombre: String!
    "Habitaciones a las que se puede pasar directamente"
    conexiones: [Habitacion!]!
  }

  type Robot {
    id: ID!
    nombre: String!
    codigo: String!
    modelo: String
    ubicacion: Habitacion
    "Últimos recorridos, del más reciente al más antiguo"
    recorridos(limite: Int = 10): [Recorrido!]!
  }

  "Lo que mostró el ESP32-CAM con sus LEDs al llegar al destino"
  type SenalEsp32 {
    letra: String
    descripcion: String
    estado: String
  }

  type Recorrido {
    id: ID!
    mensaje: String!
    origen: Habitacion
    destino: Habitacion
    ruta: [Habitacion!]!
    respuesta: String
    "ia o local"
    interpretacion: String
    esp32: SenalEsp32
    fecha: String
  }

  type EstadoCarrito {
    "El puente HTTP → ROS 2 responde"
    puente: Boolean!
    "El ESP32 del carrito está conectado al agente micro-ROS"
    conectado: Boolean!
  }

  enum AccionCarrito {
    adelante
    atras
    izquierda
    derecha
    detener
  }

  type PasoCarrito {
    accion: AccionCarrito!
    ms: Int!
    "ok, obstaculo, interrumpido, error, sin-respuesta o no-disponible"
    resultado: String
    detalle: String
  }

  type OrdenCarrito {
    pasos: [PasoCarrito!]!
    "ia, local o manual"
    interpretacion: String
    modeloIA: String
  }

  type Query {
    habitaciones: [Habitacion!]!
    habitacion(numero: Int!): Habitacion
    robots: [Robot!]!
    robot(id: ID!): Robot
    carrito: EstadoCarrito!
  }

  type Mutation {
    "El robot interpreta el mensaje y calcula la ruta (ej. 'estoy en la cocina y voy a la sala')"
    navegar(robotId: ID!, mensaje: String!): Recorrido!
    "Control manual: mueve el carrito un momento"
    moverCarrito(accion: AccionCarrito!): PasoCarrito!
    "Orden en lenguaje natural (ej. 'avanza 2 segundos y gira a la derecha')"
    ordenarCarrito(mensaje: String!): OrdenCarrito!
  }
`

module.exports = typeDefs
