// Diapositiva 11, corregida:
// - La URL del PDF ("api/jikan.moe/anime/...") no tiene protocolo ni versión: es https://api.jikan.moe/v4/...
// - El PDF devuelve genre.mal_id y genre.title fuera del map, donde "genre" no existe: van de animeData
const axios = require('axios')
const { GraphQLError } = require('graphql')

const API = 'https://api.jikan.moe/v4'

const resolvers = {
  Query: {
    anime: async (parent, { id }) => {
      let response
      try {
        response = await axios.get(`${API}/anime/${id}/full`, { timeout: 15000 })
      } catch (err) {
        if (err.response?.status === 404) return null
        // Jikan limita a 3 peticiones por segundo y a veces tarda en responder
        throw new GraphQLError(`Jikan no respondió: ${err.response?.status ?? err.code ?? err.message}`)
      }
      const animeData = response.data.data
      const genres = animeData.genres.map((genre) => ({
        mal_id: genre.mal_id,
        name: genre.name
      }))
      return {
        mal_id: animeData.mal_id,
        title: animeData.title,
        episodes: animeData.episodes,
        score: animeData.score,
        year: animeData.year,
        genres
      }
    }
  }
}

module.exports = resolvers
