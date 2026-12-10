// GraphQL de la casa: una sola consulta trae robots, ubicación, recorridos y estado del carrito,
// que en REST serían varias peticiones. Necesita el backend de 01_fundamentos corriendo (puerto 3000).
const { ApolloServer } = require('@apollo/server')
const { startStandaloneServer } = require('@apollo/server/standalone')
const typeDefs = require('./schema')
const resolvers = require('./resolvers')
const { BACKEND_URL } = require('./api')

const PUERTO = 4005

const server = new ApolloServer({ typeDefs, resolvers })

if (require.main === module) {
  startStandaloneServer(server, {
    listen: { port: PUERTO },
    // Cada petición tiene su propio contexto (ahí se guarda el plano consultado)
    context: async () => ({})
  }).then(({ url }) => console.log(`🚀 GraphQL de la casa en ${url} (usa la API REST de ${BACKEND_URL()})`))
}

module.exports = { server }
