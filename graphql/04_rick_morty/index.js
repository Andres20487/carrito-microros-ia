// Diapositiva 6: convertir una API REST (Rick and Morty) en GraphQL.
// El PDF define fetchCharacterById pero nunca lo usa: aquí se expone como la consulta character(id).
// Node 18+ trae fetch, así que node-fetch ya no hace falta.
const { ApolloServer } = require('@apollo/server')
const { startStandaloneServer } = require('@apollo/server/standalone')

const PUERTO = 4003
const API = 'https://rickandmortyapi.com/api/character/'

const typeDefs = `#graphql
  type Character {
    id: ID!
    name: String
    status: String
    species: String
    gender: String
    image: String
    "Lugar de origen (en REST viene como objeto con nombre y URL)"
    origin: String
  }

  type Query {
    "20 personajes por página"
    characters(page: Int = 1): [Character]
    character(id: ID!): Character
  }
`

async function fetchCharacters(page) {
  const res = await fetch(`${API}?page=${page}`)
  if (res.status === 404) return []
  return (await res.json()).results
}

async function fetchCharacterById(id) {
  const res = await fetch(API + encodeURIComponent(id))
  if (res.status === 404) return null
  return res.json()
}

const resolvers = {
  Query: {
    characters: (_, { page }) => fetchCharacters(page),
    character: (_, { id }) => fetchCharacterById(id)
  },
  Character: {
    origin: (personaje) => personaje.origin?.name ?? null
  }
}

const server = new ApolloServer({ typeDefs, resolvers })

if (require.main === module) {
  startStandaloneServer(server, { listen: { port: PUERTO } }).then(({ url }) => console.log(`🚀 Servidor listo ${url}`))
}

module.exports = { server }
