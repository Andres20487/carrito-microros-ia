// Diapositiva 10: index.js une el esquema y los resolvers. El PDF instala apollo-server-express;
// Apollo Server 5 ya trae su propio servidor HTTP (startStandaloneServer).
const { ApolloServer } = require('@apollo/server')
const { startStandaloneServer } = require('@apollo/server/standalone')
const typeDefs = require('./schema')
const resolvers = require('./resolver')

const PUERTO = 4004

const server = new ApolloServer({ typeDefs, resolvers })

if (require.main === module) {
  startStandaloneServer(server, { listen: { port: PUERTO } }).then(({ url }) => console.log(`🚀 Servidor listo en ${url}`))
}

module.exports = { server }
