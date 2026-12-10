// Diapositivas 7 a 11 (convertresttograph): esquema de la API de anime Jikan (MyAnimeList)
const typeDefs = `#graphql
  type Genre {
    mal_id: Int
    name: String
  }

  type Anime {
    mal_id: Int!
    title: String
    episodes: Int
    score: Float
    year: Int
    genres: [Genre]
  }

  type Query {
    anime(id: Int!): Anime
  }
`

module.exports = typeDefs
