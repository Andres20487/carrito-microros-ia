const { defineConfig } = require('@vue/cli-service')
module.exports = defineConfig({
  transpileDependencies: true,
  devServer: {
    // Las claves llevan "^" porque Vue CLI busca el prefijo en cualquier parte de la ruta:
    // sin él, "/flask/api/..." también coincidiría con "/api" y terminaría en Node.
    proxy: {
      // Backend Node/Express
      '^/api': {
        target: 'http://localhost:3000',
        changeOrigin: true
      },
      // GraphQL del carrito (esp32/graphql/07_carrito); ws: true para las suscripciones por WebSocket
      '^/graphql': {
        target: 'http://localhost:4006',
        changeOrigin: true,
        ws: true
      },
      // Servicio Python Flask (estadísticas de recorridos)
      '^/flask': {
        target: 'http://127.0.0.1:5000',
        changeOrigin: true,
        pathRewrite: { '^/flask': '' }
      }
    }
  }
})
