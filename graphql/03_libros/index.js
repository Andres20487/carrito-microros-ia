// Diapositiva 5: el ejemplo clásico de libros con Apollo Server, más una consulta con argumento.
const { ApolloServer } = require('@apollo/server')
const { startStandaloneServer } = require('@apollo/server/standalone')

const PUERTO = 4002

const books = [
  { title: 'Harry Potter and the Chamber of Secrets', author: 'J.K. Rowling' },
  { title: 'Jurassic Park', author: 'Michael Crichton' }
]

const typeDefs = `#graphql
  type Book {
    title: String
    author: String
  }

  type Query {
    books: [Book]
    "Libros cuyo autor contiene el texto, sin importar mayúsculas"
    booksByAuthor(author: String!): [Book]
  }
`

const resolvers = {
  Query: {
    books: () => books,
    booksByAuthor: (_, { author }) => books.filter((b) => b.author.toLowerCase().includes(author.toLowerCase()))
  }
}

const server = new ApolloServer({ typeDefs, resolvers })

if (require.main === module) {
  startStandaloneServer(server, { listen: { port: PUERTO } }).then(({ url }) => console.log(`🚀 Server ready at ${url}`))
}

module.exports = { server }
