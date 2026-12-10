// Diapositiva 3: el GraphQL más básico, con Express y buildSchema.
// El PDF usa express-graphql, que ya no se mantiene; graphql-http es su reemplazo oficial.
// GraphiQL (el editor del navegador) ya no viene incluido, así que se sirve desde un CDN.
const express = require('express')
const { createHandler } = require('graphql-http/lib/use/express')
const { buildSchema } = require('graphql')

const PUERTO = 4000

// Esquema escrito en el lenguaje de GraphQL
const schema = buildSchema(`
  type Query {
    hello: String
  }
`)

// Un resolver por cada campo de Query
const root = {
  hello: () => 'Hello world!'
}

const GRAPHIQL = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>GraphiQL</title>
    <link rel="stylesheet" href="https://unpkg.com/graphiql@3.8.3/graphiql.min.css" />
  </head>
  <body style="margin: 0">
    <div id="graphiql" style="height: 100vh"></div>
    <script crossorigin src="https://unpkg.com/react@18.3.1/umd/react.production.min.js"></script>
    <script crossorigin src="https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js"></script>
    <script crossorigin src="https://unpkg.com/graphiql@3.8.3/graphiql.min.js"></script>
    <script>
      const fetcher = GraphiQL.createFetcher({ url: '/graphql' })
      ReactDOM.createRoot(document.getElementById('graphiql')).render(
        React.createElement(GraphiQL, { fetcher, defaultQuery: '{\\n  hello\\n}\\n' })
      )
    </script>
  </body>
</html>`

const app = express()
// Al abrir /graphql en el navegador se muestra GraphiQL; las consultas van a la misma ruta
app.get('/graphql', (req, res, next) => (req.accepts(['json', 'html']) === 'html' ? res.type('html').send(GRAPHIQL) : next()))
app.all('/graphql', createHandler({ schema, rootValue: root }))

if (require.main === module) {
  app.listen(PUERTO, () => console.log(`Servidor GraphQL en http://localhost:${PUERTO}/graphql`))
}

module.exports = { app, schema, root }
