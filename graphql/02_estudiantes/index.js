// Diapositiva 4: estudiantes con Apollo Server.
// El PDF solo expone "nombre"; aquí el esquema describe todos los datos (dirección, notas, carné),
// agrega la consulta de un estudiante por id y un campo calculado: el promedio.
const { ApolloServer } = require('@apollo/server')
const { startStandaloneServer } = require('@apollo/server/standalone')

const PUERTO = 4001

const typeDefs = `#graphql
  type Direccion {
    pais: String
    ciudad: String
    numeroDireccion: String
  }

  type InformeNotas {
    nota1: Float
    nota2: Float
    nota3: Float
    "Calculado por el servidor: no está en los datos"
    promedio: Float
  }

  type Carnet {
    foto: String
    grado: String
    ie: String
  }

  type Estudiante {
    id: ID!
    nombre: String!
    apellido: String
    email: String
    direccion: Direccion
    informeNotas: InformeNotas
    carnet: Carnet
  }

  type Query {
    estudiantes: [Estudiante!]!
    estudiante(id: ID!): Estudiante
  }
`

// Datos del PDF (las notas vienen como texto)
const estudiantes = [
  {
    id: '61984310313fe92b560c453e',
    nombre: 'Diegor',
    apellido: 'Rios',
    email: 'Josue1@unal.edu.co',
    direccion: { pais: 'Colombia', ciudad: 'Abejorral', numeroDireccion: '14-78' },
    informeNotas: { nota1: '5', nota2: '4', nota3: '5' },
    carnet: { foto: 'foto', grado: '10', ie: 'Industrial' }
  },
  {
    id: '619c3be28047776ab5118588',
    nombre: 'Josue',
    apellido: 'Rios',
    email: 'andres@unal.edu.co',
    direccion: { pais: 'Colombia', ciudad: 'Bogota', numeroDireccion: '14-78' },
    informeNotas: { nota1: '5', nota2: '4', nota3: '5' },
    carnet: { foto: 'foto', grado: '10', ie: 'Industrial' }
  }
]

const resolvers = {
  Query: {
    estudiantes: () => estudiantes,
    estudiante: (_, { id }) => estudiantes.find((e) => e.id === id) ?? null
  },
  // Resolvers de campo: convierten las notas a número y calculan el promedio
  InformeNotas: {
    nota1: (notas) => Number(notas.nota1),
    nota2: (notas) => Number(notas.nota2),
    nota3: (notas) => Number(notas.nota3),
    promedio: ({ nota1, nota2, nota3 }) => Math.round(((Number(nota1) + Number(nota2) + Number(nota3)) / 3) * 100) / 100
  }
}

const server = new ApolloServer({ typeDefs, resolvers })

if (require.main === module) {
  startStandaloneServer(server, { listen: { port: PUERTO } }).then(({ url }) => console.log(`🚀 Servidor listo en ${url}`))
}

module.exports = { server, estudiantes }
