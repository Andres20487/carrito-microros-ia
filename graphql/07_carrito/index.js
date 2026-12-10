// GraphQL del carrito con consultas, mutaciones y suscripciones (WebSocket, protocolo graphql-ws).
// Necesita el backend de 01_fundamentos (puerto 3000). Sin el carrito real, usa iniciar_agente.ps1 -Simulado.
// startStandaloneServer no admite WebSocket, por eso aquí Apollo va montado sobre Express y un servidor http propio.
const http = require('http')
const express = require('express')
const cors = require('cors')
const { WebSocketServer } = require('ws')
const { useServer } = require('graphql-ws/use/ws')
const { ApolloServer } = require('@apollo/server')
const { expressMiddleware } = require('@as-integrations/express5')
const { ApolloServerPluginDrainHttpServer } = require('@apollo/server/plugin/drainHttpServer')
const { makeExecutableSchema } = require('@graphql-tools/schema')
const typeDefs = require('./schema')
const { resolvers, vigilarCarrito } = require('./resolvers')
const { BACKEND_URL } = require('../06_casa/api')

const PUERTO = 4006

const schema = makeExecutableSchema({ typeDefs, resolvers })

async function iniciar(puerto = PUERTO) {
  const app = express()
  const servidorHttp = http.createServer(app)

  // Suscripciones por WebSocket en la misma ruta /graphql
  const servidorWs = new WebSocketServer({ server: servidorHttp, path: '/graphql' })
  const limpiezaWs = useServer({ schema }, servidorWs)

  const server = new ApolloServer({
    schema,
    plugins: [
      ApolloServerPluginDrainHttpServer({ httpServer: servidorHttp }),
      { async serverWillStart() { return { async drainServer() { await limpiezaWs.dispose() } } } }
    ]
  })
  await server.start()

  // Las fotos viajan en base64 dentro de las respuestas: hace falta un límite mayor que el de por defecto
  app.use('/graphql', cors(), express.json({ limit: '10mb' }), expressMiddleware(server, { context: async () => ({}) }))

  await new Promise((resolve) => servidorHttp.listen(puerto, resolve))
  const vigilancia = vigilarCarrito()
  return {
    url: `http://localhost:${puerto}/graphql`,
    cerrar: async () => {
      clearInterval(vigilancia)
      // Sin esto, el cierre espera a que expiren las conexiones keep-alive abiertas
      servidorHttp.closeAllConnections()
      await server.stop()
    }
  }
}

if (require.main === module) {
  iniciar().then(({ url }) => {
    console.log(`🚀 GraphQL del carrito en ${url} (consultas, mutaciones y suscripciones)`)
    console.log(`   Usa la API REST de ${BACKEND_URL()}`)
  })
}

module.exports = { schema, iniciar }
